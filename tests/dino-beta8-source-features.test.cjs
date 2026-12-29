'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const read = file => readFileSync(path.join(__dirname, '..', file), 'utf8');
const previewPath = process.env.DINO_COMBINED_PREVIEW_ASAR;
const readRenderer = (file) => previewPath
  ? require('@electron/asar').extractFile(previewPath, file).toString('utf8')
  : read(file);
const app = readRenderer('src/app.js');

function adultCatalogMetadataAdapter() {
  const module = { exports: {} };
  const source = readRenderer('electron/adult-catalog-metadata.cjs');
  new Function('module', 'exports', source)(module, module.exports);
  return module.exports;
}

function loadFunction(name, next, context = {}) {
  const functionStart = app.indexOf(`function ${name}(`);
  const asyncStart = app.indexOf(`async function ${name}(`);
  const start = asyncStart >= 0 && (functionStart < 0 || asyncStart < functionStart) ? asyncStart : functionStart;
  const functionEnd = app.indexOf(`\nfunction ${next}(`, start);
  const asyncEnd = app.indexOf(`\nasync function ${next}(`, start);
  const end = functionEnd < 0 ? asyncEnd : asyncEnd < 0 ? functionEnd : Math.min(functionEnd, asyncEnd);
  assert.ok(start >= 0 && end > start);
  return vm.runInNewContext(`(${app.slice(start, end).trim()})`, context);
}

function loadAdultCatalogRuntime(vmContext, source = app) {
  const start = source.indexOf('const adultCatalog=');
  const end = source.indexOf('function toggleLibrary(', start);
  assert.ok(start >= 0 && end > start);
  const rendererStubs = `
function adultCatalogTitleDetails(item, primary=titleOf(item)) { return []; }
function renderAdultCatalogCards(items) { return renderCards('#adultCatalogGrid', items); }
`;
  vmContext.store ||= {get:(_key,fallback)=>fallback,set(){}};
  vmContext.URL ||= URL;
  vmContext.adultCatalogRetryItemTitle ||= loadFunction('adultCatalogRetryItemTitle','adultCatalogRetryTitleDetails');
  vmContext.document ||= {
    createElement(tagName){
      const element={tagName,dataset:{},children:[],attributes:new Map(),listeners:new Map(),textContent:'',title:'',value:'',
        setAttribute(name,value){this.attributes.set(name,String(value));},
        getAttribute(name){return this.attributes.get(name)||null;},
        addEventListener(name,handler){this.listeners.set(name,handler);},
        append(...children){this.children.push(...children);},
        appendChild(child){this.children.push(child);return child;},
        replaceChildren(...children){this.children=children;},
        focus(){this.focused=true;},
        classList:{add(){},remove(){},toggle(){},contains(){return false;}}
      };
      return element;
    }
  };
  if(typeof vmContext.$==='function'){
    const originalQuery=vmContext.$;
    vmContext.$=(...args)=>{
      const element=originalQuery(...args);
      if(element&&typeof element.replaceChildren!=='function')element.replaceChildren=function(...children){this.children=children;};
      if(element&&typeof element.append!=='function')element.append=function(...children){this.children??=[];this.children.push(...children);};
      return element;
    };
  }
  vm.runInContext(`${rendererStubs}\n${source.slice(start, end)}`, vmContext);
}

function adultCatalogFunctions() {
  const labels={reanime:'RE:Anime',miruro:'Miruro',animenosub:'Animenosub',ohli24:'Ohli24',linkkf:'Linkkf'};
  const origins={reanime:'https://reanime.to',miruro:'https://www.miruro.to',animenosub:'https://animenosub.to',ohli24:'https://www.ohli24.net',linkkf:'https://linkkf.app'};
  const identity=loadFunction('adultCatalogIdentity','adultCatalogSnapshotUrl',{adultCatalogProviderLabels:labels});
  const snapshotUrl=loadFunction('adultCatalogSnapshotUrl','adultCatalogSnapshot',{adultCatalogProviderOrigins:origins,URL});
  const snapshot=loadFunction('adultCatalogSnapshot','normalizeAdultCatalogMetadataRecord',{adultCatalogIdentity:identity,adultCatalogSnapshotUrl:snapshotUrl,adultCatalogProviderOrigins:origins,URL});
  const overrideContext={adultCatalogOverrideKey:'dinoAdultCatalogOverrides',adultCatalogIdentity:identity,adultCatalogSnapshot:snapshot};
  const readOverrides=loadFunction('readAdultCatalogOverrides','writeAdultCatalogOverride',overrideContext);
  const writeOverride=loadFunction('writeAdultCatalogOverride','cancelAdultCatalogPage',{...overrideContext,readAdultCatalogOverrides:readOverrides});
  const classify=loadFunction('classifyAdultCatalogItem','adultCatalogMetadataNeedsLookup',{adultCatalogIdentity:identity});
  const label=loadFunction('adultClassificationLabel','adultClassificationEvidenceLabel');
  const evidenceLabel=loadFunction('adultClassificationEvidenceLabel','adultClassificationPanelMarkup',{adultCatalogProviderLabels:labels});
  const update=loadFunction('updateAdultCatalogDecision','hydrateAdultCatalogManualEntries',{
    adultCatalogIdentity:identity,adultCatalogSnapshot:snapshot,writeAdultCatalogOverride:writeOverride,
    readAdultCatalogOverrides:readOverrides,classifyAdultCatalogItem:classify,
    setAdultCatalogCardItem:(catalog,workKey,item)=>catalog.items.set(workKey,item),
    deleteAdultCatalogCardItem:(catalog,workKey)=>catalog.items.delete(workKey)
  });
  const hydrate=loadFunction('hydrateAdultCatalogManualEntries','adultClassificationLabel',{
    readAdultCatalogOverrides:readOverrides,classifyAdultCatalogItem:classify,
    setAdultCatalogCardItem:(catalog,workKey,item)=>catalog.items.set(workKey,item),
    deleteAdultCatalogCardItem:(catalog,workKey)=>catalog.items.delete(workKey)
  });
  return {labels,identity,snapshot,readOverrides,writeOverride,classify,label,evidenceLabel,update,hydrate};
}

function adultCatalogMetadataCacheFunctions() {
  const adultCatalogMetadataCacheKey='dinoAdultCatalogVerifiedMetadata';
  const ADULT_CATALOG_METADATA_CACHE_MAX=256;
  const ADULT_CATALOG_METADATA_CACHE_TTL=90*24*60*60*1000;
  const normalize=loadFunction('normalizeAdultCatalogMetadataRecord','adultCatalogMetadataKey');
  const key=loadFunction('adultCatalogMetadataKey','hydrateAdultCatalogMetadataCache');
  const context={adultCatalogMetadataCacheKey,ADULT_CATALOG_METADATA_CACHE_MAX,ADULT_CATALOG_METADATA_CACHE_TTL,
    normalizeAdultCatalogMetadataRecord:normalize,adultCatalogMetadataKey:key};
  const hydrate=loadFunction('hydrateAdultCatalogMetadataCache','readAdultCatalogMetadata',context);
  const cache=loadFunction('cacheAdultCatalogMetadata','readAdultCatalogOverrides',{
    ...context,hydrateAdultCatalogMetadataCache:hydrate
  });
  return {normalize,hydrate,cache,key,adultCatalogMetadataCacheKey,ADULT_CATALOG_METADATA_CACHE_MAX,ADULT_CATALOG_METADATA_CACHE_TTL};
}

test('Adult Catalog shows bounded and sanitized AniList failure reasons', () => {
  const diagnosticText = loadFunction('adultCatalogDiagnosticText', 'adultCatalogRetryItemTitle');
  const labels = diagnosticText([
    { code: 'IDENTITY_CONFLICT' },
    { code: 'HTTP_REQUEST_FAILED', httpStatus: 503 },
    { code: 'HTTP_429' },
    { code: 'NETWORK_TIMEOUT' },
    { code: 'DNS_LOOKUP_FAILED' },
    { code: 'TLS_CERTIFICATE_ERROR' },
    { code: 'TLS_HANDSHAKE_FAILED' },
    { code: 'PROXY_CONNECTION_FAILED' },
    { code: 'NETWORK_CONNECTION_FAILED' },
    { code: 'GRAPHQL_ERROR' },
    { code: 'RESPONSE_FORMAT_ERROR' },
    { code: 'IDENTITY_UNRESOLVED' },
    { code: 'METADATA_NOT_REGISTERED' }
  ]);
  for (const label of ['식별자 응답 불일치', '자동 분류 보류', 'HTTP 요청 실패 (503)', '요청 제한(429)', '자동 재시도하지 않습니다',
    '응답 시간 초과', 'DNS 조회 실패', 'TLS 인증서 검증 실패', 'TLS 연결 협상 실패', '프록시 연결 실패', '서버 연결 실패',
    'GraphQL 오류', '응답 형식 오류', '작품 식별 정보 부족', '작품 정보 미등록']) {
    assert.match(labels, new RegExp(label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
  }
  assert.doesNotMatch(labels, /https?:|token|response body/i);
});

test('catalog route reuses app navigation and cards without changing the All view', () => {
  const html = readRenderer('src/index.html');
  assert.match(html, /data-view="all"[\s\S]+data-view="adultCatalog"[\s\S]+data-view="history"/);
  assert.match(app, /const pageItems=items\.slice\(pageStart,pageStart\+pageSize\)/);
  assert.match(app, /renderAdultCatalogCards\(pageItems\)/);
  assert.match(app, /function renderAdultCatalogCards\(items\)/,
    'the patched ASAR must package the function used by the catalog renderer');
  assert.match(readRenderer('src/index.html'), /id="adultCatalogPaging"[^>]+aria-label="분류 작품 목록 페이지 이동"/);
  assert.match(readRenderer('src/adult-catalog.css'), /adult-catalog-retry-paging\{display:flex;flex-direction:row/);
  assert.match(readRenderer('src/adult-catalog.css'), /adult-catalog-list-paging\{display:flex;flex-direction:row/);
  assert.match(app, /providerCatalog\('reanime','',adultCatalog.offset\)/);
  if (previewPath) {
    new vm.Script(app);
    assert.match(app, /adultCatalog\.scrollTop=main\.__dinoMainScrollTop\|\|0/);
    assert.equal((html.match(/data-view="adultCatalog"/g) || []).length, 1);
    const hasIntegratedSearch = /integrated-search\.js/.test(html);
    const hasPatch03HlsHook = /function updateFastHlsBuffer\(/.test(app);
    if (hasIntegratedSearch) assert.match(html, /integrated-search\.js/);
    else assert.doesNotMatch(html, /integrated-search\.js/);
    assert.match(app, /if\(name==='adultCatalog'\).*loadAdultCatalogPage/);
    if (hasPatch03HlsHook) {
      assert.match(app, /fastBufferPlayer\.on\(Hls\.Events\.LEVEL_LOADED/);
      assert.match(app, /addEventListener\('ratechange',event=>updateFastHlsBuffer/);
    } else {
      assert.doesNotMatch(app, /fastBufferPlayer\.on\(Hls\.Events\.LEVEL_LOADED/);
      assert.doesNotMatch(app, /addEventListener\('ratechange',event=>updateFastHlsBuffer/);
    }
  } else {
    assert.match(app, /adultCatalog\.scrollTop\s*=\s*(?:document\.querySelector\('main'\)|main)\.scrollTop/);
  }
});

test('catalog accepts only explicit named genre evidence with a matching provider identity', () => {
  const packageClassifier = previewPath ? adultCatalogFunctions().classify : null;
  const qualifies = item => (packageClassifier || adultCatalogFunctions().classify)(item).status === 'CONFIRMED_HENTAI';
  const item = { provider: 'reanime', id: 'example', mal_id: 'reanime:example', genres: [{ name: ' Hentai ' }] };
  assert.equal(qualifies(item), true);
  assert.equal(qualifies({...item,genres:[' Hentai ']}),true);
  assert.equal(adultCatalogFunctions().classify({...item,genres:['Ecchi'],adult:true}).status,'REVIEW_REQUIRED');
  for (const patch of [
    { genres: [] }, { genres: [{ id: 12 }] }, { genres: [{ name: 'Ecchi' }], adult: true },
    { genres: null, title: 'Hentai' }, { provider: 'miruro' }, { mal_id: 'reanime:other' },
  ]) assert.equal(qualifies({ ...item, ...patch }), false);
});

test('verified AniList metadata cache survives reload, expires stale entries, and remains bounded', () => {
  const {hydrate,cache,adultCatalogMetadataCacheKey,ADULT_CATALOG_METADATA_CACHE_MAX,ADULT_CATALOG_METADATA_CACHE_TTL}=adultCatalogMetadataCacheFunctions();
  const values=new Map(),storage={get:(key,fallback)=>values.has(key)?values.get(key):fallback,set:(key,value)=>values.set(key,JSON.parse(JSON.stringify(value)))};
  const now=1_800_000_000_000,record={source:'AniList GraphQL',status:'CONFIRMED_HENTAI',anilistId:7001,malId:8001,
    year:2022,format:'TV',season:'SUMMER',titles:['Verified Alias','原題'],evidence:{field:'genres',value:'Hentai'}};
  const sourceBound={...record,anilistId:null,malId:null,matchMethod:'exact-title-year-format',sourceMatch:{
    provider:'reanime',id:'source-only',workKey:'reanime:source-only',title:'Verified Alias',year:2022,format:'TV',season:'SUMMER'}};
  const catalog={dynamicMetadata:new Map(),metadataCacheLoaded:false};
  cache([record,sourceBound,{...record,anilistId:0,malId:0},{...record,evidence:{field:'isAdult',value:'true'}}],{storage,catalog,now});
  assert.equal(catalog.dynamicMetadata.size,2);
  assert.equal(values.get(adultCatalogMetadataCacheKey).version,1);
  assert.equal(values.get(adultCatalogMetadataCacheKey).entries.length,2);

  const restored={dynamicMetadata:new Map(),metadataCacheLoaded:false};
  hydrate({storage,catalog:restored,now:now+1000});
  assert.equal(restored.dynamicMetadata.size,2);
  assert.equal(restored.dynamicMetadata.get('anilist:7001').titles[0],'Verified Alias');
  assert.equal(restored.dynamicMetadata.get('anilist:7001').cachedAt,now);
  assert.equal(restored.dynamicMetadata.get('source:reanime:source-only').sourceMatch.id,'source-only');

  const staleStorage={get:()=>({version:1,entries:[{savedAt:now-ADULT_CATALOG_METADATA_CACHE_TTL-1,record}]})};
  const stale={dynamicMetadata:new Map(),metadataCacheLoaded:false};
  hydrate({storage:staleStorage,catalog:stale,now});
  assert.equal(stale.dynamicMetadata.size,0);

  const many=Array.from({length:ADULT_CATALOG_METADATA_CACHE_MAX+1},(_,index)=>({...record,
    anilistId:9000+index,malId:10000+index,titles:[`Title ${index}`]}));
  const bounded={dynamicMetadata:new Map(),metadataCacheLoaded:false};
  cache(many,{storage,catalog:bounded,now});
  assert.equal(bounded.dynamicMetadata.size,ADULT_CATALOG_METADATA_CACHE_MAX);
  assert.equal(values.get(adultCatalogMetadataCacheKey).entries.length,ADULT_CATALOG_METADATA_CACHE_MAX);
});

test('successful metadata revalidation clears stale positive entries while unverified failures preserve cache', () => {
  const {cache}=adultCatalogMetadataCacheFunctions();
  const values=new Map(),storage={get:(key,fallback)=>values.has(key)?values.get(key):fallback,set:(key,value)=>values.set(key,JSON.parse(JSON.stringify(value)))};
  const now=1_800_000_000_000,anilist={source:'AniList GraphQL',status:'CONFIRMED_HENTAI',anilistId:7010,malId:8010,
    year:2022,format:'TV',season:'SUMMER',titles:['ID Title'],evidence:{field:'genres',value:'Hentai'}};
  const sourceBound={...anilist,anilistId:7020,malId:8020,titles:['Source Title'],matchMethod:'exact-title-year-format',sourceMatch:{
    provider:'reanime',id:'source-key',workKey:'reanime:source-key',title:'Source Title',year:2022,format:'TV',season:'SUMMER'}};
  const catalog={dynamicMetadata:new Map(),metadataCacheLoaded:false};
  cache([anilist,sourceBound],{storage,catalog,now});
  assert.equal(catalog.dynamicMetadata.size,2);

  // An unavailable API response has no revalidation token, so a transient failure cannot erase or replace data.
  cache([],{storage,catalog,now:now+1});
  assert.equal(catalog.dynamicMetadata.size,2);

  // Source-key revalidation also clears a title-bound entry whose cache key is its AniList ID.
  cache([],{storage,catalog,now:now+2,revalidated:{sourceWorkKeys:['reanime:source-key']}});
  assert.equal(catalog.dynamicMetadata.size,1);
  assert.equal(catalog.dynamicMetadata.has('anilist:7020'),false);
  cache([],{storage,catalog,now:now+3,revalidated:{anilistIds:[7010],malIds:[8010]}});
  assert.equal(catalog.dynamicMetadata.size,0);
  assert.equal(values.get('dinoAdultCatalogVerifiedMetadata').entries.length,0);
});

test('title-bound AniList evidence is exact-source scoped and becomes review-required on changed identity fields', () => {
  const classify=adultCatalogFunctions().classify;
  const item={provider:'reanime',id:'source-only',mal_id:'reanime:source-only',title:'Verified Alias',
    title_japanese:'原題',year:2022,type:'TV',season:'SUMMER 2022',anilistId:null,malId:null};
  const evidence={source:'AniList GraphQL',status:'CONFIRMED_HENTAI',anilistId:7001,malId:8001,year:2022,
    format:'TV',season:'SUMMER',titles:['Verified Alias','原題'],evidence:{field:'genres',value:'Hentai'},
    matchMethod:'exact-title-year-format',sourceMatch:{provider:'reanime',id:'source-only',workKey:'reanime:source-only',
      title:'Verified Alias',year:2022,format:'TV',season:'SUMMER'}};
  assert.equal(classify(item,{verifiedMetadata:[evidence]}).status,'CONFIRMED_HENTAI');
  assert.equal(classify({...item,id:'other',mal_id:'reanime:other'},{verifiedMetadata:[evidence]}).status,'UNKNOWN');
  assert.equal(classify({...item,title:'Similar Alias'},{verifiedMetadata:[evidence]}).status,'REVIEW_REQUIRED');
  assert.equal(classify({...item,year:2023},{verifiedMetadata:[evidence]}).status,'REVIEW_REQUIRED');
  assert.equal(classify({...item,type:'MOVIE'},{verifiedMetadata:[evidence]}).status,'REVIEW_REQUIRED');
  assert.equal(classify({...item,anilistId:7002},{verifiedMetadata:[evidence]}).status,'REVIEW_REQUIRED');
  assert.equal(classify(item,{verifiedMetadata:[{...evidence,evidence:{field:'isAdult',value:'true'}}]}).status,'UNKNOWN',
    'an unrecognized AniList field is not accepted as genre evidence');
});

test('classification requires corroborated identity and preserves conflicts and scoped overrides', () => {
  const classify = adultCatalogFunctions().classify;
  const item = {provider:'reanime', id:'sample', mal_id:'reanime:sample',
    title:'Alternate Title', title_japanese:'Original Title', year:2020, malId:123};
  const evidence = {source:'AniList GraphQL',status:'CONFIRMED_HENTAI',malId:123,year:2020,
    format:'TV',season:'SUMMER',titles:['Original Title'],evidence:{field:'genres',value:'Hentai'}};
  const withEvidence = (...verifiedMetadata) => classify(item, {verifiedMetadata});
  assert.equal(classify(item).status, 'UNKNOWN');
  assert.equal(classify({...item, genres:[{name:'Ecchi'}], rating:'18+'}).status, 'REVIEW_REQUIRED');
  assert.equal(withEvidence(evidence).status, 'CONFIRMED_HENTAI');
  assert.equal(withEvidence({...evidence, titles:['Alternate Title']}).status, 'CONFIRMED_HENTAI');
  assert.equal(withEvidence({...evidence, malId:124}).status, 'UNKNOWN');
  assert.equal(withEvidence({...evidence, year:2021}).status, 'REVIEW_REQUIRED');
  assert.equal(withEvidence({...evidence, titles:['Original Titles']}).status, 'REVIEW_REQUIRED');
  const negative = {...evidence,status:'NOT_HENTAI',evidence:{field:'genres',value:'no-explicit-hentai-genre'}};
  assert.equal(withEvidence(negative).status, 'NOT_HENTAI');
  const conflict=withEvidence(evidence,negative);
  assert.equal(conflict.status, 'REVIEW_REQUIRED');
  assert.equal(conflict.conflict, true);
  assert.equal(conflict.evidence.length, 2);
  assert.equal(classify(item,{verifiedMetadata:[evidence],manual:{workKey:item.mal_id,action:'exclude'}}).status,'NOT_HENTAI');
  assert.equal(classify(item,{manual:{workKey:item.mal_id,action:'include'}}).manual,'include');
  assert.equal(classify(item,{manual:{workKey:'miruro:sample',action:'include'}}).status,'UNKNOWN');
});

test('detail classification actions persist provider-scoped choices and hydrate included works', () => {
  const {identity,readOverrides,update,hydrate}=adultCatalogFunctions();
  const sources=[
    {provider:'reanime',id:'same-title',mal_id:'reanime:same-title',title:'같은 제목',genres:[{name:'Hentai'}],url:'https://reanime.to/anime/same-title'},
    {provider:'miruro',id:'same-title',mal_id:'miruro:same-title',title:'같은 제목',genres:[],url:'https://www.miruro.to/watch/same-title'},
    {provider:'animenosub',id:'same-title',mal_id:'animenosub:same-title',title:'같은 제목',genres:[],url:'https://animenosub.to/anime/same-title/'},
    {provider:'ohli24',id:'17',mal_id:'ohli24:17',title:'같은 제목',genres:[],url:'https://www.ohli24.net/17/same-title.html'},
    {provider:'linkkf',id:'82',mal_id:'linkkf:82',title:'같은 제목',genres:[],url:'https://linkkf.app/up/82/'},
  ];
  const data=new Map(),storage={
    get:(key,fallback)=>data.has(key)?data.get(key):fallback,
    set:(key,value)=>data.set(key,JSON.parse(JSON.stringify(value)))
  };
  const catalog={items:new Map(),classifications:new Map()};
  for(const item of sources){
    assert.equal(identity(item).workKey,item.mal_id);
    const result=update(item,'include',{storage,catalog,verifiedMetadata:[]});
    assert.equal(result.ok,true,item.provider);
    assert.equal(result.classification.manual,'include');
    assert.ok(catalog.items.has(item.mal_id));
  }
  assert.equal(new Set(sources.map(item=>identity(item).workKey)).size,5);
  const excluded=update(sources[1],'exclude',{storage,catalog,verifiedMetadata:[]});
  assert.equal(excluded.classification.status,'NOT_HENTAI');
  assert.equal(catalog.items.has(sources[1].mal_id),false);
  assert.equal(catalog.items.has(sources[0].mal_id),true);
  assert.equal(readOverrides(storage).get('animenosub:same-title').item.url,'https://animenosub.to/anime/same-title/');

  const restored={items:new Map(),classifications:new Map(),displayPage:0,displayPageCount:1,displayPageSize:80,displayFilter:'',metadataRetryItems:new Map(),metadataRetrySavedAt:new Map(),
    metadataDiagnostics:[],metadataRetryDiagnostics:[],metadataRetryOmittedCount:0,metadataRetryExpiredCount:0,
    metadataRetryPersistenceFailed:false,metadataRetryTotal:0,metadataRetryCompleted:0,metadataRetrying:false,loading:false,done:false,metadataUnavailable:false};
  hydrate({storage,catalog:restored,verifiedMetadata:[]});
  assert.equal(restored.items.size,4);
  assert.equal(restored.items.get('linkkf:82').adultCatalogManual,true);
  assert.equal(restored.items.has('miruro:same-title'),false);
  const elements=new Map(),rendered=[];
  const $=selector=>{if(!elements.has(selector))elements.set(selector,{value:'',textContent:'',disabled:false,children:[],replaceChildren(...children){this.children=children;},attributes:new Map(),setAttribute(name,value){this.attributes.set(name,String(value))},getAttribute(name){return this.attributes.get(name)||null},classList:{toggle(){}}});return elements.get(selector)};
  const normalize=value=>String(value||'').toLowerCase();
  const filterItems=loadFunction('filterAdultCatalogItems','renderAdultCatalog',{
    titleOf:item=>item.title,normalizeSearchText:normalize,normalizeAdultCatalogText:normalize
  });
  const render=loadFunction('renderAdultCatalog','loadAdultCatalogPage',{
    adultCatalog:restored,ADULT_CATALOG_PAGE_SIZE:80,$,normalizeSearchText:value=>String(value||'').toLowerCase(),
    normalizeAdultCatalogText:normalize,filterAdultCatalogItems:filterItems,titleOf:item=>item.title,
    window:{DinoPatchSettings:{get:()=>true}},
    renderAdultCatalogManualDecisions:()=>{},
    sanitizeAdultCatalogMetadataDiagnostics:loadFunction('sanitizeAdultCatalogMetadataDiagnostics','persistAdultCatalogMetadataRetryState',{
      ADULT_CATALOG_METADATA_DIAGNOSTIC_CODES:new Set(['HTTP_REQUEST_FAILED','HTTP_429','NETWORK_TIMEOUT','NETWORK_ERROR','DNS_LOOKUP_FAILED',
        'TLS_CERTIFICATE_ERROR','TLS_HANDSHAKE_FAILED','PROXY_CONNECTION_FAILED','NETWORK_CONNECTION_FAILED',
        'GRAPHQL_ERROR','RESPONSE_FORMAT_ERROR','REQUEST_INPUT_INVALID','IDENTITY_UNRESOLVED','IDENTITY_AMBIGUOUS',
        'IDENTITY_LOOKUP_DEFERRED','METADATA_NOT_REGISTERED','NO_EXPLICIT_HENTAI_EVIDENCE','METADATA_INCOMPLETE'])
    }),
    adultCatalogDiagnosticText:loadFunction('adultCatalogDiagnosticText','adultCatalogRetryItemTitle'),
    renderAdultCatalogRetryQueue:()=>{},
    renderAdultCatalogCards:items=>rendered.splice(0,rendered.length,...items.map(item=>item.mal_id)),
    renderCards:(_,items)=>rendered.splice(0,rendered.length,...items.map(item=>item.mal_id))
  });
  render();
  assert.equal(rendered.length,4);
  $('#adultCatalogSearch').value='같은';
  render();
  assert.equal(rendered.length,4);
  $('#adultCatalogSearch').value='없는 제목';
  render();
  assert.equal(rendered.length,0);
  assert.match($('#adultCatalogStatus').textContent,/검색 결과가 없습니다/);
  restored.metadataRetrying=true;
  restored.metadataRetryTotal=100;
  restored.metadataRetryCompleted=36;
  render();
  assert.match($('#adultCatalogStatus').textContent,/재확인 요청 36\/100개/);
  assert.equal($('#adultCatalogStatus').getAttribute('aria-busy'),'true');

  const automatic=update(sources[0],'auto',{storage,catalog,verifiedMetadata:[]});
  assert.equal(automatic.classification.status,'CONFIRMED_HENTAI');
  assert.equal(automatic.classification.manual,null);
  assert.equal(readOverrides(storage).has('reanime:same-title'),false);
  assert.equal(catalog.items.get('reanime:same-title').adultCatalogManual,false);
});

test('malformed or cross-source saved overrides are ignored without title-based matching', () => {
  const {readOverrides}=adultCatalogFunctions();
  const storage={get:()=>({version:1,entries:[
    {workKey:'unknown:12',action:'include'},
    {workKey:'reanime:one',action:'include',item:{provider:'reanime',id:'two',mal_id:'reanime:two',title:'같은 제목'}},
    {workKey:'miruro:three',action:'include',item:{provider:'miruro',id:'three',mal_id:'miruro:three',title:'같은 제목',url:'javascript:alert(1)'}},
    {workKey:'linkkf:four',action:'remove'}
  ]})};
  const overrides=readOverrides(storage);
  assert.equal(overrides.has('unknown:12'),false);
  assert.equal(overrides.has('linkkf:four'),false);
  assert.equal(overrides.get('reanime:one').item,undefined);
  assert.equal(overrides.get('miruro:three').item.url,'');
  assert.equal(overrides.get('miruro:three').item.mal_id,'miruro:three');
});

test('detail buttons save the scoped choice, refresh the catalog, and restore automatic status', () => {
  const {labels,identity,readOverrides,classify,label,evidenceLabel,update}=adultCatalogFunctions();
  const values=new Map(),storage={get:(key,fallback)=>values.has(key)?values.get(key):fallback,set:(key,value)=>values.set(key,value)};
  const catalog={items:new Map(),classifications:new Map()},view={status:{textContent:''},evidence:{textContent:''},saved:{textContent:''}},listeners=new Map(),pressed=new Map();
  const buttons=['include','exclude','auto'].map(action=>({
    dataset:{adultClassificationAction:action},
    addEventListener:(type,listener)=>listeners.set(action,listener),
    setAttribute:(name,value)=>pressed.set(`${action}:${name}`,value)
  }));
  const panel={querySelector:selector=>selector.includes('status]')?view.status:selector.includes('evidence]')?view.evidence:view.saved,querySelectorAll:()=>buttons};
  const token=Symbol('detail'),item={provider:'linkkf',id:'17',mal_id:'linkkf:17',title:'Fixture',genres:[{name:'Hentai'}],url:'https://linkkf.app/up/17/'};
  let refreshes=0;
  const bind=loadFunction('bindAdultClassificationControls','hydrateAdultCatalogManualEntriesForPage',{
    adultCatalogIdentity:identity,adultClassificationLabel:label,adultClassificationEvidenceLabel:evidenceLabel,adultCatalogProviderLabels:labels,$:()=>panel,readAdultCatalogOverrides:readOverrides,classifyAdultCatalogItem:classify,
    readAdultCatalogMetadata:()=>[],store:storage,updateAdultCatalogDecision:update,adultCatalog:catalog,
    openDetail:{token},renderAdultCatalog:()=>refreshes++,toast:()=>{}
  });
  bind(item,token);
  listeners.get('include')();
  assert.equal(view.status.textContent,'직접 지정 · 야애니 탭에 표시');
  assert.equal(view.evidence.textContent,'사용자 직접 결정이 자동 분류보다 우선합니다.');
  assert.equal(view.saved.textContent,'저장됨 · 이 작품에만 적용');
  assert.equal(pressed.get('include:aria-pressed'),'true');
  assert.equal(catalog.items.has('linkkf:17'),true);
  listeners.get('exclude')();
  assert.equal(view.status.textContent,'직접 제외 · 야애니 탭에 표시되지 않음');
  assert.equal(catalog.items.has('linkkf:17'),false);
  listeners.get('auto')();
  assert.equal(view.status.textContent,'자동 분류 · 야애니');
  assert.equal(view.saved.textContent,'저장됨 · 자동 분류 사용');
  assert.equal(readOverrides(storage).has('linkkf:17'),false);
  assert.equal(refreshes,3);
});

test('detail panel exposes three persisted actions and keeps source identity in the existing detail flow', () => {
  const html=readRenderer('src/index.html');
  const css=readRenderer('src/adult-catalog.css');
  assert.match(html,/adult-catalog\.css/);
  assert.match(html,/<link rel="stylesheet" href="adult-catalog\.css"\s*\/>/);
  assert.match(css,/\.adult-classification-panel/);
  assert.match(css,/\.adult-catalog-manual-badge/);
  assert.match(app,/adultClassificationPanelMarkup\(a,adultClassification,adultManual\)/);
  assert.match(app,/if\(adultIdentity\)bindAdultClassificationControls\(a,token\)/);
  assert.match(app,/dinoAdultCatalogOverrides/);
  const detailPanelInTemplate=/const adultPanel=adultIdentity\?adultClassificationPanelMarkup\(a,adultClassification,adultManual\):''/.test(app)&&/\$\{adultPanel\}/.test(app);
  const detailPanelAppendedAfterTags=/if\(adultPanel\)\$\('#detailContent \.tags'\)\?\.insertAdjacentHTML\('afterend',adultPanel\)/.test(app);
  assert.ok(detailPanelInTemplate||detailPanelAppendedAfterTags,'detail classification controls must be connected to the rendered detail view');
  assert.match(app,/data-adult-classification-action="include"[\s\S]*data-adult-classification-action="exclude"[\s\S]*data-adult-classification-action="auto"/);
  assert.match(app,/const sourceItems=\[\.\.\.adultCatalog\.items\.values\(\)\];/);
  assert.match(app,/const items=filterAdultCatalogItems\(sourceItems,query\);/);
  assert.match(app,/renderAdultCatalogCards\(pageItems\)/);
  const main=read('electron/main.cjs');
  for(const provider of ['reanime','miruro','animenosub','ohli24','linkkf'])assert.match(main,new RegExp(`provider:\\s*['"]${provider}['"]`));
});

test('catalog paging retries failures, prevents duplicate requests and filters rendered cards', async () => {
  const elements = new Map();
  const $ = id => {
    if (!elements.has(id)) elements.set(id, { value: '', classList: { toggle() {} } });
    return elements.get(id);
  };
  const title = id => ({ provider: 'reanime', id, mal_id: `reanime:${id}`, title: id, genres: [{ name: 'Hentai' }] });
  const offsets = [];
  let result;
  let renderedKeys;
  const localSettings=new Map();
  const context = {
    $,
    store:{get:(key,fallback)=>localSettings.get(key)??fallback,set:(key,value)=>localSettings.set(key,value)},
    normalizeSearchText: value => String(value || '').toLowerCase(),
    normalizeAdultCatalogText: value => String(value || '').toLowerCase(),
    titleOf: item => item.title,
    renderCards: (_, items) => {
      result = items.map(item => item.id).join(',');
      renderedKeys = items.map(item => item.mal_id).join(',');
    },
    window: { lilac: { providerCatalog: async (_, __, offset) => {
      offsets.push(offset);
      if (offsets.length === 1) throw new Error('fixture failure');
      return { data: [title('alpha'), title('beta'), {...title('beta-other'),genres:[],rating:'18+'},
        {...title('beta-matched'),genres:[],malId:789,year:2020},
        {...title('beta-conflict'),genres:[],malId:789,anilistId:456,year:2020}], total: 5 };
    } } },
  };
  const vmContext=vm.createContext(context);
  loadAdultCatalogRuntime(vmContext);
  if(!previewPath){
    $('#adultCatalogMetadata').textContent=JSON.stringify({version:1,records:[
      {source:'AniList GraphQL',status:'CONFIRMED_HENTAI',malId:789,anilistId:123,year:2020,
        titles:['beta-matched','beta-conflict'],evidence:{field:'genres',value:'Hentai'}}
    ]});
    localSettings.set('dinoAdultCatalogOverrides',{version:1,entries:[
      {workKey:'reanime:alpha',action:'exclude'}, {workKey:'miruro:beta-other',action:'include'}
    ]});
  }
  await $('#adultCatalogMore').onclick();
  assert.equal($('#adultCatalogMore').textContent, '다시 시도');
  await Promise.all([$('#adultCatalogMore').onclick(), $('#adultCatalogMore').onclick()]);
  assert.deepEqual(offsets, [0, 0]);
  assert.equal(result, previewPath?'alpha,beta':'beta,beta-matched');
  $('#adultCatalogSearch').value = 'beta';
  $('#adultCatalogSearch').oninput();
  assert.equal(result, previewPath?'beta':'beta,beta-matched');
  assert.equal(renderedKeys, previewPath?'reanime:beta':'reanime:beta,reanime:beta-matched');
  if(!previewPath){
    assert.equal(vm.runInContext("adultCatalog.classifications.get('reanime:beta-conflict').status",vmContext),'REVIEW_REQUIRED');
    assert.equal(vm.runInContext("writeAdultCatalogOverride(store,'reanime:alpha','auto')",vmContext),true);
    assert.equal(vm.runInContext("readAdultCatalogOverrides(store).has('reanime:alpha')",vmContext),false);
    assert.equal(vm.runInContext("writeAdultCatalogOverride(store,'reanime:beta-other','include')",vmContext),true);
    assert.equal(vm.runInContext("readAdultCatalogOverrides(store).get('reanime:beta-other').action",vmContext),'include');
    const pending=[];
    vmContext.window.lilac.providerCatalog=()=>new Promise(resolve=>pending.push(resolve));
    vm.runInContext('adultCatalog.done=false',vmContext);
    const old=$('#adultCatalogMore').onclick();
    vm.runInContext('cancelAdultCatalogPage()',vmContext);
    const fresh=$('#adultCatalogMore').onclick();
    pending[1]({data:[],done:true});
    await fresh;
    pending[0]({data:[title('beta-stale')],done:true});
    await old;
    assert.equal(result,'beta,beta-matched');
    $('#adultCatalogSearch').value='unmatched';
    $('#adultCatalogSearch').oninput();
    assert.match($('#adultCatalogStatus').textContent,/검색 결과가 없습니다/);
  }
});

test('adult tab preserves a successful provider page when metadata IPC rejects and leaves it retryable', async () => {
  const catalogHelpers=adultCatalogFunctions();
  const identity=catalogHelpers.identity;
  const rateLimitEntry=loadFunction('adultCatalogRateLimitEntry','normalizedAdultCatalogRateLimit');
  const normalizedRateLimit=loadFunction('normalizedAdultCatalogRateLimit','retryAdultCatalogMetadata',{
    adultCatalogRateLimitEntry:rateLimitEntry
  });
  const sourceItem={provider:'reanime',id:'ipc-reject-page',mal_id:'reanime:ipc-reject-page',
    title:'Verified cached work',anilistId:154587,year:2023,type:'TV'};
  const cachedMetadata=[{source:'AniList GraphQL',status:'CONFIRMED_HENTAI',anilistId:154587}];

  for(const scenario of [
    {error:Object.assign(new Error('private transport detail'),{code:'ECONNRESET'}),expected:'NETWORK_ERROR'},
    {error:Object.assign(new Error('private rate-limit detail'),{status:429}),expected:'HTTP_429'}
  ]){
    const catalog={items:new Map(),classifications:new Map(),metadataRetryItems:new Map(),metadataRetrySavedAt:new Map(),
      seen:new Set(),request:0,offset:0,loading:false,metadataRetrying:false,done:false,started:false,error:false,
      metadataUnavailable:false,metadataDiagnostics:[],metadataRetryDiagnostics:[]};
    let providerCalls=0,metadataCalls=0,renderCalls=0,classified=null,queued=null;
    const loadContext={
      adultCatalog:catalog,
      store:{get:(_key,fallback)=>fallback,set(){}},
      readAdultCatalogOverrides:catalogHelpers.readOverrides,
      ADULT_CATALOG_METADATA_DIAGNOSTIC_CODES:new Set(['NETWORK_ERROR','HTTP_429','HTTP_REQUEST_FAILED']),
      hydrateAdultCatalogManualEntriesForPage() {},
      renderAdultCatalog(){renderCalls++;},
      window:{lilac:{
        async providerCatalog(provider,query,offset){providerCalls++;assert.equal(provider,'reanime');assert.equal(query,'');assert.equal(offset,0);return {data:[sourceItem],total:1,done:true};},
        async adultCatalogMetadata(){metadataCalls++;throw scenario.error;}
      }},
      normalizedAdultCatalogRateLimit:normalizedRateLimit,
      sanitizeAdultCatalogMetadataDiagnostics:entries=>entries.map(entry=>({code:entry.code,count:entry.count,phase:entry.phase,httpStatus:entry.httpStatus})),
      adultCatalogIdentity:identity,
      classifyAdultCatalogItem:catalogHelpers.classify,
      adultCatalogMetadataNeedsLookup:loadFunction('adultCatalogMetadataNeedsLookup','updateAdultCatalogDecision',{
        adultCatalogIdentity:identity,classifyAdultCatalogItem:catalogHelpers.classify
      }),
      rememberAdultCatalogMetadataRetryItems(items,workKeys){queued={items,workKeys};catalog.metadataRetryItems.set(sourceItem.mal_id,sourceItem);catalog.metadataUnavailable=true;},
      persistAdultCatalogMetadataRetryState(){return true;},
      readAdultCatalogMetadata(){return cachedMetadata;},
      classifyAdultCatalogItems(items,metadata){classified={items,metadata};}
    };
    const loadStart=app.indexOf('async function loadAdultCatalogPage(');
    const loadEnd=app.indexOf('\nfunction rememberAdultCatalogMetadataRetryItems(',loadStart);
    assert.ok(loadStart>=0&&loadEnd>loadStart);
    const load=vm.runInNewContext(`(${app.slice(loadStart,loadEnd).trim()})`,loadContext);

    await load();
    assert.equal(providerCalls,1);
    assert.equal(metadataCalls,1,'a rejected metadata bridge is not retried automatically');
    assert.equal(catalog.error,false,'metadata transport failure must not be reported as a provider page failure');
    assert.equal(catalog.offset,1,'the successful provider page is consumed');
    assert.equal(catalog.done,true);
    assert.equal(catalog.loading,false);
    assert.equal(renderCalls,2);
    assert.deepEqual(queued.items,[sourceItem]);
    assert.equal(queued.workKeys,null,'the complete provider page remains eligible for explicit metadata retry');
    assert.deepEqual(classified.items,[sourceItem]);
    assert.deepEqual(classified.metadata,cachedMetadata,'previously verified metadata is still applied');
    const diagnostics=JSON.parse(JSON.stringify(catalog.metadataDiagnostics));
    assert.deepEqual(diagnostics,[{code:scenario.expected,count:1,phase:'request',...(scenario.expected==='HTTP_429'?{httpStatus:429}:{})}]);
    assert.equal(JSON.stringify(diagnostics).includes('private'),false);
  }
});

test('adult tab connects paged RE:Anime IDs to transient trusted metadata before filtering and searching', async () => {
  const elements=new Map(),rendered=[];
  const $=selector=>{
    if(!elements.has(selector))elements.set(selector,{value:'',textContent:'',disabled:false,classList:{toggle(){}}});
    return elements.get(selector);
  };
  const sourceItem={provider:'reanime',id:'mapped-series',mal_id:'reanime:mapped-series',title:'Local Alias',title_japanese:'原題',
    synonyms:['Verified Alias'],year:2022,season:'SUMMER 2022',type:'TV',anilistId:9001,malId:7001,genres:[{name:'Ecchi'}]};
  let requested;
  const context={
    $,store:{get:(_key,fallback)=>fallback,set(){}},normalizeSearchText:value=>String(value||'').toLowerCase(),
    normalizeAdultCatalogText:value=>String(value||'').toLowerCase(),titleOf:item=>item.title,
    renderCards:(_target,items)=>rendered.splice(0,rendered.length,...items.map(item=>item.mal_id)),
    window:{lilac:{providerCatalog:async()=>({data:[sourceItem],total:1,done:true}),adultCatalogMetadata:async items=>{
      requested=items;
      return {available:true,records:[{source:'AniList GraphQL',status:'CONFIRMED_HENTAI',anilistId:9001,malId:7001,
        year:2022,format:'TV',season:'SUMMER',titles:['Verified Alias','原題'],evidence:{field:'genres',value:'Hentai'}}]};
    }}}
  };
  const vmContext=vm.createContext(context);
  loadAdultCatalogRuntime(vmContext);
  await $('#adultCatalogMore').onclick();
  assert.equal(requested[0].mal_id,'reanime:mapped-series');
  assert.deepEqual(rendered,['reanime:mapped-series']);
  assert.equal(vm.runInContext("adultCatalog.classifications.get('reanime:mapped-series').status",vmContext),'CONFIRMED_HENTAI');
  $('#adultCatalogSearch').value='verified alias';
  $('#adultCatalogSearch').oninput();
  assert.deepEqual(rendered,['reanime:mapped-series']);
  assert.equal(vm.runInContext('adultCatalog.metadataUnavailable',vmContext),false);
});

test('disabling automatic catalog lookup during an in-flight request preserves cached and queued decisions', async () => {
  const catalogHelpers=adultCatalogFunctions();
  const sourceItem={provider:'reanime',id:'lookup-setting-case',mal_id:'reanime:lookup-setting-case',title:'Lookup Setting Case'};
  const cachedMetadata=[{source:'AniList GraphQL',status:'CONFIRMED_HENTAI',anilistId:61001,year:2022,format:'TV',
    season:'FALL',titles:['Lookup Setting Case'],evidence:{field:'genres',value:'Hentai'}}];
  const priorDiagnostic=[{code:'HTTP_429',count:1,phase:'request',httpStatus:429}];
  const catalog={loading:false,metadataRetrying:false,done:false,request:0,started:false,error:false,offset:0,
    metadataRetryItems:new Map([['reanime:queued-before-toggle',{}]]),metadataDiagnostics:priorDiagnostic,
    metadataRetryDiagnostics:priorDiagnostic,seen:new Set()};
  let lookupCalls=0,cacheWrites=0,queueWrites=0,classifiedMetadata=null,resolveLookup;
  let automaticLookupEnabled=true;
  const loadContext={
    adultCatalog:catalog,
    store:{get:(_key,fallback)=>fallback,set(){}},
    readAdultCatalogOverrides:catalogHelpers.readOverrides,
    window:{DinoPatchSettings:{get:path=>path==='patch02.autoMetadataLookup'?automaticLookupEnabled:undefined},lilac:{
      providerCatalog:async()=>({data:[sourceItem],total:1,done:true}),
      adultCatalogMetadata:async()=>{lookupCalls++;return new Promise(resolve=>{resolveLookup=resolve;});}
    }},
    hydrateAdultCatalogManualEntriesForPage(){},renderAdultCatalog(){},
    adultCatalogIdentity:catalogHelpers.identity,
    classifyAdultCatalogItem:catalogHelpers.classify,
    adultCatalogMetadataNeedsLookup:loadFunction('adultCatalogMetadataNeedsLookup','updateAdultCatalogDecision',{
      adultCatalogIdentity:catalogHelpers.identity,classifyAdultCatalogItem:catalogHelpers.classify
    }),
    normalizedAdultCatalogRateLimit:()=>null,ADULT_CATALOG_METADATA_DIAGNOSTIC_CODES:new Set(),
    sanitizeAdultCatalogMetadataDiagnostics:entries=>entries,
    cacheAdultCatalogMetadata(){cacheWrites++;},
    rememberAdultCatalogMetadataRetryItems(){queueWrites++;},persistAdultCatalogMetadataRetryState(){},
    readAdultCatalogMetadata:()=>cachedMetadata,
    classifyAdultCatalogItems(_items,metadata){classifiedMetadata=metadata;}
  };
  const load=loadFunction('loadAdultCatalogPage','rememberAdultCatalogMetadataRetryItems',loadContext);
  const pending=load();
  for(let attempt=0;attempt<5&&lookupCalls===0;attempt++)await new Promise(resolve=>setImmediate(resolve));
  assert.equal(lookupCalls,1);
  automaticLookupEnabled=false;
  resolveLookup({available:true,records:[{source:'AniList GraphQL',status:'CONFIRMED_HENTAI',year:2022,
    titles:['new result'],evidence:{field:'genres',value:'Hentai'}}]});
  await pending;
  assert.equal(cacheWrites,0,'a request started before disabling does not overwrite metadata after the setting changes');
  assert.equal(queueWrites,0,'the setting change does not rewrite or discard queued retries');
  assert.equal(catalog.metadataRetryItems.has('reanime:queued-before-toggle'),true);
  assert.equal(catalog.metadataDiagnostics,priorDiagnostic);
  assert.equal(catalog.metadataRetryDiagnostics,priorDiagnostic);
  assert.equal(classifiedMetadata,cachedMetadata,'the last verified metadata is still used for the visible list');
  assert.equal(catalog.offset,1);
  assert.equal(catalog.loading,false);
});

test('re-enabling automatic metadata lookup refreshes the active catalog without resetting user decisions', () => {
  const start=app.indexOf('function refreshAdultCatalogForDinoSettings(');
  const end=app.indexOf('\nwindow.DinoPatchSettings?.subscribe?.(handleDinoSettingsChange);',start);
  assert.ok(start>=0&&end>start);
  const settingsState={autoMetadataLookupEnabled:false};
  const items=new Map([['reanime:manual-work',{manual:'exclude'}]]);
  const retryItems=new Map([['reanime:retry-work',{}]]);
  const seen=new Set(['reanime:old-page']);
  const adultCatalog={offset:72,done:true,started:true,seen,items,metadataRetryItems:retryItems};
  const view={classList:{contains:name=>name==='active'}};
  let loadCalls=0,renderCalls=0;
  const context={$:selector=>selector==='#adultCatalogView'?view:null,adultCatalog,dinoSettingsRuntimeState:settingsState,
    cancelAdultCatalogPage(){},loadAdultCatalogPage(){loadCalls++;},renderAdultCatalog(){renderCalls++;}};
  const {handleDinoSettingsChange:handle}=vm.runInNewContext(`${app.slice(start,end).trim()};({handleDinoSettingsChange})`,context);
  assert.equal(handle({patch02:{autoMetadataLookup:true}}),true);
  assert.equal(loadCalls,1);
  assert.equal(adultCatalog.offset,0);
  assert.equal(adultCatalog.done,false);
  assert.equal(adultCatalog.started,false);
  assert.equal(adultCatalog.seen.size,0);
  assert.equal(adultCatalog.items,items,'automatic refresh does not clear classification state');
  assert.equal(adultCatalog.metadataRetryItems,retryItems,'automatic refresh does not clear retry state');
  assert.equal(handle({patch02:{autoMetadataLookup:false}}),true);
  assert.equal(renderCalls,1,'disabling immediately refreshes visible status without another lookup');
  assert.equal(loadCalls,1);
});

test('automatic lookup toggles during a manual retry queue only the latest post-retry refresh', () => {
  const start=app.indexOf('function refreshAdultCatalogForDinoSettings(');
  const end=app.indexOf('\nwindow.DinoPatchSettings?.subscribe?.(handleDinoSettingsChange);',start);
  assert.ok(start>=0&&end>start);
  const settingsState={autoMetadataLookupEnabled:false,autoRefreshAfterManualRetry:false};
  const selected=new Set(['reanime:manual-include','reanime:manual-exclude']);
  const queue=new Map([['reanime:queued',{title:'keep'}]]);
  const adultCatalog={loading:false,metadataRetrying:true,offset:36,done:true,started:true,seen:new Set(['reanime:old']),
    items:new Map(),metadataRetryItems:queue,metadataRetrySelection:selected};
  const view={classList:{contains:name=>name==='active'}};
  let loadCalls=0,renderCalls=0,cancelCalls=0;
  const context={$:selector=>selector==='#adultCatalogView'?view:null,adultCatalog,dinoSettingsRuntimeState:settingsState,
    cancelAdultCatalogPage(){cancelCalls++;},
    loadAdultCatalogPage(){loadCalls++;},renderAdultCatalog(){renderCalls++;}};
  const {handleDinoSettingsChange:handle,refreshAdultCatalogForDinoSettings:refresh}=vm.runInNewContext(
    `${app.slice(start,end).trim()};({handleDinoSettingsChange,refreshAdultCatalogForDinoSettings})`,context);

  handle({patch02:{autoMetadataLookup:true}});
  assert.equal(settingsState.autoRefreshAfterManualRetry,true);
  handle({patch02:{autoMetadataLookup:false}});
  assert.equal(settingsState.autoRefreshAfterManualRetry,false);
  handle({patch02:{autoMetadataLookup:true}});
  assert.equal(settingsState.autoRefreshAfterManualRetry,true);
  assert.equal(loadCalls,0,'setting changes do not overlap or cancel the manual recheck');
  assert.equal(cancelCalls,0,'setting changes do not cancel the active manual retry');
  assert.equal(adultCatalog.metadataRetryItems,queue);
  assert.equal(adultCatalog.metadataRetrySelection,selected);

  adultCatalog.metadataRetrying=false;
  settingsState.autoRefreshAfterManualRetry=false;
  assert.equal(refresh(),true);
  assert.equal(loadCalls,1,'one refreshed catalog load starts after the manual recheck finishes');
  assert.equal(cancelCalls,1,'the completed manual retry is followed by one fresh catalog page');
  assert.equal(adultCatalog.items.size,0);
  assert.equal(adultCatalog.metadataRetryItems,queue);
  assert.equal(adultCatalog.metadataRetrySelection,selected);
});

test('recorded Frieren identity stays non-Hentai while a synthetic positive survives storage reload into the catalog renderer', async () => {
  const { lookupAdultCatalogMetadata } = adultCatalogMetadataAdapter();
  // These provider and AniList identifiers come from the previously observed live Re:Anime result.
  // The GraphQL response below is a bounded offline fixture, not another live AniList request.
  const frieren = { provider:'reanime',id:'frieren-beyond-journey-s-end-yw2a3j',
    mal_id:'reanime:frieren-beyond-journey-s-end-yw2a3j',title:'Sousou no Frieren',
    year:2023,type:'TV',season:'FALL 2023',anilistId:154587,genres:[] };
  let frierenRequestedId = null;
  const frierenResult = await lookupAdultCatalogMetadata([frieren], async (_query, variables) => {
    frierenRequestedId = variables.media0Id;
    return { media0:{id:154587,seasonYear:2023,format:'TV',season:'FALL',
      title:{romaji:'Sousou no Frieren'},synonyms:[],genres:['Drama']} };
  });
  assert.equal(frierenRequestedId,154587,'the recorded provider item is sent by exact AniList ID');
  assert.equal(frierenResult.available,true);
  assert.equal(frierenResult.records.length,1);
  assert.equal(frierenResult.records[0].status,'NOT_HENTAI');
  assert.deepEqual(frierenResult.diagnostics,[],
    'a valid negative genre result is represented as data rather than a lookup failure');
  assert.deepEqual(frierenResult.revalidated.anilistIds,[154587]);

  const unresolved = await lookupAdultCatalogMetadata([
    {provider:'reanime',id:'unresolved-offline-case',mal_id:'reanime:unresolved-offline-case'}
  ],async()=>{throw new Error('unresolved identities must not trigger a request');});
  assert.deepEqual(unresolved.diagnostics,[{code:'IDENTITY_UNRESOLVED',count:1}]);

  function runtime(sourceItem, storage, metadataLookup) {
    const elements=new Map(),rendered=[];
    const $=selector=>{
      if(!elements.has(selector))elements.set(selector,{value:selector==='#adultCatalogSort'?'title':'',textContent:'',
        disabled:false,hidden:false,attributes:new Map(),setAttribute(name,value){this.attributes.set(name,String(value));},
        getAttribute(name){return this.attributes.get(name)||null;},classList:{toggle(){}}});
      return elements.get(selector);
    };
    const store={get:(key,fallback)=>storage.has(key)?JSON.parse(JSON.stringify(storage.get(key))):fallback,
      set:(key,value)=>storage.set(key,JSON.parse(JSON.stringify(value)))};
    const context={$,store,URL,titleOf:item=>item.title_korean||item.title,
      normalizeSearchText:value=>String(value||'').normalize('NFKC').trim().toLocaleLowerCase(),
      normalizeAdultCatalogText:value=>String(value||'').normalize('NFKC').trim().toLocaleLowerCase(),
      adultCatalogProviderLabels:{reanime:'RE:Anime',miruro:'Miruro',animenosub:'Animenosub',ohli24:'Ohli24',linkkf:'Linkkf'},
      adultCatalogProviderOrigins:{reanime:'https://reanime.to',miruro:'https://www.miruro.to',
        animenosub:'https://animenosub.to',ohli24:'https://www.ohli24.net',linkkf:'https://linkkf.app'},
      renderCards:(_selector,items)=>rendered.splice(0,rendered.length,...items.map(item=>item.mal_id)),
      window:{lilac:{providerCatalog:async()=>({data:[sourceItem],total:1,done:true}),adultCatalogMetadata:metadataLookup}}};
    const vmContext=vm.createContext(context);
    loadAdultCatalogRuntime(vmContext);
    return {elements,rendered,vmContext,$};
  }

  const frierenStorage=new Map();
  const generalRuntime=runtime(frieren,frierenStorage,async()=>frierenResult);
  await generalRuntime.$('#adultCatalogMore').onclick();
  assert.equal(vm.runInContext('adultCatalog.error',generalRuntime.vmContext),false,
    'a valid non-Hentai metadata response remains a successful catalog page');
  assert.equal(vm.runInContext('adultCatalog.offset',generalRuntime.vmContext),1,
    'the validated provider page is consumed');
  assert.equal(vm.runInContext('adultCatalog.dynamicMetadata.size',generalRuntime.vmContext),1,
    'the explicit negative AniList result is cached');
  assert.equal(vm.runInContext('typeof classifyAdultCatalogItems',generalRuntime.vmContext),'function');
  assert.equal(vm.runInContext('adultCatalog.classifications.size',generalRuntime.vmContext),1,
    'the catalog page is classified after verified metadata is cached');
  assert.equal(vm.runInContext('JSON.stringify([...adultCatalog.classifications].map(([key,value])=>[key,value.status]))',generalRuntime.vmContext),
    JSON.stringify([['reanime:frieren-beyond-journey-s-end-yw2a3j','NOT_HENTAI']]));
  assert.equal(generalRuntime.rendered.length,0,'a verified ordinary work is not rendered as Hentai');
  assert.equal(vm.runInContext("adultCatalog.classifications.get('reanime:frieren-beyond-journey-s-end-yw2a3j').status",
    generalRuntime.vmContext),'NOT_HENTAI');
  assert.equal(frierenStorage.get('dinoAdultCatalogVerifiedMetadata').entries.length,1,
    'a verified negative result is cached separately from unresolved identity');
  assert.equal(frierenStorage.get('dinoAdultCatalogVerifiedMetadata').entries[0].record.status,'NOT_HENTAI');

  // Separate synthetic positive input exercises the production adapter, storage, restart hydration,
  // retry preservation, classification, and the Adult Catalog renderer without a live service call.
  const positive={provider:'reanime',id:'offline-positive-ova',mal_id:'reanime:offline-positive-ova',
    title:'Offline Positive OVA',title_english:'Offline Positive OVA',title_japanese:'合成 OVA 題名',
    synonyms:['재로드 검색 별칭'],year:2022,season:'SUMMER 2022',type:'OVA',anilistId:99001,malId:88001,genres:[]};
  let queriedAnilistId=null;
  const positiveAdapterResult=await lookupAdultCatalogMetadata([positive],async(_query,variables)=>{
    queriedAnilistId=variables.media0Id;
    return {media0:{id:99001,idMal:88001,seasonYear:2022,format:'OVA',season:'SUMMER',
      title:{romaji:'Offline Positive OVA',english:'Offline Positive OVA',native:'合成 OVA 題名'},
      synonyms:['재로드 검색 별칭'],genres:['Hentai']}};
  });
  assert.equal(queriedAnilistId,99001);
  assert.equal(positiveAdapterResult.records.length,1);
  const savedStorage=new Map();
  const firstRun=runtime(positive,savedStorage,async()=>positiveAdapterResult);
  await firstRun.$('#adultCatalogMore').onclick();
  assert.deepEqual(firstRun.rendered,['reanime:offline-positive-ova']);
  assert.equal(vm.runInContext("adultCatalog.classifications.get('reanime:offline-positive-ova').status",firstRun.vmContext),
    'CONFIRMED_HENTAI');
  assert.equal(savedStorage.get('dinoAdultCatalogVerifiedMetadata').entries.length,1);

  const restarted=runtime(positive,savedStorage,async()=>({available:false,records:[],
    diagnostics:[{code:'NETWORK_ERROR',count:1,phase:'request'}],retryWorkKeys:[positive.mal_id]}));
  const retrySavedAt=Date.now();
  savedStorage.set('dinoAdultCatalogMetadataRetryQueue',{version:1,savedAt:retrySavedAt,omittedCount:0,
    entries:[{workKey:positive.mal_id,item:positive,savedAt:retrySavedAt}],
    diagnostics:[{code:'NETWORK_ERROR',count:1,phase:'request'}]});
  await restarted.$('#adultCatalogMore').onclick();
  assert.deepEqual(restarted.rendered,['reanime:offline-positive-ova'],
    'cached verified classification remains visible after restart and a metadata outage');
  assert.equal(vm.runInContext("adultCatalog.classifications.get('reanime:offline-positive-ova').status",restarted.vmContext),
    'CONFIRMED_HENTAI');
  assert.equal(vm.runInContext("adultCatalog.metadataRetryItems.has('reanime:offline-positive-ova')",restarted.vmContext),true,
    'the persisted retry queue is restored while prior verified metadata remains usable');
  restarted.$('#adultCatalogSearch').value='재로드 검색 별칭';
  restarted.$('#adultCatalogSearch').oninput();
  assert.deepEqual(restarted.rendered,['reanime:offline-positive-ova'],
    'restored catalogue entry remains discoverable through a provider alias');
});

test('adult catalog keeps failed metadata retryable after pagination ends and preserves manual decisions', async () => {
  const elements=new Map(),rendered=[];
  const $=selector=>{
    if(!elements.has(selector)){
      const element={value:'',textContent:'',disabled:false,hidden:false,attributes:new Map(),setAttribute(name,value){this.attributes.set(name,String(value));},getAttribute(name){return this.attributes.get(name)||null;},classList:{toggle(_name,hidden){element.hidden=hidden;}}};
      elements.set(selector,element);
    }
    return elements.get(selector);
  };
  const pageItems=[
    {provider:'reanime',id:'automatic',mal_id:'reanime:automatic',title:'Automatic Work',anilistId:101,year:2020,type:'TV',season:'SUMMER 2020',genres:[]},
    {provider:'reanime',id:'manual',mal_id:'reanime:manual',title:'Manual Work',anilistId:202,year:2020,type:'TV',season:'SUMMER 2020',genres:[]},
  ];
  const localSettings=new Map([['dinoAdultCatalogOverrides',{version:1,entries:[{workKey:'reanime:manual',action:'exclude'}]}]]);
  let providerCalls=0,metadataCalls=0,retryMetadata;
  const context={
    $,store:{get:(key,fallback)=>localSettings.get(key)??fallback,set:(key,value)=>localSettings.set(key,value)},
    normalizeSearchText:value=>String(value||'').toLowerCase(),
    normalizeAdultCatalogText:value=>String(value||'').normalize('NFKC').toLowerCase().trim(),
    titleOf:item=>item.title,
    renderCards:(_target,items)=>rendered.splice(0,rendered.length,...items.map(item=>item.mal_id)),
    adultCatalogIdentity:item=>({provider:item.provider,id:String(item.id),workKey:item.mal_id}),
    window:{lilac:{
      providerCatalog:async()=>{providerCalls++;return {data:pageItems,total:pageItems.length,done:true};},
      adultCatalogMetadata:async()=>{
        metadataCalls++;
        if(metadataCalls===1)return {available:false,records:[],diagnostics:[{code:'HTTP_429',count:2,requested:2,phase:'request',httpStatus:429}]};
        if(metadataCalls===2)return new Promise(resolve=>{retryMetadata=resolve;});
        return {available:true,records:[{source:'AniList GraphQL',status:'CONFIRMED_HENTAI',anilistId:101,year:2020,
          format:'TV',season:'SUMMER',titles:['Automatic Work'],evidence:{field:'genres',value:'Hentai'}}]};
      },
    }},
  };
  const vmContext=vm.createContext(context);
  loadAdultCatalogRuntime(vmContext);
  await $('#adultCatalogMore').onclick();
  assert.equal(providerCalls,1);
  assert.equal($('#adultCatalogMore').hidden,true);
  assert.equal($('#adultCatalogMetadataRetry').hidden,false);
  assert.equal($('#adultCatalogMetadataRetry').disabled,false);
  assert.equal(vm.runInContext('adultCatalog.metadataUnavailable',vmContext),true);
  assert.match($('#adultCatalogStatus').textContent,/분류/);
  assert.match($('#adultCatalogStatus').textContent,/요청 제한\(429\)/);
  assert.match($('#adultCatalogStatus').textContent,/자동 재시도하지 않습니다/);

  const firstRetry=$('#adultCatalogMetadataRetry').onclick();
  const duplicateRetry=$('#adultCatalogMetadataRetry').onclick();
  assert.equal(metadataCalls,2);
  assert.equal($('#adultCatalogMetadataRetry').disabled,true);
  assert.equal($('#adultCatalogMore').disabled,true);
  retryMetadata({available:false,records:[]});
  await Promise.all([firstRetry,duplicateRetry]);
  assert.equal($('#adultCatalogMetadataRetry').hidden,false);
  assert.equal($('#adultCatalogMetadataRetry').disabled,false);
  assert.equal(vm.runInContext('adultCatalog.metadataRetryItems.size',vmContext),1,
    'the failed automatic lookup remains queued while the manually excluded work never enters the queue');

  await $('#adultCatalogMetadataRetry').onclick();
  assert.equal(providerCalls,1,'retry must not fetch the catalog page again');
  assert.equal(metadataCalls,3);
  assert.equal(vm.runInContext('adultCatalog.metadataUnavailable',vmContext),false);
  assert.equal($('#adultCatalogMetadataRetry').hidden,true);
  assert.equal(vm.runInContext("adultCatalog.classifications.get('reanime:automatic').status",vmContext),'CONFIRMED_HENTAI');
  assert.equal(vm.runInContext("adultCatalog.items.has('reanime:automatic')",vmContext),true);
  assert.deepEqual(rendered,['reanime:automatic']);
  assert.equal(vm.runInContext("adultCatalog.classifications.get('reanime:manual').manual",vmContext),'exclude');
});

test('adult catalog displays verified metadata from completed batches and retries only failed works', async () => {
  const elements=new Map(),rendered=[];
  const $=selector=>{
    if(!elements.has(selector)){
      const element={value:'',textContent:'',disabled:false,hidden:false,classList:{toggle(_name,hidden){element.hidden=hidden;}}};
      elements.set(selector,element);
    }
    return elements.get(selector);
  };
  const pageItems=[
    {provider:'reanime',id:'verified',mal_id:'reanime:verified',title:'Verified Work',anilistId:301,
      year:2021,type:'TV',season:'FALL 2021',genres:[]},
    {provider:'reanime',id:'rate-limited',mal_id:'reanime:rate-limited',title:'Rate Limited Work',anilistId:302,
      year:2021,type:'TV',season:'FALL 2021',genres:[]},
    {provider:'reanime',id:'retryable',mal_id:'reanime:retryable',title:'Retryable Work',anilistId:303,
      year:2021,type:'TV',season:'FALL 2021',genres:[]},
  ];
  const settings=new Map([['dinoAdultCatalogOverrides',{version:1,entries:[{workKey:'reanime:rate-limited',action:'exclude'}]}]]);
  let metadataCalls=0,providerCalls=0;
  const requestedIds=[];
  const verifiedRecord={source:'AniList GraphQL',status:'CONFIRMED_HENTAI',anilistId:301,malId:401,
    year:2021,format:'TV',season:'FALL',titles:['Verified Work'],evidence:{field:'genres',value:'Hentai'}};
  const context={
    $,store:{get:(key,fallback)=>settings.get(key)??fallback,set:(key,value)=>settings.set(key,value)},
    normalizeSearchText:value=>String(value||'').toLowerCase(),
    normalizeAdultCatalogText:value=>String(value||'').normalize('NFKC').toLowerCase().trim(),
    titleOf:item=>item.title,
    renderCards:(_target,items)=>rendered.splice(0,rendered.length,...items.map(item=>item.mal_id)),
    window:{lilac:{
      providerCatalog:async()=>{providerCalls++;return {data:pageItems,total:3,done:true};},
      adultCatalogMetadata:async items=>{
        metadataCalls++;
        requestedIds.push(Array.from(items,item=>item.id));
        if(metadataCalls===1)return {available:true,records:[verifiedRecord],diagnostics:[
          {code:'HTTP_429',count:1,requested:2,phase:'request',httpStatus:429}],
          revalidated:{anilistIds:[301],malIds:[401],sourceWorkKeys:[]},retryWorkKeys:['reanime:retryable']};
        return {available:true,records:[{...verifiedRecord,anilistId:303,malId:403,titles:['Retryable Work']}],diagnostics:[],
          revalidated:{anilistIds:[303],malIds:[403],sourceWorkKeys:[]}};
      },
    }},
  };
  const vmContext=vm.createContext(context);
  loadAdultCatalogRuntime(vmContext);
  await $('#adultCatalogMore').onclick();
  assert.equal(providerCalls,1,'metadata retry must not reload the catalog page');
  assert.deepEqual(requestedIds,[['verified','retryable']],
    'manual exclusions are not sent to AniList while automatic works remain eligible');
  assert.equal(vm.runInContext('adultCatalog.metadataRetryItems.size',vmContext),1);
  assert.equal(vm.runInContext("adultCatalog.classifications.get('reanime:verified').status",vmContext),'CONFIRMED_HENTAI');
  assert.equal(vm.runInContext("adultCatalog.classifications.get('reanime:rate-limited').manual",vmContext),'exclude');
  assert.deepEqual(rendered,['reanime:verified']);
  assert.match($('#adultCatalogStatus').textContent,/요청 제한\(429\)/);

  await $('#adultCatalogMetadataRetry').onclick();
  assert.equal(metadataCalls,2);
  assert.equal(vm.runInContext('adultCatalog.metadataRetryItems.size',vmContext),0);
  assert.equal(vm.runInContext("adultCatalog.classifications.get('reanime:rate-limited').manual",vmContext),'exclude');
  assert.deepEqual(requestedIds,[['verified','retryable'],['retryable']],
    'only the failed automatic work is sent during selected retry');
  assert.deepEqual(rendered,['reanime:verified','reanime:retryable'],
    'verified metadata is applied to automatic works without overriding the saved manual exclusion');
});

test('adult catalog metadata retry batches stay within the adapter limit and retain only failed batches', async () => {
  const elements=new Map(),rendered=[];
  const $=selector=>{
    if(!elements.has(selector)){
      const element={value:'',textContent:'',disabled:false,hidden:false,classList:{toggle(_name,hidden){element.hidden=hidden;}}};
      elements.set(selector,element);
    }
    return elements.get(selector);
  };
  const pageItems=Array.from({length:40},(_,index)=>({provider:'reanime',id:`work-${index}`,mal_id:`reanime:work-${index}`,
    title:`Work ${index}`,anilistId:1000+index,year:2020,type:'TV',season:'SUMMER 2020',genres:[]}));
  const requestedSizes=[];
  let providerCalls=0,metadataCalls=0;
  const context={
    $,store:{get:(_key,fallback)=>fallback,set(){}},
    normalizeSearchText:value=>String(value||'').toLowerCase(),titleOf:item=>item.title,
    normalizeAdultCatalogText:value=>String(value||'').normalize('NFKC').toLowerCase().trim(),
    renderCards:(_target,items)=>rendered.splice(0,rendered.length,...items.map(item=>item.mal_id)),
    adultCatalogIdentity:item=>({provider:item.provider,id:String(item.id),workKey:item.mal_id}),
    window:{lilac:{
      providerCatalog:async()=>{providerCalls++;return {data:pageItems,total:pageItems.length,done:true};},
      adultCatalogMetadata:async items=>{
        requestedSizes.push(items.length);
        metadataCalls++;
        if(metadataCalls===1||metadataCalls===3)return {available:false,records:[]};
        if(metadataCalls===2)return {available:true,records:[{source:'AniList GraphQL',status:'CONFIRMED_HENTAI',
          anilistId:1000,year:2020,format:'TV',season:'SUMMER',titles:['Work 0'],evidence:{field:'genres',value:'Hentai'}}]};
        return {available:true,records:[]};
      },
    }},
  };
  const vmContext=vm.createContext(context);
  loadAdultCatalogRuntime(vmContext);
  await $('#adultCatalogMore').onclick();
  await $('#adultCatalogMetadataRetry').onclick();
  assert.deepEqual(requestedSizes,[40,36,4]);
  assert.equal(vm.runInContext('adultCatalog.metadataRetryItems.size',vmContext),4);
  assert.equal(vm.runInContext("adultCatalog.classifications.get('reanime:work-0').status",vmContext),'CONFIRMED_HENTAI');
  assert.equal(vm.runInContext('adultCatalog.metadataUnavailable',vmContext),true);
  await $('#adultCatalogMetadataRetry').onclick();
  assert.deepEqual(requestedSizes,[40,36,4,4]);
  assert.equal(providerCalls,1);
  assert.equal(vm.runInContext('adultCatalog.metadataRetryItems.size',vmContext),0);
  assert.equal(vm.runInContext('adultCatalog.metadataUnavailable',vmContext),false);
  assert.equal($('#adultCatalogMetadataRetry').hidden,true);
});

test('adult catalog retry queue renders bounded selectable entries and retries only selected work', async () => {
  const elements=new Map(),sent=[];
  const makeElement=()=>({
    value:'',textContent:'',title:'',className:'',type:'',checked:false,disabled:false,hidden:false,
    dataset:{},children:[],listeners:{},attributes:new Map(),
    setAttribute(name,value){this.attributes.set(name,String(value));},
    addEventListener(name,handler){this.listeners[name]=handler;},
    append(...children){this.children.push(...children);},
    replaceChildren(...children){this.children=children;},
    classList:{toggle(_name,hidden){this.owner.hidden=hidden;}},
  });
  const $=selector=>{
    if(!elements.has(selector)){
      const element=makeElement();element.classList.owner=element;elements.set(selector,element);
    }
    return elements.get(selector);
  };
  const settings=new Map();
  const context={
    $,document:{createElement:makeElement},store:{get:(key,fallback)=>settings.get(key)??fallback,set:(key,value)=>settings.set(key,value)},
    normalizeSearchText:value=>String(value||'').normalize('NFKC').toLowerCase().trim(),
    normalizeAdultCatalogText:value=>String(value||'').normalize('NFKC').toLowerCase().trim(),
    titleOf:item=>item.title,renderCards:()=>{},
    adultCatalogIdentity:item=>({provider:item.provider||'reanime',id:String(item.id),workKey:item.mal_id||`reanime:${item.id}`}),
    ADULT_CATALOG_METADATA_DIAGNOSTIC_CODES:new Set(['HTTP_REQUEST_FAILED']),
    ADULT_CATALOG_METADATA_RETRY_MAX:1500,adultCatalogMetadataRetryQueueKey:'dinoAdultCatalogMetadataRetryQueue',
    window:{lilac:{adultCatalogMetadata:async items=>{
      sent.push(items.map(item=>item.mal_id));
      return {available:false,records:[],diagnostics:[{code:'HTTP_REQUEST_FAILED',count:items.length}],retryWorkKeys:items.map(item=>item.mal_id)};
    }}}
  };
  const vmContext=vm.createContext(context);
  loadAdultCatalogRuntime(vmContext);
  vm.runInContext(`for(let index=0;index<90;index++){const id=index<3?['a','b','c'][index]:'queued-'+index,title=index<3?['장송의 프리렌','프리렌 2기','다른 작품'][index]:'기타 작품 '+index,item={provider:'reanime',id,mal_id:'reanime:'+id,title};adultCatalog.metadataRetryItems.set(item.mal_id,item);adultCatalog.metadataRetrySavedAt.set(item.mal_id,1);}`,vmContext);
  assert.match(readRenderer('src/index.html'),/id="adultCatalogRetryQueueEmpty"[^>]*role="status"[^>]*aria-live="polite"/,'the packaged filtered-empty message is exposed as a live status');
  assert.match(readRenderer('src/adult-catalog.css'),/\.adult-catalog-retry-empty\[hidden\]\{display:none\}/,'the package hides the live status when there are matching results');
  const retryMarkup=readRenderer('src/index.html');
  const retryToolbar=retryMarkup.match(/<div class="adult-catalog-retry-toolbar">([\s\S]*?)<\/div>/)?.[1]||'';
  assert.match(retryToolbar,/id="adultCatalogMetadataRetrySelected"/,'selected retry stays beside selection controls instead of below the paged list');
  assert.match(retryMarkup,/id="adultCatalogMetadataRetrySelected"[^>]*aria-describedby="adultCatalogRetrySelectionCount adultCatalogRetryQueueSummary"/,'the action is associated with the current selection count and queue context');
  const retryStyles=readRenderer('src/adult-catalog.css');
  assert.match(retryStyles,/\.adult-catalog-retry-toolbar button\{min-height:44px;/,'selection and retry toolbar buttons meet the 44px interaction target');
  assert.match(retryStyles,/\.adult-catalog-retry-paging button\{min-width:72px;min-height:44px;/,'retry queue paging buttons meet the 44px interaction target');
  assert.match(retryStyles,/#adultCatalogView #adultCatalogMetadataRetrySelected\{box-sizing:border-box;min-height:44px;/,'selected retry meets the 44px interaction target');
  assert.match(retryStyles,/\.adult-catalog-retry-toolbar span\{width:100%;margin-left:0\}[\s\S]*?#adultCatalogView #adultCatalogMetadataRetrySelected\{width:100%\}/,'the selected retry action remains reachable as a full-width control on narrow windows');
  vm.runInContext("renderAdultCatalogRetryQueue('')",vmContext);
  const list=$('#adultCatalogRetryQueueList');
  assert.equal(list.children.length,80,'the retry panel bounds DOM rows for long queues');
  assert.equal(list.children[0].children[1].children[0].textContent,'장송의 프리렌');
  assert.match($('#adultCatalogRetryQueueSummary').textContent,/전체 대기 90개 · 검색 결과 90개 · 1\/2페이지 · 1–80 표시 · 0개 선택/);
  assert.equal($('#adultCatalogRetryPaging').hidden,false);
  assert.equal($('#adultCatalogRetryPrevious').disabled,true);
  assert.equal($('#adultCatalogRetryNext').disabled,false);
  $('#adultCatalogRetrySelectVisible').onclick();
  assert.equal($('#adultCatalogRetrySelectionCount').textContent,'80개 선택');
  $('#adultCatalogRetryNext').onclick();
  assert.equal(list.children.length,10,'later queue entries are directly reachable without knowing a title');
  assert.match($('#adultCatalogRetryQueueSummary').textContent,/2\/2페이지 · 81–90 표시 · 80개 선택/);
  assert.equal($('#adultCatalogRetryPrevious').disabled,false);
  assert.equal($('#adultCatalogRetryNext').disabled,true);
  $('#adultCatalogRetrySelectVisible').onclick();
  assert.equal($('#adultCatalogRetrySelectionCount').textContent,'90개 선택','selection remains explicit across pages');
  $('#adultCatalogRetryClearSelection').onclick();
  assert.equal($('#adultCatalogRetrySelectionCount').textContent,'0개 선택');
  vm.runInContext("renderAdultCatalogRetryQueue('기타 작품 89')",vmContext);
  assert.equal(list.children.length,1,'title filtering can still narrow the full queue');
  assert.equal($('#adultCatalogRetryQueueEmpty').hidden,true,'a non-empty filtered result hides the empty-state announcement');
  assert.equal($('#adultCatalogRetryPaging').hidden,true,'paging controls are hidden when all matches fit on one page');
  vm.runInContext("renderAdultCatalogRetryQueue('검색어와 일치하지 않음')",vmContext);
  assert.equal(list.children.length,0,'no-match filtering clears stale retry cards');
  assert.equal($('#adultCatalogRetryQueueEmpty').hidden,false,'a non-empty queue with no filtered matches reveals the live empty state');
  assert.match($('#adultCatalogRetryQueueEmpty').textContent,/검색과 일치하는 재확인 대기 항목이 없습니다/);
  vm.runInContext("renderAdultCatalogRetryQueue('')",vmContext);
  assert.equal($('#adultCatalogRetryQueueEmpty').hidden,true,'clearing the filter hides the empty state');
  const firstCheckbox=list.children[0].children[0];
  firstCheckbox.checked=true;firstCheckbox.listeners.change();
  assert.equal($('#adultCatalogRetrySelectionCount').textContent,'1개 선택');
  assert.match($('#adultCatalogRetryQueueSummary').textContent,/1개 선택$/,'the summary stays in sync with direct checkbox changes');
  await $('#adultCatalogMetadataRetrySelected').onclick();
  assert.equal(JSON.stringify(sent),JSON.stringify([['reanime:a']]));
  assert.equal(vm.runInContext('adultCatalog.metadataRetryItems.size',vmContext),90,'a failed selected item and every unselected item stay queued');
  assert.match($('#adultCatalogStatus').textContent,/재확인/);
});

test('adult catalog retry stops after an intermediate 429 and keeps failed and unattempted works queued', async () => {
  const elements=new Map(),rendered=[];
  const $=selector=>{
    if(!elements.has(selector)){
      const element={value:'',textContent:'',disabled:false,hidden:false,classList:{toggle(_name,hidden){element.hidden=hidden;}}};
      elements.set(selector,element);
    }
    return elements.get(selector);
  };
  const pages=Array.from({length:3},(_,page)=>Array.from({length:40},(_,index)=>{
    const id=page*40+index;
    return {provider:'reanime',id:`work-${id}`,mal_id:`reanime:work-${id}`,title:`Work ${id}`,
      anilistId:1000+id,year:2020,type:'TV',season:'SUMMER 2020',genres:[]};
  }));
  const requestedSizes=[],settings=new Map([['dinoAdultCatalogOverrides',{version:1,
    entries:[{workKey:'reanime:work-1',action:'exclude'}]}]]);
  let providerCalls=0,metadataCalls=0;
  const retryProgress=[];
  const verifiedRecord={source:'AniList GraphQL',status:'CONFIRMED_HENTAI',anilistId:1000,malId:2000,
    year:2020,format:'TV',season:'SUMMER',titles:['Work 0'],evidence:{field:'genres',value:'Hentai'}};
  const context={
    $,store:{get:(key,fallback)=>settings.get(key)??fallback,set:(key,value)=>settings.set(key,value)},
    normalizeSearchText:value=>String(value||'').toLowerCase(),
    normalizeAdultCatalogText:value=>String(value||'').normalize('NFKC').toLowerCase().trim(),
    titleOf:item=>item.title,
    renderCards:(_target,items)=>rendered.splice(0,rendered.length,...items.map(item=>item.mal_id)),
    window:{lilac:{
      providerCatalog:async()=>{
        const page=providerCalls++;
        return {data:pages[page],total:120,done:page===2};
      },
      adultCatalogMetadata:async items=>{
        if(vmContext&&vm.runInContext('adultCatalog.metadataRetrying',vmContext))retryProgress.push($('#adultCatalogStatus').textContent);
        requestedSizes.push(items.length);
        metadataCalls++;
        if(metadataCalls<=3)return {available:false,records:[],diagnostics:[
          {code:'HTTP_REQUEST_FAILED',count:items.length,requested:items.length,phase:'request',httpStatus:503}],
          retryWorkKeys:items.map(item=>item.mal_id)};
        if(metadataCalls===4)return {available:true,records:[verifiedRecord],diagnostics:[],
          revalidated:{anilistIds:[1000],malIds:[2000],sourceWorkKeys:[]}};
        if(metadataCalls===5)return {available:false,records:[],diagnostics:[
          {code:'HTTP_429',count:items.length,requested:items.length,phase:'request',httpStatus:429}],
          retryWorkKeys:items.map(item=>item.mal_id)};
        return {available:true,records:[],diagnostics:[]};
      },
    }},
  };
  const vmContext=vm.createContext(context);
  loadAdultCatalogRuntime(vmContext);
  await $('#adultCatalogMore').onclick();
  await $('#adultCatalogMore').onclick();
  await $('#adultCatalogMore').onclick();
  assert.equal(vm.runInContext('adultCatalog.metadataRetryItems.size',vmContext),119,
    'the manually excluded work is never added to the metadata retry queue');

  await $('#adultCatalogMetadataRetry').onclick();

  assert.deepEqual(requestedSizes,[39,40,40,36,36],
    'after a mid-run 429, the remaining 36- and 12-item batches must not be sent');
  assert.equal(providerCalls,3,'metadata retry must not refetch provider pages');
  assert.equal(metadataCalls,5,'there must be no automatic retry after the rate limit');
  assert.match(retryProgress[0],/요청 0\/119개/);
  assert.match(retryProgress[1],/요청 36\/119개/);
  assert.equal(vm.runInContext('adultCatalog.metadataRetryItems.size',vmContext),83,
    'the failed 36-item batch and 47 unattempted works must remain retryable');
  assert.equal(vm.runInContext("adultCatalog.classifications.get('reanime:work-0').status",vmContext),'CONFIRMED_HENTAI',
    'verified metadata from the earlier completed batch must remain applied');
  assert.equal(vm.runInContext("adultCatalog.items.has('reanime:work-0')",vmContext),true);
  assert.equal(vm.runInContext("adultCatalog.classifications.get('reanime:work-1').manual",vmContext),'exclude',
    'saved manual classification must remain authoritative');
  assert.deepEqual(rendered,['reanime:work-0']);
  assert.match($('#adultCatalogStatus').textContent,/요청 제한\(429\)/);
  assert.equal($('#adultCatalogMetadataRetry').hidden,false);
  assert.equal($('#adultCatalogMetadataRetry').disabled,false);
});

test('2x HLS buffer stays at the measured 60-second baseline', {
  skip: Boolean(previewPath && !/function updateFastHlsBuffer\(/.test(app)),
}, () => {
  const update = loadFunction('updateFastHlsBuffer', previewPath ? 'play' : 'bindHlsPlayerEvents');
  const instance = { config: { maxBufferSize: 1024 ** 3 }, latestLevelDetails: { live: false } };
  update(instance, 2);
  assert.equal(instance.config.maxBufferLength, 60);
  assert.equal(instance.config.maxMaxBufferLength, 60);
  update(instance, 1);
  assert.equal(instance.config.maxBufferLength, 60);
  assert.equal(instance.config.maxMaxBufferLength, 60);
  instance.latestLevelDetails.live = true;
  update(instance, 2);
  assert.equal(instance.config.maxBufferLength, 60);
  assert.equal(instance.config.maxMaxBufferLength, 60);
  assert.equal(instance.config.maxBufferSize, 1024 ** 3);
  assert.doesNotThrow(() => update(null, 2));
});
