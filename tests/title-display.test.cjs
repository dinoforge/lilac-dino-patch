const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const titleDisplay = require('../src/title-display.js');

const app = fs.readFileSync(path.join(__dirname, '../src/app.js'), 'utf8');
const parityCss = fs.readFileSync(path.join(__dirname, '../src/parity-port.css'), 'utf8');
const html = fs.readFileSync(path.join(__dirname, '../src/index.html'), 'utf8');
const main = fs.readFileSync(path.join(__dirname, '../electron/main.cjs'), 'utf8');

test('uses a Korean source title or translation as the primary title', () => {
  assert.equal(titleDisplay.primaryTitle({ title: '薬屋のひとりごと', title_japanese: '薬屋のひとりごと' }, '약사의 혼잣말'), '약사의 혼잣말');
  assert.equal(titleDisplay.primaryTitle({ title: '한국어 원제', title_english: 'English title' }), '한국어 원제');
  assert.equal(titleDisplay.primaryTitle({ title: 'English title', title_korean: '공급원 한국어 제목' }, '캐시 제목'), '공급원 한국어 제목');
  assert.equal(titleDisplay.primaryTitle({ title: 'English title', title_japanese: '日本語の題名' }, '저장된 한국어 제목'), '저장된 한국어 제목');
});

test('falls back to the original title when no Korean title is known', () => {
  assert.equal(titleDisplay.primaryTitle({ title: 'English title', title_english: 'English title', title_japanese: '日本語の題名' }), '日本語の題名');
  assert.equal(titleDisplay.primaryTitle({ title: 'English title' }), 'English title');
});

test('shows a distinct original title and suppresses a duplicate', () => {
  const anime = { title: 'English title', title_english: 'English title', title_japanese: '日本語の題名' };
  assert.equal(titleDisplay.originalTitle(anime, '한국어 제목'), '日本語の題名');
  assert.equal(titleDisplay.originalTitle(anime, '日本語の題名'), '');
  assert.equal(titleDisplay.originalTitle({ title: '한국어 원제', title_english: 'English title' }, '한국어 원제'), 'English title');
});

test('keeps the original visible immediately and looks up missing Korean titles only when visible', async () => {
  const start = app.indexOf('const displayTitles=');
  const end = app.indexOf('\nfunction refreshTitleElements', start);
  assert.notEqual(start, -1);
  assert.notEqual(end, -1);
  let resolveRequest;
  const calls = [], refreshed = [];
  class FakeIntersectionObserver {
    static instance;
    constructor(callback) { this.callback = callback; this.observed = []; FakeIntersectionObserver.instance = this; }
    observe(node) { this.observed.push(node); }
    unobserve(node) { this.observed = this.observed.filter(value => value !== node); }
    intersect(node) { this.callback([{ target: node, isIntersecting: true }]); }
  }
  class FakeMutationObserver { constructor(callback) { this.callback = callback; } observe() {} }
  const context = vm.createContext({
    LilacTitleDisplay: titleDisplay,
    IntersectionObserver: FakeIntersectionObserver,
    MutationObserver: FakeMutationObserver,
    document: { nodeType: 9, body: {}, querySelectorAll: () => [] },
    window: { lilac: { resolveTitles: items => { calls.push(items); return new Promise(resolve => { resolveRequest = resolve; }); } } },
    refreshTitleElements: keys => refreshed.push(...keys)
  });
  vm.runInContext(`${app.slice(start, end)}\nthis.titleTest={displayTitles,pendingTitles,titleLookupStarted,titleOf,observeTitleLookupNodes};`, context);
  const anime = { provider: 'reanime', id: 12, mal_id: 'reanime:12', title: 'English title', title_japanese: '日本語の題名' };
  const key = 'reanime:12';
  assert.equal(context.titleTest.titleOf(anime), '日本語の題名', 'a delayed title request cannot block the initial title');
  assert.equal(calls.length, 0, 'rendering an off-screen title does not request title metadata');
  const element = { nodeType: 1, dataset: { titleFor: key }, matches: selector => selector === '[data-title-for]', querySelectorAll: () => [] };
  context.titleTest.observeTitleLookupNodes(element);
  assert.equal(calls.length, 0, 'observing a non-intersecting card does not issue a request');
  FakeIntersectionObserver.instance.intersect(element);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(calls.length, 1);
  assert.equal(calls[0].length, 1, 'each visible work is enriched independently');
  assert.equal(calls[0][0].id, 12);
  resolveRequest([{ key, ko: '확인된 한국어 제목', en: 'English title' }]);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(context.titleTest.titleOf(anime), '확인된 한국어 제목');
  assert.deepEqual(refreshed, [key], 'the returned title refreshes the existing element by key');
});

test('bounds visible title enrichment and coalesces duplicate work requests', async () => {
  assert.match(app, /TITLE_LOOKUP_CONCURRENCY=4/);
  assert.match(app, /window\.lilac\.resolveTitles\(\[item\]\)/);
  assert.match(app, /new IntersectionObserver/);
  assert.match(main, /const displayTitlePending=new Map\(\)/);
  const start = main.indexOf('const displayTitlePending=new Map();');
  const end = main.indexOf('\nasync function resolveDisplayTitleUnshared', start);
  assert.ok(start >= 0 && end > start);
  let resolveCore, calls = 0;
  const context = vm.createContext({ resolveDisplayTitleUnshared: () => { calls++; return new Promise(resolve => { resolveCore = resolve; }); } });
  vm.runInContext(`${main.slice(start, end)}\nthis.resolveTitle=resolveDisplayTitle;this.pendingTitleMap=displayTitlePending;`, context);
  const anime = { provider: 'miruro', id: 'series-1', title: '日本語題名' };
  const first = context.resolveTitle(anime), second = context.resolveTitle({ ...anime });
  assert.equal(first, second);
  assert.equal(calls, 1);
  resolveCore({ key: 'miruro:series-1', ko: '제목' });
  await first;
  assert.equal(context.pendingTitleMap.size, 0);
});

test('standalone works require an exact TMDB movie title and never fall through to a TV-series match', async () => {
  const start = main.indexOf('// What TMDB is searched for'), end = main.indexOf('// A work\'s story in Korean from TMDB', start);
  assert.ok(start >= 0 && end > start);
  const calls = [];
  const results = {
    movie: {
      en: [{ id: 41, title: 'Example OVA: Other Edition', genre_ids: [16] }, { id: 42, title: 'Example OVA', genre_ids: [16] }],
      ko: [{ id: 41, title: '다른 작품 번역' }, { id: 42, title: '정확한 OVA 번역' }]
    },
    tv: { en: [{ id: 7, name: 'Another Franchise', genre_ids: [16] }], ko: [{ id: 7, name: '잘못된 시리즈 번역' }] }
  };
  const context = vm.createContext({
    tmdbFetch: async (route, params) => { calls.push({ route, params }); const kind = route.split('/')[2]; return { results: results[kind]?.[params.language === 'ko-KR' ? 'ko' : 'en'] || [] }; },
    titleCompareKey: value => String(value || '').normalize('NFKC').toLowerCase().replace(/[^a-z0-9가-힣]/g, ''),
    siblingTitle: () => false, tmdbSeasonTitle: async () => '', hasHangul: value => /[가-힣]{2}/.test(value)
  });
  vm.runInContext(`${main.slice(start, end)}\nthis.lookupTitles=tmdbKoreanTitles;`, context);
  const found = await context.lookupTitles(['Example OVA'], { light: true, type: 'OVA' });
  assert.deepEqual([...found], ['정확한 OVA 번역']);
  assert.ok(calls.length > 0);
  assert.ok(calls.every(call => call.route === '/search/movie'));

  calls.length = 0;
  results.movie.en = [{ id: 41, title: 'Example OVA: Other Edition', genre_ids: [16] }];
  results.movie.ko = [{ id: 41, title: '가까운 제목의 번역' }];
  const missing = await context.lookupTitles(['Example OVA'], { light: true, type: 'Special' });
  assert.deepEqual([...missing], []);
  assert.ok(calls.every(call => call.route === '/search/movie'));
});

test('standalone display-title cache refresh does not preserve a stale series translation', async () => {
  const start = main.indexOf('async function resolveDisplayTitleUnshared'), end = main.indexOf('\n// --- Catalog title indexes', start);
  assert.ok(start >= 0 && end > start);
  const key = 'reanime:ova-1', store = { [key]: { ko: '잘못 연결된 시리즈 제목', en: 'Example OVA', src: 'lookup', time: Date.now() } };
  const lookups = [];
  const context = vm.createContext({
    displayTitleStore: () => store, displayTitleCacheTtl: () => 10 * 86400000,
    isFreshTimestamp: (time, ttl) => Date.now() - time < ttl,
    standaloneTitleWork: type => /^(?:movie|film|ova|oad|special|music)$/i.test(String(type || '').trim()),
    withSeason: value => value, hasHangul: value => /[가-힣]{2}/.test(value),
    displayKoreanTitle: async (title, anime) => { lookups.push({ title, type: anime.type }); return ''; },
    englishTitleFor: async () => 'Example OVA', invalidateTitleVariantCache() {}, saveDisplayTitles() {}
  });
  vm.runInContext(`${main.slice(start, end)}\nthis.resolve=resolveDisplayTitleUnshared;`, context);
  const value = await context.resolve({ provider: 'reanime', id: 'ova-1', title: 'Example OVA', type: 'OVA' });
  assert.deepEqual(lookups, [{ title: 'Example OVA', type: 'OVA' }]);
  assert.equal(value.ko, '');
  assert.equal(store[key].ko, '');
  assert.equal(store[key].exact, 2);
});

test('clears a previous player original title when switching to direct playback', () => {
  const start = app.indexOf('function updatePlayerTitle(){');
  const end = app.indexOf('\nfunction titleAttr', start);
  const heading = { textContent: '재생 준비 중' };
  const original = { textContent: '이전 작품', hidden: false, dataset: { originalTitleFor: 'reanime:12' } };
  const episodeHeading = { textContent: '이전 회차 제목', hidden: false };
  const context = { currentPlaybackContext: {}, $: selector => selector === '#playerTitle' ? heading : selector === '#playerOriginalTitle' ? original : episodeHeading };
  vm.runInNewContext(`${app.slice(start, end)}\nthis.clearPlayerTitle=updatePlayerTitle;`, context);
  context.clearPlayerTitle();
  assert.equal(original.textContent, '');
  assert.equal(original.hidden, true);
  assert.equal(original.dataset.originalTitleFor, undefined);
  assert.equal(episodeHeading.textContent, '');
  assert.equal(episodeHeading.hidden, true);
});

test('prefers an explicit Korean episode title and exposes it in episode and player labels', () => {
  const helperStart = app.indexOf('function episodeNumberOf(episode)');
  const helperEnd = app.indexOf('\nfunction jobByRef', helperStart);
  const context = vm.createContext({});
  vm.runInContext(`${app.slice(helperStart, helperEnd)}\nthis.displayTitle=episodeDisplayTitle;this.episodeTitle=episodeTitle;`, context);
  const episode = { number: 4, name: 'The Reunion', title: 'The Reunion', title_korean: '다시 만난 날' };
  assert.equal(context.displayTitle(episode), '다시 만난 날');
  assert.equal(context.episodeTitle(episode), '다시 만난 날');
  assert.equal(context.episodeTitle({ number: 4, name: '4', title: 'Episode 4' }), '4화');

  const playerStart = app.indexOf('function updatePlayerTitle(){');
  const playerEnd = app.indexOf('\nfunction titleAttr', playerStart);
  const heading = { textContent: '' }, original = { textContent: '', hidden: true, dataset: {} };
  const episodeHeading = { textContent: '', hidden: true };
  const playerContext = { currentPlaybackContext: { anime: { title: '시범 작품', title_japanese: '原題', provider: 'reanime', id: 'sample' }, episode },
    titleOf: anime => anime.title, originalTitleOf: anime => anime.title_japanese, animeTitleKey: anime => `${anime.provider}:${anime.id}`,
    episodeDisplayTitle: context.displayTitle, episodeNumberOf: context.episodeNumberOf, episodeTitle: context.episodeTitle,
    $: selector => selector === '#playerTitle' ? heading : selector === '#playerOriginalTitle' ? original : episodeHeading };
  vm.runInNewContext(`${app.slice(playerStart, playerEnd)}\nthis.update=updatePlayerTitle;`, playerContext);
  playerContext.update();
  assert.equal(heading.textContent, '시범 작품 · 4화');
  assert.equal(episodeHeading.textContent, '다시 만난 날');
  assert.equal(episodeHeading.hidden, false);
});

test('episode rows use the same Korean-first title as the player and retain the source-title fallback', () => {
  const helperStart = app.indexOf('function episodeNumberOf(episode)');
  const helperEnd = app.indexOf('\nfunction jobByRef', helperStart);
  const rowStart = app.indexOf('function episodeRichRow(');
  const rowEnd = app.indexOf('\nfunction mountEpisodeList', rowStart);
  const context = vm.createContext({
    episodeSubtitleIdentity: () => ({ key: 'reanime:sample:4' }),
    escapeHtml: value => String(value).replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]),
    episodeRef: episode => String(episode.number),
    episodeDownloadMarkup: () => '',
    jobByRef: () => null,
    episodeSubtitleAvailability: true
  });
  vm.runInContext(`${app.slice(helperStart, helperEnd)}\n${app.slice(rowStart, rowEnd)}\nthis.renderEpisode=episodeRichRow;`, context);

  const korean = context.renderEpisode({ number: 4, name: '4', title: 'The Reunion', title_korean: '다시 만난 날' }, 0, {});
  assert.match(korean, /<b title="다시 만난 날">다시 만난 날<\/b>/);
  assert.doesNotMatch(korean, /<b(?:\s[^>]*)?>The Reunion<\/b>/);
  const original = context.renderEpisode({ number: 5, name: '5', title: 'The Promise' }, 1, {});
  assert.match(original, /<b title="The Promise">The Promise<\/b>/);
  const numbered = context.renderEpisode({ number: 6, name: 'Episode 6', title: 'Episode 6' }, 2, {});
  assert.match(numbered, /<b title="6화">6화<\/b>/);
  assert.match(parityCss, /\.episode-copy b\s*\{[^}]*-webkit-line-clamp:\s*2/);
});

test('maps only explicit Korean Re:Anime episode titles without translating provider text', () => {
  const start = main.indexOf('function reanimeEpisode(raw,anime){');
  const end = main.indexOf('\nasync function reanimeEpisodes', start);
  const context = vm.createContext({ REANIME_WEB: 'https://rean.example', decodeJsString: value => value });
  vm.runInContext(`${main.slice(start, end)}\nthis.mapEpisode=reanimeEpisode;this.mapSsr=reanimeSsrEpisodes;`, context);
  const anime = { id: 'sample', anilistId: 77 };
  assert.equal(context.mapEpisode({ episode_number: 2, title: 'The Reunion', title_korean: '다시 만난 날' }, anime).title_korean, '다시 만난 날');
  assert.equal(context.mapEpisode({ episode_number: 3, title: 'The Promise' }, anime).title_korean, undefined);
  const rows = context.mapSsr('episodes:{data:[{aired:"2026-10-01",episode_number:4,title:"The Return",title_ko:"돌아온 날"}],limit:100,offset:0,total:1,totalPages:1}', anime);
  assert.equal(rows[0].title_korean, '돌아온 날');
});

test('wires Korean-first and original-title display into home, detail, continue, and player views', () => {
  assert.doesNotMatch(app, /titleLanguage/);
  assert.doesNotMatch(html, /titleLanguageChoices|id="titleLanguage"/);
  assert.match(html, /한국어 제목을 우선 표시하고 확인된 원제는 보조로 표시합니다/);
  assert.match(app, /buildSearchSuggestionData\([^\n]+,'ko'\)/);
  assert.match(app, /originalTitleMarkup\(a,'anime-card-native'\)/);
  assert.match(app, /originalTitleMarkup\(a,'detail-native','p'\)/);
  assert.match(app, /originalTitleMarkup\(h\.anime,'continue-original'\)/);
  assert.match(app, /originalTitleMarkup\(h\.anime,'history-original'\)/);
  assert.match(app, /originalTitleMarkup\(job\.anime,'download-original'\)/);
  assert.match(html, /id="heroOriginalTitle"/);
  assert.match(html, /id="playerOriginalTitle"/);
  assert.doesNotMatch(html, /season-calendar\.js|id="seasonCalendarView"/, 'the removed Patch 01 calendar is no longer loaded by the app');
});
