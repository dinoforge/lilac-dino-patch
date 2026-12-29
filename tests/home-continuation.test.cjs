const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'src/index.html'), 'utf8');
const app = fs.readFileSync(path.join(root, 'src/app.js'), 'utf8').replace(/\r\n/g, '\n');
const css = fs.readFileSync(path.join(root, 'src/ott.css'), 'utf8');

test('continue watching is the compact first home rail, ahead of hero and discovery rows', () => {
  const home = html.slice(html.indexOf('<section id="homeView"'), html.indexOf('<section id="searchView"'));
  const continueAt = home.indexOf('id="continueSection"');
  const heroAt = home.indexOf('id="hero"');
  const latestAt = home.indexOf('id="latestEpisodeSection"');
  const scheduleAt = home.indexOf('id="scheduleSection"');
  assert.ok(continueAt >= 0 && continueAt < heroAt && heroAt < latestAt && latestAt < scheduleAt);
  assert.match(home, /<div id="scheduleSection" class="content-section weekly-schedule hidden"/, 'the official weekly schedule has a visible home section');
  assert.match(home, /id="scheduleTabs" role="tablist"/);
  assert.match(home, /id="scheduleRail" class="schedule-grid"/);
  assert.match(html, /weekly-schedule\.css/, 'the official weekly schedule styles are loaded');
  assert.ok(app.includes('hasContinue=latest.length>0;'));
  assert.ok(app.includes("classList.toggle('has-continue',hasContinue)"));
  assert.match(css, /#homeView\.has-continue\{padding-top:calc\(var\(--ott-head\) \+ 12px\)\}/);
  assert.match(css, /#homeView #continueSection \.continue-card\{display:flex;flex:0 0 clamp\(160px,15vw,210px\);min-width:0;flex-direction:column/);
  assert.match(css, /#homeView #continueSection \.continue-card:focus-visible\{outline:2px solid var\(--lilac\)/);
});

test('continue history renders before awaiting the downloads IPC during startup', () => {
  const initAt = app.indexOf('async function init(){');
  const historyAt = app.indexOf('sanitizeExpiredProxyHistory(state.history)', initAt);
  const continueAt = app.indexOf('renderContinue(); renderLibrary();', initAt);
  const downloadsAt = app.indexOf('state.downloads=await window.lilac.downloads()', initAt);
  assert.ok(initAt >= 0 && historyAt > initAt && continueAt > historyAt && downloadsAt > continueAt);
  assert.match(app, /if\(sanitizedHistory\.changed\)store\.set\('history',state\.history\)/);
  assert.match(app, /async function playHistoryItem\(item\)\{if\(!item\?\.episode&&!item\?\.src\)/);
});

const sanitizerStart = app.indexOf('function sanitizeExpiredProxyHistory(');
const sanitizerEnd = app.indexOf('\n\nasync function init()', sanitizerStart);
assert.ok(sanitizerStart >= 0 && sanitizerEnd > sanitizerStart, 'Missing expired playback URL sanitizer');
const sanitizerSource = app.slice(sanitizerStart, sanitizerEnd);
function sanitizeHistory(items) {
  const context = vm.createContext({});
  vm.runInContext(sanitizerSource, context);
  return JSON.parse(JSON.stringify(context.sanitizeExpiredProxyHistory(items)));
}

test('startup removes expired loopback media URLs without deleting watch history', () => {
  const episodeRecord = {
    key: 'reanime:https://reanime.to/watch/test?ep=1',
    src: 'http://127.0.0.1:41234/__flix/session-one/master.m3u8',
    name: '작품 · 1화', subtitleTitle: '작품', progress: 38, updated: 100,
    episode: { provider: 'reanime', number: 1, url: 'https://reanime.to/watch/test?ep=1' },
    anime: { provider: 'reanime', id: 'test', title: '작품' }
  };
  const legacyRecord = {
    src: 'http://127.0.0.1:8765/__flix/session-two/master.m3u8',
    name: '직접 재생 · 1화', subtitleTitle: '직접 재생', progress: 12, updated: 200, episode: null
  };
  const directRecord = { key: 'direct:one', src: 'https://media.example.test/video.mp4', name: '일반 영상', progress: 5 };
  const result = sanitizeHistory([episodeRecord, legacyRecord, directRecord]);

  assert.equal(result.changed, true);
  assert.equal(result.items.length, 3);
  assert.deepEqual(result.items[0], { ...episodeRecord, src: '' });
  assert.deepEqual(result.items[1], { ...legacyRecord, key: 'expired-flix:session-two', src: '', playbackSourceExpired: true });
  assert.deepEqual(result.items[2], directRecord);
  assert.equal(result.items[0].episode.url, episodeRecord.episode.url, 'provider episode identity remains available for re-resolution');
});

test('expired history URLs are migrated once and unplayable legacy entries stay out of continue watching', () => {
  const first = sanitizeHistory([{ src: 'http://127.0.0.1:9000/__flix/legacy-id/master.m3u8', name: '이전 영상', progress: 40 }]);
  const second = sanitizeHistory(first.items);
  assert.equal(first.changed, true);
  assert.equal(second.changed, false);
  assert.deepEqual(second.items, first.items);

  const start = app.indexOf('function latestHistoryByAnime('), end = app.indexOf('\nfunction renderContinue()', start);
  assert.ok(start >= 0 && end > start, 'Missing continue-history selector');
  const context = vm.createContext({});
  vm.runInContext(app.slice(start, end), context);
  const visible = JSON.parse(JSON.stringify(context.latestHistoryByAnime([
    { key: 'expired-flix:legacy-id', name: '이전 영상', src: '', episode: null },
    { key: 'reanime:one', name: '작품 · 1화', episode: { provider: 'reanime' } },
    { key: 'direct:two', name: '직접 영상', src: 'https://media.example.test/video.mp4' }
  ])));
  assert.equal(visible.length, 2);
  assert.ok(visible.every(item => item.episode || item.src));
});

test('continue cards choose the latest episode without merging source-local IDs or ambiguous titles', () => {
  const start=app.indexOf('function latestHistoryByAnime('),end=app.indexOf('\ninit();',start);
  assert.ok(start>=0&&end>start,'Missing continue-history selector and card renderer');
  const context=vm.createContext({});
  vm.runInContext(app.slice(start,end),context);
  const records=[
    {key:'work-old',updated:10,progress:40,episode:{number:2},anime:{provider:'reanime',id:'series',anilistId:10,malId:20,season:'FALL',year:2021,type:'TV'}},
    {key:'work-new',updated:30,progress:62,episode:{number:4},anime:{provider:'reanime',id:'series',anilistId:10,malId:20,season:'FALL',year:2021,type:'TV'}},
    {key:'same-local-reanime',updated:20,episode:{number:1},anime:{provider:'reanime',id:'same',mal_id:'reanime:same',title:'같은 제목'}},
    {key:'same-local-miruro',updated:19,episode:{number:1},anime:{provider:'miruro',id:'same',mal_id:'miruro:same',title:'같은 제목'}},
    {key:'same-title-one',updated:18,episode:{number:1},anime:{provider:'reanime',title:'동명 작품'}},
    {key:'same-title-two',updated:17,episode:{number:2},anime:{provider:'reanime',title:'동명 작품'}},
    {key:'season-fall',updated:16,episode:{number:1},anime:{anilistId:30,malId:40,season:'FALL',year:2021,type:'TV'}},
    {key:'season-spring',updated:15,episode:{number:1},anime:{anilistId:30,malId:40,season:'SPRING',year:2021,type:'TV'}},
    {key:'conflict-one',updated:14,episode:{number:1},anime:{anilistId:50,malId:60,season:'FALL',year:2021,type:'TV'}},
    {key:'conflict-two',updated:13,episode:{number:2},anime:{anilistId:50,malId:61,season:'FALL',year:2021,type:'TV'}}
  ];
  const before=JSON.stringify(records),visible=JSON.parse(JSON.stringify(context.latestHistoryByAnime(records)));
  assert.equal(visible.length,9);
  assert.equal(visible[0].key,'work-new','the most recently saved episode represents a stable work');
  assert.ok(visible.some(item=>item.key==='same-local-reanime'));
  assert.ok(visible.some(item=>item.key==='same-local-miruro'),'provider-local IDs never merge across sources');
  assert.ok(visible.some(item=>item.key==='same-title-one')&&visible.some(item=>item.key==='same-title-two'),
    'title-only matches stay separate');
  assert.ok(visible.some(item=>item.key==='season-fall')&&visible.some(item=>item.key==='season-spring'),
    'season differences stay separate');
  assert.ok(visible.some(item=>item.key==='conflict-one')&&visible.some(item=>item.key==='conflict-two'),
    'conflicting external identities stay separate');
  assert.equal(JSON.stringify(records),before,'display grouping does not mutate stored history');
});

test('continue identity aliases merge only when partial IDs point to one unambiguous work', () => {
  const start=app.indexOf('function latestHistoryByAnime('),end=app.indexOf('\nfunction renderContinue()',start);
  const context=vm.createContext({});
  vm.runInContext(app.slice(start,end),context);
  const linked=context.latestHistoryByAnime([
    {key:'partial-id',updated:20,episode:{number:4},anime:{anilistId:701,title:'작품'}},
    {key:'complete-id',updated:10,episode:{number:3},anime:{anilistId:701,malId:801,title:'작품'}}
  ]);
  assert.equal(linked.length,1,'one matching external ID can complete a partial snapshot');
  assert.equal(linked[0].key,'partial-id','the most recent episode remains the resume target');

  const direct=context.latestHistoryByAnime([
    {key:'direct-old',src:'https://media.example.test/movie.mp4',updated:10,progress:20},
    {key:'direct-new',src:'https://media.example.test/movie.mp4',updated:20,progress:35}
  ]);
  assert.equal(direct.length,1,'identical direct-media records still share one continue card');
  assert.equal(direct[0].key,'direct-new');

  const ambiguous=context.latestHistoryByAnime([
    {key:'alias-a',updated:10,episode:{number:1},anime:{anilistId:702,malId:802}},
    {key:'alias-b',updated:11,episode:{number:1},anime:{anilistId:702,malId:803}},
    {key:'incomplete',updated:12,episode:{number:2},anime:{anilistId:702}}
  ]);
  assert.equal(ambiguous.length,3,'a partial identity matching conflicting catalog links stays separate');
});

test('continue cards expose keyboard activation, descriptive labels, and progress text', () => {
  const start=app.indexOf('function latestHistoryByAnime('),end=app.indexOf('\ninit();',start);
  const cards=[],plays=[];
  const fakeElement=()=>({dataset:{},attributes:{},setAttribute(name,value){this.attributes[name]=String(value)}});
  const section={classList:{toggle(){}}},home={classList:{toggle(){}}},rail={replaceChildren(...items){cards.push(...items)}};
  const context=vm.createContext({
    state:{history:[{key:'resume-one',updated:1,progress:25,episode:{number:3},name:'작품 · 3화',anime:{provider:'reanime',id:'work-3',title:'긴 작품 제목'}}]},
    document:{createElement:fakeElement},
    $:selector=>selector==='#continueSection'?section:selector==='#continueRail'?rail:home,
    historyImage:()=>'',storedTitle:item=>item.anime.title,titleAttr:()=>'',originalTitleMarkup:()=>'',escapeHtml:String,
    playHistoryItem:item=>plays.push(item.key)
  });
  vm.runInContext(app.slice(start,end),context);
  context.renderContinue();
  assert.equal(cards.length,1);
  const card=cards[0];
  assert.equal(card.attributes.role,'button');
  assert.equal(card.tabIndex,0);
  assert.match(card.attributes['aria-label'],/긴 작품 제목 · EP\.3 · 25% 시청/);
  assert.match(card.innerHTML,/EP\.3 · 25%/);
  card.onkeydown({key:' ',repeat:false,preventDefault(){this.prevented=true}});
  assert.deepEqual(plays,['resume-one']);
});
