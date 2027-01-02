//! Offline composition previews from a structurally checked ASAR; receipts never authorize installation.
use crate::{
    asar::{self, Archive},
    fail,
    patch_set::{PatchId, PatchSet},
    transaction, Result,
};
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use std::{
    collections::{BTreeMap, BTreeSet},
    fs,
    path::Path,
};

const OFFICIAL_FLIX_PROXY_SHA: &str =
    "CCD07D3801656113904F47EA863454D32FAB53B20F8B1A93817FFCB3A3BCA4B9";
const COMBINED_FEATURES: [&str; 3] = ["01", "02", "03"];
const APP: &str = include_str!("../../../../src/app.js");
const HTML: &str = include_str!("../../../../src/index.html");
const DETAIL_PLAYBACK_INFO: &str = include_str!("../../../../src/detail-playback-info.js");
const ADULT_CATALOG_CSS: &str = include_str!("../../../../src/adult-catalog.css");
const DINO_SETTINGS_TEMPLATE: &str = include_str!("../../../../src/dino-settings.html");
const DINO_SETTINGS_MODULE: &str = include_str!("../../../../src/dino-settings.js");
const ADULT_METADATA_MODULE: &str = include_str!("../../../../electron/adult-catalog-metadata.cjs");
const PROVIDER_CATALOG_JOBS_MODULE: &str =
    include_str!("../../../../electron/provider-catalog-jobs.cjs");
const FLIX_PROXY_CANDIDATE: &str = include_str!("../../../../patches/patch03/flix-proxy-v065.cjs");
const SEARCH_CANCEL_PRELOAD: &str = r#"const dinoSearchRequestPrefix = 'dino-search-v1-';
let dinoSearchRequestSequence = 0;
function createDinoSearchRequestId() {
  const cryptoApi = globalThis.crypto;
  if (typeof cryptoApi?.randomUUID === 'function') return `${dinoSearchRequestPrefix}${cryptoApi.randomUUID.call(cryptoApi)}`;
  if (typeof cryptoApi?.getRandomValues === 'function') {
    const bytes = new Uint8Array(16); cryptoApi.getRandomValues(bytes);
    return `${dinoSearchRequestPrefix}${Array.from(bytes, value => value.toString(16).padStart(2, '0')).join('')}`;
  }
  return `${dinoSearchRequestPrefix}${Date.now().toString(36)}-${(++dinoSearchRequestSequence).toString(36)}-${Math.random().toString(36).slice(2)}`;
}
function dinoSearchInvoke(channel, args, options = {}) {
  const requestId = options?.requestId;
  if (typeof requestId === 'string' && requestId.startsWith(dinoSearchRequestPrefix))
    return ipcRenderer.invoke(channel, ...args, requestId);
  const signal = options?.signal;
  if (!signal) return ipcRenderer.invoke(channel, ...args);
  const cancelled = () => { const error = new Error('검색 요청이 취소되었습니다.'); error.name = 'AbortError'; return error; };
  if (signal.aborted) return Promise.reject(cancelled());
  const generatedRequestId = createDinoSearchRequestId();
  return new Promise((resolve, reject) => {
    let settled = false;
    const cleanup = () => signal.removeEventListener?.('abort', onAbort);
    const finish = (callback, value) => { if (settled) return; settled = true; cleanup(); callback(value); };
    const onAbort = () => {
      try { ipcRenderer.send('dino:search:cancel', channel, generatedRequestId); } catch {}
      finish(reject, cancelled());
    };
    signal.addEventListener?.('abort', onAbort, { once: true });
    if (signal.aborted) { onAbort(); return; }
    ipcRenderer.invoke(channel, ...args, generatedRequestId).then(value => finish(resolve, value), error => finish(reject, error));
  });
}"#;
const ADULT_METADATA_MAIN: &str = r#"const { lookupAdultCatalogMetadata } = require('./adult-catalog-metadata.cjs');
ipcMain.handle('adult-catalog:metadata', async (event, items) => {
  if (event.sender !== mainWindow?.webContents) return { available: false, requested: 0, records: [] };
  return lookupAdultCatalogMetadata(items, (query, variables, options) => anilist(query, variables, options), {
    onDiagnostic: diagnostic => {
      const safe = { code: diagnostic.code, count: diagnostic.count, requested: diagnostic.requested, phase: diagnostic.phase };
      if (Number.isInteger(diagnostic.httpStatus)) safe.httpStatus = diagnostic.httpStatus;
      console.warn(`[DinoPatch adult-catalog:metadata] ${JSON.stringify(safe)}`);
    }
  });
});
"#;
const ADULT_METADATA_PRELOAD: &str =
    "  adultCatalogMetadata: items => ipcRenderer.invoke('adult-catalog:metadata', items),\n";
const RECEIPT_SCHEMA_VERSION: u64 = 2;
const REGISTERED_MODULE_RECEIPT_SCHEMA_VERSION: u64 = 3;
pub(crate) const OFFICIAL_V068_SOURCE_SHA256: &str =
    "863C005D760F3EFBB7FFF48DCEA493D62844D360063CA0EA9AFE20D197E975A2";

fn unique(text: &str, anchor: &str) -> Result<usize> {
    let mut matches = text.match_indices(anchor);
    match (matches.next(), matches.next()) {
        (Some((index, _)), None) => Ok(index),
        _ => Err(fail(format!(
            "공식 연결 지점이 없거나 중복됩니다: {anchor}"
        ))),
    }
}

fn section<'a>(text: &'a str, start: &str, end: &str) -> Result<&'a str> {
    let start = unique(text, start)?;
    let end = unique(text, end)?;
    text.get(start..end)
        .ok_or_else(|| fail("패치 소스 범위가 올바르지 않습니다."))
}

// Keep template insertion bytes stable when Git checks these files out with CRLF.
fn canonical_template_line_endings(source: &str) -> String {
    source.replace("\r\n", "\n")
}

fn insert(text: &mut String, anchor: &str, payload: &str) -> Result<()> {
    let index = unique(text, anchor)?;
    text.insert_str(index, payload);
    Ok(())
}

fn replace_unique(text: &mut String, anchor: &str, replacement: &str) -> Result<()> {
    let index = unique(text, anchor)?;
    text.replace_range(index..index + anchor.len(), replacement);
    Ok(())
}

fn replace_unique_preserving_line_endings(
    text: &mut String,
    anchor: &str,
    replacement: &str,
) -> Result<()> {
    let line_count = text.bytes().filter(|byte| *byte == b'\n').count();
    let crlf_count = text.matches("\r\n").count();
    let crlf = line_count > 0 && line_count == crlf_count;
    if crlf {
        replace_unique(
            text,
            &anchor.replace('\n', "\r\n"),
            &replacement.replace('\n', "\r\n"),
        )
    } else {
        replace_unique(text, anchor, replacement)
    }
}

fn sha256_bytes(bytes: &[u8]) -> String {
    Sha256::digest(bytes)
        .iter()
        .map(|byte| format!("{byte:02X}"))
        .collect()
}

fn revision_id(
    set: PatchSet,
    app_version: &str,
    original_sha256: &str,
    changed_files: &BTreeMap<String, Vec<u8>>,
) -> String {
    let mut hasher = Sha256::new();
    hasher.update(b"dino-patch-preview-revision-v1\n");
    hasher.update(format!(
        "source-version={app_version}\nsource-sha256={original_sha256}\ncomposition={}\n",
        set.id()
    ));
    for (path, bytes) in changed_files {
        let file_sha = sha256_bytes(bytes);
        hasher.update(format!("{}:{path}:{file_sha}\n", path.len()));
    }
    let digest: String = hasher
        .finalize()
        .iter()
        .map(|byte| format!("{byte:02X}"))
        .collect();
    format!("sha256:{digest}")
}

fn changed_file_hashes(changed_files: &BTreeMap<String, Vec<u8>>) -> Vec<Value> {
    changed_files
        .iter()
        .map(|(path, bytes)| {
            json!({
                "path": path,
                "sha256": sha256_bytes(bytes)
            })
        })
        .collect()
}

fn registered_revision(
    set: PatchSet,
    app_version: &str,
    original_sha256: &str,
    output_sha256: &str,
) -> Option<Value> {
    crate::patch_set::resolve_registered_revision(
        set,
        None,
        app_version,
        original_sha256,
        output_sha256,
    )
        .map(|revision| json!({
            "label": revision.id,
            "classification": if revision.number == 1 { "REGISTERED_LEGACY" } else { "REGISTERED_VERIFIED" },
            "evidence": revision.fingerprint.evidence
        }))
}

fn connect_adult_detail_controls(app: &mut String) -> Result<()> {
    insert(
        app,
        "    $('#detailContent').innerHTML=`<div class=\"detail-hero\"",
        "    const adultIdentity=adultCatalogIdentity(a);\n    const adultManual=adultIdentity?readAdultCatalogOverrides(store).get(adultIdentity.workKey)||null:null;\n    const adultClassification=adultIdentity?classifyAdultCatalogItem(a,{verifiedMetadata:readAdultCatalogMetadata(),manual:adultManual}):null;\n    const adultPanel=adultIdentity?adultClassificationPanelMarkup(a,adultClassification,adultManual):'';\n",
    )?;
    insert(app, "<p class=\"detail-synopsis\"", "${adultPanel}")?;
    insert(
        app,
        "    if(art?.banner)applyDetailArtwork(",
        "    if(adultIdentity)bindAdultClassificationControls(a,token);\n",
    )?;
    Ok(())
}

fn add_adult_catalog_stylesheet(
    html: &mut String,
    changes: &mut BTreeMap<String, Vec<u8>>,
) -> Result<()> {
    if html.contains("adult-catalog.css") || changes.contains_key("src/adult-catalog.css") {
        return Err(fail("야애니 분류 스타일이 이미 연결되어 있습니다."));
    }
    insert(
        html,
        "</head>",
        "  <link rel=\"stylesheet\" href=\"adult-catalog.css\" />\n",
    )?;
    if ADULT_CATALOG_CSS.trim().is_empty() {
        return Err(fail("야애니 분류 스타일 파일이 비어 있습니다."));
    }
    changes.insert(
        "src/adult-catalog.css".into(),
        ADULT_CATALOG_CSS.as_bytes().to_vec(),
    );
    Ok(())
}

fn add_adult_metadata_bridge(
    main: &mut String,
    preload: &mut String,
    anilist_client: &mut String,
    changes: &mut BTreeMap<String, Vec<u8>>,
) -> Result<()> {
    if main.contains("adult-catalog:metadata")
        || preload.contains("adultCatalogMetadata")
        || changes.contains_key("electron/adult-catalog-metadata.cjs")
        || changes.contains_key("electron/anilist-client.cjs")
    {
        return Err(fail("야애니 메타데이터 IPC가 이미 연결되어 있습니다."));
    }
    if !main.contains("createAnilistClient")
        || !main.contains("const anilist =")
        || !main.contains("mainWindow")
    {
        return Err(fail(
            "공식 AniList 클라이언트 또는 메인 창 연결을 확인할 수 없습니다.",
        ));
    }
    for (anchor, replacement) in [
        ("async function send(body, limit) {", "async function send(body, limit, maxAttempts, rejectGraphqlErrors, rejectHttpNotFound) {"),
        ("if (root.data && typeof root.data === 'object') return root.data;", "if (root.data && typeof root.data === 'object' && !(rejectGraphqlErrors && errors.length)) return root.data;"),
        ("if (errors.some(error => Number(error?.status) === 404)) return {};", "if (!rejectHttpNotFound && errors.some(error => Number(error?.status) === 404)) return {};"),
        ("if (status === 404) { try { await response.body?.cancel?.(); } catch {} return {}; }", "if (status === 404) { try { await response.body?.cancel?.(); } catch {} if (!rejectHttpNotFound) return {}; }"),
        ("if (!transient || attempt >= 2) throw failure;", "if (!transient || attempt >= maxAttempts - 1) throw failure;"),
        ("function request(query, variables = {}, { cache: keep = true, maxWait: limit = maxWait } = {}) {", "function request(query, variables = {}, { cache: keep = true, maxWait: limit = maxWait, maxAttempts: requestedAttempts = 3, rejectGraphqlErrors = false, rejectHttpNotFound = false } = {}) {"),
        ("const promise = send(body, limit).then(value => {", "const attempts = Number.isInteger(requestedAttempts) ? Math.min(3, Math.max(1, requestedAttempts)) : 3; const promise = send(body, limit, attempts, rejectGraphqlErrors, rejectHttpNotFound).then(value => {"),
    ] {
        replace_unique(anilist_client, anchor, replacement)?;
    }
    insert(
        main,
        "ipcMain.handle('provider:catalog'",
        ADULT_METADATA_MAIN,
    )?;
    insert(preload, "  providerCatalog:", ADULT_METADATA_PRELOAD)?;
    changes.insert(
        "electron/adult-catalog-metadata.cjs".into(),
        ADULT_METADATA_MODULE.as_bytes().to_vec(),
    );
    changes.insert(
        "electron/anilist-client.cjs".into(),
        anilist_client.as_bytes().to_vec(),
    );
    Ok(())
}

fn add_adult_catalog(html: &mut String, app: &mut String) -> Result<()> {
    if html.contains("adultCatalog") || app.contains("adultCatalog") {
        return Err(fail("야애니 탭 연결이 이미 존재합니다."));
    }
    let catalog_nav = canonical_template_line_endings(section(
        HTML,
        "        <button class=\"nav\" data-view=\"adultCatalog\"",
        "        <button class=\"nav\" data-view=\"history\"",
    )?);
    insert(
        html,
        "        <button class=\"nav\" data-view=\"search\"",
        &catalog_nav,
    )?;
    let catalog_view = canonical_template_line_endings(section(
        HTML,
        "      <section id=\"adultCatalogView\"",
        "      <section id=\"historyView\"",
    )?);
    insert(html, "      <section id=\"historyView\"", &catalog_view)?;
    let catalog_title_helpers = canonical_template_line_endings(section(
        APP,
        "function adultCatalogTitleDetails(",
        "const adultCatalog=",
    )?);
    let catalog = canonical_template_line_endings(section(
        APP,
        "const adultCatalog=",
        "function toggleLibrary(",
    )?)
    // Patch 02 is composed into a host app whose own search helper may not be
    // present (for example, when Patch 01 is not selected). Remap every
    // reference, including default-parameter identifiers without a call `(`.
    .replace("normalizeSearchText", "normalizeAdultCatalogText");
    insert(
        app,
        "function toggleLibrary(",
        &format!(
            "function normalizeAdultCatalogText(value) {{ return String(value || '').normalize('NFKC').toLowerCase().replace(/\\s+/g, ' ').trim(); }}\n{catalog_title_helpers}\n{catalog}"
        ),
    )?;
    replace_unique(
        app,
        "  if(!keys||(currentPlaybackContext?.anime&&keys.includes(animeTitleKey(currentPlaybackContext.anime))))updatePlayerTitle();",
        "  $$('.adult-catalog-card').forEach(el=>{const key=el.querySelector('[data-title-for]')?.dataset.titleFor;if(!key||keys&&!keys.includes(key))return;const item=titleAnime.get(key);if(item)updateAdultCatalogCardTitleDetails(el,item)});\n  if(!keys||(currentPlaybackContext?.anime&&keys.includes(animeTitleKey(currentPlaybackContext.anime))))updatePlayerTitle();",
    )?;
    if app.contains("LilacSync.createSync(") {
        replace_unique(
            app,
            "write:({library,history})=>{state.library=library;state.history=history;localStorage.setItem('library',JSON.stringify(library));localStorage.setItem('history',JSON.stringify(history));renderLibrary();renderContinue()},",
            "write:({library,history})=>{const adultCatalogLibraryChanged=adultCatalogLibraryMembershipChanged(state.library,library);state.library=library;state.history=history;localStorage.setItem('library',JSON.stringify(library));localStorage.setItem('history',JSON.stringify(history));renderLibrary();renderContinue();if(adultCatalogLibraryChanged&&document.querySelector('#adultCatalogView')?.classList.contains('active'))renderAdultCatalog()},",
        )?;
    }
    connect_adult_detail_controls(app)?;
    insert(
        app,
        "  if(name==='player'&&current&&current!=='player')",
        "  if(current==='adultCatalog' && name!==current) adultCatalog.scrollTop=main.scrollTop;\n",
    )?;
    insert(app, "  if (name === 'history') renderHistory();",
        "  if(name==='adultCatalog'){main.scrollTop=adultCatalog.scrollTop;if(!adultCatalog.started)void loadAdultCatalogPage();else renderAdultCatalog();return;}\n")?;

    Ok(())
}

fn add_flix_prefetch_cancellation(
    original: &[u8],
    changes: &mut BTreeMap<String, Vec<u8>>,
) -> Result<()> {
    const PATH: &str = "electron/flix-proxy.cjs";
    if sha256_bytes(original) != OFFICIAL_FLIX_PROXY_SHA {
        return Err(fail(
            "공식 v0.5.65 Flix 프록시 파일 지문이 일치하지 않습니다.",
        ));
    }
    if changes.contains_key(PATH) {
        return Err(fail("Flix 프록시가 다른 변경과 충돌합니다."));
    }
    for marker in [
        "function cancelSegmentTask(",
        "const primed=new Map(),inFlight=new Map();",
        "signal?.addEventListener('abort',onAbort",
        "'cache-control':'no-store'",
    ] {
        if !FLIX_PROXY_CANDIDATE.contains(marker) {
            return Err(fail("Flix 선행 요청 후보의 필수 안전 계약이 없습니다."));
        }
    }
    changes.insert(PATH.to_owned(), FLIX_PROXY_CANDIDATE.as_bytes().to_vec());
    Ok(())
}

fn add_selected_features(
    set: PatchSet,
    mut changes: BTreeMap<String, Vec<u8>>,
) -> Result<BTreeMap<String, Vec<u8>>> {
    let mut html = String::from_utf8(
        changes
            .remove("src/index.html")
            .ok_or_else(|| fail("선택 조합 HTML 누락"))?,
    )?;
    let mut app = String::from_utf8(
        changes
            .remove("src/app.js")
            .ok_or_else(|| fail("선택 조합 렌더러 누락"))?,
    )?;

    if set.contains(PatchId::IntegratedSearchProviderSwitch) {
        add_integrated_search_cancellation(&mut app)?;
        add_provider_resume_transfer(&mut app)?;
        add_search_autocomplete(&mut html, &mut app)?;
        install_detail_playback_info(&mut html, &app, &mut changes)?;
    }

    if set.contains(PatchId::AdultOnlyTab) {
        add_adult_catalog(&mut html, &mut app)?;
        add_adult_catalog_stylesheet(&mut html, &mut changes)?;
        let mut main = String::from_utf8(
            changes
                .remove("electron/main.cjs")
                .ok_or_else(|| fail("선택 조합 main 프로세스 누락"))?,
        )?;
        let mut preload = String::from_utf8(
            changes
                .remove("electron/preload.cjs")
                .ok_or_else(|| fail("선택 조합 preload 누락"))?,
        )?;
        let mut anilist_client = String::from_utf8(
            changes
                .remove("electron/anilist-client.cjs")
                .ok_or_else(|| fail("선택 조합 AniList 클라이언트 누락"))?,
        )?;
        add_adult_metadata_bridge(&mut main, &mut preload, &mut anilist_client, &mut changes)?;
        changes.insert("electron/main.cjs".into(), main.into_bytes());
        changes.insert("electron/preload.cjs".into(), preload.into_bytes());
        changes.insert(
            "electron/anilist-client.cjs".into(),
            anilist_client.into_bytes(),
        );
    }
    add_dino_settings(&mut html, &mut changes, set)?;
    changes.insert("src/index.html".into(), html.into_bytes());
    changes.insert("src/app.js".into(), app.into_bytes());
    Ok(changes)
}

fn insert_search_suggestion_popup(html: &mut String, input_id: &str, list_id: &str, label: &str) -> Result<()> {
    let marker = format!("id=\"{input_id}\"");
    let positions = html.match_indices(&marker).map(|(position, _)| position).collect::<Vec<_>>();
    if positions.len() != 1 {
        return Err(fail(format!("검색 제안 입력 요소 연결이 모호합니다: {input_id}")));
    }
    let marker_at = positions[0];
    let tag_start = html[..marker_at].rfind("<input")
        .ok_or_else(|| fail(format!("검색 제안 입력 요소를 찾지 못했습니다: {input_id}")))?;
    if html[tag_start..marker_at].contains('>') {
        return Err(fail(format!("검색 제안 입력 요소 구조가 다릅니다: {input_id}")));
    }
    let tag_end = html[marker_at..].find('>')
        .map(|offset| marker_at + offset + 1)
        .ok_or_else(|| fail(format!("검색 제안 입력 요소가 닫히지 않았습니다: {input_id}")))?;
    let tag = &html[tag_start..tag_end];
    if !tag.contains(&marker) || tag.contains("data-dino-search-input") {
        return Err(fail(format!("검색 제안 입력 요소가 중복 또는 손상됐습니다: {input_id}")));
    }
    let popup = format!(
        "<div class=\"dino-search-suggestions hidden\" data-dino-search-suggestions><div id=\"{list_id}\" class=\"dino-search-suggestion-list\" data-dino-search-suggestion-list role=\"listbox\" aria-label=\"{label}\"></div><div class=\"dino-search-suggestion-footer\"><button type=\"button\" data-dino-clear-search-history>최근 검색 기록 지우기</button></div></div>"
    );
    html.insert_str(tag_end, &popup);
    Ok(())
}

fn add_search_autocomplete(html: &mut String, app: &mut String) -> Result<()> {
    if html.contains("data-dino-search-suggestions") || app.contains("installSearchAutocomplete(") {
        return Err(fail("검색 자동완성 연결이 이미 존재해 중복 적용을 거부했습니다."));
    }
    insert_search_suggestion_popup(html, "globalSearch", "dinoGlobalSearchSuggestions", "최근 검색 및 작품 제안")?;
    insert_search_suggestion_popup(html, "pageSearch", "dinoPageSearchSuggestions", "최근 검색 및 작품 제안")?;
    let setup = "const dinoSearchAutocomplete=window.LilacIntegratedSearch?.installSearchAutocomplete({storage:store,getCandidates:()=>[...(Array.isArray(state.current)?state.current:[]),...(Array.isArray(state.season)?state.season:[]),...(Array.isArray(state.top)?state.top:[]),...(Array.isArray(state.library)?state.library:[]),...(Array.isArray(state.history)?state.history.map(item=>item?.anime||item):[]),...(Array.isArray(state.latestEpisodes)?state.latestEpisodes.map(item=>item?.anime||item):[]),...(knownAnime instanceof Map?[...knownAnime.values()]:[])],search:query=>doSearch(query)});\n";
    insert(app, "$('#searchButton').onclick=", setup)?;
    replace_unique(
        app,
        "$('#searchButton').onclick=()=>doSearch($('#pageSearch').value);",
        "$('#searchButton').onclick=()=>dinoSearchAutocomplete?dinoSearchAutocomplete.search($('#pageSearch').value):doSearch($('#pageSearch').value);",
    )?;
    Ok(())
}

fn add_integrated_search_cancellation(app: &mut String) -> Result<()> {
    if app.contains("function cancelDinoSearchRequest()")
        || app.contains("function invokeDinoCancelableSearch(")
        || app.contains("function loadDinoCancelableTitleVariants(")
        || app.contains("async function loadDinoCancelableTitleVariants(")
    {
        return Err(fail("통합 검색 취소가 이미 연결되어 있습니다."));
    }
    let newline = if app.contains("\r\n") { "\r\n" } else { "\n" };
    insert(
        app,
        "function switchView(name) {",
        &format!(
            "function cancelDinoSearchRequest(){{const controller=doSearch.controller;doSearch.controller=null;doSearch.token=(doSearch.token||0)+1;controller?.abort()}}{newline}function invokeDinoCancelableSearch(channel,signal,invoke){{const lilac=window.lilac;if(!signal||typeof lilac?.createSearchRequestId!=='function'||typeof lilac?.cancelSearchRequest!=='function')return invoke({{signal}});if(signal.aborted){{const error=new Error('검색 요청이 취소되었습니다.');error.name='AbortError';return Promise.reject(error)}}const requestId=lilac.createSearchRequestId();return new Promise((resolve,reject)=>{{let settled=false;const cleanup=()=>signal.removeEventListener?.('abort',onAbort),finish=(callback,value)=>{{if(settled)return;settled=true;cleanup();callback(value)}};const onAbort=()=>{{try{{lilac.cancelSearchRequest(channel,requestId)}}catch{{}}const error=new Error('검색 요청이 취소되었습니다.');error.name='AbortError';finish(reject,error)}};signal.addEventListener?.('abort',onAbort,{{once:true}});if(signal.aborted){{onAbort();return}}Promise.resolve().then(()=>settled?undefined:invoke({{requestId}})).then(value=>finish(resolve,value),error=>finish(reject,error))}})}}{newline}async function loadDinoCancelableTitleVariants(query,signal){{const lilac=window.lilac;if(typeof lilac?.titleVariants!=='function')return [];try{{const variants=await invokeDinoCancelableSearch('titles:variants',signal,options=>lilac.titleVariants(query,options));return Array.isArray(variants)?variants:[]}}catch(error){{if(signal?.aborted||error?.name==='AbortError')throw error;return []}}}}{newline}"
        ),
    )?;
    replace_unique(
        app,
        "  const current=$('.view.active')?.id?.replace(/View$/,''),main=document.querySelector('main');",
        &format!(
            "  const current=$('.view.active')?.id?.replace(/View$/,''),main=document.querySelector('main');{newline}  if(current==='search'&&name!=='search')cancelDinoSearchRequest();"
        ),
    )?;
    replace_unique(
        app,
        "function showHomeList(list,label){switchView('search');",
        "function showHomeList(list,label){cancelDinoSearchRequest();switchView('search');",
    )?;
    replace_unique(
        app,
        "  query=query.trim(); if(!query)return; switchView('search'); $('#pageSearch').value=query;",
        "  query=query.trim(); if(!query){cancelDinoSearchRequest();return;}cancelDinoSearchRequest();const requestController=typeof AbortController==='function'?new AbortController():null;doSearch.controller=requestController;switchView('search'); $('#pageSearch').value=query;",
    )?;
    replace_unique(
        app,
        "  const search=text=>PROVIDER_SOURCES.includes(state.source)?window.lilac.providerCatalog(state.source,text):state.source==='linkkf'?window.lilac.linkkfSearch(text):window.lilac.search(text);",
        "  const searchSource=state.source,search=text=>PROVIDER_SOURCES.includes(searchSource)?invokeDinoCancelableSearch('provider:catalog',requestController?.signal,options=>window.lilac.providerCatalog(searchSource,text,0,'',options)):searchSource==='linkkf'?window.lilac.linkkfSearch(text):window.lilac.search(text);",
    )?;
    replace_unique(
        app,
        "const localPromise=['reanime','animenosub'].includes(state.source)&&/[가-힣]/.test(query)?window.lilac.catalogKoreanSearch(state.source,query).catch(()=>[]):Promise.resolve([]);",
        "const localPromise=['reanime','animenosub'].includes(searchSource)&&/[가-힣]/.test(query)?window.lilac.catalogKoreanSearch(searchSource,query).catch(()=>[]):Promise.resolve([]);",
    )?;
    replace_unique(
        app,
        "const serverSearch=text=>['animenosub','miruro'].includes(state.source)&&/[가-힣]/.test(text)?Promise.resolve({data:[]}):search(text);",
        "const serverSearch=text=>['animenosub','miruro'].includes(searchSource)&&/[가-힣]/.test(text)?Promise.resolve({data:[]}):search(text);",
    )?;
    replace_unique(
        app,
        "const token=doSearch.token=searchToken,variantsPromise=window.lilac.titleVariants(query).catch(()=>[]),[result,local]=await Promise.all([serverSearch(query),localPromise]);",
        "const token=doSearch.token=searchToken,variantsPromise=loadDinoCancelableTitleVariants(query,requestController?.signal),[result,local]=await Promise.all([serverSearch(query),localPromise]);",
    )?;
    let mut catch_block = "  catch(e){if(doSearch.token===searchToken)$('#searchStatus').textContent=`검색 실패: ${String(e.message||e).replace(/^Error invoking remote method '[^']+': (?:Error: )?/,'')}`;}".to_owned();
    let mut replacement = catch_block.clone();
    catch_block.push_str(newline);
    catch_block.push('}');
    replacement.push_str(newline);
    replacement.push_str("  finally{if(doSearch.controller===requestController)doSearch.controller=null;}");
    replacement.push_str(newline);
    replacement.push('}');
    replace_unique(app, &catch_block, &replacement)?;
    Ok(())
}

#[cfg(test)]
mod integrated_search_injection_tests {
    use super::add_integrated_search_cancellation;

    #[test]
    fn integrated_search_injection_rejects_existing_helper_names_without_mutation() {
        for marker in [
            "function cancelDinoSearchRequest(){}",
            "function invokeDinoCancelableSearch(){}",
            "async function loadDinoCancelableTitleVariants(){}",
        ] {
            let mut app = format!("{marker}\nfunction switchView(name){{}}\n");
            let original = app.clone();
            assert!(add_integrated_search_cancellation(&mut app).is_err());
            assert_eq!(app, original, "collision must fail before changing host code");
        }
    }
}

fn add_dino_settings(
    html: &mut String,
    changes: &mut BTreeMap<String, Vec<u8>>,
    set: PatchSet,
) -> Result<()> {
    let patch01 = set.contains(PatchId::IntegratedSearchProviderSwitch);
    let patch02 = set.contains(PatchId::AdultOnlyTab);
    let composition = match (patch01, patch02) {
        (true, true) => "01+02",
        (true, false) => "01",
        (false, true) => "02",
        (false, false) => "NONE",
    };
    add_dino_settings_for_features(
        html,
        changes,
        patch01,
        patch02,
        false,
        set.contains(PatchId::DoubleSpeedBuffering),
        composition,
    )
}

fn add_dino_settings_for_features(
    html: &mut String,
    changes: &mut BTreeMap<String, Vec<u8>>,
    patch01: bool,
    patch02: bool,
    request_modules: bool,
    legacy_double_speed: bool,
    composition: &str,
) -> Result<()> {
    if !patch01 && !patch02 && !request_modules && !legacy_double_speed {
        return Ok(());
    }
    const NAV_MARKER: &str = "data-settings-tab=\"dino\"";
    const PANE_MARKER: &str = "id=\"dinoPatchSettings\"";
    const SCRIPT_MARKER: &str = "<script src=\"dino-settings.js\"></script>";
    if html.contains(NAV_MARKER) || html.contains(PANE_MARKER) || html.contains(SCRIPT_MARKER)
        || changes.contains_key("src/dino-settings.js")
    {
        return Err(fail("DinoPatch 설정 탭 또는 모듈이 이미 연결되어 있습니다."));
    }
    if DINO_SETTINGS_MODULE.trim().is_empty() || !DINO_SETTINGS_MODULE.contains("createController") {
        return Err(fail("DinoPatch 설정 저장 모듈이 비어 있거나 계약이 없습니다."));
    }
    let template = canonical_template_line_endings(DINO_SETTINGS_TEMPLATE);
    let (nav, pane) = template.split_once('\n')
        .ok_or_else(|| fail("DinoPatch 설정 템플릿이 올바르지 않습니다."))?;
    if !nav.contains(NAV_MARKER) || !pane.contains(PANE_MARKER)
        || pane.matches("data-dino-settings-feature=\"01\"").count() != 1
        || pane.matches("data-dino-settings-feature=\"02\"").count() != 1
        || pane.matches("data-dino-settings-feature=\"03\"").count() != 1
        || pane.matches("data-patch03=\"false\"").count() != 1
        || pane.matches("data-dinopatch-version=\"0.0.0\"").count() != 1
        || pane.matches("data-dino-composition=\"UNSET\"").count() != 1
        || pane.matches("data-dino-legacy-double-speed=\"false\"").count() != 1
    {
        return Err(fail("DinoPatch 설정 템플릿의 기능 영역을 확인할 수 없습니다."));
    }
    let mut pane = pane.to_owned();
    replace_unique(
        &mut pane,
        "data-patch01=\"true\"",
        if patch01 {
            "data-patch01=\"true\""
        } else {
            "data-patch01=\"false\""
        },
    )?;
    replace_unique(
        &mut pane,
        "data-patch02=\"true\"",
        if patch02 {
            "data-patch02=\"true\""
        } else {
            "data-patch02=\"false\""
        },
    )?;
    replace_unique(
        &mut pane,
        "data-patch03=\"false\"",
        if request_modules {
            "data-patch03=\"true\""
        } else {
            "data-patch03=\"false\""
        },
    )?;
    replace_unique(
        &mut pane,
        "data-dinopatch-version=\"0.0.0\"",
        &format!("data-dinopatch-version=\"{}\"", env!("CARGO_PKG_VERSION")),
    )?;
    replace_unique(
        &mut pane,
        "data-dino-composition=\"UNSET\"",
        &format!("data-dino-composition=\"{composition}\""),
    )?;
    replace_unique(
        &mut pane,
        "data-dino-legacy-double-speed=\"false\"",
        if legacy_double_speed {
            "data-dino-legacy-double-speed=\"true\""
        } else {
            "data-dino-legacy-double-speed=\"false\""
        },
    )?;
    insert(
        html,
        "<button type=\"button\" role=\"tab\" data-settings-tab=\"about\"",
        &format!("{nav}\n          "),
    )?;
    insert(
        html,
        "<section class=\"settings-group update-group\" data-settings-pane=\"about\"",
        &format!("{pane}\n          "),
    )?;
    replace_unique(
        html,
        "<script src=\"app.js\"></script>",
        "<script src=\"dino-settings.js\"></script>\n  <script src=\"app.js\"></script>",
    )?;
    changes.insert("src/dino-settings.js".into(), DINO_SETTINGS_MODULE.as_bytes().to_vec());
    Ok(())
}

/// Compose modern Patch 03 request modules on top of selected Patch 01/02
/// static features. Its third bit must never enter `compose_selection`, where
/// the historical Flix patch keeps its independent meaning.
pub(crate) fn compose_request_selection(
    archive: &Archive,
    request_set: PatchSet,
    base_set: Option<PatchSet>,
) -> Result<BTreeMap<String, Vec<u8>>> {
    let request_modules = request_set.contains(PatchId::DoubleSpeedBuffering);
    let Some(base_set) = base_set else {
        if !request_modules {
            return Err(fail("선택 조합에 정적 패치 또는 요청 모듈이 없습니다."));
        }
        let mut changes = BTreeMap::from([(
            "src/index.html".to_owned(),
            archive.read("src/index.html")?,
        )]);
        let mut html = String::from_utf8(
            changes.remove("src/index.html").expect("inserted above"),
        )?;
        add_dino_settings_for_features(
            &mut html,
            &mut changes,
            false,
            false,
            true,
            false,
            &request_set.id(),
        )?;
        changes.insert("src/index.html".into(), html.into_bytes());
        return Ok(changes);
    };

    let mut changes = compose_selection(archive, base_set)?;
    if request_modules {
        let html_bytes = changes
            .get_mut("src/index.html")
            .ok_or_else(|| fail("Patch 03 설정 통합용 HTML이 없습니다."))?;
        let mut html = String::from_utf8(std::mem::take(html_bytes))?;
        replace_unique(
            &mut html,
            &format!("data-dino-composition=\"{}\"", base_set.id()),
            &format!("data-dino-composition=\"{}\"", request_set.id()),
        )?;
        replace_unique(
            &mut html,
            "data-patch03=\"false\"",
            "data-patch03=\"true\"",
        )?;
        *html_bytes = html.into_bytes();
    }
    Ok(changes)
}

fn add_provider_resume_transfer(app: &mut String) -> Result<()> {
    const RESUME_CALL: &str =
        "window.LilacDetailPlaybackInfo?.providerResumeTransfer(currentPlaybackContext,context";
    if app.contains(RESUME_CALL) {
        if app.contains("let pendingProviderResume = null;")
            && app.contains("retargetProviderResumeTransfer(pendingProviderResume,currentPlaybackContext,context)")
            && app.contains("crossProviderResumePosition({positionSeconds:transfer.positionSeconds")
        {
            return Ok(());
        }
        return Err(fail(
            "공급원 이어보기 연결이 일부만 존재해 중복 또는 누락 적용을 안전하게 판정할 수 없습니다.",
        ));
    }

    replace_unique_preserving_line_endings(
        app,
        "let pendingResumeSeconds = null;",
        "let pendingResumeSeconds = null;\nlet pendingProviderResume = null;\nif(!window.__dinoResumeSettingBound){window.__dinoResumeSettingBound=true;window.DinoPatchSettings?.subscribe(snapshot=>{if(snapshot?.patch01?.crossProviderResume===false)pendingProviderResume=null})}",
    )?;
    replace_unique_preserving_line_endings(
        app,
        "function play(src,name='직접 재생',context={}) {\n  pendingResumeSeconds=Number.isFinite(context.resumeSeconds)?Math.max(0,context.resumeSeconds):null;",
        "function play(src,name='직접 재생',context={}) {\n  const dinoResumeEnabled=window.DinoPatchSettings?.get('patch01.crossProviderResume')!==false,dinoResumeVideo=$('#video'),dinoSourceDuration=playbackDuration();\n  const dinoRetarget=dinoResumeEnabled?window.LilacDetailPlaybackInfo?.retargetProviderResumeTransfer(pendingProviderResume,currentPlaybackContext,context):null;\n  pendingProviderResume=dinoResumeEnabled?(dinoRetarget||window.LilacDetailPlaybackInfo?.providerResumeTransfer(currentPlaybackContext,context,Number(dinoResumeVideo.currentTime),dinoSourceDuration)||null):null;\n  pendingResumeSeconds=pendingProviderResume?null:(Number.isFinite(context.resumeSeconds)?Math.max(0,context.resumeSeconds):null);",
    )?;
    replace_unique(
        app,
        "function applyPendingResume(){",
        "function applyPendingResume(){if(pendingProviderResume){const duration=playbackDuration();if(!duration)return false;const transfer=pendingProviderResume,target=window.LilacDetailPlaybackInfo?.crossProviderResumePosition({positionSeconds:transfer.positionSeconds,progress:transfer.progress,sourceDurationSeconds:transfer.sourceDurationSeconds,targetDurationSeconds:duration});pendingProviderResume=null;pendingResumeSeconds=null;pendingResumeProgress=0;if(!Number.isFinite(target)||target<=0){toast('영상 길이 또는 편집 차이를 확인할 수 없어 이어보기 위치를 복원하지 않았습니다. 처음부터 재생합니다.');return false}$('#video').currentTime=target;return true}",
    )?;
    Ok(())
}

fn install_detail_playback_info(
    html: &mut String,
    app: &str,
    changes: &mut BTreeMap<String, Vec<u8>>,
) -> Result<()> {
    const APP_SCRIPT: &str = "<script src=\"app.js\"></script>";
    const DETAIL_SCRIPT: &str = "<script src=\"detail-playback-info.js\"></script>";
    const HELPER_PATH: &str = "src/detail-playback-info.js";

    if !app.contains("window.LilacDetailPlaybackInfo") || !app.contains("crossProviderResumePosition") {
        return Err(fail(
            "Patch 01 이어보기 연결이 필요한 도우미 API를 참조하지 않습니다.",
        ));
    }

    let helper_bytes = changes
        .get(HELPER_PATH)
        .cloned()
        .unwrap_or_else(|| DETAIL_PLAYBACK_INFO.as_bytes().to_vec());
    let helper = std::str::from_utf8(&helper_bytes)?;
    if !helper.contains("crossProviderResumePosition")
        || !helper.contains("sameWork")
        || !helper.contains("sameEpisode")
    {
        return Err(fail(
            "공급원 이어보기 도우미의 작품·회차 식별 계약이 없습니다.",
        ));
    }
    if html.matches(APP_SCRIPT).count() != 1 {
        return Err(fail(
            "Patch 01 ASAR의 app.js script 연결점이 없거나 중복되었습니다.",
        ));
    }
    let detail_script_count = html.matches(DETAIL_SCRIPT).count();
    if detail_script_count > 1 {
        return Err(fail(
            "Patch 01 ASAR의 이어보기 helper script 연결이 중복되었습니다.",
        ));
    }
    if detail_script_count == 1 {
        if html.find(DETAIL_SCRIPT) >= html.find(APP_SCRIPT) {
            return Err(fail(
                "이어보기 helper script가 app.js보다 먼저 실행되지 않습니다.",
            ));
        }
        changes
            .entry(HELPER_PATH.to_owned())
            .or_insert(helper_bytes);
        return Ok(());
    }

    let app_script_index = html
        .find(APP_SCRIPT)
        .ok_or_else(|| fail("Patch 01 ASAR의 app.js script 연결점이 없습니다."))?;
    html.insert_str(app_script_index, &format!("{DETAIL_SCRIPT}\n  "));
    changes
        .entry(HELPER_PATH.to_owned())
        .or_insert(helper_bytes);
    Ok(())
}

fn ensure_noop_main_scroll_is_skipped(app: &mut String) -> Result<()> {
    const CURRENT_MAIN: &str =
        "const current=$('.view.active')?.id?.replace(/View$/,''),main=document.querySelector('main');";
    const CURRENT_MAIN_WITH_SCROLL: &str =
        "const current=$('.view.active')?.id?.replace(/View$/,''),main=document.querySelector('main'),scrollTopBeforeViewChange=main.scrollTop;";
    const TRACKED_MAIN: &str = concat!(
        "const current=$('.view.active')?.id?.replace(/View$/,''),main=document.querySelector('main');",
        "if(!main.__dinoMainScrollTracking){main.__dinoMainScrollTracking=true;",
        "main.__dinoMainScrollTop=main.scrollTop;",
        "main.addEventListener('scroll',()=>{main.__dinoMainScrollTop=main.scrollTop},{passive:true})}",
        "const scrollTopBeforeViewChange=Number(main.__dinoMainScrollTop)||0;"
    );
    const UNGUARDED: &str = "else main.scrollTo({top:0,behavior:'smooth'})";
    const SCROLL_GUARDED: &str =
        "else if(Math.abs(scrollTopBeforeViewChange)>0.5)main.scrollTo({top:0,behavior:'smooth'})";
    const CACHED_SCROLL_GUARDED: &str =
        "else if(Math.abs(scrollTopBeforeViewChange)>0.5){main.scrollTo({top:0,behavior:'smooth'});main.__dinoMainScrollTop=0}";
    const PLAYER_RESTORE_UNGUARDED: &str =
        "if(current==='player'&&name===viewBeforePlayer)main.scrollTop=scrollBeforePlayer;else main.scrollTo({top:0,behavior:'smooth'})";
    const PLAYER_RESTORE_GUARDED: &str =
        "if(current==='player'&&name===viewBeforePlayer)main.scrollTop=scrollBeforePlayer;else if(Math.abs(scrollTopBeforeViewChange)>0.5)main.scrollTo({top:0,behavior:'smooth'})";
    const PLAYER_RESTORE_CACHED: &str = concat!(
        "if(current==='player'&&name===viewBeforePlayer){main.scrollTop=scrollBeforePlayer;",
        "main.__dinoMainScrollTop=scrollBeforePlayer}",
        "else if(Math.abs(scrollTopBeforeViewChange)>0.5){",
        "main.scrollTo({top:0,behavior:'smooth'});main.__dinoMainScrollTop=0}"
    );
    match (
        app.matches(CURRENT_MAIN).count(),
        app.matches(CURRENT_MAIN_WITH_SCROLL).count(),
        app.matches(TRACKED_MAIN).count(),
    ) {
        (1, 0, 1) => {}
        (1, 0, 0) => replace_unique(app, CURRENT_MAIN, TRACKED_MAIN)?,
        (0, 1, 0) => replace_unique(app, CURRENT_MAIN_WITH_SCROLL, TRACKED_MAIN)?,
        (0, 0, 1) => {}
        _ => {
            return Err(fail(
                "화면 전환의 현재 위치 연결점이 없거나 중복되어 패치 화면을 안전하게 연결할 수 없습니다.",
            ));
        }
    }
    for (before, after) in [
        (
            "adultCatalog.scrollTop=main.scrollTop",
            "adultCatalog.scrollTop=main.__dinoMainScrollTop||0",
        ),
        (
            "scrollBeforePlayer=main.scrollTop",
            "scrollBeforePlayer=main.__dinoMainScrollTop||0",
        ),
        (
            "main.scrollTop=adultCatalog.scrollTop",
            "main.scrollTop=adultCatalog.scrollTop;main.__dinoMainScrollTop=adultCatalog.scrollTop",
        ),
    ] {
        match app.matches(after).count() {
            0 => match app.matches(before).count() {
                0 => {}
                1 => replace_unique(app, before, after)?,
                _ => {
                    return Err(fail(
                        "화면 전환의 스크롤 상태 연결점이 중복되어 패치 화면을 안전하게 연결할 수 없습니다.",
                    ));
                }
            },
            1 => {}
            _ => {
                return Err(fail(
                    "화면 전환의 스크롤 상태 연결점이 중복되어 패치 화면을 안전하게 연결할 수 없습니다.",
                ));
            }
        }
    }
    match (
        app.matches(PLAYER_RESTORE_UNGUARDED).count(),
        app.matches(PLAYER_RESTORE_GUARDED).count(),
        app.matches(PLAYER_RESTORE_CACHED).count(),
    ) {
        (1, 0, 0) => replace_unique(app, PLAYER_RESTORE_UNGUARDED, PLAYER_RESTORE_CACHED)?,
        (0, 1, 0) => replace_unique(app, PLAYER_RESTORE_GUARDED, PLAYER_RESTORE_CACHED)?,
        (0, 0, 0) | (0, 0, 1) => {}
        _ => {
            return Err(fail(
                "플레이어 복귀 스크롤 연결점이 중복되어 패치 화면을 안전하게 연결할 수 없습니다.",
            ));
        }
    }
    // The player-return branch itself contains the guarded scroll fragment.
    // Remove that complete, already-validated branch before counting the
    // independent view-change branch, otherwise two legitimate scroll paths
    // look like an ambiguous duplicate to the structural matcher.
    let mut view_scroll = app.clone();
    let player_cached_count = view_scroll.matches(PLAYER_RESTORE_CACHED).count();
    if player_cached_count > 1 {
        return Err(fail(
            "플레이어 복귀 스크롤 연결점이 중복되어 패치 화면을 안전하게 연결할 수 없습니다.",
        ));
    }
    if player_cached_count == 1 {
        view_scroll = view_scroll.replacen(PLAYER_RESTORE_CACHED, "", 1);
    }
    match (
        view_scroll.matches(UNGUARDED).count(),
        view_scroll.matches(SCROLL_GUARDED).count(),
        view_scroll.matches(CACHED_SCROLL_GUARDED).count(),
    ) {
        (1, 0, 0) => replace_unique(
            app,
            UNGUARDED,
            "else if(Math.abs(scrollTopBeforeViewChange)>0.5){main.scrollTo({top:0,behavior:'smooth'});main.__dinoMainScrollTop=0}",
        ),
        (0, 1, 0) => replace_unique(app, SCROLL_GUARDED, CACHED_SCROLL_GUARDED),
        (0, 0, 1) => Ok(()),
        (0, 0, 0) if player_cached_count == 1 => Ok(()),
        _ => Err(fail(
            "화면 전환 스크롤 연결점이 없거나 중복되어 패치 화면을 안전하게 연결할 수 없습니다.",
        )),
    }
}

fn compose_selected_features(
    set: PatchSet,
    changes: BTreeMap<String, Vec<u8>>,
) -> Result<BTreeMap<String, Vec<u8>>> {
    let mut changes = add_selected_features(set, changes)?;
    if set.contains(PatchId::IntegratedSearchProviderSwitch) || set.contains(PatchId::AdultOnlyTab) {
        let mut app = String::from_utf8(
            changes
                .remove("src/app.js")
                .ok_or_else(|| fail("선택 패치의 화면 연결 파일이 없습니다."))?,
        )?;
        ensure_noop_main_scroll_is_skipped(&mut app)?;
        changes.insert("src/app.js".into(), app.into_bytes());
    }
    Ok(changes)
}

fn add_korean_catalog_search(changes: &mut BTreeMap<String, Vec<u8>>) -> Result<()> {
    let mut main = String::from_utf8(
        changes
            .get("electron/main.cjs")
            .ok_or_else(|| fail("통합 검색 main 프로세스 누락"))?
            .clone(),
    )?;
    if main.contains("dinoKoreanSearch.searchCatalogKorean") {
        return Err(fail("한국어 카탈로그 검색 보조가 이미 연결되어 있습니다."));
    }
    let newline = if main.contains("\r\n") { "\r\n" } else { "\n" };
    replace_unique(
        &mut main,
        "async function searchCatalogIndex(provider,query){",
        &format!("async function searchCatalogIndex(provider,query){{{newline}  const dinoKoreanSearch = require('./dino-korean-search.cjs');"),
    )?;
    replace_unique(
        &mut main,
        "const indexKorean=(provider,item)=>withSeason(displayTitleStore()[`${provider}:${item.id}`]?.ko||'',item.title,item.type);",
        "const indexKorean=(provider,item,titleStore)=>withSeason((titleStore||displayTitleStore())[`${provider}:${item.id}`]?.ko||'',item.title,item.type);",
    )?;
    replace_unique(
        &mut main,
        "function catalogIndexState(){return {tmdb:Boolean(tmdbKey()),sources:Object.entries(CATALOGS).filter(([provider])=>provider===activeCatalogSource).map(([provider,{label,korean}])=>{const index=catalogIndex(provider);return {provider,label,status:index.status,error:index.tmdbError||null,retryAt:index.tmdbRetryAt||0,total:index.items.length,korean:korean===false?null:index.items.filter(item=>indexKorean(provider,item)).length}})}}",
        "function catalogIndexState(){const titleStore=displayTitleStore();return {tmdb:Boolean(tmdbKey()),sources:Object.entries(CATALOGS).filter(([provider])=>provider===activeCatalogSource).map(([provider,{label,korean}])=>{const index=catalogIndex(provider);return {provider,label,status:index.status,error:index.tmdbError||null,retryAt:index.tmdbRetryAt||0,total:index.items.length,korean:korean===false?null:index.items.filter(item=>indexKorean(provider,item,titleStore)).length}})}}",
    )?;
    replace_unique(
        &mut main,
        "const items=catalogIndex(provider).items,korean=items.filter(item=>{const ko=indexKorean(provider,item);return ko&&titleCompareKey(ko).includes(key)});",
        "const items=catalogIndex(provider).items,titleStore=displayTitleStore(),korean=dinoKoreanSearch.searchCatalogKorean(query,items,item=>indexKorean(provider,item,titleStore));",
    )?;
    replace_unique(
        &mut main,
        "const english=CATALOGS[provider].wikidata?[]:(await titleSearchVariants(query).catch(()=>[])).filter(value=>!hasHangul(value)).map(titleCompareKey).filter(value=>value.length>=6);",
        "const english=dinoKoreanSearch.isKoreanInitialQuery(query)?[]:CATALOGS[provider].wikidata?[]:(await titleSearchVariants(query).catch(()=>[])).filter(value=>!hasHangul(value)).map(titleCompareKey).filter(value=>value.length>=6);",
    )?;
    replace_unique(
        &mut main,
        "const seen=new Set(korean),byEnglish=english.length?items.filter(item=>!seen.has(item)&&english.some(value=>titleCompareKey(item.title).includes(value))):[];",
        "const byEnglish=english.length?items.filter(item=>english.some(value=>titleCompareKey(item.title).includes(value))):[];",
    )?;
    replace_unique(
        &mut main,
        "return [...korean,...byEnglish].slice(0,60).map(({slugTitle,popularity,...item})=>item);",
        "const seenIds=new Set(),ordered=[];for(const item of [...korean,...byEnglish]){const rawId=item?.id,id=typeof rawId==='string'||typeof rawId==='number'?String(rawId).trim():'';if(!id){ordered.push(item);continue}const key=JSON.stringify([String(provider),id]);if(seenIds.has(key))continue;seenIds.add(key);ordered.push(item)}return ordered.slice(0,60).map(({slugTitle,popularity,...item})=>item);",
    )?;
    replace_unique(
        &mut main,
        "async function anilistMedia(title,anime){",
        &format!("async function anilistMedia(title,anime){{{newline}  const dinoKoreanSearch = require('./dino-korean-search.cjs');"),
    )?;
    replace_unique(
        &mut main,
        "  // Without an ID, prefer an exact title match, then a TV series: the top hit can be a spin-off",
        "  // Without an ID, require an exact title, native-title or synonym match to avoid selecting",
    )?;
    replace_unique(
        &mut main,
        "  // (\"Frieren\" returns the mini anime first).",
        "  // an unrelated season or spin-off from AniList search rank.",
    )?;
    replace_unique(
        &mut main,
        "const query=`query($id:Int,$search:String){Page(perPage:5){media(id:$id,search:$search,type:ANIME,sort:SEARCH_MATCH){id idMal format synonyms title{romaji english}}}}`;",
        "const query=`query($id:Int,$search:String){Page(perPage:5){media(id:$id,search:$search,type:ANIME,sort:SEARCH_MATCH){id idMal format season seasonYear startDate{year} synonyms title{romaji english native}}}}`;",
    )?;
    replace_unique(
        &mut main,
        "const list=(await anilist(query,id?{id}:{search:String(title||'').replace(/…/g,'...')}))?.Page?.media||[],same=value=>titleCompareKey(value||'')===titleCompareKey(title);",
        "const list=(await anilist(query,id?{id}:{search:String(title||'').replace(/…/g,'...')}))?.Page?.media||[];",
    )?;
    replace_unique(
        &mut main,
        "return list.find(item=>same(item.title?.english)||same(item.title?.romaji))||list.find(item=>item.format==='TV')||list[0]||null;",
        "return dinoKoreanSearch.resolveAniListTitleCandidate(list,{title,anime,anilistId:id});",
    )?;
    replace_unique(
        &mut main,
        "if(media?.title?.english)variants.add(media.title.english);",
        "if(media){const titles=[media.title?.native,media.title?.english,media.title?.romaji,...(Array.isArray(media.synonyms)?media.synonyms:[])];for(const value of titles)if(typeof value==='string'&&value.trim().length<=240)variants.add(value.trim());const identity={anilistId:media.id,malId:media.idMal,year:media.seasonYear||media.startDate?.year,type:media.format,season:media.season,title_native:media.title?.native,title_english:media.title?.english,title_romaji:media.title?.romaji,synonyms:Array.isArray(media.synonyms)?media.synonyms:[]};for(const value of titles)if(typeof value==='string'&&value.trim().length<=240)titleVariantEvidence.push({term:value.trim(),kind:'anilist',identity})}",
    )?;
    replace_unique(
        &mut main,
        "function titleSearchVariants(query){",
        "function titleSearchVariantData(query){",
    )?;
    replace_unique(
        &mut main,
        "if(!text)return Promise.resolve([]);",
        "if(!text)return Promise.resolve({terms:[],evidence:[]});",
    )?;
    replace_unique(
        &mut main,
        "const promise=lookupTitleVariants(text);titleVariantCache.set(text,{time:Date.now(),promise});promise.catch(()=>titleVariantCache.delete(text));",
        "const promise=lookupTitleVariantData(text);titleVariantCache.set(text,{time:Date.now(),promise});promise.catch(()=>titleVariantCache.delete(text));",
    )?;
    replace_unique(
        &mut main,
        "async function lookupTitleVariants(text){",
        &format!("function titleSearchVariants(query){{return titleSearchVariantData(query).then(value=>value.terms)}}{newline}async function lookupTitleVariantData(text){{"),
    )?;
    replace_unique(
        &mut main,
        "const korean=hasHangul(text),variants=new Set(),key=titleCompareKey(text);",
        "const korean=hasHangul(text),variants=new Set(),titleVariantEvidence=[],key=titleCompareKey(text);",
    )?;
    replace_unique(
        &mut main,
        "for(const entry of Object.values(displayTitleStore())){",
        "for(const [storedKey,entry] of Object.entries(displayTitleStore())){",
    )?;
    replace_unique(
        &mut main,
        "if(from&&to&&titleCompareKey(from).includes(key))variants.add(to);",
        "if(from&&to&&titleCompareKey(from).includes(key)){variants.add(to);const split=storedKey.indexOf(':');if(split>0)titleVariantEvidence.push({term:to,kind:'source-item',provider:storedKey.slice(0,split),sourceId:storedKey.slice(split+1),titleKorean:from})}",
    )?;
    replace_unique(
        &mut main,
        "return [...variants].filter(value=>titleCompareKey(value)!==key).slice(0,30);",
        "const terms=[...variants].filter(value=>titleCompareKey(value)!==key).slice(0,30);return {terms,evidence:titleVariantEvidence.filter(item=>terms.includes(item.term)).slice(0,60)};",
    )?;
    replace_unique(
        &mut main,
        "ipcMain.handle('titles:variants',(_,query)=>titleSearchVariants(query).catch(()=>[]));",
        &format!("ipcMain.handle('titles:variants',(_,query)=>titleSearchVariants(query).catch(()=>[]));{newline}  ipcMain.handle('titles:variant-evidence',(_,query)=>titleSearchVariantData(query).catch(()=>({{terms:[],evidence:[]}})));"),
    )?;
    let mut preload = String::from_utf8(
        changes
            .get("electron/preload.cjs")
            .ok_or_else(|| fail("통합 검색 preload 누락"))?
            .clone(),
    )?;
    const TITLE_VARIANTS: &str = "  titleVariants: query => ipcRenderer.invoke('titles:variants', query),";
    const TITLE_VARIANT_EVIDENCE: &str =
        "  titleVariantEvidence: query => ipcRenderer.invoke('titles:variant-evidence', query),";
    let evidence_count = preload.matches(TITLE_VARIANT_EVIDENCE).count();
    match evidence_count {
        0 if !preload.contains("titleVariantEvidence:") => replace_unique(
            &mut preload,
            TITLE_VARIANTS,
            &format!("{TITLE_VARIANTS}{newline}{TITLE_VARIANT_EVIDENCE}"),
        )?,
        1 => replace_unique(&mut preload, TITLE_VARIANTS, TITLE_VARIANTS)?,
        _ => return Err(fail("제목 근거 preload 연결이 중복되어 통합 검색을 안전하게 연결할 수 없습니다.")),
    }
    add_provider_catalog_cancellation(&mut main, &mut preload, changes, newline)?;
    changes.insert("electron/preload.cjs".into(), preload.into_bytes());
    changes.insert("electron/main.cjs".into(), main.into_bytes());
    Ok(())
}

fn add_provider_catalog_cancellation(
    main: &mut String,
    preload: &mut String,
    changes: &mut BTreeMap<String, Vec<u8>>,
    newline: &str,
) -> Result<()> {
    if main.contains("dino:search:cancel") || preload.contains("dinoSearchRequestPrefix") {
        return Err(fail("통합 검색 취소 브리지가 이미 연결되어 있습니다."));
    }
    if PROVIDER_CATALOG_JOBS_MODULE.trim().is_empty() {
        return Err(fail("통합 검색 취소 모듈이 비어 있습니다."));
    }
    if let Some(packaged_module) = changes.get("electron/provider-catalog-jobs.cjs") {
        if packaged_module != PROVIDER_CATALOG_JOBS_MODULE.as_bytes() {
            return Err(fail("통합 검색 취소 모듈이 패치 입력과 일치하지 않습니다."));
        }
    } else {
        changes.insert(
            "electron/provider-catalog-jobs.cjs".into(),
            PROVIDER_CATALOG_JOBS_MODULE.as_bytes().to_vec(),
        );
    }
    insert(
        main,
        "let mainWindow = null;",
        &format!("{newline}require('./provider-catalog-jobs.cjs').installCancelableIpc({{ipcMain,fetchTargets:[globalThis,require('electron').net],maxConcurrent:6}});"),
    )?;
    insert(
        preload,
        "contextBridge.exposeInMainWorld('lilac', {",
        &format!("{SEARCH_CANCEL_PRELOAD}{newline}\n"),
    )?;
    replace_unique(
        preload,
        "  providerCatalog: (provider, query = '', offset = 0, sort = '') => ipcRenderer.invoke('provider:catalog', provider, query, offset, sort),",
        "  createSearchRequestId: () => createDinoSearchRequestId(),\n  cancelSearchRequest: (channel, requestId) => { if (!['provider:catalog', 'titles:variants', 'titles:variant-evidence'].includes(channel) || typeof requestId !== 'string' || !requestId.startsWith(dinoSearchRequestPrefix)) return false; ipcRenderer.send('dino:search:cancel', channel, requestId); return true; },\n  providerCatalog: (provider, query = '', offset = 0, sort = '', options = {}) => dinoSearchInvoke('provider:catalog', [provider, query, offset, sort], options),",
    )?;
    replace_unique(
        preload,
        "  titleVariants: query => ipcRenderer.invoke('titles:variants', query),",
        "  titleVariants: (query, options = {}) => dinoSearchInvoke('titles:variants', [query], options),",
    )?;
    replace_unique(
        preload,
        "  titleVariantEvidence: query => ipcRenderer.invoke('titles:variant-evidence', query),",
        "  titleVariantEvidence: (query, options = {}) => dinoSearchInvoke('titles:variant-evidence', [query], options),",
    )?;
    Ok(())
}

pub(crate) fn compose_selection(
    archive: &Archive,
    set: PatchSet,
) -> Result<BTreeMap<String, Vec<u8>>> {
    let version = archive.version()?;
    if set.contains(PatchId::AdultOnlyTab)
        && archive
            .files()
            .contains(&"electron/adult-catalog-metadata.cjs")
    {
        return Err(fail(
            "공식 원본에 야애니 메타데이터 모듈이 이미 있어 덮어쓸 수 없습니다.",
        ));
    }
    let mut changes = if set.contains(PatchId::IntegratedSearchProviderSwitch) {
        transaction::replacements(archive, &version)?
    } else {
        BTreeMap::new()
    };
    if set.contains(PatchId::IntegratedSearchProviderSwitch) {
        add_korean_catalog_search(&mut changes)?;
    }
    let mut required_paths = vec!["src/app.js", "src/index.html"];
    if set.contains(PatchId::AdultOnlyTab) {
        required_paths.extend([
            "electron/main.cjs",
            "electron/preload.cjs",
            "electron/anilist-client.cjs",
        ]);
    }
    for path in required_paths {
        if !changes.contains_key(path) {
            changes.insert(path.to_owned(), archive.read(path)?);
        }
    }
    if set.contains(PatchId::DoubleSpeedBuffering) {
        let original_proxy = archive.read("electron/flix-proxy.cjs")?;
        add_flix_prefetch_cancellation(&original_proxy, &mut changes)?;
    }
    if set.contains(PatchId::IntegratedSearchProviderSwitch)
        && archive.files().contains(&"src/detail-playback-info.js")
    {
        changes.insert(
            "src/detail-playback-info.js".to_owned(),
            archive.read("src/detail-playback-info.js")?,
        );
    }
    compose_selected_features(set, changes)
}

pub fn export(input: &Path, output: &Path) -> Result<Value> {
    let set = PatchSet::from_ids(&PatchId::ALL)?;
    export_selection(input, set, output)
}

pub fn export_selection(input: &Path, set: PatchSet, output: &Path) -> Result<Value> {
    let input_archive = Archive::open(input)?;
    let version = input_archive.version()?;
    let original_sha = transaction::sha(input)?;
    transaction::verify_identity(&input_archive, &version)?;
    if uses_registered_patch03_preview(&version, &original_sha, set)? {
        return export_registered_patch03_selection(input, set, output, &version, &original_sha);
    }
    let parent = output
        .parent()
        .filter(|p| !p.as_os_str().is_empty())
        .ok_or_else(|| fail("새 검증 폴더의 절대 경로를 지정하세요."))?;
    if !output.is_absolute() {
        return Err(fail("새 검증 폴더의 절대 경로를 지정하세요."));
    }
    asar::dir_only(parent)?;
    fs::create_dir(output)?;
    let original = output.join("original.asar");
    link_or_copy_original(input, &original)?;
    verify_preview_original_unchanged(input, &original, &original_sha)?;
    let archive = Archive::open(&original)?;
    transaction::verify_identity(&archive, &version)?;
    let changes = compose_selection(&archive, set)?;
    let staged = output.join("combined.asar.pending");
    archive.write_modified(&staged, &changes)?;
    let patched = Archive::open(&staged)?;
    for (name, expected) in &changes {
        if patched.read(name)? != *expected {
            return Err(fail(format!("내보낸 ASAR 데이터 불일치: {name}")));
        }
    }
    let patched_sha = transaction::sha(&staged)?;
    drop(patched);
    fs::rename(&staged, output.join("combined.asar"))?;
    let composition_id = set.id();
    let features: Vec<&str> = PatchId::ALL
        .into_iter()
        .filter(|id| set.contains(*id))
        .map(PatchId::code)
        .collect();
    let registered = registered_revision(set, &version, &original_sha, &patched_sha);
    let revision = json!({
        "id": revision_id(set, &version, &original_sha, &changes),
        "registered": registered.is_some(),
        "legacyRevision": registered.as_ref().and_then(|value| value["label"].as_str()),
        "classification": registered.as_ref().and_then(|value| value["classification"].as_str()).unwrap_or("UNREGISTERED_PREVIEW"),
        "evidence": registered.as_ref().and_then(|value| value["evidence"].as_str()),
        "changedFileHashes": changed_file_hashes(&changes)
    });
    let receipt = json!({
        "receiptSchemaVersion": RECEIPT_SCHEMA_VERSION,
        "status":"EXPORTED", "version":version, "compositionId":composition_id,
        "features":features, "installable":false,
        "originalSha256":original_sha, "combinedSha256":patched_sha,
        "changedFiles":changes.keys().collect::<Vec<_>>(),
        "revision": revision
    });
    // Recheck both paths after the full archive read/write. Either directory
    // entry can be replaced during export, even when it was a hard link at the
    // start, so neither path inherits verification from the earlier check.
    verify_preview_original_unchanged(input, &original, &original_sha)?;
    fs::write(
        output.join("receipt.json"),
        serde_json::to_vec_pretty(&receipt)?,
    )?;
    Ok(receipt)
}

fn export_registered_patch03_selection(
    input: &Path,
    set: PatchSet,
    output: &Path,
    version: &str,
    original_sha: &str,
) -> Result<Value> {
    let parent = output
        .parent()
        .filter(|path| !path.as_os_str().is_empty())
        .ok_or_else(|| fail("새 검증 폴더의 절대 경로를 지정하세요."))?;
    if !output.is_absolute() {
        return Err(fail("새 검증 폴더의 절대 경로를 지정하세요."));
    }
    asar::dir_only(parent)?;

    let module_ids = crate::patch03_registry::production_registry().registered_ids();
    let source_archive = Archive::open(input)?;
    let source_plan = transaction::compose_registered_preview_plan(
        &source_archive,
        input,
        set,
        &module_ids,
    )?;
    if source_plan.version != version
        || !source_plan.original_sha256.eq_ignore_ascii_case(original_sha)
    {
        return Err(fail("Patch 03 프리뷰 생성 중 공식 원본이 변경됐습니다."));
    }
    if !source_plan.removals.is_empty() {
        return Err(fail(
            "선택한 Patch 03 모듈이 기존 ASAR 파일 제거를 요구해 개발 ASAR 프리뷰에서 중단했습니다.",
        ));
    }

    fs::create_dir(output)?;
    let original_path = output.join("original.asar");
    link_or_copy_original(input, &original_path)?;
    verify_preview_original_unchanged(input, &original_path, original_sha)?;
    let original_archive = Archive::open(&original_path)?;
    transaction::verify_identity(&original_archive, version)?;
    let plan = transaction::compose_registered_preview_plan(
        &original_archive,
        &original_path,
        set,
        &module_ids,
    )?;
    if plan.revision_id != source_plan.revision_id
        || plan.changed_file_hashes != source_plan.changed_file_hashes
        || plan.excluded_module_ids != source_plan.excluded_module_ids
        || !plan.removals.is_empty()
    {
        return Err(fail("Patch 03 프리뷰 복사본의 생성 계획이 입력 ASAR 계획과 다릅니다."));
    }

    let staged_path = output.join("combined.asar.pending");
    original_archive.write_modified_with_removals(&staged_path, &plan.changes, &plan.removals)?;
    let combined_sha = transaction::validate_registered_preview_output(
        &original_archive,
        &staged_path,
        &plan,
    )?;
    fs::rename(&staged_path, output.join("combined.asar"))?;

    let features = PatchId::ALL
        .into_iter()
        .filter(|id| set.contains(*id))
        .map(PatchId::code)
        .collect::<Vec<_>>();
    let changed_file_hashes = plan
        .changed_file_hashes
        .iter()
        .map(|(path, sha256)| json!({"path":path,"sha256":sha256}))
        .collect::<Vec<_>>();
    let receipt = json!({
        "receiptSchemaVersion": REGISTERED_MODULE_RECEIPT_SCHEMA_VERSION,
        "compositionMode": "registered-patch03-development-preview",
        "status": "EXPORTED",
        "version": version,
        "compositionId": set.id(),
        "features": features,
        "installable": false,
        "registered": false,
        "originalSha256": original_sha,
        "combinedSha256": combined_sha,
        "changedFiles": plan.changes.keys().collect::<Vec<_>>(),
        "patch03ModuleIds": module_ids,
        "patch03ManifestSha256": plan.module_manifest_sha256,
        "excludedPatch03ModuleIds": plan.excluded_module_ids,
        "revision": {
            "id": plan.revision_id,
            "registered": false,
            "classification": "DEVELOPMENT_PREVIEW_NOT_INSTALLABLE",
            "changedFileHashes": changed_file_hashes
        }
    });
    verify_preview_original_unchanged(input, &original_path, original_sha)?;
    fs::write(
        output.join("receipt.json"),
        serde_json::to_vec_pretty(&receipt)?,
    )?;
    Ok(receipt)
}

fn validate_registered_patch03_preview(
    directory: &Path,
    receipt: &Value,
    set: PatchSet,
    original: &Archive,
    combined: &Archive,
    digest: &str,
) -> Result<()> {
    if receipt_schema(receipt)? != REGISTERED_MODULE_RECEIPT_SCHEMA_VERSION
        || receipt["compositionMode"] != "registered-patch03-development-preview"
        || receipt["installable"] != false
        || receipt["registered"] != false
        || !set.contains(PatchId::DoubleSpeedBuffering)
    {
        return Err(fail("Patch 03 개발 프리뷰 기록이 설치 불가 상태와 일치하지 않습니다."));
    }
    let version = receipt["version"]
        .as_str()
        .ok_or_else(|| fail("프리뷰 원본 버전이 없습니다."))?;
    let original_sha = receipt["originalSha256"]
        .as_str()
        .ok_or_else(|| fail("프리뷰 원본 지문이 없습니다."))?;
    validate_v068_source_identity(version, original_sha)?;
    transaction::verify_identity(original, version)?;
    if combined.version()? != version {
        return Err(fail("Patch 03 프리뷰 ASAR의 앱 버전이 원본과 다릅니다."));
    }
    let module_ids = receipt["patch03ModuleIds"]
        .as_array()
        .ok_or_else(|| fail("Patch 03 모듈 목록이 없습니다."))?
        .iter()
        .map(|value| {
            value
                .as_str()
                .map(str::to_owned)
                .ok_or_else(|| fail("Patch 03 모듈 ID가 잘못됐습니다."))
        })
        .collect::<Result<Vec<_>>>()?;
    if module_ids.is_empty()
        || module_ids.windows(2).any(|pair| pair[0] >= pair[1])
        || module_ids.iter().cloned().collect::<BTreeSet<_>>()
            != crate::patch03_registry::production_registry().registered_ids()
    {
        return Err(fail("Patch 03 프리뷰 모듈 목록이 현재 운영 registry와 다릅니다."));
    }
    let module_selection = module_ids.iter().cloned().collect::<BTreeSet<_>>();
    let original_path = directory.join("original.asar");
    let plan = transaction::compose_registered_preview_plan(
        original,
        &original_path,
        set,
        &module_selection,
    )?;
    let changed_paths = plan.changes.keys().map(String::as_str).collect::<Vec<_>>();
    let recorded_paths = receipt["changedFiles"]
        .as_array()
        .ok_or_else(|| fail("변경 파일 목록이 없습니다."))?
        .iter()
        .map(|value| {
            value
                .as_str()
                .ok_or_else(|| fail("변경 파일 경로가 잘못됐습니다."))
        })
        .collect::<Result<Vec<_>>>()?;
    let expected_hashes = plan
        .changed_file_hashes
        .iter()
        .map(|(path, sha256)| json!({"path":path,"sha256":sha256}))
        .collect::<Vec<_>>();
    if plan.version != version
        || !plan.original_sha256.eq_ignore_ascii_case(original_sha)
        || receipt["patch03ManifestSha256"] != plan.module_manifest_sha256
        || plan.revision_id != receipt["revision"]["id"].as_str().unwrap_or("")
        || receipt["revision"]["registered"] != false
        || receipt["revision"]["classification"] != "DEVELOPMENT_PREVIEW_NOT_INSTALLABLE"
        || receipt["revision"]["changedFileHashes"] != json!(expected_hashes)
        || receipt["excludedPatch03ModuleIds"] != json!(plan.excluded_module_ids)
        || recorded_paths != changed_paths
        || !plan.removals.is_empty()
    {
        return Err(fail("Patch 03 프리뷰 기록이 현재 모듈별 생성 결과와 다릅니다."));
    }
    let actual_sha = transaction::validate_registered_preview_output(
        original,
        &directory.join("combined.asar"),
        &plan,
    )?;
    if !actual_sha.eq_ignore_ascii_case(digest) {
        return Err(fail("Patch 03 프리뷰 ASAR가 검증한 생성 계획과 다릅니다."));
    }
    Ok(())
}

/// Builds an offline, noninstallable preview from the pinned official v0.5.68
/// ASAR using only the isolated Patch 03 candidate registry. It never opens an
/// installation root and never writes a backup, ledger, or user profile.
#[cfg(feature = "isolated-validation-candidates")]
pub fn export_validation_candidate_preview(
    input: &Path,
    selected_modules: &BTreeSet<String>,
    output: &Path,
) -> Result<Value> {
    use crate::patch03_registry::ModuleArtifact;

    if selected_modules.is_empty() {
        return Err(fail("선택할 Patch 03 검증 모듈을 지정하세요."));
    }
    if !output.is_absolute() {
        return Err(fail("새 검증 폴더의 절대 경로를 지정하세요."));
    }
    let parent = output
        .parent()
        .filter(|path| !path.as_os_str().is_empty())
        .ok_or_else(|| fail("새 검증 폴더의 부모 경로를 지정하세요."))?;
    asar::dir_only(parent)?;
    asar::file_only(input)?;

    let source_sha256 = transaction::sha(input)?;
    let source = Archive::open(input)?;
    let version = source.version()?;
    transaction::verify_identity(&source, &version)?;
    validate_v068_candidate_source_identity(&version, &source_sha256)?;

    let registry = crate::patch03_registry::isolated_validation_candidate_registry();
    let source_scope = registry.validation_candidate_file_scope();
    let source_artifact = ModuleArtifact {
        files: source_scope
            .iter()
            .filter(|path| source.contains(path))
            .map(|path| Ok((path.clone(), source.read(path)?)))
            .collect::<Result<BTreeMap<_, _>>>()?,
    };
    let prepared = registry
        .prepare(
            &source_artifact,
            selected_modules,
            &BTreeMap::new(),
            None,
        )
        .map_err(|error| fail(error.to_string()))?;
    let (replacements, removals) =
        validation_candidate_changes(&source_artifact, &prepared.artifact);
    if replacements.is_empty() && removals.is_empty() {
        return Err(fail("Patch 03 후보가 생성할 변경 파일이 없습니다."));
    }

    fs::create_dir(output)?;
    let candidate_path = output.join("candidate.asar");
    source.write_modified_with_removals(&candidate_path, &replacements, &removals)?;
    let candidate = Archive::open(&candidate_path)?;
    let changed_paths = replacements
        .keys()
        .cloned()
        .chain(removals.iter().cloned())
        .collect::<BTreeSet<_>>();
    source.verify_unchanged_entries(&candidate, &changed_paths)?;
    for (path, expected) in &replacements {
        if candidate.read(path)? != *expected {
            return Err(fail(format!("Patch 03 후보 ASAR 파일 검증 실패: {path}")));
        }
    }
    if removals.iter().any(|path| candidate.contains(path)) {
        return Err(fail("제거 대상으로 계산한 파일이 후보 ASAR에 남아 있습니다."));
    }
    let candidate_sha256 = transaction::sha(&candidate_path)?;
    if transaction::sha(input)? != source_sha256 {
        return Err(fail("프리뷰 생성 중 공식 v0.5.68 입력 ASAR가 변경됐습니다."));
    }

    let changed_file_hashes = replacements
        .iter()
        .map(|(path, bytes)| json!({ "path": path, "sha256": sha256_bytes(bytes) }))
        .collect::<Vec<_>>();
    let receipt = json!({
        "receiptSchemaVersion": 1,
        "kind": "PATCH03_ISOLATED_CANDIDATE_PREVIEW",
        "status": "EXPORTED",
        "officialVersion": version,
        "sourceSha256": source_sha256,
        "candidateSha256": candidate_sha256,
        "installable": false,
        "registered": false,
        "selectedModuleIds": prepared.ordered_ids,
        "officiallyExcludedModuleIds": prepared.excluded_ids,
        "moduleLedger": prepared.ledger.to_json(),
        "changedFiles": changed_paths,
        "changedFileHashes": changed_file_hashes
    });
    fs::write(
        output.join("receipt.json"),
        serde_json::to_vec_pretty(&receipt)?,
    )?;
    Ok(receipt)
}

#[cfg(feature = "isolated-validation-candidates")]
fn validate_v068_candidate_source_identity(version: &str, sha256: &str) -> Result<()> {
    validate_v068_source_identity(version, sha256)
}

fn validate_v068_source_identity(version: &str, sha256: &str) -> Result<()> {
    if version != "0.5.68" || !sha256.eq_ignore_ascii_case(OFFICIAL_V068_SOURCE_SHA256) {
        return Err(fail(
            "공식 v0.5.68 프리뷰는 지문이 고정된 원본 ASAR만 허용합니다.",
        ));
    }
    Ok(())
}

fn uses_registered_patch03_preview(version: &str, sha256: &str, set: PatchSet) -> Result<bool> {
    if !set.contains(PatchId::DoubleSpeedBuffering) {
        return Ok(false);
    }
    if version != "0.5.68" {
        return Err(fail(
            "레거시 Flix Patch 03은 기존 설치 인식과 복원에만 사용합니다. 신규 Patch 03 프리뷰는 검증된 v0.5.68 등록 모듈 경로가 필요합니다.",
        ));
    }
    validate_v068_source_identity(version, sha256)?;
    Ok(true)
}

#[cfg(feature = "isolated-validation-candidates")]
fn validation_candidate_changes(
    source: &crate::patch03_registry::ModuleArtifact,
    result: &crate::patch03_registry::ModuleArtifact,
) -> (BTreeMap<String, Vec<u8>>, BTreeSet<String>) {
    let mut replacements = BTreeMap::new();
    let mut removals = BTreeSet::new();
    for (path, bytes) in &result.files {
        if source.files.get(path) != Some(bytes) {
            replacements.insert(path.clone(), bytes.clone());
        }
    }
    for path in source.files.keys() {
        if !result.files.contains_key(path) {
            removals.insert(path.clone());
        }
    }
    (replacements, removals)
}

#[cfg(all(test, feature = "isolated-validation-candidates"))]
mod validation_candidate_preview_tests {
    use super::*;
    use crate::patch03_registry::ModuleArtifact;

    #[test]
    fn candidate_preview_accepts_only_the_pinned_v068_source_identity() {
        assert!(validate_v068_candidate_source_identity(
            "0.5.68",
            OFFICIAL_V068_SOURCE_SHA256
        )
        .is_ok());
        assert!(validate_v068_candidate_source_identity(
            "0.5.67",
            OFFICIAL_V068_SOURCE_SHA256
        )
        .is_err());
        assert!(validate_v068_candidate_source_identity("0.5.68", &"0".repeat(64)).is_err());
    }

    #[test]
    fn candidate_preview_diff_tracks_replacements_additions_and_removals() {
        let source = ModuleArtifact {
            files: BTreeMap::from([
                ("src/app.js".into(), b"old".to_vec()),
                ("src/remove.js".into(), b"remove".to_vec()),
                ("src/stable.js".into(), b"stable".to_vec()),
            ]),
        };
        let result = ModuleArtifact {
            files: BTreeMap::from([
                ("src/app.js".into(), b"new".to_vec()),
                ("src/add.js".into(), b"added".to_vec()),
                ("src/stable.js".into(), b"stable".to_vec()),
            ]),
        };
        let (replacements, removals) = validation_candidate_changes(&source, &result);
        assert_eq!(
            replacements,
            BTreeMap::from([
                ("src/add.js".into(), b"added".to_vec()),
                ("src/app.js".into(), b"new".to_vec()),
            ])
        );
        assert_eq!(removals, BTreeSet::from(["src/remove.js".into()]));
    }
}

fn link_or_copy_original(input: &Path, output: &Path) -> Result<bool> {
    // Preview folders keep the original.asar path for receipt verification, but
    // linking the verified source avoids writing another 100+ MiB copy
    // whenever several revisions are exported on the same volume.
    if fs::hard_link(input, output).is_ok() {
        return Ok(true);
    } else {
        fs::copy(input, output)?;
    }
    Ok(false)
}

fn verify_preview_original_unchanged(
    input: &Path,
    preview: &Path,
    expected_sha: &str,
) -> Result<()> {
    // A hard link shares bytes while both directory entries still identify the
    // same file, but the preview path can be replaced after link creation. Check
    // both paths on every boundary so a replaced original.asar cannot inherit
    // the earlier hard-link flag and pass receipt generation unchecked.
    if transaction::sha(input)? != expected_sha || transaction::sha(preview)? != expected_sha {
        return Err(fail(
            "프리뷰 생성 중 공식 원본 ASAR가 변경되어 결과를 확정하지 않았습니다.",
        ));
    }
    Ok(())
}

fn receipt_schema(receipt: &Value) -> Result<u64> {
    match receipt.get("receiptSchemaVersion") {
        None => Ok(1),
        Some(value) => match value.as_u64() {
            Some(
                schema @ (1 | RECEIPT_SCHEMA_VERSION | REGISTERED_MODULE_RECEIPT_SCHEMA_VERSION),
            ) => Ok(schema),
            _ => Err(fail("통합 ASAR 기록 스키마 버전이 잘못됐습니다.")),
        },
    }
}

fn receipt_set(receipt: &Value) -> Result<PatchSet> {
    let schema = receipt_schema(receipt)?;
    let version = receipt["version"]
        .as_str()
        .ok_or_else(|| fail("프리뷰 원본 버전이 없습니다."))?;
    let original_sha = receipt["originalSha256"]
        .as_str()
        .ok_or_else(|| fail("프리뷰 원본 지문이 없습니다."))?;
    if receipt["status"] != "EXPORTED"
        || version.is_empty()
        || version.len() > 48
        || original_sha.len() != 64
        || !original_sha.bytes().all(|byte| byte.is_ascii_hexdigit())
        || !matches!(schema, 1 | RECEIPT_SCHEMA_VERSION | REGISTERED_MODULE_RECEIPT_SCHEMA_VERSION)
        || (schema >= RECEIPT_SCHEMA_VERSION
            && receipt.get("installable") != Some(&Value::Bool(false)))
        || receipt
            .get("installable")
            .is_some_and(|value| value != &Value::Bool(false))
    {
        return Err(fail("지원되지 않는 통합 ASAR 기록입니다."));
    }
    let features = receipt["features"]
        .as_array()
        .ok_or_else(|| fail("프리뷰 기능 목록이 없습니다."))?;
    let codes = features
        .iter()
        .map(|feature| {
            feature
                .as_str()
                .ok_or_else(|| fail("프리뷰 기능 ID가 잘못됐습니다."))
        })
        .collect::<Result<Vec<_>>>()?;
    let parsed = PatchSet::parse_id(&codes.join("+")).map_err(|error| fail(error))?;
    let expected: Vec<&str> = PatchId::ALL
        .into_iter()
        .filter(|id| parsed.contains(*id))
        .map(PatchId::code)
        .collect();
    let parsed_id = parsed.id();
    let composition_id_matches = receipt
        .get("compositionId")
        .is_none_or(|value| value.as_str() == Some(parsed_id.as_str()));
    if codes != expected || !composition_id_matches {
        return Err(fail("프리뷰 기능과 조합 ID가 일치하지 않습니다."));
    }
    Ok(parsed)
}

fn validate_revision_receipt(
    receipt: &Value,
    set: PatchSet,
    archive: &Archive,
    digest: &str,
) -> Result<()> {
    let schema = receipt_schema(receipt)?;
    if schema == 1 {
        return Ok(());
    }
    let revision = receipt
        .get("revision")
        .ok_or_else(|| fail("패치 개정판 기록이 없습니다."))?;
    let revision_id_expected = revision["id"]
        .as_str()
        .filter(|value| {
            value.starts_with("sha256:")
                && value.len() == 71
                && value[7..].bytes().all(|byte| byte.is_ascii_hexdigit())
        })
        .ok_or_else(|| fail("패치 개정판 ID 형식이 잘못됐습니다."))?;
    let path_values = receipt["changedFiles"]
        .as_array()
        .ok_or_else(|| fail("변경 파일 목록이 없습니다."))?;
    let digest_values = revision["changedFileHashes"]
        .as_array()
        .ok_or_else(|| fail("변경 파일 지문 목록이 없습니다."))?;
    if path_values.len() != digest_values.len() || path_values.is_empty() {
        return Err(fail("패치 개정판 파일 목록이 서로 일치하지 않습니다."));
    }

    let mut changed = BTreeMap::new();
    let mut previous: Option<String> = None;
    for (path_value, digest_value) in path_values.iter().zip(digest_values) {
        let path = path_value
            .as_str()
            .ok_or_else(|| fail("변경 파일 경로가 잘못됐습니다."))?;
        let file_sha = digest_value["sha256"]
            .as_str()
            .filter(|value| value.len() == 64 && value.bytes().all(|byte| byte.is_ascii_hexdigit()))
            .ok_or_else(|| fail("변경 파일 SHA-256 형식이 잘못됐습니다."))?;
        if digest_value["path"] != path
            || path.is_empty()
            || path.contains('\\')
            || path
                .split('/')
                .any(|part| part.is_empty() || part == "." || part == "..")
            || previous.as_deref().is_some_and(|value| value >= path)
        {
            return Err(fail("개정판 경로 목록이 잘못됐거나 정렬되지 않았습니다."));
        }
        let bytes = archive.read(path)?;
        if !sha256_bytes(&bytes).eq_ignore_ascii_case(file_sha) {
            return Err(fail(format!("개정판 파일 지문이 다릅니다: {path}")));
        }
        previous = Some(path.to_owned());
        changed.insert(path.to_owned(), bytes);
    }

    let version = receipt["version"]
        .as_str()
        .ok_or_else(|| fail("프리뷰 원본 버전이 없습니다."))?;
    let original_sha = receipt["originalSha256"]
        .as_str()
        .ok_or_else(|| fail("프리뷰 원본 지문이 없습니다."))?;
    if revision_id_expected != revision_id(set, version, original_sha, &changed) {
        return Err(fail("패치 개정판 ID가 파일 지문과 다릅니다."));
    }
    let registered = registered_revision(set, version, original_sha, digest);
    let expected_label = registered
        .as_ref()
        .and_then(|value| value["label"].as_str());
    let expected_classification = registered
        .as_ref()
        .and_then(|value| value["classification"].as_str())
        .unwrap_or("UNREGISTERED_PREVIEW");
    if revision["legacyRevision"].as_str() != expected_label
        || revision["classification"] != expected_classification
        || revision["registered"].as_bool() != Some(registered.is_some())
        || revision["evidence"].as_str()
            != registered
                .as_ref()
                .and_then(|value| value["evidence"].as_str())
    {
        return Err(fail(format!(
            "조합 {}의 등록 개정판 표기가 결과 지문과 다릅니다.",
            set.id()
        )));
    }
    Ok(())
}

fn validate_selection_receipt(
    receipt: &Value,
    set: PatchSet,
    original: &Archive,
    combined: &Archive,
    digest: &str,
) -> Result<()> {
    if receipt_schema(receipt)? != RECEIPT_SCHEMA_VERSION {
        return Ok(());
    }
    let version = receipt["version"]
        .as_str()
        .ok_or_else(|| fail("프리뷰 원본 버전이 없습니다."))?;
    let original_sha = receipt["originalSha256"]
        .as_str()
        .ok_or_else(|| fail("프리뷰 원본 지문이 없습니다."))?;
    transaction::verify_identity(original, version)?;
    let recorded_paths: Vec<&str> = receipt["changedFiles"]
        .as_array()
        .ok_or_else(|| fail("변경 파일 목록이 없습니다."))?
        .iter()
        .map(|value| {
            value
                .as_str()
                .ok_or_else(|| fail("변경 파일 경로가 잘못됐습니다."))
        })
        .collect::<Result<Vec<_>>>()?;

    // A registered historical receipt must be checked against its pinned
    // revision manifest. Re-composing it with today's source would silently
    // make legitimate r1 receipts unreadable after an r2 update.
    let registered = crate::patch_set::registered_revisions_for(set, version)
        .into_iter()
        .find(|revision| {
            original_sha.eq_ignore_ascii_case(revision.fingerprint.original_sha256)
                && digest.eq_ignore_ascii_case(revision.fingerprint.result_sha256)
        });
    let latest = crate::patch_set::latest_installable_revision_for(set, version, original_sha);
    if let (Some(revision), Some(latest)) = (registered, latest) {
        if revision.number < latest.number {
            let expected_paths = revision.fingerprint.changed_files;
            if recorded_paths != expected_paths {
                return Err(fail("기록된 변경 파일이 등록된 과거 개정판과 다릅니다."));
            }
            let mut expected_entries: BTreeSet<String> =
                original.files().into_iter().map(str::to_owned).collect();
            expected_entries.extend(expected_paths.iter().map(|path| (*path).to_owned()));
            let combined_entries: BTreeSet<String> =
                combined.files().into_iter().map(str::to_owned).collect();
            if combined_entries != expected_entries {
                return Err(fail(
                    "과거 개정판 ASAR 내부 파일 구성이 등록된 매니페스트와 다릅니다.",
                ));
            }
            return Ok(());
        }
    }

    let expected_changes = compose_selection(original, set)?;
    let expected_paths: Vec<&str> = expected_changes.keys().map(String::as_str).collect();
    if recorded_paths != expected_paths {
        return Err(fail("기록된 변경 파일이 선택 조합의 구성 파일과 다릅니다."));
    }
    for (path, expected) in &expected_changes {
        if combined.read(path)? != *expected {
            return Err(fail(format!(
                "선택 조합 파일이 생성 결과와 다릅니다: {path}"
            )));
        }
    }
    let mut expected_entries: BTreeSet<String> =
        original.files().into_iter().map(str::to_owned).collect();
    expected_entries.extend(expected_changes.keys().cloned());
    let combined_entries: BTreeSet<String> =
        combined.files().into_iter().map(str::to_owned).collect();
    if combined_entries != expected_entries {
        return Err(fail("ASAR 내부 파일 구성이 선택 조합의 예상과 다릅니다."));
    }
    Ok(())
}

fn receipt_digest(receipt: &Value) -> Result<&str> {
    let _set = receipt_set(receipt)?;
    let digest = receipt["combinedSha256"]
        .as_str()
        .filter(|hash| {
            hash.len() == 64
                && hash
                    .bytes()
                    .all(|c| c.is_ascii_digit() || (b'A'..=b'F').contains(&c))
        })
        .ok_or_else(|| fail("통합 ASAR 지문 형식이 잘못됐습니다."))?;
    if digest.eq_ignore_ascii_case(receipt["originalSha256"].as_str().unwrap_or("")) {
        return Err(fail("통합 ASAR 지문이 공식 원본과 같습니다."));
    }
    Ok(digest)
}

/// Receipt consistency only. A receipt is not trusted install authorization.
pub fn verify_export(directory: &Path) -> Result<Value> {
    asar::dir_only(directory)?;
    let record = directory.join("receipt.json");
    if asar::file_only(&record)?.len() > 16 * 1024 {
        return Err(fail("통합 ASAR 기록 크기가 제한을 초과했습니다."));
    }
    let receipt: Value = serde_json::from_slice(&fs::read(&record)?)?;
    let schema = receipt_schema(&receipt)?;
    let set = receipt_set(&receipt)?;
    let digest = receipt_digest(&receipt)?;
    let original_path = directory.join("original.asar");
    let combined_path = directory.join("combined.asar");
    let original_sha = receipt["originalSha256"]
        .as_str()
        .ok_or_else(|| fail("프리뷰 원본 지문이 없습니다."))?;
    if transaction::sha(&original_path)? != original_sha
        || transaction::sha(&combined_path)? != digest
    {
        return Err(fail("통합 ASAR 또는 원본 복사본의 지문이 기록과 다릅니다."));
    }
    let original = Archive::open(&original_path)?;
    let archive = Archive::open(&combined_path)?;
    if schema == REGISTERED_MODULE_RECEIPT_SCHEMA_VERSION {
        validate_registered_patch03_preview(directory, &receipt, set, &original, &archive, digest)?;
    } else {
        validate_revision_receipt(&receipt, set, &archive, digest)?;
        validate_selection_receipt(&receipt, set, &original, &archive, digest)?;
    }
    Ok(json!({
        "status":"PREVIEW_HASHES_MATCH", "installable":false,
        "compositionId":set.id(),
        "features":PatchId::ALL.into_iter().filter(|id| set.contains(*id)).map(PatchId::code).collect::<Vec<_>>(),
        "registered":false,
        "patch03Modules":receipt.get("patch03ModuleIds").cloned().unwrap_or(Value::Null),
        "originalSha256":original_sha, "combinedSha256":digest
    }))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn v068_patch03_preview_uses_registered_modules_without_relaxing_legacy_flix_identity() {
        let full_set = PatchSet::parse_id("01+02+03").unwrap();
        let patch01_02 = PatchSet::parse_id("01+02").unwrap();
        let legacy_v065 = PatchSet::parse_id("01+02+03").unwrap();

        assert!(uses_registered_patch03_preview(
            "0.5.68",
            OFFICIAL_V068_SOURCE_SHA256,
            full_set,
        )
        .unwrap());
        assert!(!uses_registered_patch03_preview(
            "0.5.68",
            OFFICIAL_V068_SOURCE_SHA256,
            patch01_02,
        )
        .unwrap());
        assert!(uses_registered_patch03_preview(
            crate::patch_set::VERIFIED_APP_VERSION,
            crate::patch_set::OFFICIAL_V065_SHA256,
            legacy_v065,
        )
        .is_err());
        assert!(uses_registered_patch03_preview(
            "0.5.68",
            &"0".repeat(64),
            full_set,
        )
        .is_err());
    }

    #[test]
    fn original_preview_uses_hard_link_when_available_and_copy_fallback_otherwise() {
        let nonce = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let root = std::env::temp_dir().join(format!(
            "dinopatch-original-link-{}-{nonce}",
            std::process::id()
        ));
        fs::create_dir_all(&root).unwrap();
        let source = root.join("source.asar");
        let output = root.join("original.asar");
        let probe = root.join("hard-link-probe.asar");
        fs::write(&source, b"immutable test archive").unwrap();
        let hard_links_supported = fs::hard_link(&source, &probe).is_ok();
        if probe.exists() {
            fs::remove_file(&probe).unwrap();
        }

        let original_sha = transaction::sha(&source).unwrap();
        let original_is_hard_link = link_or_copy_original(&source, &output).unwrap();
        assert_eq!(original_is_hard_link, hard_links_supported);
        verify_preview_original_unchanged(&source, &output, &original_sha).unwrap();
        assert_eq!(fs::read(&output).unwrap(), b"immutable test archive");
        fs::write(&source, b"changed temporary source").unwrap();
        assert_eq!(
            fs::read(&output).unwrap(),
            if hard_links_supported {
                b"changed temporary source".as_slice()
            } else {
                b"immutable test archive".as_slice()
            }
        );
        assert!(verify_preview_original_unchanged(&source, &output, &original_sha).is_err());
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn preview_original_path_replacement_is_rejected_even_after_hard_link_creation() {
        let nonce = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let root = std::env::temp_dir().join(format!(
            "dinopatch-preview-path-replacement-{}-{nonce}",
            std::process::id()
        ));
        fs::create_dir_all(&root).unwrap();
        let source = root.join("source.asar");
        let output = root.join("original.asar");
        fs::write(&source, b"verified official archive").unwrap();
        let expected = transaction::sha(&source).unwrap();
        let was_hard_link = link_or_copy_original(&source, &output).unwrap();
        assert!(was_hard_link, "this regression must exercise an actual hard link");
        verify_preview_original_unchanged(&source, &output, &expected).unwrap();

        // Replacing the path removes its relationship to the verified source.
        // The old check trusted the stale `was_hard_link` boolean and skipped
        // this path's contents, allowing different bytes to be receipted.
        fs::remove_file(&output).unwrap();
        fs::write(&output, b"unverified replacement").unwrap();
        assert!(verify_preview_original_unchanged(&source, &output, &expected).is_err());
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn deleting_and_recreating_the_source_path_requires_verified_contents() {
        let nonce = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let root = std::env::temp_dir().join(format!(
            "dinopatch-preview-source-delete-{}-{nonce}",
            std::process::id()
        ));
        fs::create_dir_all(&root).unwrap();
        let source = root.join("source.asar");
        let output = root.join("original.asar");
        fs::write(&source, b"verified official archive").unwrap();
        let expected = transaction::sha(&source).unwrap();
        let _was_hard_link = link_or_copy_original(&source, &output).unwrap();
        fs::remove_file(&source).unwrap();
        assert!(verify_preview_original_unchanged(&source, &output, &expected).is_err());

        // A recreated path is acceptable only when both it and the preview
        // still contain the exact verified source bytes.
        fs::write(&source, b"verified official archive").unwrap();
        verify_preview_original_unchanged(&source, &output, &expected).unwrap();
        fs::write(&source, b"replacement source generation").unwrap();
        assert!(verify_preview_original_unchanged(&source, &output, &expected).is_err());
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn source_path_recreation_and_copy_fallback_keep_content_integrity_checks() {
        let nonce = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let root = std::env::temp_dir().join(format!(
            "dinopatch-preview-source-recreation-{}-{nonce}",
            std::process::id()
        ));
        fs::create_dir_all(&root).unwrap();
        let source = root.join("source.asar");
        let old_source = root.join("source.old.asar");
        let output = root.join("original.asar");
        fs::write(&source, b"verified official archive").unwrap();
        let expected = transaction::sha(&source).unwrap();
        let _was_hard_link = link_or_copy_original(&source, &output).unwrap();
        fs::rename(&source, &old_source).unwrap();
        fs::write(&source, b"different source generation").unwrap();
        assert!(verify_preview_original_unchanged(&source, &output, &expected).is_err());

        let fallback = root.join("copy-fallback.asar");
        fs::copy(&old_source, &fallback).unwrap();
        assert_eq!(transaction::sha(&fallback).unwrap(), expected);
        verify_preview_original_unchanged(&old_source, &fallback, &expected).unwrap();
        fs::write(&fallback, b"copy path replacement").unwrap();
        assert!(verify_preview_original_unchanged(&old_source, &fallback, &expected).is_err());
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn preview_receipt_accepts_valid_selections_but_never_authorizes_install() {
        let mut receipt = json!({
            "status":"EXPORTED", "version":"0.5.65", "compositionId":"01+02+03",
            "features":COMBINED_FEATURES, "installable":false,
            "originalSha256":crate::patch_set::OFFICIAL_V065_SHA256, "combinedSha256":"A".repeat(64)
        });
        assert_eq!(receipt_set(&receipt).unwrap().id(), "01+02+03");
        assert!(receipt_digest(&receipt).is_ok());
        for (id, features) in [
            ("01", json!(["01"])),
            ("02", json!(["02"])),
            ("03", json!(["03"])),
            ("01+02", json!(["01", "02"])),
            ("01+03", json!(["01", "03"])),
            ("02+03", json!(["02", "03"])),
            ("01+02+03", json!(["01", "02", "03"])),
        ] {
            receipt["compositionId"] = json!(id);
            receipt["features"] = features;
            assert_eq!(receipt_set(&receipt).unwrap().id(), id);
            assert!(receipt_digest(&receipt).is_ok());
        }
        receipt["features"] = json!(COMBINED_FEATURES);
        receipt["compositionId"] = json!("01");
        assert!(receipt_digest(&receipt).is_err());
        receipt["compositionId"] = json!("01+02+03");
        for features in [
            json!([]),
            json!(["01", "02", "02"]),
            json!(["01", "02", "04"]),
            json!(["02", "01"]),
        ] {
            receipt["features"] = features;
            assert!(receipt_digest(&receipt).is_err());
        }
        receipt["features"] = json!(COMBINED_FEATURES);
        receipt["installable"] = json!(true);
        assert!(receipt_digest(&receipt).is_err());
        receipt["installable"] = json!(false);
        receipt["installable"] = json!("false");
        assert!(receipt_digest(&receipt).is_err());
        receipt["installable"] = json!(false);
        for digest in ["wrong", crate::patch_set::OFFICIAL_V065_SHA256] {
            receipt["combinedSha256"] = json!(digest);
            assert!(receipt_digest(&receipt).is_err());
        }
    }

    #[test]
    fn connection_requires_exactly_one_anchor() {
        for input in ["missing", "anchor anchor"] {
            let mut input = input.to_owned();
            assert!(insert(&mut input, "anchor", "patch").is_err());
        }
        let mut input = "anchor".to_owned();
        insert(&mut input, "anchor", "patch ").unwrap();
        assert_eq!(input, "patch anchor");
    }

    #[test]
    fn flix_scheduler_candidate_preserves_no_store_and_rejects_unpinned_source() {
        let mut changes = BTreeMap::new();
        assert!(
            add_flix_prefetch_cancellation(b"not the pinned v0.5.65 proxy", &mut changes).is_err()
        );
        assert!(!changes.contains_key("electron/flix-proxy.cjs"));
        assert!(FLIX_PROXY_CANDIDATE.contains("function cancelSegmentTask("));
        assert!(FLIX_PROXY_CANDIDATE.contains("'cache-control':'no-store'"));
        assert!(!FLIX_PROXY_CANDIDATE.contains("hlsCache"));
    }

    #[test]
    fn revision_identity_is_stable_and_changes_with_any_packaged_file() {
        let set = PatchSet::parse_id("01+02+03").unwrap();
        let original = BTreeMap::from([
            ("src/app.js".to_owned(), b"patched app".to_vec()),
            ("src/index.html".to_owned(), b"patched html".to_vec()),
        ]);
        let reordered = BTreeMap::from([
            ("src/index.html".to_owned(), b"patched html".to_vec()),
            ("src/app.js".to_owned(), b"patched app".to_vec()),
        ]);
        let modified = BTreeMap::from([
            ("src/app.js".to_owned(), b"patched app v2".to_vec()),
            ("src/index.html".to_owned(), b"patched html".to_vec()),
        ]);
        let revision = |files: &BTreeMap<String, Vec<u8>>| {
            revision_id(
                set,
                crate::patch_set::VERIFIED_APP_VERSION,
                crate::patch_set::OFFICIAL_V065_SHA256,
                files,
            )
        };
        assert_eq!(revision(&original), revision(&reordered));
        assert_ne!(revision(&original), revision(&modified));
        assert_ne!(
            revision(&original),
            revision_id(
                set,
                crate::patch_set::VERIFIED_APP_V067_VERSION,
                crate::patch_set::OFFICIAL_V067_SHA256,
                &original
            )
        );
        assert!(revision(&original).starts_with("sha256:"));
    }

    #[test]
    fn exact_registered_outputs_receive_their_revision_labels_without_authorizing_receipts() {
        let set = PatchSet::parse_id("01+02+03").unwrap();
        let revisions = crate::patch_set::registered_revisions(set);
        let r1 = revisions
            .iter()
            .find(|revision| revision.id == "r1")
            .unwrap();
        let r1_receipt = registered_revision(
            set,
            crate::patch_set::VERIFIED_APP_VERSION,
            crate::patch_set::OFFICIAL_V065_SHA256,
            r1.fingerprint.result_sha256,
        )
        .unwrap();
        assert_eq!(r1_receipt["label"], "r1");
        assert_eq!(r1_receipt["classification"], "REGISTERED_LEGACY");
        let r2 = revisions
            .iter()
            .find(|revision| revision.id == "r2")
            .unwrap();
        let r2_receipt = registered_revision(
            set,
            crate::patch_set::VERIFIED_APP_VERSION,
            crate::patch_set::OFFICIAL_V065_SHA256,
            r2.fingerprint.result_sha256,
        )
        .unwrap();
        assert_eq!(r2_receipt["label"], "r2");
        assert_eq!(r2_receipt["classification"], "REGISTERED_VERIFIED");
        assert!(registered_revision(
            set,
            crate::patch_set::VERIFIED_APP_VERSION,
            crate::patch_set::OFFICIAL_V065_SHA256,
            &"A".repeat(64)
        )
        .is_none());

        for (selected, expected_id, expected_sha) in [
            (
                PatchSet::parse_id("02").unwrap(),
                "r3",
                crate::patch_set::PATCH_02_V065_R3_SHA256,
            ),
            (
                PatchSet::parse_id("01+02").unwrap(),
                "r3",
                crate::patch_set::PATCH_01_02_V065_R3_SHA256,
            ),
        ] {
            let r3_receipt = registered_revision(
                selected,
                crate::patch_set::VERIFIED_APP_VERSION,
                crate::patch_set::OFFICIAL_V065_SHA256,
                expected_sha,
            )
            .unwrap();
            assert_eq!(r3_receipt["label"], expected_id);
            assert_eq!(r3_receipt["classification"], "REGISTERED_VERIFIED");
        }
    }

    #[test]
    fn official_v067_registered_receipts_are_labeled_but_remain_noninstallable_previews() {
        for (id, expected_revision, expected_sha) in [
            ("01", "r10", crate::patch_set::PATCH_01_V067_R10_SHA256),
            ("02", "r8", crate::patch_set::PATCH_02_V067_R8_SHA256),
            (
                "01+02",
                "r17",
                crate::patch_set::PATCH_01_02_V067_R17_SHA256,
            ),
        ] {
            let set = PatchSet::parse_id(id).unwrap();
            let registered = registered_revision(
                set,
                crate::patch_set::VERIFIED_APP_V067_VERSION,
                crate::patch_set::OFFICIAL_V067_SHA256,
                expected_sha,
            )
            .expect("exact v0.5.67 output has a version-scoped registration");
            assert_eq!(registered["label"], expected_revision);
            assert_eq!(registered["classification"], "REGISTERED_VERIFIED");

            let receipt = json!({
                "status":"EXPORTED",
                "version":crate::patch_set::VERIFIED_APP_V067_VERSION,
                "compositionId":id,
                "features":PatchId::ALL.into_iter().filter(|feature| set.contains(*feature)).map(PatchId::code).collect::<Vec<_>>(),
                "installable":false,
                "originalSha256":crate::patch_set::OFFICIAL_V067_SHA256,
                "combinedSha256":expected_sha
            });
            assert_eq!(receipt_set(&receipt).unwrap(), set);
            assert!(receipt_digest(&receipt).is_ok());

            let wrong_source = json!({
                "status":"EXPORTED",
                "version":crate::patch_set::VERIFIED_APP_V067_VERSION,
                "compositionId":id,
                "features":PatchId::ALL.into_iter().filter(|feature| set.contains(*feature)).map(PatchId::code).collect::<Vec<_>>(),
                "installable":false,
                "originalSha256":crate::patch_set::OFFICIAL_V065_SHA256,
                "combinedSha256":expected_sha
            });
            // Preview parsing validates metadata shape only. The actual source
            // identity and archive SHA are checked against original.asar by
            // verify_export; the receipt never authorizes installation.
            assert_eq!(receipt_set(&wrong_source).unwrap(), set, "{id}");
        }
    }

    #[test]
    fn old_receipts_remain_readable_while_new_revision_receipts_must_be_explicitly_noninstallable()
    {
        let mut old = json!({
            "status":"EXPORTED", "version":"0.5.65", "compositionId":"01",
            "features":["01"], "originalSha256":crate::patch_set::OFFICIAL_V065_SHA256,
            "combinedSha256":"A".repeat(64)
        });
        assert_eq!(receipt_set(&old).unwrap().id(), "01");
        old["receiptSchemaVersion"] = json!(RECEIPT_SCHEMA_VERSION);
        old["installable"] = json!(false);
        assert!(receipt_set(&old).is_ok());
        old.as_object_mut().unwrap().remove("installable");
        assert!(receipt_set(&old).is_err());
        old["installable"] = json!(false);
        old["installable"] = json!(true);
        assert!(receipt_set(&old).is_err());
        old["installable"] = json!(false);
        old["receiptSchemaVersion"] = json!(3);
        assert!(receipt_set(&old).is_err());
        old["receiptSchemaVersion"] = json!("2");
        assert!(receipt_set(&old).is_err());
    }

    #[test]
    fn selected_adult_transform_composes_without_changing_unselected_features() {
        let mut html = "  <script src=\"anime-metadata.js\"></script>\n</head>\n        <button class=\"nav\" data-view=\"search\"\n      <section id=\"historyView\"".to_owned();
        let mut app = "function refreshTitleElements(keys=null){\n  if(!keys||(currentPlaybackContext?.anime&&keys.includes(animeTitleKey(currentPlaybackContext.anime))))updatePlayerTitle();\n}\nfunction toggleLibrary(\n  if(name==='player'&&current&&current!=='player')\n  if (name === 'history') renderHistory();\n    $('#detailContent').innerHTML=`<div class=\"detail-hero\"<p class=\"detail-synopsis\"\n    if(art?.banner)applyDetailArtwork(\nfunction play(src,\n      enableWorker:true,\n    hlsPlayer.on(Hls.Events.MANIFEST_PARSED,\n$('#speed').onchange=\nconst engine=LilacSync.createSync({\nwrite:({library,history})=>{state.library=library;state.history=history;localStorage.setItem('library',JSON.stringify(library));localStorage.setItem('history',JSON.stringify(history));renderLibrary();renderContinue()},".to_owned();
        let mut main = "const { app, BrowserWindow, ipcMain } = require('electron');\nconst path = require('path');\nconst { createAnilistClient } = require('./anilist-client.cjs');\nconst anilist = createAnilistClient({});\nlet mainWindow = null;\nconst { createFlixProxyUrl, createFlixAvProxyUrl, closeFlixProxy, primeFlix, flixReadable } = require('./flix-proxy.cjs');\napp.whenReady().then(async () => {\n  if (!singleInstanceLock) return;\n});\nipcMain.handle('provider:catalog',\n  ipcMain.handle('stream:alive',".to_owned();
        let mut preload =
            "contextBridge.exposeInMainWorld('lilac', {\n  providerCatalog:\n  streamWarm:"
                .to_owned();
        let mut anilist_client = "async function send(body, limit) {\nif (root.data && typeof root.data === 'object') return root.data;\nif (errors.some(error => Number(error?.status) === 404)) return {};\nif (status === 404) { try { await response.body?.cancel?.(); } catch {} return {}; }\nif (!transient || attempt >= 2) throw failure;\nfunction request(query, variables = {}, { cache: keep = true, maxWait: limit = maxWait } = {}) {\nconst promise = send(body, limit).then(value => {".to_owned();
        let mut changes = BTreeMap::new();

        let mut unsupported_html = html.clone();
        let mut unsupported_app = app.replace(
            "write:({library,history})=>{state.library=library;state.history=history;localStorage.setItem('library',JSON.stringify(library));localStorage.setItem('history',JSON.stringify(history));renderLibrary();renderContinue()},",
            "write:()=>{},",
        );
        assert!(add_adult_catalog(&mut unsupported_html, &mut unsupported_app).is_err(),
            "an unknown host sync writer is refused instead of silently missing the active catalog refresh");

        let title_refresh_anchor = "  if(!keys||(currentPlaybackContext?.anime&&keys.includes(animeTitleKey(currentPlaybackContext.anime))))updatePlayerTitle();";
        for unsupported_title_refresh_app in [
            app.replace(title_refresh_anchor, "  if(!keys)updatePlayerTitle();"),
            app.replace(title_refresh_anchor, &format!("{title_refresh_anchor}\n{title_refresh_anchor}")),
        ] {
            let mut unsupported_html = html.clone();
            let mut unsupported_app = unsupported_title_refresh_app;
            assert!(add_adult_catalog(&mut unsupported_html, &mut unsupported_app).is_err(),
                "missing or ambiguous host title refresh anchors are refused");
        }

        add_adult_catalog(&mut html, &mut app).unwrap();
        add_adult_catalog_stylesheet(&mut html, &mut changes).unwrap();
        add_adult_metadata_bridge(&mut main, &mut preload, &mut anilist_client, &mut changes)
            .unwrap();
        assert!(html.contains("data-view=\"adultCatalog\""));
        assert!(html.contains("adult-catalog.css"));
        assert!(app.contains("adultCatalog"));
        assert!(app.contains("function adultCatalogTitleDetails("));
        assert!(app.contains("function updateAdultCatalogCardTitleDetails("));
        assert!(app.contains("function updateAdultCatalogManualBadge(element,item)"));
        assert!(app.contains("function renderAdultCatalogCards("));
        assert!(app.contains("updateAdultCatalogManualBadge(element,item)"));
        assert!(app.contains("$$('.adult-catalog-card').forEach(el=>{const key=el.querySelector('[data-title-for]')"),
            "the generated host title refresh updates Adult Catalog accessibility details");
        assert!(app.contains("function adultCatalogRetryTitleDetails("));
        assert!(app.contains(
            "if(!adultCatalog.started)void loadAdultCatalogPage();else renderAdultCatalog();return;"
        ));
        assert!(app.contains("function adultCatalogLibraryMembershipChanged(previous,next)"));
        assert!(app.contains(
            "adultCatalogLibraryMembershipChanged(state.library,library);state.library=library"
        ));
        assert!(app.contains(
            "if(adultCatalogLibraryChanged&&document.querySelector('#adultCatalogView')?.classList.contains('active'))renderAdultCatalog()"
        ));
        assert!(app.contains("bindAdultClassificationControls"));
        assert!(app.contains("function normalizeAdultCatalogText(value)"));
        assert!(app.contains("replace(/\\s+/g, ' ').trim()"));
        assert!(app.contains("normalize=normalizeAdultCatalogText"));
        assert!(
            !app.contains("normalizeSearchText"),
            "Patch 02 output must not depend on the optional Patch 01 search helper"
        );
        assert!(!app.contains("updateFastHlsBuffer"));
        assert!(main.contains("adult-catalog:metadata"));
        assert!(preload.contains("adultCatalogMetadata"));
        assert_eq!(
            changes["electron/adult-catalog-metadata.cjs"],
            ADULT_METADATA_MODULE.as_bytes()
        );
        assert!(anilist_client.contains("maxAttempts: requestedAttempts = 3"));
        assert!(anilist_client.contains("maxAttempts - 1"));
        assert!(anilist_client.contains("rejectGraphqlErrors && errors.length"));
        assert!(anilist_client.contains("rejectHttpNotFound"));
        assert_eq!(
            changes["electron/anilist-client.cjs"],
            anilist_client.as_bytes()
        );

        assert!(add_adult_catalog(&mut html, &mut app).is_err());
        assert!(add_adult_metadata_bridge(
            &mut main,
            &mut preload,
            &mut anilist_client,
            &mut changes
        )
        .is_err());
    }

    #[test]
    fn each_logical_selection_adds_only_the_selected_offline_preview_features() {
        use crate::patch_set::{PatchId, PatchSet};

        let base_changes = || {
            let mut base = BTreeMap::from([
                (
                    "src/index.html".to_owned(),
                    b"<head></head>\n<div><input id=\"globalSearch\" placeholder=\"Search\"/><input id=\"pageSearch\" placeholder=\"Search\"/><button id=\"searchButton\">Search</button></div>\n        <button class=\"nav\" data-view=\"search\"\n      <section id=\"historyView\"\n        <button type=\"button\" role=\"tab\" data-settings-tab=\"about\" aria-selected=\"false\">about</button>\n          <section class=\"settings-group update-group\" data-settings-pane=\"about\" role=\"tabpanel\">about pane</section>\n  <script src=\"app.js\"></script>".to_vec(),
                ),
                (
                    "src/app.js".to_owned(),
                    "let pendingResumeSeconds = null;\nfunction play(src,name='직접 재생',context={}) {\n  pendingResumeSeconds=Number.isFinite(context.resumeSeconds)?Math.max(0,context.resumeSeconds):null;\n}\nfunction applyPendingResume(){if(pendingResumeSeconds===null&&!pendingResumeProgress)return false;}\nfunction toggleLibrary(\n  const current=$('.view.active')?.id?.replace(/View$/,''),main=document.querySelector('main');\n  if(name==='player'&&current&&current!=='player')\n  if (name === 'history') renderHistory();\nelse main.scrollTo({top:0,behavior:'smooth'});\n    $('#detailContent').innerHTML=`<div class=\"detail-hero\"<p class=\"detail-synopsis\"\n    if(art?.banner)applyDetailArtwork(\nfunction play(src,\n    hlsPlayer.on(Hls.Events.MANIFEST_PARSED,\n$('#speed').onchange=\nconst engine=LilacSync.createSync({\nwrite:({library,history})=>{state.library=library;state.history=history;localStorage.setItem('library',JSON.stringify(library));localStorage.setItem('history',JSON.stringify(history));renderLibrary();renderContinue()},".as_bytes().to_vec(),
                ),
            ]);
            let mut app = String::from_utf8(base.remove("src/app.js").unwrap()).unwrap();
            app.insert_str(
                0,
                "function refreshTitleElements(keys=null){\n  if(!keys||(currentPlaybackContext?.anime&&keys.includes(animeTitleKey(currentPlaybackContext.anime))))updatePlayerTitle();\n}\n",
            );
            app = app.replace(
                    "function toggleLibrary(\n  const current=$('.view.active')?.id?.replace(/View$/,''),main=document.querySelector('main');",
                    "function toggleLibrary(){}\nfunction switchView(name) {\n  const current=$('.view.active')?.id?.replace(/View$/,''),main=document.querySelector('main');",
                )
                .replace(
                    "else main.scrollTo({top:0,behavior:'smooth'});",
                    "else main.scrollTo({top:0,behavior:'smooth'});\n}\nfunction showHomeList(list,label){switchView('search');}\nasync function doSearch(query) {\n  query=query.trim(); if(!query)return; switchView('search'); $('#pageSearch').value=query;\n  const searchToken=(doSearch.token||0)+1;\n  const search=text=>PROVIDER_SOURCES.includes(state.source)?window.lilac.providerCatalog(state.source,text):state.source==='linkkf'?window.lilac.linkkfSearch(text):window.lilac.search(text);\n  try{\n    const localPromise=['reanime','animenosub'].includes(state.source)&&/[가-힣]/.test(query)?window.lilac.catalogKoreanSearch(state.source,query).catch(()=>[]):Promise.resolve([]);\n    const serverSearch=text=>['animenosub','miruro'].includes(state.source)&&/[가-힣]/.test(text)?Promise.resolve({data:[]}):search(text);\n    const token=doSearch.token=searchToken,variantsPromise=window.lilac.titleVariants(query).catch(()=>[]),[result,local]=await Promise.all([serverSearch(query),localPromise]);\n  }\n  catch(e){if(doSearch.token===searchToken)$('#searchStatus').textContent=`검색 실패: ${String(e.message||e).replace(/^Error invoking remote method '[^']+': (?:Error: )?/,'')}`;}\n}",
                );
            app.push_str("\n$('#searchButton').onclick=()=>doSearch($('#pageSearch').value);");
            base.insert("src/app.js".to_owned(), app.into_bytes());
            base
        };

        for set in PatchSet::logical_combinations() {
            let mut base = base_changes();
            if set.contains(PatchId::IntegratedSearchProviderSwitch) {
                base.insert("src/integrated-search.js".to_owned(), b"01 module".to_vec());
                base.get_mut("src/app.js")
                    .unwrap()
                    .extend_from_slice(b"\nwindow.LilacDetailPlaybackInfo?.crossProviderResumePosition?.();");
            }
            if set.contains(PatchId::AdultOnlyTab)
                || set.contains(PatchId::IntegratedSearchProviderSwitch)
            {
                base.insert("electron/main.cjs".to_owned(), b"const { createAnilistClient } = require('./anilist-client.cjs');\nconst anilist = createAnilistClient({});\nlet mainWindow = null;\nipcMain.handle('provider:catalog',".to_vec());
                base.insert(
                    "electron/preload.cjs".to_owned(),
                    b"  providerCatalog:".to_vec(),
                );
            }
            if set.contains(PatchId::AdultOnlyTab) {
                base.insert("electron/anilist-client.cjs".to_owned(), b"async function send(body, limit) {\nif (root.data && typeof root.data === 'object') return root.data;\nif (errors.some(error => Number(error?.status) === 404)) return {};\nif (status === 404) { try { await response.body?.cancel?.(); } catch {} return {}; }\nif (!transient || attempt >= 2) throw failure;\nfunction request(query, variables = {}, { cache: keep = true, maxWait: limit = maxWait } = {}) {\nconst promise = send(body, limit).then(value => {".to_vec());
            }
            let changes = compose_selected_features(set, base).unwrap();
            let html = String::from_utf8(changes["src/index.html"].clone()).unwrap();
            let app = String::from_utf8(changes["src/app.js"].clone()).unwrap();
            let adult = set.contains(PatchId::AdultOnlyTab);
            let patch01 = set.contains(PatchId::IntegratedSearchProviderSwitch);
            let patch03 = set.contains(PatchId::DoubleSpeedBuffering);
            let has_dino_settings = adult || patch01 || patch03;
            let has_ui_patch = adult || patch01;
            assert_eq!(app.contains("function cancelDinoSearchRequest()"), patch01, "{}", set.id());
            assert_eq!(
                app.contains("async function loadDinoCancelableTitleVariants(query,signal)"),
                patch01,
                "the generated host guards optional title-variant APIs: {}",
                set.id()
            );
            assert_eq!(
                app.contains("if(typeof lilac?.titleVariants!=='function')return []"),
                patch01,
                "a missing preload method must leave base provider results usable: {}",
                set.id()
            );
            assert_eq!(
                app.contains("if(signal?.aborted||error?.name==='AbortError')throw error"),
                patch01,
                "real request cancellation remains distinct from optional enrichment failure: {}",
                set.id()
            );
            assert_eq!(
                app.contains("variantsPromise=loadDinoCancelableTitleVariants(query,requestController?.signal)"),
                patch01,
                "generated Patch 01 keeps guarded title-variant cancellation in the renderer: {}",
                set.id()
            );
            assert_eq!(
                app.contains("installSearchAutocomplete({storage:store"),
                patch01,
                "generated Patch 01 installs the local search suggestion controls: {}",
                set.id()
            );
            assert_eq!(
                app.contains("state.history.map(item=>item?.anime||item)"),
                patch01,
                "generated Patch 01 indexes the anime within saved watch-history rows: {}",
                set.id()
            );
            assert_eq!(
                html.contains("dinoGlobalSearchSuggestions") && html.contains("dinoPageSearchSuggestions"),
                patch01,
                "search suggestion lists are only added when Patch 01 is selected: {}",
                set.id()
            );
            assert_eq!(
                app.contains("invokeDinoCancelableSearch('provider:catalog',requestController?.signal"),
                patch01,
                "generated Patch 01 forwards cancellation to packaged provider searches: {}",
                set.id()
            );
            if patch01 && changes.contains_key("src/patch03-bridge.js") {
                let bridge = String::from_utf8(changes["src/patch03-bridge.js"].clone()).unwrap();
                assert!(bridge.contains("function invokeCancelableSearch(channel, signal, invoke)"));
                assert!(bridge.contains("invokeCancelableSearch('titles:variant-evidence'"));
                assert!(bridge.contains("invokeCancelableSearch('titles:variants'"));
                assert!(bridge.contains("request => window.lilac.providerCatalog(provider, query, offset, '', request)"));
            }
            assert_eq!(html.contains("adult-catalog.css"), adult, "{}", set.id());
            assert_eq!(app.contains("adultCatalog"), adult, "{}", set.id());
            assert_eq!(
                app.contains("else renderAdultCatalog();return;}"),
                adult,
                "re-entering an initialized Adult Catalog refreshes library-backed card state: {}",
                set.id()
            );
            assert_eq!(
                app.contains("adultCatalogLibraryMembershipChanged(state.library,library)"),
                adult,
                "device sync refreshes Adult Catalog only in compositions that include it: {}",
                set.id()
            );
            assert_eq!(changes.contains_key("src/dino-settings.js"), has_dino_settings, "{}", set.id());
            assert_eq!(html.contains("data-settings-tab=\"dino\""), has_dino_settings, "{}", set.id());
            assert_eq!(html.contains("id=\"dinoPatchSettings\""), has_dino_settings, "{}", set.id());
            assert_eq!(html.contains("<script src=\"dino-settings.js\"></script>"), has_dino_settings, "{}", set.id());
            if has_dino_settings {
                let pane = html.split("id=\"dinoPatchSettings\"").nth(1).unwrap();
                assert_eq!(pane.contains("data-patch01=\"true\""), set.contains(PatchId::IntegratedSearchProviderSwitch), "{}", set.id());
                assert_eq!(pane.contains("data-patch02=\"true\""), adult, "{}", set.id());
                assert!(
                    pane.contains("data-patch03=\"false\""),
                    "new Patch 03 runtime state must not be inferred from the legacy patch ID: {}",
                    set.id()
                );
                assert_eq!(pane.contains("data-dino-legacy-double-speed=\"true\""), patch03, "{}", set.id());
                let expected_composition = match (patch01, adult) {
                    (true, true) => "data-dino-composition=\"01+02\"",
                    (true, false) => "data-dino-composition=\"01\"",
                    (false, true) => "data-dino-composition=\"02\"",
                    (false, false) => "data-dino-composition=\"NONE\"",
                };
                assert!(pane.contains(expected_composition), "{}", set.id());
                assert!(pane.contains(&format!("data-dinopatch-version=\"{}\"", env!("CARGO_PKG_VERSION"))), "{}", set.id());
                assert!(html.contains("aria-controls=\"dinoPatchSettings\""), "{}", set.id());
                assert!(pane.contains("aria-labelledby=\"dinoPatchSettingsTab\""), "{}", set.id());
                assert!(String::from_utf8(changes["src/dino-settings.js"].clone()).unwrap().contains("SETTINGS_KEY"));
            }
            assert_eq!(
                app.contains("main.__dinoMainScrollTracking=true;"),
                has_ui_patch,
                "main scroll tracking must be included only with Patch 01 or 02: {}",
                set.id()
            );
            assert_eq!(
                app.contains("main.__dinoMainScrollTop=0}"),
                has_ui_patch,
                "cached no-op scroll guard must be included only with Patch 01 or 02: {}",
                set.id()
            );
            assert_eq!(
                app.contains("dinoResumeEnabled=window.DinoPatchSettings"),
                set.contains(PatchId::IntegratedSearchProviderSwitch),
                "Patch 01 resume control must be wired only where the transfer code exists: {}",
                set.id()
            );
            assert!(
                !app.contains("updateFastHlsBuffer"),
                "03 must not reapply the failed fixed-buffer policy: {}",
                set.id()
            );
            assert_eq!(
                changes.contains_key("src/adult-catalog.css"),
                adult,
                "{}",
                set.id()
            );
            assert_eq!(
                changes.contains_key("electron/adult-catalog-metadata.cjs"),
                adult,
                "{}",
                set.id()
            );
            assert_eq!(
                changes.contains_key("electron/anilist-client.cjs"),
                adult,
                "{}",
                set.id()
            );
            assert_eq!(
                changes.contains_key("electron/main.cjs"),
                adult || set.contains(PatchId::IntegratedSearchProviderSwitch),
                "{}",
                set.id()
            );
            assert_eq!(
                changes.contains_key("electron/preload.cjs"),
                adult || set.contains(PatchId::IntegratedSearchProviderSwitch),
                "{}",
                set.id()
            );
            if adult {
                assert!(String::from_utf8(changes["electron/main.cjs"].clone())
                    .unwrap()
                    .contains("adult-catalog:metadata"));
                assert!(String::from_utf8(changes["electron/preload.cjs"].clone())
                    .unwrap()
                    .contains("adultCatalogMetadata"));
            }
            assert_eq!(
                changes
                    .keys()
                    .any(|path| path == "src/integrated-search.js"),
                set.contains(PatchId::IntegratedSearchProviderSwitch),
                "{}",
                set.id()
            );
            assert_eq!(
                changes.contains_key("src/detail-playback-info.js"),
                set.contains(PatchId::IntegratedSearchProviderSwitch),
                "{}",
                set.id()
            );
            assert_eq!(
                html.contains("detail-playback-info.js"),
                set.contains(PatchId::IntegratedSearchProviderSwitch),
                "{}",
                set.id()
            );
            if set.contains(PatchId::IntegratedSearchProviderSwitch) {
                assert!(app.contains("providerResumeTransfer(currentPlaybackContext,context"));
                assert!(app.contains(
                    "retargetProviderResumeTransfer(pendingProviderResume,currentPlaybackContext,context)"
                ));
                assert!(app.contains("crossProviderResumePosition({positionSeconds:transfer.positionSeconds"));
                assert!(app.contains("let pendingProviderResume = null;"));
                assert!(
                    html.find("detail-playback-info.js").unwrap()
                        < html.find("src=\"app.js\"").unwrap(),
                    "the playback helper must be evaluated before app.js"
                );
                assert_eq!(
                    changes["src/detail-playback-info.js"],
                    DETAIL_PLAYBACK_INFO.as_bytes(),
                    "{}",
                    set.id()
                );
            }
        }
    }

    #[test]
    fn detail_playback_helper_rejects_ambiguous_script_anchors() {
        let mut html = "<script src=\"app.js\"></script><script src=\"app.js\"></script>".to_owned();
        let app = "window.LilacDetailPlaybackInfo.crossProviderResumePosition()";
        let mut changes = BTreeMap::new();
        assert!(install_detail_playback_info(&mut html, app, &mut changes).is_err());
        assert!(!changes.contains_key("src/detail-playback-info.js"));

        let mut html = "<script src=\"detail-playback-info.js\"></script><script src=\"detail-playback-info.js\"></script><script src=\"app.js\"></script>".to_owned();
        assert!(install_detail_playback_info(&mut html, app, &mut changes).is_err());
    }

    #[test]
    fn main_view_scroll_cache_preserves_player_and_catalog_scroll_restore() {
        let mut app = concat!(
            "function switchView(name){",
            "const current=$('.view.active')?.id?.replace(/View$/,''),main=document.querySelector('main'),scrollTopBeforeViewChange=main.scrollTop;",
            "if(current==='adultCatalog'&&name!==current)adultCatalog.scrollTop=main.scrollTop;",
            "if(name==='player'&&current&&current!=='player'){viewBeforePlayer=current;scrollBeforePlayer=main.scrollTop}",
            "if(name==='adultCatalog'){main.scrollTop=adultCatalog.scrollTop;return}",
            "if(name!=='player'){if(current==='player'&&name===viewBeforePlayer)main.scrollTop=scrollBeforePlayer;else if(Math.abs(scrollTopBeforeViewChange)>0.5)main.scrollTo({top:0,behavior:'smooth'})}",
            "}"
        )
        .to_owned();

        ensure_noop_main_scroll_is_skipped(&mut app).unwrap();
        assert!(app.contains("main.addEventListener('scroll',()=>{main.__dinoMainScrollTop=main.scrollTop},{passive:true})"));
        assert!(!app.contains("scrollTopBeforeViewChange=main.scrollTop"));
        assert!(!app.contains("adultCatalog.scrollTop=main.scrollTop"));
        assert!(!app.contains("scrollBeforePlayer=main.scrollTop"));
        assert!(app.contains("adultCatalog.scrollTop=main.__dinoMainScrollTop||0"));
        assert!(app.contains("scrollBeforePlayer=main.__dinoMainScrollTop||0"));
        assert!(app.contains("main.scrollTop=adultCatalog.scrollTop;main.__dinoMainScrollTop=adultCatalog.scrollTop"));
        assert!(app.contains("main.scrollTop=scrollBeforePlayer;main.__dinoMainScrollTop=scrollBeforePlayer"));
        assert!(app.contains("else if(Math.abs(scrollTopBeforeViewChange)>0.5){main.scrollTo({top:0,behavior:'smooth'});main.__dinoMainScrollTop=0}"));

        let once = app.clone();
        ensure_noop_main_scroll_is_skipped(&mut app).unwrap();
        assert_eq!(app, once, "composition is safe to repeat without duplicating listeners or state updates");
    }

    #[test]
    fn main_view_scroll_cache_distinguishes_player_restore_from_view_reset() {
        let mut app = concat!(
            "function switchView(name){",
            "const current=$('.view.active')?.id?.replace(/View$/,''),main=document.querySelector('main');",
            "if(name==='player'&&current&&current!=='player'){viewBeforePlayer=current;scrollBeforePlayer=main.scrollTop}",
            "if(current==='player'&&name===viewBeforePlayer)main.scrollTop=scrollBeforePlayer;else main.scrollTo({top:0,behavior:'smooth'})",
            "if (name === 'history') renderHistory();else main.scrollTo({top:0,behavior:'smooth'})",
            "}"
        )
        .to_owned();

        ensure_noop_main_scroll_is_skipped(&mut app).unwrap();
        assert!(app.contains("main.scrollTop=scrollBeforePlayer;main.__dinoMainScrollTop=scrollBeforePlayer"));
        assert!(app.contains("else if(Math.abs(scrollTopBeforeViewChange)>0.5){main.scrollTo({top:0,behavior:'smooth'});main.__dinoMainScrollTop=0}"));

        let once = app.clone();
        ensure_noop_main_scroll_is_skipped(&mut app).unwrap();
        assert_eq!(app, once, "separate player and view scroll paths remain idempotent");
    }

    #[test]
    fn combined_catalog_connects_detail_override_actions() {
        let mut app = "    $('#detailContent').innerHTML=`<div class=\"detail-hero\"></div><p class=\"detail-synopsis\"></p>`;\n    if(art?.banner)applyDetailArtwork(".to_owned();
        connect_adult_detail_controls(&mut app).unwrap();
        assert!(app.contains("const adultIdentity=adultCatalogIdentity(a)"));
        assert!(app.contains("${adultPanel}<p class=\"detail-synopsis\""));
        assert!(app.contains("if(adultIdentity)bindAdultClassificationControls(a,token)"));

        let catalog = section(APP, "const adultCatalog=", "function toggleLibrary(").unwrap();
        for marker in [
            "dinoAdultCatalogOverrides",
            "야애니로 지정",
            "야애니에서 제외",
            "자동 분류로 복귀",
            "hydrateAdultCatalogManualEntries",
        ] {
            assert!(
                catalog.contains(marker),
                "missing current catalog source: {marker}"
            );
        }
    }

    #[test]
    fn patch_templates_use_stable_lf_insertions_across_windows_checkouts() {
        assert_eq!(
            canonical_template_line_endings("one\r\ntwo\nthree\r"),
            "one\ntwo\nthree\r"
        );
    }

    #[test]
    fn combined_catalog_links_its_packaged_stylesheet() {
        let mut html = "<html><head></head><body></body></html>".to_owned();
        let mut changes = BTreeMap::new();
        add_adult_catalog_stylesheet(&mut html, &mut changes).unwrap();
        assert!(html.contains("<link rel=\"stylesheet\" href=\"adult-catalog.css\" />"));
        assert_eq!(
            changes.get("src/adult-catalog.css").unwrap(),
            ADULT_CATALOG_CSS.as_bytes()
        );
        assert!(add_adult_catalog_stylesheet(&mut html, &mut changes).is_err());
    }

    #[test]
    fn korean_search_composition_adds_cancelable_ipc_network_bridge_and_packaged_backend() {
        let mut main =
            "let mainWindow = null;\nipcMain.handle('provider:catalog', listener);".to_owned();
        let mut preload = concat!(
            "const { contextBridge, ipcRenderer } = require('electron');\n",
            "contextBridge.exposeInMainWorld('lilac', {\n",
            "  providerCatalog: (provider, query = '', offset = 0, sort = '') => ipcRenderer.invoke('provider:catalog', provider, query, offset, sort),\n",
            "  titleVariants: query => ipcRenderer.invoke('titles:variants', query),\n",
            "  titleVariantEvidence: query => ipcRenderer.invoke('titles:variant-evidence', query),\n",
            "});"
        ).to_owned();
        let mut changes = BTreeMap::new();
        add_provider_catalog_cancellation(&mut main, &mut preload, &mut changes, "\n").unwrap();

        assert!(main.contains("require('./provider-catalog-jobs.cjs').installCancelableIpc"));
        assert!(main.contains("fetchTargets:[globalThis,require('electron').net]"));
        assert!(preload.contains("dinoSearchRequestPrefix"));
        assert!(preload.contains("createSearchRequestId: () => createDinoSearchRequestId()"));
        assert!(preload.contains("cancelSearchRequest: (channel, requestId) =>"));
        assert!(preload.contains("options?.signal"));
        assert!(preload.contains("providerCatalog: (provider, query = '', offset = 0, sort = '', options = {}) => dinoSearchInvoke('provider:catalog', [provider, query, offset, sort], options)"));
        assert!(preload.contains("titleVariants: (query, options = {}) => dinoSearchInvoke('titles:variants', [query], options)"));
        assert!(preload.contains("dino:search:cancel', channel, requestId"));
        assert!(preload.contains("dinoSearchInvoke('titles:variant-evidence'"));
        assert!(!preload.contains("require('node:crypto')"));
        assert_eq!(
            changes.get("electron/provider-catalog-jobs.cjs").unwrap(),
            PROVIDER_CATALOG_JOBS_MODULE.as_bytes()
        );
        assert!(!changes.contains_key("electron/adult-catalog-metadata.cjs"));

        let mut duplicate_main = "let mainWindow = null;\nlet mainWindow = null;".to_owned();
        let mut fresh_preload = concat!(
            "contextBridge.exposeInMainWorld('lilac', {\n",
            "  providerCatalog: (provider, query = '', offset = 0, sort = '') => ipcRenderer.invoke('provider:catalog', provider, query, offset, sort),\n",
            "  titleVariants: query => ipcRenderer.invoke('titles:variants', query),\n",
            "  titleVariantEvidence: query => ipcRenderer.invoke('titles:variant-evidence', query),\n",
            "});"
        ).to_owned();
        let mut empty_changes = BTreeMap::new();
        assert!(add_provider_catalog_cancellation(
            &mut duplicate_main,
            &mut fresh_preload,
            &mut empty_changes,
            "\n"
        )
        .is_err());
    }

    #[test]
    fn combined_adult_tab_follows_all_and_preserves_existing_search() {
        let mut nav = "        <button class=\"nav\" data-view=\"all\"></button>\n        <button class=\"nav\" data-view=\"search\"></button>\n        <button class=\"nav\" data-view=\"history\"></button>".to_owned();
        let adult_nav = section(
            HTML,
            "        <button class=\"nav\" data-view=\"adultCatalog\"",
            "        <button class=\"nav\" data-view=\"history\"",
        )
        .unwrap();
        insert(
            &mut nav,
            "        <button class=\"nav\" data-view=\"search\"",
            adult_nav,
        )
        .unwrap();
        let all = nav.find("data-view=\"all\"").unwrap();
        let adult = nav.find("data-view=\"adultCatalog\"").unwrap();
        let search = nav.find("data-view=\"search\"").unwrap();
        let history = nav.find("data-view=\"history\"").unwrap();
        assert!(all < adult && adult < search && search < history);
    }
}
