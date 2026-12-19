'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const runtimeAsar = process.env.DINO_SEARCH_CANCELLATION_ASAR ? path.resolve(process.env.DINO_SEARCH_CANCELLATION_ASAR) : '';
const asar = runtimeAsar ? require('@electron/asar') : null;
const readRuntimeFile = relative => runtimeAsar
  ? asar.extractFile(runtimeAsar, relative.replaceAll('\\', '/')).toString('utf8')
  : fs.readFileSync(path.join(__dirname, '..', relative), 'utf8');
const loadRuntimeModule = relative => {
  if (!runtimeAsar) return require(path.join(__dirname, '..', relative));
  const module = { exports: {} };
  new Function('module', 'exports', 'require', readRuntimeFile(relative))(module, module.exports, require);
  return module.exports;
};
const { createAbortableLimiter, createRequestRegistry, installCancelableIpc } = loadRuntimeModule('electron/provider-catalog-jobs.cjs');

test('request cancellation is scoped to the originating renderer and request', () => {
  const registry = createRequestRegistry();
  const first = registry.begin(12, 'search-a');
  const second = registry.begin(12, 'search-b');
  const otherWindow = registry.begin(13, 'search-a');

  assert.equal(registry.cancel(13, 'search-a'), true);
  assert.equal(otherWindow.signal.aborted, true);
  assert.equal(first.signal.aborted, false);
  assert.equal(registry.cancel(12, 'search-a'), true);
  assert.equal(first.signal.aborted, true);
  assert.equal(registry.cancel(12, 'search-a'), false);
  assert.equal(second.signal.aborted, false);

  first.release();
  second.release();
  otherWindow.release();
  assert.equal(registry.activeCount, 0);
});

test('duplicate, malformed, and unowned request ids are rejected or ignored', () => {
  const registry = createRequestRegistry();
  const request = registry.begin(1, 'same-id');
  assert.throws(() => registry.begin(1, 'same-id'), /이미 사용/);
  assert.throws(() => registry.begin(1, '../unsafe'), /올바르지/);
  assert.equal(registry.cancel(2, 'same-id'), false);
  request.release();
});

test('closing a renderer aborts only its active requests', () => {
  const registry = createRequestRegistry();
  const local = registry.begin('renderer-a', 'one');
  const other = registry.begin('renderer-b', 'one');
  assert.equal(registry.abortOwner('renderer-a'), 1);
  assert.equal(local.signal.aborted, true);
  assert.equal(other.signal.aborted, false);
  local.release();
  other.release();
});

test('same request id can be used in separate channels without cross-cancellation', () => {
  const registry = createRequestRegistry();
  const catalog = registry.begin(4, 'same', 'provider:catalog');
  const variants = registry.begin(4, 'same', 'titles:variants');
  assert.equal(registry.cancel(4, 'same', 'provider:catalog'), true);
  assert.equal(catalog.signal.aborted, true);
  assert.equal(variants.signal.aborted, false);
  catalog.release();
  variants.release();
});

test('limiter caps in-flight work and does not dispatch an aborted queued task', async () => {
  const limiter = createAbortableLimiter(1);
  const firstController = new AbortController();
  let releaseFirst;
  const first = limiter.run(firstController.signal, () => new Promise(resolve => { releaseFirst = resolve; }));
  await new Promise(resolve => setImmediate(resolve));

  const queuedController = new AbortController();
  let queuedStarted = false;
  const queued = limiter.run(queuedController.signal, () => { queuedStarted = true; });
  queuedController.abort();
  await assert.rejects(queued, error => error.name === 'AbortError');
  assert.equal(limiter.activeCount, 1);
  assert.equal(limiter.queuedCount, 0);
  assert.equal(queuedStarted, false);

  releaseFirst('done');
  assert.equal(await first, 'done');
  assert.equal(limiter.activeCount, 0);
});

test('limiter starts queued work after the active request settles', async () => {
  const limiter = createAbortableLimiter(1);
  let releaseFirst;
  const first = limiter.run(null, () => new Promise(resolve => { releaseFirst = resolve; }));
  await new Promise(resolve => setImmediate(resolve));
  const second = limiter.run(null, async () => 'second');
  assert.equal(limiter.queuedCount, 1);
  releaseFirst('first');
  assert.equal(await first, 'first');
  assert.equal(await second, 'second');
  assert.equal(limiter.activeCount, 0);
});

test('preload forwards a request id and cancels through IPC without cloning AbortSignal', async () => {
  const calls = [], sends = [];
  let resolveInvoke;
  let api;
  const ipcRenderer = {
    invoke: (...args) => { calls.push(args); return new Promise(resolve => { resolveInvoke = resolve; }); },
    send: (...args) => sends.push(args)
  };
  const source = readRuntimeFile('electron/preload.cjs');
  assert.doesNotMatch(source, /require\(['"]node:crypto['"]\)/,
    'sandboxed preload request IDs must not depend on an unavailable Node crypto module');
  vm.runInNewContext(source, {
    require(id) {
      if (id === 'electron') return { contextBridge: { exposeInMainWorld: (_, value) => { api = value; } }, ipcRenderer };
      throw new Error(`unexpected preload require: ${id}`);
    },
    process: { platform: 'win32' },
    window: {}
  }, { filename: 'electron/preload.cjs' });

  const controller = new AbortController();
  const request = api.providerCatalog('reanime', '검색어', 0, '', { signal: controller.signal });
  assert.deepEqual(calls[0].slice(0, 5), ['provider:catalog', 'reanime', '검색어', 0, '']);
  const requestId = calls[0][5];
  assert.match(requestId, /^dino-search-v1-[a-z0-9-]{12,}$/);
  controller.abort();
  await assert.rejects(request, error => error.name === 'AbortError');
  assert.deepEqual(sends, [['dino:search:cancel', 'provider:catalog', requestId]]);
  resolveInvoke({ data: [] });
});

test('cancelable IPC carries renderer cancellation into network fetch and releases its slot', async () => {
  const handlers = new Map(), events = new Map();
  const ipcMain = {
    handle(channel, listener) { handlers.set(channel, listener); },
    on(channel, listener) { events.set(channel, listener); }
  };
  let networkSignal;
  const fetchTarget = {
    fetch: async (_url, init) => new Promise((resolve, reject) => {
      networkSignal = init.signal;
      if (init.signal.aborted) reject(Object.assign(new Error('aborted'), { name: 'AbortError' }));
      else init.signal.addEventListener('abort', () => reject(Object.assign(new Error('aborted'), { name: 'AbortError' })), { once: true });
    })
  };
  const installed = installCancelableIpc({ ipcMain, fetchTargets: [fetchTarget], maxConcurrent: 1 });
  ipcMain.handle('provider:catalog', async () => {
    await fetchTarget.fetch('https://provider.example/search');
    return { data: [{ id: '1' }] };
  });
  const sender = { id: 9, once() {} };
  const result = handlers.get('provider:catalog')(
    { sender }, 'reanime', 'query', 0, '', 'dino-search-v1-search-1');
  await new Promise(resolve => setImmediate(resolve));
  assert.ok(networkSignal);
  assert.equal(installed.limiter.activeCount, 1);
  events.get('dino:search:cancel')({ sender }, 'provider:catalog', 'dino-search-v1-search-1');
  assert.deepEqual(await result, { data: [], cancelled: true });
  assert.equal(networkSignal.aborted, true);
  assert.equal(installed.limiter.activeCount, 0);
  assert.equal(installed.registry.activeCount, 0);
  installed.close();
});
