use super::*;
use std::collections::BTreeMap;

const OP_ED_MODULE_ID: &str = "dino.patch03.module.op-ed-skip-shortcut";
const OP_ED_RUNTIME_PATH: &str = "src/dino-patch03-op-ed-shortcut.js";
const OP_ED_PLAYER_PATH: &str = "src/player.js";
const OP_ED_HTML_PATH: &str = "src/index.html";
const OP_ED_OLD_BRANCH: &str = "  if (letter === 's') { const skip = $('#skipNow'); if (skip && !skip.classList.contains('hidden')) skip.click(); else toast('지금은 건너뛸 OP/ED 구간이 아니에요'); return; }";
const OP_ED_NEW_BRANCH: &str = "  const dinoStoredSkipCode = localStorage.getItem('opEdSkipKey');\n  const dinoSkipReservedCodes = new Set(['KeyC', 'KeyF', 'KeyM', 'KeyP', 'KeyX', 'KeyZ']);\n  const dinoConfiguredSkipCode = /^Key[A-Z]$/.test(dinoStoredSkipCode || '') && !dinoSkipReservedCodes.has(dinoStoredSkipCode) ? dinoStoredSkipCode : 'KeyS';\n  if (event.code === dinoConfiguredSkipCode && !event.ctrlKey && !event.altKey && !event.metaKey && !event.shiftKey && !document.activeElement?.matches?.('button,input,select,textarea,[contenteditable=\"true\"]') && !playerSettingsOpen() && !event.isComposing) { event.preventDefault(); if (!event.repeat) { const skip = $('#skipNow'); if (skip && !skip.classList.contains('hidden')) skip.click(); else if (typeof toast === 'function') toast('지금은 건너뛸 OP/ED 구간이 아니에요'); } return; }";
const OP_ED_SCRIPT_TAG: &str = "  <script src=\"player.js\"></script>";
const OP_ED_SCRIPT_PATH: &str = "dino-patch03-op-ed-shortcut.js";
const OP_ED_RUNTIME: &str = include_str!("../../../../patches/patch03/modules/op-ed-skip-shortcut.js");

const KOREAN_EPISODE_MODULE_ID: &str = "dino.patch03.module.korean-episode-title-display";
const KOREAN_EPISODE_APP_PATH: &str = "src/app.js";
const KOREAN_EPISODE_TITLE_WITH_EXPLICIT_KOREAN: &str = r#"function episodeTitle(episode){const korean=[episode?.title_korean,episode?.title_ko,episode?.korean_title,episode?.titleKo].map(value=>String(value||'').trim()).find(value=>value&&/[가-힣]/u.test(value));if(korean)return korean;const name=String(episode?.name||episode?.number||'');return /\d$/.test(name)?name+'화':name}"#;

const KOREAN_SUBTITLE_MODULE_ID: &str = "dino.patch03.module.korean-subtitle-track-priority";
const KOREAN_SUBTITLE_APP_PATH: &str = "src/app.js";
const KOREAN_SUBTITLE_PLAYER_PATH: &str = "src/player.js";
const KOREAN_SUBTITLE_TRACK_ANCHOR: &str = r#"function isKoreanTrack(track){return /kor|korean|한국/i.test(`${track.language} ${track.label}`)||/^ko(?:[-_]|$)/i.test(track.language||"")||/_kor_/i.test(track.url)}"#;
const KOREAN_SUBTITLE_PICK_ANCHOR: &str = "const track=(stream?.subtitleTracks||[]).find(isKoreanTrack),linkaniKorean=";
const KOREAN_SUBTITLE_LABEL_ANCHOR: &str = "track.translatedUrl?' · 번역됨':''";
const KOREAN_SUBTITLE_RESOLVE_ANCHOR: &str = "    ensureSubtitle(stream,searchTitle,episode);";
const KOREAN_SUBTITLE_SERVER_CONTEXT_ANCHOR: &str = "  const { videoServers, videoServer, resolving, currentUrl, miruroFailedServers, ...keep } = context;";
const KOREAN_SUBTITLE_SERVER_RESOLVE_ANCHOR: &str = "  resolveIntoPlayer(() => window.lilac.providerResolve(episode), `${title} · ${episodeTitle(episode)}`, { ...keep, resumeProgress }, title, Number($('#skipEpisode').value) || episode.number || 1);";
const KOREAN_SUBTITLE_PLAY_ANCHOR: &str = "function play(src,name='직접 재생',context={}) {";
const KOREAN_SUBTITLE_PLAY_STATE_LINE: &str = "  const startPaused=Boolean(context.startPaused);";
const KOREAN_SUBTITLE_PLAY_CONTEXT_ANCHOR: &str = "currentPlaybackContext={...context,currentUrl:src};";
const KOREAN_SUBTITLE_PLAY_CONTEXT_PATCH: &str = "currentPlaybackContext={...context,currentUrl:src};delete currentPlaybackContext.startPaused;";
const KOREAN_SUBTITLE_HLS_START_ANCHOR: &str = "hlsPlayer.on(Hls.Events.MANIFEST_PARSED,()=>{applyDefaultQuality();renderQualityChoices();scheduleOpEdAnalysis();$('#downloadStatus').textContent='재생하며 60초 앞까지 불러오는 중';video.play().catch(()=>{})});";
const KOREAN_SUBTITLE_HLS_START_PATCH: &str = "hlsPlayer.on(Hls.Events.MANIFEST_PARSED,()=>{applyDefaultQuality();renderQualityChoices();scheduleOpEdAnalysis();if(startPaused){video.pause();$('#downloadStatus').textContent='서버 전환 후 일시정지를 유지합니다.';return}$('#downloadStatus').textContent='재생하며 60초 앞까지 불러오는 중';video.play().catch(()=>{})});";
const KOREAN_SUBTITLE_NON_HLS_START_ANCHOR: &str = "if(!isHls)video.play().catch(()=>{});loadJimakuList();";
const KOREAN_SUBTITLE_NON_HLS_START_PATCH: &str = "if(!isHls&&!startPaused)video.play().catch(()=>{});loadJimakuList();";
const KOREAN_SUBTITLE_SERVER_CONTEXT_PATCH: &str = r#"  const preservedSubtitle=currentSubtitle?.src?{src:currentSubtitle.src,label:currentSubtitle.label,path:currentSubtitle.path||null,
    assUrl:currentSubtitle.assUrl||null,assPath:currentSubtitle.assPath||null,fonts:currentSubtitle.fonts||[],source:currentSubtitle.source||null,
    saved:Boolean(currentSubtitle.saved),from:currentSubtitle.from||null,fromName:currentSubtitle.fromName||''}:context.preservedSubtitle;
  const selectedTrack=(context.subtitleTracks||[]).find(track=>track.url===context.selectedSubtitleTrack)||null;
  const preservedSubtitleTrack=currentSubtitle?currentSubtitle.source==='reanime'?selectedTrack:null:selectedTrack||context.preservedSubtitleTrack;
  const resumeSeconds=Number.isFinite(Number(video.currentTime))&&Number(video.currentTime)>0?Number(video.currentTime):null;
  const startPaused=Boolean(video.paused);
  const { videoServers, videoServer, resolving, currentUrl, miruroFailedServers, ...keep } = context;
  delete keep.preservedSubtitle;delete keep.preservedSubtitleTrack;delete keep.selectedSubtitleTrack;
  delete keep.tracksPromise;delete keep.tracksLoading;delete keep.subtitleTracksPromise;
  const nextContext={...keep,resumeSeconds,resumeProgress,startPaused};
  if (preservedSubtitle?.src) nextContext.preservedSubtitle = preservedSubtitle;
  if (preservedSubtitleTrack) nextContext.preservedSubtitleTrack = preservedSubtitleTrack;"#;
const KOREAN_SUBTITLE_SERVER_CALL_PATCH: &str = "  resolveIntoPlayer(() => window.lilac.providerResolve(episode), `${title} · ${episodeTitle(episode)}`, nextContext, title, Number($('#skipEpisode').value) || episode.number || 1);";
const KOREAN_SUBTITLE_HELPERS: &str = r#"function isTranslatedSubtitleTrack(track){const label=`${track?.label||''} ${track?.language||''}`;return Boolean(track?.translatedUrl)||/\b(?:ai|auto(?:matic)?|machine|translat(?:ed|ion)|transcript(?:ion)?)\b|번역/i.test(label)}
function koreanSubtitleTrackRank(track){const label=`${track?.label||''} ${track?.language||''}`,special=/\bsigns?\b|\bsongs?\b|\bs\s*&\s*s\b|\bforced\b|\bcommentary\b|\bkaraoke\b|간판|노래/i.test(label);if(special)return 3;if(isTranslatedSubtitleTrack(track))return 2;if(/\bfull\b|\bdialog(?:ue)?\b|\bcomplete\b|\bmain\b|대사|전체/i.test(label))return 0;return 1}
function preferredKoreanSubtitleTrack(tracks){return (Array.isArray(tracks)?tracks:[]).map((track,index)=>({track,index})).filter(item=>item.track&&isKoreanTrack(item.track)).sort((a,b)=>koreanSubtitleTrackRank(a.track)-koreanSubtitleTrackRank(b.track)||Number(!(a.track.default||a.track.isDefault))-Number(!(b.track.default||b.track.isDefault))||a.index-b.index)[0]?.track||null}
function matchPreservedSubtitleTrack(tracks,wanted){if(!Array.isArray(tracks)||!wanted)return null;const items=tracks.filter(track=>track&&typeof track==='object'),url=String(wanted.url||'');if(url){const exact=items.find(track=>String(track.url||'')===url);if(exact)return exact}const label=String(wanted.label||'').trim(),language=String(wanted.language||'').trim().toLowerCase();if(!label&&!language)return null;const matches=items.filter(track=>(!label||String(track.label||'').trim()===label)&&(!language||String(track.language||'').trim().toLowerCase()===language));return matches.length===1?matches[0]:null}"#;
const KOREAN_SUBTITLE_RESOLVE_PATCH: &str = r#"    if(context.preservedSubtitle?.src){
      const preserved=context.preservedSubtitle;
      attachSubtitle(preserved.src,preserved.label||'자막',{path:preserved.path||null,assUrl:preserved.assUrl||null,assPath:preserved.assPath||null,fonts:preserved.fonts||[],source:preserved.source||null,saved:Boolean(preserved.saved),from:preserved.from||null,fromName:preserved.fromName||''});
      if(context.preservedSubtitleTrack){
        const subtitleTracksLoadPromise=currentPlaybackContext.tracksPromise||null,playerGeneration=playbackRequestId;
        if(subtitleTracksLoadPromise)await subtitleTracksLoadPromise;
        if(playerGeneration!==playbackRequestId)return;
        const track=matchPreservedSubtitleTrack(currentPlaybackContext.subtitleTracks,context.preservedSubtitleTrack);
        currentPlaybackContext.selectedSubtitleTrack=track?.url||'';
        renderSubtitleTracks();
      }
    }else if(context.preservedSubtitleTrack){
      const subtitleTracksLoadPromise=currentPlaybackContext.tracksPromise||null,playerGeneration=playbackRequestId;
      if(subtitleTracksLoadPromise)await subtitleTracksLoadPromise;
      if(playerGeneration!==playbackRequestId)return;
      const track=matchPreservedSubtitleTrack(currentPlaybackContext.subtitleTracks,context.preservedSubtitleTrack);
      if(track){currentPlaybackContext.selectedSubtitleTrack=track.url;selectSubtitleTrack(track,{auto:true,notice:'서버 전환 후 선택한 자막을 다시 적용했습니다.'});}
      else{currentPlaybackContext.selectedSubtitleTrack='';renderSubtitleTracks();$('#subtitleState').textContent='선택한 자막을 새 서버에서 확인하지 못했습니다. 다른 자막을 자동으로 고르지 않았어요.';}
    }else ensureSubtitle(stream,searchTitle,episode);"#;

fn old_episode_title_function() -> String {
    r#"function episodeTitle(episode){const name=String(episode?.name||episode?.number||'');return /\d$/.test(name)?`${name}화`:name}"#.into()
}

fn host_anchor(text: &str, anchor: &str) -> String {
    if text.contains("\r\n") {
        anchor.replace('\n', "\r\n")
    } else {
        anchor.to_owned()
    }
}

fn replace_unique(text: &str, anchor: &str, replacement: &str, label: &str) -> Result<String, String> {
    let host_anchor = host_anchor(text, anchor);
    if text.matches(host_anchor.as_str()).count() != 1 {
        return Err(format!("{label}: 공식 연결점이 없거나 중복됐습니다."));
    }
    let eol = if text.contains("\r\n") { "\r\n" } else { "\n" };
    let replacement = replacement.replace('\n', eol);
    Ok(text.replacen(host_anchor.as_str(), &replacement, 1))
}

fn text_at<'a>(source: &'a ModuleArtifact, path: &str) -> Result<&'a str, String> {
    source
        .files
        .get(path)
        .ok_or_else(|| format!("공식 파일이 없습니다: {path}"))
        .and_then(|bytes| std::str::from_utf8(bytes).map_err(|_| format!("{path}가 UTF-8이 아닙니다.")))
}

fn module_manifest(
    id: &str,
    title: &str,
    order: u16,
    target: &str,
    purpose: &str,
    changed_files: &[&str],
    anchors: &[&str],
    performance_evidence: &str,
) -> ModuleManifest {
    ModuleManifest {
        id: id.into(),
        title: title.into(),
        revision: 1,
        order,
        dependencies: Vec::new(),
        conflicts: Vec::new(),
        required_anchors: anchors.iter().map(|anchor| (*anchor).into()).collect(),
        review: ModuleReview {
            discovery_sources: vec![ModuleDiscoverySource::UserRequest],
            discovery_reference: "WORK_STATE.md".into(),
            target: target.into(),
            purpose: purpose.into(),
            reproduction_conditions: vec![
                "공식 v0.5.68 고정 원본에서 명시한 연결점이 각각 한 번만 존재해야 합니다.".into(),
            ],
            changed_files: changed_files.iter().map(|path| (*path).into()).collect(),
            applicability_conditions: vec![
                "공식 소스의 UTF-8 파일과 검토된 anchor가 정확히 일치해야 합니다.".into(),
                "anchor가 바뀌거나 중복된 구조에서는 적용을 거부합니다.".into(),
            ],
            performance_evidence: vec![performance_evidence.into()],
            pre_verification: vec![
                "공식 원본의 변경 파일 범위와 anchor 개수를 먼저 확인합니다.".into(),
            ],
            post_verification: vec![
                "선택 모듈의 산출물만 포함하고 verify가 생성 내용을 확인합니다.".into(),
                "모듈을 선택하지 않은 산출물에는 해당 런타임 파일이 없어야 합니다.".into(),
            ],
            official_resolution_criteria: vec![
                "공식 원본이 같은 사용자 기능을 제공하고 해당 기능의 구조 및 수용 조건을 통과하면 그 모듈만 적용에서 제외합니다.".into(),
            ],
            removal_restore_conditions: vec![
                "공통 트랜잭션이 공식 원본에서 재생성하고 해당 모듈의 파일 경로만 ledger에서 제거합니다.".into(),
            ],
        },
    }
}

struct OpEdSkipShortcutModule {
    manifest: ModuleManifest,
}

impl OpEdSkipShortcutModule {
    fn new() -> Self {
        let mut manifest = module_manifest(
            OP_ED_MODULE_ID,
            "OP/ED 단축키 설정",
            90,
            "공식 player.js의 OP/ED 건너뛰기와 플레이어 재생 설정",
            "기본 S 동작을 유지하면서 사용자가 겹치지 않는 문자 키를 지정하고 플레이어 설정에서 바꿀 수 있게 합니다. 기존 OP/ED 감지와 skipNow 동작은 그대로 사용합니다.",
            &[OP_ED_PLAYER_PATH, OP_ED_HTML_PATH, OP_ED_RUNTIME_PATH],
            &[
                "src/player.js:hard-coded-op-ed-skip",
                "src/index.html:player-seek-settings-row",
                "src/index.html:player-script-tail",
            ],
            "추가 API 요청이나 영상 작업은 없습니다. 저장하는 설정은 localStorage의 단일 키이며 CPU·RAM 변화는 실제 Electron에서 측정하지 않았습니다.",
        );
        manifest.revision = 2;
        Self { manifest }
    }

    fn counts(&self, source: &ModuleArtifact) -> BTreeMap<String, usize> {
        let player = source.files.get(OP_ED_PLAYER_PATH).and_then(|bytes| std::str::from_utf8(bytes).ok());
        let html = source.files.get(OP_ED_HTML_PATH).and_then(|bytes| std::str::from_utf8(bytes).ok());
        BTreeMap::from([
            (self.manifest.required_anchors[0].clone(), player.map_or(0, |text| text.matches(OP_ED_OLD_BRANCH).count())),
            (self.manifest.required_anchors[1].clone(), html.map_or(0, |text| text.matches("id=\"psSeekSteps\"").count())),
            (self.manifest.required_anchors[2].clone(), html.map_or(0, |text| text.matches(OP_ED_SCRIPT_TAG).count())),
        ])
    }

    fn module_output_present(&self, source: &ModuleArtifact) -> bool {
        let Some(player) = source.files.get(OP_ED_PLAYER_PATH).and_then(|bytes| std::str::from_utf8(bytes).ok()) else {
            return false;
        };
        let Some(html) = source.files.get(OP_ED_HTML_PATH).and_then(|bytes| std::str::from_utf8(bytes).ok()) else {
            return false;
        };
        player.matches("dinoConfiguredSkipCode").count() == 2
            && player.contains("dinoSkipReservedCodes.has(dinoStoredSkipCode)")
            && html.matches(&format!("src=\"{OP_ED_SCRIPT_PATH}\"")).count() == 1
            && source.files.get(OP_ED_RUNTIME_PATH).is_some_and(|bytes| bytes.as_slice() == OP_ED_RUNTIME.as_bytes())
    }
}

impl PatchModule for OpEdSkipShortcutModule {
    fn manifest(&self) -> &ModuleManifest {
        &self.manifest
    }

    fn file_scope(&self) -> Vec<String> {
        self.manifest.review.changed_files.clone()
    }

    fn composable_file_scope(&self) -> Vec<String> {
        vec![OP_ED_HTML_PATH.into(), OP_ED_PLAYER_PATH.into()]
    }

    fn inspect_source(&self, source: &ModuleArtifact) -> ModuleEvidence {
        let counts = self.counts(source);
        let anchors_match = counts.values().all(|count| *count == 1);
        let solved = self.module_output_present(source);
        ModuleEvidence {
            issue_reproduced: anchors_match && !solved,
            source_structure_inspected: true,
            official_solution_structure_matches: solved,
            official_solution_acceptance_passed: solved,
            anchor_occurrences: counts,
            ..ModuleEvidence::default()
        }
    }

    fn preview(&self, source: &ModuleArtifact) -> Result<ModuleArtifact, String> {
        if !self.inspect_source(source).issue_reproduced {
            return Err("공식 OP/ED 처리 또는 플레이어 설정 구조가 검토한 v0.5.68 anchor와 일치하지 않습니다.".into());
        }
        if source.files.contains_key(OP_ED_RUNTIME_PATH) {
            return Err("OP/ED 런타임 경로가 공식 원본에 이미 있습니다.".into());
        }
        let player = text_at(source, OP_ED_PLAYER_PATH)?;
        let player = replace_unique(player, OP_ED_OLD_BRANCH, OP_ED_NEW_BRANCH, "OP/ED key handler")?;
        let html = text_at(source, OP_ED_HTML_PATH)?;
        if html.matches("id=\"psSeekSteps\"").count() != 1 {
            return Err("플레이어 설정의 탐색 간격 영역이 없거나 중복됐습니다.".into());
        }
        let eol = if html.contains("\r\n") { "\r\n" } else { "\n" };
        let script = format!("{OP_ED_SCRIPT_TAG}{eol}  <script src=\"{OP_ED_SCRIPT_PATH}\"></script>");
        let html = replace_unique(html, OP_ED_SCRIPT_TAG, &script, "player.js script order")?;
        let mut candidate = source.clone();
        candidate.files.insert(OP_ED_PLAYER_PATH.into(), player.into_bytes());
        candidate.files.insert(OP_ED_HTML_PATH.into(), html.into_bytes());
        candidate.files.insert(OP_ED_RUNTIME_PATH.into(), OP_ED_RUNTIME.as_bytes().to_vec());
        Ok(candidate)
    }

    fn verify(&self, candidate: &ModuleArtifact) -> Result<(), String> {
        let player = text_at(candidate, OP_ED_PLAYER_PATH)?;
        let html = text_at(candidate, OP_ED_HTML_PATH)?;
        if player.matches("dinoConfiguredSkipCode").count() != 2
            || !player.contains("dinoSkipReservedCodes.has(dinoStoredSkipCode)")
            || player.contains(OP_ED_OLD_BRANCH)
            || html.matches(&format!("src=\"{OP_ED_SCRIPT_PATH}\"")).count() != 1
            || candidate.files.get(OP_ED_RUNTIME_PATH).map_or(true, |bytes| bytes.as_slice() != OP_ED_RUNTIME.as_bytes())
            || !OP_ED_RUNTIME.contains("dinoOpEdShortcutRow")
        {
            return Err("OP/ED 단축키 생성 결과 또는 설정 UI 연결이 예상과 다릅니다.".into());
        }
        Ok(())
    }
}

struct KoreanEpisodeTitleModule {
    manifest: ModuleManifest,
}

impl KoreanEpisodeTitleModule {
    fn new() -> Self {
        Self {
            manifest: module_manifest(
                KOREAN_EPISODE_MODULE_ID,
                "명시된 한글 회차 제목 표시",
                91,
                "공식 app.js의 공통 episodeTitle() 표시 함수",
                "공급원이 title_korean, title_ko, korean_title 또는 titleKo로 명시적으로 제공한 한글 회차 제목을 우선 표시하고, 값이 없으면 공식 회차 번호 및 제목 표시를 그대로 사용합니다. 자동 번역이나 네트워크 요청은 추가하지 않습니다.",
                &[KOREAN_EPISODE_APP_PATH],
                &["src/app.js:episode-title-display"],
                "기존 episodeTitle() 호출에서 문자열 후보를 한 번 확인합니다. 새 네트워크·디스크 요청이나 별도 캐시는 없습니다. Electron 렌더링 성능은 측정하지 않았습니다.",
            ),
        }
    }

    fn title_function(&self, source: &ModuleArtifact) -> Option<String> {
        let app = source.files.get(KOREAN_EPISODE_APP_PATH).and_then(|bytes| std::str::from_utf8(bytes).ok())?;
        let start = app.find("function episodeTitle(episode){")?;
        let tail = &app[start..];
        let end = tail.find('\n').unwrap_or(tail.len());
        Some(tail[..end].trim_end_matches('\r').to_owned())
    }
}

impl PatchModule for KoreanEpisodeTitleModule {
    fn manifest(&self) -> &ModuleManifest {
        &self.manifest
    }

    fn file_scope(&self) -> Vec<String> {
        self.manifest.review.changed_files.clone()
    }

    fn composable_file_scope(&self) -> Vec<String> {
        vec![KOREAN_EPISODE_APP_PATH.into()]
    }

    fn inspect_source(&self, source: &ModuleArtifact) -> ModuleEvidence {
        let function = self.title_function(source);
        let old_title = old_episode_title_function();
        let old_count = source.files.get(KOREAN_EPISODE_APP_PATH)
            .and_then(|bytes| std::str::from_utf8(bytes).ok())
            .map_or(0, |text| text.matches(old_title.as_str()).count());
        let solved = function.as_deref().is_some_and(|value| value == KOREAN_EPISODE_TITLE_WITH_EXPLICIT_KOREAN);
        let mut evidence = ModuleEvidence {
            source_structure_inspected: true,
            issue_reproduced: old_count == 1 && !solved,
            official_solution_structure_matches: solved,
            official_solution_acceptance_passed: solved,
            ..ModuleEvidence::default()
        };
        evidence.anchor_occurrences.insert(self.manifest.required_anchors[0].clone(), old_count);
        evidence
    }

    fn preview(&self, source: &ModuleArtifact) -> Result<ModuleArtifact, String> {
        if !self.inspect_source(source).issue_reproduced {
            return Err("공식 episodeTitle() 연결점이 검토된 v0.5.68 구조와 일치하지 않습니다.".into());
        }
        let app = text_at(source, KOREAN_EPISODE_APP_PATH)?;
        let old_title = old_episode_title_function();
        let app = replace_unique(app, &old_title, KOREAN_EPISODE_TITLE_WITH_EXPLICIT_KOREAN, "episodeTitle()")?;
        let mut candidate = source.clone();
        candidate.files.insert(KOREAN_EPISODE_APP_PATH.into(), app.into_bytes());
        Ok(candidate)
    }

    fn verify(&self, candidate: &ModuleArtifact) -> Result<(), String> {
        if self.title_function(candidate).as_deref() != Some(KOREAN_EPISODE_TITLE_WITH_EXPLICIT_KOREAN) {
            return Err("한글 회차 제목 우선 표시와 공식 fallback이 생성 결과에 없습니다.".into());
        }
        Ok(())
    }
}

struct KoreanSubtitleTrackPriorityModule {
    manifest: ModuleManifest,
}

impl KoreanSubtitleTrackPriorityModule {
    fn new() -> Self {
        let mut manifest = module_manifest(
            KOREAN_SUBTITLE_MODULE_ID,
            "한국어 자막 자동 선택 우선순위",
            92,
            "공식 app.js의 자동 한국어 회차 자막 선택과 player.js의 공급원 서버 전환",
            "자동 선택에서 일반·전체·대사 한국어 트랙을 번역·AI·특수 효과 전용 트랙보다 우선합니다. 같은 우선순위에서는 공급원 기본값을 존중하고 원래 순서를 유지합니다. 직접 서버를 바꿀 때 정확한 재생 위치, 재생/일시정지 상태, 현재 자막 파일과 유일하게 식별되는 트랙을 보존합니다.",
            &[KOREAN_SUBTITLE_APP_PATH, KOREAN_SUBTITLE_PLAYER_PATH],
            &[
                "src/app.js:korean-track-language-classifier-or-current-priority-output",
                "src/app.js:auto-korean-track-choice-or-current-priority-output",
                "src/app.js:subtitle-preserving-server-resolve-branch",
                "src/app.js:translated-track-label-or-current-priority-output",
                "src/player.js:manual-server-subtitle-context-or-current-output",
                "src/player.js:manual-server-resolve-call-or-current-output",
                "src/app.js:manual-server-play-state-or-current-output",
                "src/app.js:manual-server-context-or-current-output",
                "src/app.js:manual-server-hls-autoplay-or-current-output",
                "src/app.js:manual-server-non-hls-autoplay-or-current-output",
            ],
            "기존 트랙 배열의 제한된 정렬만 사용합니다. 네트워크·디스크 요청, 캐시 및 렌더러를 추가하지 않으며 실제 Electron CPU·RAM은 측정하지 않았습니다.",
        );
        manifest.revision = 3;
        Self {
            manifest,
        }
    }

    fn source_text<'a>(&self, source: &'a ModuleArtifact, path: &str) -> Option<&'a str> {
        source
            .files
            .get(path)
            .and_then(|bytes| std::str::from_utf8(bytes).ok())
    }

    fn counts(&self, source: &ModuleArtifact) -> BTreeMap<String, usize> {
        let app = self.source_text(source, KOREAN_SUBTITLE_APP_PATH);
        let player = self.source_text(source, KOREAN_SUBTITLE_PLAYER_PATH);
        let count = |text: Option<&str>, old: &str, output: &str| {
            text.map_or(0, |value| {
                let output_count = value.matches(output).count();
                if output_count > 0 { output_count } else { value.matches(old).count() }
            })
        };
        BTreeMap::from([
            (
                self.manifest.required_anchors[0].clone(),
                count(app, KOREAN_SUBTITLE_TRACK_ANCHOR, "function preferredKoreanSubtitleTrack(tracks)"),
            ),
            (
                self.manifest.required_anchors[1].clone(),
                count(app, KOREAN_SUBTITLE_PICK_ANCHOR, "const track=preferredKoreanSubtitleTrack(stream?.subtitleTracks),linkaniKorean="),
            ),
            (
                self.manifest.required_anchors[2].clone(),
                count(app, KOREAN_SUBTITLE_RESOLVE_ANCHOR, "if(context.preservedSubtitle?.src){"),
            ),
            (
                self.manifest.required_anchors[3].clone(),
                count(app, KOREAN_SUBTITLE_LABEL_ANCHOR, "isTranslatedSubtitleTrack(track)?' · 번역 트랙':''"),
            ),
            (
                self.manifest.required_anchors[4].clone(),
                count(player, KOREAN_SUBTITLE_SERVER_CONTEXT_ANCHOR, "const nextContext={...keep,resumeSeconds,resumeProgress,startPaused};"),
            ),
            (
                self.manifest.required_anchors[5].clone(),
                count(player, KOREAN_SUBTITLE_SERVER_RESOLVE_ANCHOR, KOREAN_SUBTITLE_SERVER_CALL_PATCH),
            ),
            (
                self.manifest.required_anchors[6].clone(),
                count(app, KOREAN_SUBTITLE_PLAY_ANCHOR, KOREAN_SUBTITLE_PLAY_STATE_LINE),
            ),
            (
                self.manifest.required_anchors[7].clone(),
                count(app, KOREAN_SUBTITLE_PLAY_CONTEXT_ANCHOR, KOREAN_SUBTITLE_PLAY_CONTEXT_PATCH),
            ),
            (
                self.manifest.required_anchors[8].clone(),
                count(app, KOREAN_SUBTITLE_HLS_START_ANCHOR, KOREAN_SUBTITLE_HLS_START_PATCH),
            ),
            (
                self.manifest.required_anchors[9].clone(),
                count(app, KOREAN_SUBTITLE_NON_HLS_START_ANCHOR, KOREAN_SUBTITLE_NON_HLS_START_PATCH),
            ),
        ])
    }

    fn app_output_present(&self, source: &ModuleArtifact) -> bool {
        let Some(app) = self.source_text(source, KOREAN_SUBTITLE_APP_PATH) else {
            return false;
        };
        app.matches("function isTranslatedSubtitleTrack(track)").count() == 1
            && app.matches("function preferredKoreanSubtitleTrack(tracks)").count() == 1
            && app.matches("function matchPreservedSubtitleTrack(tracks,wanted)").count() == 1
            && app.matches(KOREAN_SUBTITLE_TRACK_ANCHOR).count() == 1
            && app
                .matches("const track=preferredKoreanSubtitleTrack(stream?.subtitleTracks),linkaniKorean=")
                .count()
                == 1
            && app.matches("isTranslatedSubtitleTrack(track)?' · 번역 트랙':''").count() == 1
            && app.matches("if(context.preservedSubtitle?.src){").count() == 1
            && app.matches(KOREAN_SUBTITLE_PLAY_STATE_LINE).count() == 1
            && app.matches(KOREAN_SUBTITLE_PLAY_CONTEXT_PATCH).count() == 1
            && app.matches(KOREAN_SUBTITLE_HLS_START_PATCH).count() == 1
            && app.matches(KOREAN_SUBTITLE_NON_HLS_START_PATCH).count() == 1
            && !app.contains(KOREAN_SUBTITLE_PICK_ANCHOR)
            && !app.contains(KOREAN_SUBTITLE_LABEL_ANCHOR)
            && !app.contains(KOREAN_SUBTITLE_RESOLVE_ANCHOR)
            && !app.contains(KOREAN_SUBTITLE_HLS_START_ANCHOR)
            && !app.contains(KOREAN_SUBTITLE_NON_HLS_START_ANCHOR)
    }

    fn player_output_present(&self, source: &ModuleArtifact) -> bool {
        let Some(player) = self.source_text(source, KOREAN_SUBTITLE_PLAYER_PATH) else {
            return false;
        };
        player.matches("const nextContext={...keep,resumeSeconds,resumeProgress,startPaused};").count() == 1
            && player.matches("if (preservedSubtitle?.src) nextContext.preservedSubtitle = preservedSubtitle;").count() == 1
            && player.matches("if (preservedSubtitleTrack) nextContext.preservedSubtitleTrack = preservedSubtitleTrack;").count() == 1
            && player.matches("delete keep.selectedSubtitleTrack;").count() == 1
            && player.matches("delete keep.tracksPromise;").count() == 1
            && player.matches("delete keep.tracksLoading;").count() == 1
            && player.matches("delete keep.subtitleTracksPromise;").count() == 1
            && player.matches(KOREAN_SUBTITLE_SERVER_CALL_PATCH).count() == 1
            && !player.contains(KOREAN_SUBTITLE_SERVER_RESOLVE_ANCHOR)
    }

    fn module_output_present(&self, source: &ModuleArtifact) -> bool {
        self.app_output_present(source) && self.player_output_present(source)
    }
}

impl PatchModule for KoreanSubtitleTrackPriorityModule {
    fn manifest(&self) -> &ModuleManifest {
        &self.manifest
    }

    fn file_scope(&self) -> Vec<String> {
        self.manifest.review.changed_files.clone()
    }

    fn composable_file_scope(&self) -> Vec<String> {
        vec![KOREAN_SUBTITLE_APP_PATH.into(), KOREAN_SUBTITLE_PLAYER_PATH.into()]
    }

    fn inspect_source(&self, source: &ModuleArtifact) -> ModuleEvidence {
        let counts = self.counts(source);
        let anchors_match = counts.values().all(|count| *count == 1);
        let solved = self.module_output_present(source);
        ModuleEvidence {
            issue_reproduced: anchors_match && !solved,
            source_structure_inspected: true,
            official_solution_structure_matches: solved,
            official_solution_acceptance_passed: solved,
            anchor_occurrences: counts,
            ..ModuleEvidence::default()
        }
    }

    fn preview(&self, source: &ModuleArtifact) -> Result<ModuleArtifact, String> {
        if !self.inspect_source(source).issue_reproduced {
            return Err("공식 한국어 자막 선택 구조가 검토된 v0.5.68 anchor와 일치하지 않습니다.".into());
        }
        let mut app = text_at(source, KOREAN_SUBTITLE_APP_PATH)?.to_owned();
        if app.matches("function isTranslatedSubtitleTrack(track)").count() == 0
            && app.contains(KOREAN_SUBTITLE_TRACK_ANCHOR)
        {
            app = replace_unique(
                &app,
                KOREAN_SUBTITLE_TRACK_ANCHOR,
                &format!("{KOREAN_SUBTITLE_TRACK_ANCHOR}\n{KOREAN_SUBTITLE_HELPERS}"),
                "Korean subtitle rank helpers",
            )?;
        } else if app.matches("function preferredKoreanSubtitleTrack(tracks)").count() != 1 {
            return Err("한국어 자막 우선순위 helper anchor가 없거나 중복됐습니다.".into());
        }
        if !app.contains("const track=preferredKoreanSubtitleTrack(stream?.subtitleTracks),linkaniKorean=")
            && app.contains(KOREAN_SUBTITLE_PICK_ANCHOR)
        {
            app = replace_unique(
                &app,
                KOREAN_SUBTITLE_PICK_ANCHOR,
                "const track=preferredKoreanSubtitleTrack(stream?.subtitleTracks),linkaniKorean=",
                "automatic Korean track choice",
            )?;
        }
        if !app.contains("isTranslatedSubtitleTrack(track)?' · 번역 트랙':''")
            && app.contains(KOREAN_SUBTITLE_LABEL_ANCHOR)
        {
            app = replace_unique(
                &app,
                KOREAN_SUBTITLE_LABEL_ANCHOR,
                "isTranslatedSubtitleTrack(track)?' · 번역 트랙':''",
                "translated track label",
            )?;
        }
        if !app.contains("if(context.preservedSubtitle?.src){")
            && app.contains(KOREAN_SUBTITLE_RESOLVE_ANCHOR)
        {
            app = replace_unique(
                &app,
                KOREAN_SUBTITLE_RESOLVE_ANCHOR,
                KOREAN_SUBTITLE_RESOLVE_PATCH,
                "preserve subtitle on provider server switch",
            )?;
        }
        if !app.contains(KOREAN_SUBTITLE_PLAY_STATE_LINE) && app.contains(KOREAN_SUBTITLE_PLAY_ANCHOR) {
            app = replace_unique(
                &app,
                KOREAN_SUBTITLE_PLAY_ANCHOR,
                &format!("{KOREAN_SUBTITLE_PLAY_ANCHOR}\n{KOREAN_SUBTITLE_PLAY_STATE_LINE}"),
                "manual server playback state capture",
            )?;
        }
        if !app.contains(KOREAN_SUBTITLE_PLAY_CONTEXT_PATCH)
            && app.contains(KOREAN_SUBTITLE_PLAY_CONTEXT_ANCHOR)
        {
            app = replace_unique(
                &app,
                KOREAN_SUBTITLE_PLAY_CONTEXT_ANCHOR,
                KOREAN_SUBTITLE_PLAY_CONTEXT_PATCH,
                "one-shot playback state context",
            )?;
        }
        if !app.contains(KOREAN_SUBTITLE_HLS_START_PATCH) && app.contains(KOREAN_SUBTITLE_HLS_START_ANCHOR) {
            app = replace_unique(
                &app,
                KOREAN_SUBTITLE_HLS_START_ANCHOR,
                KOREAN_SUBTITLE_HLS_START_PATCH,
                "preserve paused state after HLS manifest load",
            )?;
        }
        if !app.contains(KOREAN_SUBTITLE_NON_HLS_START_PATCH)
            && app.contains(KOREAN_SUBTITLE_NON_HLS_START_ANCHOR)
        {
            app = replace_unique(
                &app,
                KOREAN_SUBTITLE_NON_HLS_START_ANCHOR,
                KOREAN_SUBTITLE_NON_HLS_START_PATCH,
                "preserve paused state after non-HLS server switch",
            )?;
        }

        let mut player = text_at(source, KOREAN_SUBTITLE_PLAYER_PATH)?.to_owned();
        if !player.contains("const nextContext={...keep,resumeSeconds,resumeProgress,startPaused};")
            && player.contains(KOREAN_SUBTITLE_SERVER_CONTEXT_ANCHOR)
        {
            player = replace_unique(
                &player,
                KOREAN_SUBTITLE_SERVER_CONTEXT_ANCHOR,
                KOREAN_SUBTITLE_SERVER_CONTEXT_PATCH,
                "capture selected subtitle before provider server switch",
            )?;
        }
        if player.contains(KOREAN_SUBTITLE_SERVER_RESOLVE_ANCHOR) {
            player = replace_unique(
                &player,
                KOREAN_SUBTITLE_SERVER_RESOLVE_ANCHOR,
                KOREAN_SUBTITLE_SERVER_CALL_PATCH,
                "pass preserved subtitle to provider server resolve",
            )?;
        }
        let mut candidate = source.clone();
        candidate.files.insert(KOREAN_SUBTITLE_APP_PATH.into(), app.into_bytes());
        candidate.files.insert(KOREAN_SUBTITLE_PLAYER_PATH.into(), player.into_bytes());
        Ok(candidate)
    }

    fn verify(&self, candidate: &ModuleArtifact) -> Result<(), String> {
        if !self.module_output_present(candidate) {
            let player = self.source_text(candidate, KOREAN_SUBTITLE_PLAYER_PATH).unwrap_or("");
            return Err(format!(
                "자동 한국어 트랙 우선순위 출력이 불완전합니다 (app={}, player={}, preserve={}, track={}, clear={}, request={}, call={}, oldCall={}).",
                self.app_output_present(candidate),
                self.player_output_present(candidate),
                player.matches("if (preservedSubtitle?.src) nextContext.preservedSubtitle = preservedSubtitle;").count(),
                player.matches("if (preservedSubtitleTrack) nextContext.preservedSubtitleTrack = preservedSubtitleTrack;").count(),
                player.matches("delete keep.tracksPromise;").count(),
                player.matches("const nextContext={...keep,resumeSeconds,resumeProgress,startPaused};").count(),
                player.matches(KOREAN_SUBTITLE_SERVER_CALL_PATCH).count(),
                player.matches(KOREAN_SUBTITLE_SERVER_RESOLVE_ANCHOR).count()
            ));
        }
        let app = self.source_text(candidate, KOREAN_SUBTITLE_APP_PATH).ok_or("생성된 app.js가 UTF-8이 아닙니다.")?;
        if !app.contains("if(!auto)currentPlaybackContext.manualSubtitle=true") {
            return Err("기존 사용자 직접 자막 선택 경계가 유지되지 않았습니다.".into());
        }
        Ok(())
    }
}

pub(crate) fn isolated_validation_modules() -> Vec<&'static dyn PatchModule> {
    verified_modules()
}

pub(crate) fn production_modules() -> Vec<&'static dyn PatchModule> {
    verified_modules()
}

fn verified_modules() -> Vec<&'static dyn PatchModule> {
    static OP_ED: std::sync::LazyLock<OpEdSkipShortcutModule> =
        std::sync::LazyLock::new(OpEdSkipShortcutModule::new);
    static KOREAN_EPISODE_TITLE: std::sync::LazyLock<KoreanEpisodeTitleModule> =
        std::sync::LazyLock::new(KoreanEpisodeTitleModule::new);
    static KOREAN_SUBTITLE_PRIORITY: std::sync::LazyLock<KoreanSubtitleTrackPriorityModule> =
        std::sync::LazyLock::new(KoreanSubtitleTrackPriorityModule::new);
    vec![&*OP_ED, &*KOREAN_EPISODE_TITLE, &*KOREAN_SUBTITLE_PRIORITY]
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::collections::BTreeSet;

    fn source() -> ModuleArtifact {
        let mut app = old_episode_title_function();
        app.push('\n');
        app.push_str(KOREAN_SUBTITLE_TRACK_ANCHOR);
        app.push('\n');
        app.push_str(KOREAN_SUBTITLE_PICK_ANCHOR);
        app.push_str("provider==='linkani'&&Boolean(stream?.subtitleUrl);\n");
        app.push_str(KOREAN_SUBTITLE_LABEL_ANCHOR);
        app.push_str("\n    ensureSubtitle(stream,searchTitle,episode);\nasync function selectSubtitleTrack(track,{auto=false,notice=''}){if(!auto)currentPlaybackContext.manualSubtitle=true}");
        app.push_str(&format!(
            "\n{KOREAN_SUBTITLE_PLAY_ANCHOR}\ncurrentPlaybackContext={{...context,currentUrl:src}};\n{KOREAN_SUBTITLE_HLS_START_ANCHOR}\n{KOREAN_SUBTITLE_NON_HLS_START_ANCHOR}\n}}"
        ));
        let player = format!(
            "function handlePlayerKey(event) {{\n{OP_ED_OLD_BRANCH}\n}}\nfunction selectVideoServer(label) {{\n  const context = currentPlaybackContext, video = $('#video'), episode = context.episode, key = videoServerKey(episode?.provider);\n  const duration = playbackDuration(), resumeProgress = duration ? Math.min(94, video.currentTime / duration * 100) : 0, title = context.subtitleTitle || $('#skipTitle').value.trim();\n{KOREAN_SUBTITLE_SERVER_CONTEXT_ANCHOR}\n{KOREAN_SUBTITLE_SERVER_RESOLVE_ANCHOR}\n}}"
        );
        ModuleArtifact {
            files: BTreeMap::from([
                (OP_ED_PLAYER_PATH.into(), player.into_bytes()),
                (OP_ED_HTML_PATH.into(), "<div id=\"playerSettings\"><div data-ps-pane=\"play\"><div class=\"ps-row\"><div id=\"psSeekSteps\"></div></div></div></div>\n  <script src=\"player.js\"></script>\n".as_bytes().to_vec()),
                (KOREAN_EPISODE_APP_PATH.into(), app.into_bytes()),
            ]),
        }
    }

    fn registry() -> ModuleRegistry<'static> {
        ModuleRegistry::new_isolated_validation_candidates(isolated_validation_modules())
            .expect("player convenience modules should be independently selectable")
    }

    #[test]
    fn verified_player_convenience_modules_are_registered_for_production() {
        let registry = production_registry();
        let ids = registry.registered_ids();
        assert_eq!(registry.module_count(), 11);
        assert!(ids.contains(OP_ED_MODULE_ID));
        assert_eq!(registry.modules[OP_ED_MODULE_ID].manifest().revision, 2);
        assert!(ids.contains(KOREAN_EPISODE_MODULE_ID));
        assert!(ids.contains(KOREAN_SUBTITLE_MODULE_ID));
        assert!(!ids.contains("dino.patch03.module.ass-plain-dialogue-user-style"));
        assert_eq!(registry.status_json()["newInstallEnabled"], true);
        assert_eq!(registry.status_json()["managerModuleSelectionAvailable"], true);
    }

    #[test]
    fn player_convenience_modules_are_separate_candidates_and_transform_only_selected_files() {
        let registry = registry();
        assert_eq!(registry.module_count(), 3);
        assert_eq!(registry.status_json()["status"], "VALIDATION_CANDIDATES_ONLY");
        let op_ed = OP_ED_MODULE_ID.to_owned();
        let korean_title = KOREAN_EPISODE_MODULE_ID.to_owned();

        let op_ed_only = registry.prepare(&source(), &BTreeSet::from([op_ed.clone()]), &BTreeMap::new(), None)
            .expect("OP/ED candidate should apply by itself");
        assert!(op_ed_only.artifact.files.contains_key(OP_ED_RUNTIME_PATH));
        assert!(!std::str::from_utf8(&op_ed_only.artifact.files[KOREAN_EPISODE_APP_PATH]).unwrap().contains("episode?.title_korean"));

        let korean_only = registry.prepare(&source(), &BTreeSet::from([korean_title.clone()]), &BTreeMap::new(), None)
            .expect("Korean episode title candidate should apply by itself");
        assert!(!korean_only.artifact.files.contains_key(OP_ED_RUNTIME_PATH));
        assert!(std::str::from_utf8(&korean_only.artifact.files[KOREAN_EPISODE_APP_PATH]).unwrap().contains("episode?.title_korean"));

        let combined = registry.prepare(&source(), &BTreeSet::from([op_ed, korean_title]), &BTreeMap::new(), None)
            .expect("both convenience candidates should compose");
        assert!(combined.artifact.files.contains_key(OP_ED_RUNTIME_PATH));
        registry.modules[OP_ED_MODULE_ID].verify(&combined.artifact).expect("selected OP/ED output must verify");
        registry.modules[KOREAN_EPISODE_MODULE_ID].verify(&combined.artifact).expect("selected title output must verify");
    }

    #[test]
    fn korean_subtitle_priority_is_independently_selectable_and_preserves_manual_selection() {
        let registry = registry();
        let module = registry.modules.get(KOREAN_SUBTITLE_MODULE_ID).expect("registered subtitle priority module");
        let source = source();
        assert!(module.inspect_source(&source).issue_reproduced);
        let selection = BTreeSet::from([KOREAN_SUBTITLE_MODULE_ID.to_owned()]);
        let prepared = registry
            .prepare(&source, &selection, &BTreeMap::new(), None)
            .expect("subtitle priority should compose independently");
        module.verify(&prepared.artifact).expect("selected subtitle output must verify");
        let app = text_at(&prepared.artifact, KOREAN_SUBTITLE_APP_PATH).unwrap();
        assert!(app.contains("preferredKoreanSubtitleTrack(stream?.subtitleTracks)"));
        assert!(app.contains("translatedUrl"));
        assert!(app.contains("translat(?:ed|ion)"));
        assert!(app.contains("karaoke"));
        assert!(app.contains("if(!auto)currentPlaybackContext.manualSubtitle=true"));
        assert!(app.contains("const subtitleTracksLoadPromise=currentPlaybackContext.tracksPromise||null"));
        assert!(app.contains("if(playerGeneration!==playbackRequestId)return"));
        assert!(app.contains("다른 자막을 자동으로 고르지 않았어요."));
        assert!(app.contains(KOREAN_SUBTITLE_PLAY_STATE_LINE));
        assert!(app.contains(KOREAN_SUBTITLE_PLAY_CONTEXT_PATCH));
        assert!(app.contains(KOREAN_SUBTITLE_HLS_START_PATCH));
        assert!(app.contains(KOREAN_SUBTITLE_NON_HLS_START_PATCH));
        let player = text_at(&prepared.artifact, KOREAN_SUBTITLE_PLAYER_PATH).unwrap();
        assert!(player.contains("const preservedSubtitle=currentSubtitle?.src?"));
        assert!(player.contains("const resumeSeconds=Number.isFinite(Number(video.currentTime))"));
        assert!(player.contains("const nextContext={...keep,resumeSeconds,resumeProgress,startPaused};"));
        assert!(player.contains("delete keep.selectedSubtitleTrack"));
        assert!(player.contains("nextContext.preservedSubtitleTrack = preservedSubtitleTrack"));
        assert!(!player.contains(KOREAN_SUBTITLE_SERVER_RESOLVE_ANCHOR));
        assert!(!module.inspect_source(&prepared.artifact).issue_reproduced);
    }

    #[test]
    fn korean_subtitle_priority_composes_with_other_player_modules_and_is_idempotent() {
        let registry = registry();
        let selected = BTreeSet::from([
            OP_ED_MODULE_ID.to_owned(),
            KOREAN_EPISODE_MODULE_ID.to_owned(),
            KOREAN_SUBTITLE_MODULE_ID.to_owned(),
        ]);
        let prepared = registry.prepare(&source(), &selected, &BTreeMap::new(), None)
            .expect("subtitle server preservation should compose with OP/ED and Korean titles");
        for id in &selected {
            registry.modules[id].verify(&prepared.artifact).expect("every selected module should verify");
        }
        let player = text_at(&prepared.artifact, KOREAN_SUBTITLE_PLAYER_PATH).unwrap();
        assert!(player.contains("dinoConfiguredSkipCode"));
        assert!(player.contains("nextContext.preservedSubtitle = preservedSubtitle"));
        assert_eq!(player.matches("function selectVideoServer(label)").count(), 1);
        let second = registry.prepare(&prepared.artifact, &selected, &BTreeMap::new(), None)
            .expect("repeated selection should retain the same composed output");
        assert_eq!(second.artifact.files, prepared.artifact.files);
    }

    #[test]
    fn unknown_or_duplicated_host_anchors_are_rejected_without_partial_output() {
        let registry = registry();
        let module = registry.modules.get(OP_ED_MODULE_ID).unwrap();
        let selection = BTreeSet::from([OP_ED_MODULE_ID.to_owned()]);
        let mut unknown = source();
        unknown.files.insert(OP_ED_PLAYER_PATH.into(), b"function handlePlayerKey(event) { /* upstream rewrite */ }".to_vec());
        assert!(registry.prepare(&unknown, &selection, &BTreeMap::new(), None).is_err());

        let mut duplicated = source();
        duplicated.files.get_mut(OP_ED_HTML_PATH).unwrap().extend_from_slice(source().files[OP_ED_HTML_PATH].as_slice());
        assert!(module.preview(&duplicated).is_err());
        assert!(!duplicated.files.contains_key(OP_ED_RUNTIME_PATH));
    }

    #[test]
    fn official_source_that_already_has_exact_feature_is_reported_as_solved() {
        let registry = registry();
        let selection = BTreeSet::from([OP_ED_MODULE_ID.to_owned(), KOREAN_EPISODE_MODULE_ID.to_owned(), KOREAN_SUBTITLE_MODULE_ID.to_owned()]);
        let prepared = registry.prepare(&source(), &selection, &BTreeMap::new(), None).unwrap();
        let op_ed = registry.modules.get(OP_ED_MODULE_ID).unwrap().inspect_source(&prepared.artifact);
        let korean = registry.modules.get(KOREAN_EPISODE_MODULE_ID).unwrap().inspect_source(&prepared.artifact);
        let subtitle = registry.modules.get(KOREAN_SUBTITLE_MODULE_ID).unwrap().inspect_source(&prepared.artifact);
        assert_eq!(inspect_module(registry.modules[OP_ED_MODULE_ID].manifest(), &op_ed), ModuleStatus::OfficiallySolved);
        assert_eq!(inspect_module(registry.modules[KOREAN_EPISODE_MODULE_ID].manifest(), &korean), ModuleStatus::OfficiallySolved);
        assert_eq!(inspect_module(registry.modules[KOREAN_SUBTITLE_MODULE_ID].manifest(), &subtitle), ModuleStatus::OfficiallySolved);
    }
}
