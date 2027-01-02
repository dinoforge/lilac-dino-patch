// The video and its subtitle layer move into the mini player window (another document) and back, so they are
// looked up once and kept.
const pinnedElements=new Map();
const $ = s => { if(s==='#video'||s==='#videoStage'){if(!pinnedElements.has(s))pinnedElements.set(s,document.querySelector(s));return pinnedElements.get(s)} return document.querySelector(s); };
const $$ = s => [...document.querySelectorAll(s)];
const SPEED_OPTIONS=[.1,.25,.5,.75,1,1.25,1.5,1.75,2,3,4];
const store = {
  get(key, fallback = []) { try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; } },
  set(key, value) { localStorage.setItem(key, JSON.stringify(value)); if (key === 'library' || key === 'history') window.deviceSyncChanged?.(key); }
};
const storedRecentSearches=store.get('recentSearches');
function migrateContentSource(source,fallback='reanime'){const candidate=source==='integrated'?fallback:source;return ['linkkf','ohli24','animenosub','reanime','miruro','linkani'].includes(candidate)?candidate:'reanime'}
function contentSourceMode(source){return source==='integrated'?'integrated':'provider'}
function contentSearchProviders(mode,provider){return mode==='integrated'?LilacIntegratedSearch.PROVIDERS.slice():LilacIntegratedSearch.OFFICIAL_SOURCES.includes(provider)?[provider]:[]}
const savedContentSource=localStorage.getItem('contentSource');
const state = { season: [], top: [], airing:[], latestEpisodes:[], library: store.get('library'), history: store.get('history'), recentSearches:Array.isArray(storedRecentSearches)?storedRecentSearches.filter(value=>typeof value==='string').slice(0,10):[], downloads:[], source: migrateContentSource(savedContentSource,localStorage.getItem('contentSourceProvider')), contentSourceMode: contentSourceMode(savedContentSource), catalogOffset:36, catalogTotal:null, catalogLoading:false, catalogDone:false, quarterShows:[], quarterSelection:null };
let hlsPlayer = null;
let skipSegments = [];
let activeSkip = null;
let activeSkipKey = null;
let opEdAnalysisKey = null;
let currentSubtitlePath = null;
let viewBeforePlayer = 'home';
let controlsTimer = null;
let playerWindowFullscreen = false;
let currentHistoryKey = null;
let currentPlaybackContext = {};
let recentProviderPlaybackAttempts = [];
let playbackRequestId = 0;
let subtitleSelectionRequestId = 0;
let latestEpisodeRequestId = 0;
let historyPlaybackRequestId = 0;
let pendingResumeProgress = 0;
let pendingResumeSeconds = null;
let pendingProviderResume = null;
const playerFailureHistory=[];
function cancelPendingPlaybackLookups(){latestEpisodeRequestId++;historyPlaybackRequestId++;playbackRequestId++;pendingProviderResume=null;pendingResumeSeconds=null;pendingResumeProgress=0}

// 캐시/공급원 제목을 먼저 그리고, 화면에 들어온 제목만 백그라운드에서 보완한다.
const displayTitles=new Map(),titleAnime=new Map(),pendingTitles=new Map(),titleLookupStarted=new Set();
const TITLE_LOOKUP_CONCURRENCY=4;
let activeTitleLookups=0;
function animeTitleKey(a){return `${a?.provider||'jikan'}:${a?.id??a?.mal_id}`}
function titleOf(a) {
  if(!a)return '제목 없음';
  const key=animeTitleKey(a);titleAnime.set(key,a);
  const known=displayTitles.get(key)||{};
  return LilacTitleDisplay.primaryTitle(a,known.ko);
}
function originalTitleOf(a){return LilacTitleDisplay.originalTitle(a,titleOf(a))}
function originalTitleMarkup(a,className='',tag='small'){
  if(!a)return '';
  const key=animeTitleKey(a),title=originalTitleOf(a);titleAnime.set(key,a);
  return `<${tag} class="anime-original-title ${className}" data-original-title-for="${escapeHtml(key)}"${title?'':' hidden'}>${escapeHtml(title)}</${tag}>`;
}
function queueVisibleTitleLookup(anime){
  if(!anime)return;
  const key=animeTitleKey(anime),known=displayTitles.get(key)||{};
  if(titleLookupStarted.has(key)||LilacTitleDisplay.providerKoreanTitle(anime)||LilacTitleDisplay.hasKorean(known.ko))return;
  titleLookupStarted.add(key);
  pendingTitles.set(key,{provider:anime.provider,id:anime.id,mal_id:anime.mal_id,title:anime.title||anime.title_english||'',
    title_english:anime.title_english||'',title_japanese:anime.title_japanese||'',anilistId:anime.anilistId||null,malId:anime.malId||null});
  resolvePendingTitles();
}
function resolvePendingTitles(){
  while(activeTitleLookups<TITLE_LOOKUP_CONCURRENCY&&pendingTitles.size){
    const [key,item]=pendingTitles.entries().next().value;pendingTitles.delete(key);activeTitleLookups++;
    Promise.resolve().then(()=>window.lilac.resolveTitles([item])).then(results=>{
      const result=Array.isArray(results)?results.find(value=>value?.key===key)||results[0]:null;
      if(result)displayTitles.set(key,{ko:result.ko||'',en:result.en||''});
      refreshTitleElements([key]);
    }).catch(()=>{}).finally(()=>{activeTitleLookups--;resolvePendingTitles()});
  }
}
const titleLookupObserver=typeof IntersectionObserver==='function'?new IntersectionObserver(entries=>{
  for(const entry of entries){
    if(!entry.isIntersecting)continue;
    titleLookupObserver.unobserve(entry.target);
    queueVisibleTitleLookup(titleAnime.get(entry.target.dataset.titleFor));
  }
},{rootMargin:'96px 0px',threshold:0.01}):null;
function observeTitleLookupNodes(root=document){
  if(!titleLookupObserver||!root)return;
  const nodes=[];
  if(root.nodeType===1&&root.matches?.('[data-title-for]'))nodes.push(root);
  nodes.push(...(root.querySelectorAll?.('[data-title-for]')||[]));
  for(const node of nodes){
    const key=node.dataset.titleFor,anime=titleAnime.get(key),known=displayTitles.get(key)||{};
    if(key&&anime&&!titleLookupStarted.has(key)&&!LilacTitleDisplay.providerKoreanTitle(anime)&&!LilacTitleDisplay.hasKorean(known.ko))titleLookupObserver.observe(node);
  }
}
observeTitleLookupNodes();
let titleNodeObserver=null;
if(typeof MutationObserver==='function'&&document.body){
  titleNodeObserver=new MutationObserver(records=>records.forEach(record=>record.addedNodes.forEach(node=>{
    if(node.nodeType===1)observeTitleLookupNodes(node);
  })));
  titleNodeObserver.observe(document.body,{childList:true,subtree:true});
}
function refreshTitleElements(keys=null){
  $$('[data-title-for]').forEach(el=>{const key=el.dataset.titleFor;if(keys&&!keys.includes(key))return;const a=titleAnime.get(key);if(a)el.textContent=titleOf(a)});
  $$('[data-original-title-for]').forEach(el=>{const key=el.dataset.originalTitleFor;if(keys&&!keys.includes(key))return;const a=titleAnime.get(key);if(a){const title=originalTitleOf(a);el.textContent=title;el.hidden=!title}});
  $$('.anime-card').forEach(el=>{const key=el.querySelector('[data-title-for]')?.dataset.titleFor;if(!key||keys&&!keys.includes(key))return;const a=titleAnime.get(key);if(!a)return;updateAdultCatalogCardTitleDetails(el,a);const latest=Number(a.latestEpisodeNumber)||0,suffix=[latest?`${latest}화 ${a.latestEpisodeKind==='updated'?'최신 업데이트':'최신 방영'} 회차 재생`:'',a.libraryUpdateNew?'새 회차 있음':''].filter(Boolean),titleContext=el.classList.contains('adult-catalog-card')?[...(a.adultCatalogManual?['직접 지정']:[]),...adultCatalogTitleDetails(a).map(({label,value})=>`${label} ${value}`)]:[originalTitleOf(a)];el.setAttribute('aria-label',[titleOf(a),...titleContext,...suffix].filter(Boolean).join(' '))});
  $$('#hero .hero-pick').forEach((el,index)=>{const a=heroPicks[index];if(a&&(!keys||keys.includes(animeTitleKey(a))))el.setAttribute('aria-label',titleOf(a))});
  refreshSearchAutocomplete();
  if(!keys||(currentPlaybackContext?.anime&&keys.includes(animeTitleKey(currentPlaybackContext.anime))))updatePlayerTitle();
}
// A saved item's title in the current language; items without anime info keep the name they were saved with.
function storedTitle(item){return item?.anime&&(item.anime.title||item.anime.title_english)?titleOf(item.anime):(item?.subtitleTitle||item?.title||String(item?.name||'').split(' · ')[0]||'제목 없음')}
// The player heading shows the Korean title, its original title, and the current episode.
function updatePlayerTitle(){const context=currentPlaybackContext||{},anime=context.anime,episode=context.episode,heading=$('#playerTitle'),original=$('#playerOriginalTitle'),episodeHeading=$('#playerEpisodeTitle');if(!anime){if(original){original.textContent='';original.hidden=true;delete original.dataset.originalTitleFor}if(episodeHeading){episodeHeading.textContent='';episodeHeading.hidden=true}return}const title=titleOf(anime),native=originalTitleOf(anime),episodeName=episodeDisplayTitle(episode),episodeNumber=episodeNumberOf(episode),episodeLabel=episode?(episodeNumber?`${episodeNumber}화`:episodeTitle(episode)):'',playerLabel=episode?`${title} · ${episodeLabel}`:title;if(heading)heading.textContent=playerLabel;if(original){original.textContent=native;original.hidden=!native;original.dataset.originalTitleFor=animeTitleKey(anime)}if(episodeHeading){episodeHeading.textContent=episodeName;episodeHeading.hidden=!episodeName}}
function titleAttr(a){const key=animeTitleKey(a);titleAnime.set(key,a);return `data-title-for="${escapeHtml(key)}"`}
function nearbyEpisodes(episodes,current){
  const others=(episodes||[]).filter(ep=>episodeRef(ep)!==episodeRef(current));
  const training=[1,2,3,4,5].map(number=>others.find(ep=>episodeNumberOf(ep)===number)).filter(Boolean);
  const fallback=others.slice().sort((a,b)=>Math.abs((episodeNumberOf(a)||0)-(episodeNumberOf(current)||0))-Math.abs((episodeNumberOf(b)||0)-(episodeNumberOf(current)||0)));
  return [...new Map([...training,...fallback].map(ep=>[episodeRef(ep),ep])).values()].slice(0,5);
}
function imageOf(a) { return a.images?.webp?.large_image_url || a.images?.jpg?.large_image_url || ''; }
async function displayImage(url){if(!url)return '';try{return await window.lilac.coverData(url)}catch{return url}}
async function setBackgroundImage(element,url){if(!element||!url)return;const resolved=await displayImage(url);if(element.isConnected)element.style.backgroundImage=`url(${JSON.stringify(resolved)})`}
async function setImageSource(element,url){if(!element||!url)return;const resolved=await displayImage(url);if(element.isConnected)element.src=resolved}
function normalize(a) { return { provider:a.provider,id:a.id,mal_id:a.mal_id,title:a.title,title_english:a.title_english,title_japanese:a.title_japanese,title_native:a.title_native,title_original:a.title_original,images:a.images,score:a.score,year:a.year,type:a.type,episodes:a.episodes,totalEpisodes:a.totalEpisodes,availableEpisodes:a.availableEpisodes,availableEpisodeCount:a.availableEpisodeCount,updatedAt:a.updatedAt,season:a.season,aired:a.aired,status:a.status,synopsis:a.synopsis,genres:a.genres,studios:a.studios,trailer:a.trailer,url:a.url,canWatch:a.canWatch,subbed:a.subbed,dubbed:a.dubbed,anilistId:a.anilistId||null,malId:a.malId||null,seriesTagIds:a.seriesTagIds||[] }; }
function saved(id) { return state.library.some(x => x.mal_id === id); }
function playLabel(text){return `<svg class="play-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4.5v15l12.5-7.5Z"/></svg><span>${escapeHtml(text)}</span>`}
function heartIcon(){return '<svg class="library-heart-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M20.5 9c0 5-8.5 10-8.5 10S3.5 14 3.5 9A4.5 4.5 0 0 1 12 7a4.5 4.5 0 0 1 8.5 2Z"/></svg>'}
function downloadIcon(type='download'){const paths={download:'<path d="M12 3v11m0 0 4-4m-4 4-4-4M5 19h14"/>',offline:'<path d="M12 4v9m0 0 3.5-3.5M12 13 8.5 9.5M6.5 19h11a3.5 3.5 0 0 0 .4-7A6 6 0 0 0 6.4 10.5 4.25 4.25 0 0 0 6.5 19Z"/>',close:'<path d="m7 7 10 10M17 7 7 17"/>',delete:'<path d="M5 7h14M9 7V4h6v3m-8 0 1 13h8l1-13M10 11v5m4-5v5"/>',play:'<path d="m8 5 11 7-11 7Z"/>',retry:'<path d="M5 8V4m0 4h4M6 7a7 7 0 1 1-1 8"/>'};return `<svg class="download-icon" viewBox="0 0 24 24" aria-hidden="true">${paths[type]||paths.download}</svg>`}
function updateLibraryButton(button,isSaved,withLabel=true){if(!button)return;button.classList.toggle('saved',isSaved);button.innerHTML=`${heartIcon()}${withLabel?'<span>내 목록</span>':''}`;button.setAttribute('aria-label',isSaved?'내 목록에서 삭제':'내 목록에 추가')}
// Cards shown outside the home lists (related works, schedule, filters) must still open.
const knownAnime=new Map();
const searchGroupsByKey=new Map();let renderedIntegratedSearchGroups=null;
let currentSearchGroups=[],currentSearchItems=[],currentSearchStatuses=[],currentSearchTitleVariantEvidence=[],currentSearchFilter='all',currentSearchQuery='';
let activeIntegratedSearchController=null;
let activeIntegratedSearchRetryProvider=null;
function invalidateIntegratedSearch(){const status=$('#searchStatus'),wasBusy=status?.getAttribute?.('aria-busy')==='true';activeIntegratedSearchController?.abort();activeIntegratedSearchController=null;activeIntegratedSearchRetryProvider=null;for(const button of $('#searchProviderFilters')?.querySelectorAll?.('.search-provider-retry')||[]){button.disabled=false;button.textContent='재시도';button.setAttribute('aria-busy','false')}doSearch.token=(doSearch.token||0)+1;if(wasBusy)setIntegratedSearchStatus('검색이 취소되었습니다.','idle',false)}
function rememberAnime(a){if(a?.mal_id!=null&&!knownAnime.has(String(a.mal_id)))knownAnime.set(String(a.mal_id),a);return a}
function animeById(id) { return [...(state.quarterShows||[]),...(state.current||[]),...(state.airing||[]),...state.season,...state.top,...state.library].find(x=>String(x.mal_id)===String(id))||knownAnime.get(String(id)); }
function toast(message) { const el=$('#toast'); el.textContent=message; el.classList.add('show'); clearTimeout(toast.t); toast.t=setTimeout(()=>el.classList.remove('show'),2200); }

// 설정 > 재생 시작 화면 (GitHub issue #1): full screen, or the app window as it is. Going on to another episode inside
// the player keeps the size it has now.
function enterPlayer(){const already=$('.view.active')?.id==='playerView';switchView('player');if(!already)playerWindowFullscreen=(localStorage.getItem('playerStart')||'fullscreen')!=='window';setPlayerWindowed();window.lilac.setPlayerFullscreen(playerWindowFullscreen)}
function switchView(name) {
  if(name!=='player'&&typeof finishSpaceHold==='function')finishSpaceHold(false);
  const current=$('.view.active')?.id?.replace(/View$/,'');
  if(current==='adultCatalog'&&name!==current){
    adultCatalog.scrollTop=document.querySelector('main').scrollTop;
    cancelAdultCatalogPage();
  }
  if(name!==current){cancelPendingPlaybackLookups();if(current==='search')invalidateIntegratedSearch()}
  if(name==='player'&&current&&current!=='player')viewBeforePlayer=current;
  document.body.classList.toggle('player-mode',name==='player');
  $$('.view').forEach(v => v.classList.toggle('active', v.id === `${name}View`));
  $$('.nav').forEach(n => n.classList.toggle('active', n.dataset.view === name));
  if (name === 'library') renderLibrary();
  if (name === 'all') loadFullCatalog();
  if (name === 'adultCatalog') {
    document.querySelector('main').scrollTo({top:adultCatalog.scrollTop,behavior:'instant'});
    if(!adultCatalog.started)void loadAdultCatalogPage();
    else renderAdultCatalog();
    return;
  }
  if (name === 'history') renderHistory();
  // Where the local model last ran changes with each translation.
  if (name === 'settings') {window.lilac.geminiSettings().then(value=>{translationSettings=value||translationSettings;renderLocalAi(value)}).catch(()=>{});renderSubtitleCache()}
  if(name!=='player')document.querySelector('main').scrollTo({top:0,behavior:'smooth'});
}

function integratedCardSources(item) {
  if(!item?.groupKey||!Array.isArray(item.sourceItems))return [];
  const seen=new Set(),providers=Array.isArray(LilacIntegratedSearch?.PROVIDERS)?LilacIntegratedSearch.PROVIDERS:[];
  return item.sourceItems.flatMap(source=>{
    const provider=String(source?.provider||''),id=source?.mal_id??source?.id;
    if(!providers.includes(provider)||id==null||String(id).trim()===''||seen.has(provider))return [];
    seen.add(provider);
    return [{provider,label:SOURCE_LABELS[provider]||provider}];
  });
}

function card(a) {
  rememberAnime(a);const el=document.createElement('article'); el.className='anime-card'; el.dataset.id=a.mal_id;
  const integratedSources=integratedCardSources(a),integratedSourceNames=integratedSources.map(source=>source.label);
  const latestEpisode=Number(a.latestEpisodeNumber)||0,latestDate=Number(a.latestAiringAt)?new Intl.DateTimeFormat('ko-KR',{month:'numeric',day:'numeric'}).format(new Date(Number(a.latestAiringAt)*1000)):'';
  const savedSource=a.sourceItems?.find(item=>state.library.some(savedItem=>String(savedItem.mal_id)===String(item.mal_id))),libraryNew=Boolean(a.libraryUpdateNew),libraryItem=savedSource||a.sourceItems?.find(item=>String(item.mal_id)===String(a.mal_id))||a,isCardSaved=Boolean(savedSource)||saved(a.mal_id);
  if(latestEpisode)el.classList.add('latest-episode-card');
  const episodeMeta=LilacAnimeMeta.episodeLabel(a),regularMeta=[a.year,a.type,episodeMeta].filter(Boolean).map(value=>escapeHtml(String(value))).join(' · '),latestMeta=[latestDate?`방영 ${latestDate}`:'',episodeMeta].filter(Boolean).map(value=>escapeHtml(String(value))).join(' · '),weekdayDate=Number(a.weekdayAiringAt)?new Intl.DateTimeFormat('ko-KR',{month:'numeric',day:'numeric'}).format(new Date(Number(a.weekdayAiringAt)*1000)):'',weekdayMeta=a.weekdayEpisodeNumber?[`EP.${Number(a.weekdayEpisodeNumber)}`,weekdayDate?`방영 ${weekdayDate}`:''].filter(Boolean).join(' · '):regularMeta;
  el.innerHTML=`<div class="poster"><button class="heart ${isCardSaved?'saved':''}" title="내 목록">${heartIcon()}</button>${a.score?`<span class="score">★ ${escapeHtml(String(a.score))}</span>`:''}${libraryNew?'<span class="library-new-badge">NEW</span>':''}${latestEpisode?`<span class="latest-episode-badge">EP.${escapeHtml(String(latestEpisode))}</span>`:''}${a.sourceCount>1&&!integratedSources.length?`<span class="source-count-badge">${a.sourceCount}개 소스</span>`:''}</div><h3 ${titleAttr(a)}>${escapeHtml(titleOf(a))}</h3>${originalTitleMarkup(a,'anime-card-native')}<p>${a.weekdaySchedule?weekdayMeta:latestEpisode?latestMeta:regularMeta}</p>`;
  if(integratedSources.length){
    const row=document.createElement('div');row.className='integrated-card-sources';row.setAttribute('aria-hidden','true');
    const label=document.createElement('span');label.className='integrated-card-sources-label';label.textContent='공급원';row.append(label);
    for(const source of integratedSources){const chip=document.createElement('span');chip.className='integrated-card-source';chip.textContent=source.label;row.append(chip)}
    el.append(row);
  }
  const searchMatchLabel={alias:'별칭 일치',variant:'제목 변형 일치',chosung:'초성 일치',typo:'오타 유사'}[a.searchMatchKind];
  if(searchMatchLabel){const badge=document.createElement('span');badge.className='search-match-badge';badge.textContent=searchMatchLabel;el.querySelector('.poster')?.append(badge)}
  setBackgroundImage(el.querySelector('.poster'),imageOf(a));
  // The whole card opens the anime (its title and facts too, the row in 인기 순위), with Enter or Space as well.
  el.tabIndex=0;el.setAttribute('role','button');el.setAttribute('aria-label',[titleOf(a),originalTitleOf(a),searchMatchLabel,integratedSourceNames.length?`검색 공급원 ${integratedSourceNames.join(', ')}`:'',latestEpisode?`${latestEpisode}화 ${a.latestEpisodeKind==='updated'?'최신 업데이트':'최신 방영'} 회차 재생`:'',libraryNew?'새 회차 있음':''].filter(Boolean).join(' '));
  const open=()=>a.groupKey?openDetail(a.mal_id,{groupKey:a.groupKey}):openDetail(a.mal_id);
  el.addEventListener('click', e => { if(e.target.closest('.heart'))return;if(latestEpisode)playLatestEpisode(a);else open(); });
  el.addEventListener('keydown', e => { if((e.key==='Enter'||e.key===' ')&&e.target===el){e.preventDefault();if(latestEpisode)playLatestEpisode(a);else open()} });
  el.querySelector('.heart').addEventListener('click', e => { e.stopPropagation(); toggleLibrary(libraryItem, e.currentTarget); });
  return el;
}

function renderCards(target, items) { const el=$(target); el.classList.remove('loading-cards'); el.replaceChildren(...items.map(card)); }

function adultCatalogTitleDetails(item, primary=titleOf(item)) {
  const normalize=value=>typeof value==='string'?value.normalize('NFKC').replace(/\s+/g,' ').trim().toLowerCase():'';
  const seen=new Set([normalize(primary)].filter(Boolean)),details=[];
  for(const [label,raw] of [
    ['원어',item?.title_native],['일본어',item?.title_japanese],['원제',item?.title_original],
    ['영어',item?.title_english],['로마자',item?.romaji]
  ]){
    const value=typeof raw==='string'?raw.replace(/[\u0000-\u001f\u007f]/g,' ').replace(/\s+/g,' ').trim().slice(0,300):'';
    const key=normalize(value);
    if(!key||seen.has(key))continue;
    seen.add(key);details.push({label,value});
  }
  return details;
}

function updateAdultCatalogCardTitleDetails(element,item,details=adultCatalogTitleDetails(item)) {
  if(!element?.classList?.contains('adult-catalog-card'))return;
  const fallback=element.querySelector('.anime-card-native');
  if(fallback){
    if(!fallback.hidden)fallback.hidden=true;
    if(fallback.hasAttribute('data-original-title-for'))fallback.removeAttribute('data-original-title-for');
  }
  let line=element.querySelector('.adult-catalog-title-details');
  if(!line){
    line=document.createElement('small');line.className='adult-catalog-title-details';
    const metadata=element.querySelector(':scope > p');
    element.insertBefore(line,metadata||null);
  }
  const text=details.map(({label,value})=>`${label} · ${value}`).join('  /  ');
  if(line.textContent!==text)line.textContent=text;
  if(line.title!==text)line.title=text;
  if(line.hidden!==!text)line.hidden=!text;
  const base=[titleOf(item),item?.adultCatalogManual?'직접 지정':'',...details.map(({label,value})=>`${label} ${value}`)].filter(Boolean).join(' ');
  if(element.getAttribute('aria-label')!==base)element.setAttribute('aria-label',base);
}

function adultCatalogLibraryMembershipChanged(previous,next) {
  if(previous===next)return false;
  const previousIds=new Set((Array.isArray(previous)?previous:[]).map(item=>item?.mal_id));
  const nextIds=new Set((Array.isArray(next)?next:[]).map(item=>item?.mal_id));
  return previousIds.size!==nextIds.size||[...nextIds].some(id=>!previousIds.has(id));
}

function updateAdultCatalogManualBadge(element,item) {
  if(!element?.classList?.contains('adult-catalog-card'))return;
  const poster=element.querySelector('.poster');
  if(!poster)return;
  let badge=poster.querySelector('.adult-catalog-manual-badge');
  if(item?.adultCatalogManual===true){
    if(!badge){badge=document.createElement('span');badge.className='adult-catalog-manual-badge';badge.textContent='직접 지정';poster.append(badge)}
  }else if(badge)badge.remove();
}

function reconcileAdultCatalogCards(grid,elements) {
  const active=document.activeElement,focusedCard=active?.closest?.('.adult-catalog-card')||null;
  const focusedWorkKey=focusedCard?.dataset?.adultCatalogWorkKey||'';
  const focusPart=active!==focusedCard&&active?.matches?.('.heart')?'.heart':'';
  for(let index=0;index<elements.length;index++){
    const element=elements[index],current=grid.children[index]||null;
    if(current===element)continue;
    if(element.parentNode===grid)grid.insertBefore(element,current);
    else if(current)grid.replaceChild(element,current);
    else grid.append(element);
  }
  while(grid.children.length>elements.length)grid.removeChild(grid.lastElementChild);
  if(!focusedWorkKey)return;
  const nextCard=elements.find(element=>element.dataset?.adultCatalogWorkKey===focusedWorkKey);
  const focusTarget=focusPart?nextCard?.querySelector(focusPart):nextCard;
  if(!focusTarget||document.activeElement===focusTarget)return;
  try{focusTarget.focus({preventScroll:true})}catch{focusTarget.focus()}
}

function renderAdultCatalogCards(items) {
  const grid=$('#adultCatalogGrid');
  grid.classList.remove('loading-cards');
  const currentItems=renderAdultCatalogCards.currentItems;
  const currentRevision=adultCatalog.renderRevision;
  if(renderAdultCatalogCards.currentLibrary===state.library
    &&renderAdultCatalogCards.currentRevision===currentRevision&&Array.isArray(currentItems)
    &&currentItems.length===items.length&&items.every((item,index)=>item===currentItems[index]))return;
  const previousByItem=renderAdultCatalogCards.currentByItem||new Map(),nextByItem=new Map();
  const elements=items.map(item=>{
    const title=titleOf(item),titleDetails=adultCatalogTitleDetails(item),image=imageOf(item),isSaved=saved(item?.mal_id);
    const sourceItems=Array.isArray(item?.sourceItems)?item.sourceItems:[];
    const savedSource=sourceItems.find(source=>state.library.some(savedItem=>String(savedItem.mal_id)===String(source.mal_id)));
    const libraryItem=savedSource||sourceItems.find(source=>String(source.mal_id)===String(item?.mal_id))||item;
    let previous=previousByItem.get(item);
    const same=previous?.item===item
      &&previous.title===title
      &&previous.image===image&&previous.saved===isSaved
      &&previous.libraryItemId===libraryItem?.mal_id&&previous.sourceItems===item?.sourceItems;
    let element=same?previous.element:null;
    if(!element){
      element=card(item);
      element.classList.add('adult-catalog-card');
      element.dataset.adultCatalogWorkKey=adultCatalogIdentity(item)?.workKey||String(item?.mal_id??item?.id??'');
      previous={item,element,title,image,saved:isSaved,
        libraryItemId:libraryItem?.mal_id,sourceItems:item?.sourceItems};
    }
    updateAdultCatalogManualBadge(element,item);
    updateAdultCatalogCardTitleDetails(element,item,titleDetails);
    nextByItem.set(item,previous);
    return element;
  });
  reconcileAdultCatalogCards(grid,elements);
  renderAdultCatalogCards.currentByItem=nextByItem;
  renderAdultCatalogCards.currentItems=items.slice();
  renderAdultCatalogCards.currentLibrary=state.library;
  renderAdultCatalogCards.currentRevision=currentRevision;
}

const adultCatalog={items:new Map(),renderRevision:0,classifications:new Map(),dynamicMetadata:new Map(),displayPage:0,displayPageCount:1,displayPageSize:80,displayFilter:'',displayFilterKey:'',filterFacetCache:null,metadataRetryItems:new Map(),metadataRetrySavedAt:new Map(),metadataRetrySelection:new Set(),metadataRetryVisibleKeys:new Set(),metadataRetryFilteredKeys:new Set(),metadataRetryPage:0,metadataRetryPageCount:1,metadataRetryMatchCount:0,metadataRetryFilter:'',metadataDiagnostics:[],metadataRetryDiagnostics:[],metadataRetryQueueLoaded:false,metadataRetryPersistenceFailed:false,metadataRetryOmittedCount:0,metadataRetryOmittedUnrestored:false,metadataRetryExpiredCount:0,metadataCacheLoaded:false,metadataRetryTotal:0,metadataRetryCompleted:0,seen:new Set(),offset:0,scrollTop:0,loading:false,metadataRetrying:false,done:false,started:false,error:false,metadataUnavailable:false,request:0};
function setAdultCatalogCardItem(catalog,workKey,item){catalog.items.set(workKey,item);catalog.renderRevision=(catalog.renderRevision||0)+1}
function deleteAdultCatalogCardItem(catalog,workKey){if(catalog.items.delete(workKey))catalog.renderRevision=(catalog.renderRevision||0)+1}
const adultCatalogOverrideKey='dinoAdultCatalogOverrides';
const adultCatalogMetadataCacheKey='dinoAdultCatalogVerifiedMetadata';
const adultCatalogMetadataRetryQueueKey='dinoAdultCatalogMetadataRetryQueue';
const ADULT_CATALOG_METADATA_CACHE_MAX=256;
const ADULT_CATALOG_METADATA_CACHE_TTL=90*24*60*60*1000;
const ADULT_CATALOG_METADATA_RETRY_MAX=1500;
const ADULT_CATALOG_METADATA_RETRY_TTL=90*24*60*60*1000;
const ADULT_CATALOG_METADATA_DIAGNOSTIC_CODES=new Set(['HTTP_REQUEST_FAILED','HTTP_429','NETWORK_TIMEOUT','NETWORK_ERROR','DNS_LOOKUP_FAILED','TLS_CERTIFICATE_ERROR','TLS_HANDSHAKE_FAILED','PROXY_CONNECTION_FAILED','NETWORK_CONNECTION_FAILED','GRAPHQL_ERROR','RESPONSE_FORMAT_ERROR','REQUEST_INPUT_INVALID','IDENTITY_UNRESOLVED','IDENTITY_AMBIGUOUS','IDENTITY_CONFLICT','IDENTITY_LOOKUP_DEFERRED','METADATA_NOT_REGISTERED','NO_EXPLICIT_HENTAI_EVIDENCE','METADATA_INCOMPLETE']);
const adultCatalogProviderLabels={reanime:'RE:Anime',miruro:'Miruro',animenosub:'Animenosub',ohli24:'Ohli24',linkkf:'Linkkf'};
const adultCatalogProviderOrigins={reanime:'https://reanime.to',miruro:'https://www.miruro.to',animenosub:'https://animenosub.to',ohli24:'https://www.ohli24.net',linkkf:'https://linkkf.app'};

function adultCatalogSearchMetadataValues(item) {
  const provider=typeof item?.provider==='string'&&Object.hasOwn(adultCatalogProviderLabels,item.provider)
    ?adultCatalogProviderLabels[item.provider]:'';
  const values=[provider,item?.id,item?.year,item?.season_year,item?.seasonYear,item?.startDate?.year,
    item?.type,item?.format,item?.category,item?.season,item?.part,item?.seasonNumber];
  return [...new Set(values.filter(value=>typeof value==='string'||typeof value==='number')
    .map(value=>String(value).replace(/[\u0000-\u001f\u007f]/g,' ').replace(/\s+/g,' ').trim().slice(0,160))
    .filter(Boolean))];
}

function adultCatalogIdentity(item) {
  const provider=item?.provider;
  if(!Object.hasOwn(adultCatalogProviderLabels,provider))return null;
  const rawId=item?.id;
  const id=typeof rawId==='string'?rawId.trim():Number.isSafeInteger(rawId)&&rawId>0?String(rawId):'';
  if(!id||id.length>200||!/^[\p{L}\p{N}._~-]+$/u.test(id))return null;
  const workKey=`${provider}:${id}`;
  return item.mal_id===workKey?{provider,id,workKey}:null;
}

function adultCatalogSnapshotUrl(item, identity) {
  if(typeof item?.url!=='string'||!item.url.trim())return '';
  try{
    const url=new URL(item.url),origin=adultCatalogProviderOrigins[identity.provider];
    if(url.origin!==origin||url.protocol!=='https:'||url.username||url.password)return '';
    const parts=url.pathname.split('/').filter(Boolean).map(part=>decodeURIComponent(part));
    const valid=identity.provider==='reanime'?parts[0]==='anime'&&parts[1]===identity.id:
      identity.provider==='miruro'?parts[0]==='watch'&&parts[1]===identity.id:
      identity.provider==='animenosub'?parts[0]==='anime'&&parts[1]===identity.id:
      identity.provider==='ohli24'?parts[0]===identity.id&&/\.html$/i.test(parts[1]||''):
      parts[0]==='up'&&parts[1]===identity.id;
    return valid?url.href.slice(0,2048):'';
  }catch{return ''}
}

function adultCatalogSnapshot(item) {
  const identity=adultCatalogIdentity(item);
  if(!identity)return null;
  const url=adultCatalogSnapshotUrl(item,identity);
  if(['animenosub','ohli24'].includes(identity.provider)&&!url)return null;
  const text=(value,limit=500)=>typeof value==='string'?value.trim().slice(0,limit):'';
  const synonyms=Array.isArray(item.synonyms)?[...new Set(item.synonyms.map(value=>text(value,240).replace(/[\u0000-\u001f\u007f]/g,' ').trim()).filter(Boolean))].slice(0,16):[];
  const genres=Array.isArray(item.genres)?item.genres.map(genre=>text(typeof genre==='string'?genre:genre?.name,120)).filter(Boolean).slice(0,30).map(name=>({name})):[];
  const image=item.images?.webp?.large_image_url||item.images?.jpg?.large_image_url||'';
  let safeImage='';
  if(typeof image==='string')try{
    const parsed=new URL(image),allowed=new Set([...Object.values(adultCatalogProviderOrigins).map(value=>new URL(value).hostname),'s4.anilist.co','rez1.ims1.top']);
    if(parsed.protocol==='https:'&&!parsed.username&&!parsed.password&&allowed.has(parsed.hostname))safeImage=parsed.href.slice(0,2048);
  }catch{}
  const positiveId=value=>Number.isSafeInteger(Number(value))&&Number(value)>0?Number(value):null;
  const score=item.score==null||item.score===''?null:Number(item.score);
  return {
    provider:identity.provider,id:identity.id,mal_id:identity.workKey,
    title:text(item.title),title_english:text(item.title_english),title_japanese:text(item.title_japanese),
    title_native:text(item.title_native),title_original:text(item.title_original),romaji:text(item.romaji),synonyms,
    year:text(String(item.year??''),12),type:text(item.type,80),score:Number.isFinite(score)?score:null,
    genres,anilistId:positiveId(item.anilistId),malId:positiveId(item.malId),url,
    ...(safeImage?{images:{webp:{large_image_url:safeImage}}}:{})
  };
}

function normalizeAdultCatalogMetadataRecord(record) {
  const positiveId=value=>Number.isSafeInteger(value)&&value>0?value:null;
  const anilistId=positiveId(record?.anilistId),malId=positiveId(record?.malId),year=positiveId(record?.year);
  const status=record?.status;
  const evidence=typeof record?.evidence?.value==='string'?record.evidence.value.normalize('NFKC').trim().toLowerCase():'';
  const validEvidence=record?.evidence?.field==='genres'&&(
    (status==='CONFIRMED_HENTAI'&&evidence==='hentai')||
    (status==='NOT_HENTAI'&&evidence==='no-explicit-hentai-genre'));
  if(record?.source!=='AniList GraphQL'||!['CONFIRMED_HENTAI','NOT_HENTAI'].includes(status)||
    !year||year<1900||year>2100||!validEvidence||!Array.isArray(record.titles))return null;
  const titles=[...new Set(record.titles.filter(value=>typeof value==='string').map(value=>value.normalize('NFKC').trim())
    .filter(value=>value.length>0&&value.length<=300))].slice(0,32);
  if(!titles.length)return null;
  const formats=new Set(['TV','TV_SHORT','MOVIE','SPECIAL','OVA','ONA','MUSIC']);
  const seasons=new Set(['WINTER','SPRING','SUMMER','FALL']);
  const format=typeof record.format==='string'?record.format.slice(0,40):'';
  const season=typeof record.season==='string'?record.season.toUpperCase().slice(0,12):'';
  const normalizedFormat=formats.has(format)?format:'';
  const normalizedSeason=seasons.has(season)?season:'';
  let sourceMatch=null;
  if(record?.matchMethod==='exact-title-year-format'){
    const provider=record.sourceMatch?.provider,id=record.sourceMatch?.id;
    const workKey=typeof id==='string'?`${provider}:${id}`:'';
    const sourceYear=positiveId(record.sourceMatch?.year);
    const sourceFormat=typeof record.sourceMatch?.format==='string'?record.sourceMatch.format.toUpperCase():'';
    const sourceSeason=typeof record.sourceMatch?.season==='string'?record.sourceMatch.season.toUpperCase():'';
    const sourceTitle=typeof record.sourceMatch?.title==='string'?record.sourceMatch.title.normalize('NFKC').trim():'';
    if(provider!=='reanime'||typeof id!=='string'||!/^[\p{L}\p{N}._~-]{1,200}$/u.test(id)||
      record.sourceMatch?.workKey!==workKey||!sourceYear||sourceYear!==year||!formats.has(sourceFormat)||
      !normalizedFormat||sourceFormat!==normalizedFormat||
      (sourceSeason&&!seasons.has(sourceSeason))||!sourceTitle||sourceTitle.length>300||
      !titles.some(title=>title.normalize('NFKC').replace(/\s+/g,' ').toLowerCase()===sourceTitle.replace(/\s+/g,' ').toLowerCase()))return null;
    sourceMatch={provider,id,workKey,title:sourceTitle,year:sourceYear,format:sourceFormat,season:seasons.has(sourceSeason)?sourceSeason:''};
  }
  if(!anilistId&&!malId&&!sourceMatch)return null;
  return {source:'AniList GraphQL',status,anilistId,malId,year,
    format:normalizedFormat,season:normalizedSeason,titles,
    evidence:{field:'genres',value:status==='CONFIRMED_HENTAI'?'Hentai':'no-explicit-hentai-genre'},
    ...(sourceMatch?{matchMethod:'exact-title-year-format',sourceMatch}:{})};
}

function adultCatalogMetadataKey(record) {
  if(record?.anilistId)return `anilist:${record.anilistId}`;
  if(record?.malId)return `mal:${record.malId}`;
  return record?.sourceMatch?.workKey?`source:${record.sourceMatch.workKey}`:'';
}

function hydrateAdultCatalogMetadataCache({storage=store,catalog=adultCatalog,now=Date.now()}={}) {
  if(catalog.metadataCacheLoaded)return;
  catalog.metadataCacheLoaded=true;
  const data=storage.get(adultCatalogMetadataCacheKey,null);
  if(data?.version!==1||!Array.isArray(data.entries))return;
  const entries=data.entries.slice(-ADULT_CATALOG_METADATA_CACHE_MAX);
  for(const entry of entries){
    const savedAt=Number(entry?.savedAt),record=normalizeAdultCatalogMetadataRecord(entry?.record);
    if(!Number.isSafeInteger(savedAt)||savedAt<=0||savedAt>now+5*60*1000||now-savedAt>ADULT_CATALOG_METADATA_CACHE_TTL||!record)continue;
    const key=adultCatalogMetadataKey(record);
    if(!key)continue;
    catalog.dynamicMetadata.set(key,{...record,cachedAt:savedAt});
  }
}

function readAdultCatalogMetadata() {
  // This element is part of the packaged HTML. Provider responses never populate it.
  hydrateAdultCatalogMetadataCache();
  try {
    const data=JSON.parse($('#adultCatalogMetadata')?.textContent||'null');
    const packaged=data?.version===1&&Array.isArray(data.records)?data.records:[];
    return [...packaged,...[...adultCatalog.dynamicMetadata.values()].map(record=>({...record}))];
  } catch { return []; }
}

function cacheAdultCatalogMetadata(records, {storage=store,catalog=adultCatalog,now=Date.now(),revalidated={}}={}) {
  if(!Array.isArray(records))return;
  hydrateAdultCatalogMetadataCache({storage,catalog,now});
  const normalizedRecords=records.map(record=>normalizeAdultCatalogMetadataRecord(record)).filter(Boolean);
  const checkedAniListIds=new Set(Array.isArray(revalidated?.anilistIds)?revalidated.anilistIds.filter(value=>Number.isSafeInteger(value)&&value>0):[]);
  const checkedMalIds=new Set(Array.isArray(revalidated?.malIds)?revalidated.malIds.filter(value=>Number.isSafeInteger(value)&&value>0):[]);
  const checkedSourceKeys=new Set(Array.isArray(revalidated?.sourceWorkKeys)
    ?revalidated.sourceWorkKeys.filter(value=>typeof value==='string'&&/^reanime:[\p{L}\p{N}._~-]{1,200}$/u.test(value)):[]);
  if(checkedAniListIds.size||checkedMalIds.size||checkedSourceKeys.size){
    for(const [key,record] of catalog.dynamicMetadata){
      const staleId=checkedAniListIds.has(record.anilistId)||checkedMalIds.has(record.malId);
      const staleSource=checkedSourceKeys.has(record.sourceMatch?.workKey);
      if(staleId||staleSource)catalog.dynamicMetadata.delete(key);
    }
  }
  for(const normalized of normalizedRecords){
    const key=adultCatalogMetadataKey(normalized);
    if(!key)continue;
    catalog.dynamicMetadata.set(key,{...normalized,cachedAt:now});
  }
  while(catalog.dynamicMetadata.size>ADULT_CATALOG_METADATA_CACHE_MAX)catalog.dynamicMetadata.delete(catalog.dynamicMetadata.keys().next().value);
  const entries=[...catalog.dynamicMetadata.values()].map(({cachedAt,...record})=>({savedAt:cachedAt,record}));
  try{storage.set(adultCatalogMetadataCacheKey,{version:1,entries})}catch{}
}

function readAdultCatalogOverrides(storage) {
  const data=storage.get(adultCatalogOverrideKey, null);
  const overrides=new Map();
  if(data?.version!==1||!Array.isArray(data.entries))return overrides;
  for(const entry of data.entries){
    if(typeof entry?.workKey!=='string'||!['include','exclude'].includes(entry.action))continue;
    const match=/^(reanime|miruro|animenosub|ohli24|linkkf):([\p{L}\p{N}._~-]{1,200})$/u.exec(entry.workKey);
    if(!match)continue;
    const item=entry.item?adultCatalogSnapshot(entry.item):null;
    overrides.set(entry.workKey,{workKey:entry.workKey,action:entry.action,...(item?.mal_id===entry.workKey?{item}: {})});
  }
  return overrides;
}

function writeAdultCatalogOverride(storage, workKey, action, item=null) {
  if(typeof workKey!=='string'||! /^(reanime|miruro|animenosub|ohli24|linkkf):[\p{L}\p{N}._~-]{1,200}$/u.test(workKey)||
    !['include','exclude','auto'].includes(action))return false;
  const identity=item?adultCatalogIdentity(item):null;
  if(item&&identity?.workKey!==workKey)return false;
  const snapshot=action!=='auto'&&item?adultCatalogSnapshot(item):null;
  if(action==='include'&&item&&snapshot?.mal_id!==workKey)return false;
  const overrides=readAdultCatalogOverrides(storage);
  if(action==='auto')overrides.delete(workKey);
  else{
    const previous=overrides.get(workKey),entry={workKey,action};
    if(snapshot||previous?.item)entry.item=snapshot||previous.item;
    overrides.set(workKey,entry);
  }
  try{storage.set(adultCatalogOverrideKey,{version:1,entries:[...overrides.values()]});return true}catch{return false}
}

function writeAdultCatalogOverridesBatch(storage, items, action) {
  if(!Array.isArray(items)||!['include','exclude'].includes(action))return {ok:false,reason:'invalid-action',updated:0};
  const overrides=readAdultCatalogOverrides(storage),updates=[],seen=new Set();
  for(const item of items){
    const identity=adultCatalogIdentity(item);
    if(!identity)return {ok:false,reason:'invalid-item',updated:0};
    if(seen.has(identity.workKey))continue;
    const snapshot=adultCatalogSnapshot(item);
    if(!snapshot||snapshot.mal_id!==identity.workKey)return {ok:false,reason:'unsafe-source-route',updated:0};
    seen.add(identity.workKey);
    const entry={workKey:identity.workKey,action,item:snapshot};
    overrides.set(identity.workKey,entry);
    updates.push({identity,item:snapshot,entry});
  }
  if(!updates.length)return {ok:true,updated:0,entries:[]};
  try{storage.set(adultCatalogOverrideKey,{version:1,entries:[...overrides.values()]});}
  catch{return {ok:false,reason:'storage',updated:0};}
  return {ok:true,updated:updates.length,entries:updates};
}

function cancelAdultCatalogPage() {
  if(!adultCatalog.loading)return;
  adultCatalog.request++;
  adultCatalog.loading=false;
  adultCatalog.started=false;
}

// verifiedMetadata must be supplied by a trusted local adapter, never by the catalog response.
function classifyAdultCatalogItem(item, {verifiedMetadata=[], manual=null}={}) {
  const result={workKey:null,status:'UNKNOWN',evidence:[],conflict:false,manual:null};
  const identity=adultCatalogIdentity(item);
  if(!identity)return result;
  result.workKey=identity.workKey;
  const normalize=value=>typeof value==='string'?value.normalize('NFKC').trim().replace(/\s+/g,' ').toLowerCase():'';
  const genres=Array.isArray(item.genres)?item.genres.map(genre=>normalize(typeof genre==='string'?genre:genre?.name)).filter(Boolean):[];
  if(genres.includes('hentai')){
    result.evidence.push({source:identity.provider,basis:'explicit-genre',status:'CONFIRMED_HENTAI'});
  }
  const titles=[item.title,item.title_english,item.title_japanese,item.title_native,item.title_original,item.romaji,
    ...(Array.isArray(item.synonyms)?item.synonyms:[])].map(normalize).filter(Boolean);
  const parseClassificationYear=value=>{
    if(typeof value==='number')return Number.isInteger(value)&&value>=1900&&value<=2099?value:null;
    const match=String(value??'').trim().match(/^((?:19|20)\d{2})(?:(?:[-/]\d{1,2}){1,2})?$/)?.[1];
    return match?Number(match):null;
  };
  const yearInputs=[item.year,item.season_year,item.seasonYear,item.startDate?.year]
    .filter(value=>value!=null&&String(value).trim()!=='');
  const sourceYears=yearInputs.map(parseClassificationYear).filter(Number.isInteger);
  const sourceYear=sourceYears[0]??null;
  const yearConflict=new Set(sourceYears).size>1;
  const yearInvalid=yearInputs.some(value=>!Number.isInteger(parseClassificationYear(value)));
  let identityMismatch=false;
  for(const record of verifiedMetadata){
    const evidence=typeof record?.evidence?.value==='string'?normalize(record.evidence.value):'';
    const validEvidence=record?.source==='AniList GraphQL'&&record.evidence?.field==='genres'&&(
      (record.status==='CONFIRMED_HENTAI'&&evidence==='hentai')||
      (record.status==='NOT_HENTAI'&&evidence==='no-explicit-hentai-genre'));
    if(!validEvidence)continue;
    const idFields=['malId','anilistId'];
    const validId=value=>Number.isSafeInteger(value)&&value>0;
    const matchingIds=idFields.filter(key=>validId(item[key])&&item[key]===record[key]);
    const hasSourceIds=idFields.some(key=>validId(item[key]));
    const boundSource=record.sourceMatch?.provider===identity.provider&&record.sourceMatch?.id===identity.id&&
      record.sourceMatch?.workKey===identity.workKey;
    if(!matchingIds.length&&!boundSource)continue;
    const contradictoryId=idFields.some(key=>validId(item[key])&&validId(record[key])&&item[key]!==record[key]);
    const recordYear=parseClassificationYear(record.year);
    const recordYearInvalid=record.year!=null&&String(record.year).trim()!==''&&recordYear===null;
    const yearMismatch=yearConflict||yearInvalid||recordYearInvalid||
      (sourceYear!=null&&recordYear!=null&&sourceYear!==recordYear);
    const names=Array.isArray(record.titles)?record.titles:[];
    const itemFormat=normalize(item.type).replace(/[_-]+/g,' '),metadataFormat=normalize(record.format).replace(/[_-]+/g,' ');
    const knownFormats=new Set(['tv','tv short','movie','special','ova','ona','music']);
    const formatMismatch=knownFormats.has(itemFormat)&&knownFormats.has(metadataFormat)&&itemFormat!==metadataFormat;
    const seasonName=value=>normalize(value).match(/\b(winter|spring|summer|fall)\b/)?.[1]||'';
    const itemSeason=seasonName(item.season),metadataSeason=seasonName(record.season);
    const seasonMismatch=Boolean(itemSeason&&metadataSeason&&itemSeason!==metadataSeason);
    const sourceMatchTitle=normalize(record.sourceMatch?.title);
    const sourceFormat=normalize(record.sourceMatch?.format).replace(/[_-]+/g,' ');
    const sourceSeason=seasonName(record.sourceMatch?.season);
    const sourceMatchYear=parseClassificationYear(record.sourceMatch?.year);
    const sourceBoundMismatch=boundSource&&!matchingIds.length&&(
      hasSourceIds||record.matchMethod!=='exact-title-year-format'||record.source!=='AniList GraphQL'||
      !validEvidence||
      sourceYear==null||yearConflict||yearInvalid||recordYearInvalid||sourceMatchYear==null||recordYear==null||
      sourceYear!==sourceMatchYear||sourceYear!==recordYear||
      !knownFormats.has(itemFormat)||!knownFormats.has(sourceFormat)||itemFormat!==sourceFormat||
      Boolean(itemSeason&&sourceSeason&&itemSeason!==sourceSeason)||!titles.includes(sourceMatchTitle)||
      !names.some(name=>normalize(name)===sourceMatchTitle));
    if(contradictoryId||formatMismatch||seasonMismatch||sourceBoundMismatch||yearMismatch||
      !names.some(name=>titles.includes(normalize(name)))){
      identityMismatch=true;
      result.evidence.push({source:record.source,basis:'identity-mismatch',ids:matchingIds,formatMismatch,seasonMismatch,
        yearConflict,yearMismatch});
      continue;
    }
    result.evidence.push({source:record.source,basis:matchingIds.length?(sourceYear!=null&&recordYear!=null?'id-title-year':'id-title'):'exact-title-year-format',ids:matchingIds,
      status:record.status,verifiedAt:Number.isSafeInteger(record.cachedAt)&&record.cachedAt>0?record.cachedAt:null});
  }
  const outcomes=new Set(result.evidence.map(entry=>entry.status).filter(Boolean));
  result.conflict=outcomes.size>1||identityMismatch;
  result.status=result.conflict?'REVIEW_REQUIRED':outcomes.size?[...outcomes][0]:
    genres.length?'REVIEW_REQUIRED':'UNKNOWN';
  if(manual?.workKey===result.workKey&&['include','exclude'].includes(manual.action)){
    result.manual=manual.action;
    result.status=manual.action==='include'?'CONFIRMED_HENTAI':'NOT_HENTAI';
  }
  return result;
}

function adultCatalogMetadataNeedsLookup(item,{verifiedMetadata=[],manual=null}={}) {
  const identity=adultCatalogIdentity(item);
  if(!identity||identity.provider!=='reanime')return false;
  if(manual?.workKey===identity.workKey&&['include','exclude'].includes(manual.action))return false;
  const genres=Array.isArray(item.genres)?item.genres.map(genre=>{
    const value=typeof genre==='string'?genre:genre?.name;
    return typeof value==='string'?value.normalize('NFKC').trim().replace(/\s+/g,' ').toLowerCase():'';
  }):[];
  if(genres.includes('hentai'))return false;
  const classification=classifyAdultCatalogItem(item,{verifiedMetadata,manual});
  return classification.conflict||!['CONFIRMED_HENTAI','NOT_HENTAI'].includes(classification.status);
}

function updateAdultCatalogDecision(item, action, {storage=store,catalog=adultCatalog,verifiedMetadata=readAdultCatalogMetadata()}={}) {
  const identity=adultCatalogIdentity(item);
  if(!identity||!['include','exclude','auto'].includes(action))return {ok:false,reason:'invalid-item'};
  if(action==='include'&&!adultCatalogSnapshot(item))return {ok:false,reason:'unsafe-source-route'};
  if(!writeAdultCatalogOverride(storage,identity.workKey,action,item))return {ok:false,reason:'storage'};
  const manual=action==='auto'?null:readAdultCatalogOverrides(storage).get(identity.workKey)||null;
  const classification=classifyAdultCatalogItem(item,{verifiedMetadata,manual});
  catalog.classifications.set(identity.workKey,classification);
  const listable=classification.status==='CONFIRMED_HENTAI'&&(action==='include'||identity.provider==='reanime');
  if(listable)setAdultCatalogCardItem(catalog,identity.workKey,{...(action==='include'?adultCatalogSnapshot(item):item),adultCatalogManual:action==='include'});
  else deleteAdultCatalogCardItem(catalog,identity.workKey);
  return {ok:true,identity,classification,manual};
}

function restoreAdultCatalogManualDecisions(workKeys,{storage=store,catalog=adultCatalog,verifiedMetadata=readAdultCatalogMetadata()}={}) {
  const keys=new Set((Array.isArray(workKeys)?workKeys:workKeys instanceof Set?[...workKeys]:[])
    .filter(value=>typeof value==='string'));
  if(!keys.size)return {ok:true,restored:0};
  const overrides=readAdultCatalogOverrides(storage);
  const selected=[...overrides.values()].filter(entry=>keys.has(entry.workKey));
  if(!selected.length)return {ok:true,restored:0};
  const remaining=[...overrides.values()].filter(entry=>!keys.has(entry.workKey));
  let updates;
  try{
    updates=selected.map(entry=>{
      const identity=entry.item?adultCatalogIdentity(entry.item):null;
      return {entry,identity,classification:identity?.workKey===entry.workKey
        ?classifyAdultCatalogItem(entry.item,{verifiedMetadata}):null};
    });
    storage.set(adultCatalogOverrideKey,{version:1,entries:remaining});
  }catch{return {ok:false,restored:0}}
  for(const {entry,identity,classification} of updates){
    if(identity?.workKey===entry.workKey){
      catalog.classifications.set(entry.workKey,classification);
      if(classification.status==='CONFIRMED_HENTAI'&&identity.provider==='reanime'){
        setAdultCatalogCardItem(catalog,entry.workKey,{...entry.item,adultCatalogManual:false});
      }else deleteAdultCatalogCardItem(catalog,entry.workKey);
    }else{
      catalog.classifications.delete(entry.workKey);
      deleteAdultCatalogCardItem(catalog,entry.workKey);
    }
  }
  return {ok:true,restored:selected.length};
}

function applyAdultCatalogRetryDecisions(workKeys,action,{storage=store,catalog=adultCatalog,verifiedMetadata=readAdultCatalogMetadata()}={}) {
  const keys=new Set((Array.isArray(workKeys)?workKeys:workKeys instanceof Set?[...workKeys]:[])
    .filter(value=>typeof value==='string'));
  if(!['include','exclude'].includes(action))return {ok:false,updated:0,reason:'invalid-action'};
  const selected=[...catalog.metadataRetryItems.entries()].filter(([workKey])=>keys.has(workKey));
  if(!selected.length)return {ok:true,updated:0,queuePersisted:true};
  const result=writeAdultCatalogOverridesBatch(storage,selected.map(([,item])=>item),action);
  if(!result.ok)return {ok:false,updated:0,reason:result.reason};
  const savedEntries=new Map(result.entries.map(({entry})=>[entry.workKey,entry]));
  for(const [workKey,item] of selected){
    const manual=savedEntries.get(workKey);
    const classification=classifyAdultCatalogItem(item,{verifiedMetadata,manual});
    catalog.classifications.set(workKey,classification);
    if(classification.status==='CONFIRMED_HENTAI')setAdultCatalogCardItem(catalog,workKey,{...item,adultCatalogManual:manual?.action==='include'});
    else deleteAdultCatalogCardItem(catalog,workKey);
    catalog.metadataRetryItems.delete(workKey);
    catalog.metadataRetrySavedAt.delete(workKey);
    catalog.metadataRetrySelection.delete(workKey);
  }
  if(catalog.metadataRetryItems.size===0)catalog.metadataRetryDiagnostics=[];
  catalog.metadataUnavailable=catalog.metadataRetryItems.size>0;
  return {ok:true,updated:selected.length,queuePersisted:persistAdultCatalogMetadataRetryState({storage,catalog})};
}

function hydrateAdultCatalogManualEntries({storage=store,catalog=adultCatalog,verifiedMetadata=readAdultCatalogMetadata()}={}) {
  for(const entry of readAdultCatalogOverrides(storage).values()){
    if(entry.action!=='include'||!entry.item)continue;
    const classification=classifyAdultCatalogItem(entry.item,{verifiedMetadata,manual:entry});
    catalog.classifications.set(entry.workKey,classification);
    if(classification.status==='CONFIRMED_HENTAI')setAdultCatalogCardItem(catalog,entry.workKey,{...entry.item,adultCatalogManual:true});
  }
}

function adultClassificationLabel(classification) {
  if(classification.manual==='include')return '직접 지정 · 야애니 탭에 표시';
  if(classification.manual==='exclude')return '직접 제외 · 야애니 탭에 표시되지 않음';
  return ({CONFIRMED_HENTAI:'자동 분류 · 야애니',NOT_HENTAI:'자동 분류 · 일반 작품',REVIEW_REQUIRED:'자동 분류 · 확인 필요',UNKNOWN:'자동 분류 · 정보 없음'})[classification.status]||'자동 분류 · 정보 없음';
}

function adultClassificationEvidenceLabel(classification) {
  if(classification.manual==='include'||classification.manual==='exclude')return '사용자 직접 결정이 자동 분류보다 우선합니다.';
  if(classification.conflict)return '작품 식별 또는 메타데이터가 충돌해 자동 확정하지 않았습니다.';
  const evidence=classification.evidence.find(entry=>entry.status===classification.status);
  if(!evidence)return '확인 가능한 분류 근거가 없습니다.';
  if(evidence.basis==='explicit-genre')return `${adultCatalogProviderLabels[evidence.source]||evidence.source}가 제공한 명시적 장르 정보입니다.`;
  if(evidence.source==='AniList GraphQL'&&Number.isSafeInteger(evidence.verifiedAt)&&evidence.verifiedAt>0){
    const date=new Date(evidence.verifiedAt);
    if(Number.isFinite(date.getTime())){
      const ageDays=Math.max(0,Math.floor((Date.now()-evidence.verifiedAt)/86400000));
      return `AniList 장르 근거 · 저장 확인 ${date.toISOString().slice(0,10)} · ${ageDays===0?'오늘 확인':`${ageDays}일 전 확인`}`;
    }
  }
  return evidence.source==='AniList GraphQL'
    ?'AniList 장르 근거 · 확인 시각이 기록되지 않은 패키지 메타데이터입니다.'
    :`${evidence.source} 분류 근거`;
}

function adultClassificationPanelMarkup(item, classification, manual) {
  const identity=adultCatalogIdentity(item);
  if(!identity)return '';
  const pressed=action=>String(manual?.action||'auto')===action?'true':'false';
  const source=escapeHtml(adultCatalogProviderLabels[identity.provider]);
  return `<section class="adult-classification-panel" aria-label="야애니 분류 설정" data-adult-classification-panel data-classification-state="${escapeHtml(classification.status)}" data-manual-action="${escapeHtml(manual?.action||'auto')}">
    <div class="adult-classification-summary"><b>야애니 분류</b><p data-adult-classification-status data-state="${escapeHtml(classification.status)}" role="status">${escapeHtml(adultClassificationLabel(classification))}</p><small data-adult-classification-evidence>${escapeHtml(adultClassificationEvidenceLabel(classification))}</small><small data-adult-classification-save>${manual?'저장됨':'자동 분류를 사용 중입니다'}</small></div>
    <div class="adult-classification-actions" role="group" aria-label="작품 분류 선택">
      <button type="button" class="ghost" data-adult-classification-action="include" aria-pressed="${pressed('include')}">야애니로 지정</button>
      <button type="button" class="ghost" data-adult-classification-action="exclude" aria-pressed="${pressed('exclude')}">야애니에서 제외</button>
      <button type="button" class="ghost" data-adult-classification-action="auto" aria-pressed="${pressed('auto')}">자동 분류로 복귀</button>
    </div>
    <small class="adult-classification-scope">${source} 작품 ID에만 저장됩니다. 다른 공급원의 같은 제목에는 적용되지 않습니다. 자동 목록은 RE:Anime입니다.</small>
  </section>`;
}

function bindAdultClassificationControls(item, detailToken) {
  const identity=adultCatalogIdentity(item),panel=$('#detailContent [data-adult-classification-panel]');
  if(!identity||!panel)return;
  const update=(saveMessage='')=>{
    const manual=readAdultCatalogOverrides(store).get(identity.workKey)||null;
    const classification=classifyAdultCatalogItem(item,{verifiedMetadata:readAdultCatalogMetadata(),manual});
    if(panel.dataset){
      panel.dataset.classificationState=classification.status;
      panel.dataset.manualAction=manual?.action||'auto';
    }
    const status=panel.querySelector('[data-adult-classification-status]');
    if(status.dataset)status.dataset.state=classification.status;
    status.textContent=adultClassificationLabel(classification);
    const evidence=panel.querySelector('[data-adult-classification-evidence]');
    if(evidence)evidence.textContent=adultClassificationEvidenceLabel(classification);
    panel.querySelector('[data-adult-classification-save]').textContent=saveMessage||(
      manual?'저장됨 · 이 작품에만 적용':'자동 분류 사용 중 · 저장된 보정 없음');
    panel.querySelectorAll('[data-adult-classification-action]').forEach(button=>{
      button.setAttribute('aria-pressed',String((manual?.action||'auto')===button.dataset.adultClassificationAction));
    });
  };
  panel.querySelectorAll('[data-adult-classification-action]').forEach(button=>button.addEventListener('click',()=>{
    if(openDetail.token!==detailToken)return;
    const result=updateAdultCatalogDecision(item,button.dataset.adultClassificationAction,{storage:store,catalog:adultCatalog,verifiedMetadata:readAdultCatalogMetadata()});
    if(!result.ok){
      update(result.reason==='unsafe-source-route'?'저장하지 않았습니다 · 공급원 주소를 안전하게 확인할 수 없습니다':'저장하지 못했습니다 · 앱 저장 공간을 확인해 주세요');
      return;
    }
    update(result.manual?'저장됨 · 이 작품에만 적용':'저장됨 · 자동 분류 사용');
    renderAdultCatalog();
    toast(result.classification.manual==='include'?'야애니 탭에 추가했습니다.':result.classification.manual==='exclude'?'야애니 탭에서 제외했습니다.':'자동 분류로 돌아왔습니다.');
  }));
  update();
}

function hydrateAdultCatalogManualEntriesForPage() {
  hydrateAdultCatalogMetadataRetryQueue();
  hydrateAdultCatalogManualEntries();
}

function adultCatalogDiagnosticText(diagnostics) {
  if(!Array.isArray(diagnostics))return '';
  const labels={
    IDENTITY_CONFLICT:()=> 'AniList 식별자 응답 불일치 · 자동 분류 보류',
    HTTP_REQUEST_FAILED:diagnostic=>`AniList HTTP 요청 실패${Number.isInteger(diagnostic.httpStatus)?` (${diagnostic.httpStatus})`:''}`,
    HTTP_429:()=> 'AniList 요청 제한(429) · 자동 재시도하지 않습니다',
    NETWORK_TIMEOUT:()=> 'AniList 응답 시간 초과',
    DNS_LOOKUP_FAILED:()=> 'AniList 주소 DNS 조회 실패',
    TLS_CERTIFICATE_ERROR:()=> 'AniList TLS 인증서 검증 실패',
    TLS_HANDSHAKE_FAILED:()=> 'AniList TLS 연결 협상 실패',
    PROXY_CONNECTION_FAILED:()=> 'AniList 프록시 연결 실패',
    NETWORK_CONNECTION_FAILED:()=> 'AniList 서버 연결 실패',
    NETWORK_ERROR:()=> 'AniList 네트워크 연결 오류',
    GRAPHQL_ERROR:()=> 'AniList GraphQL 오류',
    RESPONSE_FORMAT_ERROR:()=> 'AniList 응답 형식 오류',
    REQUEST_INPUT_INVALID:()=> '메타데이터 조회 입력 오류',
    IDENTITY_UNRESOLVED:()=> '작품 식별 정보 부족',
    IDENTITY_AMBIGUOUS:()=> '작품 후보가 모호해 자동 분류 보류',
    IDENTITY_LOOKUP_DEFERRED:()=> '조회 한도 때문에 일부 작품 미조회',
    METADATA_NOT_REGISTERED:()=> 'AniList 작품 정보 미등록',
    NO_EXPLICIT_HENTAI_EVIDENCE:()=> '명시적 Hentai 장르 근거 없음',
    METADATA_INCOMPLETE:()=> 'AniList 메타데이터 필드 부족'
  };
  return diagnostics.map(diagnostic=>{
    const label=labels[diagnostic?.code];
    if(!label)return '';
    const message=label(diagnostic);
    const count=Number.isSafeInteger(diagnostic.count)&&diagnostic.count>1?` ${diagnostic.count}개`:'';
    return `${message}${count}`;
  }).filter(Boolean).join(' · ');
}

function adultCatalogRetryItemTitle(item) {
  for(const value of [item?.title,item?.title_english,item?.title_japanese,item?.title_native,item?.title_original,item?.romaji]){
    if(typeof value==='string'&&value.trim())return value.trim();
  }
  return '제목 정보 없음';
}

function adultCatalogRetryTitleDetails(item) {
  const details=adultCatalogTitleDetails(item,adultCatalogRetryItemTitle(item));
  const metadata=[];
  const provider=typeof item?.provider==='string'&&Object.hasOwn(adultCatalogProviderLabels,item.provider)
    ?adultCatalogProviderLabels[item.provider]:'';
  const sourceId=typeof item?.id==='string'||Number.isSafeInteger(item?.id)?String(item.id).trim().slice(0,160):'';
  const year=item?.year??item?.season_year??item?.seasonYear??item?.startDate?.year;
  if(provider)metadata.push({label:'공급원',value:provider});
  if(sourceId)metadata.push({label:'ID',value:sourceId});
  if((typeof year==='string'||typeof year==='number')&&String(year).trim())metadata.push({label:'연도',value:String(year).trim().slice(0,32)});
  return [...details,...metadata];
}

function filterAdultCatalogRetryEntries(entries,query,normalize=normalizeSearchText) {
  if(!query)return entries;
  const cache=filterAdultCatalogRetryEntries.searchTermCache||(filterAdultCatalogRetryEntries.searchTermCache=new WeakMap());
  return entries.filter(([,item])=>{
    if(!item||typeof item!=='object')return false;
    const displayTitle=adultCatalogRetryItemTitle(item),synonyms=Array.isArray(item.synonyms)?item.synonyms:[];
    let cached=cache.get(item);
    let unchanged=Boolean(cached&&cached.normalize===normalize&&cached.displayTitle===displayTitle&&cached.titleEnglish===item.title_english&&
      cached.titleJapanese===item.title_japanese&&cached.titleNative===item.title_native&&cached.titleOriginal===item.title_original&&
      cached.romaji===item.romaji&&cached.synonymCount===synonyms.length&&cached.metadataProvider===item.provider&&cached.metadataId===item.id&&
      cached.metadataYear===item.year&&cached.metadataSeasonYear===item.season_year&&cached.metadataSeasonYearCamel===item.seasonYear&&
      cached.metadataStartYear===item.startDate?.year&&cached.metadataType===item.type&&cached.metadataFormat===item.format&&
      cached.metadataCategory===item.category&&cached.metadataSeason===item.season&&cached.metadataPart===item.part&&cached.metadataSeasonNumber===item.seasonNumber);
    if(unchanged)for(let index=0;index<synonyms.length;index++)if(cached.synonyms[index]!==synonyms[index]){unchanged=false;break;}
    if(!unchanged){
      const values=[displayTitle,item.title_english,item.title_japanese,item.title_native,item.title_original,item.romaji,...synonyms,...adultCatalogSearchMetadataValues(item)];
      const terms=[...new Set(values.map(value=>normalize(value)).filter(Boolean))];
      cached={normalize,displayTitle,titleEnglish:item.title_english,titleJapanese:item.title_japanese,titleNative:item.title_native,
        titleOriginal:item.title_original,romaji:item.romaji,synonymCount:synonyms.length,synonyms:synonyms.slice(),metadataProvider:item.provider,metadataId:item.id,
        metadataYear:item.year,metadataSeasonYear:item.season_year,metadataSeasonYearCamel:item.seasonYear,metadataStartYear:item.startDate?.year,
        metadataType:item.type,metadataFormat:item.format,metadataCategory:item.category,metadataSeason:item.season,metadataPart:item.part,
        metadataSeasonNumber:item.seasonNumber,terms};
      cache.set(item,cached);
    }
    return cached.terms.some(title=>title.includes(query));
  });
}

function updateAdultCatalogRetrySelectionControls() {
  for(const key of [...adultCatalog.metadataRetrySelection]){
    if(!adultCatalog.metadataRetryItems.has(key))adultCatalog.metadataRetrySelection.delete(key);
  }
  const count=adultCatalog.metadataRetrySelection.size;
  const counter=$('#adultCatalogRetrySelectionCount');
  if(counter)counter.textContent=`${count}개 선택`;
  const retrySelected=$('#adultCatalogMetadataRetrySelected');
  if(retrySelected)retrySelected.disabled=adultCatalog.metadataRetrying||count===0;
  for(const id of ['adultCatalogRetryIncludeSelected','adultCatalogRetryExcludeSelected']){
    const action=$(`#${id}`);if(action)action.disabled=adultCatalog.metadataRetrying||count===0;
  }
  const clear=$('#adultCatalogRetryClearSelection');
  if(clear)clear.disabled=adultCatalog.metadataRetrying||count===0;
  const selectVisible=$('#adultCatalogRetrySelectVisible');
  const visibleKeys=[...adultCatalog.metadataRetryVisibleKeys].filter(key=>adultCatalog.metadataRetryItems.has(key));
  const visibleSelected=visibleKeys.length>0&&visibleKeys.every(key=>adultCatalog.metadataRetrySelection.has(key));
  if(selectVisible){
    selectVisible.disabled=adultCatalog.metadataRetrying||visibleKeys.length===0;
    selectVisible.textContent=visibleSelected?'현재 페이지 선택 해제':'현재 페이지 선택';
    selectVisible.setAttribute?.('aria-pressed',String(visibleSelected));
    selectVisible.title=visibleSelected?'현재 페이지 항목만 선택에서 해제합니다. 다른 페이지 선택은 유지됩니다.':'현재 페이지의 재확인 대기 항목을 선택합니다.';
  }
  const filteredKeys=[...adultCatalog.metadataRetryFilteredKeys].filter(key=>adultCatalog.metadataRetryItems.has(key));
  const filteredSelected=filteredKeys.length>0&&filteredKeys.every(key=>adultCatalog.metadataRetrySelection.has(key));
  const selectFiltered=$('#adultCatalogRetrySelectFiltered');
  if(selectFiltered){
    selectFiltered.disabled=adultCatalog.metadataRetrying||filteredKeys.length===0;
    selectFiltered.textContent=filteredSelected?'검색 결과 전체 선택 해제':'검색 결과 전체 선택';
    selectFiltered.setAttribute?.('aria-pressed',String(filteredSelected));
    selectFiltered.title=filteredSelected?'현재 검색 결과 항목만 선택에서 해제합니다. 현재 검색에 포함되지 않은 선택은 유지됩니다.':'현재 검색 결과의 모든 재확인 대기 항목을 선택합니다. 다른 검색 결과 선택은 유지됩니다.';
  }
  const previous=$('#adultCatalogRetryPrevious');
  if(previous)previous.disabled=adultCatalog.metadataRetrying||adultCatalog.metadataRetryPage<=0;
  const next=$('#adultCatalogRetryNext');
  if(next)next.disabled=adultCatalog.metadataRetrying||adultCatalog.metadataRetryPage>=adultCatalog.metadataRetryPageCount-1;
  const paging=$('#adultCatalogRetryPaging');
  if(paging)paging.hidden=adultCatalog.metadataRetryPageCount<=1;
  const summary=$('#adultCatalogRetryQueueSummary');
  if(summary){
    const selected=[...adultCatalog.metadataRetrySelection].filter(key=>adultCatalog.metadataRetryItems.has(key)).length;
    const matchCount=adultCatalog.metadataRetryMatchCount;
    const pageSize=80,start=matchCount?adultCatalog.metadataRetryPage*pageSize+1:0;
    const end=Math.min(matchCount,adultCatalog.metadataRetryPage*pageSize+adultCatalog.metadataRetryVisibleKeys.size);
    const pageLabel=matchCount?`${adultCatalog.metadataRetryPage+1}/${adultCatalog.metadataRetryPageCount}페이지`:'0/0페이지';
    summary.textContent=`전체 대기 ${adultCatalog.metadataRetryItems.size}개 · 검색 결과 ${matchCount}개 · ${pageLabel} · ${start}–${end} 표시 · ${selected}개 선택`;
  }
  const pageStatus=$('#adultCatalogRetryPageStatus');
  if(pageStatus)pageStatus.textContent=adultCatalog.metadataRetryMatchCount?`${adultCatalog.metadataRetryPage+1} / ${adultCatalog.metadataRetryPageCount}페이지`:'0개 결과';
}

function toggleAdultCatalogRetryVisibleSelection(catalog=adultCatalog) {
  const keys=[...catalog.metadataRetryVisibleKeys].filter(key=>catalog.metadataRetryItems.has(key));
  if(!keys.length)return null;
  const selectVisible=!keys.every(key=>catalog.metadataRetrySelection.has(key));
  for(const key of keys){
    if(selectVisible)catalog.metadataRetrySelection.add(key);
    else catalog.metadataRetrySelection.delete(key);
  }
  return selectVisible;
}

function toggleAdultCatalogRetryFilteredSelection(catalog=adultCatalog) {
  const keys=[...catalog.metadataRetryFilteredKeys].filter(key=>catalog.metadataRetryItems.has(key));
  if(!keys.length)return null;
  const selectFiltered=!keys.every(key=>catalog.metadataRetrySelection.has(key));
  for(const key of keys){
    if(selectFiltered)catalog.metadataRetrySelection.add(key);
    else catalog.metadataRetrySelection.delete(key);
  }
  return selectFiltered;
}

function renderAdultCatalogRetryQueue(query='') {
  const panel=$('#adultCatalogRetryQueue');
  const count=$('#adultCatalogRetryQueueCount');
  const list=$('#adultCatalogRetryQueueList');
  const empty=$('#adultCatalogRetryQueueEmpty');
  if(query!==adultCatalog.metadataRetryFilter){adultCatalog.metadataRetryFilter=query;adultCatalog.metadataRetryPage=0;}
  const queuedEntries=[...adultCatalog.metadataRetryItems.entries()];
  const entries=filterAdultCatalogRetryEntries(queuedEntries,query);
  const pageSize=80,pageCount=Math.max(1,Math.ceil(entries.length/pageSize));
  adultCatalog.metadataRetryMatchCount=entries.length;
  adultCatalog.metadataRetryFilteredKeys=new Set(entries.map(([key])=>key));
  adultCatalog.metadataRetryPageCount=pageCount;
  adultCatalog.metadataRetryPage=Math.max(0,Math.min(pageCount-1,Number.isInteger(adultCatalog.metadataRetryPage)?adultCatalog.metadataRetryPage:0));
  const start=adultCatalog.metadataRetryPage*pageSize;
  const visible=entries.slice(start,start+pageSize);
  adultCatalog.metadataRetryVisibleKeys=new Set(visible.map(([key])=>key));
  panel?.classList?.toggle?.('hidden',adultCatalog.metadataRetryItems.size===0);
  if(panel)panel.hidden=adultCatalog.metadataRetryItems.size===0;
  if(count)count.textContent=`${adultCatalog.metadataRetryItems.size}개`;
  if(empty){
    const noMatches=adultCatalog.metadataRetryItems.size>0&&entries.length===0;
    empty.hidden=!noMatches;
    empty.textContent=noMatches?'현재 검색과 일치하는 재확인 대기 항목이 없습니다. 검색어를 바꿔 보세요.':'';
  }
  if(list&&typeof document!=='undefined'&&typeof list.replaceChildren==='function'){
    const rows=visible.map(([workKey,item])=>{
      const label=document.createElement('label');
      label.className='adult-catalog-retry-item';
      const checkbox=document.createElement('input');
      checkbox.type='checkbox';
      checkbox.checked=adultCatalog.metadataRetrySelection.has(workKey);
      checkbox.setAttribute('aria-label',`${adultCatalogRetryItemTitle(item)} 재확인 선택`);
      checkbox.addEventListener('change',()=>{
        if(checkbox.checked)adultCatalog.metadataRetrySelection.add(workKey);
        else adultCatalog.metadataRetrySelection.delete(workKey);
        updateAdultCatalogRetrySelectionControls();
      });
      const copy=document.createElement('span');
      copy.className='adult-catalog-retry-copy';
      const title=document.createElement('span');
      title.className='adult-catalog-retry-title';
      title.textContent=adultCatalogRetryItemTitle(item);
      const details=adultCatalogRetryTitleDetails(item);
      const subtitle=document.createElement('small');
      subtitle.className='adult-catalog-retry-title-details';
      subtitle.textContent=details.map(({label,value})=>`${label} · ${value}`).join('  /  ');
      subtitle.title=subtitle.textContent;
      subtitle.hidden=!subtitle.textContent;
      copy.title=[title.textContent,subtitle.textContent].filter(Boolean).join(' / ');
      checkbox.setAttribute('aria-label',`${copy.title} 재확인 선택`);
      copy.append(title,subtitle);
      label.append(checkbox,copy);
      return label;
    });
    list.replaceChildren(...rows);
  }
  updateAdultCatalogRetrySelectionControls();
}

const adultCatalogManualDecisionPageSize=80;
let adultCatalogManualDecisionPage=0;
let adultCatalogManualDecisionFilterKey='';

function toggleAdultCatalogManualDecisionScopeSelection(scope) {
  const entries=[...readAdultCatalogOverrides(store).values()];
  let scopedEntries=entries;
  if(scope!=='all'){
    scopedEntries=filterAdultCatalogManualDecisionEntries(entries,
      $('#adultCatalogManualSearch')?.value||'',
      $('#adultCatalogManualActionFilter')?.value||'all',
      $('#adultCatalogManualSort')?.value||'title-asc');
    if(scope==='page'){
      const pageCount=Math.max(1,Math.ceil(scopedEntries.length/adultCatalogManualDecisionPageSize));
      const page=Math.max(0,Math.min(pageCount-1,adultCatalogManualDecisionPage));
      scopedEntries=scopedEntries.slice(page*adultCatalogManualDecisionPageSize,(page+1)*adultCatalogManualDecisionPageSize);
    }else if(scope!=='results')return false;
  }
  const selection=adultCatalog.manualDecisionSelection||(adultCatalog.manualDecisionSelection=new Set());
  if(!scopedEntries.length)return false;
  const workKeys=scopedEntries.map(entry=>entry.workKey);
  const allScopeSelected=workKeys.every(workKey=>selection.has(workKey));
  if(allScopeSelected)for(const workKey of workKeys)selection.delete(workKey);
  else for(const workKey of workKeys)selection.add(workKey);
  renderAdultCatalogManualDecisions();
  return true;
}

function filterAdultCatalogManualDecisionEntries(entries,query='',action='all',sort='title-asc') {
  const normalizedQuery=normalizeSearchText(query),terms=normalizedQuery.split(' ').filter(Boolean);
  const matches=(Array.isArray(entries)?entries:[]).filter(entry=>{
    if(action!=='all'&&entry.action!==action)return false;
    if(!terms.length)return true;
    const item=entry.item||{},provider=item.provider||entry.workKey.split(':')[0],source=adultCatalogProviderLabels[provider]||provider;
    const searchable=normalizeSearchText([adultCatalogRetryItemTitle(item),source,provider,item.id,entry.workKey].filter(Boolean).join(' '));
    return terms.every(term=>searchable.includes(term));
  });
  const titleCompare=(a,b)=>adultCatalogRetryItemTitle(a.item||{}).localeCompare(adultCatalogRetryItemTitle(b.item||{}),'ko')||a.workKey.localeCompare(b.workKey);
  return matches.sort((a,b)=>{
    if(sort==='source'){
      const providerA=(a.item?.provider||a.workKey.split(':')[0]),providerB=(b.item?.provider||b.workKey.split(':')[0]);
      const sourceCompare=(adultCatalogProviderLabels[providerA]||providerA).localeCompare(adultCatalogProviderLabels[providerB]||providerB,'ko');
      if(sourceCompare)return sourceCompare;
    }
    const comparison=titleCompare(a,b);
    return sort==='title-desc'?-comparison:comparison;
  });
}

function updateAdultCatalogManualDecisionControls(entries,filteredEntries=entries,visibleEntries=filteredEntries) {
  const selection=adultCatalog.manualDecisionSelection||(adultCatalog.manualDecisionSelection=new Set());
  const available=new Set(entries.map(entry=>entry.workKey));
  for(const workKey of selection)if(!available.has(workKey))selection.delete(workKey);
  const allSelected=entries.length>0&&selection.size===entries.length;
  const pageSelected=visibleEntries.length>0&&visibleEntries.every(entry=>selection.has(entry.workKey));
  const resultsSelected=filteredEntries.length>0&&filteredEntries.every(entry=>selection.has(entry.workKey));
  const selectAll=$('#adultCatalogManualSelectAll');
  const selectPage=$('#adultCatalogManualSelectPage');
  const selectResults=$('#adultCatalogManualSelectResults');
  const clear=$('#adultCatalogManualClearSelection');
  const restore=$('#adultCatalogManualRestoreSelected');
  const count=$('#adultCatalogManualSelectionCount');
  if(selectAll){selectAll.textContent=allSelected?'전체 직접 설정 해제':'전체 직접 설정 선택';selectAll.disabled=!entries.length;selectAll.setAttribute('aria-pressed',String(allSelected));}
  if(selectPage){selectPage.textContent=pageSelected?'현재 페이지 선택 해제':'현재 페이지 선택';selectPage.disabled=!visibleEntries.length;selectPage.setAttribute('aria-pressed',String(pageSelected));}
  if(selectResults){selectResults.textContent=resultsSelected?'검색 결과 선택 해제':'검색 결과 선택';selectResults.disabled=!filteredEntries.length;selectResults.setAttribute('aria-pressed',String(resultsSelected));}
  if(clear)clear.disabled=!selection.size;
  if(restore)restore.disabled=!selection.size;
  if(count){const filteredSelected=filteredEntries.filter(entry=>selection.has(entry.workKey)).length;count.textContent=filteredSelected===selection.size?`${selection.size}개 선택`:`${selection.size}개 선택 · 현재 검색 결과 ${filteredSelected}개`;}
}

function renderAdultCatalogManualDecisions() {
  const panel=$('#adultCatalogManualDecisions'),list=$('#adultCatalogManualDecisionList');
  if(!panel||!list)return;
  const entries=[...readAdultCatalogOverrides(store).values()];
  const query=$('#adultCatalogManualSearch')?.value||'',action=$('#adultCatalogManualActionFilter')?.value||'all',sort=$('#adultCatalogManualSort')?.value||'title-asc';
  const filterKey=JSON.stringify([query,action,sort]);
  if(filterKey!==adultCatalogManualDecisionFilterKey){adultCatalogManualDecisionFilterKey=filterKey;adultCatalogManualDecisionPage=0;}
  const filtered=filterAdultCatalogManualDecisionEntries(entries,query,action,sort);
  const pageCount=Math.max(1,Math.ceil(filtered.length/adultCatalogManualDecisionPageSize));
  adultCatalogManualDecisionPage=Math.max(0,Math.min(pageCount-1,adultCatalogManualDecisionPage));
  const start=adultCatalogManualDecisionPage*adultCatalogManualDecisionPageSize,visible=filtered.slice(start,start+adultCatalogManualDecisionPageSize);
  const includeCount=entries.filter(entry=>entry.action==='include').length;
  const excludeCount=entries.length-includeCount;
  const count=$('#adultCatalogManualDecisionCount');
  if(count)count.textContent=entries.length?`직접 지정 ${includeCount} · 직접 제외 ${excludeCount}`:'0개';
  updateAdultCatalogManualDecisionControls(entries,filtered,visible);
  const visibleCount=$('#adultCatalogManualVisibleCount');
  if(visibleCount)visibleCount.textContent=filtered.length?`${start+1}–${start+visible.length} / ${filtered.length}개 표시`:'0개 표시';
  const empty=$('#adultCatalogManualEmpty');
  if(empty){empty.hidden=!entries.length||filtered.length>0;empty.textContent=entries.length?'검색과 상태 필터에 맞는 직접 설정이 없습니다.':'직접 설정된 작품이 없습니다.';}
  const paging=$('#adultCatalogManualPaging');
  if(paging)paging.hidden=filtered.length<=adultCatalogManualDecisionPageSize;
  const pageStatus=$('#adultCatalogManualPageStatus');
  if(pageStatus)pageStatus.textContent=filtered.length?`${adultCatalogManualDecisionPage+1} / ${pageCount}페이지`:'0개 결과';
  const previous=$('#adultCatalogManualPrevious');
  if(previous)previous.disabled=adultCatalogManualDecisionPage===0;
  const next=$('#adultCatalogManualNext');
  if(next)next.disabled=adultCatalogManualDecisionPage>=pageCount-1;
  const status=$('#adultCatalogManualDecisionStatus');
  if(!entries.length&&status&&!status.textContent.startsWith('직접 설정'))status.textContent='직접 설정된 작품이 없습니다. 작품 상세에서 직접 지정하거나 제외할 수 있습니다.';
  list.replaceChildren();
  for(const entry of visible){
    const item=entry.item||null,provider=item?.provider||entry.workKey.split(':')[0],source=adultCatalogProviderLabels[provider]||provider;
    const sourceId=item?.id||entry.workKey.slice(provider.length+1),title=item?adultCatalogRetryItemTitle(item):`이전 저장 항목 · ${entry.workKey}`;
    const row=document.createElement('li');row.className='adult-catalog-manual-row';row.dataset.workKey=entry.workKey;
    const copy=document.createElement('span');copy.className='adult-catalog-manual-copy';
    const heading=document.createElement('b');heading.className='adult-catalog-manual-title';heading.textContent=title;heading.title=title;
    const badge=document.createElement('span');badge.className=`adult-catalog-manual-state ${entry.action}`;badge.textContent=entry.action==='include'?'직접 지정':'직접 제외';
    const meta=document.createElement('small');meta.className='adult-catalog-manual-meta';
    const titleDetails=item?adultCatalogTitleDetails(item,title).map(({label,value})=>`${label} · ${value}`):[];
    meta.textContent=[source,`ID ${sourceId}`,item?.year,item?.type,...titleDetails].filter(Boolean).join(' / ');
    const selectLabel=document.createElement('label');selectLabel.className='adult-catalog-manual-select';
    const checkbox=document.createElement('input');checkbox.type='checkbox';checkbox.checked=adultCatalog.manualDecisionSelection.has(entry.workKey);
    checkbox.setAttribute('aria-label',`${title} ${entry.action==='include'?'직접 지정':'직접 제외'} 항목 선택`);
    checkbox.addEventListener('change',()=>{
      if(checkbox.checked)adultCatalog.manualDecisionSelection.add(entry.workKey);
      else adultCatalog.manualDecisionSelection.delete(entry.workKey);
      updateAdultCatalogManualDecisionControls(entries,filtered,visible);
    });
    selectLabel.append(checkbox);
    copy.append(heading,badge,meta);
    const restore=document.createElement('button');restore.type='button';restore.className='ghost adult-catalog-manual-restore';
    restore.dataset.workKey=entry.workKey;restore.textContent='자동 분류로 복원';restore.setAttribute('aria-label',`${title} ${entry.action==='include'?'직접 지정':'직접 제외'}을 자동 분류로 복원`);
    restore.addEventListener('click',()=>{
      const result=item?updateAdultCatalogDecision(item,'auto',{storage:store,catalog:adultCatalog,verifiedMetadata:readAdultCatalogMetadata()}):
        {ok:writeAdultCatalogOverride(store,entry.workKey,'auto')};
      if(!result.ok){if(status)status.textContent='직접 설정을 복원하지 못했습니다. 앱 저장 공간을 확인해 주세요.';return;}
      renderAdultCatalog();
      panel.open=true;
      panel.querySelector('summary')?.focus();
      if(status)status.textContent=`${title}의 직접 설정을 자동 분류로 복원했습니다. 기존 분류 기준은 바뀌지 않았습니다.`;
    });
    row.append(selectLabel,copy,restore);list.append(row);
  }
}

function toggleAdultCatalogManualDecisionSelection() {
  return toggleAdultCatalogManualDecisionScopeSelection('all');
}

function clearAdultCatalogManualDecisionSelection() {
  adultCatalog.manualDecisionSelection?.clear();
  renderAdultCatalogManualDecisions();
}

function restoreSelectedAdultCatalogManualDecisions() {
  const selection=adultCatalog.manualDecisionSelection||(adultCatalog.manualDecisionSelection=new Set());
  const result=restoreAdultCatalogManualDecisions([...selection],{storage:store,catalog:adultCatalog,verifiedMetadata:readAdultCatalogMetadata()});
  const panel=$('#adultCatalogManualDecisions'),status=$('#adultCatalogManualDecisionStatus');
  if(!result.ok){if(status)status.textContent='선택 항목을 복원하지 못했습니다. 저장 공간을 확인해 주세요. 기존 선택과 분류는 유지했습니다.';return result;}
  selection.clear();
  renderAdultCatalog();
  if(panel){panel.open=true;panel.querySelector('summary')?.focus();}
  if(status)status.textContent=result.restored?`${result.restored}개 선택 항목을 자동 분류로 복원했습니다. 기존 분류 기준은 바뀌지 않았습니다.`:'복원할 직접 설정이 없습니다.';
  return result;
}

function applySelectedAdultCatalogRetryDecision(action) {
  const result=applyAdultCatalogRetryDecisions([...adultCatalog.metadataRetrySelection],action,
    {storage:store,catalog:adultCatalog,verifiedMetadata:readAdultCatalogMetadata()});
  const panel=$('#adultCatalogManualDecisions'),status=$('#adultCatalogManualDecisionStatus');
  if(!result.ok){
    if(panel)panel.open=true;
    if(status)status.textContent=result.reason==='unsafe-source-route'
      ?'공급원 작품 주소를 확인할 수 없어 선택 항목을 저장하지 않았습니다. 다른 항목은 변경되지 않았습니다.'
      :'직접 분류를 저장하지 못했습니다. 저장 공간을 확인해 주세요. 선택과 대기 항목은 유지했습니다.';
    return result;
  }
  if(!result.updated)return result;
  renderAdultCatalog();
  if(panel)panel.open=true;
  if(status)status.textContent=result.queuePersisted
    ?`${result.updated}개 선택 작품을 ${action==='include'?'야애니로 직접 지정':'야애니에서 직접 제외'}했습니다. 저장된 직접 결정이 자동 분류보다 우선합니다.`
    :`${result.updated}개 직접 결정은 저장했지만 재확인 대기열 정리가 저장되지 않았습니다. 다시 시작하면 직접 결정이 우선되어 해당 항목을 자동 재요청하지 않습니다.`;
  return result;
}

function adultCatalogItemYear(item) {
  for(const value of [item?.year,item?.season_year,item?.seasonYear,item?.startDate?.year]){
    const match=String(value??'').match(/(?:19|20)\d{2}/);
    if(match)return match[0];
  }
  return '';
}

function adultCatalogItemFormat(item,normalize=normalizeSearchText) {
  const value=[item?.format,item?.type,item?.category].find(entry=>typeof entry==='string'&&entry.trim())||'';
  const label=String(value).normalize('NFKC').replace(/[_-]+/g,' ').replace(/\s+/g,' ').trim();
  return {value:normalize(label),label};
}

function adultCatalogFacetOptions(sourceItems,labels=adultCatalogProviderLabels,normalize=normalizeSearchText) {
  const providers=new Map(),years=new Set(),formats=new Map();
  for(const item of sourceItems){
    const provider=typeof item?.provider==='string'&&Object.hasOwn(labels,item.provider)?item.provider:'';
    if(provider)providers.set(provider,labels[provider]);
    const year=adultCatalogItemYear(item);if(year)years.add(year);
    const format=adultCatalogItemFormat(item,normalize);if(format.value)formats.set(format.value,format.label);
  }
  return {
    providers:[...providers].sort((a,b)=>a[1].localeCompare(b[1],'ko')).map(([value,label])=>({value,label})),
    years:[...years].sort((a,b)=>Number(b)-Number(a)),
    formats:[...formats].sort((a,b)=>a[1].localeCompare(b[1],'ko')).map(([value,label])=>({value,label}))
  };
}

function filterAdultCatalogItems(sourceItems,query,normalize=normalizeSearchText,filters={}) {
  const activeFilters=Boolean(filters.provider||filters.year||filters.format||filters.status);
  if(!query&&!activeFilters)return sourceItems;
  const cache=filterAdultCatalogItems.searchTermCache||(filterAdultCatalogItems.searchTermCache=new WeakMap());
  return sourceItems.filter(item=>{
    if(!item||typeof item!=='object')return false;
    if(filters.provider&&item.provider!==filters.provider)return false;
    if(filters.year&&adultCatalogItemYear(item)!==String(filters.year))return false;
    if(filters.format&&adultCatalogItemFormat(item,normalize).value!==filters.format)return false;
    if(filters.status&&((item.adultCatalogManual===true?'manual':'automatic')!==filters.status))return false;
    if(!query)return true;
    const displayTitle=titleOf(item),synonyms=Array.isArray(item.synonyms)?item.synonyms:[];
    let cached=cache.get(item);
    let unchanged=Boolean(cached&&cached.normalize===normalize&&cached.displayTitle===displayTitle&&cached.title===item.title&&cached.titleEnglish===item.title_english&&cached.titleJapanese===item.title_japanese&&cached.titleNative===item.title_native&&cached.titleOriginal===item.title_original&&cached.romaji===item.romaji&&cached.synonymCount===synonyms.length&&cached.metadataProvider===item.provider&&cached.metadataId===item.id&&cached.metadataYear===item.year&&cached.metadataSeasonYear===item.season_year&&cached.metadataSeasonYearCamel===item.seasonYear&&cached.metadataStartYear===item.startDate?.year&&cached.metadataType===item.type&&cached.metadataFormat===item.format&&cached.metadataCategory===item.category&&cached.metadataSeason===item.season&&cached.metadataPart===item.part&&cached.metadataSeasonNumber===item.seasonNumber);
    if(unchanged)for(let index=0;index<synonyms.length;index++)if(cached.synonyms[index]!==synonyms[index]){unchanged=false;break;}
    if(!unchanged){
      const values=[displayTitle,item.title,item.title_english,item.title_japanese,item.title_native,item.title_original,item.romaji,...synonyms,...adultCatalogSearchMetadataValues(item)];
      const terms=[...new Set(values.map(value=>normalize(value)).filter(Boolean))];
      cached={normalize,displayTitle,title:item.title,titleEnglish:item.title_english,titleJapanese:item.title_japanese,titleNative:item.title_native,titleOriginal:item.title_original,romaji:item.romaji,synonymCount:synonyms.length,synonyms:synonyms.slice(),metadataProvider:item.provider,metadataId:item.id,metadataYear:item.year,metadataSeasonYear:item.season_year,metadataSeasonYearCamel:item.seasonYear,metadataStartYear:item.startDate?.year,metadataType:item.type,metadataFormat:item.format,metadataCategory:item.category,metadataSeason:item.season,metadataPart:item.part,metadataSeasonNumber:item.seasonNumber,terms};
      cache.set(item,cached);
    }
    return cached.terms.some(title=>title.includes(query));
  });
}

function renderAdultCatalog() {
  const query=normalizeSearchText($('#adultCatalogSearch').value);
  const filters={provider:$('#adultCatalogProviderFilter')?.value||'',year:$('#adultCatalogYearFilter')?.value||'',format:$('#adultCatalogFormatFilter')?.value||'',status:$('#adultCatalogStatusFilter')?.value||''};
  const filterKey=JSON.stringify({query,...filters});
  if(filterKey!==adultCatalog.displayFilterKey){adultCatalog.displayFilterKey=filterKey;adultCatalog.displayFilter=query;adultCatalog.displayPage=0;}
  const sort=$('#adultCatalogSort').value;
  const sourceItems=[...adultCatalog.items.values()];
  const revision=Number(adultCatalog.renderRevision)||0;
  if(!adultCatalog.filterFacetCache||adultCatalog.filterFacetCache.revision!==revision){
    adultCatalog.filterFacetCache={revision,values:adultCatalogFacetOptions(sourceItems)};
  }
  const facets=adultCatalog.filterFacetCache.values;
  renderAdultCatalogFilterOptions(facets,filters);
  const items=adultCatalogDisplayItems(adultCatalog,sourceItems,query,filters,sort);
  const pageSize=adultCatalog.displayPageSize;
  adultCatalog.displayPageCount=Math.max(1,Math.ceil(items.length/pageSize));
  adultCatalog.displayPage=Math.max(0,Math.min(adultCatalog.displayPageCount-1,Number.isInteger(adultCatalog.displayPage)?adultCatalog.displayPage:0));
  const pageStart=adultCatalog.displayPage*pageSize;
  const pageItems=items.slice(pageStart,pageStart+pageSize);
  renderAdultCatalogCards(pageItems);
  const catalogPaging=$('#adultCatalogPaging');
  const catalogPrevious=$('#adultCatalogPrevious');
  const catalogNext=$('#adultCatalogNext');
  const catalogPageStatus=$('#adultCatalogPageStatus');
  if(catalogPaging)catalogPaging.hidden=adultCatalog.displayPageCount<=1;
  if(catalogPrevious)catalogPrevious.disabled=adultCatalog.loading||adultCatalog.metadataRetrying||adultCatalog.displayPage<=0;
  if(catalogNext)catalogNext.disabled=adultCatalog.loading||adultCatalog.metadataRetrying||adultCatalog.displayPage>=adultCatalog.displayPageCount-1;
  if(catalogPageStatus){
    const start=items.length?pageStart+1:0,end=Math.min(items.length,pageStart+pageItems.length);
    catalogPageStatus.textContent=items.length?`${adultCatalog.displayPage+1} / ${adultCatalog.displayPageCount}페이지 · ${start}–${end} / ${items.length}개`:'0개 결과';
  }
  const manualCount=items.filter(item=>item.adultCatalogManual).length,automaticCount=items.length-manualCount;
  const activeFilterCount=Object.values(filters).filter(Boolean).length;
  const activeCriteriaCount=activeFilterCount+(query?1:0);
  const filterSummary=$('#adultCatalogFilterSummary');
  if(filterSummary)filterSummary.textContent=`${activeCriteriaCount?`${activeCriteriaCount}개 검색·필터 조건 · `:''}불러온 작품 ${sourceItems.length}개 · 검색 결과 ${items.length}개 · 자동 ${automaticCount} · 직접 지정 ${manualCount}`;
  const clearFilters=$('#adultCatalogClearFilters');
  if(clearFilters)clearFilters.disabled=!activeCriteriaCount;
  renderAdultCatalogActiveFilters(query,filters);
  const allDiagnostics=sanitizeAdultCatalogMetadataDiagnostics([...adultCatalog.metadataDiagnostics,...adultCatalog.metadataRetryDiagnostics]);
  const diagnosticText=adultCatalogDiagnosticText(allDiagnostics);
  const autoMetadataLookup=window.DinoPatchSettings?.get('patch02.autoMetadataLookup')!==false;
  const metadataNotice=[adultCatalog.metadataRetryItems.size?`분류 정보 재확인 필요 ${adultCatalog.metadataRetryItems.size}개`:'',
    adultCatalog.metadataRetryOmittedCount?`저장 한도 밖 미저장 ${adultCatalog.metadataRetryOmittedCount}개`:'',
    adultCatalog.metadataRetryExpiredCount?`오래된 재확인 항목 ${adultCatalog.metadataRetryExpiredCount}개 제외`:'',
    adultCatalog.metadataRetryPersistenceFailed?'재확인 목록 저장 실패 · 현재 실행 중에만 유지':'',
    autoMetadataLookup?'':'자동 조회 꺼짐 · 저장된 결과와 수동 재확인은 유지',diagnosticText].filter(Boolean).join(' · ');
  const status=$('#adultCatalogStatus');
  const busy=adultCatalog.loading||adultCatalog.metadataRetrying;
  const hasDisplayFilter=Boolean(query||activeFilterCount);
  status.setAttribute?.('aria-busy',String(busy));
  status.textContent=adultCatalog.loading?'RE:Anime 목록을 확인하는 중…':
    adultCatalog.error?manualCount?`RE:Anime 목록을 불러오지 못했습니다. 직접 지정한 작품 ${manualCount}개만 표시 중입니다.`:'목록을 불러오지 못했습니다. 다시 시도해 주세요.':
    items.length?`작품 ${items.length}개 · 자동 ${automaticCount} · 직접 지정 ${manualCount}${metadataNotice?` · ${metadataNotice}`:''}`:
    hasDisplayFilter?`현재 검색 및 필터와 일치하는 작품이 없습니다. 필터를 바꾸거나 초기화해 보세요.${metadataNotice?` · ${metadataNotice}`:''}`:adultCatalog.metadataUnavailable||diagnosticText?`분류 메타데이터를 확인하지 못했습니다. 자동 분류는 보류됩니다.${metadataNotice?` · ${metadataNotice}`:''}`:'확인된 작품이 없습니다. 다른 공급원 작품은 상세 화면에서 직접 지정할 수 있습니다.';
  if(adultCatalog.metadataRetrying){
    const total=Math.max(0,Number(adultCatalog.metadataRetryTotal)||0);
    const completed=Math.min(total,Math.max(0,Number(adultCatalog.metadataRetryCompleted)||0));
    status.textContent=`분류 정보 재확인 요청 ${completed}/${total}개 · 미완료 항목은 대기열에 보관합니다.`;
  }
  if(status.dataset)status.dataset.state=adultCatalog.loading?'loading':adultCatalog.metadataRetrying?'progress':adultCatalog.error?'error':metadataNotice||adultCatalog.metadataUnavailable?'warning':items.length?'ready':hasDisplayFilter?'empty':'idle';
  const progress=$('#adultCatalogProgress');
  if(progress){
    const total=Math.max(0,Number(adultCatalog.metadataRetryTotal)||0);
    const completed=Math.min(total,Math.max(0,Number(adultCatalog.metadataRetryCompleted)||0));
    progress.max=Math.max(1,total);
    progress.value=completed;
    progress.setAttribute?.('aria-valuetext',total?`${completed} / ${total}`:'');
    progress.classList?.toggle?.('hidden',!adultCatalog.metadataRetrying||!total);
  }
  const more=$('#adultCatalogMore');
  more.disabled=adultCatalog.loading||adultCatalog.metadataRetrying||adultCatalog.done;
  more.textContent=adultCatalog.error?'다시 시도':'더 불러오기';
  more.classList.toggle('hidden',adultCatalog.done);
  const retry=$('#adultCatalogMetadataRetry');
  if(retry){
    retry.disabled=adultCatalog.loading||adultCatalog.metadataRetrying;
    retry.textContent=adultCatalog.metadataRetrying?'분류 확인 중…':'대기 항목 모두 재확인';
    retry.classList.toggle('hidden',adultCatalog.metadataRetryItems.size===0);
  }
  renderAdultCatalogRetryQueue(query);
  renderAdultCatalogManualDecisions();
}

function adultCatalogActiveFilterEntries(query,filters={},labels={}){
  const entries=[];
  if(query)entries.push({key:'query',controlId:'adultCatalogSearch',label:`검색: ${labels.query||query}`});
  for(const key of ['provider','year','format','status']){
    if(!filters[key])continue;
    const controlId={provider:'adultCatalogProviderFilter',year:'adultCatalogYearFilter',format:'adultCatalogFormatFilter',status:'adultCatalogStatusFilter'}[key];
    entries.push({key,controlId,label:`${({provider:'공급원',year:'연도',format:'형식',status:'분류'})[key]}: ${labels[key]||filters[key]}`});
  }
  return entries;
}

function renderAdultCatalogActiveFilters(query,filters){
  const container=$('#adultCatalogActiveFilters');
  if(!container)return;
  const labels={query:$('#adultCatalogSearch')?.value?.trim()||query};
  for(const key of ['provider','year','format','status']){
    const control=$(`#${({provider:'adultCatalogProviderFilter',year:'adultCatalogYearFilter',format:'adultCatalogFormatFilter',status:'adultCatalogStatusFilter'})[key]}`);
    labels[key]=control?.selectedOptions?.[0]?.textContent?.trim()||control?.value||filters[key];
  }
  const entries=adultCatalogActiveFilterEntries(query,filters,labels);
  container.hidden=entries.length===0;
  const signature=JSON.stringify(entries.map(entry=>[entry.key,entry.controlId,entry.label]));
  if(container.dataset?.renderSignature===signature)return;
  container.replaceChildren(...entries.map(entry=>{
    const button=document.createElement('button');
    button.type='button';
    button.className='adult-catalog-filter-chip';
    button.dataset.filterKey=entry.key;
    button.textContent=`${entry.label} ×`;
    button.setAttribute('aria-label',`검색 조건 해제: ${entry.label}`);
    button.title='이 검색 조건만 해제합니다.';
    button.addEventListener('click',()=>{
      const restoreFocus=document.activeElement===button,index=entries.findIndex(item=>item.key===entry.key),remaining=entries.filter(item=>item.key!==entry.key),focusEntry=remaining[index]||remaining[index-1]||null;
      const control=$(`#${entry.controlId}`);
      if(control)control.value='';
      adultCatalog.displayPage=0;
      renderAdultCatalog();
      if(restoreFocus){
        const chips=Array.from(container.querySelectorAll?.('.adult-catalog-filter-chip')||container.children||[]),nextChip=focusEntry&&chips.find(item=>item.dataset?.filterKey===focusEntry.key);
        (nextChip||$(`#${focusEntry?.controlId||entry.controlId}`))?.focus?.();
      }
    });
    return button;
  }));
  if(container.dataset)container.dataset.renderSignature=signature;
}

function renderAdultCatalogFilterOptions(facets,selected={}) {
  const fields=[
    ['adultCatalogProviderFilter','공급원 전체',facets.providers],
    ['adultCatalogYearFilter','연도 전체',facets.years.map(value=>({value,label:value}))],
    ['adultCatalogFormatFilter','형식 전체',facets.formats],
    ['adultCatalogStatusFilter','분류 상태 전체',[{value:'automatic',label:'자동 분류'},{value:'manual',label:'직접 지정'}]]
  ];
  for(const [id,allLabel,values] of fields){
    const control=$(`#${id}`);if(!control)continue;
    const current=selected[id==='adultCatalogProviderFilter'?'provider':id==='adultCatalogYearFilter'?'year':id==='adultCatalogFormatFilter'?'format':'status']||'';
    const rows=[{value:'',label:allLabel},...values];
    if(current&&!rows.some(row=>row.value===current))rows.push({value:current,label:current});
    const signature=JSON.stringify(rows);
    if(control.dataset.optionsSignature!==signature){
      const options=rows.map(row=>{const option=document.createElement('option');option.value=row.value;option.textContent=row.label;return option;});
      control.replaceChildren(...options);
      control.dataset.optionsSignature=signature;
    }
    control.value=current;
  }
}

function sortAdultCatalogItems(items,sort) {
  if(sort==='title')return items.sort((a,b)=>titleOf(a).localeCompare(titleOf(b),'ko'));
  if(sort==='score')return items.sort((a,b)=>(Number(b.score)||0)-(Number(a.score)||0));
  if(sort==='year'){
    const yearOf=item=>{
      const year=adultCatalogItemYear(item);
      return year?Number(year):null;
    };
    return items.sort((a,b)=>{
      const aYear=yearOf(a),bYear=yearOf(b);
      if(aYear==null)return bYear==null?titleOf(a).localeCompare(titleOf(b),'ko'):1;
      if(bYear==null)return -1;
      return bYear-aYear||titleOf(a).localeCompare(titleOf(b),'ko');
    });
  }
  return items;
}

async function loadAdultCatalogPage() {
  if(adultCatalog.loading||adultCatalog.metadataRetrying||adultCatalog.done)return;
  const request=++adultCatalog.request;
  adultCatalog.loading=true;
  adultCatalog.started=true;
  adultCatalog.error=false;
  if(adultCatalog.offset===0)hydrateAdultCatalogManualEntriesForPage();
  const previousRetryCount=adultCatalog.metadataRetryItems.size;
  renderAdultCatalog();
  try{
    const page=await window.lilac.providerCatalog('reanime','',adultCatalog.offset);
    if(request!==adultCatalog.request)return;
    if(!Array.isArray(page?.data))throw new Error('Invalid catalog page');
    const autoMetadataLookup=window.DinoPatchSettings?.get('patch02.autoMetadataLookup')!==false;
    const initialVerifiedMetadata=readAdultCatalogMetadata();
    const manualOverrides=readAdultCatalogOverrides(store);
    const lookupItems=page.data.filter(item=>adultCatalogMetadataNeedsLookup(item,{
      verifiedMetadata:initialVerifiedMetadata,
      manual:manualOverrides.get(adultCatalogIdentity(item)?.workKey)
    }));
    let metadataResult={available:true,records:[],diagnostics:[],retryWorkKeys:[]};
    if(autoMetadataLookup&&lookupItems.length){
      try{
        metadataResult=typeof window.lilac.adultCatalogMetadata==='function'
          ?await window.lilac.adultCatalogMetadata(lookupItems):{available:false,records:[],diagnostics:[{code:'HTTP_REQUEST_FAILED',count:1}]};
      }catch(error){
        const failedCount=Math.max(1,lookupItems.length);
        const rateLimit=normalizedAdultCatalogRateLimit(error,failedCount);
        const reportedCode=typeof error?.code==='string'?error.code.toUpperCase():'';
        const code=ADULT_CATALOG_METADATA_DIAGNOSTIC_CODES.has(reportedCode)?reportedCode:'NETWORK_ERROR';
        const rawStatus=Number(error?.httpStatus??error?.status??error?.statusCode);
        metadataResult={available:false,records:[],diagnostics:[rateLimit||{
          code,count:failedCount,phase:'request',
          ...(Number.isInteger(rawStatus)&&rawStatus>=100&&rawStatus<=599?{httpStatus:rawStatus}:{})
        }]};
      }
    }
    if(request!==adultCatalog.request)return;
    if(autoMetadataLookup&&window.DinoPatchSettings?.get('patch02.autoMetadataLookup')!==false&&lookupItems.length){
      adultCatalog.metadataDiagnostics=sanitizeAdultCatalogMetadataDiagnostics(metadataResult?.diagnostics);
      if(metadataResult?.available===true){
        cacheAdultCatalogMetadata(metadataResult.records,{revalidated:metadataResult.revalidated});
        if(Array.isArray(metadataResult.retryWorkKeys))rememberAdultCatalogMetadataRetryItems(lookupItems,metadataResult.retryWorkKeys);
      }else rememberAdultCatalogMetadataRetryItems(lookupItems,
        Array.isArray(metadataResult?.retryWorkKeys)?metadataResult.retryWorkKeys:null);
      const retryKeys=new Set(Array.isArray(metadataResult?.retryWorkKeys)?metadataResult.retryWorkKeys:[]);
      if(metadataResult?.available===true){
        for(const item of lookupItems){
          const identity=adultCatalogIdentity(item);
          if(identity?.workKey&&!retryKeys.has(identity.workKey)){
            adultCatalog.metadataRetryItems.delete(identity.workKey);
            adultCatalog.metadataRetrySavedAt.delete(identity.workKey);
          }
        }
      }
      if(adultCatalog.metadataRetryItems.size===0)adultCatalog.metadataRetryDiagnostics=[];
      else if(adultCatalog.metadataDiagnostics.length){
        const diagnostics=previousRetryCount===0?[]:adultCatalog.metadataRetryDiagnostics;
        adultCatalog.metadataRetryDiagnostics=sanitizeAdultCatalogMetadataDiagnostics([...diagnostics,...adultCatalog.metadataDiagnostics]);
      }
      persistAdultCatalogMetadataRetryState();
    }else if(autoMetadataLookup&&window.DinoPatchSettings?.get('patch02.autoMetadataLookup')!==false){
      adultCatalog.metadataDiagnostics=[];
    }
    const verifiedMetadata=readAdultCatalogMetadata();
    let newIds=0;
    for(const item of page.data){
      const identity=adultCatalogIdentity(item);
      if(identity?.provider==='reanime'&&!adultCatalog.seen.has(identity.workKey)){
        adultCatalog.seen.add(identity.workKey);
        newIds++;
      }
    }
    classifyAdultCatalogItems(page.data,verifiedMetadata);
    adultCatalog.offset+=page.data.length;
    adultCatalog.done=!newIds||Boolean(page.done)||(Number(page.total)>0&&adultCatalog.offset>=Number(page.total));
  }catch{
    if(request===adultCatalog.request)adultCatalog.error=true;
  }finally{
    if(request===adultCatalog.request){
      adultCatalog.loading=false;
      renderAdultCatalog();
    }
  }
}

function adultCatalogDisplayItems(catalog, sourceItems, query, filters, sort) {
  const key=JSON.stringify([
    Number(catalog.renderRevision)||0,
    query,
    filters.provider||'',filters.year||'',filters.format||'',filters.status||'',
    sort
  ]);
  if(catalog.displayItemsCache?.key===key)return catalog.displayItemsCache.items;
  const items=filterAdultCatalogItems(sourceItems,query,normalizeSearchText,filters);
  sortAdultCatalogItems(items,sort);
  catalog.displayItemsCache={key,items};
  return items;
}

function rememberAdultCatalogMetadataRetryItems(items, workKeys=null, {storage=store,catalog=adultCatalog,now=Date.now()}={}) {
  const retryKeys=Array.isArray(workKeys)?new Set(workKeys):null;
  for(const item of items){
    const identity=adultCatalogIdentity(item);
    if(identity?.provider==='reanime'&&identity.workKey&&(!retryKeys||retryKeys.has(identity.workKey))){
      const snapshot=adultCatalogMetadataRetrySnapshot(item);
      if(!snapshot)continue;
      catalog.metadataRetryItems.set(identity.workKey,snapshot);
      if(!catalog.metadataRetrySavedAt.has(identity.workKey))catalog.metadataRetrySavedAt.set(identity.workKey,now);
    }
  }
  catalog.metadataUnavailable=catalog.metadataRetryItems.size>0;
  persistAdultCatalogMetadataRetryState({storage,catalog,now});
}

function classifyAdultCatalogItems(items, verifiedMetadata) {
  const overrides=readAdultCatalogOverrides(store);
  for(const item of items){
    const identity=adultCatalogIdentity(item);
    const classification=classifyAdultCatalogItem(item,{
      verifiedMetadata,manual:overrides.get(identity?.workKey)
    });
    if(classification.workKey){
      adultCatalog.classifications.set(classification.workKey,classification);
      if(classification.status==='CONFIRMED_HENTAI')setAdultCatalogCardItem(adultCatalog,classification.workKey,{...item,adultCatalogManual:classification.manual==='include'});
      else deleteAdultCatalogCardItem(adultCatalog,classification.workKey);
    }
  }
}

function adultCatalogRateLimitEntry(value) {
  const diagnostics=Array.isArray(value?.diagnostics)?value.diagnostics:[];
  return [...diagnostics,value].find(entry=>
    String(entry?.code||'').toUpperCase()==='HTTP_429'||
    Number(entry?.httpStatus??entry?.status??entry?.statusCode)===429) || null;
}

function normalizedAdultCatalogRateLimit(value, requested) {
  const entry=adultCatalogRateLimitEntry(value);
  if(!entry)return null;
  const reportedCount=Number(entry.count);
  const reportedRequested=Number(entry.requested);
  return {
    code:'HTTP_429',
    count:Number.isFinite(reportedCount)&&reportedCount>0?Math.min(requested,reportedCount):requested,
    requested:Number.isFinite(reportedRequested)&&reportedRequested>0?Math.min(requested,reportedRequested):requested,
    phase:'request',httpStatus:429
  };
}

async function retryAdultCatalogMetadata(workKeys=null) {
  if(adultCatalog.loading||adultCatalog.metadataRetrying||!adultCatalog.metadataRetryItems.size)return;
  const selectedKeys=workKeys===null?null:new Set(workKeys);
  const requestItems=[...adultCatalog.metadataRetryItems.entries()]
    .filter(([workKey])=>selectedKeys===null||selectedKeys.has(workKey))
    .map(([,item])=>item);
  if(!requestItems.length)return;
  const diagnostics=[];
  adultCatalog.metadataRetrying=true;
  adultCatalog.metadataRetryTotal=requestItems.length;
  adultCatalog.metadataRetryCompleted=0;
  renderAdultCatalog();
  try{
    // Keep renderer retries within the main-process adapter's MAX_CATALOG_ITEMS contract.
    for(let offset=0;offset<requestItems.length;offset+=36){
      const batch=requestItems.slice(offset,offset+36);
      let metadataResult;
      try{
        metadataResult=typeof window.lilac.adultCatalogMetadata==='function'
          ?await window.lilac.adultCatalogMetadata(batch):{available:false,records:[],diagnostics:[{code:'HTTP_REQUEST_FAILED',count:1}]};
      }catch(error){
        adultCatalog.metadataRetryCompleted=Math.min(requestItems.length,offset+batch.length);
        const status=$('#adultCatalogStatus');
        if(status){status.setAttribute?.('aria-busy','true');if(status.dataset)status.dataset.state='progress';status.textContent=`분류 정보 재확인 요청 ${adultCatalog.metadataRetryCompleted}/${adultCatalog.metadataRetryTotal}개 · 미완료 항목은 대기열에 보관합니다.`;}
        const progress=$('#adultCatalogProgress');if(progress){progress.value=Math.min(adultCatalog.metadataRetryTotal,adultCatalog.metadataRetryCompleted);progress.setAttribute?.('aria-valuetext',`${adultCatalog.metadataRetryCompleted} / ${adultCatalog.metadataRetryTotal}`)}
        const rateLimit=normalizedAdultCatalogRateLimit(error,batch.length);
        if(rateLimit){diagnostics.push(rateLimit);break;}
        diagnostics.push({code:'NETWORK_ERROR',count:batch.length});
        continue;
      }
      adultCatalog.metadataRetryCompleted=Math.min(requestItems.length,offset+batch.length);
      const status=$('#adultCatalogStatus');
      if(status){status.setAttribute?.('aria-busy','true');if(status.dataset)status.dataset.state='progress';status.textContent=`분류 정보 재확인 요청 ${adultCatalog.metadataRetryCompleted}/${adultCatalog.metadataRetryTotal}개 · 미완료 항목은 대기열에 보관합니다.`;}
      const progress=$('#adultCatalogProgress');if(progress){progress.value=Math.min(adultCatalog.metadataRetryTotal,adultCatalog.metadataRetryCompleted);progress.setAttribute?.('aria-valuetext',`${adultCatalog.metadataRetryCompleted} / ${adultCatalog.metadataRetryTotal}`)}
      const rateLimit=normalizedAdultCatalogRateLimit(metadataResult,batch.length);
      if(metadataResult?.available!==true){
        if(Array.isArray(metadataResult?.diagnostics)){
          diagnostics.push(...metadataResult.diagnostics.filter(entry=>!adultCatalogRateLimitEntry(entry)));
          if(rateLimit)diagnostics.push(rateLimit);
        }else if(rateLimit)diagnostics.push(rateLimit);
        else diagnostics.push({code:'NETWORK_ERROR',count:batch.length});
        if(rateLimit)break;
        continue;
      }
      cacheAdultCatalogMetadata(metadataResult.records,{revalidated:metadataResult.revalidated});
      if(Array.isArray(metadataResult?.diagnostics)){
        diagnostics.push(...metadataResult.diagnostics.filter(entry=>!adultCatalogRateLimitEntry(entry)));
        if(rateLimit)diagnostics.push(rateLimit);
      }else if(rateLimit)diagnostics.push(rateLimit);
      const retryKeys=Array.isArray(metadataResult.retryWorkKeys)?new Set(metadataResult.retryWorkKeys):null;
      const completedBatch=retryKeys?batch.filter(item=>{
        const identity=adultCatalogIdentity(item);
        return !identity?.workKey||!retryKeys.has(identity.workKey);
      }):rateLimit?[]:batch;
      classifyAdultCatalogItems(completedBatch,readAdultCatalogMetadata());
      for(const item of completedBatch){
        const identity=adultCatalogIdentity(item);
        if(identity?.workKey&&adultCatalog.metadataRetryItems.get(identity.workKey)===item){
          adultCatalog.metadataRetryItems.delete(identity.workKey);
          adultCatalog.metadataRetrySavedAt.delete(identity.workKey);
        }
      }
      if(rateLimit)break;
    }
    adultCatalog.metadataUnavailable=adultCatalog.metadataRetryItems.size>0;
    adultCatalog.metadataDiagnostics=diagnostics;
    adultCatalog.metadataRetryDiagnostics=sanitizeAdultCatalogMetadataDiagnostics(diagnostics);
  }catch{
    // Keep failed work in the queue so a later explicit retry does not refetch catalog pages.
    adultCatalog.metadataDiagnostics=[{code:'NETWORK_ERROR',count:requestItems.length}];
    adultCatalog.metadataRetryDiagnostics=sanitizeAdultCatalogMetadataDiagnostics(adultCatalog.metadataDiagnostics);
  }finally{
    persistAdultCatalogMetadataRetryState();
    adultCatalog.metadataRetrying=false;
    adultCatalog.metadataRetryTotal=0;
    adultCatalog.metadataRetryCompleted=0;
    renderAdultCatalog();
    if(dinoSettingsRuntimeState.autoRefreshAfterManualRetry){
      dinoSettingsRuntimeState.autoRefreshAfterManualRetry=false;
      refreshAdultCatalogForDinoSettings();
    }
  }
}

$('#adultCatalogMore').onclick=loadAdultCatalogPage;
$('#adultCatalogMetadataRetry').onclick=retryAdultCatalogMetadata;
$('#adultCatalogPrevious').onclick=()=>{
  adultCatalog.displayPage=Math.max(0,adultCatalog.displayPage-1);
  renderAdultCatalog();
};
$('#adultCatalogNext').onclick=()=>{
  adultCatalog.displayPage=Math.min(adultCatalog.displayPageCount-1,adultCatalog.displayPage+1);
  renderAdultCatalog();
};
$('#adultCatalogRetrySelectVisible').onclick=()=>{
  toggleAdultCatalogRetryVisibleSelection();
  updateAdultCatalogRetrySelectionControls();
  renderAdultCatalogRetryQueue(normalizeSearchText($('#adultCatalogSearch').value));
};
$('#adultCatalogRetrySelectFiltered').onclick=()=>{
  toggleAdultCatalogRetryFilteredSelection();
  updateAdultCatalogRetrySelectionControls();
  renderAdultCatalogRetryQueue(normalizeSearchText($('#adultCatalogSearch').value));
};
$('#adultCatalogRetryClearSelection').onclick=()=>{
  adultCatalog.metadataRetrySelection.clear();
  updateAdultCatalogRetrySelectionControls();
  renderAdultCatalogRetryQueue(normalizeSearchText($('#adultCatalogSearch').value));
};
$('#adultCatalogRetryPrevious').onclick=()=>{
  adultCatalog.metadataRetryPage=Math.max(0,adultCatalog.metadataRetryPage-1);
  renderAdultCatalogRetryQueue(normalizeSearchText($('#adultCatalogSearch').value));
};
$('#adultCatalogRetryNext').onclick=()=>{
  adultCatalog.metadataRetryPage=Math.min(adultCatalog.metadataRetryPageCount-1,adultCatalog.metadataRetryPage+1);
  renderAdultCatalogRetryQueue(normalizeSearchText($('#adultCatalogSearch').value));
};
$('#adultCatalogMetadataRetrySelected').onclick=()=>retryAdultCatalogMetadata([...adultCatalog.metadataRetrySelection]);
$('#adultCatalogRetryIncludeSelected').onclick=()=>applySelectedAdultCatalogRetryDecision('include');
$('#adultCatalogRetryExcludeSelected').onclick=()=>applySelectedAdultCatalogRetryDecision('exclude');
$('#adultCatalogManualSearch').oninput=renderAdultCatalogManualDecisions;
$('#adultCatalogManualActionFilter').onchange=renderAdultCatalogManualDecisions;
$('#adultCatalogManualSort').onchange=renderAdultCatalogManualDecisions;
$('#adultCatalogManualSelectPage').onclick=()=>toggleAdultCatalogManualDecisionScopeSelection('page');
$('#adultCatalogManualSelectResults').onclick=()=>toggleAdultCatalogManualDecisionScopeSelection('results');
$('#adultCatalogManualSelectAll').onclick=toggleAdultCatalogManualDecisionSelection;
$('#adultCatalogManualClearSelection').onclick=clearAdultCatalogManualDecisionSelection;
$('#adultCatalogManualRestoreSelected').onclick=restoreSelectedAdultCatalogManualDecisions;
$('#adultCatalogManualPrevious').onclick=()=>{adultCatalogManualDecisionPage=Math.max(0,adultCatalogManualDecisionPage-1);renderAdultCatalogManualDecisions()};
$('#adultCatalogManualNext').onclick=()=>{adultCatalogManualDecisionPage++;renderAdultCatalogManualDecisions()};
$('#adultCatalogSearch').oninput=renderAdultCatalog;
$('#adultCatalogSort').onchange=renderAdultCatalog;
for(const id of ['adultCatalogProviderFilter','adultCatalogYearFilter','adultCatalogFormatFilter','adultCatalogStatusFilter'])$('#'+id).onchange=renderAdultCatalog;
$('#adultCatalogClearFilters').onclick=()=>{
  $('#adultCatalogSearch').value='';
  for(const id of ['adultCatalogProviderFilter','adultCatalogYearFilter','adultCatalogFormatFilter','adultCatalogStatusFilter'])$('#'+id).value='';
  adultCatalog.displayPage=0;
  renderAdultCatalog();
};

const dinoSettingsRuntimeState={autoMetadataLookupEnabled:window.DinoPatchSettings?.get('patch02.autoMetadataLookup')!==false,autoRefreshAfterManualRetry:false};
function refreshAdultCatalogForDinoSettings(){
  if(adultCatalog.metadataRetrying){
    dinoSettingsRuntimeState.autoRefreshAfterManualRetry=dinoSettingsRuntimeState.autoMetadataLookupEnabled;
    renderAdultCatalog();
    return true;
  }
  const active=$('#adultCatalogView')?.classList?.contains('active');
  cancelAdultCatalogPage();
  adultCatalog.offset=0;
  adultCatalog.done=false;
  adultCatalog.started=false;
  adultCatalog.seen.clear();
  if(active)void loadAdultCatalogPage();
  return true;
}
function handleDinoSettingsChange(snapshot){
  const enabled=snapshot?.patch02?.autoMetadataLookup!==false;
  if(enabled===dinoSettingsRuntimeState.autoMetadataLookupEnabled)return false;
  dinoSettingsRuntimeState.autoMetadataLookupEnabled=enabled;
  if(adultCatalog.metadataRetrying){
    dinoSettingsRuntimeState.autoRefreshAfterManualRetry=enabled;
    renderAdultCatalog();
    return true;
  }
  const active=$('#adultCatalogView')?.classList?.contains('active');
  if(!enabled&&!adultCatalog.loading){
    dinoSettingsRuntimeState.autoRefreshAfterManualRetry=false;
    if(active)renderAdultCatalog();
    return true;
  }
  dinoSettingsRuntimeState.autoRefreshAfterManualRetry=false;
  refreshAdultCatalogForDinoSettings();
  return true;
}
window.DinoPatchSettings?.subscribe?.(handleDinoSettingsChange);

function adultCatalogMetadataRetrySnapshot(item) {
  const identity=adultCatalogIdentity(item);
  if(identity?.provider!=='reanime')return null;
  const text=(value,limit=240)=>typeof value==='string'?value.replace(/[\u0000-\u001f\u007f]/g,' ').trim().slice(0,limit):'';
  const positiveId=value=>Number.isSafeInteger(Number(value))&&Number(value)>0?Number(value):null;
  const synonyms=Array.isArray(item.synonyms)?[...new Set(item.synonyms.map(value=>text(value,240)).filter(Boolean))].slice(0,16):[];
  const genres=Array.isArray(item.genres)?[...new Set(item.genres.map(value=>text(typeof value==='string'?value:value?.name,80)).filter(Boolean))].slice(0,16):[];
  return {
    provider:identity.provider,id:identity.id,mal_id:identity.workKey,
    title:text(item.title),title_english:text(item.title_english),title_japanese:text(item.title_japanese),
    title_native:text(item.title_native),title_original:text(item.title_original),romaji:text(item.romaji),
    synonyms,year:positiveId(item.year),type:text(item.type,32),season:text(item.season,40),
    anilistId:positiveId(item.anilistId),malId:positiveId(item.malId),genres
  };
}

function sanitizeAdultCatalogMetadataDiagnostics(diagnostics) {
  if(!Array.isArray(diagnostics))return [];
  const sanitized=[];
  for(const diagnostic of diagnostics){
    const code=typeof diagnostic?.code==='string'?diagnostic.code.toUpperCase():'';
    if(!ADULT_CATALOG_METADATA_DIAGNOSTIC_CODES.has(code))continue;
    const count=Number(diagnostic.count),httpStatus=Number(diagnostic.httpStatus);
    const phase=['input','request','lookup','response','cache'].includes(diagnostic.phase)?diagnostic.phase:'lookup';
    const value={code,phase};
    if(Number.isInteger(count)&&count>0)value.count=Math.min(count,10000);
    if(Number.isInteger(httpStatus)&&httpStatus>=100&&httpStatus<=599)value.httpStatus=httpStatus;
    const key=`${value.code}:${value.phase}:${value.httpStatus||''}`;
    if(!sanitized.some(entry=>`${entry.code}:${entry.phase}:${entry.httpStatus||''}`===key))sanitized.push(value);
    if(sanitized.length>=12)break;
  }
  return sanitized;
}

function persistAdultCatalogMetadataRetryState({storage=store,catalog=adultCatalog,now=Date.now()}={}) {
  const candidates=[];
  for(const [workKey,item] of catalog.metadataRetryItems){
    const snapshot=adultCatalogMetadataRetrySnapshot(item);
    if(!snapshot||snapshot.mal_id!==workKey)continue;
    const savedAt=catalog.metadataRetrySavedAt.get(workKey)||now;
    candidates.push({workKey,item:snapshot,savedAt});
  }
  const entries=candidates.slice(-ADULT_CATALOG_METADATA_RETRY_MAX);
  const droppedNow=candidates.length-entries.length;
  const omittedCount=catalog.metadataRetryOmittedUnrestored
    ?Math.max(Number(catalog.metadataRetryOmittedCount)||0,droppedNow):droppedNow;
  const data={version:1,savedAt:now,omittedCount,entries,
    diagnostics:sanitizeAdultCatalogMetadataDiagnostics(catalog.metadataRetryDiagnostics)};
  try{
    storage.set(adultCatalogMetadataRetryQueueKey,data);
    catalog.metadataRetryOmittedCount=omittedCount;
    catalog.metadataRetryPersistenceFailed=false;
    return true;
  }catch{
    catalog.metadataRetryPersistenceFailed=true;
    return false;
  }
}

function hydrateAdultCatalogMetadataRetryQueue({storage=store,catalog=adultCatalog,now=Date.now()}={}) {
  if(catalog.metadataRetryQueueLoaded)return;
  catalog.metadataRetryQueueLoaded=true;
  let data;
  try{data=storage.get(adultCatalogMetadataRetryQueueKey,null)}catch{
    catalog.metadataRetryPersistenceFailed=true;
    return;
  }
  if(data==null)return;
  if(data.version!==1||!Array.isArray(data.entries)){
    catalog.metadataRetryPersistenceFailed=true;
    return;
  }
  let overrides;
  try{overrides=readAdultCatalogOverrides(storage)}catch{
    catalog.metadataRetryPersistenceFailed=true;
    return;
  }
  catalog.metadataRetryOmittedCount=Number.isSafeInteger(data.omittedCount)&&data.omittedCount>0?Math.min(data.omittedCount,100000):0;
  catalog.metadataRetryOmittedUnrestored=catalog.metadataRetryOmittedCount>0;
  catalog.metadataRetryDiagnostics=sanitizeAdultCatalogMetadataDiagnostics(data.diagnostics);
  let removedManualDecision=false;
  for(const entry of data.entries.slice(-ADULT_CATALOG_METADATA_RETRY_MAX)){
    const savedAt=Number(entry?.savedAt),snapshot=adultCatalogMetadataRetrySnapshot(entry?.item);
    if(!Number.isSafeInteger(savedAt)||savedAt<=0||savedAt>now+5*60*1000)continue;
    if(now-savedAt>ADULT_CATALOG_METADATA_RETRY_TTL){catalog.metadataRetryExpiredCount++;continue;}
    const identity=snapshot&&adultCatalogIdentity(snapshot);
    if(!identity||entry.workKey!==identity.workKey)continue;
    if(overrides.has(identity.workKey)){removedManualDecision=true;continue;}
    catalog.metadataRetryItems.set(identity.workKey,snapshot);
    catalog.metadataRetrySavedAt.set(identity.workKey,savedAt);
  }
  catalog.metadataUnavailable=catalog.metadataRetryItems.size>0;
  if(catalog.metadataRetryExpiredCount>0||removedManualDecision)persistAdultCatalogMetadataRetryState({storage,catalog,now});
}

function toggleLibrary(a, button) {
  if(saved(a.mal_id)){catalogUpdateUI.forgetAnime(state.library.find(x=>x.mal_id===a.mal_id));state.library=state.library.filter(x=>x.mal_id!==a.mal_id);updateLibraryButton(button,false,!button?.classList.contains('heart'));toast('내 목록에서 삭제했어요.');}
  else{state.library=[normalize(a),...state.library];updateLibraryButton(button,true,!button?.classList.contains('heart'));toast('내 목록에 추가했어요.');}
  store.set('library',state.library); renderLibrary();
}
function downloadStatusText(job){if(job.missing)return '영상 파일을 찾을 수 없어요 · 옮겼다면 위의 "저장 폴더 바꾸기"로 그 폴더를 골라 주세요';return job.status==='completed'?job.stage==='subtitle'?'다운로드 완료 · 자막 찾는 중':job.stage==='translate'?`다운로드 완료 · 자막 트랙 번역 중 (${job.translateProgress||''})`:job.subtitlePath?'다운로드 완료 · 자막 포함':'다운로드 완료':job.status==='downloading'?`${job.progress||0}% 다운로드 중`:job.status==='resolving'?'영상 주소 확인 중':job.status==='queued'?'대기 중':job.status==='paused'?'일시 중지':job.status==='failed'?`실패 · ${job.error||'다시 시도해 주세요'}`:job.status}
// Titles saved with a download fill in for lookups that are unavailable offline.
function seedDownloadTitles(){for(const job of state.downloads){const titles=job.displayTitles;if(!job.anime||!titles||!(titles.ko||titles.en))continue;const key=animeTitleKey(job.anime),known=displayTitles.get(key);if(!known?.ko&&!known?.en)displayTitles.set(key,{ko:titles.ko||'',en:titles.en||''})}}
// A downloaded episode playing now is let go first: Windows keeps an open file, so its video stayed on disk.
async function removeDownload(job){
  if(currentPlaybackContext.offline&&currentPlaybackContext.episode&&jobByRef(episodeRef(currentPlaybackContext.episode))?.id===job.id){const video=$('#video');if(hlsPlayer){hlsPlayer.destroy();hlsPlayer=null}video.pause();video.removeAttribute('src');video.load();clearSubtitle();await new Promise(resolve=>setTimeout(resolve,300))}
  return window.lilac.removeDownload(job.id);
}
// One episode's card (inside its series' group: nested, without the poster).
function downloadCard(job,nested=false){
  const el=document.createElement('article');el.className=`download-card${job.missing?' missing':''}${nested?' nested':''}`;
  const cover=job.posterUrl||job.image,episodeLabel=job.episode?episodeTitle(job.episode):`${String(job.episodeNumber)}화`,titleMarkup=nested?`<b title="${escapeHtml(episodeLabel)}">${escapeHtml(episodeLabel)}</b><span>${escapeHtml(downloadStatusText(job))}</span>`:`<b ${job.anime?titleAttr(job.anime):''}>${escapeHtml(storedTitle(job))}</b>${originalTitleMarkup(job.anime,'download-original')}<span>${escapeHtml(episodeLabel)} · ${escapeHtml(downloadStatusText(job))}</span>`;
  el.innerHTML=`<div class="download-cover"${cover?` style="background-image:url('${cover}')"`:''}></div><div class="download-copy">${titleMarkup}<div class="download-progress"><i style="width:${job.status==='completed'?100:job.progress||0}%"></i></div></div><div class="download-actions">${job.status==='completed'?`<button data-action="play">${downloadIcon('play')}<span>재생</span></button>`:job.status==='paused'||job.status==='failed'?`<button data-action="resume">${downloadIcon('retry')}<span>다시 시작</span></button>`:`<button data-action="cancel">${downloadIcon('close')}<span>중지</span></button>`}<button class="danger" data-action="remove">${downloadIcon('delete')}<span>삭제</span></button></div>`;
  el.querySelector('[data-action="play"]')?.addEventListener('click',async()=>{if(job.episode){resolveIntoPlayer(()=>window.lilac.playDownload(job.id),`${storedTitle(job)} · ${job.episodeNumber}화`,{episode:job.episode,subtitleTitle:job.title,image:job.posterUrl||job.image,anime:job.anime,resolveKind:job.resolveKind,seriesEpisodes:downloadedSeries(job)},job.title,Number(job.episodeNumber)||1);return}try{const local=await window.lilac.playDownload(job.id),seriesEpisodes=downloadedSeries(job);play(local.url,`${job.title} · ${job.episodeNumber}화`,{episode:job.episode,subtitleTitle:job.title,image:job.posterUrl||job.image,offline:true,anime:job.anime,resolveKind:job.resolveKind,seriesEpisodes});if(local.subtitleUrl)attachSubtitle(local.subtitleUrl,local.subtitleLabel||'다운로드 자막',{assUrl:local.subtitleAss?.url||null,assPath:local.subtitleAss?.path||null,fonts:local.subtitleAss?.fonts||[]})}catch(e){toast(e.message)}});
  el.querySelector('[data-action="cancel"]')?.addEventListener('click',()=>window.lilac.cancelDownload(job.id));el.querySelector('[data-action="resume"]')?.addEventListener('click',()=>window.lilac.resumeDownload(job.id));el.querySelector('[data-action="remove"]')?.addEventListener('click',()=>removeDownload(job));return el;
}
// Episodes of one anime are one card ("장송의 프리렌 · 3개 회차"), opened by a click to show each episode; an anime with a
// single episode keeps its own card. Groups come in the order of their latest change, episodes by number.
const openDownloadGroups=new Set();
const downloadGroupKey=job=>String(job.anime?.mal_id||job.anime?.id||job.title||job.id);
function episodeRanges(numbers){const sorted=[...new Set(numbers.map(Number).filter(Number.isFinite))].sort((a,b)=>a-b),parts=[];for(let i=0;i<sorted.length;){let j=i;while(j+1<sorted.length&&sorted[j+1]===sorted[j]+1)j++;parts.push(j>i+1?`${sorted[i]}~${sorted[j]}`:j>i?`${sorted[i]}, ${sorted[j]}`:String(sorted[i]));i=j+1}return parts.join(', ')}
function downloadGroupCard(key,jobs){
  const group=document.createElement('div'),open=openDownloadGroups.has(key),first=jobs[0],cover=jobs.find(job=>job.posterUrl)?.posterUrl||first.image;
  const done=jobs.filter(job=>job.status==='completed'&&!job.missing).length,active=jobs.filter(job=>['downloading','resolving','queued'].includes(job.status)),stopped=jobs.filter(job=>['paused','failed'].includes(job.status)).length,missing=jobs.filter(job=>job.missing).length;
  const summary=[`${episodeRanges(jobs.map(job=>job.episodeNumber))}화`,done&&`${done}개 저장됨`,active.length&&`${active.length}개 받는 중`,stopped&&`${stopped}개 멈춤`,missing&&`${missing}개 파일 없음`].filter(Boolean).join(' · ');
  const progress=Math.round(jobs.reduce((sum,job)=>sum+(job.status==='completed'?100:job.progress||0),0)/jobs.length);
  group.className=`download-group${open?' open':''}`;
  group.innerHTML=`<article class="download-card download-group-card" tabindex="0" role="button" aria-expanded="${open}"><div class="download-cover"${cover?` style="background-image:url('${cover}')"`:''}></div><div class="download-copy"><b ${first.anime?titleAttr(first.anime):''}>${escapeHtml(storedTitle(first))} <small>${jobs.length}개 회차</small></b>${originalTitleMarkup(first.anime,'download-original')}<span>${escapeHtml(summary)}</span><div class="download-progress"><i style="width:${progress}%"></i></div></div><div class="download-actions"><span class="download-group-toggle" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="m6 9 6 6 6-6"/></svg></span></div></article><div class="download-group-episodes"></div>`;
  const head=group.querySelector('.download-group-card'),toggle=()=>{open?openDownloadGroups.delete(key):openDownloadGroups.add(key);renderDownloads()};
  head.onclick=toggle;head.onkeydown=event=>{if(event.key==='Enter'||event.key===' '){event.preventDefault();toggle()}};
  if(open)group.querySelector('.download-group-episodes').replaceChildren(...jobs.map(job=>downloadCard(job,true)));
  return group;
}
function renderDownloads(){seedDownloadTitles();const list=$('#downloadList'),completed=state.downloads.filter(x=>x.status==='completed').length;$('#downloadCount').textContent=String(completed);
  const groups=new Map();for(const job of state.downloads){const key=downloadGroupKey(job);if(!groups.has(key))groups.set(key,[]);groups.get(key).push(job)}
  list.replaceChildren(...[...groups].map(([key,jobs])=>jobs.length>1?downloadGroupCard(key,jobs.slice().sort((a,b)=>Number(a.episodeNumber)-Number(b.episodeNumber))):downloadCard(jobs[0])));
  $('#emptyDownloads').classList.toggle('hidden',state.downloads.length>0);refreshEpisodeDownloadButtons()}
function renderLibrary(){if(typeof catalogUpdateUI!=='undefined')catalogUpdateUI.renderLibrary();else renderCards('#libraryGrid',state.library);$('#emptyLibrary').classList.toggle('hidden',state.library.length>0);renderDownloads();}
function episodeDownloadJob(anime,episode){return state.downloads.find(job=>job.key===`${anime.mal_id||anime.id}:${episode.provider||'provider'}:${episode.url||episode.token||episode.id||episode.number}`)}
function episodeRef(episode){return encodeURIComponent(String(episode.url||episode.token||episode.id||episode.number||''))}
// Linkkf episodes saved before they carried a number (history, downloads) only have their name ("12", "12화").
function episodeNumberOf(episode){return Number(episode?.number)||Number(String(episode?.name??'').match(/\d+/)?.[0])||null}
function episodeDisplayTitle(episode){const korean=[episode?.title_korean,episode?.title_ko,episode?.korean_title,episode?.titleKo].map(value=>String(value||'').trim()).find(value=>value&&/[가-힣]/u.test(value));if(korean)return korean;const title=String(episode?.title||'').trim();return title&&!/^episode\s+\d+$/i.test(title)?title:''}
function episodeTitle(episode){const title=episodeDisplayTitle(episode);if(title)return title;const number=episodeNumberOf(episode);return number?`${number}화`:String(episode?.name||'회차').trim()||'회차'}
function jobByRef(ref){return state.downloads.find(job=>episodeRef(job.episode||{})===ref)}
function downloadedSeries(reference){const identity=reference?.anime?.mal_id||reference?.anime?.id||reference?.title;return state.downloads.filter(job=>job.status==='completed'&&(job.anime?.mal_id||job.anime?.id||job.title)===identity).sort((a,b)=>a.episodeNumber-b.episodeNumber).map(job=>job.episode)}
function episodeDownloadMarkup(job){if(job?.status==='completed')return downloadIcon('delete');if(job&&['downloading','resolving','queued'].includes(job.status))return `<span class="download-ring" style="--progress:${job.progress||0}">${downloadIcon('close')}</span>`;if(job&&['paused','failed'].includes(job.status))return downloadIcon('retry');return downloadIcon('download')}
function refreshEpisodeDownloadButtons(){$$('.episode-download').forEach(button=>{const job=jobByRef(button.dataset.downloadRef);button.classList.toggle('active',Boolean(job));button.classList.toggle('completed',job?.status==='completed');button.classList.toggle('downloading',Boolean(job&&['downloading','resolving','queued'].includes(job.status)));button.innerHTML=episodeDownloadMarkup(job);button.title=job?.status==='completed'?'다운로드 삭제':job&&['downloading','resolving','queued'].includes(job.status)?'다운로드 취소':job&&['paused','failed'].includes(job.status)?'다운로드 다시 시작':'다운로드'})}
async function handleEpisodeDownload(anime,episode,resolveKind='provider'){const job=jobByRef(episodeRef(episode));if(job?.status==='completed'){await removeDownload(job);toast(`${job.episodeNumber}화 다운로드를 삭제했습니다.`);return}if(job&&['downloading','resolving','queued'].includes(job.status)){await window.lilac.cancelDownload(job.id);toast(`${job.episodeNumber}화 다운로드를 중지했습니다.`);return}if(job&&['paused','failed'].includes(job.status)){await window.lilac.resumeDownload(job.id);toast(`${job.episodeNumber}화 다운로드를 다시 시작합니다.`);return}await queueEpisodeDownload(anime,episode,resolveKind)}
async function queueEpisodeDownload(anime,episode,resolveKind='provider'){const number=Number(episode.number||String(episode.name).match(/\d+/)?.[0]||1);const job=await window.lilac.addDownload({anime:normalize(anime),title:titleOf(anime),image:imageOf(anime),episode,episodeNumber:number,resolveKind,subtitleSource:preferredSubtitleSource(anime),opedAnalysis:localStorage.getItem('opedAudioAnalysis')!=='false'});toast(job.status==='completed'?`${number}화는 이미 저장되어 있습니다.`:`${number}화를 다운로드 대기열에 추가했습니다.`)}
// Loading more only appends cards, so cards already on screen do not replay their entrance animation.
// Sources whose list, detail and episodes come from the site's own pages or API (not Linkkf's).
const PROVIDER_SOURCES=['reanime','miruro','animenosub','ohli24','linkani'],SOURCE_LABELS={linkkf:'Linkkf',animenosub:'Animenosub',reanime:'RE:Anime',miruro:'Miruro',ohli24:'애니24',linkani:'링크애니'};
// 전체's sort: the orders each source can give (the first is its own; 인기순 is the site's for RE:Anime and Miruro, and
// Animenosub's 인기순 is its popular list), kept per source. Another than the source's own comes page by page from main
// (sortedCatalog). 애니24 lists have no year or score to sort by.
const ALL_SORTS={reanime:['popular','year','updated','score'],miruro:['popular','year','updated','score'],animenosub:['popular','year','updated','score'],linkkf:['default','year'],ohli24:['default','updated'],linkani:['default','updated']},SORT_LABELS={popular:'인기순',default:'기본 순서',year:'최신순',updated:'최근 업데이트순',score:'평점순'};
const OWN_ORDER={reanime:'popular',miruro:'popular',linkkf:'default',ohli24:'default',linkani:'default'};
const QUARTER_PROVIDERS=['reanime','miruro','animenosub'],QUARTER_CACHE_TTL=12*60*60*1000,QUARTER_CACHE_LIMIT=16;
function currentQuarterSelection(date=new Date()){
  return LilacQuarterSelection.quarterForDate(date);
}
function quarterLabel(year,quarter){return `${year}년 ${quarter}분기`}
function readQuarterSelection(provider){
  const current=currentQuarterSelection();if(!QUARTER_PROVIDERS.includes(provider))return current;
  try{
    const key=`quarterSelection:${provider}`,saved=JSON.parse(localStorage.getItem(key)||'null'),resolved=LilacQuarterSelection.resolveSelection(saved);
    if(resolved.migrated)localStorage.setItem(key,JSON.stringify(resolved.record));
    return resolved.selection;
  }catch{}
  return current;
}
function quarterCacheKey(provider,year,quarter){return `quarterCache:${provider}:${year}:${quarter}`}
function readQuarterCache(provider,year,quarter){
  try{
    const entry=JSON.parse(localStorage.getItem(quarterCacheKey(provider,year,quarter))||'null');
    if(!Array.isArray(entry?.items)||!Number.isFinite(entry.savedAt))return null;
    return {...entry,fresh:Date.now()-entry.savedAt<QUARTER_CACHE_TTL};
  }catch{return null}
}
function compactQuarterItems(items){
  return items.map(item=>({provider:item.provider,id:item.id,mal_id:item.mal_id,title:item.title,title_english:item.title_english||'',title_japanese:item.title_japanese||'',images:item.images||{},score:item.score||null,year:item.year||'',type:item.type||'Anime',episodes:item.episodes||null,status:item.status||'',synopsis:'',genres:item.genres||[],studios:item.studios||[],url:item.url,anilistId:item.anilistId||null,malId:item.malId||null,canWatch:item.canWatch,subbed:item.subbed,dubbed:item.dubbed})).filter(item=>item.mal_id&&item.id&&item.title);
}
function writeQuarterCache(provider,year,quarter,items){
  try{
    localStorage.setItem(quarterCacheKey(provider,year,quarter),JSON.stringify({savedAt:Date.now(),items:compactQuarterItems(items)}));
    const entries=[];
    for(let i=0;i<localStorage.length;i++){
      const key=localStorage.key(i);if(!key?.startsWith('quarterCache:'))continue;
      try{entries.push({key,savedAt:Number(JSON.parse(localStorage.getItem(key))?.savedAt)||0})}catch{}
    }
    entries.sort((a,b)=>b.savedAt-a.savedAt);entries.slice(QUARTER_CACHE_LIMIT).forEach(entry=>localStorage.removeItem(entry.key));
  }catch{}
}
async function fetchQuarterItems(provider,year,quarter,{refresh=false}={}){
  const cached=readQuarterCache(provider,year,quarter);if(cached?.fresh&&!refresh)return {items:cached.items,fromCache:true,stale:false};
  try{
    const result=await window.lilac.providerQuarter(provider,year,quarter);
    if(!Array.isArray(result?.data))throw new Error('분기 목록 응답이 올바르지 않습니다.');
    writeQuarterCache(provider,year,quarter,result.data);return {items:result.data,fromCache:false,stale:false};
  }catch(error){if(cached)return {items:cached.items,fromCache:true,stale:true,error};throw error}
}
function syncQuarterControls(){
  if(!state.quarterSelection)return;
  const {year,quarter}=state.quarterSelection;$('#quarterYear').value=String(year);
  $('#quarterTabs').querySelectorAll('button').forEach(button=>{const selected=Number(button.dataset.quarter)===quarter;button.classList.toggle('selected',selected);button.setAttribute('aria-pressed',String(selected))});
  $('#seasonTitle').textContent=quarterLabel(year,quarter);
}
function setupQuarterControls(provider){
  const controls=$('#quarterControls'),status=$('#quarterStatus'),yearSelect=$('#quarterYear'),tabs=$('#quarterTabs'),retry=$('#quarterRetry');
  if(!QUARTER_PROVIDERS.includes(provider)){state.quarterSelection=null;state.quarterShows=[];controls.classList.add('hidden');status.textContent='선택한 소스는 분기별 연도 정보를 제공하지 않아 분류하지 않습니다.';return null}
  controls.classList.remove('hidden');status.textContent='';retry.classList.add('hidden');
  const current=currentQuarterSelection(),selection=readQuarterSelection(provider);state.quarterSelection=selection;
  yearSelect.replaceChildren(...Array.from({length:current.year-1959},(_,index)=>{const year=current.year-index,option=document.createElement('option');option.value=String(year);option.textContent=`${year}년`;return option}));
  tabs.replaceChildren(...[1,2,3,4].map(quarter=>{const button=document.createElement('button');button.type='button';button.setAttribute('aria-pressed','false');button.dataset.quarter=String(quarter);button.textContent=`${quarter}분기`;button.onclick=()=>selectHomeQuarter(Number(yearSelect.value),quarter);return button}));
  yearSelect.onchange=()=>selectHomeQuarter(Number(yearSelect.value),state.quarterSelection.quarter);
  retry.onclick=()=>selectHomeQuarter(state.quarterSelection.year,state.quarterSelection.quarter,{refresh:true});syncQuarterControls();return selection;
}
let quarterRequest=0;
async function selectHomeQuarter(year,quarter,{refresh=false}={}){
  if(!QUARTER_PROVIDERS.includes(state.source)||!Number.isInteger(year)||year<1960||year>new Date().getFullYear()||!Number.isInteger(quarter)||quarter<1||quarter>4)return;
  const provider=state.source;state.quarterSelection={year,quarter,label:quarterLabel(year,quarter)};
  try{localStorage.setItem(`quarterSelection:${provider}`,JSON.stringify(LilacQuarterSelection.selectionRecord(year,quarter)))}catch{}
  syncQuarterControls();const request=++quarterRequest,cached=readQuarterCache(provider,year,quarter),rail=$('#seasonRail'),status=$('#quarterStatus'),retry=$('#quarterRetry');retry.classList.add('hidden');
  if(cached?.fresh&&!refresh){
    state.quarterShows=cached.items;rail.classList.remove('loading-cards');renderCards('#seasonRail',state.quarterShows.slice(0,30));
    const current=currentQuarterSelection();if(year===current.year&&quarter===current.quarter){state.current=state.quarterShows;state.currentLabel=current.label}
    status.textContent=state.quarterShows.length?'목록을 저장해 두었습니다.':'이 분기에 등록된 작품이 없습니다.';if(typeof catalogUpdateUI!=='undefined')catalogUpdateUI.renderHome();return;
  }
  if(cached){state.quarterShows=cached.items;rail.classList.remove('loading-cards');renderCards('#seasonRail',state.quarterShows.slice(0,30));status.textContent='저장한 목록을 확인하고 있습니다...'}
  else{state.quarterShows=[];rail.classList.add('loading-cards');rail.replaceChildren();status.textContent='분기별 작품을 불러오는 중...'}
  try{
    const result=await fetchQuarterItems(provider,year,quarter,{refresh});if(request!==quarterRequest||provider!==state.source)return;
    state.quarterShows=result.items;rail.classList.remove('loading-cards');renderCards('#seasonRail',state.quarterShows.slice(0,30));
    const current=currentQuarterSelection();if(year===current.year&&quarter===current.quarter){state.current=state.quarterShows;state.currentLabel=current.label}
    status.textContent=result.stale?'최신 목록을 가져오지 못해 저장된 목록을 표시합니다.':result.fromCache?'목록을 저장해 두었습니다.':state.quarterShows.length?'':'이 분기에 등록된 작품이 없습니다.';
    retry.classList.toggle('hidden',!result.stale);if(typeof catalogUpdateUI!=='undefined')catalogUpdateUI.renderHome();
  }catch(error){
    if(request!==quarterRequest||provider!==state.source)return;state.quarterShows=[];rail.classList.remove('loading-cards');renderCards('#seasonRail',[]);
    status.textContent=`분기별 목록을 불러오지 못했습니다: ${error.message}`;retry.classList.remove('hidden');if(typeof catalogUpdateUI!=='undefined')catalogUpdateUI.renderHome();
  }
}
function allSort(){const sorts=ALL_SORTS[state.source]||[];let picked='';try{picked=localStorage.getItem(`allSort:${state.source}`)||''}catch{}return sorts.includes(picked)?picked:sorts[0]||''}
const sortedMode=()=>{const sort=allSort();return Boolean(sort)&&sort!==OWN_ORDER[state.source]};
function sortedList(){const sort=allSort(),key=`${state.source}:${sort}`;if(state.sorted?.key!==key)state.sorted={key,sort,items:[],offset:0,done:false,loading:false,total:null,pending:false};return state.sorted}
function renderAllSort(){const box=$('#allSort'),available=ALL_SORTS[state.source]||[],supported=catalogBrowser.sortOptions(),sorts=catalogBrowser.active()&&supported?available.filter(sort=>supported.includes(sort)):available,picked=sorts.includes(allSort())?allSort():sorts[0]||allSort();box.classList.toggle('hidden',sorts.length<2);box.replaceChildren(...sorts.map(sort=>{const button=document.createElement('button');button.type='button';button.setAttribute('role','radio');button.setAttribute('aria-checked',String(sort===picked));button.classList.toggle('selected',sort===picked);button.textContent=SORT_LABELS[sort];button.onclick=()=>{if(sort===allSort())return;try{localStorage.setItem(`allSort:${state.source}`,sort)}catch{}renderAllSort();$('#allGrid').replaceChildren();document.querySelector('main').scrollTo({top:0});loadFullCatalog()};return button}))}
function renderAll(){if(catalogBrowser.active()){catalogBrowser.render();return}if(sortedMode()){const sorted=sortedList(),grid=$('#allGrid'),shown=[...grid.children].map(el=>el.dataset.id);if(shown.length&&shown.every((id,i)=>id===String(sorted.items[i]?.mal_id)))grid.append(...sorted.items.slice(shown.length).map(card));else renderCards('#allGrid',sorted.items);return}
  const items=[...new Map([...state.season,...state.top].map(a=>[a.mal_id,a])).values()],grid=$('#allGrid'),shown=[...grid.children].map(el=>el.dataset.id);if(shown.length&&!grid.classList.contains('loading-cards')&&shown.length<=items.length&&shown.every((id,i)=>id===String(items[i].mal_id))){if(items.length>shown.length)grid.append(...items.slice(shown.length).map(card))}else renderCards('#allGrid',items);$('#allStatus').textContent=`${items.length}개 작품 · ${SOURCE_LABELS[state.source]||'작품 정보'}`;}
async function loadSortedPage(){
  const sorted=sortedList(),label=SOURCE_LABELS[state.source],status=$('#allStatus');if(sorted.loading||sorted.done)return;sorted.loading=true;
  status.textContent=`${label} 목록을 ${SORT_LABELS[sorted.sort]}으로 불러오는 중...${sorted.items.length?` (${sorted.items.length}${sorted.total?` / ${sorted.total}`:''})`:''}`;
  try{
    const result=await window.lilac.providerCatalog(state.source,'',sorted.offset,sorted.sort);if(state.sorted!==sorted||catalogBrowser.active())return;
    if(result.pending){sorted.done=true;sorted.pending=true;status.textContent=`${label} 전체 목록을 아직 받는 중이에요. 다 받으면 ${SORT_LABELS[sorted.sort]}으로 볼 수 있어요. 잠시 뒤 다시 열어 주세요.`;return}
    const before=sorted.items.length;sorted.items=[...new Map([...sorted.items,...result.data].map(a=>[a.mal_id,a])).values()];sorted.offset=result.nextOffset;sorted.total=result.total||null;sorted.done=Boolean(result.done)||!result.data.length||(sorted.items.length===before&&!result.nextOffset);
    renderAll();status.textContent=`${sorted.items.length}${sorted.total?` / ${sorted.total}`:''}개 작품 · ${SORT_LABELS[sorted.sort]}${sorted.done?'':' · 아래로 스크롤하면 더 불러옵니다.'}`;
  }catch(e){if(state.sorted===sorted&&!catalogBrowser.active())status.textContent=`목록을 불러오지 못했습니다: ${e.message}`}finally{sorted.loading=false}
}
async function loadFullCatalog(){catalogBrowser.initialize();if(catalogBrowser.active()){renderAllSort();await catalogBrowser.load();return}renderAllSort();if(sortedMode()){renderAll();await loadSortedPage();const main=document.querySelector('main');if(!state.sorted.done&&main.scrollHeight<=main.clientHeight+700)loadFullCatalog();return}renderAll();if(state.source==='linkkf'){loadLinkkfCatalogPage();return}if(!PROVIDER_SOURCES.includes(state.source)||state.catalogLoading||state.catalogDone||(state.catalogTotal!==null&&state.catalogOffset>=state.catalogTotal))return;state.catalogLoading=true;const label=SOURCE_LABELS[state.source];$('#allStatus').textContent=`${label} 목록을 더 불러오는 중... (${state.season.length}${state.catalogTotal?` / ${state.catalogTotal}`:''})`;try{const result=await window.lilac.providerCatalog(state.source,'',state.catalogOffset);if(catalogBrowser.active())return;const before=state.season.length,merged=new Map([...state.season,...result.data].map(a=>[a.mal_id,a]));state.season=[...merged.values()];state.catalogOffset=state.source==='reanime'?state.catalogOffset+result.data.length:result.nextOffset;state.catalogTotal=result.total||null;state.catalogDone=Boolean(result.done)||result.data.length===0||state.season.length===before;renderAll();$('#allStatus').textContent=state.catalogTotal?`${state.season.length} / ${state.catalogTotal}개 작품 · 아래로 스크롤하면 더 불러옵니다.`:`${state.season.length}개 작품${state.catalogDone?'':' · 아래로 스크롤하면 더 불러옵니다.'}`}catch(e){if(!catalogBrowser.active())$('#allStatus').textContent=`목록을 더 불러오지 못했습니다: ${e.message}`}finally{state.catalogLoading=false}}
async function loadLinkkfCatalogPage(){if(state.catalogLoading||state.catalogDone)return;state.catalogLoading=true;$('#allStatus').textContent=`Linkkf 목록을 더 불러오는 중... (${state.season.length})`;try{const page=state.catalogPage||2,result=await window.lilac.linkkfHome(page,20),before=state.season.length;if(catalogBrowser.active())return;state.season=[...new Map([...state.season,...result.data].map(a=>[a.mal_id,a])).values()];state.catalogPage=page+1;state.catalogDone=result.data.length===0||state.season.length===before;renderAll();$('#allStatus').textContent=`${state.season.length}개 작품${state.catalogDone?'':' · 아래로 스크롤하면 더 불러옵니다.'}`}catch(e){if(!catalogBrowser.active())$('#allStatus').textContent=`목록을 불러오지 못했습니다: ${e.message}`}finally{state.catalogLoading=false}}
function historyImage(h){if(h.image)return h.image;if(h.anime){const direct=imageOf(h.anime);if(direct)return direct}const title=h.subtitleTitle||h.name.split(' · ')[0];return imageOf([...state.season,...state.top,...state.library].find(a=>[titleOf(a),a.title,a.title_english].includes(title))||{})}
function renderHistory(){const list=$('#historyList');list.replaceChildren(...state.history.map(h=>{const row=document.createElement('article');row.className='history-card';row.tabIndex=0;row.setAttribute('role','button');const image=historyImage(h),episode=h.episode?.number||h.name.match(/(?:·|EP\.?)[^\d]*(\d+)/i)?.[1]||1;row.innerHTML=`<div class="history-thumb"${image?` style="background-image:url('${image}')"`:''}><span class="history-card-play" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="m9 6 9 6-9 6Z"/></svg></span><div class="history-progress"><i style="width:${Math.max(0,Math.min(100,h.progress||0))}%"></i></div></div><b ${h.anime?titleAttr(h.anime):''}>${escapeHtml(storedTitle(h))}</b>${originalTitleMarkup(h.anime,'history-original')}<span>EP.${escapeHtml(String(episode))}</span>`;const key=historyKeyOf(h),activate=()=>{if(!historySelection.active){playHistoryItem(h);return}historySelection.keys.has(key)?historySelection.keys.delete(key):historySelection.keys.add(key);row.classList.toggle('selected',historySelection.keys.has(key));row.setAttribute('aria-pressed',String(historySelection.keys.has(key)));updateHistorySelectionBar()};row.classList.toggle('selecting',historySelection.active);if(historySelection.active){row.classList.toggle('selected',historySelection.keys.has(key));row.setAttribute('aria-pressed',String(historySelection.keys.has(key)));row.querySelector('.history-thumb').insertAdjacentHTML('beforeend','<span class="history-check" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="m6 12 4 4 8-8"/></svg></span>')}row.onclick=activate;row.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();activate()}};return row;}));updateHistorySelectionBar();$('#historyCount').textContent=`${state.history.length}개`;$('#emptyHistory').classList.toggle('hidden',state.history.length>0);list.classList.toggle('hidden',!state.history.length);}
async function playHistoryItem(item){if(!item?.episode&&!item?.src){toast(item?.playbackSourceExpired?'이전 영상 주소가 만료됐습니다. 작품 상세에서 회차를 다시 선택해 주세요.':'재생할 수 있는 영상 주소가 없습니다.');return}cancelPendingPlaybackLookups();const requestId=++historyPlaybackRequestId,playerRequest=playbackRequestId;let anime=item.anime||[...state.season,...state.top,...state.library].find(a=>[titleOf(a),a.title,a.title_english,displayTitles.get(animeTitleKey(a))?.ko,displayTitles.get(animeTitleKey(a))?.en].includes(item.subtitleTitle||item.name.split(' · ')[0])),episodes=[],localJob=item.episode?jobByRef(episodeRef(item.episode)):null;if(localJob?.status==='completed'){anime=localJob.anime||anime;episodes=downloadedSeries(localJob)}else try{if(anime?.provider==='linkkf'){const servers=await window.lilac.linkkfEpisodes(anime.id);episodes=servers.find(server=>server.episodes.some(ep=>ep.token===item.episode?.token))?.episodes||servers[0]?.episodes||[]}else if(anime&&PROVIDER_SOURCES.includes(anime.provider)){const detail=await window.lilac.providerDetail(anime);anime=detail.data;episodes=detail.episodes||[]}}catch{}if(requestId!==historyPlaybackRequestId||playerRequest!==playbackRequestId)return;if(!episodes.length&&item.episode?.provider==='reanime'&&URL.canParse?.(item.episode.url)){const current=Number(item.episode.number)||1,parsed=new URL(item.episode.url),next={...item.episode,name:String(current+1),number:current+1,url:`${parsed.origin}/watch/${parsed.pathname.split('/').filter(Boolean).pop()}?ep=${current+1}`};episodes=[item.episode,next]}const episode=item.episode,name=item.name;
// As on Android, continue watching reopens the last played episode; from 95% on it starts over (see play()).
const context={episode,subtitleTitle:item.subtitleTitle,image:item.image,resumeProgress:item.progress,comparisonEpisodes:nearbyEpisodes(episodes,episode),seriesEpisodes:episodes,resolveKind:item.resolveKind||(anime?.provider==='linkkf'?'linkkf':undefined),anime};if(item.episode){await resolveIntoPlayer(()=>context.resolveKind==='linkkf'?window.lilac.linkkfResolve(episode):window.lilac.providerResolve(episode),name,context,item.subtitleTitle||item.name.split(' · ')[0],episodeNumberOf(episode)||1)}else play(item.src,item.name,context)}

// Android DetailScreen parity: episodes are paged (Re:Anime 100, others 50), can be listed
// newest first, and Re:Anime rows carry filler/recap/aired/playable metadata (v0.3.9). Every source uses the same rows.
const episodeSubtitleAvailability=window.LilacEpisodeSubtitleAvailability?.create({
  maxConcurrent:2,ttlMs:10*60*1000,maxEntries:256,
  check:(identity,{signal,requestId})=>new Promise((resolve,reject)=>{
    const cancel=()=>window.lilac.cancelEpisodeSubtitleAvailability?.(requestId);
    signal.addEventListener('abort',cancel,{once:true});
    window.lilac.checkEpisodeSubtitleAvailability({...identity.request,requestId})
      .then(resolve,reject).finally(()=>signal.removeEventListener('abort',cancel));
  })
});
let episodeAvailabilityOwnerSequence=0;
const episodeAvailabilityOwners=new Set();
$('#detailDialog').addEventListener('close',()=>{for(const owner of episodeAvailabilityOwners)episodeSubtitleAvailability?.cancelOwner(owner);episodeAvailabilityOwners.clear();if($('.view.active')?.id==='searchView')renderIntegratedSearchCards()});
function episodeSubtitleIdentity(anime,ep){
  const provider=String(ep?.provider||anime?.provider||''),workId=String(anime?.id??anime?.mal_id??anime?.anilistId??''),number=Number(ep?.number??ep?.episode??0);
  const ref=String(ep?.url||ep?.id||ep?.token||episodeRef(ep)||number).slice(0,240),season=String(ep?.season??anime?.season??'').slice(0,32);
  const format=String(ep?.format||ep?.type||`${ep?.dub?'dub':'sub'}:${ep?.language||''}`).slice(0,32);
  const title=String(titleOf(anime)||anime?.title||'').trim().slice(0,200),originalTitle=String(anime?.title_original||anime?.title_native||anime?.title_japanese||anime?.title_english||'').trim().slice(0,200);
  return {key:JSON.stringify([provider,workId,season,number,ref,format]),request:{provider,workId,season,number,ref,format,title,originalTitle,anime:{provider,id:workId,anilistId:Number(anime?.anilistId)||null,malId:Number(anime?.malId)||null,title, title_native:String(anime?.title_native||'').slice(0,200),title_original:String(anime?.title_original||'').slice(0,200)}}};
}
function episodeSubtitleStateText(snapshot){
  const outcome=episodeSubtitleStateKind(snapshot),sources=snapshot?.result?.sources||{};
  if(outcome==='queued')return '자막 확인 대기 중';
  if(outcome==='checking')return '한글 자막 확인 중';
  if(outcome==='error')return '자막 확인 실패';
  if(outcome==='unknown')return Object.values(sources).some(item=>item?.status==='unknown')?'일부 공급원 확인 불가':'한글 자막 미확인';
  if(outcome==='unavailable')return '등록된 한글 자막 없음';
  const available=Object.entries(sources).filter(([,item])=>item?.status==='available').map(([source])=>({kairan:'Kairan',csora:'Csora',anissia:'Anissia'}[source]||source));
  return `한글 자막 · ${available.join(', ')}`;
}
function episodeSubtitleStateKind(snapshot){
  if(!snapshot)return 'unknown';
  if(snapshot.status==='queued'||snapshot.status==='checking')return snapshot.status;
  if(snapshot.status==='error')return 'error';
  if(snapshot.status!=='complete')return 'unknown';
  const sources=Object.values(snapshot.result?.sources||{});
  if(sources.some(item=>item?.status==='available'))return 'available';
  if(sources.some(item=>item?.status==='error'))return 'error';
  if(sources.some(item=>item?.status==='unknown')||sources.length===0)return 'unknown';
  return 'unavailable';
}
function episodeSubtitleBulkProgressText({completed,total,available,unavailable,error,unknown}){
  return `자막 확인 ${completed}/${total}개 · 발견 ${available} · 없음 ${unavailable} · 실패 ${error} · 미확인 ${unknown}`;
}
function renderEpisodeSubtitleState(row,snapshot){
  const state=row?.querySelector('.episode-subtitle-state'),button=row?.querySelector('.episode-subtitle-check');if(!state||!button)return;
  state.textContent=episodeSubtitleStateText(snapshot);state.dataset.status=snapshot?.status||'unknown';state.dataset.outcome=episodeSubtitleStateKind(snapshot);
  const sources=snapshot?.result?.sources||{};
  state.title=Object.entries(sources).map(([source,item])=>`${({kairan:'Kairan',csora:'Csora',anissia:'Anissia'}[source]||source)}: ${item?.status||'unknown'}${item?.reason?` (${item.reason})`:''}`).join(' · ')||state.textContent;
  button.textContent=snapshot?.status==='complete'?'다시':'확인';button.setAttribute('aria-label',`${row.dataset.episodeLabel||'회차'} 한글 자막 ${snapshot?.status==='complete'?'다시 확인':'확인'}`);
  button.disabled=snapshot?.status==='checking'||snapshot?.status==='queued';
}
function episodeRichRow(ep,index,anime){const unavailable=ep.playable===false,title=episodeTitle(ep),identity=episodeSubtitleIdentity(anime,ep);return `<div class="episode-row rich${unavailable?' unavailable':''}" data-availability-key="${escapeHtml(identity.key)}" data-episode-label="${escapeHtml(ep.name)}"><button class="episode-btn" data-index="${index}" ${unavailable?'disabled':''}><span class="episode-number">${escapeHtml(ep.name)}</span><span class="episode-copy"><b title="${escapeHtml(title)}">${escapeHtml(title)}</b>${ep.nativeTitle?`<small>${escapeHtml(ep.nativeTitle)}</small>`:''}<span class="episode-meta">${ep.dub?'<i class="episode-badge dub">더빙</i>':''}${ep.isFiller?'<i class="episode-badge filler">FILLER</i>':''}${ep.isRecap?'<i class="episode-badge recap">RECAP</i>':''}${ep.airedDate?`<time>${escapeHtml(ep.airedDate.split('T')[0])}</time>`:''}${unavailable?'<em>재생 불가</em>':''}</span><span class="episode-subtitle-state" data-status="unknown">한글 자막 미확인</span></span></button><span class="episode-row-actions"><button type="button" class="episode-subtitle-check" data-subtitle-index="${index}" aria-label="${escapeHtml(ep.name)} 한글 자막 확인" ${unavailable||!episodeSubtitleAvailability?'disabled':''}>확인</button><button class="episode-download" data-download-index="${index}" data-download-ref="${escapeHtml(episodeRef(ep))}" title="다운로드" aria-label="${escapeHtml(ep.name)} 다운로드" ${unavailable?'disabled':''}>${episodeDownloadMarkup(jobByRef(episodeRef(ep)))}</button></span></div>`}
function mountEpisodeList(container,{heading,episodes,anime,resolveKind='provider',onPlay}){
  const sortKey=`episodeNewestFirst:${anime.mal_id||anime.id}`,pageSize=anime.provider==='reanime'?100:50,section=document.createElement('div');let page=0,newestFirst=localStorage.getItem(sortKey)==='true';
  let activeOwner='';
  section.className='episode-section';container.append(section);
  const render=()=>{
    if(activeOwner){episodeSubtitleAvailability?.cancelOwner(activeOwner);episodeAvailabilityOwners.delete(activeOwner)}
    activeOwner=`episode-list-${++episodeAvailabilityOwnerSequence}`;episodeAvailabilityOwners.add(activeOwner);
    const ordered=newestFirst?episodes.slice().reverse():episodes,pages=Math.max(1,Math.ceil(ordered.length/pageSize));page=Math.min(page,pages-1);
    const label=ep=>escapeHtml(String(ep?.name??ep?.number??''));
    const pager=pages>1?`<div class="episode-pager">${Array.from({length:pages},(_,i)=>`<button type="button" data-page="${i}" class="${i===page?'selected':''}">${label(ordered[i*pageSize])}–${label(ordered[Math.min(ordered.length,(i+1)*pageSize)-1])}</button>`).join('')}</div>`:'';
    const currentPage=ordered.slice(page*pageSize,(page+1)*pageSize),rows=currentPage.map(ep=>episodeRichRow(ep,episodes.indexOf(ep),anime)).join('');
    section.innerHTML=`<div class="episode-block-head"><h3>${escapeHtml(heading)} <small>${episodes.length}화</small></h3><div class="episode-tools"><button type="button" class="episode-sort">${newestFirst?'최신화순':'오래된화순'}</button><button type="button" class="check-visible-subtitles">보이는 회차 자막 확인</button><button type="button" class="batch-download">${downloadIcon('offline')}<span>전체 저장</span></button></div></div><p class="episode-availability-progress" role="status" aria-live="polite" aria-atomic="true" aria-busy="false"></p>${pager}<div class="episode-list rich">${rows}</div>`;
    const update=(key,snapshot)=>{for(const row of section.querySelectorAll('.episode-row.rich'))if(row.dataset.availabilityKey===key)renderEpisodeSubtitleState(row,snapshot)};
    for(const row of section.querySelectorAll('.episode-row.rich')){const snapshot=episodeSubtitleAvailability?.get(row.dataset.availabilityKey);if(snapshot)renderEpisodeSubtitleState(row,snapshot)}
    section.querySelector('.episode-sort').onclick=()=>{newestFirst=!newestFirst;localStorage.setItem(sortKey,String(newestFirst));page=0;render()};
    section.querySelectorAll('[data-page]').forEach(button=>button.onclick=()=>{page=Number(button.dataset.page);render()});
    section.querySelectorAll('.episode-btn').forEach(button=>button.onclick=()=>{const ep=episodes[Number(button.dataset.index)];if(ep.playable===false){toast('Re:Anime에서 재생할 수 없는 회차입니다.');return}onPlay(ep)});
    section.querySelectorAll('.episode-subtitle-check').forEach(button=>button.onclick=()=>{
      const ep=episodes[Number(button.dataset.subtitleIndex)],identity=episodeSubtitleIdentity(anime,ep),row=button.closest('.episode-row');
      if(!row||!episodeSubtitleAvailability)return;
      const snapshot=episodeSubtitleAvailability.get(identity.key);
      renderEpisodeSubtitleState(row,snapshot||{status:'queued'});
      episodeSubtitleAvailability.check(identity,{owner:activeOwner,priority:10,refresh:snapshot?.status==='complete',onUpdate:(value,key)=>update(key,value)})
        .catch(()=>renderEpisodeSubtitleState(row,{status:'error'}));
    });
    section.querySelector('.check-visible-subtitles').onclick=async event=>{
      const button=event.currentTarget,progress=section.querySelector('.episode-availability-progress'),clip=$('#detailContent').getBoundingClientRect();
      const visible=[...section.querySelectorAll('.episode-row.rich')].filter(row=>{const rect=row.getBoundingClientRect();return rect.height>0&&rect.bottom>clip.top&&rect.top<clip.bottom&&!row.classList.contains('unavailable')});
      if(!visible.length){progress.textContent='화면에 확인할 수 있는 회차가 없습니다.';return}
      button.disabled=true;
      progress.setAttribute('aria-busy','true');
      const counts={completed:0,available:0,unavailable:0,error:0,unknown:0},updateProgress=()=>{
        if(section.querySelector('.episode-availability-progress')===progress)progress.textContent=episodeSubtitleBulkProgressText({...counts,total:visible.length});
      };
      updateProgress();
      try{
        await Promise.all(visible.map(async row=>{
          const index=Number(row.querySelector('.episode-btn')?.dataset.index),ep=episodes[index];
          if(!ep)return;
          const identity=episodeSubtitleIdentity(anime,ep),cached=episodeSubtitleAvailability.get(identity.key);
          let snapshot=cached?.status==='complete'?cached:null;
          if(!snapshot){
            renderEpisodeSubtitleState(row,{status:'queued'});
            try{snapshot=await episodeSubtitleAvailability.check(identity,{owner:activeOwner,priority:0,onUpdate:(value,key)=>update(key,value)})}
            catch{snapshot={status:'error'};renderEpisodeSubtitleState(row,snapshot)}
          }
          const outcome=episodeSubtitleStateKind(snapshot);
          counts[outcome in counts?outcome:'unknown']++;
          counts.completed++;
          updateProgress();
        }));
      }finally{
        if(section.querySelector('.check-visible-subtitles')===button)button.disabled=false;
        if(section.querySelector('.episode-availability-progress')===progress)progress.setAttribute('aria-busy','false');
        updateProgress();
      }
    };
    section.querySelectorAll('[data-download-index]').forEach(button=>button.onclick=()=>handleEpisodeDownload(anime,episodes[Number(button.dataset.downloadIndex)],resolveKind));
    section.querySelector('.batch-download').onclick=async()=>{const targets=episodes.filter(ep=>ep.playable!==false&&!jobByRef(episodeRef(ep)));for(const ep of targets)await queueEpisodeDownload(anime,ep,resolveKind);toast(`${targets.length}개 회차를 순서대로 저장합니다.`)};
    refreshEpisodeDownloadButtons();
  };
  render();
}
function relationLabel(value=''){return String(value).replace(/_/g,' ').toLowerCase().replace(/^./,c=>c.toUpperCase())}
function renderRelated(groups){
  const block=$('#relatedBlock'),tabs=$('#detailContent .detail-tabs');if(!block||!groups.length)return;
  block.replaceChildren(...groups.map(group=>{const el=document.createElement('div');el.className='related-group';el.innerHTML=`<h3>${escapeHtml(group.name)}${group.count?` <small>${group.count}</small>`:''}</h3><div class="poster-rail"></div>`;el.querySelector('.poster-rail').replaceChildren(...group.items.map(card));return el}));
  tabs.classList.remove('hidden');
}
function selectDetailTab(name){$$('#detailContent [data-detail-tab]').forEach(button=>{const selected=button.dataset.detailTab===name;button.classList.toggle('selected',selected);button.setAttribute('aria-selected',String(selected))});$('#episodeBlock')?.classList.toggle('hidden',name!=='episodes');$('#relatedBlock')?.classList.toggle('hidden',name!=='related')}

// Detail "재생" (Android DetailScreen): the most recently played episode of this anime,
// otherwise the first playable one.
function resumePosition(progress,mode='default'){
  const value=Number(progress);
  return Number.isFinite(value)&&value>0&&value<100&&(value<95||mode==='continue')?value:0;
}

function resumeAction(target,intent='primary'){
  const progress=Math.max(0,Math.min(100,Number(target?.progress)||0)),hasProgress=Boolean(target?.episode)&&progress>0&&progress<100;
  const primaryMode=hasProgress&&progress<95?'continue':'start-over',mode=intent==='alternate'?(primaryMode==='continue'?'start-over':'continue'):primaryMode;
  const episode=target?.episode,episodeDisplayName=episodeDisplayTitle(episode),episodeName=episode?(episodeDisplayName&&/[가-힣]/u.test(episodeDisplayName)?episodeDisplayName:`${episodeNumberOf(episode)||1}화`):'';
  const action=mode==='continue'?'이어보기':hasProgress?'처음부터':'재생';
  const options=mode==='continue'?{resumeMode:'continue',resumeProgress:progress}:{resumeProgress:0};
  if(mode==='continue'&&target?.crossProvider&&Number(target.positionSeconds)>0){
    options.resumeTransfer='provider';options.resumeSeconds=Number(target.positionSeconds);
    if(Number(target.durationSeconds)>0)options.resumeSourceDurationSeconds=Number(target.durationSeconds);
  }
  return {label:[episodeName,action].filter(Boolean).join(' '),showAlternate:hasProgress,options};
}

function bindResumeActions(primaryButton,alternateButton,target,playTarget){
  const primary=resumeAction(target),alternate=resumeAction(target,'alternate');
  if(target?.episode)primaryButton.innerHTML=playLabel(primary.label);
  alternateButton.classList.toggle('hidden',!alternate.showAlternate);alternateButton.textContent=alternate.label;alternateButton.setAttribute('aria-label',alternate.label);
  alternateButton.onclick=()=>playTarget(target.episode,alternate.options);
}

function trustedResumeGroupKey(group){
  const key=String(typeof group==='string'?group:group?.groupKey||'').trim();
  return /^(?:anilist|mal):[1-9]\d*$/.test(key)?key:'';
}

function resumeEpisode(anime,episodes,group=null){
  const playable=episodes.filter(ep=>ep.playable!==false),fallback=playable[0]||null;
  const sameProvider=(episode,item)=>{const current=episode?.provider||anime?.provider||'',saved=item?.episode?.provider||item?.anime?.provider||'';return !current||!saved||current===saved};
  const sameAnime=(episode,item)=>{const saved=item?.anime||{};if(saved.mal_id!=null&&anime?.mal_id!=null)return String(saved.mal_id)===String(anime.mal_id);const currentId=anime?.id,savedId=saved.id,currentProvider=anime?.provider||episode?.provider||'',savedProvider=saved.provider||item?.episode?.provider||'';return currentId!=null&&savedId!=null&&currentProvider!==''&&currentProvider===savedProvider&&String(currentId)===String(savedId)};
  const differentAnime=item=>{const saved=item?.anime||{};if(saved.mal_id!=null&&anime?.mal_id!=null)return String(saved.mal_id)!==String(anime.mal_id);return saved.id!=null&&anime?.id!=null&&String(saved.id)!==String(anime.id)};
  const sameAddress=(episode,saved)=>{const address=item=>String(item?.url||item?.token||'');return Boolean(address(episode))&&address(episode)===address(saved)};
  const numberOf=ep=>Number(ep.number??String(ep.name).match(/\d+/)?.[0]);
  const exactMatches=(episode,item)=>{if(!sameProvider(episode,item)||differentAnime(item))return false;if(sameAnime(episode,item))return episodeRef(episode)===episodeRef(item.episode)||(Number.isFinite(numberOf(item.episode))&&numberOf(episode)===numberOf(item.episode)&&!episode.dub===!item.episode.dub);return sameAddress(episode,item.episode)};
  const groupKey=trustedResumeGroupKey(group);
  const sourceRecordBelongsToGroup=item=>{
    if(!groupKey)return false;
    if(item?.workIdentityKey===groupKey)return true;
    const provider=item?.episode?.provider||item?.anime?.provider||'';
    const savedIds=[item?.anime?.id,item?.anime?.mal_id,item?.episode?.animeId,item?.episode?.seriesId].filter(value=>value!=null).map(String);
    return Boolean(provider&&savedIds.length&&(group?.sourceItems||[]).some(source=>{
      if(source?.provider!==provider)return false;
      const sourceIds=[source.id,source.mal_id].filter(value=>value!=null).map(String);
      return sourceIds.some(id=>savedIds.includes(id));
    }));
  };
  const strictEpisodeNumber=episode=>{
    const direct=Number(episode?.number);
    if(Number.isFinite(direct)&&direct>0)return direct;
    const label=String(episode?.name||'').trim();
    return /^\d+(?:\.\d+)?$/.test(label)?Number(label):0;
  };
  const crossProviderEpisodeMatches=(episode,item)=>{
    const previous=item?.episode,currentProvider=episode?.provider||anime?.provider||'',previousProvider=previous?.provider||item?.anime?.provider||'';
    if(!currentProvider||!previousProvider||currentProvider===previousProvider||!sourceRecordBelongsToGroup(item))return false;
    const currentNumber=strictEpisodeNumber(episode),savedNumber=strictEpisodeNumber(previous);
    if(!currentNumber||!savedNumber||currentNumber!==savedNumber||Boolean(episode?.dub)!==Boolean(previous?.dub))return false;
    for(const field of ['seasonNumber','season','episodeType','kind']){
      const current=String(episode?.[field]??'').trim().toLowerCase(),saved=String(previous?.[field]??'').trim().toLowerCase();
      if((field==='episodeType'||field==='kind')&&Boolean(current)!==Boolean(saved))return false;
      if(current&&saved&&current!==saved)return false;
    }
    for(const field of ['special','isSpecial','isOva','isMovie']){
      if(Boolean(episode?.[field])!==Boolean(previous?.[field])&&(episode?.[field]===true||previous?.[field]===true))return false;
    }
    return true;
  };
  const exact=state.history.find(item=>item.episode&&playable.some(episode=>exactMatches(episode,item)));
  const cross=exact?null:state.history.find(item=>item.episode&&playable.some(episode=>crossProviderEpisodeMatches(episode,item)));
  const last=exact||cross;
  if(!last)return {episode:fallback,resume:false,progress:0,matched:false};
  const crossProvider=!exact,episode=playable.find(candidate=>(crossProvider?crossProviderEpisodeMatches(candidate,last):exactMatches(candidate,last)))||fallback;
  const savedProgress=Math.max(0,Math.min(100,Number(last.progress)||0)),positionSeconds=Number(last.positionSeconds),durationSeconds=Number(last.durationSeconds);
  const transferable=crossProvider&&Number.isFinite(positionSeconds)&&positionSeconds>0&&savedProgress>0&&savedProgress<100;
  const progress=crossProvider?(transferable?savedProgress:0):savedProgress;
  // Resuming below 95% stays automatic; near-complete episodes expose an explicit resume choice.
  return {episode,resume:resumePosition(progress)>0,progress,matched:true,crossProvider,
    positionSeconds:transferable?Math.floor(positionSeconds):null,
    durationSeconds:Number.isFinite(durationSeconds)&&durationSeconds>0?Math.floor(durationSeconds):null};
}

function linkkfResumeTarget(anime,servers){
  const server=servers.find(item=>resumeEpisode(anime,item.episodes).matched)||servers[0];
  return {...resumeEpisode(anime,server?.episodes||[]),episodes:server?.episodes||[]};
}

// A story the source gives in English (Re:Anime, Miruro, Animenosub) in Korean from TMDB, when a TMDB key is set and it
// has one ('' otherwise, and the source's text stays).
const koreanOverview=a=>/[가-힣]/.test(a?.synopsis||'')||!a?(Promise.resolve('')):window.lilac.animeOverview({provider:a.provider||'',id:a.id??null,mal_id:a.mal_id??null,title:a.title||'',title_english:a.title_english||'',title_japanese:a.title_japanese||'',romaji:a.romaji||''}).catch(()=>'');
const detailArtworkCache=new Map();
function detailArtworkFor(a){
  if(typeof window.lilac?.animeArtwork!=='function')return Promise.resolve({banner:'',logo:null});
  const provider=String(a?.provider||'jikan'),id=String(a?.id??a?.mal_id??''),theme=document.body.classList.contains('light')?'light':'dark';
  const key=`${provider}:${id}:${theme}${a?.title_japanese?':ja':''}${a?.anilistId?':al':''}`;
  if(!detailArtworkCache.has(key)){
    const request=window.lilac.animeArtwork({provider,id:a?.id??null,mal_id:a?.mal_id??null,title:a?.title||'',title_english:a?.title_english||'',title_japanese:a?.title_japanese||'',romaji:a?.romaji||'',type:a?.type||'',anilistId:a?.anilistId||null,malId:a?.malId||null}).then(async({banner='',logos=[]}={})=>{
      const light=theme==='light',logo=(Array.isArray(logos)?logos:[]).slice().sort((x,y)=>light?(x.light??0)-(y.light??0):(y.light??0)-(x.light??0))[0];
      const load=url=>url?displayImage(url).then(src=>new Promise(resolve=>{const image=new Image();image.onload=()=>resolve(src);image.onerror=()=>resolve('');image.src=src})):Promise.resolve('');
      const [bannerUrl,logoUrl]=await Promise.all([load(banner),load(logo?.url)]);
      return {banner:bannerUrl,logo:logoUrl?{url:logoUrl,contrast:light?(logo.light??0)>.7:(logo.light??1)<.35}:null};
    }).catch(()=>({banner:'',logo:null}));
    detailArtworkCache.set(key,request);
    if(detailArtworkCache.size>120)detailArtworkCache.delete(detailArtworkCache.keys().next().value);
  }
  return detailArtworkCache.get(key);
}
function applyDetailArtwork(art,token){
  if(!art||openDetail.token!==token)return;
  const hero=$('#detailContent .detail-hero'),title=$('#detailContent .detail-info h1');
  if(art.banner&&hero){hero.style.backgroundImage=`url(${JSON.stringify(art.banner)})`;hero.classList.add('banner')}
  if(art.logo&&title){
    let logo=title.previousElementSibling?.classList.contains('detail-logo')?title.previousElementSibling:null;
    if(!logo){logo=document.createElement('img');logo.className='detail-logo';logo.alt='';title.before(logo)}
    logo.src=art.logo.url;logo.classList.toggle('contrast',art.logo.contrast);title.classList.add('under-logo');
  }
}

// Home spotlight: up to five shows. The large poster is the one described; a smaller one switches to it, and the
// bar under the large one moves on to the next when it fills (it waits while the pointer or focus is on the hero).
let heroPicks=[],heroIndex=0;
function renderHero(list,label){const hero=$('#hero'),withArt=list.filter(a=>imageOf(a));heroPicks=(withArt.length?withArt:list).slice(0,5);hero.classList.remove('skeleton');hero.querySelector('.hero-label').textContent=label;hero.querySelector('.hero-picks').replaceChildren(...heroPicks.map((a,i)=>{const pick=document.createElement('button');pick.type='button';pick.className='hero-pick';pick.setAttribute('aria-label',titleOf(a));pick.innerHTML='<span class="hero-pick-art"></span><span class="hero-pick-progress"><i></i></span>';setBackgroundImage(pick.querySelector('.hero-pick-art'),imageOf(a));pick.onclick=()=>i===heroIndex?openDetail(a.mal_id):showHero(i);pick.querySelector('.hero-pick-progress i').addEventListener('animationend',()=>{if(heroPicks.length>1&&!matchMedia('(prefers-reduced-motion: reduce)').matches)showHero((heroIndex+1)%heroPicks.length)});return pick}));showHero(0)}
function showHero(index){
  const a=heroPicks[index];if(!a)return;heroIndex=index;
  const hero=$('#hero'),libraryButton=hero.querySelector('.library-toggle'),key=animeTitleKey(a),heading=hero.querySelector('h1'),original=$('#heroOriginalTitle');
  setBackgroundImage(hero.querySelector('.hero-backdrop'),imageOf(a));
  hero.querySelector('.hero-count').textContent=heroPicks.length>1?`${String(index+1).padStart(2,'0')} / ${String(heroPicks.length).padStart(2,'0')}`:'';
  $$('#hero .hero-pick').forEach((pick,i)=>{pick.classList.toggle('active',i===index);pick.setAttribute('aria-current',String(i===index))});
  const copy=hero.querySelector('.hero-copy');copy.classList.remove('swap');void copy.offsetWidth;copy.classList.add('swap');
  titleAnime.set(key,a);heading.textContent=titleOf(a);heading.dataset.titleFor=key;
  const native=originalTitleOf(a);original.textContent=native;original.hidden=!native;original.dataset.originalTitleFor=key;
  const episodeMeta=LilacAnimeMeta.episodeLabel(a);
  hero.querySelector('.hero-meta').innerHTML=[a.score?`<span class="hero-score">★ ${escapeHtml(String(a.score))}</span>`:'',a.year?`<span>${escapeHtml(String(a.year))}</span>`:'',a.type?`<span class="hero-badge">${escapeHtml(a.type)}</span>`:'',episodeMeta?`<span>${escapeHtml(episodeMeta)}</span>`:''].join('');
  const heroCopy=hero.querySelector('p:not(#heroOriginalTitle)'),heroKey=key,showHeroCopy=text=>{text=cleanSynopsis(text);if(!text||heading.dataset.titleFor!==heroKey)return false;heroCopy.textContent=text;return true};
  let heroKorean=/[가-힣]/.test(a.synopsis||'');heroCopy.textContent='';showHeroCopy(a.synopsis);
  koreanOverview(a).then(text=>{if(showHeroCopy(text))heroKorean=true});
  if(!a.synopsis)heroDetail(a).then(detail=>{if(!heroKorean)showHeroCopy(detail?.synopsis)}).catch(()=>{});
  hero.querySelector('.primary').onclick=()=>openDetail(a.mal_id);updateLibraryButton(libraryButton,saved(a.mal_id));libraryButton.onclick=e=>toggleLibrary(a,e.currentTarget);
}
// Catalogue rows carry no synopsis; the hero asks the same source the detail page uses, and shows it in whatever
// language it comes in until a Korean overview turns up.
function heroDetail(a){const id=String(a.mal_id);if(id.startsWith('linkkf:'))return window.lilac.linkkfDetail(id.slice(7)).then(r=>r?.data);if(/^(animenosub|reanime|miruro|ohli24|linkani):/.test(id))return window.lilac.providerDetail(a).then(r=>r?.data);return window.lilac.detail(id).then(r=>r?.data)}
function cleanSynopsis(text){return String(text||'').replace(/<[^>]*>/g,' ').replace(/\s*[(\[](?:Source|출처)[^)\]]*[)\]]\s*$/i,'').replace(/\s+/g,' ').trim()}
const WORK_SOURCE_PREFERENCES_KEY='dinoWorkProviderChoices';
const detailSourceDiscoveryCache=new Map();
function sourcePreferenceKeys(group){return [...new Set([...(Array.isArray(group?.preferenceKeys)?group.preferenceKeys:[]),group?.workIdentityKey,group?.groupKey].map(value=>String(value||'').trim()).filter(Boolean))]}
function readWorkSourcePreference(group){try{const saved=JSON.parse(localStorage.getItem(WORK_SOURCE_PREFERENCES_KEY)||'{}'),keys=sourcePreferenceKeys(group);return keys.map(key=>saved[key]).filter(value=>value&&LilacIntegratedSearch.PROVIDERS.includes(value.provider)).sort((a,b)=>(Number(b.at)||0)-(Number(a.at)||0))[0]||null}catch{return null}}
function saveWorkSourcePreference(group,item){if(!group||!item?.provider)return false;try{const saved=JSON.parse(localStorage.getItem(WORK_SOURCE_PREFERENCES_KEY)||'{}'),record={provider:item.provider,sourceId:String(item.mal_id||''),at:Date.now()};for(const key of sourcePreferenceKeys(group))saved[key]=record;const trimmed=Object.fromEntries(Object.entries(saved).sort((a,b)=>(Number(b[1]?.at)||0)-(Number(a[1]?.at)||0)).slice(0,200));localStorage.setItem(WORK_SOURCE_PREFERENCES_KEY,JSON.stringify(trimmed));return true}catch{return false}}
function detailSourcePickerMarkup(group,activeSource){
  const items=group?.sourceItems||[],failed=(group?.sourceSearchStatuses||[]).filter(status=>status.state==='failed'||status.state==='partial');if(items.length<2&&!group?.sourceSearchPending&&!failed.length)return '';
  const providerCounts=new Map();items.forEach(item=>providerCounts.set(item.provider,(providerCounts.get(item.provider)||0)+1));
  const pending=group?.sourceSearchPending?'<small class="source-search-note">같은 작품의 다른 공급원을 확인 중입니다.</small>':'',failedNote=failed.length?`<small class="source-search-note">확인 실패: ${escapeHtml(failed.map(status=>SOURCE_LABELS[status.provider]||status.provider).join(', '))}</small>`:'';
  return `<section class="detail-source-picker" aria-label="작품 공급원 선택"><b>공급원 · 회차 목록</b><div role="group" aria-label="공급원 선택">${items.map((item,index)=>{const id=String(item.mal_id),extra=providerCounts.get(item.provider)>1?` · ${item.year||`목록 ${index+1}`}`:'';return `<button type="button" data-detail-source="${escapeHtml(id)}" data-detail-provider="${escapeHtml(item.provider)}" aria-pressed="${id===String(activeSource.mal_id)&&item.provider===activeSource.provider}">${escapeHtml(SOURCE_LABELS[item.provider]||item.provider)}${escapeHtml(extra)}</button>`}).join('')}</div>${pending||failedNote}</section>`;
}
function bindDetailSourcePicker(group){
  if(!group)return;
  $$('#detailContent [data-detail-source]').forEach(button=>button.onclick=()=>openDetail(button.dataset.detailSource,{groupKey:group.groupKey,sourceId:button.dataset.detailSource,rememberSource:true,preferredSourceProvider:button.dataset.detailProvider,sourceGroup:group}));
}
function refreshDetailSourcePicker(group){
  if(openDetail.currentGroupKey!==group?.groupKey)return;
  const active=group.sourceItems?.find(item=>String(item.mal_id)===String(openDetail.currentSourceId)&&item.provider===openDetail.currentSourceProvider)||group.sourceItems?.[0],picker=$('#detailContent .detail-source-picker');
  if(!active){picker?.remove();return}
  const markup=detailSourcePickerMarkup(group,active);
  if(!markup){picker?.remove();return}
  const box=document.createElement('div');box.innerHTML=markup;const replacement=box.firstElementChild;
  if(picker)picker.replaceWith(replacement);else $('#detailContent .detail-meta')?.before(replacement);
  bindDetailSourcePicker(group);
}
function detailSourceLookupKey(anime){
  const anilist=Number(anime?.anilistId||anime?.anilist_id)||0,mal=Number(anime?.malId||anime?.mal_id_external)||0;
  return anilist?`anilist:${anilist}`:mal?`mal:${mal}`:`source:${anime?.provider||''}:${anime?.id||anime?.mal_id||''}`;
}
async function discoverDetailSources(group,anime){
  if(!group?.sourceSearchPending||!anime||!LilacIntegratedSearch.PROVIDERS.includes(anime.provider))return;
  if(group.sourceSearchPromise)return group.sourceSearchPromise;
  const request=Symbol('detail-source-search');group.sourceSearchRequest=request;
  const operation=(async()=>{
    const baseItem={...anime,mal_id:group.sourceItems?.[0]?.mal_id||anime.mal_id,provider:group.sourceSearchBaseProvider||anime.provider,id:group.sourceSearchBaseId||anime.id};
    const lookupKey=detailSourceLookupKey(baseItem),cached=detailSourceDiscoveryCache.get(lookupKey),now=Date.now();
    let result=cached&&now-cached.savedAt<cached.ttl?cached.result:null;
    if(!result){
      const variantPromise=typeof window.lilac.titleVariants==='function'?window.lilac.titleVariants(titleOf(baseItem)).then(values=>Array.isArray(values)?values.slice(0,3):[]).catch(()=>[]):Promise.resolve([]);
      const aliases=[anime.title_japanese,anime.title_english,anime.romaji,anime.title_native,anime.title_original,...(Array.isArray(anime.synonyms)?anime.synonyms:[])].filter(value=>value&&String(value).trim()!==titleOf(baseItem));
      aliases.push(...await variantPromise);
      const terms=[...new Set(aliases.map(value=>String(value).trim()).filter(Boolean))].slice(0,2);
      result=await LilacIntegratedSearch.searchProviders({
        providers:LilacIntegratedSearch.PROVIDERS.filter(provider=>provider!==baseItem.provider),
        query:titleOf(baseItem),terms,concurrency:3,
        search:(provider,text,offset,options)=>window.lilac.providerCatalog(provider,text,offset??0,'',options),
        localSearch:async()=>null
      });
      const hasFailure=result.statuses.some(status=>status.state==='failed'||status.state==='partial');
      detailSourceDiscoveryCache.set(lookupKey,{savedAt:Date.now(),ttl:hasFailure?60000:10*60*1000,result});
      while(detailSourceDiscoveryCache.size>100)detailSourceDiscoveryCache.delete(detailSourceDiscoveryCache.keys().next().value);
    }
    if(group.sourceSearchRequest!==request||openDetail.currentGroupKey!==group.groupKey)return;
    for(const item of result.items)rememberAnime(item);
    const groups=LilacIntegratedSearch.groupResults([baseItem,...result.items],state.source),match=groups.find(candidate=>candidate.sourceItems?.some(item=>item.provider===baseItem.provider&&String(item.mal_id)===String(baseItem.mal_id)));
    group.sourceItems=match?.sourceItems||[baseItem];
    group.sourceCount=new Set(group.sourceItems.map(item=>item.provider)).size;
    group.preferenceKeys=[...new Set([...(group.preferenceKeys||[]),...(match?.preferenceKeys||[])])];
    group.sourceSearchStatuses=result.statuses;
    group.sourceSearchPending=false;group.sourceSearchResolved=true;
    refreshDetailSourcePicker(group);
    const savedPreference=readWorkSourcePreference(group);
    if(savedPreference){
      const preferred=group.sourceItems.find(item=>item.provider===savedPreference.provider&&(!savedPreference.sourceId||String(item.mal_id)===String(savedPreference.sourceId)))||group.sourceItems.find(item=>item.provider===savedPreference.provider);
      if(preferred&&String(preferred.mal_id)!==String(openDetail.currentSourceId)){
        await openDetail(preferred.mal_id,{groupKey:group.groupKey,sourceId:preferred.mal_id});return;
      }
      if(!preferred){
        const status=result.statuses.find(item=>item.provider===savedPreference.provider),label=SOURCE_LABELS[savedPreference.provider]||savedPreference.provider;
        toast(status?.state==='failed'||status?.state==='partial'?`${label} 연결 상태를 확인하지 못해 현재 공급원으로 열었습니다.`:`이전 ${label} 선택에서 같은 작품을 확인하지 못해 현재 공급원으로 열었습니다.`);
      }
    }
  })();
  const promise=operation.finally(()=>{if(group.sourceSearchPromise===promise)group.sourceSearchPromise=null});
  group.sourceSearchPromise=promise;
  return promise;
}
function detailPlaybackInfoMarkup(anime,providerDetail){
  if(!window.LilacDetailPlaybackInfo)return '';
  const summary=window.LilacDetailPlaybackInfo.summarize(anime,providerDetail,state.history,recentProviderPlaybackAttempts);
  if(!summary)return '';
  const lookup=summary.lookupStatus==='failed'?'회차 조회 실패':summary.lookupStatus==='unqueried'?'회차 미조회':`회차 ${summary.episodeCount}개`;
  const facts=[lookup,summary.latestEpisodeNumber?`최신 ${summary.latestEpisodeNumber}화`:'' ].filter(Boolean);
  const qualityLabel=summary.qualityEpisode?(summary.qualityEpisode.number?`${summary.qualityEpisode.number}화에서 확인`:summary.qualityEpisode.name?`${summary.qualityEpisode.name}에서 확인`:'재생에서 확인'):'';
  facts.push(...[qualityLabel,summary.resolution,summary.format].filter(Boolean));
  const playbackLabels={checking:'재생 확인 중',confirmed:'재생 확인됨',failed:'재생 실패',restricted:'공급원 접근 제한',unchecked:'재생 시 확인'};
  const playback=summary.playbackStatus==='none'?'':`${summary.playbackEpisode?`${summary.playbackEpisode} `:''}${playbackLabels[summary.playbackStatus]||playbackLabels.unchecked}`;
  const resume=summary.resume?`이어보기 ${summary.resume.episode}화${summary.resume.positionSeconds?` · ${window.LilacDetailPlaybackInfo.formatPosition(summary.resume.positionSeconds)}`:''}`:'';
  const secondary=[playback,resume].filter(Boolean).join(' · ');
  return `<div class="detail-playback-info" aria-label="공급원 회차 및 확인된 재생 정보"><span>${facts.map(escapeHtml).join(' · ')}</span>${secondary?`<small>${escapeHtml(secondary)}</small>`:''}</div>`;
}
function detailGroupForOpen(id,groupKey='',providedGroup=null){
  let group=groupKey?searchGroupsByKey.get(groupKey):null;
  if(!group&&groupKey&&providedGroup?.groupKey===groupKey&&Array.isArray(providedGroup.sourceItems)
    &&providedGroup.sourceItems.some(item=>String(item?.mal_id??item?.id??'')===String(id))){
    group=providedGroup;searchGroupsByKey.set(groupKey,group);
  }
  if(!group&&state.contentSourceMode==='integrated'){
    const anime=animeById(id);
    if(anime&&LilacIntegratedSearch.PROVIDERS.includes(anime.provider)){
      group=LilacIntegratedSearch.groupResults([anime],state.source)[0]||null;
      if(group){group.workIdentityKey=group.groupKey;group.groupKey=`detail-source:${anime.mal_id||anime.id}:${Date.now()}`;group.sourceSearchBaseProvider=anime.provider;group.sourceSearchBaseId=anime.id;group.sourceSearchPending=true;group.sourceSearchResolved=false;group.sourceSearchStatuses=[];searchGroupsByKey.set(group.groupKey,group)}
    }
  }
  return group;
}
async function openDetail(id,{groupKey='',sourceId='',rememberSource=false,preferredSourceProvider='',sourceGroup=null}={}) {
  cancelPendingPlaybackLookups();
  const group=detailGroupForOpen(id,groupKey,sourceGroup);
  renderedIntegratedSearchGroups=null;
  const savedPreference=group?readWorkSourcePreference(group):null,requestedSourceId=sourceId||savedPreference?.sourceId||'',groupSource=group?LilacIntegratedSearch.chooseSource(group,{provider:sourceId?'all':currentSearchFilter,preferredProvider:state.source,sourceId:requestedSourceId,preferredSourceProvider:preferredSourceProvider||(sourceId?'':savedPreference?.provider)}):null;
  if(group&&!groupSource){toast('이 검색 결과에서 선택할 수 있는 공급원을 찾지 못했습니다.');return;}
  const savedProviderUnavailable=Boolean(savedPreference&&!group.sourceSearchPending&&!group.sourceItems?.some(item=>item.provider===savedPreference.provider));
  if(rememberSource&&groupSource)saveWorkSourcePreference(group,groupSource);
  if(groupSource){id=groupSource.mal_id;rememberAnime(groupSource)}
  const dialog=$('#detailDialog'),token=Symbol(id);openDetail.token=token;openDetail.currentToken=token;openDetail.currentGroupKey=group?.groupKey||'';openDetail.currentSourceId=String(id);openDetail.currentSourceProvider=groupSource?.provider||preferredSourceProvider||'';$('#detailContent').innerHTML='<div class="empty-state"><p>작품 정보를 불러오는 중...</p></div>';if(!dialog.open)dialog.showModal();$('#detailContent').scrollTop=0;
  try {
    const isLinkkf=String(id).startsWith('linkkf:');
    const known=groupSource||animeById(id),isExternal=Boolean(known&&LilacIntegratedSearch.PROVIDERS.includes(known.provider))||/^(animenosub|reanime|miruro|ohli24|linkani):/.test(String(id));
    if(isExternal&&!known)throw new Error('작품 정보를 찾지 못했습니다. 목록에서 다시 선택해 주세요.');
    const providerResult=isExternal?await window.lilac.providerDetail(known).catch(()=>({data:known,episodes:null,error:true})):null;
    const {data:a}=isLinkkf?await window.lilac.linkkfDetail(String(id).slice(7)):isExternal?providerResult:await window.lilac.detail(id);if(openDetail.token!==token)return;if(savedProviderUnavailable)toast(`이전 ${SOURCE_LABELS[savedPreference.provider]||savedPreference.provider} 선택을 찾지 못해 ${SOURCE_LABELS[a.provider]||a.provider}로 열었습니다.`);if(group?.sourceSearchPending){const base=group.sourceItems?.[0];if(base){const enriched={...base,...a,provider:group.sourceSearchBaseProvider||a.provider,id:group.sourceSearchBaseId||a.id,mal_id:base.mal_id};const enrichedGroup=LilacIntegratedSearch.groupResults([enriched],state.source)[0];group.sourceItems=[enriched];group.preferenceKeys=[...new Set([...(group.preferenceKeys||[]),...(enrichedGroup?.preferenceKeys||[])])];knownAnime.set(String(enriched.mal_id),enriched)}}const savedSource=group?.sourceItems.find(item=>state.library.some(savedItem=>String(savedItem.mal_id)===String(item.mal_id))),isSaved=Boolean(savedSource)||saved(a.mal_id),libraryItem=savedSource||a,isReAnime=a.provider==='reanime';
    const meta=[a.type,a.year,a.status,a.aired,LilacAnimeMeta.episodeLabel(a),(a.studios||[]).slice(0,2).map(x=>x.name).join(', ')].filter(Boolean).map(x=>escapeHtml(String(x))).join(' · ');
    const adultIdentity=adultCatalogIdentity(a),adultManual=adultIdentity?readAdultCatalogOverrides(store).get(adultIdentity.workKey)||null:null;
    const adultClassification=adultIdentity?classifyAdultCatalogItem(a,{verifiedMetadata:readAdultCatalogMetadata(),manual:adultManual}):null;
    const adultPanel=adultIdentity?adultClassificationPanelMarkup(a,adultClassification,adultManual):'';
    $('#detailContent').innerHTML=`<div class="detail-hero"></div><div class="detail-body"><img alt=""><div class="detail-info"><span class="eyebrow">${escapeHtml(a.type||'ANIME')} · ${a.score?`★ ${a.score}`:isLinkkf?'LINKKF':'평점 없음'}</span><h1 ${titleAttr(a)}>${escapeHtml(titleOf(a))}</h1>${originalTitleMarkup(a,'detail-native','p')}${group?detailSourcePickerMarkup(group,groupSource||a):''}${group?detailPlaybackInfoMarkup(a,providerResult?.episodes):''}${meta?`<p class="detail-meta">${meta}</p>`:''}<p class="detail-stats hidden"></p><div class="tags">${(a.genres||[]).slice(0,5).map(g=>`<span>${escapeHtml(g.name)}</span>`).join('')}</div><p class="detail-synopsis">${escapeHtml(a.synopsis||'등록된 줄거리가 없습니다.')}</p><div class="detail-actions"><button class="primary detail-play" ${providerResult?.unavailable?'disabled':''}>${providerResult?.unavailable?'현재 재생 불가':isLinkkf?'회차 불러오기':playLabel('플레이어 열기')}</button><button class="ghost detail-save library-toggle ${isSaved?'saved':''}">${heartIcon()}<span>내 목록</span></button>${a.url?'<button class="ghost detail-web"><svg class="external-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/></svg><span>작품 정보</span></button>':''}</div><div class="detail-tabs hidden" role="tablist"><button type="button" role="tab" data-detail-tab="episodes" class="selected" aria-selected="true">회차</button><button type="button" role="tab" data-detail-tab="related" aria-selected="false">관련 작품</button></div><div id="episodeBlock" class="episode-block">${providerResult?.unavailable?'<p class="episode-loading">현재 제공처에 영상이 없는 작품입니다. 설정에서 다른 콘텐츠 소스를 선택해 주세요.</p>':''}</div><div id="relatedBlock" class="related-block hidden"></div></div></div>`;
    if(adultPanel)$('#detailContent .tags')?.insertAdjacentHTML('afterend',adultPanel);
    if(adultIdentity)bindAdultClassificationControls(a,token);
    setBackgroundImage($('#detailContent .detail-hero'),imageOf(a));detailArtworkFor(a).then(art=>applyDetailArtwork(art,token));koreanOverview(a).then(text=>{const p=$('#detailContent .detail-synopsis');if(text&&p&&openDetail.token===token){p.textContent=text;p.title='줄거리: TMDB'}});setImageSource($('#detailContent .detail-body img'),imageOf(a));
    bindDetailSourcePicker(group);
    if(group){
      const infoMarkup=detailPlaybackInfoMarkup(a,providerResult),info=$('#detailContent .detail-playback-info');
      if(info)info.outerHTML=infoMarkup;else if(infoMarkup)$('#detailContent .detail-source-picker')?.insertAdjacentHTML('afterend',infoMarkup);
    }
    if(isExternal&&providerResult?.error){$('.detail-play').disabled=true;$('#episodeBlock').innerHTML='<p class="episode-loading">회차 목록 조회에 실패했습니다. 다른 공급원을 선택해 볼 수 있습니다.</p>'}
    else if(isExternal&&Array.isArray(providerResult?.episodes)&&!providerResult.episodes.length&&!providerResult.unavailable)$('#episodeBlock').innerHTML='<p class="episode-loading">현재 확인된 회차가 없습니다.</p>';
    if(group?.sourceSearchPending)discoverDetailSources(group,a).catch(()=>{});
    $$('#detailContent [data-detail-tab]').forEach(button=>button.onclick=()=>selectDetailTab(button.dataset.detailTab));
    const resumeChoiceButton=document.createElement('button');resumeChoiceButton.type='button';resumeChoiceButton.className='ghost detail-resume-choice hidden';resumeChoiceButton.textContent='처음부터';resumeChoiceButton.setAttribute('aria-label','이어보기 선택');$('.detail-actions').insertBefore(resumeChoiceButton,$('.detail-save'));
    const updateResumeActions=(target,playTarget)=>bindResumeActions($('.detail-play'),resumeChoiceButton,target,playTarget);
    const playProvider=(ep,playbackOptions={})=>{
      const episodes=Array.isArray(providerResult?.episodes)?providerResult.episodes:[];
      const belongsToSource=ep?.provider===a.provider&&episodes.includes(ep)
        &&(ep.animeId==null||String(ep.animeId)===String(a.id));
      if(!belongsToSource){toast('선택한 공급원의 회차를 확인하지 못했습니다.');return Promise.resolve(false)}
      dialog.close();
      return resolveIntoPlayer(()=>window.lilac.providerResolve(ep),`${titleOf(a)} · ${ep.name||ep.number}화`,{episode:ep,subtitleTitle:titleOf(a),image:imageOf(a),comparisonEpisodes:nearbyEpisodes(episodes,ep),seriesEpisodes:episodes,anime:normalize(a),workIdentityKey:trustedResumeGroupKey(group),...playbackOptions},titleOf(a),ep.number||1);
    };
    if(isExternal&&providerResult.episodes?.length&&!providerResult.unavailable){const target=resumeEpisode(a,providerResult.episodes,group);if(target.episode)updateResumeActions(target,playProvider)}
    if(isExternal&&providerResult.episodes?.length)mountEpisodeList($('#episodeBlock'),{heading:'회차',episodes:providerResult.episodes,anime:a,onPlay:playProvider});
    if((isReAnime||a.provider==='miruro')&&a.related?.length){const groups=new Map();a.related.forEach(item=>{const name=relationLabel(item.relationType)||'관련 작품';if(!groups.has(name))groups.set(name,[]);groups.get(name).push(item)});renderRelated([...groups].map(([name,items])=>({name,items})))}
    const showStats=stats=>{if(!stats||openDetail.token!==token)return;const el=$('#detailContent .detail-stats');el.textContent=`조회수 오늘 ${stats.day.toLocaleString()} · 주간 ${stats.week.toLocaleString()} · 월간 ${stats.month.toLocaleString()} · 전체 ${stats.total.toLocaleString()}`;el.classList.remove('hidden')};
    if(isLinkkf){
      window.lilac.linkkfExtras(normalize(a)).then(({stats,related})=>{if(openDetail.token!==token)return;showStats(stats);renderRelated(related||[])}).catch(()=>{});
      // Android records a view once the detail page has stayed open for 9 seconds, then refreshes the counters.
      setTimeout(()=>{if(openDetail.token===token&&dialog.open)window.lilac.linkkfRecordView(a.id).then(showStats).catch(()=>{})},9000);
    }
    const playLinkkf=(ep,episodes,playbackOptions={})=>{const episodeNumber=Number(String(ep.name).match(/\d+/)?.[0]||1);dialog.close();return resolveIntoPlayer(()=>window.lilac.linkkfResolve(ep),`${titleOf(a)} · ${ep.name}화`,{episode:ep,subtitleTitle:titleOf(a),image:imageOf(a),seriesEpisodes:episodes,resolveKind:'linkkf',anime:normalize(a),...playbackOptions},titleOf(a),episodeNumber)};
    // Linkkf episodes load with the page, like Android, so "재생" can resume the last played one.
    let linkkfServers=null;
    if(isLinkkf){
      const block=$('#episodeBlock'),playButton=$('.detail-play');playButton.disabled=true;playButton.innerHTML=playLabel('재생');block.innerHTML='<p class="episode-loading">Linkkf 회차 서버에 연결하는 중...</p>';
      window.lilac.linkkfEpisodes(a.id).then(servers=>{
        if(openDetail.token!==token)return;linkkfServers=servers;block.replaceChildren();
        if(!servers.length){block.innerHTML='<p class="episode-loading">등록된 회차가 없습니다.</p>';return}
        servers.forEach(server=>mountEpisodeList(block,{heading:server.name,episodes:server.episodes,anime:a,resolveKind:'linkkf',onPlay:ep=>playLinkkf(ep,server.episodes)}));
        const target=linkkfResumeTarget(a,servers);if(target.episode){playButton.disabled=false;updateResumeActions(target,(ep,options)=>playLinkkf(ep,target.episodes,options))}
      }).catch(e=>{if(openDetail.token===token){block.innerHTML=`<p class="episode-loading">${escapeHtml(e.message)}</p>`}});
    }
    $('.detail-play').onclick=async()=>{
      if(isExternal){const target=resumeEpisode(a,providerResult.episodes||[],group);if(target.episode)await playProvider(target.episode,resumeAction(target).options);else toast(providerResult.unavailable?'현재 제공처에 영상이 없는 작품입니다.':'회차 목록을 불러오지 못했습니다. 작품 정보 버튼으로 제공처 상태를 확인해 주세요.');return;}
      if(!isLinkkf){dialog.close();$('#playerTitle').textContent=titleOf(a);switchView('player');return;}
      const target=linkkfServers?linkkfResumeTarget(a,linkkfServers):null;if(target?.episode)await playLinkkf(target.episode,target.episodes,resumeAction(target).options);
    };
    $('.detail-save').onclick=e=>toggleLibrary(libraryItem,e.currentTarget);
    $('.detail-web')?.addEventListener('click',()=>window.lilac.openExternal(a.url));
  } catch(e){if(openDetail.token===token)$('#detailContent').innerHTML=`<div class="empty-state"><h3>정보를 불러오지 못했어요</h3><p>${escapeHtml(e.message)}</p></div>`;}
}

async function playLatestEpisode(anime){
  const number=Number(anime?.latestEpisodeNumber);if(!anime||!Number.isInteger(number)||number<=0)return;
  cancelPendingPlaybackLookups();const requestId=++latestEpisodeRequestId,playerRequest=playbackRequestId;
  try{
    const result=await window.lilac.providerDetail(anime),data=result?.data||anime,episodes=result?.episodes||[];
    if(requestId!==latestEpisodeRequestId||playerRequest!==playbackRequestId)return;
    const episode=episodes.find(item=>item?.provider===anime.provider&&Number(item.number)===number&&item.playable!==false);
    if(!episode){toast(`${number}화는 현재 공급원에서 재생 가능한 회차로 확인되지 않았습니다.`);openDetail(anime.mal_id);return}
    const title=titleOf(data),context={episode,subtitleTitle:title,image:imageOf(data),anime:data,seriesEpisodes:episodes,comparisonEpisodes:nearbyEpisodes(episodes,episode),resolveKind:'provider'};
    resolveIntoPlayer(()=>window.lilac.providerResolve(episode),`${title} · ${episodeTitle(episode)}`,context,title,number);
  }catch(error){if(requestId===latestEpisodeRequestId&&playerRequest===playbackRequestId)toast(`최신 회차를 불러오지 못했습니다: ${String(error?.message||error).replace(/^Error invoking remote method '[^']+': (?:Error: )?/, '')}`)}
}

function renderIntegratedSearchCards(){
  const groups=LilacIntegratedSearch.filterGroups(currentSearchGroups,currentSearchFilter);
  const grid=$('#searchGrid');
  if(renderedIntegratedSearchGroups!==currentSearchGroups){grid.replaceChildren(...currentSearchGroups.map(card));renderedIntegratedSearchGroups=currentSearchGroups}
  const visible=new Set(groups);currentSearchGroups.forEach((group,index)=>{const node=grid.children[index];if(node)node.hidden=!visible.has(group)});
  renderIntegratedSearchEmpty(groups);
}
function renderIntegratedSearchEmpty(groups){
  const panel=$('#searchEmpty');if(!panel)return;
  const title=$('#searchEmptyTitle'),description=$('#searchEmptyDescription');if(!title||!description)return;
  const visible=Boolean(currentSearchQuery)&&!groups.length;
  panel.classList.toggle('hidden',!visible);if(!visible)return;
  const failed=currentSearchStatuses.filter(status=>status.state==='failed'),partial=currentSearchStatuses.filter(status=>status.state==='partial');
  if(failed.length===currentSearchStatuses.length&&currentSearchStatuses.length){
    title.textContent='검색 결과를 불러오지 못했어요';
    description.textContent='모든 통합 공급원이 응답하지 않았습니다. 연결 상태를 확인한 뒤 검색을 다시 시작해 주세요.';
  }else if(currentSearchFilter!=='all'){
    title.textContent=`${SOURCE_LABELS[currentSearchFilter]||'선택한 공급원'} 결과가 없어요`;
    description.textContent='다른 공급원 결과도 보려면 공급원 필터에서 전체를 선택해 주세요.';
  }else{
    title.textContent='검색 결과가 없어요';
    description.textContent=partial.length?'일부 공급원이 응답하지 않아 결과가 적을 수 있습니다. 원제나 다른 제목 표기도 시도해 보세요.':'원제, 번역 제목 또는 다른 표기로 다시 찾아보세요.';
  }
}
function hideIntegratedSearchFilters(){const container=$('#searchProviderFilters');container?.classList.add('hidden');container?.replaceChildren();$('#searchEmpty')?.classList.add('hidden')}
function applyIntegratedSearchResult(result){
  const items=Array.isArray(result?.items)?result.items:[];
  currentSearchItems=items;
  currentSearchTitleVariantEvidence=Array.isArray(result?.titleVariantEvidence)?result.titleVariantEvidence:[];
  for(const item of items)rememberAnime(item);
  currentSearchStatuses=Array.isArray(result?.statuses)?result.statuses:[];searchGroupsByKey.clear();
  window.DinoPatchSettings?.recordProviderStatuses?.(currentSearchStatuses);
  if(state.contentSourceMode!=='integrated'){
    currentSearchGroups=[];hideIntegratedSearchFilters();renderCards('#searchGrid',items);
    const status=currentSearchStatuses.find(value=>value.provider===state.source),issue=status?.state==='failed'?' · 검색 실패':status?.state==='partial'?' · 일부 검색 실패':status?.state==='skipped'?' · 검색 생략':'';
    $('#searchStatus').textContent=`“${currentSearchQuery}” 검색 결과 ${items.length}개 · ${SOURCE_LABELS[state.source]||state.source}${issue}`;
    return;
  }
  const matchItems=items.map(item=>({...item,displayTitle:titleOf(item)}));
  currentSearchGroups=LilacIntegratedSearch.rankGroups(
    LilacIntegratedSearch.groupResults(matchItems,state.source),currentSearchQuery,
    {titleVariantEvidence:result?.titleVariantEvidence});
  for(const group of currentSearchGroups)searchGroupsByKey.set(group.groupKey,group);
  renderIntegratedSearchFilters();renderIntegratedSearchCards();updateIntegratedSearchStatus();
}
function updateIntegratedSearchStatus(){
  const groups=LilacIntegratedSearch.filterGroups(currentSearchGroups,currentSearchFilter),failed=currentSearchStatuses.filter(status=>status.state==='failed'),partial=currentSearchStatuses.filter(status=>status.state==='partial'),skipped=currentSearchStatuses.filter(status=>status.state==='skipped');
  const checked=currentSearchStatuses.filter(status=>status.state==='ready'||status.state==='partial').length;
  const resultText=currentSearchFilter==='all'?`${groups.length}개 작품 · ${checked}/${currentSearchStatuses.length}개 공급원 확인 완료`:`${SOURCE_LABELS[currentSearchFilter]||currentSearchFilter} 결과 ${groups.length}개`;
  const issues=[failed.length?`${failed.map(status=>SOURCE_LABELS[status.provider]||status.provider)} 확인 실패`:'' ,partial.length?`${partial.map(status=>SOURCE_LABELS[status.provider]||status.provider)} 일부 검색 실패`:'' ,skipped.length?`${skipped.map(status=>SOURCE_LABELS[status.provider]||status.provider)} 검색 생략`:'' ].filter(Boolean);
  const state=failed.length===currentSearchStatuses.length&&currentSearchStatuses.length?'error':issues.length?'warning':'ready';
  setIntegratedSearchStatus(`“${currentSearchQuery}” 검색 결과 ${resultText}${issues.length?` · ${issues.join(' · ')}`:''}`,state,false);
}
function renderIntegratedSearchFilters(){
  const container=$('#searchProviderFilters'),groups=currentSearchGroups;
  container.replaceChildren();container.classList.remove('hidden');
  const add=(provider,label,count,status='ready')=>{
    const entry=document.createElement('div');entry.className='search-provider-entry';
    const button=document.createElement('button');button.type='button';button.className='search-provider-chip';button.dataset.provider=provider;button.dataset.state=status;button.setAttribute('aria-pressed',String(currentSearchFilter===provider));
    const suffix=status==='failed'?' · 확인 실패':status==='partial'?' · 일부 실패':status==='skipped'?' · 검색 생략':` · ${count}`;
    const labelElement=document.createElement('span');labelElement.className='search-provider-chip-label';labelElement.textContent=label;
    const detailElement=document.createElement('span');detailElement.className='search-provider-chip-detail';detailElement.textContent=status==='failed'?'실패':status==='partial'?'일부 실패':status==='skipped'?'생략':`${count}개`;
    button.setAttribute('aria-label',`${label}${suffix}`);button.title=`${label}${suffix}`;button.append(labelElement,detailElement);button.addEventListener('click',()=>{currentSearchFilter=provider;container.querySelectorAll('.search-provider-chip').forEach(item=>item.setAttribute('aria-pressed',String(item===button)));renderIntegratedSearchCards();updateIntegratedSearchStatus()});entry.append(button);
    if(status==='failed'||status==='partial'){
      const retry=document.createElement('button'),retryBusy=activeIntegratedSearchRetryProvider!==null;retry.type='button';retry.className='search-provider-retry';retry.dataset.retryProvider=provider;retry.disabled=retryBusy;retry.textContent=retryBusy?(activeIntegratedSearchRetryProvider===provider?'검색 중…':'대기 중'):'재시도';retry.setAttribute('aria-label',`${label} 공급원 다시 검색`);retry.setAttribute('aria-busy',String(retryBusy&&activeIntegratedSearchRetryProvider===provider));retry.title=retryBusy?(activeIntegratedSearchRetryProvider===provider?`${label} 검색 중`:'다른 공급원 재시도가 끝나면 다시 검색할 수 있습니다.'):`${label}만 다시 검색`;retry.addEventListener('click',event=>{event.stopPropagation();retryIntegratedSearchProvider(provider,retry)});entry.append(retry);
    }
    container.append(entry);
  };
  add('all','전체',groups.length);
  for(const status of currentSearchStatuses){const count=LilacIntegratedSearch.filterGroups(groups,status.provider).length;add(status.provider,SOURCE_LABELS[status.provider]||status.provider,count,status.state)}
  container.setAttribute('aria-label','검색 결과 공급원 필터');
}
function restoreIntegratedSearchRetryFocus(provider,container){
  const retries=Array.from(container?.querySelectorAll?.('.search-provider-retry')||[]),filters=Array.from(container?.querySelectorAll?.('.search-provider-chip')||[]);
  const target=retries.find(button=>button.dataset.retryProvider===provider)||filters.find(button=>button.dataset.provider===provider)||filters.find(button=>button.dataset.provider==='all');
  target?.focus?.();
}

async function retryIntegratedSearchProvider(provider,triggerButton=null){
  if(state.contentSourceMode!=='integrated'||!currentSearchQuery||activeIntegratedSearchRetryProvider!==null)return;
  const priorStatus=currentSearchStatuses.find(status=>status.provider===provider);
  const allowedProviders=contentSearchProviders(state.contentSourceMode,state.source);
  if(!priorStatus||!['failed','partial'].includes(priorStatus.state)||!allowedProviders.includes(provider))return;
  activeIntegratedSearchController?.abort();
  const controller=typeof AbortController==='function'?new AbortController():null;
  const token=doSearch.token=(doSearch.token||0)+1;
  activeIntegratedSearchRetryProvider=provider;
  if(controller)activeIntegratedSearchController=controller;
  const retryContainer=$('#searchProviderFilters'),retryButton=triggerButton||retryContainer?.querySelector?.(`[data-retry-provider="${provider}"]`);
  const restoreFocus=Boolean(retryButton&&document.activeElement===retryButton);
  for(const button of retryContainer?.querySelectorAll?.('.search-provider-retry')||[]){button.disabled=true;button.textContent=button.dataset.retryProvider===provider?'검색 중…':'대기 중';button.setAttribute('aria-busy',String(button.dataset.retryProvider===provider))}
  if(retryButton){retryButton.disabled=true;retryButton.textContent='검색 중…';retryButton.setAttribute('aria-busy','true')}
  const label=SOURCE_LABELS[provider]||provider;
  setIntegratedSearchStatus(`${$('#searchStatus').textContent} · ${label} 다시 검색 중`,'loading',true);
  try{
    const retry=await LilacIntegratedSearch.searchProviders({
      providers:[provider],query:currentSearchQuery,concurrency:2,
      signal:controller?.signal||null,
      search:(source,text,offset,options)=>source==='linkkf'?window.lilac.linkkfSearch(text):window.lilac.providerCatalog(source,text,offset??0,'',options),
      localSearch:searchKoreanCatalog
    });
    if(token!==doSearch.token||controller?.signal?.aborted)return;
    activeIntegratedSearchRetryProvider=null;
    applyIntegratedSearchResult(LilacIntegratedSearch.mergeProviderRetryResults({
      items:currentSearchItems,statuses:currentSearchStatuses,
      titleVariantEvidence:currentSearchTitleVariantEvidence
    },retry,provider));
  }catch(error){
    if(token!==doSearch.token||controller?.signal?.aborted||error?.name==='AbortError')return;
    activeIntegratedSearchRetryProvider=null;
    renderIntegratedSearchFilters();updateIntegratedSearchStatus();
    setIntegratedSearchStatus(`${$('#searchStatus').textContent} · ${label} 재시도 실패`,'warning',false);
  }finally{
    if(activeIntegratedSearchRetryProvider===provider){
      activeIntegratedSearchRetryProvider=null;
      if(token===doSearch.token){renderIntegratedSearchFilters();updateIntegratedSearchStatus()}
    }
    if(retryButton){retryButton.disabled=false;retryButton.textContent='재시도';retryButton.setAttribute('aria-busy','false')}
    if(restoreFocus&&token===doSearch.token&&state.contentSourceMode==='integrated')restoreIntegratedSearchRetryFocus(provider,retryContainer);
    if(activeIntegratedSearchController===controller)activeIntegratedSearchController=null;
  }
}

async function loadIntegratedSearchTitleVariants(lilac,query,signal){
  let evidence=null;
  if(typeof lilac?.titleVariantEvidence==='function'){
    try{
      const value=await Promise.resolve().then(()=>lilac.titleVariantEvidence(query,{signal}));
      if(value&&typeof value==='object'&&!Array.isArray(value))evidence=value;
    }catch(error){if(signal?.aborted||error?.name==='AbortError')throw error;}
  }
  let terms=Array.isArray(evidence?.terms)?evidence.terms:null;
  if(!terms&&typeof lilac?.titleVariants==='function'){
    try{
      const value=await Promise.resolve().then(()=>lilac.titleVariants(query,{signal}));
      if(Array.isArray(value))terms=value;
    }catch(error){if(signal?.aborted||error?.name==='AbortError')throw error;}
  }
  return {terms:terms||[],evidence:Array.isArray(evidence?.evidence)?evidence.evidence:[]};
}

function setIntegratedSearchStatus(message,state,busy=false){
  const status=$('#searchStatus');
  if(!status)return;
  status.textContent=message;
  if(status.dataset)status.dataset.state=state;
  status.setAttribute?.('aria-busy',String(Boolean(busy)));
}

function normalizeSearchText(value){return String(value||'').normalize('NFKC').toLowerCase().replace(/\s+/g,' ').trim()}
function nextRecentSearches(history,query,limit=10){
  const label=String(query||'').trim(),items=[label,...(Array.isArray(history)?history:[])].filter(value=>typeof value==='string').map(value=>value.trim()).filter(Boolean),seen=new Set();
  return items.filter(value=>{const key=normalizeSearchText(value);if(!key||seen.has(key))return false;seen.add(key);return true}).slice(0,limit);
}
function buildSearchSuggestionData(query,animeItems,recentSearches,getKnownTitles=()=>({}),language='ko',limit=5){
  const candidates=[],seen=new Set(),englishLabels=new Map();
  for(const item of Array.isArray(animeItems)?animeItems:[]){
    if(!item||typeof item!=='object')continue;
    const known=getKnownTitles(item)||{},fields=[known.ko,known.en,item.title,item.title_english,item.title_japanese,item.title_native,item.title_romaji].filter(value=>typeof value==='string'&&value.trim());
    const identity=item.mal_id!=null?'mal:'+item.mal_id:(item.provider||'jikan')+':'+(item.id??fields[0]);
    if(seen.has(identity))continue;
    seen.add(identity);
    const korean=typeof known.ko==='string'&&known.ko.trim()?known.ko.trim():[item.title_korean,item.title_ko,item.korean_title,item.titleKo].find(value=>typeof value==='string'&&value.trim())?.trim();
    const english=[known.en,item.title_english,item.title].find(value=>typeof value==='string'&&value.trim())?.trim();
    const display=[korean,item.displayTitle,item.title].find(value=>typeof value==='string'&&/[가-힣]/u.test(value.trim()))?.trim()||fields[0];
    if(display&&english)englishLabels.set(normalizeSearchText(display),english);
    candidates.push({...item,...(korean?{title_korean:korean}:{}),...(known.en?{title_english:known.en}:{})});
  }
  const rows=LilacIntegratedSearch.searchAutocompleteRows(query,candidates,recentSearches,limit);
  if(language!=='en')return rows;
  return {...rows,anime:rows.anime.map(item=>{
    const label=englishLabels.get(normalizeSearchText(item.label))||item.label;
    return {...item,label,query:label};
  })};
}
const searchAutocompleteControls=[];
function searchAnimeCandidates(){return [...(state.current||[]),...(state.season||[]),...(state.top||[]),...(state.airing||[]),...(state.latestEpisodes||[]).map(item=>item?.anime||item),...(state.quarterShows||[]),...(state.library||[]),...(state.history||[]).map(item=>item?.anime).filter(Boolean),...knownAnime.values()]}
function renderSearchAutocomplete(control){
  const query=control.input.value,rows=buildSearchSuggestionData(query,searchAnimeCandidates(),state.recentSearches,item=>displayTitles.get(animeTitleKey(item))||{},'ko'),list=control.list,popup=control.popup;list.replaceChildren();list.dataset.activeIndex='-1';control.input.removeAttribute('aria-activedescendant');let optionIndex=0;
  const addGroup=(heading,items)=>{if(!items.length)return;const label=document.createElement('div');label.className='search-suggestion-heading';label.setAttribute('role','presentation');label.textContent=heading;list.append(label);for(const item of items){const option=document.createElement('button');option.type='button';option.className='search-suggestion-option';option.id=`${control.input.id}-suggestion-${optionIndex}`;option.dataset.searchQuery=item.query;option.dataset.suggestionIndex=String(optionIndex);option.setAttribute('role','option');option.setAttribute('aria-selected','false');const title=document.createElement('span');title.className='search-suggestion-title';title.textContent=item.label;option.append(title);if(item.detail){const detail=document.createElement('small');detail.textContent=item.detail;option.append(detail)}list.append(option);optionIndex++}};
  addGroup('최근 검색어',rows.recent);addGroup('작품',rows.anime);const clear=control.popup.querySelector('[data-clear-search-history]');clear.hidden=!state.recentSearches.length;popup.classList.toggle('hidden',optionIndex===0);control.input.setAttribute('aria-expanded',String(optionIndex>0));
}
function refreshSearchAutocomplete(){for(const control of searchAutocompleteControls)if(!control.popup.classList.contains('hidden'))renderSearchAutocomplete(control)}
function closeSearchAutocomplete(){for(const control of searchAutocompleteControls){control.popup.classList.add('hidden');control.input.setAttribute('aria-expanded','false');control.input.removeAttribute('aria-activedescendant')}}
function saveRecentSearch(query){state.recentSearches=nextRecentSearches(state.recentSearches,query);try{store.set('recentSearches',state.recentSearches)}catch{}closeSearchAutocomplete()}
function setActiveSearchSuggestion(control,index){const options=[...control.list.querySelectorAll('[role="option"]')];if(!options.length)return;const next=Math.max(0,Math.min(options.length-1,index));options.forEach((option,i)=>option.setAttribute('aria-selected',String(i===next)));control.list.dataset.activeIndex=String(next);control.input.setAttribute('aria-activedescendant',options[next].id);options[next].scrollIntoView?.({block:'nearest'})}
function bindSearchAutocomplete(inputId,listId){const input=$(`#${inputId}`),popup=input.parentElement.querySelector('.search-suggestions'),list=$(`#${listId}`),control={input,popup,list,composing:false,lastCompositionValue:null};searchAutocompleteControls.push(control);
  input.addEventListener('focus',()=>{if(!control.composing)renderSearchAutocomplete(control)});
  input.addEventListener('compositionstart',()=>{control.composing=true;closeSearchAutocomplete()});
  input.addEventListener('compositionend',()=>{control.composing=false;control.lastCompositionValue=input.value;renderSearchAutocomplete(control)});
  input.addEventListener('input',event=>{if(control.composing||event.isComposing)return;const completedValue=control.lastCompositionValue;control.lastCompositionValue=null;if(completedValue!==null&&completedValue===input.value)return;renderSearchAutocomplete(control)});
  input.addEventListener('keydown',event=>{if(control.composing||event.isComposing||event.keyCode===229)return;const isOpen=!control.popup.classList.contains('hidden');if(event.key==='ArrowDown'||event.key==='ArrowUp'){if(!isOpen)renderSearchAutocomplete(control);const count=control.list.querySelectorAll('[role="option"]').length;if(!count)return;event.preventDefault();const current=Number(control.list.dataset.activeIndex||-1);setActiveSearchSuggestion(control,current<0?(event.key==='ArrowDown'?0:count-1):current+(event.key==='ArrowDown'?1:-1));return}if(event.key==='Escape'&&isOpen){closeSearchAutocomplete();return}if(event.key==='Enter'){const index=Number(control.list.dataset.activeIndex||-1),option=control.list.querySelector(`[data-suggestion-index="${index}"]`);doSearch(option?.dataset.searchQuery||input.value)}});
  popup.addEventListener('pointerdown',event=>{if(event.target.closest('[role="option"]'))event.preventDefault()});popup.addEventListener('click',event=>{const option=event.target.closest('[role="option"]');if(option){doSearch(option.dataset.searchQuery);return}if(event.target.closest('[data-clear-search-history]')){state.recentSearches=[];try{store.set('recentSearches',[])}catch{}refreshSearchAutocomplete();toast('최근 검색 기록을 지웠어요.')}});
}
document.addEventListener('pointerdown',event=>{for(const control of searchAutocompleteControls)if(!control.popup.parentElement.contains(event.target)){control.popup.classList.add('hidden');control.input.setAttribute('aria-expanded','false');control.input.removeAttribute('aria-activedescendant')}});
async function doSearch(query) {
  query=query.trim();if(!query)return;cancelPendingPlaybackLookups();activeIntegratedSearchController?.abort();activeIntegratedSearchController=null;activeIntegratedSearchRetryProvider=null;saveRecentSearch(query);switchView('search');$('#pageSearch').value=query;$('#globalSearch').value=query;setIntegratedSearchStatus(state.contentSourceMode==='integrated'?'모든 통합 공급원에서 검색 중...':`${SOURCE_LABELS[state.source]||state.source}에서 검색 중...`,'loading',true);$('#searchGrid').replaceChildren();hideIntegratedSearchFilters();$('#filterMore').classList.add('hidden');$('#filterBar').classList.add('hidden');$('#filterPanel').classList.add('hidden');
  const token=doSearch.token=(doSearch.token||0)+1;let requestController=null;currentSearchQuery=query;currentSearchFilter='all';currentSearchGroups=[];currentSearchItems=[];currentSearchStatuses=[];currentSearchTitleVariantEvidence=[];searchGroupsByKey.clear();$('#searchProviderFilters').replaceChildren();$('#searchProviderFilters').classList.add('hidden');
  try{
    if(state.contentSourceMode!=='integrated'&&state.source==='linkkf'){
      const result=await window.lilac.linkkfSearch(query);if(token!==doSearch.token)return;
      const items=Array.isArray(result?.data)?result.data:[];for(const item of items)rememberAnime(item);renderCards('#searchGrid',items);hideIntegratedSearchFilters();setIntegratedSearchStatus(`“${query}” 검색 결과 ${items.length}개 · Linkkf`,'ready',false);return;
    }
    requestController=typeof AbortController==='function'?new AbortController():null;
    if(requestController)activeIntegratedSearchController=requestController;
    const searchOptions={
      providers:contentSearchProviders(state.contentSourceMode,state.source),
      concurrency:6,
      signal:requestController?.signal||null,
      search:(provider,text,offset,options)=>provider==='linkkf'?window.lilac.linkkfSearch(text):window.lilac.providerCatalog(provider,text,offset??0,'',options),
      localSearch:searchKoreanCatalog
    };
    const first=await LilacIntegratedSearch.searchProviders({...searchOptions,query});if(token!==doSearch.token)return;
    const titleVariantSearch=window.DinoPatchSettings?.get('patch01.titleVariantSearch')!==false;
    const missingProviders=titleVariantSearch?LilacIntegratedSearch.providersNeedingTitleVariants(first,searchOptions.providers,query):[];
    if(!missingProviders.length){applyIntegratedSearchResult(first);return}
    setIntegratedSearchStatus(`${$('#searchStatus').textContent} · 다른 제목 표기 준비 중`,'loading',true);
    const variantData=await loadIntegratedSearchTitleVariants(window.lilac,query,requestController?.signal);if(token!==doSearch.token)return;
    const variants=variantData.terms;
    const terms=LilacIntegratedSearch.titleVariantTerms({query,variants,limit:3});
    if(!terms.length){applyIntegratedSearchResult(first);return}
    setIntegratedSearchStatus($('#searchStatus').textContent.replace('다른 제목 표기 준비 중','다른 제목 표기도 찾는 중'),'loading',true);
    let extra;
    try{extra=await LilacIntegratedSearch.searchProviders({...searchOptions,providers:missingProviders,query:'',terms,
      titleVariantEvidence:Array.isArray(variantData?.evidence)?variantData.evidence:[],localSearch:async()=>null})}
    catch(error){if(token!==doSearch.token)return;applyIntegratedSearchResult(first);setIntegratedSearchStatus(`${$('#searchStatus').textContent} · 다른 제목 표기 검색은 실패했어요`,'warning',false);return}
    if(token!==doSearch.token)return;
    applyIntegratedSearchResult(LilacIntegratedSearch.mergeSearchResults(first,extra));
  }catch(error){if(token===doSearch.token){const cancelled=requestController?.signal?.aborted||error?.name==='AbortError';setIntegratedSearchStatus(cancelled?'검색을 취소했습니다.':`검색 준비 실패: ${String(error?.message||error).replace(/^Error invoking remote method '[^']+': (?:Error: )?/,'')}`,cancelled?'idle':'error',false);}}
  finally{if(activeIntegratedSearchController===requestController)activeIntegratedSearchController=null;}
}

function showPendingPlayer(name,context={}){
  cancelPendingPlaybackLookups();const video=$('#video');
  if(hlsPlayer){hlsPlayer.destroy();hlsPlayer=null;}
  video.pause();video.removeAttribute('src');video.load();
  currentPlaybackContext={...context,resolving:true};clearSubtitle();renderSubtitleSheet();skipSegments=[];activeSkip=null;currentHistoryKey=null;
  enterPlayer();showPlayerControls();
  $('#immersivePlayer').classList.remove('is-playing');$('#playerEmpty').classList.remove('hidden');
  $('#playerDiagnosticActions').classList.add('hidden');$('#playerDiagnosticStatus').textContent='';
  $('.player-spinner').classList.remove('hidden');
  $('#playerEmpty p').textContent='영상 서버에 연결하고 있어요';$('#playerTitle').textContent=name;updatePlayerTitle();$('#playerMeta').textContent='재생 준비 중';
  $('#downloadStatus').textContent='영상 주소를 확인하는 중...';$('#subtitleState').textContent='영상 연결 후 자막을 확인합니다.';renderSubtitleTracks();
  return ++playbackRequestId;
}


// Animenosub / Miruro: SUB servers have English burned in, RAW ones none. A server picked in the player is used again;
// otherwise RAW when this episode has a Korean subtitle (saved, or found online within 8 s), else SUB. A show whose
// earlier episode had one found online goes RAW at once, without waiting for the search.
const videoServerKey=provider=>`${provider||'animenosub'}Server`;
const KOREAN_SHOWS_KEY='koreanSubtitleShows';
function koreanShows(){try{return JSON.parse(localStorage.getItem(KOREAN_SHOWS_KEY)||'[]')}catch{return []}}
async function resolveWithVideoServer(episode,koreanSearch,anime,options={},resolve=request=>window.lilac.providerResolve(request)){
  const picked=options.serverOverride||localStorage.getItem(videoServerKey(episode.provider))||'';let prefer=options.onlyServerKind||'sub';
  const show=anime?.id?`${anime.provider||episode.provider}:${anime.id}`:'';
  if(!options.serverOverride)koreanSearch.then(found=>{if(!found||!show)return;const list=koreanShows().filter(key=>key!==show);list.unshift(show);try{localStorage.setItem(KOREAN_SHOWS_KEY,JSON.stringify(list.slice(0,300)))}catch{}});
  if(!picked&&!options.serverOverride){
    const saved=await window.lilac.savedSubtitles(episodeRef(episode)).catch(()=>[]);
    if(saved.some(entry=>entry.source!=='provider')||(show&&koreanShows().includes(show)))prefer='raw';
    else{
      const korean=Promise.race([koreanSearch,new Promise(resolve=>setTimeout(()=>resolve(null),8000))]);
      const first=await resolve({...episode,server:'',prefer:'sub',failedServers:options.failedServers||[]}).catch(error=>({error}));
      const kind=first.servers?.find(server=>server.label===first.server)?.kind;
      if(!first.error&&['raw','soft'].includes(kind))return first;
      if(!await korean){if(first.error)throw first.error;return first}
      prefer='raw';
    }
  }
  return resolve({...episode,server:picked,prefer,onlyServerKind:options.onlyServerKind||'',excludeVideoServers:options.excludeVideoServers||[],serverOnly:Boolean(options.serverOnly)});
}
function recordPlayerFailure(failure={}){playerFailureHistory.push(window.LilacPlayerDiagnostics.createEntry({context:currentPlaybackContext,failure}));if(playerFailureHistory.length>5)playerFailureHistory.shift()}
function playbackHttpStatus(failure={}){
  const direct=Number(failure.httpStatus||failure.statusCode||failure.status||failure.response?.code||failure.response?.status);
  if(Number.isInteger(direct)&&direct>=100&&direct<=599)return direct;
  const text=String(failure.message||failure.details||failure.error?.message||'');
  const match=text.match(/\b(?:HTTP\s*)?(401|403)\b/i);
  return match?Number(match[1]):0;
}
function trackProviderPlaybackAttempt(context,status,httpStatus=0){
  const anime=context?.anime,episode=context?.episode,helper=window.LilacDetailPlaybackInfo;
  if(!helper||!LilacIntegratedSearch?.PROVIDERS.includes(anime?.provider)||anime.provider!==episode?.provider||anime.id==null||!helper?.sameEpisode)return;
  const identity={provider:anime.provider,id:String(anime.id),year:anime.year||'',season:anime.season||'',type:anime.type||''};
  const attempt={anime:identity,episode,status,httpStatus:Number(httpStatus)||0,updated:Date.now()};
  const index=recentProviderPlaybackAttempts.findIndex(item=>helper.sameWork(identity,{anime:item.anime,episode:item.episode})&&helper.sameEpisode(episode,item.episode));
  if(index>=0)recentProviderPlaybackAttempts.splice(index,1);
  recentProviderPlaybackAttempts.unshift(attempt);
  recentProviderPlaybackAttempts=recentProviderPlaybackAttempts.slice(0,40);
  if(['confirmed','failed','restricted'].includes(status)){
    const historyItem=state.history.find(item=>helper.sameWork(identity,item)&&helper.sameEpisode(episode,item.episode));
    if(historyItem){historyItem.playbackStatus=status;historyItem.playbackStatusUpdated=attempt.updated;store.set('history',state.history)}
  }
}
function markUnfinishedProviderPlayback(){
  const helper=window.LilacDetailPlaybackInfo,context=currentPlaybackContext;
  if(!helper||!context?.episode||!context?.anime)return;
  const attempt=recentProviderPlaybackAttempts.find(item=>helper.sameWork(context.anime,{anime:item.anime,episode:item.episode})&&helper.sameEpisode(context.episode,item.episode));
  if(attempt?.status==='checking')trackProviderPlaybackAttempt(context,'unverified');
}
function showPlayerFailure(message,failure={}){
  const status=playbackHttpStatus(failure),sourceEpisode=Boolean(currentPlaybackContext.episode?.provider&&currentPlaybackContext.anime?.provider===currentPlaybackContext.episode.provider);
  if(sourceEpisode)trackProviderPlaybackAttempt(currentPlaybackContext,sourceEpisode&&[401,403].includes(status)?'restricted':'failed',status);
  recordPlayerFailure(failure);$('#playerEmpty').classList.remove('hidden');$('.player-spinner').classList.add('hidden');$('#playerEmpty p').textContent=message;$('#playerDiagnosticActions').classList.remove('hidden');$('#playerDiagnosticStatus').textContent='';showPlayerControls()
}
async function copyPlayerDiagnostics(){
  const status=$('#playerDiagnosticStatus');
  try{
    const app=await window.lilac.appDiagnosticInfo().catch(()=>({}));
    await window.lilac.copyText(window.LilacPlayerDiagnostics.formatReport({app,entries:playerFailureHistory}));
    status.textContent='오류 정보가 복사됐어요. 직접 확인한 뒤 필요한 곳에 붙여넣으세요.';
  }catch{status.textContent='오류 정보를 복사하지 못했습니다.'}
}
$('#copyPlayerDiagnostics').addEventListener('click',copyPlayerDiagnostics);
function matchPreservedSubtitleTrack(tracks,wanted){
  if(!Array.isArray(tracks)||!wanted)return null;
  const items=tracks.filter(track=>track&&typeof track==='object');
  const url=String(wanted.url||'');
  if(url){const exact=items.find(track=>String(track.url||'')===url);if(exact)return exact}
  const label=String(wanted.label||'').trim(),language=String(wanted.language||'').trim().toLowerCase();
  if(!label&&!language)return null;
  const matches=items.filter(track=>
    (!label||String(track.label||'').trim()===label)&&
    (!language||String(track.language||'').trim().toLowerCase()===language));
  return matches.length===1?matches[0]:null;
}
async function resolveIntoPlayer(resolver,name,context={},subtitleTitle='',episode=1){
  trackProviderPlaybackAttempt(context,'checking');
  const requestId=showPendingPlayer(name,context);
  const searchTitle=subtitleTitle||context.subtitleTitle||name.split(' · ')[0];
  // Old LinkAni history can still point at a completed local video with Korean subtitles already present.
  const koreanSearch=context.serverOverride?Promise.resolve(null):['ohli24','linkani'].includes(context.episode?.provider)?Promise.resolve(null):onlineSubtitleFor(searchTitle,episode,context.anime?{provider:context.anime.provider,id:context.anime.id,title:context.anime.title||context.anime.title_english||'',anilistId:context.anime.anilistId||null,malId:context.anime.malId||null}:null).catch(()=>null);
  try{
    // A download whose video is not there (moved, the drive unplugged) plays online instead.
    const job=context.episode?jobByRef(episodeRef(context.episode)):null,downloaded=job&&!job.missing?job:null;
    const automaticServer=context.serverOverride&&['reanime','animenosub','miruro'].includes(context.episode?.provider);
    const preparedRef=context.episode?episodeRef(context.episode):'',ready=preparedRef&&!context.miruroFailedServers?.length?preparedStreams.get(preparedRef):null;
    if(preparedRef){preparedStreams.delete(preparedRef);if(preparedNext===preparedRef)preparedNext=''}
    const prepared=ready&&!downloaded&&await window.lilac.streamAlive(ready.url,ready.headers||{}).catch(()=>false)?ready:null;
    if(requestId!==playbackRequestId)return;
    const stream=downloaded?.status==='completed'?{...await window.lilac.playDownload(downloaded.id),downloaded:true}:prepared||(['animenosub','miruro'].includes(context.episode?.provider)?await resolveWithVideoServer(context.episode,koreanSearch,context.anime,context):automaticServer?await window.lilac.providerResolve({...context.episode,server:context.serverOverride,prefer:context.onlyServerKind,onlyServerKind:context.onlyServerKind,excludeVideoServers:context.excludeVideoServers||[],serverOnly:Boolean(context.serverOnly)}):await resolver());
    if(requestId!==playbackRequestId)return;
    if(await window.lilac.useEpisodeStream(context.episode,stream.downloaded?null:stream)===false)throw new Error('선택한 영상 서버 정보를 적용하지 못했습니다. 다시 시도해 주세요.');
    if(requestId!==playbackRequestId)return;
    if(context.serverOverride&&stream.server&&stream.server!==context.serverOverride)throw new Error('요청한 자동 대체 서버를 선택하지 못했습니다.');
    const offlineEpisodes=downloaded?.status==='completed'?downloadedSeries(downloaded):[];
    const streamUrl=String(stream.url||''),streamFormat=stream.hls===true||/\.m3u8(?:$|[?#])/i.test(streamUrl)?'HLS':stream.hls===false&&(/\.mp4(?:$|[?#])/i.test(streamUrl)||/^video\/mp4$/i.test(String(stream.mimeType||stream.contentType||'')))?'MP4':'';
    play(stream.url,name,{...context,seriesEpisodes:offlineEpisodes.length?offlineEpisodes:context.seriesEpisodes,streamHeaders:stream.headers||{},offline:Boolean(downloaded?.status==='completed'),hls:Boolean(stream.hls),playbackFormat:streamFormat,videoServers:Array.isArray(stream.servers)?stream.servers:context.videoServers||[],videoServer:stream.server||context.videoServer||''});
    if(downloaded?.status==='completed')$('#downloadStatus').textContent='다운로드한 영상 재생 중';
    currentPlaybackContext.subtitleTracks=Array.isArray(stream.subtitleTracks)?stream.subtitleTracks:[];currentPlaybackContext.subtitleReferer=stream.referer||'';
    currentPlaybackContext.subtitleTrackStatus=currentPlaybackContext.episode?.provider==='reanime'&&!currentPlaybackContext.subtitleTracks.length?'idle':'loaded';
    const subtitleTracksLoadPromise=currentPlaybackContext.subtitleTrackStatus==='idle'&&typeof loadMissingSubtitleTracks==='function'
      ?loadMissingSubtitleTracks():null,playerGeneration=playbackRequestId;
    if(!subtitleTracksLoadPromise)renderSubtitleTracks();
    currentPlaybackContext.videoServers=stream.servers||[];currentPlaybackContext.videoServer=stream.server||'';if(typeof renderVideoServers==='function')renderVideoServers();
    const preserved=context.preservedSubtitle;
    if(preserved?.src){
      if(context.preservedSubtitleTrack){
        if(subtitleTracksLoadPromise){await subtitleTracksLoadPromise;if(playerGeneration!==playbackRequestId)return;}
        currentPlaybackContext.selectedSubtitleTrack=matchPreservedSubtitleTrack(currentPlaybackContext.subtitleTracks,context.preservedSubtitleTrack)?.url||'';
        renderSubtitleTracks();
      }
      attachSubtitle(preserved.src,preserved.label||'자막',{path:preserved.path||null,assUrl:preserved.assUrl||null,assPath:preserved.assPath||null,fonts:preserved.fonts||[],source:preserved.source||null,saved:Boolean(preserved.saved),from:preserved.from||null,fromName:preserved.fromName||''});
    }else if(context.preservedSubtitleTrack){
      if(subtitleTracksLoadPromise){await subtitleTracksLoadPromise;if(playerGeneration!==playbackRequestId)return;}
      const wanted=context.preservedSubtitleTrack,tracks=currentPlaybackContext.subtitleTracks;
      const track=matchPreservedSubtitleTrack(tracks,wanted);
      if(track){currentPlaybackContext.selectedSubtitleTrack=track.url;selectSubtitleTrack(track,{auto:true,notice:'서버 전환 후 선택한 자막을 다시 적용했습니다.'});}
      else{currentPlaybackContext.selectedSubtitleTrack='';renderSubtitleTracks();$('#subtitleState').textContent='선택한 자막을 새 서버에서 확인하지 못했습니다. 다른 자막을 자동으로 고르지 않았어요.';}
    }else ensureSubtitle(stream,searchTitle,episode);
  }catch(error){
    if(requestId!==playbackRequestId)return;
    const next=window.LilacPlayerFailover?.advance(context);
    if(next){$('#downloadStatus').textContent='다른 영상 서버로 전환하는 중...';return resolveIntoPlayer(resolver,name,next,subtitleTitle,episode)}
    // IPC errors arrive as "Error invoking remote method '…': Error: <message>".
    const message=String(error?.message||'영상 서버에 연결하지 못했습니다.').replace(/^Error invoking remote method '[^']+': (?:Error: )?/,'');
    showPlayerFailure('영상을 불러오지 못했어요',{stage:'stream-resolution',mediaType:'unknown',httpStatus:playbackHttpStatus(error)});
    $('#playerMeta').textContent='뒤로 가서 다른 회차를 선택해 주세요';$('#downloadStatus').textContent=message;
    toast(`재생 실패: ${message}`);
  }
}

function startAutomaticVideoServerFallback(instance,video){
  if(hlsPlayer!==instance)return false;
  const context=currentPlaybackContext,episode=context.episode;
  const plan=window.LilacPlayerFailover?.createPlan({provider:episode?.provider,servers:context.videoServers,currentServer:context.videoServer,
    failedVideoServers:context.failedVideoServers||context.excludeVideoServers||[],attemptCount:context.autoFallbackCount||0,offline:Boolean(context.offline)});
  if(!plan)return false;
  const resumeSeconds=Number(video.currentTime),duration=playbackDuration(),resumeProgress=duration&&resumeSeconds>0?Math.min(99.9,resumeSeconds/duration*100):Number(context.resumeProgress)||0;
  const {currentUrl,videoServer,resolving,...base}=context;
  const next=window.LilacPlayerFailover.begin(base,plan,{resumeSeconds,resumeProgress});
  if(!next)return false;
  if(currentSubtitle)next.preservedSubtitle={src:currentSubtitle.src,label:currentSubtitle.label,path:currentSubtitle.path||null,assUrl:currentSubtitle.assUrl||null,
    assPath:currentSubtitle.assPath||null,fonts:currentSubtitle.fonts||[],source:currentSubtitle.source||null,saved:Boolean(currentSubtitle.saved),from:currentSubtitle.from||null,fromName:currentSubtitle.fromName||''};
  else if(context.preservedSubtitle)next.preservedSubtitle=context.preservedSubtitle;
  const selectedTrack=(context.subtitleTracks||[]).find(track=>track.url===context.selectedSubtitleTrack);
  if(selectedTrack)next.preservedSubtitleTrack=selectedTrack;
  else if(context.preservedSubtitleTrack)next.preservedSubtitleTrack=context.preservedSubtitleTrack;
  const title=context.subtitleTitle||$('#skipTitle').value.trim()||'애니';
  resolveIntoPlayer(()=>window.lilac.providerResolve(episode),`${title} · ${episodeTitle(episode)}`,next,title,Number(episode.number)||1);
  $('#downloadStatus').textContent='재생이 어려워 다른 영상 서버로 전환하고 있어요...';
  return true;
}

function updateFastHlsBuffer(instance, rate) {
  if (!instance) return;
  instance.config.maxBufferLength = 60;
  instance.config.maxMaxBufferLength = 60;
}

function bindHlsPlayerEvents(instance,video,startPaused=false){
  instance.on(Hls.Events.LEVEL_LOADED,()=>{
    if(hlsPlayer===instance)updateFastHlsBuffer(instance,video.playbackRate);
  });
  const recovery={network:0,media:0,stepBack:0,lastSn:null};
  instance.on(Hls.Events.MANIFEST_PARSED,()=>{if(hlsPlayer!==instance)return;applyDefaultQuality();renderQualityChoices();scheduleOpEdAnalysis();if(startPaused){video.pause();$('#downloadStatus').textContent='서버 전환 후 일시정지를 유지합니다.';return}$('#downloadStatus').textContent='재생하며 60초 앞까지 불러오는 중';video.play().catch(()=>{})});
  instance.on(Hls.Events.LEVEL_SWITCHED,()=>{if(hlsPlayer===instance)renderQualityChoices()});
  instance.on(Hls.Events.FRAG_BUFFERED,()=>{if(hlsPlayer===instance&&!video.paused)$('#downloadStatus').textContent='재생 중 · 앞부분 계속 불러오는 중'});
  // Recover instead of stopping. FlixCloud segments do not always start on a keyframe and some
  // contain none, so playback cannot start inside them after a seek or resume ("Found no media").
  // Step back one fragment at a time until one with a keyframe plays. Counters reset only once
  // playback actually moves on to another fragment.
  instance.on(Hls.Events.FRAG_CHANGED,()=>{if(hlsPlayer!==instance)return;recovery.network=0;recovery.media=0;recovery.stepBack=0;recovery.lastSn=null});
  instance.on(Hls.Events.ERROR,(_,data)=>{
    if(hlsPlayer!==instance)return;
    if(data.details===Hls.ErrorDetails.FRAG_PARSING_ERROR&&data.frag?.type==='main'&&recovery.stepBack<8){
      if(recovery.lastSn===data.frag.sn&&!data.fatal)return;
      recovery.lastSn=data.frag.sn;recovery.stepBack++;
      const previous=(instance.levels[data.frag.level]?.details?.fragments||[]).find(frag=>frag.sn===data.frag.sn-1);
      if(previous){video.currentTime=previous.start+.05;$('#downloadStatus').textContent='재생 위치를 맞추는 중...'}
      if(data.fatal)instance.recoverMediaError();
      return;
    }
    if(!data.fatal)return;
    if(data.type===Hls.ErrorTypes.NETWORK_ERROR&&recovery.network<3){recovery.network++;$('#downloadStatus').textContent='영상 서버에 다시 연결하는 중...';instance.startLoad();return}
    if(data.type===Hls.ErrorTypes.MEDIA_ERROR&&recovery.media<3){recovery.media++;if(recovery.media===2)instance.swapAudioCodec();$('#downloadStatus').textContent='재생 오류를 복구하는 중...';instance.recoverMediaError();return}
    if(startAutomaticVideoServerFallback(instance,video))return;
    {const detail=data.details||data.type||'unknown',status=data.response?.code||data.response?.status||'',reason=data.reason||data.error?.message||'';const message=[detail,status&&`HTTP ${status}`,reason].filter(Boolean).join(' · ');showPlayerFailure('HLS 영상을 재생하지 못했습니다.',{stage:'hls-playback',mediaType:'hls',errorCategory:data.type,httpStatus:Number(data.response?.code||data.response?.status)||0});$('#downloadStatus').textContent=`HLS 오류: ${message}`;toast(`HLS 재생 오류: ${message}`)}
  });
}

function play(src,name='직접 재생',context={}) {
  const startPaused=Boolean(context.startPaused);
  const providerResume=context.resumeTransfer==='provider'?{positionSeconds:Number(context.resumeSeconds),progress:Number(context.resumeProgress),sourceDurationSeconds:Number(context.resumeSourceDurationSeconds),mediaReady:false}:null;
  const resumeSeconds=Number.isFinite(Number(context.resumeSeconds))&&Number(context.resumeSeconds)>0?Number(context.resumeSeconds):null;
  cancelPendingPlaybackLookups();++playbackRequestId;pendingProviderResume=providerResume;pendingResumeSeconds=providerResume?null:resumeSeconds;pendingResumeProgress=0;
  const video=$('#video');currentPlaybackContext={...context,currentUrl:src};delete currentPlaybackContext.startPaused;cancelOtherEpisodeTranslations();clearSubtitle();renderSubtitleSheet();skipSegments=[];activeSkip=null;activeSkipKey=null;opEdAnalysisKey=null;if(hlsPlayer){hlsPlayer.destroy();hlsPlayer=null;}video.pause();video.removeAttribute('src');video.load();
  enterPlayer();setPlayerLocked(false);showPlayerControls();updateEpisodeButtons();$('#playerEmpty').classList.remove('hidden');$('#playerDiagnosticActions').classList.add('hidden');$('#playerDiagnosticStatus').textContent='';$('.player-spinner').classList.remove('hidden');$('#subtitleState').textContent='온라인 자막을 확인하는 중...';
  const isHls=/\.m3u8(?:$|\?)/i.test(src)||/\/__flix\//i.test(src)||Boolean(context.hls);
  if(isHls&&window.Hls?.isSupported()){
    const instance=hlsPlayer=new Hls({
      enableWorker:true,
      lowLatencyMode:false,
      startFragPrefetch:true,
      maxBufferLength:60,
      maxMaxBufferLength:60,
      maxBufferSize:1024*1024*1024,
      backBufferLength:10,
      maxBufferHole:.5,
      highBufferWatchdogPeriod:2,
      manifestLoadingTimeOut:120000,
      levelLoadingTimeOut:120000,
      fragLoadingTimeOut:120000,
      manifestLoadingMaxRetry:6,
      levelLoadingMaxRetry:6,
      fragLoadingMaxRetry:6
    });
    bindHlsPlayerEvents(instance,video,startPaused);
    instance.loadSource(src);
    instance.attachMedia(video);
    $('#downloadStatus').textContent='영상 재생목록을 불러오는 중...';
  }else video.src=src;
  $('#streamUrl').value=/^https?:/i.test(src)?src:'';$('#playerTitle').textContent=name;updatePlayerTitle();$('#playerMeta').textContent=context.episode?`${episodeNumberOf(context.episode)||1}화`:'LilacAnime';$('#playerEmpty p').textContent='영상을 준비하고 있어요';$('#skipTitle').value=context.subtitleTitle||((name==='직접 재생')?'':name.split(' · ')[0]);if(context.episode)$('#skipEpisode').value=episodeNumberOf(context.episode)||1;video.volume=Math.max(0,Math.min(1,Number(localStorage.getItem('playerVolume')??1)));video.muted=localStorage.getItem('playerMuted')==='true';syncVolumeUI();video.playbackRate=Number($('#speed').value);if(!isHls&&!startPaused)video.play().catch(()=>{});loadJimakuList();
  const historyKey=context.episode?`${context.episode.provider||context.resolveKind||'linkkf'}:${context.episode.url||context.episode.token||context.episode.id||context.episode.number}`:src;if(context.episode||!/^http:\/\/127\.0\.0\.1:\d+\/__flix\//i.test(src)){
    const previous=state.history.find(x=>(x.key||x.src)===historyKey),providerTransfer=Boolean(pendingProviderResume);
    const savedProgress=providerTransfer?0:Number(context.resumeProgress??previous?.progress??0);
    const savedPositionSeconds=providerTransfer?0:context.resumeSeconds!=null&&Number.isFinite(Number(context.resumeSeconds))?Math.max(0,Math.floor(Number(context.resumeSeconds))):context.resumeProgress!=null&&Number(context.resumeProgress)===0?0:Math.max(0,Math.floor(Number(previous?.positionSeconds)||0));
    pendingResumeProgress=providerTransfer?0:resumePosition(savedProgress,context.resumeMode);
    state.history=state.history.filter(x=>(x.key||x.src)!==historyKey);
    state.history.unshift({key:historyKey,src:context.episode?'':src,name,episode:context.episode||null,subtitleTitle:context.subtitleTitle||name.split(' · ')[0],image:context.image||previous?.image||'',comparisonEpisodes:context.comparisonEpisodes||previous?.comparisonEpisodes||[],anime:context.anime||previous?.anime||null,resolveKind:context.resolveKind||previous?.resolveKind||null,workIdentityKey:trustedResumeGroupKey(context.workIdentityKey)||previous?.workIdentityKey||null,progress:savedProgress,positionSeconds:savedPositionSeconds,durationSeconds:providerTransfer?null:Number(previous?.durationSeconds)||null,playbackInfo:null,updated:Date.now()});
    state.history=state.history.slice(0,300);currentHistoryKey=historyKey;store.set('history',state.history);if(context.episode)catalogUpdateUI.markEpisodeSeen(context.anime,context.episode);renderContinue();applyPendingResume();
  }else{currentHistoryKey=null;pendingResumeProgress=0;pendingProviderResume=null}
}
function escapeHtml(v=''){const d=document.createElement('div');d.textContent=v;return d.innerHTML;}
// Subtitle currently applied. ASS subtitles render through libass (ass-renderer.js) while
// "ASS 자막 효과" is on; the WebVTT copy is the simplified fallback, as on Android.
let currentSubtitle=null,subtitleFontPromise=null;
const SUBTITLE_SOURCE_LABELS={linkkf:'Linkkf',reanime:'Re:Anime',kairan:'Kairan',csora:'Csora',anissia:'Anissia',jimaku:'Jimaku',user:'사용자',provider:'제공',download:'다운로드',gemini:'AI 번역',whisper:'Whisper'};
function assEffectsEnabled(){return localStorage.getItem('assEffects')!=='false'}
// 기본 자막 폰트 (기본체 / 나눔고딕 / 명조체 or a font file) as {family, data}, shared by VTT and ASS.
function subtitleFontData(){subtitleFontPromise ||= window.lilac.defaultSubtitleFont(localStorage.getItem('subtitleFont')||'기본체',localStorage.getItem('subtitleFontPath')||'').then(font=>font?.data?{family:font.family,data:new Uint8Array(font.data)}:null).catch(()=>null);return subtitleFontPromise}
function assRendererReady(){return window.LilacAss?Promise.resolve(window.LilacAss):new Promise(resolve=>window.addEventListener('lilac-ass-ready',()=>resolve(window.LilacAss),{once:true}))}
// Chromium keeps drawing the cue that was on screen when its <track> is removed (the next episode then shows the last
// line of the previous one until subtitles are switched off and on), so the tracks are turned off first.
function clearStyledAssUrl(subtitle){if(subtitle?.styledAssObjectUrl){URL.revokeObjectURL(subtitle.styledAssObjectUrl);subtitle.styledAssObjectUrl=''}subtitle&&(subtitle.styledAssSignature='')}
function clearSubtitle(){const previous=currentSubtitle;currentSubtitle=null;clearStyledAssUrl(previous);const video=$('#video');for(const track of video.textTracks)track.mode='disabled';video.querySelectorAll('track').forEach(x=>x.remove());window.LilacAss?.destroy()}
function setVttVisible(){const track=$('#video').textTracks[0];if(track)track.mode=$('#subtitleEnabled').checked&&!currentSubtitle?.assRendering?'showing':'hidden'}
async function renderAssSubtitle(){
  const subtitle=currentSubtitle;if(!subtitle?.assUrl)return;
  const generation=(subtitle.assRenderGeneration||0)+1;subtitle.assRenderGeneration=generation;
  const isCurrentRender=()=>currentSubtitle===subtitle&&subtitle.assRenderGeneration===generation;
  if(!assEffectsEnabled()){subtitle.assRendering=false;clearStyledAssUrl(subtitle);window.LilacAss?.destroy();setVttVisible();return}
  try{
    const [ass,font]=await Promise.all([assRendererReady(),subtitleFontData()]);if(!isCurrentRender())return;
    let subUrl=subtitle.assUrl,previousStyledUrl='';
    if(localStorage.getItem('assPlainDialogueStyle')==='true'&&subtitle.assPath&&window.lilac.styleAssSubtitle){
      const preferences={size:Number(localStorage.getItem('subtitleSize')||100),bold:localStorage.getItem('vttBold')!=='false',outline:Number(localStorage.getItem('vttOutline')??2),shadow:Number(localStorage.getItem('assSubtitleShadow')??1),fontName:font?.family||'',position:Number(localStorage.getItem('subtitlePosition')||12),preserveFileColor:localStorage.getItem('vttStyle')!=='false'};
      const signature=JSON.stringify(preferences);
      if(subtitle.styledAssSignature!==signature){
        const prepared=await window.lilac.styleAssSubtitle({path:subtitle.assPath,size:preferences.size,bold:preferences.bold,outline:preferences.outline,shadow:preferences.shadow,fontName:preferences.fontName,position:preferences.position,preserveFileColor:preferences.preserveFileColor});
        if(!isCurrentRender())return;
        previousStyledUrl=subtitle.styledAssObjectUrl||'';
        if(prepared?.changed>0&&typeof prepared.text==='string')subtitle.styledAssObjectUrl=URL.createObjectURL(new Blob([prepared.text],{type:'text/plain;charset=utf-8'}));
        else subtitle.styledAssObjectUrl='';
        subtitle.styledAssSignature=signature;
      }
      subUrl=subtitle.styledAssObjectUrl||subtitle.assUrl;
    }else if(subtitle.styledAssObjectUrl){previousStyledUrl=subtitle.styledAssObjectUrl;clearStyledAssUrl(subtitle)}
    subtitle.assRendering=true;setVttVisible();
    await ass.attach($('#video'),{subUrl,fonts:subtitle.fonts||[],defaultFont:font,offsetMs:Number(localStorage.getItem('subtitleSync')||0),visible:$('#subtitleEnabled').checked});
    if(!isCurrentRender()){if(currentSubtitle===subtitle)void renderAssSubtitle();return}
    if(previousStyledUrl&&previousStyledUrl!==subUrl)URL.revokeObjectURL(previousStyledUrl);
  }catch{if(isCurrentRender()){clearStyledAssUrl(subtitle);subtitle.assRendering=false;setVttVisible();toast('ASS 자막 효과를 적용하지 못해 원본 기반 단순 자막으로 표시합니다.')}}
}
let assPlainStyleRefreshTimer=null;
function scheduleAssPlainDialogueStyleRefresh(){
  if(localStorage.getItem('assPlainDialogueStyle')!=='true'||!currentSubtitle?.assUrl)return;
  clearTimeout(assPlainStyleRefreshTimer);
  assPlainStyleRefreshTimer=setTimeout(()=>{assPlainStyleRefreshTimer=null;if(currentSubtitle?.assUrl)void renderAssSubtitle()},160);
}
// options: {path, assUrl, assPath, fonts, source, saved}. A source+path is remembered per episode.
// A machine translation is shown as plain cues, like any VTT (0.4.25 and 0.4.26 saved one as ASS too, drawn with the
// source's positions and effects: that copy is not used).
function attachSubtitle(src,label='자막',options={}){
  if(options.source==='gemini')options={...options,assUrl:null,assPath:null,fonts:[]};
  const video=$('#video');clearSubtitle();const subtitle={src,label,...options,assRendering:false};currentSubtitle=subtitle;if(KOREAN_SOURCES.includes(options.source))currentPlaybackContext.koreanFound=true;
  const track=document.createElement('track');track.kind='subtitles';track.label=label;track.srclang='ko';track.src=src;track.default=true;video.append(track);
  track.addEventListener('load',()=>{if(currentSubtitle!==subtitle)return;applyVttLayout();setVttVisible();if(translating?.lines&&translating.path===subtitle.path)showTranslatedLines([]);if(!translatingNow())$('#subtitleState').textContent=`${label} 적용됨${subtitle.assUrl&&assEffectsEnabled()?' · ASS 효과':''}`;toast(options.notice||`${label}을 적용했습니다.`);checkSubtitleSync(subtitle)});
  track.addEventListener('error',()=>{if(currentSubtitle===subtitle)$('#subtitleState').textContent='자막 파일을 불러오지 못했습니다.'});
  renderAssSubtitle();
  if(options.source==='user')fetch(src).then(response=>response.text()).then(text=>{const body=text.replace(/^WEBVTT.*$/m,'').replace(/\d{2}:\d{2}[:.,\d]* --> [^\n]*/g,''),count=pattern=>(body.match(pattern)||[]).length,hangul=count(/[가-힣]/g);subtitle.korean=hangul>count(/[぀-ヿ一-龯a-zA-Z]/g);if(currentSubtitle===subtitle)renderSubtitleSheet()}).catch(()=>{});
  if(options.source&&options.path&&!options.saved)rememberSubtitle(subtitle);else renderSubtitleSheet();if(typeof renderDiscoveredFonts==='function')renderDiscoveredFonts();if(typeof renderManualChatgptSavedTools==='function')renderManualChatgptSavedTools();
}

// A series whose Korean subtitle (a fansub, the site's Korean track) the user set aside for a machine translation,
// by pressing 번역 while it was there: its next episodes open with the machine translation. Picking a Korean subtitle
// again (its source, a saved one, the Korean offer, a Korean track) ends it.
const KOREAN_SOURCES=['kairan','csora','anissia','linkkf'];
const SERIES_SUBTITLE_SOURCES=['linkkf','reanime','kairan','csora','anissia'];
const SUBTITLE_SOURCE_NAMES={linkkf:'Linkkf',reanime:'Re:Anime',kairan:'Kairan',csora:'Csora',anissia:'Anissia',user:'사용자 자막'};
const seriesKey=(anime=currentPlaybackContext.anime)=>anime?.id?`${anime.provider||''}:${anime.id}`:'';
function aiSeries(){try{return JSON.parse(localStorage.getItem('aiSubtitleSeries')||'{}')||{}}catch{return {}}}
const prefersAiSubtitle=()=>Boolean(seriesKey()&&aiSeries()[seriesKey()]);
function preferAiSubtitle(on){const key=seriesKey();if(!key)return;const all=aiSeries();if(on)all[key]=Date.now();else if(all[key])delete all[key];else return;try{localStorage.setItem('aiSubtitleSeries',JSON.stringify(all))}catch{}}
// The series' last picks for its next episodes: the source chosen in the player, the side whose button translated it
// last (one episode done with 내 PC로 번역 keeps the local AI, also with the API set in 설정, so the episode made ready
// ahead by it is the one shown), and the Jimaku file picked by hand (the next episodes take the file of the same release).
function seriesPicks(){try{return JSON.parse(localStorage.getItem('seriesSubtitlePick')||'{}')||{}}catch{return {}}}
const seriesPick=(anime=currentPlaybackContext.anime)=>seriesPicks()[seriesKey(anime)]||{};
function rememberSeriesPick(change,anime=currentPlaybackContext.anime){const key=seriesKey(anime);if(!key)return false;const all=seriesPicks();all[key]={...all[key],...change,at:Date.now()};try{localStorage.setItem('seriesSubtitlePick',JSON.stringify(all));return true}catch{return false}}
function preferredSubtitleSource(anime=currentPlaybackContext.anime){const picked=seriesPick(anime).source;if(SERIES_SUBTITLE_SOURCES.includes(picked))return picked;return localStorage.getItem('subtitleSource')||'reanime'}
function rememberSeriesSubtitleSource(source,anime=currentPlaybackContext.anime){return SERIES_SUBTITLE_SOURCES.includes(source)?rememberSeriesPick({source},anime):false}
function resetSeriesSubtitleSource(anime=currentPlaybackContext.anime){const key=seriesKey(anime),all=seriesPicks(),picked=all[key];if(!key||!SERIES_SUBTITLE_SOURCES.includes(picked?.source))return false;delete picked.source;if(Object.keys(picked).every(name=>name==='at'))delete all[key];else picked.at=Date.now();try{localStorage.setItem('seriesSubtitlePick',JSON.stringify(all));return true}catch{return false}}
function renderSeriesSubtitlePreference(){const status=$('#seriesSubtitleSourceStatus'),reset=$('#resetSeriesSubtitleSource');if(!status||!reset)return;const picked=seriesPick().source,hasPick=SERIES_SUBTITLE_SOURCES.includes(picked),fallback=localStorage.getItem('subtitleSource')||'reanime';status.textContent=hasPick?`이 작품 출처: ${SUBTITLE_SOURCE_NAMES[picked]}`:`설정 기본값: ${fallback==='reanime'?'자동':SUBTITLE_SOURCE_NAMES[fallback]||'자동'}`;reset.disabled=!hasPick}
const engineSide=result=>result.engine==='로컬 AI'?'local':'cloud';
// Android SubtitleStore parity: subtitles are remembered per episode and source.
function subtitleStoreKey(){const episode=currentPlaybackContext.episode;return episode?episodeRef(episode):''}
async function rememberSubtitle(subtitle){const key=subtitleStoreKey();if(!key)return;try{await window.lilac.saveSubtitle(key,{source:subtitle.source,label:subtitle.label,path:subtitle.path,assPath:subtitle.assPath||null,fonts:subtitle.fonts||[],from:subtitle.from||null,fromName:subtitle.fromName||''});const saved=await window.lilac.savedSubtitles(key).catch(()=>null);if(saved&&key===subtitleStoreKey())currentPlaybackContext.savedSubtitleEntries=saved}catch{}renderSubtitleSheet()}
const SAVED_SUBTITLE_SOURCE_NAMES={linkkf:'Linkkf',reanime:'Re:Anime',kairan:'Kairan',csora:'Csora',anissia:'Anissia',jimaku:'Jimaku',user:'내 PC 자막',provider:'사이트 자막',download:'다운로드 자막',gemini:'AI 번역',whisper:'Whisper'};
function renderSavedSubtitleList(entries=currentPlaybackContext.savedSubtitleEntries){
  const box=$('#savedSubtitleBox'),list=$('#savedSubtitleList'),rows=Array.isArray(entries)?entries:[];box.classList.toggle('hidden',!rows.length);$('#savedSubtitleCount').textContent=rows.length?`${rows.length}개`:'';
  list.replaceChildren(...rows.map(entry=>{const row=document.createElement('div');row.className='saved-subtitle';const summary=document.createElement('div');summary.className='track-option';const details=document.createElement('span'),label=document.createElement('b'),source=document.createElement('em'),status=document.createElement('small');label.textContent=String(entry.label||'저장된 자막');source.textContent=SAVED_SUBTITLE_SOURCE_NAMES[entry.source]||'자막';details.append(label,source);summary.append(details);const active=Boolean(currentSubtitle?.path&&entry.path===currentSubtitle.path);status.textContent=active?'적용 중':'';summary.append(status);const remove=document.createElement('button');remove.type='button';remove.className='saved-remove';remove.textContent='×';remove.setAttribute('aria-label',`${label.textContent} 목록에서 제거`);remove.title=active?'현재 적용 중인 자막은 다른 자막을 고른 뒤 지울 수 있어요.':'저장된 자막을 이 회차 목록에서 제거합니다.';remove.disabled=active;remove.onclick=()=>removeSavedSubtitleEntry(subtitleStoreKey(),entry,remove);row.append(summary,remove);return row}));
}
async function removeSavedSubtitleEntry(key,entry,button){
  if(!key||!entry?.id)return;if(currentSubtitle?.path&&entry.path===currentSubtitle.path){toast('현재 적용 중인 자막은 다른 자막을 고른 뒤 지울 수 있어요.');return}
  if(!confirm('이 회차에서 저장된 자막을 지울까요? 앱이 받은 파일은 다른 회차에서 쓰지 않을 때 함께 삭제되고, 내 PC에서 고른 파일은 원래 위치에 남습니다.'))return;
  const requestId=playbackRequestId;button.disabled=true;
  try{const removed=await window.lilac.removeSavedSubtitle(key,entry.id);if(!removed){toast('저장된 자막 항목을 찾지 못했습니다. 목록을 새로 불러옵니다.');const saved=await window.lilac.savedSubtitles(key).catch(()=>[]);if(key===subtitleStoreKey()&&requestId===playbackRequestId){currentPlaybackContext.savedSubtitleEntries=saved;renderSavedSubtitleList(saved)}return}
    if(key===subtitleStoreKey()&&requestId===playbackRequestId){const saved=(currentPlaybackContext.savedSubtitleEntries||[]).filter(item=>item.id!==entry.id);currentPlaybackContext.savedSubtitleEntries=saved;renderSavedSubtitleList(saved)}toast('저장된 자막을 이 회차 목록에서 제거했습니다.');
  }catch(error){toast(`저장 자막을 지우지 못했습니다: ${String(error?.message||error)}`)}finally{if(button.isConnected)button.disabled=Boolean(currentSubtitle?.path&&entry.path===currentSubtitle.path)}
}
// A saved Re:Anime / Miruro track is matched to its track by name ("Re:Anime English (Dialogue) 자막"), so the list marks it and 번역 knows it.
function applySavedSubtitle(entry){if(entry.source==='jimaku')return applySavedJimaku(entry);if(entry.source==='reanime'){const track=(currentPlaybackContext.subtitleTracks||[]).find(item=>entry.label===`${trackSourceLabel()} ${item.label} 자막`);if(track)currentPlaybackContext.selectedSubtitleTrack=track.url}currentSubtitlePath=entry.path;attachSubtitle(entry.url,entry.label,{path:entry.path,assUrl:entry.assUrl,assPath:entry.assPath,fonts:entry.fonts,source:entry.source,from:entry.from||null,fromName:entry.fromName||'',saved:true})}
// The subtitle sheet: the chip of the source on screen is lit (a machine translation lights AI 번역), the list of the
// source picked last opens under the chips (Re:Anime / Miruro tracks, Jimaku files, Anissia makers; else the one of the
// subtitle on screen), and one 번역 row is shown while a Japanese or English subtitle is on (or a translation runs).
// The episode's saved subtitles are reached through their chips (a chip takes its saved subtitle first).
// The chip pressed last stays lit until the subtitle on screen changes (Jimaku only opens its list until a file is
// picked); then the chip of the subtitle on screen is.
function activeSubtitleSource(){const context=currentPlaybackContext;if(context.pressedSource&&context.pressedFor===currentSubtitle)return context.pressedSource;
  // AI 번역 pressed: lit while its translation runs, though the Japanese file it translates is on screen meanwhile.
  if(context.pressedSource==='ai'&&translatingNow())return 'ai';const source=currentSubtitle?.source||'';return source==='gemini'?'ai':source}
function pressSubtitleSource(source){Object.assign(currentPlaybackContext,{pressedSource:source,pressedFor:currentSubtitle})}
function openSheet(){const picked=currentPlaybackContext.sheetSource;return picked!==undefined?picked:['reanime','jimaku','anissia'].includes(currentSubtitle?.source)?currentSubtitle.source:null}
function translatableSubtitle(){const source=currentSubtitle?.source;if(source==='jimaku')return currentPlaybackContext.jimakuSubtitle?'jimaku':null;if(source==='user')return currentSubtitle.korean?null:'user';if(source==='whisper')return 'whisper';if(source!=='reanime')return null;const track=(currentPlaybackContext.subtitleTracks||[]).find(item=>item.url===currentPlaybackContext.selectedSubtitleTrack);return track&&!isKoreanTrack(track)?'track':null}
// A machine translation on screen whose source file is still there can be made again (다시 번역): the saved one is
// passed over and the new one takes its place, by the API or the local AI.
function retranslatable(){return currentSubtitle?.source==='gemini'&&currentSubtitle.from?currentSubtitle:null}
function labelTranslateButtons(){
  const again=Boolean(retranslatable()),ro=translationSettings?.cloudRo||'로';
  for(const [button,text] of [[$('#translateNow'),again?`${cloudName()}${ro} 다시 번역`:`${cloudName()}${ro} 한국어 번역`],[$('#translateNowLocal'),again?'내 PC(로컬 AI)로 다시 번역':'내 PC(로컬 AI)로 번역']]){button.dataset.label=text;if(!button.dataset.run)button.textContent=text}
}
function renderSubtitleSheet(){
  $$('#psSubtitleSources button').forEach(button=>button.classList.toggle('selected',button.dataset.source===activeSubtitleSource()));
  renderSeriesSubtitlePreference();
  renderSavedSubtitleList();
  renderSubtitleSourceAvailability();
  $('#subtitleTranslateRow').classList.toggle('hidden',!translatableSubtitle()&&!retranslatable()&&!['#translateNow','#translateNowLocal'].some(id=>$(id).dataset.run));labelTranslateButtons();
  renderSubtitleTracks();renderJimaku();if(typeof renderAnissiaMakers==='function')renderAnissiaMakers();
}
const ONLINE_SUBTITLE_SOURCES=['kairan','csora','anissia'],ONLINE_SUBTITLE_CACHE_TTL_MS=15*60*1000,subtitleAvailabilityByEpisode=new Map(),subtitleAvailabilityUpdatedAt=new Map();
function subtitleAvailabilityLabel(status){return ({checking:'확인 중',available:'있음',unavailable:'없음',error:'확인 실패'})[status]||'미확인'}
function subtitleAvailabilityStatusFromError(error){const message=String(error?.message||error||'');return /찾지 못|찾을 수 없|없습니다|추출하지 못/.test(message)?'unavailable':'error'}
function currentSubtitleAvailability(){const key=subtitleStoreKey();if(!key)return {};const checkedAt=subtitleAvailabilityUpdatedAt.get(key);if(Number.isFinite(checkedAt)&&Date.now()-checkedAt>ONLINE_SUBTITLE_CACHE_TTL_MS){subtitleAvailabilityByEpisode.delete(key);subtitleAvailabilityUpdatedAt.delete(key);return {}}return subtitleAvailabilityByEpisode.get(key)||{}}
function renderSubtitleSourceAvailability(){const availability=currentSubtitleAvailability();$$('#psSubtitleSources button[data-source="kairan"],#psSubtitleSources button[data-source="csora"],#psSubtitleSources button[data-source="anissia"]').forEach(button=>{const status=availability[button.dataset.source]||'unknown',label=button.querySelector('[data-source-status]');if(!label)return;label.textContent=subtitleAvailabilityLabel(status);label.dataset.availability=status})}
function setSubtitleAvailability(source,status,requestId=playbackRequestId){
  if(!ONLINE_SUBTITLE_SOURCES.includes(source)||requestId!==playbackRequestId)return;const key=subtitleStoreKey();if(!key)return;
  let availability=subtitleAvailabilityByEpisode.get(key);if(!availability){availability={};subtitleAvailabilityByEpisode.set(key,availability);if(subtitleAvailabilityByEpisode.size>500){const oldest=subtitleAvailabilityByEpisode.keys().next().value;subtitleAvailabilityByEpisode.delete(oldest);subtitleAvailabilityUpdatedAt.delete(oldest)}}
  availability[source]=status;subtitleAvailabilityByEpisode.delete(key);subtitleAvailabilityByEpisode.set(key,availability);subtitleAvailabilityUpdatedAt.delete(key);subtitleAvailabilityUpdatedAt.set(key,Date.now());renderSubtitleSourceAvailability();
}
// Kairan → Csora → Anissia (the preferred one first), started while the stream is being resolved. Query later sources
// only when the preferred one has no exact episode match; a successful first source must not trigger unused network
// work. Successful results are reused for a short, bounded period; misses and failures can retry on later playback.
const onlineSubtitleSearches=new Map();
function onlineSubtitleFor(title,episode,anime){
  const preferred=preferredSubtitleSource(anime),key=`${seriesKey(anime)}|${title}|${episode}|${preferred}`,requestId=playbackRequestId;
  const cached=onlineSubtitleSearches.get(key);
  if(cached&&(cached.pending||cached.expiresAt>Date.now())){
    const search=cached;search.requestId=requestId;onlineSubtitleSearches.delete(key);onlineSubtitleSearches.set(key,search);
    for(const [source,status] of Object.entries(search.statuses))setSubtitleAvailability(source,status,requestId);
    return search.promise;
  }
  if(cached)onlineSubtitleSearches.delete(key);
  if(onlineSubtitleSearches.size>=64){const oldest=[...onlineSubtitleSearches].find(([,entry])=>!entry.pending);if(oldest)onlineSubtitleSearches.delete(oldest[0]);else return Promise.resolve(null)}
  const sources=ONLINE_SUBTITLE_SOURCES.includes(preferred)?[preferred,...ONLINE_SUBTITLE_SOURCES.filter(x=>x!==preferred)]:ONLINE_SUBTITLE_SOURCES,search={key,requestId,statuses:{},promise:null};
  search.pending=true;search.expiresAt=0;
  const updateStatus=(source,status)=>{search.statuses[source]=status;setSubtitleAvailability(source,status,search.requestId)};
  const promise=(async()=>{for(const source of sources){if(search.requestId!==playbackRequestId)return null;updateStatus(source,'checking');try{const result=await window.lilac.findSubtitle(source,title,episode,anime);if(search.requestId!==playbackRequestId)return null;updateStatus(source,result?'available':'unavailable');if(result)return {source,result}}catch(error){if(search.requestId!==playbackRequestId)return null;updateStatus(source,subtitleAvailabilityStatusFromError(error))}}return null})();
  search.promise=promise;onlineSubtitleSearches.set(key,search);
  promise.then(found=>{search.pending=false;if(found)search.expiresAt=Date.now()+ONLINE_SUBTITLE_CACHE_TTL_MS;else if(onlineSubtitleSearches.get(key)===search)onlineSubtitleSearches.delete(key)});
  return promise;
}
function attachOnlineSubtitle({source,result}){currentSubtitlePath=result.path;attachSubtitle(result.url,communityLabel(source,result),{path:result.path,assUrl:result.assUrl,assPath:result.assPath,fonts:result.fonts,source})}
// The subtitle playing is not Korean (a saved Jimaku file, a saved stream subtitle): offer a Korean one when it
// turns up. A Korean one already playing (the stream's own track, a saved or translated file) is left alone.
async function offerKoreanSubtitle(title,episode,requestId,selectionRequestId,current){
  const isCurrentOffer=()=>requestId===playbackRequestId&&selectionRequestId===subtitleSelectionRequestId&&currentSubtitle===current;
  const found=await onlineSubtitleFor(title,episode,subtitleSearchAnime());
  if(!found||!isCurrentOffer())return;
  const name=communityLabel(found.source,found.result).replace(/ 자막$/,'');
  const box=$('#subtitleOffer');$('#subtitleOfferText').textContent=`한국어 자막(${name})을 찾았어요. 바꿀까요?`;
  box.classList.remove('hidden');clearTimeout(offerKoreanSubtitle.timer);offerKoreanSubtitle.timer=setTimeout(()=>box.classList.add('hidden'),20000);
  $('#subtitleOfferApply').textContent='바꾸기';$('#subtitleOfferApply').onclick=()=>{box.classList.add('hidden');if(isCurrentOffer()){preferAiSubtitle(false);rememberSeriesSubtitleSource(found.source);renderSeriesSubtitlePreference();attachOnlineSubtitle(found)}};
  $('#subtitleOfferDismiss').onclick=()=>box.classList.add('hidden');
}
// Match a subtitle to the current episode in the background. A result is used only when it is
// measurably better than the original timing; uncertain results leave the selected subtitle alone.
let subtitleSyncRun=null;const syncChecked=new Set(),syncFixes=new Map();
const SYNCED=' · 자동 싱크';
function syncableSubtitle(){const subtitle=currentSubtitle;return subtitle?.path&&/^(https?|file):/i.test(currentPlaybackContext.currentUrl||'')?subtitle:null}
function renderSyncButton(){const button=$('#autoSyncSubtitle');if(!button||subtitleSyncRun)return;button.disabled=!syncableSubtitle();button.textContent='음성에 맞춰 싱크 맞추기'}
window.lilac.onSubtitleSyncStatus?.(({message,progress})=>{if(!subtitleSyncRun)return;const text=`${message}${progress!=null?` ${Math.round(progress*100)}%`:''}`;$('#subtitleState').textContent=text;$('#autoSyncSubtitle').textContent=`${text} · 눌러서 취소`});
function showSyncDone(text,undo){
  const box=$('#subtitleOffer');$('#subtitleOfferText').textContent=text;box.classList.remove('hidden');
  clearTimeout(offerKoreanSubtitle.timer);offerKoreanSubtitle.timer=setTimeout(()=>box.classList.add('hidden'),20000);
  $('#subtitleOfferApply').textContent='되돌리기';$('#subtitleOfferApply').onclick=()=>{box.classList.add('hidden');if(!undo())toast('이미 다른 자막으로 바뀌어 되돌릴 수 없습니다.')};
  $('#subtitleOfferDismiss').textContent='확인';$('#subtitleOfferDismiss').onclick=()=>box.classList.add('hidden');
}
async function syncReferences(subtitle){
  if(subtitle.source==='reanime')return [];
  const name=track=>`${track.label||''} ${track.language||''}`;
  const tracks=(currentPlaybackContext.subtitleTracks||[]).filter(track=>!/signs|songs|s&s|forced|dubtitle|\(ai\)|\bai\b|commentary/i.test(name(track)))
    .sort((a,b)=>Number(/full|dialog/i.test(name(b)))-Number(/full|dialog/i.test(name(a)))).slice(0,4);
  const files=[];
  for(const track of tracks){try{const file=await trackFile(track);if(file?.path)files.push({path:file.path,assPath:file.assPath||null})}catch{}}
  return files;
}
function syncMoved(result){
  const say=shift=>`${Math.abs(shift).toFixed(2)}초 ${shift<0?'앞당김':'늦춤'}`,clock=time=>`${Math.floor(time/60)}:${String(Math.floor(time%60)).padStart(2,'0')}`;
  return result.segments?.length>1?`구간별 ${result.segments.map(segment=>`${clock(segment.from)}~ ${say(segment.shift)}`).join(' · ')}`:say(result.offset);
}
async function runSubtitleSync(auto=false){
  if(subtitleSyncRun){if(!auto)window.lilac.cancelSubtitleSync();return}
  const subtitle=syncableSubtitle();if(!subtitle){if(!auto)toast('싱크를 맞출 자막이 없습니다.');return}
  const requestId=playbackRequestId,button=$('#autoSyncSubtitle');subtitleSyncRun={subtitle};button.disabled=false;button.textContent='싱크 맞추는 중 · 눌러서 취소';if(!auto)$('#subtitleOffer').classList.add('hidden');
  if(auto)$('#subtitleState').textContent='자막 싱크 확인 중...';
  const quiet=()=>{if(currentSubtitle===subtitle&&!translatingNow())$('#subtitleState').textContent=`${subtitle.label} 적용됨`};
  try{
    const references=await syncReferences(subtitle),chapters=(skipSegments||[]).filter(item=>['op','ed'].includes(item.type)).map(({type,startTime,endTime})=>({type,startTime,endTime}));
    const result=await window.lilac.syncSubtitle({videoUrl:currentPlaybackContext.currentUrl,headers:currentPlaybackContext.streamHeaders||{},subtitlePath:subtitle.path,assPath:subtitle.assPath||null,timingPath:subtitle.from||null,references,chapters,duration:playbackDuration()});
    if(result?.canceled){if(!auto)toast('자막 싱크 맞추기를 취소했습니다.');quiet();return}
    if(requestId!==playbackRequestId||currentSubtitle!==subtitle){if(requestId===playbackRequestId&&currentSubtitle?.from===subtitle.path){syncChecked.delete(subtitle.path);checkSubtitleSync(currentSubtitle)}return}
    if(result.unchanged){quiet();if(!auto)toast('자막 싱크가 이미 잘 맞아요');return}
    syncChecked.add(result.path);const offset=result.offset,moved=syncMoved(result),manual=Number(localStorage.getItem('subtitleSync')||0);if(manual)setSubtitleSync(0);
    const done=`자막 싱크를 ${auto?'자동으로 ':''}맞췄어요 (${moved}${result.method==='track'?' · 사이트 자막 기준':''}${manual?' · 수동 싱크 0으로':''})`;
    if(translating?.path===subtitle.path){
      const fix={offset,scale:result.scale,segments:result.segments||null};syncFixes.set(subtitle.path,fix);subtitle.timeFix=fix;applyVttLayout();window.LilacAss?.setOffset(Math.round(offset*1000));
      showSyncDone(`${done} · 번역이 끝나면 번역 자막에도 적용돼요`,()=>{if(syncFixes.get(subtitle.path)!==fix||currentSubtitle!==subtitle)return false;syncFixes.delete(subtitle.path);subtitle.timeFix=null;if(manual)setSubtitleSync(manual);else{applyVttLayout();window.LilacAss?.setOffset(0)}toast('자막 싱크를 원래대로 되돌렸습니다.');return true});return;
    }
    if(currentSubtitlePath===subtitle.path)currentSubtitlePath=result.path;
    if(subtitle.source==='jimaku'&&currentPlaybackContext.jimakuSubtitle?.path===subtitle.path)currentPlaybackContext.jimakuSubtitle={...currentPlaybackContext.jimakuSubtitle,path:result.path};
    attachSubtitle(result.url,`${subtitle.label.replace(SYNCED,'')}${SYNCED}`,{path:result.path,assUrl:result.assUrl,assPath:result.assPath,fonts:subtitle.fonts||[],source:subtitle.source,from:subtitle.from||null,fromName:subtitle.fromName||'',notice:done});
    const synced=currentSubtitle;
    showSyncDone(done,()=>{if(requestId!==playbackRequestId||currentSubtitle!==synced)return false;if(manual)setSubtitleSync(manual);if(currentSubtitlePath===result.path)currentSubtitlePath=subtitle.path;if(currentPlaybackContext.jimakuSubtitle?.path===result.path)currentPlaybackContext.jimakuSubtitle={...currentPlaybackContext.jimakuSubtitle,path:subtitle.path};attachSubtitle(subtitle.src,subtitle.label,{path:subtitle.path,assUrl:subtitle.assUrl,assPath:subtitle.assPath,fonts:subtitle.fonts||[],source:subtitle.source,from:subtitle.from||null,fromName:subtitle.fromName||'',notice:'자막 싱크를 원래대로 되돌렸습니다.'});return true});
  }catch(error){if(requestId===playbackRequestId){const message=ipcMessage(error),unsure=/그대로 뒀어요/.test(message);if(auto||unsure)quiet();else $('#subtitleState').textContent='자막 싱크를 맞추지 못했습니다.';if(!auto)toast(unsure?`자막 싱크: ${message}`:`자막 싱크 맞추기 실패: ${message}`)}}
  finally{subtitleSyncRun=null;renderSyncButton();if(waitingSync){const next=waitingSync;waitingSync=null;checkSubtitleSync(next)}}
}
let waitingSync=null;
function checkSubtitleSync(subtitle){
  if(localStorage.getItem('subtitleSyncCheck')==='false'||!subtitle?.path||/[/\\]whisper[/\\][^\\/]+\.vtt$/i.test(subtitle.path)||syncChecked.has(subtitle.path)||subtitle.from&&syncChecked.has(subtitle.from)||subtitle.label?.endsWith(SYNCED))return;
  const requestId=playbackRequestId,video=$('#video'),go=()=>{if(requestId!==playbackRequestId||currentSubtitle!==subtitle||!syncableSubtitle()||syncChecked.has(subtitle.path))return;if(subtitleSyncRun){waitingSync=subtitle;return}if(!playbackDuration()){video.addEventListener('durationchange',go,{once:true});return}syncChecked.add(subtitle.path);runSubtitleSync(true)};go();
}
$('#autoSyncSubtitle').onclick=()=>runSubtitleSync();
if(localStorage.getItem('subtitleSyncCheck')!=='false')window.lilac.prepareSubtitleSync?.().catch(()=>{});
$('#subtitleSyncCheck').checked=localStorage.getItem('subtitleSyncCheck')!=='false';
$('#subtitleSyncCheck').onchange=event=>localStorage.setItem('subtitleSyncCheck',String(event.target.checked));
for(const id of ['prepareNextVideo','prepareNextSubtitle','prepareNextTranslation','arrowVolume']){$(`#${id}`).checked=localStorage.getItem(id)!=='false';$(`#${id}`).onchange=event=>localStorage.setItem(id,String(event.target.checked))}
async function ensureSubtitle(stream,title,episode,{skipSaved=false}={}){
  const requestId=playbackRequestId,selectionRequestId=subtitleSelectionRequestId,isCurrentSelection=()=>requestId===playbackRequestId&&selectionRequestId===subtitleSelectionRequestId,preferred=preferredSubtitleSource(),key=subtitleStoreKey();
  $('#subtitleOffer').classList.add('hidden');
  const stored=key?await window.lilac.savedSubtitles(key).catch(()=>[]):[];if(!isCurrentSelection())return false;currentPlaybackContext.savedSubtitleEntries=stored;renderSavedSubtitleList(stored);const saved=skipSaved?[]:stored;for(const source of ONLINE_SUBTITLE_SOURCES)if(saved.some(entry=>entry.source===source))setSubtitleAvailability(source,'available',requestId);
  // 애니24: most videos have the Korean subtitle in the picture; a raw video with a player subtitle file applies that
  // file below as the site's own Korean subtitle.
  if(!skipSaved&&(stream?.burnedKorean||(currentPlaybackContext.episode?.provider==='ohli24'&&!stream?.subtitleUrl))){currentPlaybackContext.siteKorean=true;$('#subtitleState').textContent='영상에 한국어 자막이 들어 있어요.';return true}
  // A series the user watches in machine translation (see prefersAiSubtitle): the episode's saved translation, else one
  // made now from its best source (ready at once when it was translated ahead); the usual order when there is none.
  if(!skipSaved&&prefersAiSubtitle()){
    const translated=saved.find(entry=>entry.source==='gemini');if(translated){await applySavedSubtitle(translated);return isCurrentSelection()}
    if(await autoTranslate(()=>!isCurrentSelection()))return true;if(!isCurrentSelection())return false;
  }
  // Same order as Android: the preferred source's saved file, the stream's own subtitle, any saved file, then online search.
  // Only a subtitle that is not Korean gets the online Korean offer; fansubs and the user's own files are final.
  const offerAfter=(source,korean)=>{if(!korean&&!['kairan','csora','anissia','user','gemini'].includes(source))offerKoreanSubtitle(title,episode,requestId,selectionRequestId,currentSubtitle)};
  // Re:ANIME and Miruro: like Android only a Korean track is applied by itself; any other language is left for the user
  // to pick from the track list while the Korean search runs.
  const reanime=currentPlaybackContext.episode?.provider==='reanime',koreanUrl=url=>/(?:^|[^a-z])(?:kor|korean|ko)(?:[^a-z]|$)|한국/i.test(decodeURIComponent(String(url||'')));
  // A downloaded episode's subtitle was picked for it when it was saved (a fansub, or the track the user chose).
  const fromDownload=Boolean(stream?.downloaded),fansub=fromDownload&&/Kairan|Csora|Anissia/.test(stream.subtitleLabel||'');
  const track=preferredKoreanSubtitleTrack(stream?.subtitleTracks),legacyDownloadedKorean=currentPlaybackContext.episode?.provider==='linkani'&&Boolean(stream?.subtitleUrl),streamKorean=Boolean(track)||currentPlaybackContext.resolveKind==='linkkf'||legacyDownloadedKorean||(reanime&&koreanUrl(stream?.subtitleUrl))||fromDownload;
  // The site's own Korean subtitle (a Korean track, Linkkf's): the next episode most likely has one too, so it is not
  // translated ahead unless the user asks for a translation (see prepareNextEpisode).
  currentPlaybackContext.siteKorean=Boolean(track)||currentPlaybackContext.resolveKind==='linkkf'||legacyDownloadedKorean||(reanime&&koreanUrl(stream?.subtitleUrl));
  // A machine translation stands for the Re:Anime / Jimaku subtitle it was made from when it was the last one put on
  // (one made in the background beside a Korean subtitle sits at the end of the list and does not take its place).
  const savedPreferred=(['reanime','jimaku'].includes(preferred)&&saved[0]?.source==='gemini'&&saved[0])||saved.find(entry=>entry.source===preferred);if(savedPreferred){await applySavedSubtitle(savedPreferred);if(!isCurrentSelection())return false;offerAfter(savedPreferred.source,savedPreferred.source!=='jimaku');translateAlongside(savedPreferred.source,requestId);return true}
  if(stream?.subtitleUrl&&(!reanime||streamKorean)){if(!fromDownload&&(track||stream.subtitleTrack))currentPlaybackContext.selectedSubtitleTrack=track?.url||stream.subtitleTrack;renderSubtitleTracks();const source=track?'reanime':currentPlaybackContext.resolveKind==='linkkf'?'linkkf':reanime?'reanime':'provider';if(!track)currentPlaybackContext.streamSubtitle={src:stream.subtitleUrl,label:stream.subtitleLabel||'제공 자막',options:{path:stream.subtitlePath||null,assUrl:stream.subtitleAss?.url||null,assPath:stream.subtitleAss?.path||null,fonts:stream.subtitleAss?.fonts||[],source:stream.subtitlePath?source:null}};attachSubtitle(stream.subtitleUrl,track&&!fromDownload?`${trackSourceLabel()} ${track.label} 자막`:stream.subtitleLabel||(fromDownload?'다운로드 자막':'제공 자막'),{path:stream.subtitlePath||null,assUrl:stream.subtitleAss?.url||null,assPath:stream.subtitleAss?.path||null,fonts:stream.subtitleAss?.fonts||[],source:stream.subtitlePath?source:null});
    if(!fansub)offerAfter(source,streamKorean);
    if(streamKorean)translateAlongside(source,requestId);
    return true}
  if(saved[0]){await applySavedSubtitle(saved[0]);if(!isCurrentSelection())return false;offerAfter(saved[0].source,!['provider','jimaku'].includes(saved[0].source));translateAlongside(saved[0].source,requestId);return true}
  // The search gives way to whatever the user picks meanwhile (a track, a Jimaku file, a saved or own subtitle).
  const before=currentSubtitle,superseded=()=>!isCurrentSelection()||Boolean(currentPlaybackContext.selectedSubtitleTrack)||currentSubtitle!==before;$('#subtitleState').textContent='온라인 자막을 찾는 중...';
  const found=await onlineSubtitleFor(title,episode,subtitleSearchAnime());if(superseded())return false;if(found){attachOnlineSubtitle(found);translateAlongside(found.source,requestId);return true}
  if(await autoTranslate(superseded))return true;
  if(superseded())return false;if(typeof whisperWhenNoSubtitle==='function'&&await whisperWhenNoSubtitle())return true;if(superseded())return false;const needsTmdb=currentPlaybackContext.episode?.provider==='reanime'&&!(await window.lilac.tmdbKey().catch(()=>({})))?.key;if(superseded())return false;$('#subtitleState').textContent=needsTmdb?'Kairan/Csora 자막을 찾지 못했습니다. 설정 > 한국어 제목 검색에서 TMDB API 키를 넣으면 더 많은 작품을 찾을 수 있어요.':trackProvider()&&currentPlaybackContext.subtitleTracks?.length?`한국어 자막이 없습니다. 아래 ${trackSourceLabel()} 트랙에서 다른 언어를 고르거나 내 자막 파일을 열 수 있어요.`:'자동으로 찾은 자막이 없습니다. 내 자막 파일을 열 수 있어요.';return false;
}
// 설정 > 자막 자동 번역 translates from the best source the episode has: its Jimaku file (Japanese, made for the
// broadcast), else the site's Japanese track, else its English one (the dialogue track: not signs & songs alone, and
// a written one before an AI dub transcript).
function translationSourceTrack(){
  const tracks=currentPlaybackContext.subtitleTracks||[],text=track=>`${track.label} ${track.language||''}`;
  const japanese=tracks.find(track=>/japanese|日本/i.test(text(track))||/^ja(?:[-_]|$)/i.test(track.language||''));if(japanese)return japanese;
  const rank=track=>/signs|songs|forced/i.test(track.label)?3:/dubtitle|\(ai\)|\bai\b/i.test(track.label)?2:/dialogue|full/i.test(track.label)?0:1;
  return tracks.filter(track=>/english/i.test(text(track))||/^en(?:[-_]|$)/i.test(track.language||'')).sort((a,b)=>rank(a)-rank(b))[0]||null;
}
// No Korean subtitle anywhere (no Korean track, nothing from Kairan / Csora / Anissia): the best source is put on and
// translated (it plays until the translation is in).
// manual: asked for by the user (the Re:Anime / Miruro chip), like pressing 번역.
// provider: the side to use (the AI 번역 chip, also with 자막 자동 번역 off).
async function autoTranslate(superseded,manual=false,provider=null){
  translationSettings=await window.lilac.geminiSettings().catch(()=>translationSettings);provider||=autoTranslateProvider();
  const anime=subtitleSearchAnime();
  if(superseded()||!provider)return false;
  $('#subtitleState').textContent=prefersAiSubtitle()?'번역할 자막을 찾는 중...':'한국어 자막이 없어 번역할 자막을 찾는 중...';
  const files=anime?await loadJimakuList():[];if(superseded())return false;
  if(files.length){await applyJimaku(files[0],manual);return true}
  const track=translationSourceTrack();if(!track)return false;
  const requestId=playbackRequestId;if(!await selectSubtitleTrack(track,{auto:true,notice:`${track.label} 자막을 먼저 띄웠어요. 번역되는 대로 한국어로 바뀌어요.`})||requestId!==playbackRequestId)return false;
  await translateSubtitleTrack(provider,manual);return true;
}
// A Kairan / Csora / Anissia subtitle is on: a machine translation is made beside it from the same best source, in the
// background, and saved for the episode (at the end of its list), for when the fansub does not fit (another episode's,
// a wrong season). Not beside the site's own Korean subtitle (a RE:Anime / Miruro Korean track, Linkkf's), which is the
// episode's, as downloads do. Once per episode; it stops when the episode changes.
let backgroundRun=1e6;const alongsideNoted=new Set();
async function translateAlongside(source,requestId){
  if(['gemini','user','jimaku'].includes(source)||currentPlaybackContext.siteKorean)return;
  translationSettings=await window.lilac.geminiSettings().catch(()=>translationSettings);
  const provider=autoTranslateProvider(),key=subtitleStoreKey(),anime=subtitleSearchAnime(),episode=Number($('#skipEpisode').value)||Number(currentPlaybackContext.episode?.number)||1;
  if(!key||!provider||requestId!==playbackRequestId)return;
  if((await window.lilac.savedSubtitles(key).catch(()=>[])).some(entry=>entry.source==='gemini'))return;
  try{
    const files=anime?await loadJimakuList():[],track=files.length?null:translationSourceTrack();if(requestId!==playbackRequestId||(!files.length&&!track))return;
    const file=files.length?await window.lilac.jimakuDownload(files[0],anime,episode):await trackFile(track),name=files.length?'Jimaku':track.label;if(requestId!==playbackRequestId)return;
    const run=++backgroundRun;translationEpisodes.set(run,key);
    try{
      const result=await window.lilac.translateSubtitle({path:file.path,title:currentPlaybackContext.subtitleTitle||$('#skipTitle').value.trim(),id:run,provider,anime,anySide:true});
      await window.lilac.saveSubtitle(key,{source:'gemini',label:translatedLabel(result,name),path:result.path,behind:true,from:file.path,fromName:name});
      if(key===subtitleStoreKey()){currentPlaybackContext.savedSubtitleEntries=await window.lilac.savedSubtitles(key).catch(()=>currentPlaybackContext.savedSubtitleEntries||[]);renderSavedSubtitleList()}
      if((result.engine==='로컬 AI'||translationSettings?.prepareNextCloud)&&requestId===playbackRequestId&&!currentPlaybackContext.siteKorean)prepareNextEpisode(engineSide(result));
      if(key===subtitleStoreKey()){renderSubtitleSheet();if(!alongsideNoted.has(seriesKey())){alongsideNoted.add(seriesKey());toast('번역본도 만들어 뒀어요. 한국어 자막이 맞지 않으면 플레이어 설정 > 자막 > 저장된 자막에서 골라 보세요.')}}
    }finally{translationEpisodes.delete(run)}
  }catch{/* the Korean subtitle stays; nothing to show */}
}
function communityLabel(source,result={}){return source==='anissia'?`Anissia${result.maker?` · ${result.maker}`:''} 자막`:`${source==='kairan'?'Kairan':'Csora'} 자막`}
function subtitleSearchAnime(){const anime=currentPlaybackContext.anime;return anime?{provider:anime.provider,id:anime.id,title:anime.title||anime.title_english||'',anilistId:anime.anilistId||null,malId:anime.malId||null}:null}
function syncAssEffectsUI(){$('#assEffectsSheet').checked=assEffectsEnabled()}
function syncSubtitleFontUI(){const choice=localStorage.getItem('subtitleFont')||'기본체',file=localStorage.getItem('subtitleFontPath')||'';$$('#fontChoices button').forEach(button=>button.classList.toggle('selected',!file&&button.dataset.value===choice));$('#subtitleFontFile').textContent=file?`사용자 폰트: ${file.split(/[\\/]/).pop()}`:'폰트 파일을 지정하면 선택한 폰트 대신 사용합니다.';$('#resetSubtitleFont').classList.toggle('hidden',!file)}
async function subtitleFontChanged(){subtitleFontPromise=null;syncSubtitleFontUI();await applyCueStyle();if(currentSubtitle?.assUrl)renderAssSubtitle()}
function isKoreanTrack(track){return /kor|korean|한국/i.test(`${track.language} ${track.label}`)||/^ko(?:[-_]|$)/i.test(track.language||"")||/_kor_/i.test(track.url)}
function isTranslatedSubtitleTrack(track){const label=`${track?.label||''} ${track?.language||''}`;return Boolean(track?.translatedUrl)||/\b(?:ai|auto(?:matic)?|machine|translat(?:ed|ion)|transcript(?:ion)?)\b|번역/i.test(label)}
function koreanSubtitleTrackRank(track){const label=`${track?.label||''} ${track?.language||''}`,special=/\bsigns?\b|\bsongs?\b|\bs\s*&\s*s\b|\bforced\b|\bcommentary\b|\bkaraoke\b|간판|노래/i.test(label);if(special)return 3;if(isTranslatedSubtitleTrack(track))return 2;if(/\bfull\b|\bdialog(?:ue)?\b|\bcomplete\b|\bmain\b|대사|전체/i.test(label))return 0;return 1}
function preferredKoreanSubtitleTrack(tracks){return (Array.isArray(tracks)?tracks:[]).map((track,index)=>({track,index})).filter(item=>item.track&&isKoreanTrack(item.track)).sort((a,b)=>koreanSubtitleTrackRank(a.track)-koreanSubtitleTrackRank(b.track)||Number(!(a.track.default||a.track.isDefault))-Number(!(b.track.default||b.track.isDefault))||a.index-b.index)[0]?.track||null}
function subtitleTrackDisplayRank(track){if(isKoreanTrack(track))return koreanSubtitleTrackRank(track);if(/english|^en(?:[-_]|$)/i.test(`${track?.label||''} ${track?.language||''}`))return 4;if(/japanese|^ja(?:[-_]|$)/i.test(`${track?.label||''} ${track?.language||''}`))return 5;return 6}
// Re:ANIME/FlixCloud and Miruro expose every subtitle language; Android v0.3.9 lets the user pick one. The "reanime"
// subtitle source stands for the playing source's tracks.
const TRACK_PROVIDERS=['reanime','miruro'];
function trackProvider(){const provider=currentPlaybackContext.episode?.provider;return TRACK_PROVIDERS.includes(provider)?provider:null}
function trackSourceLabel(){return trackProvider()==='miruro'?'Miruro':'Re:Anime'}
function renderSubtitleTracks(){
  const context=currentPlaybackContext,box=$('#subtitleTracks'),list=$('#subtitleTrackList'),tracks=Array.isArray(context.subtitleTracks)?context.subtitleTracks:[],provider=trackProvider(),hasTracks=Boolean(provider),loading=Boolean(context.resolving||context.tracksLoading||context.subtitleTrackStatus==='loading');
  $('#subtitleTracks .sheet-tracks-head b').textContent=`${trackSourceLabel()} 자막 트랙`;$$('[data-source="reanime"]').forEach(button=>(button.querySelector('b')||button).textContent=trackProvider()==='miruro'?'Miruro':'Re:Anime');
  // Only the sources this episode can use: the site's own subtitle (Linkkf) or tracks (Re:Anime / Miruro) when it has them.
  $('#psSubtitleSources [data-source="linkkf"]').classList.toggle('hidden',currentPlaybackContext.resolveKind!=='linkkf');$('#psSubtitleSources [data-source="reanime"]').classList.toggle('hidden',!trackProvider());
  box.classList.toggle('hidden',!hasTracks||openSheet()!=='reanime');if(!hasTracks){list.replaceChildren();return}
  const status=tracks.length?`${tracks.length}개 트랙`:loading?'현재 회차의 자막 트랙을 확인하는 중…':context.subtitleTrackStatus==='error'?`${trackSourceLabel()} 자막 트랙을 불러오지 못했습니다.`:context.subtitleTrackStatus==='loaded'?'이 회차에는 선택 가능한 자막 트랙이 없습니다.':`${trackSourceLabel()} 자막 트랙을 아직 확인하지 않았습니다.`;
  $('#subtitleTrackState').textContent=status;$('#reloadSubtitleTracks').classList.toggle('hidden',provider!=='reanime'||Boolean(tracks.length||loading));
  // Korean, English and Japanese first; a label like "Chinese (Chinese (Han, Simplified) - Full Subtitles)" shows the
  // language on top and the rest small underneath.
  list.replaceChildren(...tracks.map((track,index)=>({track,index})).sort((a,b)=>subtitleTrackDisplayRank(a.track)-subtitleTrackDisplayRank(b.track)||Number(!(a.track.default||a.track.isDefault))-Number(!(b.track.default||b.track.isDefault))||a.index-b.index).map(({track})=>{const button=document.createElement('button'),selected=currentPlaybackContext.selectedSubtitleTrack===track.url;button.type='button';button.className=`track-option${selected?' selected':''}`;button.setAttribute('aria-pressed',String(selected));button.title=track.label;
    const parts=String(track.label||'').match(/^(.*?)\s*\((.*)\)$/),name=parts?.[1]||track.label,detail=parts?parts[2].replace(name,'').replace(/^[\s-]+/,'').trim():'';
    button.innerHTML=`<span><b>${escapeHtml(name)}</b>${detail?`<em>${escapeHtml(detail)}</em>`:''}</span><small>${escapeHtml(String(track.format||'vtt').toUpperCase())}${isTranslatedSubtitleTrack(track)?' · 번역 트랙':''}</small>`;button.onclick=()=>selectSubtitleTrack(track);return button}));
}
// Downloaded episodes play from disk, so fetch the Re:ANIME track list separately.
function loadMissingSubtitleTracks(){
  const context=currentPlaybackContext,episode=context.episode;if(episode?.provider!=='reanime'||context.subtitleTracks?.length)return Promise.resolve();
  if(context.subtitleTracksPromise)return context.subtitleTracksPromise;
  if(context.tracksLoading)return Promise.resolve();
  const requestId=playbackRequestId;context.subtitleTrackStatus='loading';context.tracksLoading=true;renderSubtitleTracks();
  const pending=Promise.resolve().then(async()=>{
    try{const result=await window.lilac.providerSubtitleTracks(episode);if(requestId!==playbackRequestId||currentPlaybackContext!==context)return;if(!Array.isArray(result?.tracks))throw new Error('자막 트랙 응답이 올바르지 않습니다.');context.subtitleTracks=result.tracks;context.subtitleTrackStatus='loaded';context.subtitleReferer=result.referer||context.subtitleReferer}
    catch{if(requestId===playbackRequestId&&currentPlaybackContext===context)context.subtitleTrackStatus='error'}
    finally{if(context.subtitleTracksPromise===pending)context.subtitleTracksPromise=null;if(requestId===playbackRequestId&&currentPlaybackContext===context){context.tracksLoading=false;renderSubtitleTracks()}}
  });
  context.subtitleTracksPromise=pending;
  return pending;
}
// Korean translation (the translation API or the local AI, 설정 > 자막 자동 번역) of the selected Re:Anime / Miruro track or the picked
// Jimaku file. Tracks saved with a download carry their translation, which is applied as is (also offline).
// Each place has an API and a local AI button; a picked Jimaku file is translated by itself as set in 설정. When the
// one asked for is not set up or stops (no key, the API's allowance used up, no model), the other one
// takes over if it is set up.
let translationSettings=null;
const translationReady=provider=>provider==='local'?(translationSettings?.localModels||[]).some(model=>model.id===translationSettings.localModel&&model.installed):provider==='cloud'?Boolean(translationSettings?.cloudReady):Boolean(autoProvider());
const autoProvider=()=>translationReady('cloud')?'cloud':translationReady('local')?'local':null;
// The side for the translations made by themselves (설정 > 자막 자동 번역 on): the one that translated the series last
// (see seriesPick), else 설정's choice, or the other side when only that one is set up (번역 API picked with no key but a
// local model on disk): no "could not use" note on every episode, and the translation is looked up where it was made
// (the next episode translated ahead).
const autoTranslateProvider=()=>{const wanted=translationSettings?.jimakuTranslate,other=wanted==='local'?'cloud':'local',picked=seriesPick().provider;if(!['cloud','local'].includes(wanted))return null;if(['cloud','local'].includes(picked)&&translationReady(picked))return picked;return translationReady(wanted)?wanted:translationReady(other)?other:null};
const cloudName=()=>translationSettings?.cloudName||'Gemini';
const translatedLabel=(result,name)=>`${result.engine||(String(result.model||'').startsWith('local:')?'로컬 AI':'AI')} 번역 (${name})`;
// A track's file: the copy saved with the download, else fetched.
const trackFile=track=>track.localUrl?Promise.resolve({path:track.path,url:track.localUrl,assPath:track.assUrl?track.assPath:null,assUrl:track.assUrl||null,fonts:[]}):window.lilac.remoteSubtitle(track.url,currentPlaybackContext.subtitleReferer);
const ipcMessage=error=>String(error?.message||error).replace(/^Error invoking remote method '[^']+': (?:Error: )?/,'');
async function translateSubtitleTrack(provider='cloud',manual=false){
  const context=currentPlaybackContext,tracks=context.subtitleTracks||[],button=provider==='local'?$('#translateNowLocal'):$('#translateNow');
  const track=tracks.find(item=>item.url===context.selectedSubtitleTrack);
  if(!track){toast(tracks.length?'번역할 자막 트랙을 먼저 선택하세요.':`번역할 ${trackSourceLabel()} 자막 트랙이 없습니다.`);return}
  if(track.translatedUrl){currentSubtitlePath=track.translatedPath;attachSubtitle(track.translatedUrl,`AI 번역 (${track.label})`,{path:track.translatedPath,source:'gemini'});return}
  // The track on screen is translated from its file there (fetched again it would be saved under another name, and its
  // lines could not be shown as they are translated).
  const shown=currentSubtitle?.source==='reanime'&&currentSubtitle.path&&currentSubtitle.path===currentSubtitlePath?currentSubtitle.path:'';
  await runTranslation({file:()=>shown?Promise.resolve({path:shown}):trackFile(track),name:track.label,button,provider,manual});
}
// Translates a subtitle file (file: a function giving {path}) and applies the result; the button shows the progress
// and, pressed again, cancels the run (the lines done so far are kept: the next run goes on from them). Only the newest
// run applies its result (picking another Jimaku file while one is translated), and a button is put back by the run
// that last used it. A run for an episode no longer playing is cancelled when another episode starts.
const translationButtons=new Map(),translationEpisodes=new Map();let translationRun=0,translating=null;
const TRANSLATION_CANCELLED=/번역을 취소했습니다/;
function cancelButtonRun(button){const run=Number(button.dataset.run);if(!run||!translationButtons.has(run))return false;window.lilac.cancelTranslation(run).catch(()=>{});return true}
function beginSubtitleSelection(){++subtitleSelectionRequestId;++translationRun;$('#subtitleOffer')?.classList.add('hidden');for(const button of [$('#translateNow'),$('#translateNowLocal')])cancelButtonRun(button);return subtitleSelectionRequestId}
function cancelOtherEpisodeTranslations(){const episode=subtitleStoreKey();for(const [run,key] of translationEpisodes)if(key!==episode)window.lilac.cancelTranslation(run).catch(()=>{})}
// A translation for the episode on screen is running: its progress stays in the subtitle state line.
const translatingNow=()=>translating?.requestId===playbackRequestId;
async function runTranslation({file,name,button,provider,manual=false,fresh=false,linesKey=''}){
  translationSettings=await window.lilac.geminiSettings().catch(()=>translationSettings);
  if(!translationReady('cloud')&&!translationReady('local')){toast(provider==='local'?'설정 > 자막 자동 번역에서 로컬 AI 모델을 먼저 받아 주세요.':`설정 > 자막 자동 번역에서 ${cloudName()} API 키를 넣어 주세요.`);return}
  cancelButtonRun(button); // a run this button was showing gives way (another Jimaku file picked)
  // The API and the local AI do not translate at once: the one pressed last does, the other's run stops.
  for(const other of [$('#translateNow'),$('#translateNowLocal')])if(other!==button)cancelButtonRun(other);
  const label=button.dataset.label||(button.dataset.label=button.textContent),run=++translationRun;
  const requestId=playbackRequestId,title=currentPlaybackContext.subtitleTitle||$('#skipTitle').value.trim(),current=()=>requestId===playbackRequestId&&run===translationRun;
  translationButtons.set(run,button);translationEpisodes.set(run,subtitleStoreKey());translating={run,requestId,name};button.dataset.run=String(run);button.textContent='번역 준비 중… · 취소';$('#subtitleState').textContent=`${name} 자막을 한국어로 번역하는 중...`;renderSubtitleSheet();
  try{
    const source=await file();if(!current())return;
    if(translating?.run===run)translating.path=source.path;
    const result=await window.lilac.translateSubtitle({path:source.path,title,id:run,provider,anime:subtitleSearchAnime(),playing:$('#video').currentTime||0,fresh,only:manual&&provider==='local',anySide:!manual,linesKey});if(!current())return;
    // Its source was synced while it ran: the translation is retimed the same way.
    const fix=syncFixes.get(source.path),synced=fix?await window.lilac.retimeSubtitle({subtitlePath:result.path,...fix}).catch(()=>null):null;if(!current())return;
    if(synced)syncChecked.add(synced.path);const done=synced||result;
    currentSubtitlePath=done.path;attachSubtitle(fresh?`${done.url}?again=${Date.now()}`:done.url,`${translatedLabel(result,name)}${synced?SYNCED:''}`,{path:done.path,source:'gemini',from:source.path,fromName:name,...(synced?{notice:'번역을 마치고 맞춰 둔 자막 싱크를 적용했습니다.'}:{})});
    // A button pressed: its side goes on for the series (one made by itself that another side finished does not move it).
    if(manual)rememberSeriesPick({provider:engineSide(result)});
    // The local AI translated this episode (or the API, with 번역 API로도 다음 화 미리 번역 on): the next one is made ready
    // meanwhile by the same side (see prepareNextEpisode).
    // Pressed with a Korean subtitle there: the series goes on in machine translation.
    if(manual&&(currentPlaybackContext.koreanFound||currentPlaybackContext.siteKorean))preferAiSubtitle(true);
    if((result.engine==='로컬 AI'||translationSettings?.prepareNextCloud)&&(manual||!currentPlaybackContext.siteKorean||prefersAiSubtitle()))prepareNextEpisode(engineSide(result));
    if(result.fallbackNote)toast(`${result.fallbackNote}${result.fallbackReason?`: ${result.fallbackReason}`:'.'}`);
    if(result.failed)toast(`${result.failed}줄은 번역하지 못해 원문으로 남겼습니다.`);
  }catch(error){if(current()){if(TRANSLATION_CANCELLED.test(ipcMessage(error)))$('#subtitleState').textContent='번역을 멈췄어요. 다시 누르면 멈춘 곳부터 이어서 번역해요.';else{$('#subtitleState').textContent='자동 번역에 실패했습니다.';toast(`자동 번역 실패: ${ipcMessage(error)}`)}}}
  finally{translationButtons.delete(run);translationEpisodes.delete(run);if(translating?.run===run)translating=null;if(button.dataset.run===String(run)){delete button.dataset.run;button.textContent=label}renderSubtitleSheet()}
}
// The lines translated so far are on screen while the rest is translated (the run starts where the episode is): the
// subtitle being translated gets its cues again from its file, with those lines in Korean, and is laid out as when it
// was loaded (an ASS file drawn with its effects is shown as plain cues meanwhile, as its translation will be).
// raw: a cue's text as the translator reads it (tags off), text: the translated cue.
const plainCueText=text=>text.replace(/<[^>]*>/g,'').replace(/&nbsp;/g,' ').replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&amp;/g,'&').trim();
function vttCueList(text){
  const seconds=value=>value.trim().split(/\s/)[0].replace(',','.').split(':').map(Number).reduce((sum,part)=>sum*60+part,0),cues=[];
  for(const block of text.replace(/^﻿/,'').replace(/\r/g,'').split(/\n{2,}/)){const lines=block.split('\n'),at=lines.findIndex(line=>line.includes('-->'));if(at<0)continue;const [start,end]=lines[at].split('-->');const body=lines.slice(at+1).join('\n');cues.push({start:seconds(start),end:seconds(end),text:body,raw:plainCueText(body)})}
  return cues;
}
async function showTranslatedLines(items){
  const run=translating;if(!run?.path||currentSubtitle?.path!==run.path)return;
  run.lines??=new Map();for(const item of items)run.lines.set(item.raw,item.text);
  run.cues??=fetch(currentSubtitle.src).then(response=>response.text()).then(vttCueList).catch(()=>null);
  const cues=await run.cues,track=$('#video').textTracks[0];
  if(!cues?.length||!track?.cues||translating!==run||currentSubtitle?.path!==run.path)return;
  if(currentSubtitle.assRendering){currentSubtitle.assRendering=false;window.LilacAss?.destroy();setVttVisible()}
  // Only the cues whose lines came in are replaced (as libass takes one event at a time), not the whole track every batch.
  // (A blank: a bilingual file's Chinese line, left out of its translation.)
  setVttCues(track,flatVttLines(cues.map(cue=>({start:cue.start,end:cue.end,text:run.lines.get(cue.raw)??cue.text})).filter(cue=>cue.text)));
  track.lilacFlat=true;applyVttLayout();
}
// Jimaku (Android JIMAKU_USER_SELECTION_V2): the episode's Japanese subtitle files are listed for the user to pick; the
// picked one is applied, saved for the episode and, when set up, translated into Korean right away. Like the Re:Anime /
// Miruro tracks, the list is in the sheet for every episode the app knows the series of: it is loaded when the episode
// starts, once (the automatic Jimaku fallback reads the same list).
function loadJimakuList(){
  const context=currentPlaybackContext,anime=subtitleSearchAnime();
  if(!anime){renderJimaku();return Promise.resolve([])}
  if(!context.jimakuListing){
    // A server switch copies the context while the list may still be loading, so the result goes to whichever context
    // holds this listing now.
    const episode=Number($('#skipEpisode').value)||Number(context.episode?.number)||1,settle=(files,error)=>{for(const target of new Set([context,currentPlaybackContext]))if(target.jimakuListing===listing){target.jimakuFiles=files;target.jimakuError=error}if(currentPlaybackContext.jimakuListing===listing)renderJimaku();return files};
    const listing=window.lilac.jimakuList(anime,episode,seriesPick().jimaku||'').then(files=>settle(files,''),error=>settle(null,ipcMessage(error)));
    context.jimakuListing=listing;context.jimakuError='';renderJimaku();
  }
  return context.jimakuListing.then(files=>files||[]);
}
// The Jimaku chip: show the list (loading it if it failed before) and scroll it into view.
async function openJimaku(){
  const context=currentPlaybackContext;if(!subtitleSearchAnime()){toast('작품 정보가 없어 Jimaku를 찾을 수 없습니다.');return}
  if(context.jimakuError){context.jimakuListing=null;context.jimakuError=''}
  context.sheetSource='jimaku';pressSubtitleSource('jimaku');renderSubtitleSheet();$('#jimakuBox').scrollIntoView({block:'nearest'});await loadJimakuList();
}
function renderJimaku(){
  const context=currentPlaybackContext,files=context.jimakuFiles||[];
  $('#jimakuBox').classList.toggle('hidden',!subtitleSearchAnime()||openSheet()!=='jimaku');
  $('#jimakuState').textContent=!subtitleSearchAnime()?'작품 정보가 없어 찾을 수 없습니다.':context.jimakuError?context.jimakuError:!context.jimakuFiles?'Jimaku에서 찾는 중…':files.length?`${files.length}개 파일`:'이 회차의 파일이 없습니다.';
  $('#jimakuList').replaceChildren(...files.map(file=>{const button=document.createElement('button'),selected=context.jimakuFile===file.url;button.type='button';button.className=`track-option${selected?' selected':''}`;button.setAttribute('aria-pressed',String(selected));button.innerHTML=`<span>${escapeHtml(file.name)}</span><small>${escapeHtml(file.name.split('.').pop().toUpperCase())}${file.size?` · ${Math.max(1,Math.round(file.size/1024))}KB`:''}</small>`;button.onclick=()=>applyJimaku(file,true);return button}));
}
async function applyJimaku(file,manual=false){
  const context=currentPlaybackContext,requestId=playbackRequestId,selectionRequestId=manual?beginSubtitleSelection():subtitleSelectionRequestId,isCurrentSelection=()=>requestId===playbackRequestId&&selectionRequestId===subtitleSelectionRequestId,episode=Number($('#skipEpisode').value)||Number(context.episode?.number)||1;$('#subtitleState').textContent='Jimaku 자막을 받는 중...';
  try{
    const result=await window.lilac.jimakuDownload(file,subtitleSearchAnime(),episode);if(!isCurrentSelection())return;
    context.jimakuFile=file.url;context.jimakuSubtitle={path:result.path,name:file.name};context.selectedSubtitleTrack=null;currentSubtitlePath=result.path;if(manual)rememberSeriesPick({jimaku:file.name});
    const provider=await jimakuAutoProvider();if(!isCurrentSelection())return;
    attachSubtitle(result.url,'Jimaku 자막',{path:result.path,assUrl:result.assUrl,assPath:result.assPath,fonts:result.fonts,source:'jimaku',notice:provider?JIMAKU_TRANSLATING:''});renderJimaku();renderSubtitleTracks();
    if(provider)translateJimaku(provider,manual);
  }catch(error){if(isCurrentSelection()){$('#subtitleState').textContent='Jimaku 자막을 받지 못했습니다.';toast(`Jimaku: ${ipcMessage(error)}`)}}
}
const JIMAKU_TRANSLATING='일본어 자막을 먼저 띄웠어요. 번역되는 대로 한국어로 바뀌어요.';
// 설정 > 자막 자동 번역: off, the translation API or the local AI (null: off, or neither is set up).
async function jimakuAutoProvider(){
  translationSettings=await window.lilac.geminiSettings().catch(()=>translationSettings);
  const wanted=translationSettings?.jimakuTranslate;if(wanted!=='cloud'&&wanted!=='local')return null;
  const provider=autoTranslateProvider();if(provider)return provider;
  toast(`${cloudName()} API 키도 로컬 AI 모델도 없어 자동 번역을 건너뛰었습니다. 설정 > 자막 자동 번역에서 준비할 수 있어요.`);return null;
}
// A Jimaku file saved for the episode whose translation never came in (the episode was closed while it ran, the API
// was out of quota): translated again when the episode opens. A finished translation comes from the cache at once,
// and one still running is joined.
async function applySavedJimaku(entry){
  const requestId=playbackRequestId,selectionRequestId=subtitleSelectionRequestId,provider=await jimakuAutoProvider();if(requestId!==playbackRequestId||selectionRequestId!==subtitleSelectionRequestId)return;
  currentPlaybackContext.jimakuSubtitle={path:entry.path,name:entry.label};
  currentSubtitlePath=entry.path;attachSubtitle(entry.url,entry.label,{path:entry.path,assUrl:entry.assUrl,assPath:entry.assPath,fonts:entry.fonts,source:entry.source,saved:true,notice:provider?JIMAKU_TRANSLATING:''});renderJimaku();
  if(provider)translateJimaku(provider);
}
// Prepare the next episode using site Japanese, Jimaku, then site English. The main process
// checks for Korean subtitles before translating. Manual translation remains available.
// Only while 다음 화 미리 준비 > AI 번역 is on; with 자막과 싱크 on, the translation is synced too.
function prepareNextEpisode(provider){
  if(!playerFlag('prepareNextTranslation'))return;
  const next=typeof siblingEpisode==='function'?siblingEpisode(1):null,anime=subtitleSearchAnime();if(!next||!anime)return;
  window.lilac.prepareEpisodeSubtitle({anime,episode:episodeNumberOf(next)||1,item:JSON.parse(JSON.stringify(next)),title:currentPlaybackContext.subtitleTitle||$('#skipTitle').value.trim(),provider,jimaku:seriesPick().jimaku||'',sync:playerFlag('prepareNextSubtitle')}).catch(()=>{});
}
// 다음 화 미리 준비 (설정 > 재생): while an episode plays, the next one is made ready in the background, each part as
// 설정 says: its stream (영상: found now, used when the episode opens if it still answers), its Korean subtitle synced
// to it (자막과 싱크: found and kept for the episode, synced by its site track), and its machine translation when it
// has no Korean one (AI 번역). Once per next episode, as this one starts playing.
const preparedStreams=new Map();let preparedNext='';
async function prepareNext(){
  const next=typeof siblingEpisode==='function'?siblingEpisode(1):null,context=currentPlaybackContext,requestId=playbackRequestId;
  if(!next||preparedNext===episodeRef(next))return;
  const ref=episodeRef(next),anime=subtitleSearchAnime(),title=context.subtitleTitle||$('#skipTitle').value.trim(),number=episodeNumberOf(next)||1,current=()=>requestId===playbackRequestId;
  preparedNext=ref;
  const downloaded=jobByRef(ref)?.status==='completed';
  let stream=null;
  if(playerFlag('prepareNextVideo')&&!downloaded){
    try{
      const koreanSearch=['ohli24','linkani'].includes(next.provider)?Promise.resolve(null):onlineSubtitleFor(title,number,anime).catch(()=>null);
      stream=['animenosub','miruro'].includes(next.provider)?await resolveWithVideoServer(next,koreanSearch,context.anime,{},episode=>window.lilac.prepareEpisodeStream(episode))
        :await window.lilac.prepareEpisodeStream(context.resolveKind==='linkkf'?{...next,resolveKind:'linkkf'}:next);
      // Its first segments are fetched ahead from where it will start: its saved progress, as the player resumes it.
      const saved=Number(state.history.find(x=>x.key===`${next.provider||context.resolveKind||'linkkf'}:${next.url||next.token||next.id||next.number}`)?.progress)||0;
      if(stream?.url){preparedStreams.set(ref,stream);window.lilac.streamWarm(stream.url,saved>0&&saved<95?saved/100:0).catch(()=>{});}
    }catch{stream=null}
    if(!current())return;
  }
  if(downloaded||['ohli24','linkani'].includes(next.provider))return;
  const found=playerFlag('prepareNextSubtitle')?await onlineSubtitleFor(title,number,anime).catch(()=>null):null;if(!current())return;
  if(found&&stream?.subtitleTracks?.length)window.lilac.syncPreparedSubtitle({item:JSON.parse(JSON.stringify(next)),file:found.result.path,assPath:found.result.assPath||null,fonts:found.result.fonts||[],label:communityLabel(found.source,found.result),source:found.source,tracks:stream.subtitleTracks,referer:stream.referer||''}).catch(()=>{});
  if(!found&&!context.siteKorean)prepareNextEpisode(seriesPick().provider||'');
}
function translateJimaku(provider='cloud',manual=false){const subtitle=currentPlaybackContext.jimakuSubtitle;if(subtitle)runTranslation({file:async()=>subtitle,name:'Jimaku',button:provider==='local'?$('#translateNowLocal'):$('#translateNow'),provider,manual})}
// The one 번역 row translates the subtitle on screen: the picked Jimaku file, or the picked track.
const translateShown=provider=>{beginSubtitleSelection();const kind=translatableSubtitle(),button=provider==='local'?$('#translateNowLocal'):$('#translateNow'),again=retranslatable();if(again)return runTranslation({file:async()=>({path:again.from}),name:again.fromName||'자막',button,provider,manual:true,fresh:true});if(kind==='jimaku')return translateJimaku(provider,true);if(kind==='user'){const path=currentSubtitle.path;return runTranslation({file:async()=>({path}),name:'내 자막',button,provider,manual:true})}if(kind==='whisper'){const path=currentSubtitle.path;return runTranslation({file:async()=>({path}),name:'Whisper',button,provider,manual:true,linesKey:path})}return translateSubtitleTrack(provider,true)};
function manualChatgptIsCurrent(state=manualChatgptTranslation){return Boolean(state&&state.requestId===playbackRequestId&&state.selectionRequestId===subtitleSelectionRequestId&&state.sourcePath===currentSubtitle?.path&&state.episodeKey===subtitleStoreKey())}
let manualChatgptTranslation=null,manualChatgptPanelOpen=false;
let manualChatgptPrefs={autoCleanup:true,cleanupTiming:'immediate'},manualChatgptCleanupTimer=null;
const manualChatgptStatusText={ready:'준비 중', 'awaiting-response':'ChatGPT 응답 대기',validating:'결과 검사 중',error:'오류 · 작업 보존',cancelled:'중단됨 · 이어하기 가능',saving:'저장 중',completed:'완료'};
function ensureManualChatgptControls(){
  const panel=$('#manualChatgptPanel'),actions=panel?.querySelector('.manual-translation-actions');if(!panel||!actions)return;
  const add=(id,label,handler,where='append')=>{if(document.getElementById(id))return;const button=document.createElement('button');button.id=id;button.type='button';button.className='sheet-button';button.textContent=label;button.addEventListener('click',handler);if(where==='prepend')actions.prepend(button);else actions.append(button)};
  const retry=$('#manualChatgptRetry');if(!retry)add('manualChatgptRetry','현재 묶음 다시 복사',copyManualChatgptPrompt,'prepend');
  const stop=$('#manualChatgptCancel');if(stop)stop.textContent='중단 · 저장';
  add('manualChatgptDiscard','작업 삭제',discardManualChatgptSession);
  let tools=$('#manualChatgptSavedTools');if(!tools){tools=document.createElement('div');tools.id='manualChatgptSavedTools';tools.className='manual-translation-actions';panel.after(tools)}
  if(!$('#manualChatgptRestoreOriginal')){const button=document.createElement('button');button.id='manualChatgptRestoreOriginal';button.type='button';button.className='sheet-button';button.textContent='원본 자막으로 되돌리기';button.addEventListener('click',restoreManualChatgptSource);tools.append(button)}
  if(!$('#manualChatgptOpenSaved')){const button=document.createElement('button');button.id='manualChatgptOpenSaved';button.type='button';button.className='sheet-button';button.textContent='저장 위치 열기';button.addEventListener('click',openManualChatgptSavedFolder);tools.append(button)}
  renderManualChatgptSavedTools();
}
function renderManualChatgptSavedTools(){
  const restore=$('#manualChatgptRestoreOriginal'),open=$('#manualChatgptOpenSaved'),entries=currentPlaybackContext.savedSubtitleEntries||[],source=currentSubtitle?.source==='chatgpt'?entries.find(entry=>entry.path===currentSubtitle.from):null;
  if(restore)restore.classList.toggle('hidden',!source);if(open)open.classList.toggle('hidden',!(currentSubtitle?.source==='chatgpt'&&currentSubtitle.path));
}
async function restoreManualChatgptSource(){
  const translated=currentSubtitle,key=subtitleStoreKey();if(translated?.source!=='chatgpt'||!translated.from)return;
  const entries=await window.lilac.savedSubtitles(key).catch(()=>[]),source=entries.find(entry=>entry.path===translated.from);if(!source){toast('원본 자막 파일을 찾지 못했습니다.');return}
  if(translated!==currentSubtitle||key!==subtitleStoreKey())return;
  currentPlaybackContext.savedSubtitleEntries=entries;attachSubtitle(source.url,source.label||source.source,{path:source.path,assPath:source.assPath,assUrl:source.assUrl,fonts:source.fonts,source:source.source,saved:true});toast('원본 자막으로 돌아왔습니다.');
}
async function openManualChatgptSavedFolder(){if(currentSubtitle?.source!=='chatgpt'||!currentSubtitle.path)return;try{await window.lilac.revealManualSubtitle(currentSubtitle.path)}catch(error){toast(`저장 위치를 열지 못했습니다: ${ipcMessage(error)}`)}}
async function readManualChatgptPrefs(){
  try{const value=await window.lilac.manualTranslationSettings?.();if(value)manualChatgptPrefs={autoCleanup:value.autoCleanup!==false,cleanupTiming:['immediate','five-minutes','on-close'].includes(value.cleanupTiming)?value.cleanupTiming:'immediate'}}catch{}
  return manualChatgptPrefs;
}
async function persistManualChatgptSession(state,status=state?.status){
  if(!state||!state.sourceFingerprint||typeof window.lilac.saveManualTranslationSession!=='function')return false;
  state.answer=$('#manualChatgptAnswer')?.value||state.answer||'';state.status=status||'ready';
  const payload={sourcePath:state.sourcePath,sourceLabel:state.sourceLabel,title:state.title,episode:state.episode,language:state.sourceLanguage,index:state.index,batchCount:state.batches.length,totalCueCount:state.batches.reduce((sum,batch)=>sum+batch.length,0),translations:state.translations,answer:state.answer,status:state.status,message:state.message,cleanupAt:state.cleanupAt||null};
  try{await window.lilac.saveManualTranslationSession(state.episodeKey,state.sourceFingerprint,payload);state.persisted=true;return true}
  catch(error){state.persisted=false;state.message=`임시 작업을 저장하지 못했습니다: ${ipcMessage(error)}`;return false}
}
function renderManualChatgptSettings(){
  const pane=document.querySelector('[data-settings-pane="translate"]');if(!pane)return;
  if(!$('#manualChatgptUxStyles')){const style=document.createElement('style');style.id='manualChatgptUxStyles';style.textContent='.manual-chatgpt-settings{display:grid;gap:10px}.manual-chatgpt-settings>p{margin:0;color:var(--muted);font-size:12px;line-height:1.55}.manual-chatgpt-settings .setting-switch{margin:4px 0}.manual-chatgpt-settings .tmdb-row{display:flex;align-items:center;gap:10px}.manual-chatgpt-settings select{background:var(--panel);color:var(--text);border:1px solid var(--line);border-radius:7px;padding:6px}.manual-chatgpt-settings-actions,.manual-translation-actions{display:flex;gap:7px;flex-wrap:wrap}.manual-chatgpt-settings-actions button,.manual-translation-actions button{min-height:34px;padding:7px 11px;border:1px solid var(--line);border-radius:8px;background:var(--panel);color:var(--text);font:inherit;font-size:12px;cursor:pointer}.manual-chatgpt-settings-actions button:disabled,.manual-translation-actions button:disabled{opacity:.5;cursor:not-allowed}.manual-translation-panel{display:grid;gap:9px;padding:12px 0}.manual-translation-head{display:flex;justify-content:space-between;align-items:center;gap:8px}.manual-translation-head span{color:var(--muted);font-size:11px;text-align:right}.manual-translation-panel>p{margin:0;color:var(--muted);font-size:12px;line-height:1.5}.manual-translation-panel textarea{width:100%;min-height:120px;padding:10px;border:1px solid var(--line);border-radius:9px;background:var(--panel);color:var(--text);font:inherit;resize:vertical}.manual-translation-panel label{font-size:12px;font-weight:600}';document.head.append(style)}
  let box=$('#manualChatgptSettings');
  if(!box){box=document.createElement('div');box.id='manualChatgptSettings';box.className='setting-block manual-chatgpt-settings';box.innerHTML='<b>ChatGPT 수동 번역</b><p id="manualChatgptAccountState" role="status">공식 ChatGPT 계정 연결 권한을 확인할 수 없어 앱에서 로그인 상태를 조회하지 않습니다. 브라우저의 ChatGPT 로그인은 앱 연결 상태와 별개입니다.</p><div class="manual-chatgpt-settings-actions"><button id="manualChatgptConnect" type="button" disabled>ChatGPT 계정 연결</button><button id="manualChatgptCheckLogin" type="button">로그인 상태 확인</button><button id="manualChatgptDisconnect" type="button" disabled>계정 연결 해제</button><button id="manualChatgptUseManual" type="button">수동 번역으로 전환</button></div><label class="setting-switch"><span><b>번역 완료 후 앱 내부 임시 데이터 정리</b><small>저장된 한국어 자막은 항상 유지합니다. 실패하거나 중단한 작업은 이어할 수 있도록 보존합니다.</small></span><input id="manualChatgptAutoCleanup" type="checkbox" checked></label><div class="tmdb-row"><label for="manualChatgptCleanupTiming">정리 시점</label><select id="manualChatgptCleanupTiming"><option value="immediate">즉시</option><option value="five-minutes">5분 뒤</option><option value="on-close">앱을 닫을 때</option></select></div><p>ChatGPT 웹 대화는 앱에서 읽거나 삭제하지 않습니다. 임시 대화를 원하면 ChatGPT에서 임시 채팅을 직접 선택하고, 대화 정리도 ChatGPT 웹사이트에서 직접 하세요.</p><div class="manual-chatgpt-settings-actions"><button id="manualChatgptOpenChat" type="button">ChatGPT 열기</button><button id="manualChatgptChatCleanupHelp" type="button">ChatGPT에서 대화 정리하기</button></div>';
    pane.append(box);
    $('#manualChatgptCheckLogin').addEventListener('click',()=>{$('#manualChatgptAccountState').textContent='앱의 공식 SIWC 연결 자격과 클라이언트 등록이 확인되지 않았습니다. 로그인 여부를 확인할 수 없으며 수동 번역을 사용하세요.'});
    $('#manualChatgptUseManual').addEventListener('click',()=>{const button=$('#translateChatgpt');if(button&&!button.classList.contains('hidden'))button.click();else toast('먼저 영상에서 영어 또는 일본어 자막을 선택해 주세요.')});
    const openChat=async()=>{try{await window.lilac.openExternal('https://chatgpt.com/')}catch{toast('ChatGPT를 열지 못했습니다. 브라우저에서 chatgpt.com을 여세요.')}};
    $('#manualChatgptOpenChat').addEventListener('click',openChat);$('#manualChatgptChatCleanupHelp').addEventListener('click',openChat);
    const save=async()=>{manualChatgptPrefs={autoCleanup:$('#manualChatgptAutoCleanup').checked,cleanupTiming:$('#manualChatgptCleanupTiming').value};try{manualChatgptPrefs=await window.lilac.saveManualTranslationSettings(manualChatgptPrefs)||manualChatgptPrefs;toast('번역 임시 데이터 설정을 저장했습니다.')}catch(error){toast(`설정을 저장하지 못했습니다: ${ipcMessage(error)}`)}};
    $('#manualChatgptAutoCleanup').addEventListener('change',save);$('#manualChatgptCleanupTiming').addEventListener('change',save);
  }
  if(!box.dataset.loaded){box.dataset.loaded='true';void readManualChatgptPrefs().then(value=>{if($('#manualChatgptAutoCleanup'))$('#manualChatgptAutoCleanup').checked=value.autoCleanup;if($('#manualChatgptCleanupTiming'))$('#manualChatgptCleanupTiming').value=value.cleanupTiming})}
}
function renderManualChatgptPanel(){
  let state=manualChatgptTranslation;
  if(state&&!manualChatgptIsCurrent(state)){manualChatgptTranslation=null;manualChatgptPanelOpen=false;state=null}
  ensureManualChatgptControls();
  const row=$('#manualChatgptRow'),panel=$('#manualChatgptPanel'),available=Boolean(translatableSubtitle());
  if(!row||!panel||!$('#translateChatgpt'))return;
  row.classList.toggle('hidden',!available&&!state);
  panel.classList.toggle('hidden',!state||!manualChatgptPanelOpen);
  $('#translateChatgpt').textContent=state?'ChatGPT 번역 계속':'ChatGPT 수동 번역';
  if(!state)return;
  const saving=state.status==='saving'||state.index>=state.batches.length,progress=window.LilacManualSubtitle.progress(state.parsed.cues,state.translations),batch=Math.min(state.index+1,state.batches.length);
  $('#manualChatgptProgress').textContent=`${progress.completed}/${progress.total}문장 (${progress.percent}%) · 묶음 ${batch}/${state.batches.length} · ${state.sourceLanguage==='english'?'영어':'일본어'} · ${manualChatgptStatusText[state.status]||'준비 중'}`;
  $('#manualChatgptRetry').disabled=state.busy||saving;$('#manualChatgptDiscard').disabled=state.busy;
  $('#manualChatgptCopyOpen').disabled=state.busy||saving;
  $('#manualChatgptApply').disabled=state.busy;
  $('#manualChatgptApply').textContent=saving?'번역 자막 저장 재시도':'결과 확인';
  $('#manualChatgptAnswer').disabled=state.busy||saving;
}
async function startManualChatgptTranslation(){
  if(manualChatgptTranslation&&manualChatgptIsCurrent()){manualChatgptPanelOpen=true;renderManualChatgptPanel();return}
  const subtitle=currentSubtitle,kind=translatableSubtitle();
  if(!kind||!subtitle?.path||!subtitle?.src){toast('번역할 자막 파일이 없습니다. 먼저 자막을 선택해 주세요.');return}
  const requestId=playbackRequestId,selectionRequestId=beginSubtitleSelection(),button=$('#translateChatgpt');button.disabled=true;button.textContent='자막을 준비하는 중…';
  try{
    const response=await fetch(subtitle.src);if(!response.ok)throw new Error(`자막 파일을 읽지 못했습니다 (HTTP ${response.status}).`);
    const sourceText=await response.text(),parsed=window.LilacManualSubtitle.parseWebVtt(sourceText),batches=window.LilacManualSubtitle.makeBatches(parsed.cues),sourceFingerprint=await window.LilacManualSubtitle.fingerprintWebVtt(sourceText),sourceLanguage=window.LilacManualSubtitle.detectSourceLanguage(parsed.cues);
    if(!batches.length)throw new Error('번역할 문장을 찾지 못했습니다.');
    if(requestId!==playbackRequestId||selectionRequestId!==subtitleSelectionRequestId||currentSubtitle!==subtitle)return;
    const episodeKey=subtitleStoreKey();if(!episodeKey)throw new Error('회차 정보를 확인할 수 없어 안전한 번역 작업을 시작할 수 없습니다.');let saved=null;await readManualChatgptPrefs();
    if(typeof window.lilac.manualTranslationSession==='function')saved=await window.lilac.manualTranslationSession(episodeKey,sourceFingerprint);
    if(requestId!==playbackRequestId||selectionRequestId!==subtitleSelectionRequestId||currentSubtitle!==subtitle)return;
    const savedEntries=await window.lilac.savedSubtitles(episodeKey);
    if(requestId!==playbackRequestId||selectionRequestId!==subtitleSelectionRequestId||currentSubtitle!==subtitle)return;
    const hasSavedTranslation=savedEntries.some(entry=>entry.source==='chatgpt'&&entry.from===subtitle.path);
    if(saved?.status==='completed'||hasSavedTranslation){
      if(!confirm('이 자막은 이미 번역되어 저장됐습니다. 새 번역 작업을 시작할까요? 저장된 한국어 자막은 유지됩니다.')){$('#manualChatgptStatus').textContent='저장된 번역은 유지했습니다. 새 작업을 시작하지 않았습니다.';return}
      if(saved?.status==='completed')await window.lilac.removeManualTranslationSession?.(episodeKey,sourceFingerprint);saved=null;
    }
    const translations=Object.create(null),knownIds=new Set(parsed.cues.map(cue=>cue.id));
    if(saved){
      if(saved.batchCount!==batches.length||saved.totalCueCount!==batches.reduce((sum,batch)=>sum+batch.length,0)||saved.language!==sourceLanguage||saved.sourcePath!==subtitle.path)throw new Error('저장된 작업의 회차·원본 자막·묶음 구성이 달라 이어하기를 중단했습니다. 기존 작업 데이터는 보존했습니다.');
      for(const [id,text] of Object.entries(saved.translations||{})){if(!knownIds.has(Number(id))||typeof text!=='string')throw new Error('저장된 번역 문장 ID를 확인하지 못했습니다. 기존 작업 데이터는 보존했습니다.');translations[id]=text}
      for(const batch of batches.slice(0,saved.index||0))for(const item of batch)if(!Object.hasOwn(translations,item.id))throw new Error('완료된 묶음의 번역 문장이 없어 이어하기를 중단했습니다. 기존 작업 데이터는 보존했습니다.');
    }
    manualChatgptTranslation={parsed,batches,index:saved?.index||0,translations,requestId,selectionRequestId,sourcePath:subtitle.path,sourceFingerprint,sourceLabel:subtitle.label||'원본 자막',episodeKey,title:currentPlaybackContext.subtitleTitle||$('#skipTitle').value.trim()||$('#playerTitle').textContent,episode:Number($('#skipEpisode').value)||episodeNumberOf(currentPlaybackContext.episode)||1,busy:false,answer:saved?.answer||'',sourceLanguage,status:saved?.status==='cancelled'?'cancelled':'ready',message:saved?.message||(saved?'저장된 작업을 이어갑니다.':'첫 요청을 복사해 ChatGPT에 붙여넣으세요.')};
    manualChatgptPanelOpen=true;$('#manualChatgptAnswer').value=manualChatgptTranslation.answer;$('#manualChatgptStatus').textContent=manualChatgptTranslation.message;renderManualChatgptPanel();
  }catch(error){if(requestId===playbackRequestId&&selectionRequestId===subtitleSelectionRequestId){$('#manualChatgptStatus').textContent=error.message;toast(error.message)}}
  finally{button.disabled=false;if(!manualChatgptTranslation)button.textContent='ChatGPT 수동 번역'}
}
async function copyManualChatgptPrompt(){
  const state=manualChatgptTranslation;if(!manualChatgptIsCurrent(state))return;
  const batch=state.batches[state.index];if(!batch)return;
  state.status='ready';state.message='현재 묶음 번역 요청을 준비하고 있습니다.';renderManualChatgptPanel();
  const sourceLanguage=window.LilacManualSubtitle.detectSourceLanguage(state.parsed.cues);
  const cueIndexes=batch.map(item=>state.parsed.cues.findIndex(cue=>cue.id===item.id)).filter(index=>index>=0);
  const first=Math.min(...cueIndexes),last=Math.max(...cueIndexes);
  const contextBefore=state.parsed.cues.slice(Math.max(0,first-2),first).map(cue=>({id:cue.id,text:cue.text}));
  const contextAfter=state.parsed.cues.slice(last+1,last+3).map(cue=>({id:cue.id,text:cue.text}));
  let translationInstructions='';
  try{translationInstructions=await window.lilac.translationPrompt(sourceLanguage)}
  catch(error){$('#manualChatgptStatus').textContent=`번역 지침을 불러오지 못했습니다: ${error.message}`;return}
  if(!manualChatgptIsCurrent(state))return;
  const prompt=window.LilacManualSubtitle.makePrompt({title:state.title,episode:state.episode,items:batch,contextBefore,contextAfter,translationInstructions,sourceLanguage});
  try{
    await window.lilac.copyText(prompt);
    state.status='awaiting-response';state.message='요청을 복사했습니다. ChatGPT에 직접 붙여넣고 응답을 기다리세요.';
    try{await window.lilac.openExternal('https://chatgpt.com/');state.message='요청을 복사하고 ChatGPT를 열었습니다. 브라우저에서 붙여넣어 직접 보내세요.'}
    catch{state.message='요청을 복사했습니다. 브라우저에서 ChatGPT를 열어 직접 붙여넣으세요.'}
    $('#manualChatgptStatus').textContent=state.message;await persistManualChatgptSession(state,'awaiting-response');
  }catch(error){state.status='error';state.message=`요청 복사 실패: ${ipcMessage(error)}`;$('#manualChatgptStatus').textContent=state.message;await persistManualChatgptSession(state,'error')}
  renderManualChatgptPanel();
}
async function saveManualChatgptResult(state){
  if(!manualChatgptIsCurrent(state)||state.busy)return;
  clearTimeout(state.answerSaveTimer);
  state.busy=true;state.status='saving';state.message='번역 자막을 저장하고 적용하는 중…';$('#manualChatgptStatus').textContent=state.message;renderManualChatgptPanel();await persistManualChatgptSession(state,'saving');
  try{
    const text=window.LilacManualSubtitle.renderWebVtt(state.parsed,state.translations);
    const result=await window.lilac.saveManualSubtitle({key:state.episodeKey,text,from:state.sourcePath,fromName:state.sourceLabel});
    if(manualChatgptTranslation!==state||!manualChatgptIsCurrent(state))return;
    const saved=typeof window.lilac.savedSubtitles==='function'?await window.lilac.savedSubtitles(state.episodeKey).catch(()=>null):null;
    if(manualChatgptTranslation!==state||!manualChatgptIsCurrent(state))return;
    if(saved&&state.episodeKey===subtitleStoreKey())currentPlaybackContext.savedSubtitleEntries=saved;
    state.status='completed';state.answer='';state.message='한국어 자막을 저장하고 영상에 적용했습니다.';await readManualChatgptPrefs();
    if(manualChatgptPrefs.autoCleanup){if(manualChatgptPrefs.cleanupTiming==='five-minutes')state.cleanupAt=Date.now()+5*60*1000;else state.cleanupAt=null;await persistManualChatgptSession(state,'completed');if(manualChatgptPrefs.cleanupTiming==='immediate'){await window.lilac.removeManualTranslationSession?.(state.episodeKey,state.sourceFingerprint)}else if(manualChatgptPrefs.cleanupTiming==='five-minutes'){clearTimeout(manualChatgptCleanupTimer);manualChatgptCleanupTimer=setTimeout(()=>window.lilac.removeManualTranslationSession?.(state.episodeKey,state.sourceFingerprint).catch(()=>{}),5*60*1000)}}else await persistManualChatgptSession(state,'completed');
    manualChatgptTranslation=null;manualChatgptPanelOpen=false;currentSubtitlePath=result.path;
    attachSubtitle(result.url,'ChatGPT 수동 번역',{path:result.path,source:'chatgpt',from:state.sourcePath,fromName:state.sourceLabel,saved:true});
    $('#subtitleState').textContent='ChatGPT 수동 번역을 적용했습니다.';renderManualChatgptSavedTools();toast('한국어 번역 자막을 저장하고 적용했습니다.');
  }catch(error){state.busy=false;state.status='error';state.message=`저장하지 못했습니다: ${ipcMessage(error)} 번역 결과는 보관되어 있어 다시 시도할 수 있습니다.`;$('#manualChatgptStatus').textContent=state.message;await persistManualChatgptSession(state,'error');renderManualChatgptPanel()}
}
async function applyManualChatgptBatch(){
  const state=manualChatgptTranslation;if(!manualChatgptIsCurrent(state)||state.busy)return;
  clearTimeout(state.answerSaveTimer);
  if(state.index>=state.batches.length)return saveManualChatgptResult(state);
  const batch=state.batches[state.index];if(!batch)return;
  state.status='validating';state.message='붙여넣은 응답의 문장 ID를 확인하고 있습니다.';renderManualChatgptPanel();
  let translated;
  try{translated=window.LilacManualSubtitle.parseResponse($('#manualChatgptAnswer').value,batch.map(item=>item.id))}
  catch(error){state.status='error';state.message=error.message;$('#manualChatgptStatus').textContent=error.message;await persistManualChatgptSession(state,'error');renderManualChatgptPanel();return}
  Object.assign(state.translations,translated);state.index++;state.answer='';$('#manualChatgptAnswer').value='';state.status=state.index<state.batches.length?'ready':'saving';state.message=state.index<state.batches.length?`확인 완료. 다음 묶음 ${state.index+1}/${state.batches.length} 요청을 복사해 주세요.`:'모든 문장을 확인했습니다. 번역 자막을 저장하고 적용합니다.';await persistManualChatgptSession(state,state.status);
  if(state.index<state.batches.length){$('#manualChatgptStatus').textContent=state.message;renderManualChatgptPanel();return}
  return saveManualChatgptResult(state);
}
$('#translateChatgpt')?.addEventListener('click',startManualChatgptTranslation);
$('#manualChatgptCopyOpen')?.addEventListener('click',copyManualChatgptPrompt);
$('#manualChatgptApply')?.addEventListener('click',applyManualChatgptBatch);
$('#manualChatgptClose')?.addEventListener('click',()=>{manualChatgptPanelOpen=false;renderManualChatgptPanel()});
$('#manualChatgptCancel')?.addEventListener('click',async()=>{const state=manualChatgptTranslation;if(state){clearTimeout(state.answerSaveTimer);state.answer=$('#manualChatgptAnswer')?.value||state.answer||'';state.status='cancelled';state.message='작업을 중단했습니다. 번역한 문장과 응답은 저장되어 다시 이어할 수 있습니다.';await persistManualChatgptSession(state,'cancelled')}manualChatgptTranslation=null;manualChatgptPanelOpen=false;const status=$('#manualChatgptStatus');if(status)status.textContent=state?.message||'작업을 중단했습니다.';renderManualChatgptPanel()});
async function discardManualChatgptSession(){const state=manualChatgptTranslation;if(!state||state.busy||!confirm('이 회차의 미완료 번역 작업과 임시 응답을 삭제할까요? 저장된 한국어 자막은 삭제되지 않습니다.'))return;clearTimeout(state.answerSaveTimer);try{await window.lilac.removeManualTranslationSession?.(state.episodeKey,state.sourceFingerprint);manualChatgptTranslation=null;manualChatgptPanelOpen=false;$('#manualChatgptAnswer').value='';$('#manualChatgptStatus').textContent='미완료 작업을 삭제했습니다. 저장된 자막은 유지했습니다.';renderManualChatgptPanel()}catch(error){state.message=`임시 작업을 삭제하지 못했습니다: ${ipcMessage(error)}`;state.status='error';renderManualChatgptPanel()}}
$('#manualChatgptAnswer')?.addEventListener('input',()=>{const state=manualChatgptTranslation;if(!manualChatgptIsCurrent(state))return;state.answer=$('#manualChatgptAnswer').value;clearTimeout(state.answerSaveTimer);state.answerSaveTimer=setTimeout(()=>{void persistManualChatgptSession(state,state.status)},250)});
$('#manualChatgptAnswer')?.addEventListener('blur',()=>{const state=manualChatgptTranslation;if(manualChatgptIsCurrent(state))void persistManualChatgptSession(state,state.status)});
window.addEventListener('beforeunload',()=>{const state=manualChatgptTranslation;if(state){clearTimeout(state.answerSaveTimer);void persistManualChatgptSession(state,state.status)}});
$('#translateNow').onclick=event=>cancelButtonRun(event.currentTarget)||translateShown('cloud');$('#translateNowLocal').onclick=event=>cancelButtonRun(event.currentTarget)||translateShown('local');
// A jump while the subtitle on screen is translated: its run translates from there next.
$('#video').addEventListener('seeked',()=>{if(translating?.path&&translatingNow())window.lilac.jumpTranslation(translating.run,$('#video').currentTime||0).catch(()=>{})});
window.lilac.onTranslateProgress(({id,done,total,status,lines})=>{
  if(lines){if(translating?.run===id&&translatingNow())showTranslatedLines(lines);return}
  const button=translationButtons.get(id),percent=`${Math.round(done/Math.max(1,total)*100)}%`;if(button&&button.dataset.run===String(id))button.textContent=`${status||`번역 중… ${percent}`} · 취소`;
  if(translating?.run===id&&translatingNow())$('#subtitleState').textContent=status?`${status}…`:`${translating.name} 자막을 한국어로 번역하는 중… ${percent}`;
});
// auto: put on by 자막 자동 번역 (to be translated), so the source the user prefers stays as it was.
async function selectSubtitleTrack(track,{auto=false,notice=''}={}){
  const requestId=playbackRequestId,selectionRequestId=auto?subtitleSelectionRequestId:beginSubtitleSelection(),isCurrentSelection=()=>requestId===playbackRequestId&&selectionRequestId===subtitleSelectionRequestId;$('#subtitleState').textContent=`${track.label} 자막을 불러오는 중...`;
  try{const file=await trackFile(track);if(!isCurrentSelection())return false;if(!auto&&isKoreanTrack(track))preferAiSubtitle(false);currentPlaybackContext.selectedSubtitleTrack=track.url;currentSubtitlePath=file.path;if(!auto){rememberSeriesSubtitleSource('reanime');renderSeriesSubtitlePreference()}renderSubtitleTracks();attachSubtitle(file.url,`${trackSourceLabel()} ${track.label} 자막`,{path:file.path,assUrl:file.assUrl,assPath:file.assPath,fonts:file.fonts,source:'reanime',notice});return true}
  catch(e){if(isCurrentSelection()){$('#subtitleState').textContent='자막을 불러오지 못했습니다.';toast(`자막을 불러오지 못했습니다: ${e.message}`)}return false}
}
function formatTime(value){if(!Number.isFinite(value))return '00:00';const seconds=Math.max(0,Math.floor(value)),h=Math.floor(seconds/3600),m=Math.floor(seconds%3600/60),s=seconds%60;return h?`${h}:${String(m).padStart(2,'0')}:${String(s).padStart(2,'0')}`:`${String(m).padStart(2,'0')}:${String(s).padStart(2,'0')}`}
function seekPreviewState(value,duration){const length=Number(duration),position=Number(value);if(!Number.isFinite(length)||length<=0||!Number.isFinite(position))return null;const fraction=Math.max(0,Math.min(1,position/1000)),seconds=length*fraction;return {seconds,label:formatTime(seconds),left:fraction*100}}
function syncVolumeUI(){const video=$('#video'),control=$('.volume-control'),slider=$('#playerVolume'),muted=video.muted||video.volume===0;control.classList.toggle('muted',muted);slider.value=String(Math.round(video.volume*100));$('#mutePlayer').setAttribute('aria-label',muted?'음소거 해제':'음소거')}
function playbackDuration(){const video=$('#video');if(Number.isFinite(video.duration)&&video.duration>0)return video.duration;const details=hlsPlayer?.latestLevelDetails||hlsPlayer?.levels?.[hlsPlayer.currentLevel]?.details||hlsPlayer?.levels?.find(level=>level.details)?.details,duration=Number(details?.totalduration);return Number.isFinite(duration)&&duration>0?duration:0}
function applyPendingResume(){
  const video=$('#video'),duration=playbackDuration();if(!duration)return false;
  if(pendingProviderResume){
    const transfer=pendingProviderResume;
    if(!transfer.mediaReady)return false;
    const target=window.LilacDetailPlaybackInfo?.crossProviderResumePosition({positionSeconds:transfer.positionSeconds,progress:transfer.progress,
      sourceDurationSeconds:transfer.sourceDurationSeconds,targetDurationSeconds:duration});
    pendingProviderResume=null;pendingResumeSeconds=null;pendingResumeProgress=0;
    if(!Number.isFinite(target)||target<=0){toast('영상 길이 또는 편집 차이를 확인할 수 없어 이어보기 위치를 복원하지 않았습니다. 처음부터 재생합니다.');return false;}
    video.currentTime=target;
    const item=currentHistoryKey&&state.history.find(entry=>(entry.key||entry.src)===currentHistoryKey);
    if(item){item.positionSeconds=Math.floor(target);item.durationSeconds=Math.floor(duration);item.progress=Math.max(0,Math.min(100,Math.round(target/duration*100)));item.updated=Date.now();store.set('history',state.history);renderContinue()}
    return true;
  }
  if(Number.isFinite(pendingResumeSeconds)&&pendingResumeSeconds>0){video.currentTime=Math.min(pendingResumeSeconds,Math.max(0,duration-.5));pendingResumeSeconds=null;pendingResumeProgress=0;return true}
  if(!pendingResumeProgress)return false;
  const target=duration*pendingResumeProgress/100;if(Number.isFinite(target)&&target>0){video.currentTime=Math.min(target,Math.max(0,duration-.5));pendingResumeProgress=0;return true}return false
}
function showPlayerControls(){const player=$('#immersivePlayer'),settingsOpen=()=>typeof playerSettingsOpen==='function'&&playerSettingsOpen();if(typeof playerLocked!=='undefined'&&playerLocked)return;player.classList.add('controls-visible');clearTimeout(controlsTimer);if(!$('#video').paused&&!settingsOpen())controlsTimer=setTimeout(()=>{if(!settingsOpen())player.classList.remove('controls-visible')},2000)}
function scheduleOpEdAnalysis(attempt=0){const duration=playbackDuration();if(!duration&&attempt<20){setTimeout(()=>scheduleOpEdAnalysis(attempt+1),500);return}loadOpEdSegments()}
async function loadOpEdSegments(){const title=$('#skipTitle').value.trim(),episode=Number($('#skipEpisode').value)||1,duration=playbackDuration(),analysisKey=`${currentPlaybackContext.currentUrl}:${episode}`;if(!title||!duration||opEdAnalysisKey===analysisKey)return;opEdAnalysisKey=analysisKey;$('#downloadStatus').textContent='OP/ED 구간을 확인하는 중...';try{const currentJob=currentPlaybackContext.episode?jobByRef(episodeRef(currentPlaybackContext.episode)):null,comparison=currentPlaybackContext.offline&&currentJob?downloadedSeries(currentJob).filter(item=>episodeRef(item)!==episodeRef(currentPlaybackContext.episode)):(currentPlaybackContext.comparisonEpisodes||[]);const candidates=await Promise.all(comparison.map(async candidate=>{const job=jobByRef(episodeRef(candidate));if(job?.status!=='completed')return candidate;try{const local=await window.lilac.playDownload(job.id);return {...candidate,localUrl:local.url}}catch{return candidate}}));skipSegments=await window.lilac.opEdSkip({title,episode,duration,currentUrl:currentPlaybackContext.currentUrl,currentHeaders:currentPlaybackContext.streamHeaders||{},candidates,anilistId:currentPlaybackContext.episode?.anilistId||currentPlaybackContext.anime?.anilistId||null,malId:currentPlaybackContext.episode?.malId||currentPlaybackContext.anime?.malId||null,nativeTitle:['ohli24','linkani'].includes(currentPlaybackContext.anime?.provider)?currentPlaybackContext.anime.title_japanese||'':'',year:currentPlaybackContext.anime?.year||'',audioAnalysis:localStorage.getItem('opedAudioAnalysis')!=='false',offline:Boolean(currentPlaybackContext.offline),jobId:currentPlaybackContext.episode?jobByRef(episodeRef(currentPlaybackContext.episode))?.id||null:null});$('#downloadStatus').textContent=skipSegments.length?`OP/ED 구간 ${skipSegments.length}개 준비됨`:'OP/ED 구간을 찾지 못했습니다.'}catch(e){skipSegments=[];opEdAnalysisKey=null;$('#downloadStatus').textContent=`OP/ED 분석 실패: ${e.message}`}}
// VTT/SRT/SMI look like Android's mpv text renderer: white text with a black outline and no box, 5% of the
// video height at 100%, bold by default. mpv measures the outline in pixels of a 720-line screen, so it grows
// with the picture. "VTT 원본 스타일" keeps the cue's own italics/bold/colour tags.
let cueFamily="'Malgun Gothic',sans-serif";
function vttVideoHeight(){const video=$('#video'),width=video.clientWidth,height=video.clientHeight;return video.style.objectFit==='fill'?height||720:video.videoWidth&&width&&height?Math.min(height,width*video.videoHeight/video.videoWidth):height||720}
function renderCueStyle(){
  let style=$('#cueStyle');if(!style){style=document.createElement('style');style.id='cueStyle';document.head.append(style)}
  const size=Number(localStorage.getItem('subtitleSize')||100),bold=localStorage.getItem('vttBold')!=='false',keepStyle=localStorage.getItem('vttStyle')!=='false';
  const outline=Math.max(0,Number(localStorage.getItem('vttOutline')??2))*vttVideoHeight()/720;
  const fontSize=vttVideoHeight()*0.05*size/100;
  const ring=outline?[...Array(16)].map((_,i)=>{const a=i*Math.PI/8;return `${(Math.cos(a)*outline).toFixed(2)}px ${(Math.sin(a)*outline).toFixed(2)}px 0 #000`}).join(','):'none';
  style.textContent=`video::cue{font-family:${cueFamily};font-size:${fontSize}px;white-space:pre-line;font-weight:${bold?'700':'400'};color:#fff;background:transparent;text-shadow:${ring}}${keepStyle?'':'video::cue(i),video::cue(b),video::cue(u),video::cue(c){font-style:normal;font-weight:inherit;text-decoration:none;color:inherit}'}`;
}
async function applyCueStyle(){let family="'Malgun Gothic',sans-serif";const font=await subtitleFontData();if(font){try{const face=new FontFace('LilacSubtitle',font.data);await face.load();[...document.fonts].filter(font=>font.family==='LilacSubtitle').forEach(font=>document.fonts.delete(font));document.fonts.add(face);family="LilacSubtitle,'Malgun Gothic',sans-serif"}catch{}}cueFamily=family;renderCueStyle()}
new ResizeObserver(()=>renderCueStyle()).observe($('#video'));$('#video').addEventListener('loadedmetadata',()=>renderCueStyle());
function syncSettingChoices(){[['themeChoices','themeSelect'],['sourceChoices','contentSource'],['qualityChoices','defaultQuality'],['playerStartChoices','playerStart'],['subtitleChoices','subtitleSource']].forEach(([group,select])=>$$(`#${group} button`).forEach(button=>button.classList.toggle('selected',button.dataset.value===$(`#${select}`).value)));if($('#assPlainDialogueStyleSettings'))$('#assPlainDialogueStyleSettings').checked=localStorage.getItem('assPlainDialogueStyle')==='true';if($('#assSubtitleShadow')){const value=Number(localStorage.getItem('assSubtitleShadow')??1);$('#assSubtitleShadow').value=String(value);$('#assSubtitleShadowLabel').textContent=`${value.toFixed(1)}px`}}
function applyTheme(value){const systemLight=matchMedia('(prefers-color-scheme: light)').matches,wantsLight=value==='light'||(value==='system'&&systemLight);document.body.classList.toggle('light',wantsLight);window.lilac?.setWindowTheme?.(wantsLight)}

// The detail resolver keeps its own on-demand weekday/source state; the home schedule UI is owned by the official providerSchedule client.

const calendarWatcher=LilacQuarterSelection.createCalendarWatcher();
let homeCalendarReady=false,homeCalendarRefreshRequest=0;
const catalogIndexActivationPending=new Set();
function searchKoreanCatalog(provider,text){
  if(!/[가-힣]/u.test(String(text||''))&&!LilacIntegratedSearch.isKoreanInitialQuery(text)||!['reanime','animenosub'].includes(provider))return null;
  if(provider===state.source&&!catalogIndexActivationPending.has(provider)){
    catalogIndexActivationPending.add(provider);
    window.lilac.activateCatalog(provider).then(renderCatalogIndex).catch(()=>catalogIndexActivationPending.delete(provider));
  }
  return window.lilac.catalogKoreanSearch(provider,text);
}
async function handleCalendarChange(change){
  if(!change||!homeCalendarReady)return;
  const provider=state.source;let request;
  if(change.quarterChanged){
    request=++homeCalendarRefreshRequest;

  }else{
    return;
  }

  let quarterTask=Promise.resolve();
  if(QUARTER_PROVIDERS.includes(provider)){
    const selection=readQuarterSelection(provider);state.quarterSelection=selection;syncQuarterControls();
    quarterTask=selectHomeQuarter(change.current.year,change.current.quarter,{refresh:true});
  }
  let airingError=null;
  const airingTask=QUARTER_PROVIDERS.includes(provider)?window.lilac.providerAiring(provider).then(result=>{
    if(request!==homeCalendarRefreshRequest||provider!==state.source)return;
    if(!Array.isArray(result?.data))throw new Error('방영 목록 응답이 올바르지 않습니다.');
    state.airing=result.data;$('#airingSection').classList.toggle('hidden',!state.airing.length);if(state.airing.length)renderCards('#airingRail',state.airing.slice(0,30));
    loadLatestEpisodeRail(provider,state.airing);
  }).catch(error=>{airingError=error}):Promise.resolve();
  await Promise.all([quarterTask,airingTask]);
  if(request!==homeCalendarRefreshRequest||provider!==state.source)return;
  if(airingError){
    $('#latestEpisodeSection').classList.remove('hidden');$('#latestEpisodeTitle').textContent=latestEpisodeSectionTitle(provider);
    $('#latestEpisodeStatus').textContent=`방영 중인 작품을 갱신하지 못했습니다. 저장된 목록을 유지합니다: ${airingError.message}`;$('#latestEpisodeRetry').classList.remove('hidden');
  }
  if(state.current?.length)renderHero(state.current,'이번 분기 추천');
}
function checkCalendarOnResume(){
  if(document.visibilityState==='hidden'||!homeCalendarReady)return;
  void handleCalendarChange(calendarWatcher.check(new Date()));
}
window.addEventListener('focus',checkCalendarOnResume);
document.addEventListener('visibilitychange',checkCalendarOnResume);
function loadLinkkfHome(){
  $('#seasonTitle').textContent='최신 애니메이션';
  window.lilac.linkkfSections().then(sections=>{[['pv','#pvSection','#pvRail'],['movie','#movieSection','#movieRail'],['adult16','#adultSection','#adultRail']].forEach(([key,section,rail])=>{const items=sections?.[key]||[];$(section).classList.toggle('hidden',!items.length);if(items.length)renderCards(rail,items)})}).catch(()=>{});
}
let latestEpisodeRequest=0;
const latestEpisodeCacheKey=provider=>`latestEpisodeCache:v1:${provider}`;
const latestUpdatedEpisodeCacheKey=provider=>`latestUpdatedEpisodeCache:v1:${provider}`;
const latestEpisodeSectionTitle=provider=>['animenosub','ohli24'].includes(provider)?'최신 업데이트 회차':'최신 방영 회차';
function latestSourceEpisodeCount(provider,anime){return provider==='reanime'?Math.max(Number(anime?.subbed)||0,Number(anime?.dubbed)||0):Number(anime?.availableEpisodeCount)||0}
function cachedLatestEpisodeItems(provider,candidates){
  const value=store.get(latestEpisodeCacheKey(provider),null),age=Date.now()-Number(value?.savedAt||0);
  if(!Array.isArray(value?.items)||age<0||age>12*60*60*1000)return null;
  const current=new Map(candidates.map(anime=>[Number(anime?.anilistId),anime]));
  const items=value.items.map(item=>{const anime=current.get(Number(item?.anilistId));return anime&&Number(item.latestEpisodeNumber)>0&&Number(item.latestEpisodeNumber)<=latestSourceEpisodeCount(provider,anime)?{...anime,latestEpisodeNumber:Number(item.latestEpisodeNumber),latestAiringAt:Number(item.latestAiringAt)}:null}).filter(Boolean);
  return {items,age};
}
function rememberLatestEpisodeItems(provider,items){try{store.set(latestEpisodeCacheKey(provider),{savedAt:Date.now(),items:items.slice(0,30)})}catch{}}
function cachedLatestUpdatedEpisodeItems(provider){
  const value=store.get(latestUpdatedEpisodeCacheKey(provider),null),age=Date.now()-Number(value?.savedAt||0);
  if(!Array.isArray(value?.items)||age<0||age>12*60*60*1000)return null;
  return {items:LilacHomeDiscovery.latestUpdatedEpisodes(provider,value.items),age};
}
function rememberLatestUpdatedEpisodeItems(provider,items){try{store.set(latestUpdatedEpisodeCacheKey(provider),{savedAt:Date.now(),items:items.slice(0,30)})}catch{}}
function showLatestEpisodeItems(items){state.latestEpisodes=items;renderCards('#latestEpisodeRail',items);$('#seeAllLatestEpisodes').classList.toggle('hidden',!items.length)}
async function loadLatestEpisodeRail(provider,candidates){
  const request=++latestEpisodeRequest,section=$('#latestEpisodeSection'),rail=$('#latestEpisodeRail'),status=$('#latestEpisodeStatus');
  state.latestEpisodes=[];rail.replaceChildren();$('#latestEpisodeTitle').textContent=latestEpisodeSectionTitle(provider);$('#seeAllLatestEpisodes').classList.add('hidden');$('#latestEpisodeRetry').classList.add('hidden');section.classList.remove('hidden');
  if(['animenosub','ohli24'].includes(provider)){
    const cached=cachedLatestUpdatedEpisodeItems(provider),cacheIsFresh=cached&&cached.age<30*60*1000;
    if(cached)showLatestEpisodeItems(cached.items);
    if(cacheIsFresh){status.textContent=`저장된 최신 업데이트 회차 ${cached.items.length}개`;return;}
    status.textContent=cached?`저장된 최신 업데이트 회차 ${cached.items.length}개 · 목록 갱신 중...`:'최신 업데이트 회차를 확인하는 중...';
    try{
      const result=await window.lilac.catalogUpdates(provider,0);
      if(request!==latestEpisodeRequest||provider!==state.source)return;
      const items=LilacHomeDiscovery.latestUpdatedEpisodes(provider,result?.data);
      showLatestEpisodeItems(items);rememberLatestUpdatedEpisodeItems(provider,items);
      status.textContent=items.length?`${items.length}개 · ${result?.note||'공급원의 최근 회차 업데이트 목록입니다.'}`:'회차 수가 확인된 최신 업데이트 작품이 없습니다.';
    }catch(error){
      if(request!==latestEpisodeRequest||provider!==state.source)return;
      status.textContent=cached?`최신 목록 갱신 실패 · 저장된 회차 ${cached.items.length}개를 표시 중입니다.`:`최신 업데이트 회차를 불러오지 못했습니다: ${String(error?.message||error).replace(/^Error invoking remote method '[^']+': (?:Error: )?/, '')}`;
      $('#latestEpisodeRetry').classList.remove('hidden');
    }
    return;
  }
  if(!['reanime','miruro'].includes(provider)){
    status.textContent=provider==='linkkf'?'회차별 최신 정보 연결은 준비 중입니다. 요일별 방영표를 아래에서 확인할 수 있어요.':'현재 공급원의 회차별 최신 방영 정보 연결은 준비 중입니다.';
    return;
  }
  const sourceCandidates=Array.isArray(candidates)?candidates.slice(0,120):[];
  if(!sourceCandidates.length){status.textContent='현재 방영 중인 작품 목록이 없습니다.';return;}
  if(!sourceCandidates.some(anime=>Number(anime?.anilistId)>0)){status.textContent='현재 방영 작품과 연결되는 AniList ID를 찾지 못했습니다.';return;}
  const cached=cachedLatestEpisodeItems(provider,sourceCandidates),cacheIsFresh=cached&&cached.age<30*60*1000;
  if(cached)showLatestEpisodeItems(cached.items);
  if(cacheIsFresh){status.textContent=`저장된 방영 회차 ${cached.items.length}개`;return;}
  status.textContent='최근 방영 회차를 확인하는 중...';
  try{
    const byId=new Map();for(const anime of sourceCandidates){const id=Number(anime?.anilistId),previous=byId.get(id);if(id>0&&(!previous||latestSourceEpisodeCount(provider,anime)>latestSourceEpisodeCount(provider,previous)))byId.set(id,anime)}
    const queryCandidates=sourceCandidates.map(anime=>({provider,anilistId:Number(anime?.anilistId)||null,subbed:Number(anime?.subbed)||0,dubbed:Number(anime?.dubbed)||0,availableEpisodeCount:Number(anime?.availableEpisodeCount)||0}));
    const result=await window.lilac.providerLatestEpisodes(provider,queryCandidates);
    if(request!==latestEpisodeRequest||provider!==state.source)return;
    const items=(result?.data||[]).map(({anime,episode,airingAt})=>{const source=byId.get(Number(anime?.anilistId));return source?{...source,latestEpisodeNumber:Number(episode),latestAiringAt:Number(airingAt)}:null}).filter(item=>item&&item.latestEpisodeNumber>0);
    showLatestEpisodeItems(items);rememberLatestEpisodeItems(provider,items);
    status.textContent=items.length?`최근 14일 방영 회차 ${items.length}개${result.fromCache?' · 저장된 정보':''}`:'최근 14일 내에 방영했고 이 공급원에서 제공 중인 회차가 없습니다.';
  }catch(error){
    if(request!==latestEpisodeRequest||provider!==state.source)return;
    status.textContent=cached?.items.length?`최신 정보 갱신 실패 · 저장된 회차 ${cached.items.length}개를 표시 중입니다.`:`최신 방영 정보를 불러오지 못했습니다: ${String(error?.message||error).replace(/^Error invoking remote method '[^']+': (?:Error: )?/, '')}`;
    $('#latestEpisodeRetry').classList.remove('hidden');
  }
}
async function retryLatestEpisodeRail(){
  const provider=state.source;if(!['reanime','miruro'].includes(provider)){await loadLatestEpisodeRail(provider,state.airing);return;}
  $('#latestEpisodeRetry').classList.add('hidden');$('#latestEpisodeStatus').textContent='방영 중인 작품을 다시 불러오는 중...';
  try{
    const result=await window.lilac.providerAiring(provider);if(provider!==state.source)return;
    state.airing=result?.data||[];$('#airingSection').classList.toggle('hidden',!state.airing.length);if(state.airing.length)renderCards('#airingRail',state.airing.slice(0,30));
    await loadLatestEpisodeRail(provider,state.airing);
  }catch(error){
    if(provider!==state.source)return;
    $('#latestEpisodeStatus').textContent=`방영 중인 작품을 불러오지 못했습니다: ${String(error?.message||error).replace(/^Error invoking remote method '[^']+': (?:Error: )?/, '')}`;
    $('#latestEpisodeRetry').classList.remove('hidden');
  }
}

// Android SearchScreen (Linkkf): 태그 필터 — 시즌 타입 / 장르 / 연도, one tag per group.
const filterState={format:null,genre:null,year:null,page:1,totalPages:1,loaded:false};
function renderFilterChips(tags){
  [['format',tags.formats],['genre',tags.genres],['year',(tags.years||[]).slice(0,20)]].forEach(([group,list])=>{
    const row=$(`[data-filter-group="${group}"]`);
    row.replaceChildren(...(list||[]).map(tag=>{const button=document.createElement('button');button.type='button';button.textContent=tag.name;button.dataset.id=String(tag.id);button.classList.toggle('selected',filterState[group]===tag.id);button.onclick=()=>{filterState[group]=filterState[group]===tag.id?null:tag.id;row.querySelectorAll('button').forEach(x=>x.classList.toggle('selected',Number(x.dataset.id)===filterState[group]))};return button}));
    if(!list?.length)row.innerHTML='<span class="rail-empty">태그를 불러오지 못했습니다.</span>';
  });
}
async function toggleFilterPanel(){
  const panel=$('#filterPanel'),open=panel.classList.contains('hidden');panel.classList.toggle('hidden',!open);$('#filterToggle').setAttribute('aria-expanded',String(open));
  if(open&&!filterState.loaded){$$('[data-filter-group]').forEach(row=>row.innerHTML='<span class="rail-empty">태그를 불러오는 중...</span>');try{renderFilterChips(await window.lilac.linkkfFilterTags());filterState.loaded=true}catch(e){toast(`태그를 불러오지 못했습니다: ${e.message}`)}}
}
function filterCount(){return ['format','genre','year'].filter(key=>filterState[key]!=null).length}
async function runLinkkfFilter(append=false){
  if(!filterCount()){toast('필터를 하나 이상 선택하세요.');return}
  filterState.page=append?filterState.page+1:1;switchView('search');hideIntegratedSearchFilters();$('#searchStatus').textContent='필터 결과를 불러오는 중...';$('#filterMore').classList.add('hidden');
  if(!append)$('#searchGrid').replaceChildren();
  try{
    const result=await window.lilac.linkkfFilter({page:filterState.page,limit:40,seasonTypeIds:filterState.format?[filterState.format]:[],genreIds:filterState.genre?[filterState.genre]:[],yearIds:filterState.year?[filterState.year]:[]});
    filterState.totalPages=result.totalPages||1;$('#searchGrid').append(...result.data.map(card));$('#searchGrid').classList.remove('loading-cards');
    $('#searchStatus').textContent=`필터 ${filterCount()}개 · ${result.total||$('#searchGrid').children.length}개 작품`;
    $('#filterMore').classList.toggle('hidden',filterState.page>=filterState.totalPages);$('#filterToggle').textContent=`태그 필터 · ${filterCount()}`;
  }catch(e){$('#searchStatus').textContent=`필터 검색 실패: ${e.message}`}
}

// Android WatchHistoryScreen: select several entries and delete them together.
const historySelection={active:false,keys:new Set()};
function historyKeyOf(item){return item.key||item.src}
function setHistorySelection(active){historySelection.active=active;if(!active)historySelection.keys.clear();$('#historySelectionBar').classList.toggle('hidden',!active);$('#selectHistory').classList.toggle('hidden',active);renderHistory()}
function updateHistorySelectionBar(){$('#historySelectedCount').textContent=`${historySelection.keys.size}개 선택`;$('#historyDeleteSelected').disabled=!historySelection.keys.size}

function sanitizeExpiredProxyHistory(history){
  if(!Array.isArray(history))return {items:history,changed:false};
  let changed=false;
  const expiredSession=value=>String(value||'').match(/^http:\/\/127\.0\.0\.1:\d+\/__flix\/([^/?#]+)(?:\/|$)/i);
  const items=history.map((item,index)=>{
    if(!item||typeof item!=='object')return item;
    const expired=expiredSession(item.src);if(!expired)return item;
    changed=true;
    const oldKey=String(item.key||''),episode=item.episode||null,address=episode?.url||episode?.token||episode?.id||episode?.number;
    const key=oldKey&&!expiredSession(oldKey)?oldKey:address!=null&&String(address)?`${episode.provider||item.resolveKind||'linkkf'}:${address}`:`expired-flix:${expired[1]||item.updated||index}`;
    const sanitized={...item,key,src:''};
    if(!episode)sanitized.playbackSourceExpired=true;else delete sanitized.playbackSourceExpired;
    return sanitized;
  });
  return {items,changed};
}

async function init(){
  // Never restore a stale playback request on a fresh app launch.
  playbackRequestId++;playerWindowFullscreen=false;
  // Only the selected source's full catalog loads in the background.
  const sanitizedHistory=sanitizeExpiredProxyHistory(state.history);state.history=sanitizedHistory.items;if(sanitizedHistory.changed)store.set('history',state.history);
  renderContinue(); renderLibrary();
  state.downloads=await window.lilac.downloads();renderDownloads();
  $('#contentSource').value=state.contentSourceMode==='integrated'?'integrated':state.source;$('#themeSelect').value=localStorage.getItem('theme')||'dark';const savedSpeed=Number(localStorage.getItem('defaultSpeed')||1),speedIndex=Math.max(0,SPEED_OPTIONS.indexOf(savedSpeed));$('#defaultSpeed').value=String(speedIndex);$('#speed').value=String(savedSpeed);$('#speedLabel').textContent=`${savedSpeed.toFixed(2)}x`;$('#defaultQuality').value=localStorage.getItem('defaultQuality')||'1080p';$('#playerStart').value=localStorage.getItem('playerStart')==='window'?'window':'fullscreen';$('#subtitleSource').value=localStorage.getItem('subtitleSource')||'reanime';$('#subtitleSize').value=localStorage.getItem('subtitleSize')||'100';$('#subtitleSync').value=localStorage.getItem('subtitleSync')||'0';$('#vttBold').checked=localStorage.getItem('vttBold')!=='false';$('#vttOutline').value=localStorage.getItem('vttOutline')||'2';$('#subtitlePosition').value=localStorage.getItem('subtitlePosition')||'12';$('#seekSeconds').value=localStorage.getItem('seekSeconds')||'10';$('#opedAudioAnalysis').checked=localStorage.getItem('opedAudioAnalysis')!=='false';$('#subtitleSizeLabel').textContent=`${$('#subtitleSize').value}%`;$('#subtitleSyncLabel').textContent=`${$('#subtitleSync').value} ms`;$('#outlineLabel').textContent=Number($('#vttOutline').value).toFixed(1);$('#positionLabel').textContent=`${$('#subtitlePosition').value}%`;syncSettingChoices();
  setupQuarterControls(state.source);
  try {
    let season,top;
    if(state.source==='linkkf'){
      state.airing=[];loadLatestEpisodeRail(state.source,[]);
      try{const linkkf=await window.lilac.linkkfHome(1,20);season=linkkf;top={data:linkkf.data.slice().reverse()};state.catalogPage=2;$('#filterBar').classList.remove('hidden');}
      catch(error){showSourceNotice(state.source);[season,top]=await Promise.all([window.lilac.season(),window.lilac.top()]);}
    }else if(PROVIDER_SOURCES.includes(state.source)){
      state.airing=[];
      // The catalog's first page (most popular first) fills 인기 애니메이션 and 전체; this season's shows come separately.
      // Asked twice: Miruro's list (several pages checked for playable episodes) did not always come the first time.
      const selectedQuarter=state.quarterSelection,currentQuarter=currentQuarterSelection(),quarterSource=QUARTER_PROVIDERS.includes(state.source);
      const initialQuarterRequest=quarterRequest;
      if(quarterSource)$('#quarterStatus').textContent='분기별 작품을 불러오는 중...';
      const current=(quarterSource?fetchQuarterItems(state.source,currentQuarter.year,currentQuarter.quarter):window.lilac.providerSeason(state.source)).catch(error=>({error}));
      const selected=quarterSource&&selectedQuarter&&(selectedQuarter.year!==currentQuarter.year||selectedQuarter.quarter!==currentQuarter.quarter)?fetchQuarterItems(state.source,selectedQuarter.year,selectedQuarter.quarter).catch(error=>({error})):current;
      const airing=window.lilac.providerAiring(state.source).then(data=>({value:data})).catch(error=>({error}));
      try{season=await window.lilac.providerCatalog(state.source);top={data:season.data}}
      catch(error){showSourceNotice(state.source);[season,top]=await Promise.all([window.lilac.season(),window.lilac.top()]);}
      const [result,onAir,selectedResult]=await Promise.all([current,airing,selected]);
      if(result&&!result.error){state.current=quarterSource?result.items||[]:result.data||[];state.currentLabel=quarterSource?currentQuarter.label:result.label}
      if(quarterSource&&quarterRequest===initialQuarterRequest){
        state.quarterShows=selectedResult&&!selectedResult.error?selectedResult.items||[]:[];
        if(selectedResult?.stale)$('#quarterStatus').textContent='최신 목록을 가져오지 못해 저장된 목록을 표시합니다.';
        else if(selectedResult?.fromCache)$('#quarterStatus').textContent=state.quarterShows.length?'목록을 저장해 두었습니다.':'이 분기에 등록된 작품이 없습니다.';
        else if(selectedResult?.error)$('#quarterStatus').textContent=`분기별 목록을 불러오지 못했습니다: ${selectedResult.error.message}`;
        else if(!state.quarterShows.length)$('#quarterStatus').textContent='이 분기에 등록된 작품이 없습니다.';
        else $('#quarterStatus').textContent='';
        $('#quarterRetry').classList.toggle('hidden',!selectedResult?.error&&!selectedResult?.stale);
      }
      if(onAir?.error){state.airing=[];$('#airingSection').classList.add('hidden');if(['animenosub','ohli24'].includes(state.source))loadLatestEpisodeRail(state.source,[]);else{$('#latestEpisodeSection').classList.remove('hidden');$('#latestEpisodeTitle').textContent=latestEpisodeSectionTitle(state.source);$('#latestEpisodeStatus').textContent=`방영 중인 작품을 불러오지 못했습니다: ${String(onAir.error?.message||onAir.error).replace(/^Error invoking remote method '[^']+': (?:Error: )?/, '')}`;$('#latestEpisodeRetry').classList.remove('hidden');}}
      else{state.airing=onAir?.value?.data||[];loadLatestEpisodeRail(state.source,state.airing);}
    }else{state.airing=[];loadLatestEpisodeRail(state.source,[]);[season,top]=await Promise.all([window.lilac.season(),window.lilac.top()]);}
     state.season=season.data;state.top=top.data;if(state.source==='reanime'){state.catalogOffset=season.data.length;state.catalogTotal=season.total||null}else if(['animenosub','ohli24','linkani'].includes(state.source)){state.catalogOffset=season.nextOffset||2}else if(state.source==='miruro'){state.catalogOffset=season.nextOffset;state.catalogDone=Boolean(season.done)}const quarterSource=QUARTER_PROVIDERS.includes(state.source),homeSeason=quarterSource?state.quarterShows:(state.current||state.season);$('#seasonRail').closest('.content-section').classList.toggle('hidden',!quarterSource&&Boolean(state.current&&!homeSeason?.length));renderCards('#seasonRail',(homeSeason||[]).slice(0,30));$('#airingSection').classList.toggle('hidden',!state.airing?.length);if(state.airing?.length)renderCards('#airingRail',state.airing.slice(0,30));renderCards('#topRail',state.top.slice(0,20));if(!quarterSource)$('#seasonTitle').textContent=state.currentLabel||'이번 시즌 신작';if(state.source==='linkkf'&&state.season[0]?.provider==='linkkf')loadLinkkfHome();
    const heroPool=[[state.current,'이번 시즌 추천'],[state.season,'이번 시즌 추천'],[state.top,'인기 작품']].find(([list])=>list?.length);if(heroPool)renderHero(heroPool[0],heroPool[1]);
  } catch(e){$('#seasonRail').classList.remove('loading-cards');$('#topRail').classList.remove('loading-cards');if(QUARTER_PROVIDERS.includes(state.source)){$('#quarterStatus').textContent=`분기별 목록을 불러오지 못했습니다: ${e.message}`;$('#quarterRetry').classList.remove('hidden')}showSourceNotice(null);}
  if(typeof catalogUpdateUI!=='undefined'){catalogUpdateUI.renderHome();catalogUpdateUI.renderLibrary();}
  homeCalendarReady=true;checkCalendarOnResume();
}
// A source whose server does not answer (Linkkf's API behind Cloudflare 522 in October 2026): said above the home page
// until the app is opened again, not in a passing toast, with the source's name as the settings show it, what the list
// shows meanwhile (the work info from the anime database) and the two ways on. null: nothing loaded at all.
const sourceName=source=>$(`#contentSource option[value="${source}"]`)?.textContent||source;
function showSourceNotice(source){
  const notice=$('#sourceNotice');
  notice.querySelector('p').textContent=source?`${sourceName(source)} 서버가 응답하지 않아요 (사이트 쪽 장애일 수 있어요). 지금은 작품 정보만 보여 드려서 바로 재생되지 않을 수 있어요. 잠시 뒤 다시 시도하거나 다른 소스를 골라 보세요.`:'목록을 불러오지 못했어요. 인터넷 연결을 확인하고 다시 시도해 주세요.';
  notice.querySelector('[data-notice="source"]').classList.toggle('hidden',!source);notice.classList.remove('hidden');
}
$('#sourceNotice [data-notice="retry"]').onclick=()=>location.reload();
$('#sourceNotice [data-notice="source"]').onclick=()=>{switchView('settings');window.showSettingsPane?.('playback');requestAnimationFrame(()=>{const choices=$('#sourceChoices');choices.scrollIntoView({block:'center'});(choices.querySelector('button:not(.selected)')||choices.querySelector('button'))?.focus()})};

$$('.nav').forEach(b=>b.onclick=()=>switchView(b.dataset.view));$$('[data-goto]').forEach(b=>b.onclick=()=>switchView(b.dataset.goto));
// Season-list routing belongs to catalog-updates.js so the season button has one owner.
function showHomeList(list,label){invalidateIntegratedSearch();switchView('search');hideIntegratedSearchFilters();$('#filterBar').classList.toggle('hidden',state.source!=='linkkf');if(!list?.length)return;$('#pageSearch').value='';$('#filterMore')?.classList.add('hidden');renderCards('#searchGrid',list);$('#searchStatus').textContent=`${label} ${list.length}개 · 인기순`}
$('#seeAllAiring').onclick=()=>showHomeList(state.airing,'방영 중');
$('#seeAllLatestEpisodes').onclick=()=>showHomeList(state.latestEpisodes,latestEpisodeSectionTitle(state.source));
$('#latestEpisodeRetry').onclick=retryLatestEpisodeRail;
$('#seeAllTop').onclick=()=>showHomeList(state.top,'인기 애니메이션');
$$('[data-library-tab]').forEach(button=>button.onclick=()=>{$$('[data-library-tab]').forEach(x=>x.classList.toggle('selected',x===button));$('#savedLibraryPanel').classList.toggle('hidden',button.dataset.libraryTab!=='saved');$('#downloadsPanel').classList.toggle('hidden',button.dataset.libraryTab!=='downloads')});
$('#openDownloadFolder').onclick=()=>window.lilac.openDownloadsFolder();
// 저장 폴더: where new episodes go; picking the folder the series folders were moved to (an external drive) finds them again.
const renderDownloadRoot=()=>window.lilac.downloadRoot().then(root=>{$('#downloadRootText').textContent=root?`저장 폴더: ${root}`:'저장 폴더를 선택해 주세요.';$('#downloadRootText').title=root||''}).catch(()=>{});
renderDownloadRoot();
$('#changeDownloadRoot').onclick=async()=>{try{const result=await window.lilac.chooseDownloadRoot();if(!result)return;renderDownloadRoot();toast(result.found?`옮긴 회차 ${result.found}개를 새 폴더에서 찾았어요.${result.missing?` ${result.missing}개는 아직 못 찾았어요.`:''}`:result.missing?`이 폴더에서 못 찾은 회차가 ${result.missing}개 있어요. 작품 폴더째 옮겼는지 확인해 주세요.`:'저장 폴더를 바꿨어요. 새로 받는 회차는 여기에 저장돼요.')}catch(error){toast(`폴더를 바꾸지 못했습니다: ${ipcMessage(error)}`)}};
// 목록 비우기: the list only; the videos stay in the folder, and episodes being downloaded stay in the list.
$('#clearDownloads').onclick=()=>{const count=state.downloads.filter(job=>!['queued','resolving','downloading'].includes(job.status)).length;if(!count){toast('비울 다운로드가 없어요.');return}$('#clearDownloadsText').textContent=`다운로드 ${count}개를 목록에서 지울까요?`;$('#clearDownloadsDialog').showModal()};
$('#clearDownloadsCancel').onclick=()=>$('#clearDownloadsDialog').close();
$('#clearDownloadsList').onclick=async()=>{$('#clearDownloadsDialog').close();try{const count=await window.lilac.clearDownloads();toast(`다운로드 목록 ${count}개를 비웠어요. 영상 파일은 폴더에 남아 있어요.`)}catch(error){toast(`비우지 못했습니다: ${ipcMessage(error)}`)}};
window.lilac.onDownloadsChanged(downloads=>{state.downloads=downloads;renderDownloads()});
bindSearchAutocomplete('globalSearch','globalSearchSuggestions');bindSearchAutocomplete('pageSearch','pageSearchSuggestions');$('#searchButton').onclick=()=>doSearch($('#pageSearch').value);
applyTheme(localStorage.getItem('theme')||'dark');
$('#openVideo').onclick=async()=>{const src=await window.lilac.chooseVideo();if(src)play(src,decodeURIComponent(src.split('/').pop()))};$('#playUrl').onclick=()=>{const url=$('#streamUrl').value.trim();if(/^https?:\/\//i.test(url))play(url,'직접 스트림');else toast('올바른 https 영상 주소를 입력하세요.')};
$('#openSubtitle').onclick=async()=>{
  const button=$('#openSubtitle');if(button.disabled)return;button.disabled=true;
  const requestId=playbackRequestId;let selectionRequestId=subtitleSelectionRequestId,selectionStarted=false;
  const isCurrentSelection=()=>requestId===playbackRequestId&&selectionRequestId===subtitleSelectionRequestId;
  try{
    selectionRequestId=beginSubtitleSelection();
    selectionStarted=true;
    const file=await window.lilac.chooseSubtitleDetails();
    if(!file||!isCurrentSelection())return;
    currentSubtitlePath=file.path;
    attachSubtitle(file.url,'사용자 자막',{path:file.path,assUrl:file.assUrl,assPath:file.assPath,fonts:file.fonts,source:'user'});
  }catch{if(selectionStarted?isCurrentSelection():requestId===playbackRequestId)toast('사용자 자막을 열지 못했습니다. 파일을 다시 선택해 주세요.')}finally{button.disabled=false}
};
$('#findSubtitle').onclick=async()=>{const title=$('#skipTitle').value.trim(),episode=Number($('#skipEpisode').value)||1;if(!title){toast('작품명을 확인하지 못했습니다.');return;}beginSubtitleSelection();preferAiSubtitle(false);$('#downloadStatus').textContent='온라인 자막을 찾는 중...';currentPlaybackContext.selectedSubtitleTrack=null;renderSubtitleTracks();onlineSubtitleSearch=null;const found=await ensureSubtitle(null,title,episode,{skipSaved:true});$('#downloadStatus').textContent=found?'자막 적용 완료':'자막을 찾지 못했습니다.'};
$('#miniPlayer').onclick=()=>togglePictureInPicture();
$('#togglePlayer').onclick=()=>{$('#video').paused?$('#video').play():$('#video').pause()};
$('#mutePlayer').onclick=()=>{const video=$('#video'),wasMuted=video.muted||video.volume===0;if(wasMuted&&video.volume===0){video.volume=.5;localStorage.setItem('playerVolume','.5')}video.muted=!wasMuted;localStorage.setItem('playerMuted',String(video.muted));syncVolumeUI()};
$('#playerVolume').oninput=e=>{const video=$('#video');video.volume=Number(e.target.value)/100;video.muted=video.volume===0;localStorage.setItem('playerVolume',String(video.volume));localStorage.setItem('playerMuted',String(video.muted));syncVolumeUI();showPlayerControls()};
$('#video').addEventListener('volumechange',syncVolumeUI);
$('#rewindPlayer').onclick=()=>{const seconds=Number(localStorage.getItem('seekSeconds')||10);seekPlayer(Math.max(0,$('#video').currentTime-seconds))};
// The skip buttons carry no number: the time they move by (설정 > 재생) is in their tooltip.
for(const [id,way] of [['#rewindPlayer','뒤로'],['#forwardPlayer','앞으로']]){const button=$(id),label=()=>{button.title=`${Number(localStorage.getItem('seekSeconds')||10)}초 ${way}`;button.setAttribute('aria-label',button.title)};label();button.addEventListener('pointerenter',label);button.addEventListener('focus',label)}
$('#forwardPlayer').onclick=()=>{const seconds=Number(localStorage.getItem('seekSeconds')||10);seekPlayer(Math.min($('#video').duration||Infinity,$('#video').currentTime+seconds))};
const seekControl=$('#playerSeek'),seekPreview=$('#playerSeekPreview');
function showSeekTimePreview(value,duration=playbackDuration()){const state=seekPreviewState(value,duration);if(!seekPreview)return;if(!state){seekPreview.classList.remove('visible');return}seekPreview.textContent=state.label;seekPreview.style.left=`${Math.max(2,Math.min(98,state.left))}%`;seekPreview.classList.add('visible')}
function hideSeekTimePreview(){seekPreview?.classList.remove('visible')}
seekControl.addEventListener('pointermove',event=>{const rect=seekControl.getBoundingClientRect();if(rect.width>0)showSeekTimePreview((event.clientX-rect.left)/rect.width*1000)});
seekControl.addEventListener('pointerleave',()=>{if(document.activeElement!==seekControl)hideSeekTimePreview()});
seekControl.addEventListener('focus',()=>showSeekTimePreview(seekControl.value));
seekControl.addEventListener('blur',hideSeekTimePreview);
seekControl.oninput=e=>{const video=$('#video'),duration=playbackDuration();if(duration){video.currentTime=duration*Number(e.target.value)/1000;if(document.activeElement===seekControl)showSeekTimePreview(e.target.value,duration)}};
$('#fullscreenPlayer').onclick=async()=>{try{playerWindowFullscreen=!playerWindowFullscreen;setPlayerWindowed();await window.lilac.setPlayerFullscreen(playerWindowFullscreen)}catch(e){toast(`전체 화면 오류: ${e.message}`)}};
$('#playerBack').onclick=async()=>{saveHistorySoon();playbackRequestId++;window.LilacAss?.destroy();playerWindowFullscreen=false;setPlayerWindowed();setPlayerLocked(false);openPlayerSettings(false);await window.lilac.setPlayerFullscreen(false);$('#video').pause();renderContinue();renderHistory();switchView(viewBeforePlayer)};
$('#subtitleEnabled').onchange=e=>{const track=$('#video').textTracks[0];setVttVisible();window.LilacAss?.setVisible(e.target.checked)};
['mousedown','touchstart'].forEach(type=>$('#immersivePlayer').addEventListener(type,event=>{if(event.target!==$('#video'))showPlayerControls()},{passive:true}));
$('#video').addEventListener('click',()=>{const player=$('#immersivePlayer');if(playerLocked){flashUnlockButton();return}if(playerSettingsOpen()){openPlayerSettings(false);return}if(player.classList.contains('controls-visible')){clearTimeout(controlsTimer);player.classList.remove('controls-visible')}else showPlayerControls()});
$('#downloadVideo').onclick=async()=>{const url=$('#streamUrl').value.trim();if(!/^https?:\/\//i.test(url)){toast('다운로드 가능한 영상 URL이 없습니다.');return;}$('#downloadStatus').textContent='저장 위치를 선택하세요.';try{const saved=await window.lilac.downloadMedia(url,`${($('#playerTitle').textContent||'episode').replace(/[<>:"/\\|?*]/g,'_')}.mp4`);$('#downloadStatus').textContent=saved?'다운로드 완료':'다운로드 취소';}catch(e){$('#downloadStatus').textContent=`다운로드 실패: ${e.message}`}};
window.lilac.onDownloadProgress(({percent,received})=>{$('#downloadStatus').textContent=percent==null?`${Math.round(received/1048576)} MB 다운로드 중`:`${percent}% 다운로드 중`});
window.lilac.onOpEdStatus(message=>{$('#downloadStatus').textContent=`OP/ED · ${message}`});
$('#loadSkip').onclick=loadOpEdSegments;
$('#skipNow').onclick=()=>{if(activeSkip){$('#video').currentTime=activeSkip.endTime;activeSkip=null;activeSkipKey=null;$('#skipNow').classList.add('hidden')}};
$('#speed').onchange=e=>$('#video').playbackRate=Number(e.target.value);$('.dialog-close').onclick=()=>$('#detailDialog').close();$('#detailDialog').addEventListener('click',e=>{if(e.target===$('#detailDialog'))$('#detailDialog').close()});
$('#contentSource').onchange=e=>{const selected=e.target.value;if(selected==='integrated'){if(state.contentSourceMode!=='integrated')localStorage.setItem('contentSourceProvider',state.source);state.contentSourceMode='integrated'}else{state.source=migrateContentSource(selected);state.contentSourceMode='provider';localStorage.setItem('contentSourceProvider',state.source)}localStorage.setItem('contentSource',selected);syncSettingChoices();toast(selected==='integrated'?'통합 공급원 검색을 사용합니다.':'콘텐츠 소스를 바꿨어요. 목록을 다시 불러옵니다.');setTimeout(()=>location.reload(),600)};$('#themeSelect').onchange=e=>{localStorage.setItem('theme',e.target.value);applyTheme(e.target.value);syncSettingChoices()};$('#defaultSpeed').oninput=e=>{const value=SPEED_OPTIONS[Number(e.target.value)]||1;localStorage.setItem('defaultSpeed',String(value));$('#speed').value=String(value);$('#speedLabel').textContent=`${value.toFixed(2)}x`};
['defaultQuality','playerStart','subtitleSource'].forEach(id=>$(`#${id}`).onchange=e=>{localStorage.setItem(id,e.target.value);syncSettingChoices();if(id==='subtitleSource')renderSeriesSubtitlePreference()});[['themeChoices','themeSelect'],['sourceChoices','contentSource'],['qualityChoices','defaultQuality'],['playerStartChoices','playerStart'],['subtitleChoices','subtitleSource']].forEach(([group,select])=>$$(`#${group} button`).forEach(button=>button.onclick=()=>{const target=$(`#${select}`);target.value=button.dataset.value;target.dispatchEvent(new Event('change'))}));$('#subtitleSize').oninput=e=>{localStorage.setItem('subtitleSize',e.target.value);$('#subtitleSizeLabel').textContent=`${e.target.value}%`;applyCueStyle()};$('#subtitleSync').oninput=e=>{localStorage.setItem('subtitleSync',e.target.value);window.LilacAss?.setOffset(Number(e.target.value));applyVttLayout();$('#subtitleSyncLabel').textContent=`${e.target.value} ms`};$$('[data-sync]').forEach(button=>button.onclick=()=>{const current=Number($('#subtitleSync').value),delta=Number(button.dataset.sync),next=delta===0?0:Math.max(-5000,Math.min(5000,current+delta));$('#subtitleSync').value=String(next);$('#subtitleSync').dispatchEvent(new Event('input'))});$('#vttBold').onchange=e=>{localStorage.setItem('vttBold',String(e.target.checked));applyCueStyle()};$('#vttOutline').oninput=e=>{localStorage.setItem('vttOutline',e.target.value);applyCueStyle();$('#outlineLabel').textContent=Number(e.target.value).toFixed(1)};$('#subtitlePosition').oninput=e=>{localStorage.setItem('subtitlePosition',e.target.value);applyVttLayout();$('#positionLabel').textContent=`${e.target.value}%`};$('#seekSeconds').onchange=e=>localStorage.setItem('seekSeconds',String(Math.max(1,Number(e.target.value)||10)));['clearOpEdAnalysis','clearOpEdFingerprint','clearOpEdAll'].forEach(id=>$(`#${id}`).onclick=async()=>{await window.lilac.clearOpEd();opEdAnalysisKey=null;skipSegments=[];toast('OP/ED 분석 데이터를 삭제했습니다.')});
$('#video').addEventListener('timeupdate',e=>{applyPendingResume();const v=e.currentTarget,duration=playbackDuration();$('#playerSeek').value=duration?Math.round(v.currentTime/duration*1000):0;$('#playerTime').textContent=`${formatTime(v.currentTime)} / ${formatTime(duration)}`;activeSkip=skipSegments.find(x=>v.currentTime>=x.startTime&&v.currentTime<x.endTime)||null;activeSkipKey=activeSkip?`${activeSkip.type}:${activeSkip.startTime}:${activeSkip.endTime}`:null;updateSkipState(v);if(activeSkip){const type=activeSkip.type.toLowerCase();$('#skipNow span').textContent=type==='recap'?'요약 스킵':type.includes('ed')?'ED 스킵':'OP 스킵'}if(!duration||!currentHistoryKey)return;const item=state.history.find(x=>(x.key||x.src)===currentHistoryKey);if(!item)return;item.progress=Math.max(0,Math.min(100,Math.round(v.currentTime/duration*100)));item.positionSeconds=Math.max(0,Math.floor(v.currentTime));item.updated=Date.now();if(Date.now()-(saveHistorySoon.last||0)>5000)saveHistorySoon();const card=$$('.continue-card').find(x=>x.dataset.historyKey===currentHistoryKey);if(card){card.querySelector('.history-progress i').style.width=`${item.progress}%`;card.querySelector(':scope > span').textContent=`EP.${item.episode?.number||1} · ${item.progress}%`}});
function handleDirectVideoError(){
  const video=$('#video'),error=video.error;
  if(hlsPlayer||!currentPlaybackContext.currentUrl||!error||error.code===1)return;
  const message=({2:'영상 서버와 연결이 끊겼습니다.',3:'영상 데이터를 재생할 수 없습니다.',4:'지원하지 않는 영상 형식입니다.'})[error.code]||'영상을 재생하지 못했습니다.';
  showPlayerFailure(message,{stage:'direct-playback',mediaType:'native',videoErrorCode:error.code});$('#downloadStatus').textContent=message;
}
$('#playerBack').addEventListener('click',markUnfinishedProviderPlayback,{capture:true});
$('#playerBack').addEventListener('click',()=>{pendingProviderResume=null;pendingResumeSeconds=null;pendingResumeProgress=0},{capture:true});
$('#video').addEventListener('error',handleDirectVideoError);
$('#video').addEventListener('ratechange',event=>updateFastHlsBuffer(hlsPlayer,event.currentTarget.playbackRate));
$('#video').addEventListener('playing',()=>{trackProviderPlaybackAttempt(currentPlaybackContext,'confirmed');$('#immersivePlayer').classList.add('is-playing');$('#playerEmpty').classList.add('hidden');showPlayerControls();prepareNext().catch(()=>{})});
function saveCurrentPlaybackFacts(){
  const context=currentPlaybackContext,video=$('#video'),provider=context.episode?.provider||'',sourceId=context.anime?.id;
  if(!currentHistoryKey||!provider||provider!==context.anime?.provider||sourceId==null)return;
  const item=state.history.find(entry=>(entry.key||entry.src)===currentHistoryKey);if(!item)return;
  const width=Number(video.videoWidth)||0,height=Number(video.videoHeight)||0,format=['HLS','MP4'].includes(context.playbackFormat)?context.playbackFormat:'';
  if(!(width>0&&height>0)&&!format)return;
  item.playbackInfo={provider:String(provider),sourceId:String(sourceId),width:width>0?width:0,height:height>0?height:0,format};
  store.set('history',state.history);
}
// Persist the live media time too, so a close between periodic timeupdate writes does not lose progress.
function saveHistorySoon(){const video=$('#video'),duration=playbackDuration();if(duration&&currentHistoryKey&&Number.isFinite(video.currentTime)){const item=state.history.find(x=>(x.key||x.src)===currentHistoryKey);if(item){item.progress=Math.max(0,Math.min(100,Math.round(video.currentTime/duration*100)));item.positionSeconds=Math.max(0,Math.floor(video.currentTime));item.durationSeconds=Math.floor(duration);item.updated=Date.now()}}saveHistorySoon.last=Date.now();store.set('history',state.history)}
function flushPlaybackHistory(){if(currentHistoryKey)saveHistorySoon()}
window.addEventListener('beforeunload',flushPlaybackHistory);
window.addEventListener('pagehide',flushPlaybackHistory);
$('#video').addEventListener('pause',()=>{saveHistorySoon();$('#immersivePlayer').classList.remove('is-playing');showPlayerControls()});
$('#video').addEventListener('waiting',()=>{$('#playerEmpty').classList.remove('hidden')});
$('#video').addEventListener('canplay',()=>{$('#playerEmpty').classList.add('hidden');applyPendingResume()});
function handleEpisodeEnded(){
  if(currentHistoryKey){
    const item=state.history.find(x=>(x.key||x.src)===currentHistoryKey);
    if(item){item.progress=100;item.updated=Date.now();}
    saveHistorySoon();
  }
  $('#downloadStatus').textContent=siblingEpisode(1)?'재생이 끝났습니다. 다음 화는 직접 선택해 주세요.':'마지막 회차입니다.';
  showPlayerControls();
}
$('#video').addEventListener('ended',handleEpisodeEnded);
$('#video').addEventListener('loadedmetadata',()=>{if(pendingProviderResume)pendingProviderResume.mediaReady=true;saveCurrentPlaybackFacts();applyPendingResume();scheduleOpEdAnalysis()});$('#video').addEventListener('loadeddata',saveCurrentPlaybackFacts);$('#video').addEventListener('resize',saveCurrentPlaybackFacts);
$('#video').addEventListener('durationchange',applyPendingResume);
$('#filterToggle').onclick=toggleFilterPanel;$('#filterApply').onclick=()=>{$('#filterPanel').classList.add('hidden');$('#filterToggle').setAttribute('aria-expanded','false');runLinkkfFilter()};$('#filterReset').onclick=()=>{filterState.format=filterState.genre=filterState.year=null;$$('[data-filter-group] button').forEach(x=>x.classList.remove('selected'));$('#filterToggle').textContent='태그 필터'};$('#filterMore').onclick=()=>runLinkkfFilter(true);
$('#opedAudioAnalysis').onchange=e=>localStorage.setItem('opedAudioAnalysis',String(e.target.checked));
$('#selectHistory').onclick=()=>setHistorySelection(true);$('#historyCancelSelect').onclick=()=>setHistorySelection(false);$('#historySelectAll').onclick=()=>{state.history.forEach(item=>historySelection.keys.add(historyKeyOf(item)));renderHistory()};$('#historyDeleteSelected').onclick=()=>{const count=historySelection.keys.size;if(!count)return;state.history=state.history.filter(item=>!historySelection.keys.has(historyKeyOf(item)));store.set('history',state.history);setHistorySelection(false);renderContinue();toast(`${count}개 시청 기록을 삭제했습니다.`)};
const setAssEffects=enabled=>{localStorage.setItem('assEffects',String(enabled));syncAssEffectsUI();if(currentSubtitle?.assUrl){renderAssSubtitle();$('#subtitleState').textContent=`${currentSubtitle.label} 적용됨${enabled?' · ASS 효과':''}`}};$('#assEffectsSheet').onchange=e=>setAssEffects(e.target.checked);
function setPlainAssDialogueStyle(enabled){localStorage.setItem('assPlainDialogueStyle',String(enabled));$('#assPlainDialogueStyle').checked=enabled;$('#assPlainDialogueStyleSettings').checked=enabled;if(currentSubtitle?.assUrl)void renderAssSubtitle()}
$('#assPlainDialogueStyle').onchange=event=>setPlainAssDialogueStyle(event.target.checked);
$('#assPlainDialogueStyleSettings').onchange=event=>setPlainAssDialogueStyle(event.target.checked);
$('#assSubtitleShadow').oninput=event=>{const value=Math.max(0,Math.min(6,Number(event.target.value)||0));localStorage.setItem('assSubtitleShadow',String(value));$('#assSubtitleShadowLabel').textContent=`${value.toFixed(1)}px`;$('#psAssShadow').value=String(value);$('#psAssShadowLabel').textContent=`${value.toFixed(1)}px`;scheduleAssPlainDialogueStyleRefresh()};
['subtitleSize','vttBold','vttOutline','subtitlePosition'].forEach(id=>{const input=$(`#${id}`);input.addEventListener('input',scheduleAssPlainDialogueStyleRefresh);input.addEventListener('change',scheduleAssPlainDialogueStyleRefresh)});
$$('#fontChoices button').forEach(button=>button.onclick=()=>{localStorage.setItem('subtitleFont',button.dataset.value);localStorage.removeItem('subtitleFontPath');subtitleFontChanged()});$('#chooseSubtitleFont').onclick=async()=>{const file=await window.lilac.chooseFont();if(!file)return;localStorage.setItem('subtitleFontPath',file);subtitleFontChanged();toast('자막 폰트를 적용했습니다.')};$('#resetSubtitleFont').onclick=()=>{localStorage.removeItem('subtitleFontPath');subtitleFontChanged()};syncAssEffectsUI();syncSubtitleFontUI();
$('#reloadSubtitleTracks').onclick=()=>{void loadMissingSubtitleTracks()};
$('#clearHistory').onclick=()=>{state.history=[];store.set('history',[]);renderHistory();toast('시청 기록을 삭제했습니다.')};
document.querySelector('main').addEventListener('scroll',event=>{const main=event.currentTarget;if($('#allView').classList.contains('active')&&main.scrollTop+main.clientHeight>=main.scrollHeight-700)loadFullCatalog()});
applyCueStyle();
// Keep one continue card per stable work identity, always using the newest saved episode.
function latestHistoryByAnime(items){
  if(!Array.isArray(items))return [];
  const normalized=value=>typeof value==='string'?value.normalize('NFKC').trim().toLowerCase():'';
  const numericId=value=>Number.isSafeInteger(Number(value))&&Number(value)>0?Number(value):null;
  const sourceOf=item=>{
    const anime=item?.anime||{},episode=item?.episode||{};
    const scopedMal=typeof anime.mal_id==='string'?/^([a-z0-9_-]{2,32}):([\p{L}\p{N}._~-]{1,200})$/u.exec(anime.mal_id.trim()):null;
    const provider=normalized(anime.provider||episode.provider||scopedMal?.[1]);
    const sourceId=scopedMal?.[2]||(anime.id!=null?String(anime.id).trim():'');
    return provider&&sourceId&&sourceId.length<=200?`${provider}:${sourceId}`:'';
  };
  const identityOf=item=>{
    const anime=item?.anime||{};
    const external={anilist:numericId(anime.anilistId),mal:numericId(anime.malId)};
    const qualifiers={season:normalized(anime.season),year:numericId(anime.year??anime.seasonYear),format:normalized(anime.type||anime.format)};
    const source=sourceOf(item);
    const record=!item?.episode&&typeof item?.src==='string'&&item.src.trim()?item.src.trim():'';
    return {external,qualifiers,source,record};
  };
  const identityTokens=identity=>[
    ...(identity.external.anilist!==null?[`anilist:${identity.external.anilist}`]:[]),
    ...(identity.external.mal!==null?[`mal:${identity.external.mal}`]:[]),
    ...(identity.source?[`source:${identity.source}`]:[]),
    ...(identity.record?[`record:${identity.record}`]:[])
  ];
  const groups=[];
  const groupsByIdentity=new Map();
  const exactGroups=new Map();
  const indexGroup=(token,group)=>{
    let matches=groupsByIdentity.get(token);
    if(!matches){matches=new Set();groupsByIdentity.set(token,matches)}
    matches.add(group);
  };
  const addToIdentityIndex=(group,identity)=>{
    for(const token of identityTokens(identity))indexGroup(token,group);
  };
  const groupAccepts=(group,identity)=>{
    const sharesExternal=Object.entries(identity.external).some(([kind,id])=>id!==null&&group.external[kind].has(id));
    const sharesSource=identity.source&&group.sources.has(identity.source);
    const sharesRecord=identity.record&&group.records.has(identity.record);
    if(!sharesExternal&&!sharesSource&&!sharesRecord)return false;
    for(const [kind,id] of Object.entries(identity.external))if(id!==null&&group.external[kind].size&&!group.external[kind].has(id))return false;
    for(const [kind,value] of Object.entries(identity.qualifiers))if(value&&group.qualifiers[kind].size&&!group.qualifiers[kind].has(value))return false;
    return true;
  };
  const addIdentity=(group,identity)=>{
    for(const [kind,id] of Object.entries(identity.external))if(id!==null)group.external[kind].add(id);
    for(const [kind,value] of Object.entries(identity.qualifiers))if(value)group.qualifiers[kind].add(value);
    if(identity.source)group.sources.add(identity.source);
    if(identity.record)group.records.add(identity.record);
  };
  items.forEach((item,index)=>{
    if(!item?.episode&&!item?.src)return;
    const anime=item?.anime||{},anilistId=numericId(anime.anilistId),malId=numericId(anime.malId);
    const season=normalized(anime.season),year=numericId(anime.year??anime.seasonYear),format=normalized(anime.type||anime.format);
    const exactKey=anilistId!==null&&malId!==null?JSON.stringify([anilistId,malId,season,year,format]):'';
    const updated=Number.isSafeInteger(Number(item.updated))&&Number(item.updated)>0?Number(item.updated):null;
    const exactMatch=exactKey?exactGroups.get(exactKey):null;
    if(exactMatch){
      if(!exactMatch.latest||(updated!==null&&(exactMatch.latest.updated===null||updated>exactMatch.latest.updated)))exactMatch.latest={item,updated,index};
      const provider=normalized(anime.provider||item?.episode?.provider),sourceId=anime.id!=null?String(anime.id).trim():'';
      const source=provider&&sourceId&&sourceId.length<=200?`${provider}:${sourceId}`:'';
      if(source&&!exactMatch.sources.has(source)){exactMatch.sources.add(source);indexGroup(`source:${source}`,exactMatch)}
      return;
    }
    const identity=identityOf(item);
    const tokens=identityTokens(identity);
    let match=null,ambiguous=false;
    for(const token of tokens){
      for(const group of groupsByIdentity.get(token)||[]){
        if(!groupAccepts(group,identity))continue;
        if(match){ambiguous=true;break}
        match=group;
      }
      if(ambiguous)break;
    }
    const candidate={item,updated,index};
    // Incomplete identities that fit more than one conflicting work stay separate.
    const group=match&&!ambiguous?match:{latest:null,external:{anilist:new Set(),mal:new Set()},qualifiers:{season:new Set(),year:new Set(),format:new Set()},sources:new Set(),records:new Set()};
    if(group!==match)groups.push(group);
    if(!group.latest||(candidate.updated!==null&&(group.latest.updated===null||candidate.updated>group.latest.updated)))group.latest=candidate;
    addIdentity(group,identity);addToIdentityIndex(group,identity);
    if(exactKey&&!exactGroups.has(exactKey))exactGroups.set(exactKey,group);
  });
  return groups.map(group=>group.latest)
    .sort((a,b)=>a.updated!==null&&b.updated!==null?b.updated-a.updated||a.index-b.index:a.updated!==null?-1:b.updated!==null?1:a.index-b.index)
    .map(entry=>entry.item);
}
function renderContinue(){
  const section=$('#continueSection'),rail=$('#continueRail'),latest=latestHistoryByAnime(state.history),hasContinue=latest.length>0;
  section.classList.toggle('hidden',!hasContinue);$('#homeView').classList.toggle('has-continue',hasContinue);
  rail.replaceChildren(...latest.slice(0,6).map(h=>{
    const el=document.createElement('article'),image=historyImage(h),episode=h.episode?.number||String(h.name||'').match(/(?:·|EP\.?)\D*(\d+)/i)?.[1]||1;
    const progress=Math.max(0,Math.min(100,Number(h.progress)||0)),title=storedTitle(h),resume=()=>playHistoryItem(h);
    el.className='continue-card';el.tabIndex=0;el.setAttribute('role','button');
    el.setAttribute('aria-label',`이어서 보기 · ${title} · EP.${episode} · ${progress}% 시청`);
    el.dataset.historyKey=h.key||h.src;
    el.innerHTML=`<div class="continue-thumb"${image?` style="background-image:url('${image}')"`:''}><span class="continue-play" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="m9 6 9 6-9 6Z"/></svg></span><div class="history-progress"><i style="width:${progress}%"></i></div></div><b ${h.anime?titleAttr(h.anime):''}>${escapeHtml(title)}</b>${originalTitleMarkup(h.anime,'continue-original')}<span>EP.${escapeHtml(String(episode))} · ${progress}%</span>`;
    el.onclick=resume;el.onkeydown=event=>{if((event.key==='Enter'||event.key===' ')&&!event.repeat){event.preventDefault();resume()}};
    return el;
  }));
}
init();
// Project release updates: banner + settings controls.
let updateBannerDismissed=false;
function renderUpdate(state={}){
  const status=$('#updateStatus'),apply=$('#applyUpdate'),banner=$('#updateBanner'),text=$('#updateBannerText'),action=$('#updateBannerAction');
  const messages={disabled:'이 프로젝트의 업데이트 릴리스는 아직 설정되지 않았습니다.',idle:`현재 버전 ${state.current||''}`,checking:'업데이트를 확인하는 중...',latest:`최신 버전입니다. (v${state.current})`,available:`새 버전 v${state.latest}을 사용할 수 있습니다.`,downloading:`v${state.latest} 다운로드 중${state.percent!=null?` ${state.percent}%`:''}`,ready:`v${state.latest} 설치 준비 완료 · 설치하면 앱이 다시 시작됩니다.`,error:`업데이트 실패: ${state.error||'알 수 없는 오류'}`};
  $('#checkUpdate').disabled=state.status==='disabled';
  status.textContent=messages[state.status]||'';
  apply.classList.toggle('hidden',!['available','ready','downloading'].includes(state.status));apply.disabled=state.status==='downloading';apply.textContent=state.status==='ready'?'지금 설치':'업데이트 다운로드';
  const show=['available','downloading','ready'].includes(state.status)&&!updateBannerDismissed;banner.classList.toggle('hidden',!show);
  if(show){text.textContent=messages[state.status];action.textContent=state.status==='ready'?'지금 설치':state.status==='downloading'?'다운로드 중':'업데이트';action.disabled=state.status==='downloading'}
}
async function runUpdateAction(){const state=await window.lilac.updateState();try{if(state.status==='ready')await window.lilac.installUpdate();else if(state.status==='available')await window.lilac.downloadUpdate()}catch(e){toast(`업데이트 실패: ${e.message}`)}}
$('#checkUpdate').onclick=async()=>{updateBannerDismissed=false;const state=await window.lilac.checkUpdate();if(state.status==='latest')toast('최신 버전입니다.')};
$('#applyUpdate').onclick=runUpdateAction;$('#updateBannerAction').onclick=runUpdateAction;$('#updateBannerClose').onclick=()=>{updateBannerDismissed=true;$('#updateBanner').classList.add('hidden')};
// TMDB key (설정 > 한국어 제목 검색): the user's own key overrides the bundled one.
function renderTmdbState(value,message){$('#tmdbKey').value=value?.key||'';$('#tmdbKeyState').textContent=message||(value?.key?'TMDB API 키를 사용 중입니다.':'키가 없으면 AniList·Wikidata로만 찾아서 못 찾는 작품이 많습니다. themoviedb.org 설정 > API에서 발급한 키를 넣어 주세요.')}
window.lilac.tmdbKey().then(value=>renderTmdbState(value)).catch(()=>{});
// Progress of the catalog Korean title indexes (main process).
function renderCatalogIndex(value){
  if(!value?.sources)return;const step={catalog:'목록 받는 중',wikidata:'Wikidata 확인 중',waiting:'TMDB 대기 중',tmdb:'TMDB로 찾는 중',error:'목록을 받지 못했어요. 30분마다 다시 시도해요'};
  const lines=value.sources.map(source=>{
    const failure={auth:'TMDB API 키나 사용 권한을 확인해 주세요','rate-limit':'TMDB 요청 제한으로 잠시 쉬는 중',timeout:'TMDB 응답 시간이 초과됐어요',network:'TMDB에 연결하지 못했어요',response:'TMDB 응답을 읽지 못했어요',source:'원본 작품 정보를 받지 못했어요',http:`TMDB 서버 요청에 실패했어요${source.error?.status?` (HTTP ${source.error.status})`:''}`};
    const retryMinutes=Math.max(1,Math.ceil(((source.retryAt||Date.now()+60000)-Date.now())/60000));
    const progress=source.status==='tmdb-error'?`${failure[source.error?.code]||'TMDB 요청에 실패했어요'}${source.error?.code==='auth'?'':`. ${retryMinutes}분 뒤 다시 시도해요`}`:step[source.status];
    const count=source.total?(source.korean==null?`${source.label} 전체 ${source.total.toLocaleString()}개를 불러왔어요`:`${source.label} ${source.total.toLocaleString()}개 중 ${source.korean.toLocaleString()}개의 한국어 제목을 알고 있어요`):'';
    return count+(progress?`${count?' (':`${source.label} `}${progress}…${count?')':''}`:'');
  }).filter(Boolean);
  const needsTmdb=!value.tmdb&&value.sources.some(source=>source.korean!=null);
  $('#reanimeIndexState').textContent=lines.length?`${lines.join(' · ')}${needsTmdb?' — TMDB 키를 넣으면 나머지도 찾아요.':''}`:'';
}
window.lilac.onCatalogIndexState(renderCatalogIndex);window.lilac.catalogIndexState().then(renderCatalogIndex).catch(()=>{});
// 번역 API (Gemini, OpenAI, DeepL, Qwen or Claude): each one's key, checked when saved, and its model where applicable.
const CLOUD_FIELDS={
  gemini:{name:'Gemini',key:'key',model:'model',models:'models',id:'gemini',empty:'aistudio.google.com에서 발급한 API 키를 넣어 주세요.'},
  openai:{name:'OpenAI',key:'openaiKey',model:'openaiModel',models:'openaiModels',id:'openai',empty:'platform.openai.com에서 발급한 API 키를 넣어 주세요.'},
  deepl:{name:'DeepL',key:'deeplKey',id:'deepl',empty:'deepl.com에서 발급한 API 키를 넣어 주세요. 무료 키(끝이 :fx)도 됩니다.'},
  qwen:{name:'Qwen',key:'qwenKey',model:'qwenModel',models:'qwenModels',id:'qwen',empty:'Alibaba Cloud Model Studio에서 발급한 API 키를 넣어 주세요.'},
  claude:{name:'Claude',key:'claudeKey',model:'claudeModel',models:'claudeModels',id:'claude',empty:'console.anthropic.com에서 발급한 Anthropic API 키를 넣어 주세요. Claude 구독과 별개로 API 크레딧 충전이 필요합니다.'}
};
function renderTranslationSettings(value,message,messageFor){
  translationSettings=value||translationSettings;renderLocalAi(value);renderManualChatgptSettings();if(!value)return;
  $('#geminiDownloads').checked=value.translateDownloads===true;$('#prepareNextCloud').checked=value.prepareNextCloud===true;$('#dropCaptions').checked=value.dropCaptions===true;for(const id of ['promptExtra','promptRules']){const field=document.getElementById(id);if(!field.dataset.dirty)field.value=value[id]||''}if(value.promptRules)document.querySelector('.prompt-advanced').open=true;$$('#jimakuTranslateChoices button').forEach(button=>button.classList.toggle('selected',button.dataset.value===(value.jimakuTranslate||'off')));
  $$('#cloudChoices button').forEach(button=>button.classList.toggle('selected',button.dataset.value===value.cloud));$$('.cloud-block').forEach(block=>block.classList.toggle('hidden',block.dataset.cloud!==value.cloud));
  $$('#qwenRegionChoices button').forEach(button=>button.classList.toggle('selected',button.dataset.value===value.qwenRegion));
  for(const field of Object.values(CLOUD_FIELDS)){
    $(`#${field.id}Key`).value=value[field.key]||'';
    if(field.model){const select=$(`#${field.id}Model`),models=value[field.models]||[];select.replaceChildren(...models.map(name=>{const option=document.createElement('option');option.value=name;option.textContent=name;return option}));select.value=value[field.model]||'';select.disabled=!models.length}
    $(`#${field.id}KeyState`).textContent=(messageFor===field.id&&message)||(value[field.key]?`${field.name} API 키를 사용 중입니다${field.model&&value[field.model]?` (${value[field.model]})`:''}.`:field.empty);
  }
  // The player's API buttons carry the picked API's name.
  labelTranslateButtons();
}
window.lilac.geminiSettings().then(value=>renderTranslationSettings(value)).catch(()=>{});
async function saveCloudKey(cloud){
  const field=CLOUD_FIELDS[cloud],button=$(`#save${field.id[0].toUpperCase()+field.id.slice(1)}Key`),state=$(`#${field.id}KeyState`);button.disabled=true;state.textContent='키를 확인하는 중...';
  try{
    const change={[field.key]:$(`#${field.id}Key`).value};if(field.model&&$(`#${field.id}Model`).value)change[field.model]=$(`#${field.id}Model`).value;
    const value=await window.lilac.setGeminiSettings(change);renderTranslationSettings(value,value[field.key]?`키를 확인하고 저장했습니다${field.model&&value[field.model]?` (${value[field.model]})`:''}.`:undefined,cloud);toast(`${field.name} 설정을 저장했습니다.`);
  }catch(error){state.textContent=`저장하지 못했습니다: ${ipcMessage(error)}`}
  finally{button.disabled=false}
}
for(const cloud of Object.keys(CLOUD_FIELDS)){
  const field=CLOUD_FIELDS[cloud];$(`#save${field.id[0].toUpperCase()+field.id.slice(1)}Key`).onclick=()=>saveCloudKey(cloud);
  if(field.model)$(`#${field.id}Model`).onchange=()=>saveTranslation({[field.model]:$(`#${field.id}Model`).value});
}
$$('#cloudChoices button').forEach(button=>button.onclick=()=>saveTranslation({cloud:button.dataset.value}));
$$('#qwenRegionChoices button').forEach(button=>button.onclick=()=>saveTranslation({qwenRegion:button.dataset.value}));
$('#geminiDownloads').onchange=()=>saveTranslation({translateDownloads:$('#geminiDownloads').checked});
$('#prepareNextCloud').onchange=()=>saveTranslation({prepareNextCloud:$('#prepareNextCloud').checked});
$('#dropCaptions').onchange=()=>saveTranslation({dropCaptions:$('#dropCaptions').checked});
for(const id of ['promptExtra','promptRules']){const field=document.getElementById(id);field.oninput=()=>{field.dataset.dirty='1'}}
async function savePrompt(change,message){
  try{const value=await window.lilac.setGeminiSettings(change);for(const id of ['promptExtra','promptRules'])delete document.getElementById(id).dataset.dirty;renderTranslationSettings(value);toast(message)}catch(error){toast('저장하지 못했습니다: '+ipcMessage(error))}
}
$('#savePrompt').onclick=()=>savePrompt({promptExtra:$('#promptExtra').value,promptRules:$('#promptRules').value},'번역 프롬프트를 저장했어요. 이후 번역부터 적용돼요.');
$('#resetPrompt').onclick=async()=>{if(await askConfirm('번역 프롬프트를 지우고 앱의 기본 규칙으로 되돌릴까요?',{ok:'되돌리기'}))savePrompt({promptExtra:'',promptRules:''},'번역 프롬프트를 기본으로 되돌렸어요.')};
$('#loadDefaultRules').onclick=async()=>{const box=$('#promptRules');if(box.value.trim()&&!await askConfirm('쓰던 규칙을 기본 규칙으로 바꿀까요?',{ok:'바꾸기'}))return;box.value=await window.lilac.defaultTranslationRules();box.dataset.dirty='1';box.focus()};
// 자막 캐시: how much the subtitle files take, and how much of it no saved subtitle uses.
const megabytes=bytes=>bytes>=1e9?`${(bytes/1e9).toFixed(1)}GB`:`${Math.max(bytes?0.1:0,bytes/1e6).toFixed(1)}MB`;
async function renderSubtitleCache(message){try{const usage=await window.lilac.subtitleCacheUsage();$('#subtitleCacheState').textContent=`${message?`${message} `:''}자막 파일 ${megabytes(usage.total)} 중 ${megabytes(usage.removable)}를 지울 수 있어요.`;$('#cleanSubtitleCache').disabled=!usage.removable}catch{$('#subtitleCacheState').textContent='자막 파일 용량을 확인하지 못했습니다.'}}
$('#cleanSubtitleCache').onclick=async()=>{const button=$('#cleanSubtitleCache');button.disabled=true;try{const result=await window.lilac.cleanSubtitleCache();renderSubtitleCache(`파일 ${result.removed}개(${megabytes(result.bytes)})를 지웠어요.`)}catch(error){toast(`지우지 못했습니다: ${ipcMessage(error)}`);button.disabled=false}};
// 모든 자막 지우기: the saved subtitles and translations of every episode too (fetched and translated again when watched).
$('#clearSubtitleCache').onclick=async()=>{if(!confirm('회차마다 저장된 자막과 번역본까지 모든 자막 파일을 지울까요?\n다음에 볼 때 자막을 다시 받고, 번역도 다시 해야 해요.'))return;const button=$('#clearSubtitleCache');button.disabled=true;try{const result=await window.lilac.clearSubtitleCache();renderSubtitleCache(`파일 ${result.removed}개(${megabytes(result.bytes)})를 지웠어요.`)}catch(error){toast(`지우지 못했습니다: ${ipcMessage(error)}`)}finally{button.disabled=false}};
// 번역 방식 (번역 API / 로컬 AI) and the local models: presets downloaded with progress, or a GGUF file added from disk.
const localModelProgress={};
async function saveTranslation(change){try{renderTranslationSettings(await window.lilac.setGeminiSettings(change))}catch(error){toast(`저장하지 못했습니다: ${ipcMessage(error)}`)}}
// Where the model last ran: all of it on the graphics card, part of it (the CPU sets the pace), or the CPU alone.
const localRunText=run=>run.layers?`마지막 실행: ${run.device||'그래픽카드'} · ${run.layers}/${run.total}층${run.layers<run.total?' (나머지는 CPU라 느림)':''}`:`마지막 실행: CPU만 사용${run.reason?` (${run.reason})`:''}`;
const lowMemoryQuestion=(model,verb)=>`${model.label}은 램이 ${model.ram}GB 이상 필요한데 이 PC는 ${model.memory}GB예요. 번역이 아주 느리거나 PC가 멈출 수 있어요. 그래도 ${verb}?`;
function renderLocalAi(value){
  if(!value)return;
  $('#localModelList').replaceChildren(...(value.localModels||[]).map(model=>{
    // Only a model on disk can be in use; one not downloaded yet shows what it needs instead.
    const row=document.createElement('div'),progress=localModelProgress[model.id],selected=model.installed&&!model.licenseBlocked&&model.id===value.localModel;row.className=`local-model${selected?' selected':''}`;
    const state=model.licenseBlocked?'대한민국 사용 제한':selected?'사용 중':model.installed?'받음 · 눌러서 사용':progress!=null?'받는 중':'받지 않음';
    const memoryNote=model.lowMemory?`<small class="local-model-run partial">이 PC의 램 ${model.memory}GB로는 부족해요 (${model.ram}GB 이상). 번역이 아주 느리거나 PC가 멈출 수 있어요.</small>`:'';
    row.innerHTML=`<button type="button" class="local-model-pick"><b>${escapeHtml(model.label)}</b><small>${escapeHtml(model.note||'')}</small>${memoryNote}${model.installed&&!model.licenseBlocked&&model.run?`<small class="local-model-run${model.run.layers<model.run.total||!model.run.layers?' partial':''}">${escapeHtml(localRunText(model.run))}</small>`:''}</button><span class="local-model-state">${state}</span><button type="button" class="local-model-action"></button>`;
    const pick=row.querySelector('.local-model-pick'),action=row.querySelector('.local-model-action');pick.disabled=model.licenseBlocked||!model.installed||selected;pick.onclick=()=>{if(!model.lowMemory||confirm(lowMemoryQuestion(model,'쓸까요')))saveTranslation({localModel:model.id})};
    if(model.licenseUrl){const terms=document.createElement('button');terms.type='button';terms.className='local-model-terms';terms.textContent='Cohere 조건';terms.setAttribute('aria-label',`${model.label} Cohere 이용 조건 열기`);terms.onclick=()=>window.lilac.openExternal(model.licenseUrl).catch(error=>toast(`약관을 열지 못했습니다: ${ipcMessage(error)}`));row.insertBefore(terms,action)}
    // While it downloads the button stops it; a stopped (or broken off) download goes on from where it was.
    if(model.licenseBlocked){action.textContent='라이선스 지역 제한';action.disabled=true}
    else if(progress!=null){action.textContent=`받는 중 ${progress}% · 취소`;action.onclick=()=>window.lilac.cancelLocalModelInstall(model.id)}
    else if(model.installed){action.textContent=model.path?'목록에서 빼기':'삭제';action.onclick=async()=>{if(!confirm(`${model.label} 모델을 ${model.path?'목록에서 뺄까요':'삭제할까요'}?`))return;renderTranslationSettings(await window.lilac.removeLocalModel(model.id))}}
    else{action.textContent=model.partial?`이어 받기 · ${Math.round(model.partial/model.size*100)}% 받음`:`받기 · ${(model.size/1e9).toFixed(1)}GB`;action.onclick=()=>{if(!model.lowMemory||confirm(lowMemoryQuestion(model,'받을까요')))installLocalModel(model.id)}}
    if(model.path){
      row.classList.add('local-model-custom');
      const options=document.createElement('details');options.className='local-model-options';
      options.innerHTML='<summary>번역 입력 설정</summary><div class="local-model-fields"><label>입력 형식<select class="local-input-mode"><option value="auto">자동 · 모델 템플릿</option><option value="chat">일반 지시문</option><option value="translation">원문 + 언어 지정</option></select></label><label>원문 언어<select class="local-source-language"><option value="auto">자동</option><option value="ja">일본어</option><option value="en">영어</option><option value="zh">중국어</option><option value="ko">한국어</option></select></label><label class="local-prompt-field">사용자 프롬프트<textarea rows="4" maxlength="8000" placeholder="Translate the following text into Korean.\nOutput only the translation.\n\n{text}"></textarea><small>비워 두면 기본 프롬프트 사용 · {text}: 원문 · {source_lang}: 원문 언어 · {target_lang}: ko</small></label><button type="button" class="local-options-save">저장</button></div>';
      const mode=options.querySelector('.local-input-mode'),language=options.querySelector('.local-source-language'),prompt=options.querySelector('textarea'),save=options.querySelector('.local-options-save');
      mode.value=model.inputMode||'auto';language.value=model.sourceLanguage||'auto';prompt.value=model.customPrompt||'';
      const update=()=>{options.querySelector('.local-prompt-field').hidden=mode.value==='translation'};mode.onchange=update;update();
      save.onclick=async()=>{save.disabled=true;try{renderTranslationSettings(await window.lilac.setLocalModelOptions(model.id,{inputMode:mode.value,sourceLanguage:language.value,customPrompt:prompt.value}));toast('번역 입력 설정을 저장했어요.')}catch(error){toast(`저장하지 못했습니다: ${ipcMessage(error)}`);save.disabled=false}};
      row.append(options);
    }
    return row;
  }));
}
async function installLocalModel(id){
  const model=translationSettings?.localModels?.find(item=>item.id===id);
  if(model?.licenseAcknowledgementRequired&&!confirm(`${model.label}는 CC BY-NC 4.0과 Cohere 허용 사용 추가 조건이 적용됩니다.\n\n먼저 'Cohere 조건' 링크에서 내용을 확인해 주세요. 계속하면 해당 조건을 준수해 비상업 용도로만 사용하는 것을 확인합니다. 아직 읽지 않았다면 취소하세요.\n\n계속 다운로드할까요?`))return;
  localModelProgress[id]=0;renderLocalAi(translationSettings);
  try{const value=await window.lilac.installLocalModel(id);delete localModelProgress[id];const model=(value.localModels||[]).find(item=>item.id===id);renderTranslationSettings(await window.lilac.setGeminiSettings({localModel:id}));toast(`${model?.label||'모델'}을 받았습니다.`)}
  catch(error){delete localModelProgress[id];renderTranslationSettings(await window.lilac.geminiSettings().catch(()=>translationSettings));toast(/받기를 멈췄습니다/.test(ipcMessage(error))?ipcMessage(error):`모델을 받지 못했습니다: ${ipcMessage(error)}`)}
}
window.lilac.onLocalModelProgress(({id,done,total,finished,error})=>{if(finished||error)return;const percent=Math.floor(done/Math.max(1,total)*100);if(localModelProgress[id]!==percent){localModelProgress[id]=percent;renderLocalAi(translationSettings)}});
$$('#jimakuTranslateChoices button').forEach(button=>button.onclick=()=>saveTranslation({jimakuTranslate:button.dataset.value}));
$('#addLocalModel').onclick=async()=>{try{const value=await window.lilac.addLocalModelFile();if(value)renderTranslationSettings(value)}catch(error){toast(ipcMessage(error))}};
$('#saveTmdbKey').onclick=async()=>{const button=$('#saveTmdbKey');button.disabled=true;$('#tmdbKeyState').textContent='키를 확인하는 중...';try{const value=await window.lilac.setTmdbKey($('#tmdbKey').value);renderTmdbState(value,value.key?'키를 확인하고 저장했습니다.':undefined);toast('TMDB 설정을 저장했습니다.')}catch(e){$('#tmdbKeyState').textContent=`저장하지 못했습니다: ${String(e.message||e).replace(/^Error invoking remote method '[^']+': (?:Error: )?/,'')}`}finally{button.disabled=false}};
window.lilac.onUpdateState(renderUpdate);window.lilac.updateState().then(value=>{$('#appVersion').textContent=`Version ${value.current}`;renderUpdate(value);showChangelogIfUpdated(value.current)});
// Release notes (GitHub Markdown) as plain HTML: headings, lists, paragraphs, bold, code and https links.
function releaseNotesHtml(text){
  const inline=value=>escapeHtml(value).replace(/`([^`]+)`/g,'<code>$1</code>').replace(/\*\*([^*]+)\*\*/g,'<b>$1</b>').replace(/\[([^\]]+)\]\((https:\/\/[^)\s"'<>]+)\)/g,'<a href="$2" data-external>$1</a>');
  let html='',list=false;const close=()=>{if(list){html+='</ul>';list=false}};
  for(const raw of String(text||'').replace(/\r/g,'').split('\n')){
    const line=raw.trimEnd(),heading=line.match(/^#{1,6}\s+(.*)/),item=line.match(/^\s*(?:[-*+]|\d+\.)\s+(.*)/);
    if(heading){close();html+=`<h4>${inline(heading[1])}</h4>`}
    else if(item){if(!list){html+='<ul>';list=true}html+=`<li>${inline(item[1])}</li>`}
    else if(!line.trim())close();
    else{close();html+=`<p>${inline(line)}</p>`}
  }
  close();return html;
}
// Show once when this version has release notes or an official release link.
async function showChangelogIfUpdated(version){
  let seen=null;try{seen=localStorage.getItem('lastSeenVersion')}catch{return}
  if(seen===version)return;
  const data=await window.lilac.updateNotes().catch(()=>null),dialog=$('#changelogDialog');
  // Release texts start with their own "## v0.3.19" heading, which the dialog title already says.
  const notes=String(data?.notes||'').replace(/^\s*#{1,6}\s*v?\d+(?:\.\d+)+\s*(?:\n|$)/,'').trim();
  if(!notes&&!data?.url){try{localStorage.setItem('lastSeenVersion',version)}catch{};return}
  try{localStorage.setItem('lastSeenVersion',version)}catch{return}
  $('#changelogTitle').textContent=`v${version} 변경 사항`;
  $('#changelogBody').innerHTML=notes?releaseNotesHtml(notes):'<p>변경 사항을 불러오지 못했어요. GitHub 릴리스에서 확인할 수 있어요.</p>';
  $('#changelogLink').classList.toggle('hidden',!data?.url);$('#changelogLink').onclick=()=>window.lilac.openExternal(data.url);
  if(!dialog.open)dialog.showModal();
}
$('#changelogClose').onclick=()=>$('#changelogDialog').close();
$('#changelogBody').addEventListener('click',event=>{const link=event.target.closest('a[data-external]');if(link){event.preventDefault();window.lilac.openExternal(link.href)}});

// 기기 동기화 (src/device-sync.js): 내 목록 and 시청 기록 through the owner's LilacAnime server, connected in 설정 > 기기
// 동기화. It runs when the app opens, when it comes back to the front, every 5 minutes, and a little after either list
// changes here (a history entry while playing at most every 30 s, as its progress is saved every few seconds).
const deviceSync=(()=>{
  let server='',connected=false,timer=null,due=0,lastRun=0;
  const formatAt=at=>new Date(at).toLocaleTimeString('ko-KR',{hour:'2-digit',minute:'2-digit'});
  const show=text=>{$('#syncState').textContent=text};
  const engine=LilacSync.createSync({
    api:{push:items=>window.lilac.syncRequest('POST','/api/sync',{items}),pull:since=>window.lilac.syncRequest('GET',`/api/sync?since=${since}`)},
    read:()=>({library:state.library,history:state.history}),
    // Written past store.set, so taking in the other device's changes does not schedule another sync.
    write:({library,history})=>{const adultCatalogLibraryChanged=adultCatalogLibraryMembershipChanged(state.library,library);state.library=library;state.history=history;localStorage.setItem('library',JSON.stringify(library));localStorage.setItem('history',JSON.stringify(history));renderLibrary();renderContinue();if(adultCatalogLibraryChanged&&document.querySelector('#adultCatalogView')?.classList.contains('active'))renderAdultCatalog()},
    // What was synced with one server says nothing about another: a new address starts over.
    state:{get:()=>{const saved=store.get('deviceSync',null);return saved?.server===server?saved:{server}},set:value=>localStorage.setItem('deviceSync',JSON.stringify({...value,server}))},
    status:async info=>{
      if(info.state==='syncing')return show('동기화하는 중...');
      if(info.state==='done')return show(`${server}에 연결됨 · 마지막 동기화 ${formatAt(info.at)}`);
      const status=await window.lilac.syncStatus().catch(()=>null);
      if(status&&!status.connected){await refresh();return show('서버가 이 기기를 받지 않습니다. 비밀번호가 바뀌었다면 새 비밀번호로 다시 연결하세요.')}
      show(`동기화하지 못했습니다: ${ipcMessage(info.error)}`);
    }});
  const run=()=>{clearTimeout(timer);timer=null;due=0;if(!connected)return;lastRun=Date.now();engine.run()};
  // A later request never pushes a sooner one back (history is saved every few seconds while playing).
  const soon=delay=>{if(!connected)return;const at=Date.now()+delay;if(timer&&due<=at)return;clearTimeout(timer);due=at;timer=setTimeout(run,delay)};
  async function refresh(){
    const status=await window.lilac.syncStatus().catch(()=>({server:'',connected:false}));
    server=status.server;connected=status.connected;
    if(server&&!$('#syncServer').value)$('#syncServer').value=server;
    $('#syncNow').hidden=!connected;$('#syncDisconnect').hidden=!connected;$('#syncConnect').textContent=connected?'다시 연결':'연결';
    if(!connected)show(server?'연결이 끊겨 있습니다. 비밀번호를 넣고 연결하세요.':'연결된 서버가 없습니다.');
    else if(!engine.running)show(`${server}에 연결됨`);
    return status;
  }
  $('#syncConnect').onclick=async()=>{
    const button=$('#syncConnect');button.disabled=true;show('서버에 연결하는 중...');
    try{await window.lilac.syncConnect($('#syncServer').value,$('#syncPassword').value);$('#syncPassword').value='';await refresh();run()}
    catch(error){show(ipcMessage(error))}finally{button.disabled=false}
  };
  $('#syncPassword').addEventListener('keydown',event=>{if(event.key==='Enter')$('#syncConnect').click()});
  $('#syncNow').onclick=()=>run();
  $('#syncDisconnect').onclick=async()=>{await window.lilac.syncDisconnect();await refresh()};
  window.deviceSyncChanged=key=>soon(key==='history'?30000:3000);
  window.addEventListener('focus',()=>{if(Date.now()-lastRun>60000)soon(1000)});
  setInterval(()=>soon(0),5*60*1000);
  refresh().then(status=>{if(status.connected)soon(3000)});
  return {run,refresh};
})();
