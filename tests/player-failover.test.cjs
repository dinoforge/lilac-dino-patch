const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { test } = require('node:test');
const failover = require('../src/player-failover.js');

const mainSource = fs.readFileSync(path.join(__dirname, '../electron/main.cjs'), 'utf8');
const appSource = fs.readFileSync(path.join(__dirname, '../src/app.js'), 'utf8');
const indexSource = fs.readFileSync(path.join(__dirname, '../src/index.html'), 'utf8');
const playerSource = fs.readFileSync(path.join(__dirname, '../src/player.js'), 'utf8');

function appFunction(name,nextName){
  let start=appSource.indexOf(`function ${name}(`);const end=appSource.indexOf(`\nfunction ${nextName}(`,start);
  assert.ok(start>=0&&end>start,`Missing app function ${name}`);
  if(appSource.slice(start-6,start)==='async ')start-=6;
  return appSource.slice(start,end);
}

function installEpisodeTitleHelpers(context){
  vm.runInContext([
    appFunction('episodeNumberOf','episodeDisplayTitle'),
    appFunction('episodeDisplayTitle','episodeTitle'),
    appFunction('episodeTitle','jobByRef')
  ].join('\n'),context);
}

test('subtitle failover restores an exact URL or a unique label and language, never an ambiguous sibling', () => {
  const context=vm.createContext({});
  const start=appSource.indexOf('function matchPreservedSubtitleTrack(');
  const end=appSource.indexOf('\nasync function resolveIntoPlayer(',start);
  assert.ok(start>=0&&end>start,'Missing failover subtitle matcher');
  vm.runInContext(appSource.slice(start,end),context);
  const wanted={url:'https://old.invalid/track.vtt',label:'한국어',language:'ko'};
  const exact={url:wanted.url,label:'한국어',language:'ko'};
  assert.equal(context.matchPreservedSubtitleTrack([exact,{url:'other',label:'한국어',language:'ko'}],wanted),exact,
    'an unchanged track URL remains authoritative even when labels collide');
  const unique={url:'https://new.invalid/track.vtt',label:'한국어',language:'ko'};
  assert.equal(context.matchPreservedSubtitleTrack([unique],wanted),unique,
    'a unique label/language pair can bridge a server-specific URL change');
  assert.equal(context.matchPreservedSubtitleTrack([
    unique,{url:'https://new.invalid/other.vtt',label:'한국어',language:'ko'}
  ],wanted),null,'duplicate Korean labels are ambiguous without a stable URL');
  assert.equal(context.matchPreservedSubtitleTrack([
    {url:'https://new.invalid/unknown-language.vtt',label:'한국어 전체',language:''}
  ],{url:'old',label:'한국어 전체',language:''})?.label,'한국어 전체',
    'a unique label still matches when the provider omits language metadata');
  const branchStart=appSource.indexOf('}else if(context.preservedSubtitleTrack){');
  const branchEnd=appSource.indexOf('\n    }else ensureSubtitle(stream,searchTitle,episode);',branchStart);
  assert.ok(branchStart>=0&&branchEnd>branchStart,'Missing preserved track restoration branch');
  const branch=appSource.slice(branchStart,branchEnd);
  assert.match(branch,/matchPreservedSubtitleTrack\(tracks,wanted\)/);
  assert.match(branch,/다른 자막을 자동으로 고르지 않았어요/);
  assert.doesNotMatch(branch,/ensureSubtitle\(/,'an ambiguous manual choice cannot trigger automatic replacement');
});

test('provider server filtering rejects unknown kinds, exclusions, and malformed labels', () => {
  const servers = [
    { label: 'SUB A', kind: 'sub' }, { label: 'RAW A', kind: 'raw' },
    { label: 'Soft A', kind: 'soft' }, { label: 'Dub A', kind: 'dub' },
    { label: 'Other', kind: 'unsupported' }, { label: '', kind: 'sub' }, { label: 'SUB A', kind: 'sub' }
  ];
  assert.deepEqual(failover.filterProviderServers(servers, { excludeVideoServers: ['SUB A'] }), servers.slice(1, 4));
  assert.deepEqual(failover.filterProviderServers(servers, { onlyServerKind: 'raw' }), [servers[1]]);
});

test('automatic candidates stay on the current provider server kind and respect the two-switch cap', () => {
  const servers = [
    { label: 'SUB A', kind: 'sub' }, { label: 'RAW A', kind: 'raw' },
    { label: 'SUB B', kind: 'sub' }, { label: 'SUB C', kind: 'sub' },
    { label: 'SUB D', kind: 'sub' }
  ];
  const plan = failover.createPlan({ provider: 'animenosub', servers, currentServer: 'SUB A' });
  assert.deepEqual(plan.candidates, ['SUB B', 'SUB C']);
  assert.equal(plan.kind, 'sub');
  assert.deepEqual(failover.createPlan({ provider: 'reanime', servers, currentServer: 'SUB A' }).candidates, ['SUB B', 'SUB C']);
  assert.equal(failover.createPlan({ provider: 'animenosub', servers, currentServer: 'SUB A', attemptCount: 1 }).candidates.length, 1);
  assert.equal(failover.createPlan({ provider: 'animenosub', servers, currentServer: 'SUB A', attemptCount: 2 }), null);
});

test('failed, offline, unknown-provider, and incompatible candidates are not retried', () => {
  const servers = [{ label: 'RAW A', kind: 'raw' }, { label: 'RAW B', kind: 'raw' }, { label: 'SUB A', kind: 'sub' }];
  assert.deepEqual(failover.createPlan({ provider: 'miruro', servers, currentServer: 'RAW A', failedVideoServers: ['RAW B'] }), null);
  assert.equal(failover.createPlan({ provider: 'linkkf', servers, currentServer: 'RAW A' }), null);
  assert.equal(failover.createPlan({ provider: 'miruro', servers, currentServer: 'RAW A', offline: true }), null);
  assert.equal(failover.createPlan({ provider: 'miruro', servers, currentServer: 'missing' }), null);
});

test('Miruro stall tracking waits for 15 seconds and resets on progress or inactive playback', () => {
  const tracker=failover.createMiruroStallTracker(),context={episode:{provider:'miruro'}},video={currentTime:12,readyState:2,paused:false,seeking:false,ended:false};
  assert.equal(tracker.tick({context,video,active:true,now:1000}),false);
  assert.equal(tracker.tick({context,video,active:true,now:15999}),false);
  assert.equal(tracker.tick({context,video,active:true,now:16000}),true);
  assert.equal(tracker.tick({context,video,active:true,now:30999}),false);
  video.currentTime=12.2;
  assert.equal(tracker.tick({context,video,active:true,now:31000}),false,'progress starts a fresh stall window');
  assert.equal(tracker.tick({context,video,active:true,now:45999}),false);
  video.paused=true;
  assert.equal(tracker.tick({context,video,active:true,now:46000}),false,'a pause resets rather than recovers');
  video.paused=false;
  assert.equal(tracker.tick({context,video,active:true,now:61000}),false,'resume establishes a new baseline');
  assert.equal(tracker.tick({context,video,active:true,now:76000}),true);
});

test('Miruro stall recovery reuses the bounded same-kind server failover and resume point', () => {
  assert.match(playerSource,/createMiruroStallTracker\(\)/);
  assert.match(playerSource,/startAutomaticVideoServerFallback\(hlsPlayer,\s*video\)/);
  assert.match(appSource,/videoServers:Array\.isArray\(stream\.servers\)[\s\S]*videoServer:stream\.server/);
  const calls=[],instance={},video={currentTime:123.5};
  const context=vm.createContext({window:{LilacPlayerFailover:failover},hlsPlayer:instance,
    currentPlaybackContext:{episode:{provider:'miruro',number:4},videoServers:[{label:'SOFT A',kind:'soft'},{label:'SOFT B',kind:'soft'},{label:'SOFT C',kind:'soft'}],videoServer:'SOFT A',subtitleTracks:[]},
    currentSubtitle:null,playbackDuration:()=>600,$:()=>({value:'테스트 작품'}),resolveIntoPlayer:(...args)=>calls.push(args)});
  installEpisodeTitleHelpers(context);
  vm.runInContext(appFunction('startAutomaticVideoServerFallback','bindHlsPlayerEvents'),context);
  assert.equal(context.startAutomaticVideoServerFallback(instance,video),true);
  assert.equal(calls.length,1);
  assert.equal(calls[0][2].serverOverride,'SOFT B');
  assert.equal(calls[0][2].resumeSeconds,123.5);
  assert.deepEqual(calls[0][2].excludeVideoServers,['SOFT A']);
});

test('saved and explicitly selected provider servers take precedence over automatic audio selection', async () => {
  const saved = new Map([['miruroServer', 'RAW saved']]);
  let savedSubtitleReads = 0;
  const requests = [];
  const context = vm.createContext({
    window: { lilac: { savedSubtitles: async () => { savedSubtitleReads++; return []; } } },
    localStorage: { getItem: key => saved.get(key) || null, setItem: (key, value) => saved.set(key, value) },
    videoServerKey: provider => `${provider}Server`,
    koreanShows: () => [],
    episodeRef: episode => episode.key
  });
  vm.runInContext(appFunction('resolveWithVideoServer', 'recordPlayerFailure'), context);

  const episode = { key: 'miruro-episode-1', provider: 'miruro' };
  const anime = { id: 'work-1', provider: 'miruro' };
  const savedChoice = await context.resolveWithVideoServer(episode, Promise.resolve(null), anime, {}, async request => {
    requests.push(request);
    return { server: request.server };
  });
  assert.equal(savedChoice.server, 'RAW saved');
  assert.equal(requests[0].server, 'RAW saved');
  assert.equal(savedSubtitleReads, 0, 'saved server selection bypasses automatic subtitle-based choice');

  const explicitChoice = await context.resolveWithVideoServer(episode, Promise.resolve(null), anime,
    { serverOverride: 'SUB explicit', onlyServerKind: 'sub', serverOnly: true }, async request => {
      requests.push(request);
      return { server: request.server };
    });
  assert.equal(explicitChoice.server, 'SUB explicit');
  assert.equal(requests[1].server, 'SUB explicit');
  assert.equal(requests[1].onlyServerKind, 'sub');
  assert.equal(requests[1].serverOnly, true);
  assert.equal(savedSubtitleReads, 0, 'explicit server selection bypasses automatic subtitle-based choice');
});

test('manual video-server changes preserve playback state, applied subtitle, and selected source track', async () => {
  const calls = [], storage = new Map(), video = { currentTime: 123.5, paused: true };
  const selectedTrack = { url: 'https://old.invalid/track.vtt', label: '한국어 Full', language: 'ko' };
  const subtitle = { src: 'file:///cached/selected.vtt', label: 'Re:Anime 한국어 Full 자막', path: 'C:/cached/selected.vtt',
    assUrl: 'file:///cached/selected.ass', assPath: 'C:/cached/selected.ass', fonts: [{ path: 'C:/cached/font.ttf' }], source: 'reanime', saved: true,
    from: null, fromName: '' };
  const fields = { '#video': video, '#skipTitle': { value: '테스트 작품' }, '#skipEpisode': { value: '4' } };
  const context = vm.createContext({
    currentPlaybackContext: { episode: { provider: 'miruro', number: 4 }, subtitleTitle: '테스트 작품', videoServer: 'SOFT A',
      videoServers: [{ label: 'SOFT A', kind: 'soft' }, { label: 'SOFT B', kind: 'soft' }],
      subtitleTracks: [selectedTrack], selectedSubtitleTrack: selectedTrack.url },
    currentSubtitle: subtitle,
    $: selector => fields[selector],
    localStorage: { setItem: (key, value) => storage.set(key, value), removeItem: key => storage.delete(key) },
    videoServerKey: provider => `${provider}Server`,
    playbackDuration: () => 600,
    episodeTitle: () => '4화',
    renderVideoServers() {},
    window: { lilac: { providerResolve: async episode => episode } },
    resolveIntoPlayer: (...args) => calls.push(args)
  });
  const start = playerSource.indexOf('function selectVideoServer(');
  const end = playerSource.indexOf('// Miruro can return', start);
  assert.ok(start >= 0 && end > start, 'Missing manual video-server selection handler');
  vm.runInContext(playerSource.slice(start, end), context);

  context.selectVideoServer('SOFT B');

  assert.equal(storage.get('miruroServer'), 'SOFT B');
  assert.equal(calls.length, 1);
  const next = calls[0][2];
  assert.equal(next.preservedSubtitle.src, subtitle.src, 'the exact active subtitle file survives the switch');
  assert.equal(next.preservedSubtitle.path, subtitle.path);
  assert.equal(next.preservedSubtitle.assUrl, subtitle.assUrl, 'ASS resources survive the switch');
  assert.equal(next.preservedSubtitle.fonts[0].path, subtitle.fonts[0].path);
  assert.equal(next.preservedSubtitleTrack.url, selectedTrack.url, 'the selected source-track identity is carried for the new server');
  assert.equal(next.preservedSubtitleTrack.label, selectedTrack.label);
  assert.equal(next.resumeSeconds, 123.5, 'manual changes carry the exact playhead, not only an estimated duration percentage');
  assert.equal(next.resumeProgress, 123.5 / 600 * 100);
  assert.equal(next.startPaused, true, 'a manually paused stream remains paused while the replacement server resolves');
  assert.equal((await calls[0][0]()).server, 'SOFT B');

  calls.length = 0;
  video.paused = false;
  context.currentPlaybackContext.videoServer = 'SOFT B';
  context.currentSubtitle = { src: 'file:///user/manual.vtt', label: '사용자 자막', path: 'C:/user/manual.vtt', source: 'user' };
  context.selectVideoServer('');
  assert.equal(storage.has('miruroServer'), false, 'returning to automatic removes the saved server override');
  assert.equal(calls[0][2].preservedSubtitle.src, 'file:///user/manual.vtt');
  assert.equal(calls[0][2].preservedSubtitleTrack, undefined, 'a stale provider track is not shown selected over a manual subtitle file');
  assert.equal(calls[0][2].selectedSubtitleTrack, undefined);
  assert.equal(calls[0][2].tracksPromise, undefined, 'the previous server track request is not reused');
  assert.equal(calls[0][2].tracksLoading, undefined, 'a stale loading flag does not block new-server track discovery');
  assert.equal(calls[0][2].subtitleTracksPromise, undefined);
  assert.equal(calls[0][2].startPaused, false, 'a playing stream remains eligible to resume after the replacement server resolves');
});

test('HLS manifest parsing honors an explicit paused state during manual server replacement', () => {
  const handlers = new Map(), status = { textContent: '' }, video = { paused: false, pauseCount: 0, playCount: 0,
    pause() { this.paused = true; this.pauseCount++; }, play() { this.paused = false; this.playCount++; return Promise.resolve(); } };
  const instance = { on: (event, handler) => handlers.set(event, handler), config: {}, levels: [] };
  const context = vm.createContext({ Hls: { Events: { LEVEL_LOADED: 'level', MANIFEST_PARSED: 'manifest', LEVEL_SWITCHED: 'switch', FRAG_BUFFERED: 'fragment', ERROR: 'error' },
      ErrorTypes: { NETWORK_ERROR: 'network', MEDIA_ERROR: 'media' } }, hlsPlayer: instance,
    applyDefaultQuality() {}, renderQualityChoices() {}, scheduleOpEdAnalysis() {},
    $: selector => selector === '#downloadStatus' ? status : { value: '' } });
  vm.runInContext(appFunction('bindHlsPlayerEvents', 'play'), context);
  context.bindHlsPlayerEvents(instance, video, true);
  handlers.get('manifest')();
  assert.equal(video.paused, true);
  assert.equal(video.playCount, 0, 'manifest readiness must not auto-resume a manually paused replacement');
  assert.match(status.textContent, /일시정지를 유지/);

  const playingInstance = { ...instance, on: (event, handler) => handlers.set(`playing-${event}`, handler) };
  context.hlsPlayer = playingInstance;
  context.bindHlsPlayerEvents(playingInstance, video, false);
  handlers.get('playing-manifest')();
  assert.equal(video.playCount, 1, 'ordinary playback and a previously playing server still auto-start');
});

test('player seek controls share a clamped setting with the settings page', () => {
  const start=playerSource.indexOf('function setSeekSeconds('),end=playerSource.indexOf('\n$$(',start);
  assert.ok(start>=0&&end>start,'missing setSeekSeconds helper');
  const values=new Map(),inputs={'#seekSeconds':{value:''}};let syncs=0;
  const context=vm.createContext({localStorage:{setItem:(key,value)=>values.set(key,value)},$:selector=>inputs[selector]||null,
    syncPlayerSettingsUI:()=>{syncs++}});
  vm.runInContext(playerSource.slice(start,end),context);
  context.setSeekSeconds('200');
  assert.equal(values.get('seekSeconds'),'120');
  assert.equal(inputs['#seekSeconds'].value,'120');
  context.setSeekSeconds('-5');
  assert.equal(values.get('seekSeconds'),'1');
  assert.equal(syncs,2);
  assert.match(indexSource,/id="psSeekSteps"/);
  assert.match(indexSource,/id="psSeekSeconds"/);
});

test('resolution failures advance through at most two exact server picks and carry exact resume time', () => {
  const context = { episode: { provider: 'miruro', number: 4 }, videoServer: 'SOFT A', selectedSubtitleTrack: 'track-url' };
  const plan = failover.createPlan({ provider: 'miruro', servers: [
    { label: 'SOFT A', kind: 'soft' }, { label: 'SOFT B', kind: 'soft' }, { label: 'SOFT C', kind: 'soft' }, { label: 'SOFT D', kind: 'soft' }
  ], currentServer: context.videoServer });
  const first = failover.begin(context, plan, { resumeSeconds: 321.75, resumeProgress: 42.9 });
  assert.equal(first.serverOverride, 'SOFT B');
  assert.equal(first.serverOnly, true);
  assert.equal(first.resumeSeconds, 321.75);
  assert.equal(first.resumeProgress, 42.9);
  assert.equal(first.resumeMode, 'continue');
  assert.equal(first.selectedSubtitleTrack, 'track-url');
  const second = failover.advance(first);
  assert.equal(second.serverOverride, 'SOFT C');
  assert.deepEqual(second.excludeVideoServers, ['SOFT A', 'SOFT B']);
  assert.equal(failover.advance(second), null);
});

test('main resolver and renderer are wired to the failover policy and exact seek restoration', () => {
  assert.match(mainSource, /require\('\.\.\/src\/player-failover\.js'\)/);
  assert.match(mainSource, /filterProviderServers\(allServers,episode\)/);
  assert.match(mainSource, /if\(episode\.serverOnly\)/);
  assert.match(appSource, /startAutomaticVideoServerFallback\(instance,video\)/);
  assert.match(appSource, /pendingResumeSeconds/);
  assert.match(appSource, /preservedSubtitle/);
  assert.match(indexSource, /player-failover\.js[\s\S]*app\.js/);
});

test('the HLS fallback captures the current second and applied subtitle without changing saved preferences', () => {
  const calls=[],video={currentTime:123.5},instance={};
  const subtitle={src:'file:///cached/chosen.vtt',label:'선택 자막',path:'C:/cached/chosen.vtt',assUrl:null,fonts:[],source:'user'};
  const playback={episode:{provider:'animenosub',name:'4',number:4},videoServers:[
    {label:'SUB A',kind:'sub'},{label:'SUB B',kind:'sub'},{label:'SUB C',kind:'sub'}
  ],videoServer:'SUB A',subtitleTitle:'테스트 작품',subtitleTracks:[{url:'track-url',label:'선택 트랙',language:'ko'}],selectedSubtitleTrack:'track-url'};
  const context=vm.createContext({window:{LilacPlayerFailover:failover},hlsPlayer:instance,currentPlaybackContext:playback,currentSubtitle:subtitle,
    playbackDuration:()=>600,$:()=>({value:'테스트 작품'}),resolveIntoPlayer:(...args)=>calls.push(args)});
  installEpisodeTitleHelpers(context);
  vm.runInContext(appFunction('startAutomaticVideoServerFallback','bindHlsPlayerEvents'),context);
  assert.equal(context.startAutomaticVideoServerFallback(instance,video),true);
  assert.equal(calls.length,1);
  const next=calls[0][2];
  assert.equal(next.serverOverride,'SUB B');
  assert.equal(next.resumeSeconds,123.5);
  assert.ok(Math.abs(next.resumeProgress-(123.5/600*100))<1e-9);
  assert.equal(next.preservedSubtitle.src,subtitle.src);
  assert.equal(next.preservedSubtitleTrack.url,'track-url');
  assert.deepEqual(next.excludeVideoServers,['SUB A']);
});

test('pending fallback restoration seeks to exact seconds before falling back to percentage resume', () => {
  const video={currentTime:0},context=vm.createContext({pendingProviderResume:null,pendingResumeSeconds:123.5,pendingResumeProgress:40,
    playbackDuration:()=>600,$:()=>video});
  vm.runInContext(appFunction('applyPendingResume','showPlayerControls'),context);
  assert.equal(context.applyPendingResume(),true);
  assert.equal(video.currentTime,123.5);
  assert.equal(context.pendingResumeSeconds,null);
  assert.equal(context.pendingResumeProgress,0);
});

test('renderer resolve, exhausted HLS recovery, exact alternate resolve, and subtitle restoration compose end to end', async () => {
  const providerCalls=[],streamApplications=[],subtitleApplications=[],storageWrites=[];
  const video={currentTime:0,duration:600,paused:true};
  const streamServers=[{label:'HD-1',kind:'soft'},{label:'HD-2',kind:'soft'}];
  const koreanTrack={url:'https://fixture.invalid/ko.vtt',label:'한국어',language:'ko'};
  const switchedKoreanTrack={...koreanTrack,url:'https://fixture.invalid/ko-server-2.vtt'};
  const streams={
    first:{url:'https://fixture.invalid/first.m3u8',servers:streamServers,server:'HD-1',subtitleTracks:[koreanTrack]},
    second:{url:'https://fixture.invalid/second.m3u8',servers:streamServers,server:'HD-2',subtitleTracks:[switchedKoreanTrack]}
  };
  class FakeHls {
    static Events={MANIFEST_PARSED:'manifest',LEVEL_SWITCHED:'level',FRAG_BUFFERED:'buffered',FRAG_CHANGED:'changed',ERROR:'error'};
    static ErrorDetails={FRAG_PARSING_ERROR:'parse'};
    static ErrorTypes={NETWORK_ERROR:'network',MEDIA_ERROR:'media'};
    constructor(){this.handlers=new Map();this.levels=[];this.startLoadCount=0;this.destroyed=false}
    on(event,handler){this.handlers.set(event,handler)}
    emit(event,data){this.handlers.get(event)?.(event,data)}
    startLoad(){this.startLoadCount++}
    recoverMediaError(){}
    swapAudioCodec(){}
    destroy(){this.destroyed=true}
  }
  const ui={textContent:'',value:'통합 테스트 작품'};
  const context=vm.createContext({
    window:{LilacPlayerFailover:failover,lilac:{
      providerResolve:async episode=>{providerCalls.push({...episode});return episode.server==='HD-2'?streams.second:streams.first},
      useEpisodeStream:async(episode,stream)=>{streamApplications.push({episode,stream});return true}
    }},
    trackProviderPlaybackAttempt:()=>{},
    Hls:FakeHls,playbackRequestId:0,currentPlaybackContext:{},hlsPlayer:null,currentSubtitle:null,pendingProviderResume:null,pendingResumeProgress:0,pendingResumeSeconds:null,
    subtitleSelectionRequestId:0,playerFailureHistory:[],video,preparedStreams:new Map(),preparedNext:'',playbackDuration:()=>600,
    $:selector=>selector==='#video'?video:ui,onlineSubtitleFor:()=>Promise.resolve(null),episodeRef:episode=>episode.url,jobByRef:()=>null,downloadedSeries:()=>[],
    renderVideoServers:()=>{},renderSubtitleTracks:()=>{},loadMissingSubtitleTracks:()=>{},ensureSubtitle:async()=>false,
    attachSubtitle:(src,label,options)=>{subtitleApplications.push({src,label,options});context.currentSubtitle={src,label,...options}},
    showPlayerFailure:()=>{throw new Error('unexpected player failure')},toast:()=>{throw new Error('unexpected failure toast')},
    cancelPendingPlaybackLookups(){context.playbackRequestId++},
    showPendingPlayer(name,playback){context.cancelPendingPlaybackLookups();if(context.hlsPlayer){context.hlsPlayer.destroy();context.hlsPlayer=null}video.currentTime=0;context.currentSubtitle=null;context.currentPlaybackContext={...playback,resolving:true};return ++context.playbackRequestId},
    play(url,name,playback){context.playbackRequestId++;context.currentPlaybackContext={...playback,currentUrl:url};context.pendingResumeSeconds=Number(playback.resumeSeconds)>0?Number(playback.resumeSeconds):null;context.pendingResumeProgress=Number(playback.resumeProgress)||0;context.applyPendingResume();const instance=new FakeHls();context.hlsPlayer=instance;context.bindHlsPlayerEvents(instance,video)},
    localStorage:{getItem:()=>null,setItem:(key,value)=>storageWrites.push([key,value])},
    applyDefaultQuality(){},renderQualityChoices(){},scheduleOpEdAnalysis(){},playerSettingsOpen:()=>false
  });
  vm.runInContext([
    appFunction('playbackHttpStatus','trackProviderPlaybackAttempt'),
    appFunction('episodeNumberOf','episodeDisplayTitle'),
    appFunction('episodeDisplayTitle','episodeTitle'),
    appFunction('episodeTitle','jobByRef'),
    appSource.slice(appSource.indexOf('function matchPreservedSubtitleTrack('), appSource.indexOf('\nasync function resolveIntoPlayer(')),
    appFunction('resolveIntoPlayer','startAutomaticVideoServerFallback'),
    appFunction('startAutomaticVideoServerFallback','bindHlsPlayerEvents'),
    appFunction('bindHlsPlayerEvents','play'),
    appFunction('applyPendingResume','showPlayerControls')
  ].join('\n'),context);
  const resolve= context.resolveIntoPlayer,pending=[];
  context.resolveIntoPlayer=(...args)=>{const promise=resolve(...args);pending.push(promise);return promise};
  const episode={provider:'reanime',name:'1',number:1,url:'https://fixture.invalid/episode'};
  await context.resolveIntoPlayer(()=>context.window.lilac.providerResolve(episode),'통합 테스트 작품 · 1화',
    {episode,subtitleTitle:'통합 테스트 작품',selectedSubtitleTrack:koreanTrack.url},'통합 테스트 작품',1);
  const firstPlayer=context.hlsPlayer;
  context.currentSubtitle={src:'file:///fixture/chosen-ko.vtt',label:'선택한 한국어 자막',path:'C:/fixture/chosen-ko.vtt',source:'reanime'};
  video.currentTime=120.25;
  for(let attempt=0;attempt<4;attempt++)firstPlayer.emit(FakeHls.Events.ERROR,{fatal:true,type:FakeHls.ErrorTypes.NETWORK_ERROR,details:`network-${attempt}`});
  assert.equal(firstPlayer.startLoadCount,3);
  assert.equal(pending.length,2);
  await pending[1];
  assert.equal(providerCalls.length,2);
  assert.equal(providerCalls[1].server,'HD-2');
  assert.equal(providerCalls[1].serverOnly,true);
  assert.deepEqual(providerCalls[1].excludeVideoServers,['HD-1']);
  assert.equal(streamApplications.length,2,'the selected stream and exact fallback stream both pass the official stream-selection boundary');
  assert.equal(streamApplications[0].stream.url,streams.first.url);
  assert.equal(streamApplications[1].stream.url,streams.second.url);
  assert.equal(context.currentPlaybackContext.videoServer,'HD-2');
  assert.equal(context.currentPlaybackContext.resumeSeconds,120.25);
  assert.equal(video.currentTime,120.25);
  assert.equal(context.pendingResumeSeconds,null);
  assert.equal(context.currentSubtitle.src,'file:///fixture/chosen-ko.vtt');
  assert.equal(context.currentPlaybackContext.selectedSubtitleTrack,switchedKoreanTrack.url,
    'a unique label/language match updates the selected chip when the server uses a different track URL');
  assert.deepEqual(subtitleApplications.map(item=>item.src),['file:///fixture/chosen-ko.vtt']);
  assert.deepEqual(storageWrites,[]);
});
