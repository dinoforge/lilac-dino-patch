const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const { createTmdbClient } = require('../electron/tmdb-client.cjs');

const source = fs.readFileSync(path.join(__dirname, '../electron/main.cjs'), 'utf8');
const DAY = 86400000, RETRY = 60 * 1000;
function section(start, end) {
  const first = source.indexOf(start), last = source.indexOf(end, first);
  assert.ok(first >= 0 && last > first, `Missing section: ${start}`);
  return source.slice(first, last);
}
function setup({ items = [{ id: 'a', title: 'A' }], tried = {}, disk = new Map(), titles = new Map(), lookup = async () => [], realTitle, now = Date.now() } = {}) {
  const calls = [], statuses = [], timers = new Map(); let timerId = 0;
  if (!disk.has('reanime-index.json')) disk.set('reanime-index.json', JSON.stringify({ items, tried, metadataVersion: 1, updated: now }));
  class Clock extends Date { static now() { return now; } }
  const context = vm.createContext({ Date: Clock, DAY, CATALOGS: { reanime: { label: 'Re:Anime', title: realTitle }, linkkf: { korean: false } },
    activeCatalogSource: 'reanime', catalogIndexes: {}, catalogIndexRunning: false, catalogTitleRetryTimer: null,
    app: { getPath: () => '/cache' }, path,
    displayTitleStore: () => Object.fromEntries([...titles].map(([id, ko]) => [`reanime:${id}`, { ko, time: now }])),
    fs: { readFileSync(file) { const content = disk.get(path.basename(file)); if (content == null) throw Error('missing file'); return content; } },
    tmdbKey: () => 'stub-key', indexKorean: (_, item) => titles.get(item.id) || '', hasHangul: value => /[가-힣]/.test(value),
    tmdbKoreanTitles: async ([title]) => { calls.push(title); return lookup(title); },
    storeIndexKorean: (_, item, ko) => titles.set(item.id, ko), saveDisplayTitles() {}, saveCatalogIndex() {},
    saveCatalogTried(provider) { disk.set(`${provider}-tried.json`, JSON.stringify(context.catalogIndex(provider).tried)); },
    refreshCatalogList: async () => {},
    reportCatalogIndex(provider, status) { context.catalogIndex(provider).status = status; statuses.push([provider, status]); },
    setTimeout(fn, ms) {
      if (ms === 200) { queueMicrotask(fn); return; }
      const id = { id: ++timerId, unref() {} }; timers.set(id, { fn, ms }); return id;
    }, clearTimeout: id => timers.delete(id)
  });
  vm.runInContext(section('function catalogIndex(provider)', '// The list (several MB)'), context);
  vm.runInContext(section('async function lookupCatalogKorean(provider)', '// Korean search over a whole catalog'), context);
  vm.runInContext(section('function catalogIndexState()', 'function reportCatalogIndex('), context);
  vm.runInContext(section('async function buildCatalogIndexes()', '// Korean search over a whole catalog'), context);
  return { context, calls, statuses, timers, disk, titles, index: context.catalogIndex('reanime'), advance: ms => { now += ms; } };
}

test('request errors are not cached as completed searches and retain a retry status', async () => {
  for (const message of ['timeout', 'TMDB HTTP 401', 'TMDB HTTP 429', 'TMDB HTTP 503', 'invalid JSON']) {
    const h = setup({ lookup: async () => { throw Error(message); } });
    await h.context.buildCatalogIndexes();
    assert.equal(Object.keys(h.index.tried).length, 0, message);
    assert.equal(h.index.status, 'tmdb-error', message);
    assert.equal(h.timers.size, 1, message);
    assert.equal([...h.timers.values()][0].ms, RETRY);
  }
});

test('actual TMDB lookup propagates HTTP, transport and JSON failures to the retry path', async () => {
  for (const failure of [401, 429, 503, 'timeout', 'json']) {
    const h = setup(); let requests = 0;
    let now = 0;
    h.context.tmdbRequest = createTmdbClient({ now: () => now, sleep: async ms => { now += ms; }, interval: 0, fetch: async () => {
      requests++;
      if (failure === 'timeout') throw new DOMException('Timed out', 'TimeoutError');
      if (failure === 'json') return { ok: true, status: 200, json: async () => { throw new SyntaxError('Invalid JSON'); } };
      return { ok: false, status: failure, headers: { get: () => null }, body: { cancel: async () => {} } };
    } });
    vm.runInContext(section('async function tmdbFetch(', '// TMDB keeps seasons inside one series'), h.context);
    h.context.tmdbKoreanTitles = async () => (await h.context.tmdbFetch('/search/tv', {}, 'stub-key')).results || [];
    await h.context.buildCatalogIndexes();
    assert.equal(requests, failure === 401 ? 1 : 3); assert.equal(Object.keys(h.index.tried).length, 0);
    assert.equal(h.index.status, 'tmdb-error'); assert.equal(h.timers.size, 1);
    assert.equal(h.index.tmdbError.code, failure === 401 ? 'auth' : failure === 429 ? 'rate-limit' : failure === 503 ? 'http' : failure === 'json' ? 'response' : 'timeout');
  }
});

test('valid empty TMDB search responses are completed searches, not retry errors', async () => {
  const h = setup(); let requests = 0;
  h.context.tmdbRequest = createTmdbClient({ interval: 0, fetch: async () => {
    requests++; return { ok: true, status: 200, json: async () => ({ results: [] }) };
  } });
  vm.runInContext(section('async function tmdbFetch(', '// TMDB keeps seasons inside one series'), h.context);
  h.context.tmdbKoreanTitles = async () => (await h.context.tmdbFetch('/search/tv', {}, 'stub-key')).results || [];
  await h.context.buildCatalogIndexes(); await h.context.buildCatalogIndexes();
  assert.equal(requests, 1); assert.equal(Object.keys(h.index.tried).length, 1);
  assert.equal(h.index.status, 'ready'); assert.equal(h.timers.size, 0);
});

test('an unavailable service stops after one batch and retries automatically after recovery', async () => {
  let unavailable = true;
  const items = Array.from({ length: 10 }, (_, id) => ({ id: String(id), title: `Show ${id}` }));
  const h = setup({ items, lookup: async () => { if (unavailable) throw Error('offline'); return ['한국어 제목']; } });
  await h.context.buildCatalogIndexes(); assert.equal(h.calls.length, 6);
  unavailable = false;
  const [id, timer] = [...h.timers][0]; h.timers.delete(id); await timer.fn();
  assert.equal(h.calls.length, 16); assert.equal(h.titles.size, 10); assert.equal(h.index.status, 'ready');
});

test('successful misses persist for 30 days while failed entries can retry on restart', async () => {
  const h = setup({ items: [{ id: 'a', title: 'A' }, { id: 'b', title: 'B' }, { id: 'c', title: 'C' }],
    lookup: async title => { if (title === 'C') throw Error('offline'); return title === 'A' ? ['한국어 제목'] : []; } });
  await h.context.buildCatalogIndexes();
  assert.deepEqual(Object.keys(h.index.tried).sort(), ['a', 'b']);
  const restarted = setup({ disk: h.disk, titles: h.titles });
  await restarted.context.buildCatalogIndexes(); assert.deepEqual(restarted.calls, ['C']);
  await restarted.context.buildCatalogIndexes(); assert.equal(restarted.calls.length, 1);
  restarted.advance(30 * DAY + 1); await restarted.context.buildCatalogIndexes();
  assert.deepEqual(restarted.calls, ['C', 'B', 'C']);
  assert.equal(restarted.context.catalogIndexState().sources[0].korean, 1);
});

test('legacy numeric marks are rechecked once without discarding existing Korean titles', async () => {
  const now = Date.now(), h = setup({ now, items: [{ id: 'a', title: 'A' }, { id: 'b', title: 'B' }, { id: 'c', title: 'C' }],
    tried: { a: now, b: now, c: now }, titles: new Map([['a', '기존 제목']]) });
  await h.context.buildCatalogIndexes(); assert.deepEqual(h.calls, ['B', 'C']); assert.equal(h.titles.get('a'), '기존 제목');
  await h.context.buildCatalogIndexes(); assert.deepEqual(h.calls, ['B', 'C']);
});

test('failed series-page fetches do not cache a miss for an incomplete slug title', async () => {
  let unavailable = true;
  const h = setup({ items: [{ id: 'a', title: 'Lossy Slug', slugTitle: true }], realTitle: async item => {
    if (unavailable) throw Error('offline'); item.title = 'Real Title'; delete item.slugTitle;
  } });
  await h.context.buildCatalogIndexes(); assert.equal(Object.keys(h.index.tried).length, 0); assert.equal(h.calls.length, 0);
  unavailable = false; await h.context.buildCatalogIndexes(); assert.deepEqual(h.calls, ['Real Title']);
});

test('switching sources during failure does not schedule an inactive source or report it ready', async () => {
  let h; h = setup({ lookup: async () => { h.context.activeCatalogSource = 'linkkf'; throw Error('offline'); } });
  await h.context.buildCatalogIndexes();
  assert.equal(h.timers.size, 0);
  assert.equal(h.statuses.some(([provider, status]) => provider === 'reanime' && status === 'ready'), false);
  assert.equal(h.calls.length, 1);
});

test('settings show request failures separately from the Korean title count', () => {
  const appSource = fs.readFileSync(path.join(__dirname, '../src/app.js'), 'utf8');
  const first = appSource.indexOf('function renderCatalogIndex('), last = appSource.indexOf('window.lilac.onCatalogIndexState', first);
  const label = {}, context = vm.createContext({ $: () => label });
  vm.runInContext(appSource.slice(first, last), context);
  context.renderCatalogIndex({ tmdb: true, sources: [{ label: 'Re:Anime', korean: 10206, total: 20707, status: 'tmdb-error', error: { code: 'auth' }, retryAt: Date.now() + RETRY * 30 }] });
  assert.match(label.textContent, /10,206/); assert.match(label.textContent, /20,707/);
  assert.match(label.textContent, /API 키나 사용 권한/);
  context.renderCatalogIndex({ tmdb: true, sources: [{ label: 'Re:Anime', korean: 10, total: 20, status: 'tmdb-error', error: { code: 'network' }, retryAt: Date.now() + 2 * 60 * 1000 }] });
  assert.match(label.textContent, /TMDB에 연결하지 못했어요/); assert.match(label.textContent, /2분 뒤 다시 시도/);
});
