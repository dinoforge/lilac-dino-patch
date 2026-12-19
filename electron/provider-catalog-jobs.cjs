'use strict';

const { AsyncLocalStorage } = require('node:async_hooks');

const REQUEST_ID_PREFIX = 'dino-search-v1-';
const CANCEL_CHANNEL = 'dino:search:cancel';
const CANCELABLE_CHANNELS = new Set([
  'provider:catalog',
  'titles:variants',
  'titles:variant-evidence'
]);

function abortError(message = '검색 요청이 취소되었습니다.') {
  const error = new Error(message);
  error.name = 'AbortError';
  return error;
}

function createRequestRegistry() {
  const requests = new Map();
  const keyOf = (ownerId, requestId, scope = '') => `${String(ownerId)}\0${String(scope)}\0${String(requestId)}`;

  function begin(ownerId, requestId, scope = '') {
    const id = String(requestId || '');
    if (!/^[a-zA-Z0-9_-]{1,96}$/.test(id)) throw new TypeError('검색 요청 ID가 올바르지 않습니다.');
    const key = keyOf(ownerId, id, scope);
    if (requests.has(key)) throw new Error('검색 요청 ID가 이미 사용 중입니다.');
    const controller = new AbortController();
    requests.set(key, controller);
    let released = false;
    return {
      signal: controller.signal,
      release() {
        if (released) return;
        released = true;
        if (requests.get(key) === controller) requests.delete(key);
      }
    };
  }

  function cancel(ownerId, requestId, scope = '') {
    const controller = requests.get(keyOf(ownerId, requestId, scope));
    if (!controller || controller.signal.aborted) return false;
    controller.abort(abortError());
    return true;
  }

  function abortOwner(ownerId) {
    const prefix = `${String(ownerId)}\0`;
    let count = 0;
    for (const [key, controller] of requests) {
      if (!key.startsWith(prefix)) continue;
      if (!controller.signal.aborted) {
        controller.abort(abortError('검색 화면이 닫혀 요청을 취소했습니다.'));
        count++;
      }
    }
    return count;
  }

  return { begin, cancel, abortOwner, get activeCount() { return requests.size; } };
}

function installCancelableIpc({ ipcMain, fetchTargets = [], maxConcurrent = 6 } = {}) {
  if (!ipcMain || typeof ipcMain.handle !== 'function' || typeof ipcMain.on !== 'function') {
    throw new TypeError('검색 취소 IPC를 설치할 Electron main handler가 필요합니다.');
  }
  const registry = createRequestRegistry();
  const limiter = createAbortableLimiter(maxConcurrent);
  const context = new AsyncLocalStorage();
  const boundSenders = new WeakSet();

  function wrapFetch(target, key) {
    if (!target || typeof target[key] !== 'function') return false;
    const original = target[key];
    const wrapper = function dinoCancelableFetch(input, init) {
      const requestSignal = context.getStore();
      if (!requestSignal) return original.call(this, input, init);
      if (requestSignal.aborted) return Promise.reject(abortError());
      let nextInit = init;
      if (init?.signal && init.signal !== requestSignal) {
        if (typeof AbortSignal.any !== 'function') {
          return Promise.reject(new Error('이 Electron 런타임은 검색 요청 신호를 안전하게 결합할 수 없습니다.'));
        }
        nextInit = { ...init, signal: AbortSignal.any([requestSignal, init.signal]) };
      } else if (!init?.signal) {
        nextInit = { ...(init || {}), signal: requestSignal };
      }
      return original.call(this, input, nextInit);
    };
    target[key] = wrapper;
    return { target, key, original, wrapper };
  }

  const fetchWrappers = [];
  const wrapped = new WeakMap();
  for (const target of fetchTargets) {
    if (!target || (typeof target !== 'object' && typeof target !== 'function')) continue;
    let keys = wrapped.get(target);
    if (!keys) { keys = new Set(); wrapped.set(target, keys); }
    for (const key of ['fetch']) {
      const item = !keys.has(key) && wrapFetch(target, key);
      if (item) {
        keys.add(key);
        fetchWrappers.push(item);
      }
    }
  }

  const originalHandle = ipcMain.handle;
  const handleWrapper = function dinoCancelableHandle(channel, listener) {
    if (!CANCELABLE_CHANNELS.has(channel)) return originalHandle.call(this, channel, listener);
    if (typeof listener !== 'function') throw new TypeError('IPC handler가 함수가 아닙니다.');
    return originalHandle.call(this, channel, async (event, ...args) => {
      const appendedId = args.at(-1);
      if (typeof appendedId !== 'string' || !appendedId.startsWith(REQUEST_ID_PREFIX)) {
        return listener(event, ...args);
      }
      const requestId = appendedId.slice(REQUEST_ID_PREFIX.length);
      args.pop();
      const owner = event?.sender;
      if (!owner || !Number.isSafeInteger(Number(owner.id))) {
        throw new Error('검색 요청의 Electron renderer 출처를 확인할 수 없습니다.');
      }
      const request = registry.begin(owner.id, requestId, channel);
      if (typeof owner.once === 'function' && !boundSenders.has(owner)) {
        boundSenders.add(owner);
        owner.once('destroyed', () => registry.abortOwner(owner.id));
      }
      try {
        return await limiter.run(request.signal, () => context.run(request.signal,
          () => listener(event, ...args, request.signal)));
      } catch (error) {
        if (!request.signal.aborted) throw error;
        if (channel === 'provider:catalog') return { data: [], cancelled: true };
        if (channel === 'titles:variant-evidence') return { terms: [], evidence: [], cancelled: true };
        return [];
      } finally {
        request.release();
      }
    });
  };
  ipcMain.handle = handleWrapper;

  const cancelListener = (event, channel, requestId) => {
    if (!CANCELABLE_CHANNELS.has(channel) || typeof requestId !== 'string'
        || !requestId.startsWith(REQUEST_ID_PREFIX)) return;
    registry.cancel(event?.sender?.id, requestId.slice(REQUEST_ID_PREFIX.length), channel);
  };
  ipcMain.on(CANCEL_CHANNEL, cancelListener);

  return {
    registry,
    limiter,
    fetchWrappers,
    cancelChannel: CANCEL_CHANNEL,
    close() {
      for (const { target, key, original, wrapper } of fetchWrappers) {
        if (target[key] === wrapper) target[key] = original;
      }
      if (ipcMain.handle === handleWrapper) ipcMain.handle = originalHandle;
      ipcMain.removeListener?.(CANCEL_CHANNEL, cancelListener);
    }
  };
}

function createAbortableLimiter(maxConcurrent = 6) {
  const limit = Math.max(1, Math.min(32, Math.floor(Number(maxConcurrent) || 1)));
  let active = 0;
  const queue = [];

  function releaseSlot() {
    active--;
    while (queue.length) {
      const waiter = queue.shift();
      if (waiter.signal?.aborted) {
        waiter.cleanup();
        waiter.reject(abortError());
        continue;
      }
      waiter.cleanup();
      active++;
      waiter.resolve();
      break;
    }
  }

  async function acquire(signal) {
    if (signal?.aborted) throw abortError();
    if (active < limit) {
      active++;
      return;
    }
    await new Promise((resolve, reject) => {
      const waiter = { signal, resolve, reject, cleanup: () => {} };
      const onAbort = () => {
        const index = queue.indexOf(waiter);
        if (index >= 0) queue.splice(index, 1);
        waiter.cleanup();
        reject(abortError());
      };
      waiter.cleanup = () => signal?.removeEventListener?.('abort', onAbort);
      queue.push(waiter);
      signal?.addEventListener?.('abort', onAbort, { once: true });
      if (signal?.aborted) onAbort();
    });
  }

  return {
    async run(signal, work) {
      if (typeof work !== 'function') throw new TypeError('검색 작업 함수가 필요합니다.');
      await acquire(signal);
      try {
        if (signal?.aborted) throw abortError();
        return await work();
      } finally {
        releaseSlot();
      }
    },
    get activeCount() { return active; },
    get queuedCount() { return queue.length; },
    limit
  };
}

module.exports = { abortError, createAbortableLimiter, createRequestRegistry, installCancelableIpc };
