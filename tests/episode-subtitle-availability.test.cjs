const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const helperSource = fs.readFileSync(path.join(root, 'src/episode-subtitle-availability.js'), 'utf8');
const mainSource = fs.readFileSync(path.join(root, 'electron/main.cjs'), 'utf8');
const appSource = fs.readFileSync(path.join(root, 'src/app.js'), 'utf8');

function createScheduler(options = {}) {
  const context = vm.createContext({ module: { exports: {} }, globalThis: {}, AbortController });
  vm.runInContext(helperSource, context);
  const api = context.module.exports;
  return { api, scheduler: api.createEpisodeSubtitleAvailability(options) };
}

test('episode subtitle work is shared, bounded to two active checks, and a direct selection outranks queued page work', async () => {
  const started = [], gates = new Map();
  const { scheduler } = createScheduler({ maxConcurrent: 2, check: (identity) => new Promise(resolve => { started.push(identity.key); gates.set(identity.key, resolve); }) });
  const owner = 'detail';
  const one = scheduler.check({ key: 'one', request: {} }, { owner, priority: 0 });
  const two = scheduler.check({ key: 'two', request: {} }, { owner, priority: 0 });
  const three = scheduler.check({ key: 'three', request: {} }, { owner, priority: 0 });
  const selected = scheduler.check({ key: 'selected', request: {} }, { owner, priority: 10 });
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(started, ['one', 'two']);
  gates.get('two')({ sources: {} });
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(started, ['one', 'two', 'selected']);
  gates.get('one')({ sources: {} });
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(started, ['one', 'two', 'selected', 'three']);
  gates.get('selected')({ sources: { kairan: { status: 'available' } } });
  gates.get('three')({ sources: {} });
  await Promise.all([one, two, three, selected]);
  assert.equal(scheduler.stats().active, 0);
});

test('duplicate episode checks share one provider task and owner cancellation does not cancel another owner', async () => {
  let resolve, calls = 0, signal;
  const { scheduler } = createScheduler({ check: (_, options) => { calls++; signal = options.signal; return new Promise(done => { resolve = done; }); } });
  const identity = { key: 'same-work-1-episode', request: {} };
  const first = scheduler.check(identity, { owner: 'list-a', priority: 1 });
  const second = scheduler.check(identity, { owner: 'list-b', priority: 4 });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(calls, 1);
  scheduler.cancelOwner('list-a');
  assert.equal(signal.aborted, false);
  resolve({ sources: { csora: { status: 'available' } } });
  assert.deepEqual(JSON.parse(JSON.stringify(await first)), { sources: { csora: { status: 'available' } } });
  assert.deepEqual(JSON.parse(JSON.stringify(await second)), { sources: { csora: { status: 'available' } } });
  assert.equal(scheduler.stats().cached, 1);
});

test('closing a detail view cancels active and queued checks without caching late results', async () => {
  let signal;
  const { scheduler } = createScheduler({ maxConcurrent: 1, check: (_, options) => { signal = options.signal; return new Promise(resolve => setTimeout(() => resolve({ sources: { kairan: { status: 'available' } } }), 20)); } });
  const active = scheduler.check({ key: 'active', request: {} }, { owner: 'detail' });
  const queued = scheduler.check({ key: 'queued', request: {} }, { owner: 'detail' });
  await new Promise(resolve => setImmediate(resolve));
  scheduler.cancelOwner('detail');
  assert.equal(signal.aborted, true);
  assert.equal(await queued, null);
  assert.equal(await active, null);
  assert.equal(scheduler.get('active'), null);
  assert.deepEqual(JSON.parse(JSON.stringify(scheduler.stats())), { active: 0, queued: 0, cached: 0, pending: 0 });
});

test('availability cache is TTL bounded, LRU refreshed and keyed by the exact source episode and format', async () => {
  let time = 1000, calls = 0;
  const { scheduler } = createScheduler({ now: () => time, ttlMs: 50, maxEntries: 2, check: async identity => { calls++; return { identity: identity.key }; } });
  const a = { key: 'reanime:frieren:s1:ep1:sub', request: {} };
  const b = { key: 'reanime:frieren:s1:ep2:sub', request: {} };
  const c = { key: 'reanime:frieren:s1:ep1:dub', request: {} };
  await scheduler.check(a, { owner: 'a' }); await scheduler.check(b, { owner: 'b' });
  assert.ok(scheduler.get(a.key));
  await scheduler.check(c, { owner: 'c' });
  assert.equal(scheduler.get(b.key), null, 'least recently used metadata is evicted');
  assert.ok(scheduler.get(a.key));
  time += 51;
  assert.equal(scheduler.get(a.key), null, 'expired availability returns to unknown');
  await scheduler.check(a, { owner: 'a2' });
  assert.equal(calls, 4);
});

const checkerStart = mainSource.indexOf('// Availability lookup uses only indexes and post attachment names;');
const checkerEnd = mainSource.indexOf('async function downloadHls(', checkerStart);
assert.ok(checkerStart >= 0 && checkerEnd > checkerStart, 'main-process metadata-only availability checker exists');
const checkerSource = mainSource.slice(checkerStart, checkerEnd);

function createCheckerContext({ feed = [], anissia = null, throwFeed = null, feedCacheAgeMs = 0 } = {}) {
  const feedReads = [], anissiaReads = [];
  const context = vm.createContext({
    COMMUNITY_SOURCES: ['kairan', 'csora', 'anissia'],
    prequelEpisodeCache: new Map(), communityPostCache: new Map(), episodeSubtitleAvailabilityCache: new Map(), episodeSubtitleAvailabilityRequests: new Map(),
    providerSearchAbortError() { const error = new Error('aborted'); error.name = 'AbortError'; return error; },
    awaitProviderRequest(promise, signal) { return signal?.aborted ? Promise.reject(this.providerSearchAbortError()) : promise; },
    providerSearchTimeoutSignal(signal) { return signal; },
    communityPosts: async (blog, options) => { feedReads.push({ blog, options }); if (throwFeed) throw new Error(throwFeed); const posts = feed.filter(post => post.source === new URL(blog).hostname.split('.')[0]); context.communityPostCache.set(new URL(blog).origin, { time: Date.now() - feedCacheAgeMs, posts }); return posts; },
    rankCommunityPosts(posts, title, episode) { return posts.filter(post => post.episode === episode && post.matchTitle === title).map(post => ({ links: ['https://example.invalid/sub.zip'], linkInfo: [{ href: 'https://example.invalid/sub.zip', font: false }], post: { title: post.title } })); },
    anissiaMakers: async title => { anissiaReads.push(title); return typeof anissia === 'function' ? anissia(title) : anissia; },
    naverBlogRef: () => null, naverPost: async () => null, anissiaLinkedPost: async () => null,
    communitySubtitleLabel: () => '', downloadCommunityMatch() { throw new Error('availability must not download subtitle files'); },
    newURL: URL, URL, Date, JSON, Number, String, Object, Array, Math
  });
  vm.runInContext(checkerSource + '\nthis.runCheck=checkEpisodeSubtitleAvailability; this.makeKey=episodeSubtitleAvailabilityKey;', context);
  return { context, feedReads, anissiaReads };
}

test('metadata-only episode listing distinguishes exact hit, exact miss, and unresolved Anissia identity', async () => {
  const h = createCheckerContext({
    feed: [
      { source: 'kairan03', title: '작품 2화 자막', matchTitle: '작품', episode: 2 },
      { source: 'csora556', title: '작품 1화', matchTitle: '작품', episode: 1 }
    ],
    anissia: null
  });
  const result = await h.context.runCheck({ title: '작품', number: 2, provider: 'reanime', workId: 'work-a', season: '1', ref: '/ep/2', format: 'sub', anime: { id: 'work-a' } });
  const sources = JSON.parse(JSON.stringify(result.sources));
  assert.equal(sources.kairan.status, 'available');
  assert.equal(sources.csora.status, 'unavailable');
  assert.deepEqual(sources.anissia, { status: 'unknown', reason: 'identity-unresolved' });
  assert.equal(h.feedReads.length, 2);
  assert.equal(h.anissiaReads.length, 1);
});

test('availability key separates season, provider, episode URL and sub/dub format', () => {
  const h = createCheckerContext();
  const base = { provider: 'reanime', workId: 'work-a', season: '2', number: 1, ref: '/watch/abc?ep=1', format: 'sub' };
  assert.notEqual(h.context.makeKey(base), h.context.makeKey({ ...base, season: '1' }));
  assert.notEqual(h.context.makeKey(base), h.context.makeKey({ ...base, provider: 'miruro' }));
  assert.notEqual(h.context.makeKey(base), h.context.makeKey({ ...base, ref: '/watch/abc?ep=2' }));
  assert.notEqual(h.context.makeKey(base), h.context.makeKey({ ...base, format: 'dub' }));
});

test('a failed source index stays error instead of becoming no subtitles', async () => {
  const h = createCheckerContext({ throwFeed: 'HTTP 429' });
  const result = await h.context.runCheck({ title: '작품', number: 1, provider: 'reanime', workId: 'work-a', ref: '/ep/1', anime: { id: 'work-a' } });
  assert.equal(result.sources.kairan.status, 'error');
  assert.equal(result.sources.kairan.reason, 'rate-limited');
  assert.equal(result.sources.csora.status, 'error');
  assert.equal(result.sources.anissia.status, 'unknown');
});

test('an episode is not declared subtitle-free from an index older than its verification window', async () => {
  const h = createCheckerContext({ feedCacheAgeMs: 11 * 60 * 1000 });
  const result = await h.context.runCheck({ title: '작품', number: 3, provider: 'reanime', workId: 'work-a', ref: '/ep/3', anime: { id: 'work-a' } });
  assert.deepEqual(JSON.parse(JSON.stringify(result.sources.kairan)), { status: 'unknown', reason: 'stale-or-incomplete-index' });
});

test('renderer subtitle checks keep provider, season, episode ref, and sub/dub identity distinct', () => {
  const start = appSource.indexOf('function episodeSubtitleIdentity('), end = appSource.indexOf('\nfunction episodeSubtitleStateText', start);
  assert.ok(start >= 0 && end > start, 'renderer episode identity is available');
  const context = vm.createContext({ titleOf: anime => anime.title, episodeRef: episode => episode.url });
  vm.runInContext(`${appSource.slice(start, end)}\nthis.identify=episodeSubtitleIdentity;`, context);
  const anime = { provider: 'reanime', id: 'work-1', title: '작품', title_native: '作品', season: 2 };
  const base = context.identify(anime, { number: 3, url: '/watch/s2e3', type: 'sub' });
  const dub = context.identify(anime, { number: 3, url: '/watch/s2e3', type: 'dub' });
  const otherSeason = context.identify({ ...anime, season: 1 }, { number: 3, url: '/watch/s2e3', type: 'sub' });
  assert.notEqual(base.key, dub.key);
  assert.notEqual(base.key, otherSeason.key);
  assert.equal(base.request.provider, 'reanime');
  assert.equal(base.request.originalTitle, '作品');
});

test('episode subtitle status distinguishes found, none, unresolved, and failed results', () => {
  const start = appSource.indexOf('function episodeSubtitleStateKind(');
  const end = appSource.indexOf('\nfunction episodeSubtitleBulkProgressText', start);
  assert.ok(start >= 0 && end > start, 'episode subtitle outcome mapping exists');
  const context = vm.createContext({});
  vm.runInContext(`${appSource.slice(start, end)}\nthis.classify=episodeSubtitleStateKind;`, context);
  const classify = context.classify;

  assert.equal(classify(null), 'unknown');
  assert.equal(classify({ status: 'queued' }), 'queued');
  assert.equal(classify({ status: 'checking' }), 'checking');
  assert.equal(classify({ status: 'error' }), 'error');
  assert.equal(classify({ status: 'complete', result: { sources: { kairan: { status: 'available' }, csora: { status: 'error' } } } }), 'available',
    'a confirmed subtitle stays visible even when another source fails');
  assert.equal(classify({ status: 'complete', result: { sources: { kairan: { status: 'unavailable' }, csora: { status: 'unavailable' } } } }), 'unavailable');
  assert.equal(classify({ status: 'complete', result: { sources: { anissia: { status: 'unknown', reason: 'identity-unresolved' } } } }), 'unknown');
  assert.equal(classify({ status: 'complete', result: { sources: {} } }), 'unknown', 'empty results are never shown as a confirmed miss');
});

test('episode subtitle rows expose the meaningful outcome and bulk progress counts every result category', () => {
  const kindStart = appSource.indexOf('function episodeSubtitleStateKind(');
  const kindEnd = appSource.indexOf('\nfunction episodeSubtitleBulkProgressText', kindStart);
  const textStart = appSource.indexOf('function episodeSubtitleStateText(');
  const textEnd = appSource.indexOf('\nfunction episodeSubtitleStateKind', textStart);
  const renderStart = appSource.indexOf('function renderEpisodeSubtitleState(');
  const renderEnd = appSource.indexOf('\nfunction episodeRichRow', renderStart);
  const progressStart = kindEnd + 1;
  const progressEnd = appSource.indexOf('\nfunction renderEpisodeSubtitleState', progressStart);
  assert.ok(kindStart >= 0 && kindEnd > kindStart && textEnd > textStart && renderEnd > renderStart,
    'episode subtitle renderer helpers exist');
  const state = { textContent: '', dataset: {}, title: '', setAttribute(name, value) { this[name] = value; } };
  const button = { textContent: '', disabled: false, setAttribute(name, value) { this[name] = value; } };
  const row = { dataset: { episodeLabel: '1화' }, querySelector(selector) { return selector === '.episode-subtitle-state' ? state : button; } };
  const context = vm.createContext({ episodeSubtitleStateKind: vm.runInNewContext(`(${appSource.slice(kindStart, kindEnd).trim()})`),
    episodeSubtitleStateText: vm.runInNewContext(`(${appSource.slice(textStart, textEnd).trim()})`, { episodeSubtitleStateKind: vm.runInNewContext(`(${appSource.slice(kindStart, kindEnd).trim()})`) }) });
  vm.runInContext(`${appSource.slice(renderStart, renderEnd)}\n${appSource.slice(progressStart, progressEnd)}\nthis.render=renderEpisodeSubtitleState;this.progress=episodeSubtitleBulkProgressText;`, context);

  context.render(row, { status: 'complete', result: { sources: { kairan: { status: 'available' } } } });
  assert.equal(state.dataset.status, 'complete', 'existing completed-state styling remains compatible');
  assert.equal(state.dataset.outcome, 'available');
  assert.equal(state.textContent, '한글 자막 · Kairan');
  context.render(row, { status: 'complete', result: { sources: { kairan: { status: 'unavailable' } } } });
  assert.equal(state.dataset.status, 'complete');
  assert.equal(state.dataset.outcome, 'unavailable');
  assert.equal(state.textContent, '등록된 한글 자막 없음');
  assert.equal(context.progress({ completed: 7, total: 10, available: 3, unavailable: 2, error: 1, unknown: 1 }),
    '자막 확인 7/10개 · 발견 3 · 없음 2 · 실패 1 · 미확인 1');
  assert.match(appSource, /\.catch\(\(\)=>renderEpisodeSubtitleState\(row,\{status:'error'\}\)\)/,
    'a rejected direct check leaves a visible retryable error instead of a stuck queued state');
  assert.match(appSource, /role="status" aria-live="polite" aria-atomic="true" aria-busy="false"/,
    'bulk progress is announced as one status update while checks are active');
});

test('the Electron availability IPC forwards owner cancellation to the active provider lookup', async () => {
  const start = mainSource.indexOf('const episodeSubtitleAvailabilityControllers=new Map();');
  const end = mainSource.indexOf("ipcMain.handle('subtitle:style-ass'", start);
  assert.ok(start >= 0 && end > start, 'cancellable availability IPC exists');
  const handlers = new Map(), events = new Map();
  const context = vm.createContext({
    AbortController, Error, String,
    ipcMain: { handle: (name, handler) => handlers.set(name, handler), on: (name, handler) => events.set(name, handler) },
    checkEpisodeSubtitleAvailability: (_request, { signal }) => new Promise((_resolve, reject) => signal.addEventListener('abort', () => { const error = new Error('aborted'); error.name = 'AbortError'; reject(error); }, { once: true }))
  });
  vm.runInContext(mainSource.slice(start, end), context);
  const pending = handlers.get('subtitle:availability')({}, { requestId: 'episode-subtitle-1' });
  events.get('subtitle:availability:cancel')({}, 'episode-subtitle-1');
  await assert.rejects(pending, /aborted/);
});
