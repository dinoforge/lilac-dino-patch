'use strict';

(function expose(root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.DinoHlsSegmentCache = api;
})(typeof window === 'undefined' ? null : window, function buildApi() {
  const SENSITIVE_QUERY_KEY = /^(?:token|access_token|auth|authorization|sig|signature|expires?|expiry|policy|key-pair-id|jwt|session|hdnts|x-amz-.+|x-goog-.+)$/i;
  const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);

  function safeNamespace(context) {
    const episode = context?.episode || {};
    const anime = context?.anime || {};
    const provider = String(episode.provider || context?.resolveKind || '');
    const seriesId = String(anime.id || episode.animeId || '');
    const episodeId = String(episode.id || episode.episodeId || episode.number || '');
    if (!/^[a-z0-9_-]{1,32}$/i.test(provider) || !/^[a-z0-9_-]{1,96}$/i.test(seriesId) ||
        !/^[a-z0-9_-]{1,96}$/i.test(episodeId)) return null;
    return `lilac-v065:${provider}:${seriesId}:${episodeId}`;
  }

  function cacheableUrl(url, allowLoopbackHttp) {
    try {
      const parsed = new URL(String(url));
      if (parsed.username || parsed.password || [...parsed.searchParams.keys()].some(key => SENSITIVE_QUERY_KEY.test(key))) return false;
      const loopback = LOOPBACK_HOSTS.has(parsed.hostname.toLowerCase());
      if (parsed.protocol === 'https:') return !loopback;
      return Boolean(allowLoopbackHttp && parsed.protocol === 'http:' && loopback);
    } catch { return false; }
  }

  function vodFragment(context, getPlayer) {
    if (!['media-fragment', 'fragment'].includes(context?.type)) return false;
    const frag = context.frag || context.fragment;
    if (frag?.decryptdata?.method && frag.decryptdata.method !== 'NONE') return false;
    const player = getPlayer?.();
    const level = Number.isInteger(context.level) ? context.level : frag?.level;
    const details = player?.levels?.[level]?.details || player?.latestLevelDetails;
    return details?.live === false;
  }

  function exactArrayBuffer(bytes) {
    if (bytes instanceof ArrayBuffer) return bytes;
    if (!ArrayBuffer.isView(bytes)) return null;
    return bytes.byteOffset === 0 && bytes.byteLength === bytes.buffer.byteLength
      ? bytes.buffer : bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
  }

  function createLoader(Hls, { getPlayer, getPlaybackContext, api, allowLoopbackHttp = false, onMetric = () => {} } = {}) {
    const DefaultLoader = Hls?.DefaultConfig?.loader;
    if (typeof DefaultLoader !== 'function') return undefined;
    const bridge = api || (typeof window !== 'undefined' ? window.lilac : null);
    if (!bridge?.hlsSegmentCacheGet || !bridge?.hlsSegmentCachePut) return undefined;

    return class HlsSegmentCacheLoader {
      constructor(config) {
        this.delegate = new DefaultLoader(config);
        this.stats = this.delegate.stats;
        this.requestId = 0;
        this.cancelled = false;
        this.networkStarted = false;
        this.finished = false;
        this.context = null;
        this.callbacks = null;
        this.cachedHeaders = null;
      }

      getCacheAge() { return this.delegate.getCacheAge?.() ?? null; }
      getResponseHeader(name) {
        const value = this.cachedHeaders?.[String(name).toLowerCase()];
        return value ?? this.delegate.getResponseHeader?.(name) ?? null;
      }

      load(context, loaderConfig, callbacks) {
        this.requestId++;
        const requestId = this.requestId;
        this.cancelled = false;
        this.finished = false;
        this.networkStarted = false;
        this.context = context;
        this.callbacks = callbacks;
        const url = context?.url;
        const namespace = safeNamespace(getPlaybackContext?.());
        const actualRange = Number(context?.rangeStart || 0) > 0 || Number(context?.rangeEnd || 0) > Number(context?.rangeStart || 0);
        if (!namespace || !vodFragment(context, getPlayer) || actualRange || !cacheableUrl(url, allowLoopbackHttp)) {
          this.loadNetwork(context, loaderConfig, callbacks, requestId);
          return;
        }

        let read;
        try {
          read = bridge.hlsSegmentCacheGet(url, {
            namespace,
            requestHeaders: context.headers || {},
            rangeStart: context.rangeStart,
            rangeEnd: context.rangeEnd,
          });
        } catch {
          read = Promise.reject(new Error('segment cache read failed'));
        }
        Promise.resolve(read).then(bytes => {
          if (this.cancelled || requestId !== this.requestId) return;
          const data = exactArrayBuffer(bytes);
          if (!data || !data.byteLength) {
            onMetric('miss');
            this.loadNetwork(context, loaderConfig, callbacks, requestId);
            return;
          }
          const now = typeof performance === 'undefined' ? Date.now() : performance.now();
          Object.assign(this.stats, { aborted: false, loaded: data.byteLength, total: data.byteLength, retry: 0, chunkCount: 1 });
          this.stats.loading ||= {};
          Object.assign(this.stats.loading, { start: now, first: now, end: now });
          this.stats.parsing ||= {};
          Object.assign(this.stats.parsing, { start: now, end: now });
          this.stats.buffering ||= {};
          Object.assign(this.stats.buffering, { start: now, first: now, end: now });
          this.cachedHeaders = { 'content-length': String(data.byteLength), 'cache-control': 'public' };
          onMetric('hit', { bytes: data.byteLength });
          this.finished = true;
          callbacks.onSuccess({ url, data, code: 200 }, this.stats, context, null);
        }).catch(() => {
          if (!this.cancelled && requestId === this.requestId) {
            onMetric('read-error');
            this.loadNetwork(context, loaderConfig, callbacks, requestId);
          }
        });
      }

      loadNetwork(context, loaderConfig, callbacks, requestId) {
        if (this.cancelled || requestId !== this.requestId) return;
        this.networkStarted = true;
        this.delegate.load(context, loaderConfig, {
          onProgress: callbacks.onProgress,
          onError: (response, ctx, details, stats) => {
            if (requestId !== this.requestId) return;
            this.finished = true;
            callbacks.onError(response, ctx, details, stats);
          },
          onAbort: (stats, ctx, details) => {
            if (requestId !== this.requestId) return;
            this.finished = true;
            callbacks.onAbort?.(stats, ctx, details);
          },
          onTimeout: (stats, ctx, details) => {
            if (requestId !== this.requestId) return;
            this.finished = true;
            callbacks.onTimeout(stats, ctx, details);
          },
          onSuccess: (response, stats, ctx, details) => {
            if (requestId !== this.requestId || this.cancelled) return;
            this.finished = true;
            const namespace = safeNamespace(getPlaybackContext?.());
            const currentContext = this.context || context;
            const isCompletePublicSegment = namespace && vodFragment(currentContext, getPlayer) &&
              !Number(currentContext.rangeStart || 0) && !Number(currentContext.rangeEnd || 0) &&
              response?.code === 200 && response.data instanceof ArrayBuffer && response.data.byteLength > 0 &&
              details?.getResponseHeader;
            if (isCompletePublicSegment) {
              const record = {
                url: currentContext.url,
                namespace,
                data: response.data,
                status: response.code,
                cacheControl: details.getResponseHeader('cache-control') || '',
                vary: details.getResponseHeader('vary') || '',
                setCookie: details.getResponseHeader('set-cookie') || '',
                contentRange: details.getResponseHeader('content-range') || '',
                requestHeaders: currentContext.headers || {},
                rangeStart: currentContext.rangeStart,
                rangeEnd: currentContext.rangeEnd,
              };
              try { Promise.resolve(bridge.hlsSegmentCachePut(record)).then(stored => { if (stored) onMetric('write', { bytes: response.data.byteLength }); }).catch(() => {}); }
              catch { /* a cache failure must not interrupt the original playback response */ }
            }
            callbacks.onSuccess(response, stats, ctx, details);
          },
        });
      }

      abort() {
        if (this.cancelled || this.finished) return;
        this.cancelled = true;
        this.requestId++;
        if (this.networkStarted) this.delegate.abort();
        else {
          this.stats.aborted = true;
          this.callbacks?.onAbort?.(this.stats, this.context, null);
        }
      }

      destroy() {
        this.cancelled = true;
        this.requestId++;
        this.delegate.destroy?.();
      }
    };
  }

  return { createLoader, safeNamespace, cacheableUrl, vodFragment };
});
