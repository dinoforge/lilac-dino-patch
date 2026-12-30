// Bounded, per-episode availability checks. The check callback performs metadata-only
// lookups; it must never download a subtitle file just to paint a list badge.
(function installEpisodeSubtitleAvailability(root) {
  'use strict';

  const DEFAULT_TTL_MS = 10 * 60 * 1000;
  const DEFAULT_MAX_ENTRIES = 256;
  const DEFAULT_CONCURRENCY = 2;

  function createEpisodeSubtitleAvailability({ check, now = Date.now, ttlMs = DEFAULT_TTL_MS,
    maxEntries = DEFAULT_MAX_ENTRIES, maxConcurrent = DEFAULT_CONCURRENCY } = {}) {
    if (typeof check !== 'function') throw new TypeError('A metadata-only subtitle checker is required.');
    const cache = new Map();
    const jobs = new Map();
    const queue = [];
    const ownerJobs = new Map();
    let active = 0;
    let nextRequestId = 0;

    const touch = (map, key, value) => { map.delete(key); map.set(key, value); };
    const rememberOwner = (owner, job, listener) => {
      if (owner == null) return;
      const token = String(owner);
      job.owners.add(token);
      if (typeof listener === 'function') {
        let listeners = job.listeners.get(token);
        if (!listeners) job.listeners.set(token, listeners = new Set());
        listeners.add(listener);
      }
      let owned = ownerJobs.get(token);
      if (!owned) ownerJobs.set(token, owned = new Set());
      owned.add(job);
    };
    const notify = job => {
      const snapshot = job.snapshot();
      for (const listeners of job.listeners.values()) for (const listener of listeners) {
        try { listener(snapshot, job.key); } catch { /* UI updates cannot break a lookup. */ }
      }
    };
    const publish = (job, phase, result = null) => {
      job.phase = phase;
      if (result) job.result = result;
      notify(job);
    };
    const clearOwners = job => {
      for (const owner of job.owners) {
        const owned = ownerJobs.get(owner);
        owned?.delete(job);
        if (!owned?.size) ownerJobs.delete(owner);
      }
      job.owners.clear();
      job.listeners.clear();
    };
    const pump = () => {
      while (active < maxConcurrent && queue.length) {
        queue.sort((a, b) => b.priority - a.priority || a.sequence - b.sequence);
        const job = queue.shift();
        if (job.settled || !job.owners.size) {
          job.finish(null);
          continue;
        }
        job.started = true;
        job.controller = new AbortController();
        job.requestId = `episode-subtitle-${++nextRequestId}`;
        active++;
        publish(job, 'checking');
        Promise.resolve().then(() => check(job.identity, { signal: job.controller.signal, requestId: job.requestId }))
          .then(result => {
            if (job.controller.signal.aborted || !job.owners.size) return null;
            const entry = { key: job.key, status: 'complete', checkedAt: now(), result: result || null };
            touch(cache, job.key, entry);
            while (cache.size > maxEntries) cache.delete(cache.keys().next().value);
            publish(job, 'complete', result || null);
            return result || null;
          })
          .catch(error => {
            if (!job.controller.signal.aborted && job.owners.size) publish(job, 'error', { error: String(error?.message || error) });
            return null;
          })
          .finally(() => {
            active = Math.max(0, active - 1);
            job.finish(job.result);
            pump();
          });
      }
    };

    function checkEpisode(identity, { owner = '', priority = 0, refresh = false, onUpdate } = {}) {
      if (!identity || typeof identity.key !== 'string' || !identity.key) return Promise.resolve(null);
      const cached = cache.get(identity.key);
      if (!refresh && cached && now() - cached.checkedAt < ttlMs) {
        touch(cache, identity.key, cached);
        try { onUpdate?.({ key: identity.key, status: cached.status, checkedAt: cached.checkedAt, result: cached.result }, identity.key); } catch {}
        return Promise.resolve(cached.result);
      }
      let job = jobs.get(identity.key);
      // An ownerless running request is being aborted. A later view that asks
      // for the same episode must get fresh work instead of joining that
      // already-cancelled promise while the provider settles asynchronously.
      if (job?.started && job.controller?.signal.aborted) {
        if (jobs.get(identity.key) === job) jobs.delete(identity.key);
        job = null;
      }
      if (!job) {
        let resolve;
        const promise = new Promise(done => { resolve = done; });
        job = {
          key: identity.key, identity, priority: Number(priority) || 0, sequence: ++nextRequestId,
          owners: new Set(), listeners: new Map(), started: false, settled: false, result: null,
          promise, controller: null, requestId: '', phase: 'queued',
          finish(value) {
            if (job.settled) return;
            job.settled = true;
            if (jobs.get(job.key) === job) jobs.delete(job.key);
            clearOwners(job);
            resolve(value);
          },
          snapshot() { return { key: job.key, status: job.phase, result: job.result, requestId: job.requestId }; }
        };
        jobs.set(identity.key, job);
        queue.push(job);
      } else if (!job.started) job.priority = Math.max(job.priority, Number(priority) || 0);
      rememberOwner(owner, job, onUpdate);
      notify(job);
      pump();
      return job.promise;
    }

    function cancelOwner(owner) {
      const token = String(owner ?? ''), owned = ownerJobs.get(token);
      if (!owned) return 0;
      const canceled = [...owned];
      ownerJobs.delete(token);
      for (const job of canceled) {
        job.owners.delete(token);
        job.listeners.delete(token);
        if (job.owners.size) continue;
        if (job.started) job.controller?.abort();
        else {
          const index = queue.indexOf(job);
          if (index >= 0) queue.splice(index, 1);
          job.finish(null);
        }
      }
      pump();
      return canceled.length;
    }

    function get(key) {
      const job = jobs.get(key);
      if (job) return job.snapshot();
      const entry = cache.get(key);
      if (!entry) return null;
      if (now() - entry.checkedAt >= ttlMs) { cache.delete(key); return null; }
      touch(cache, key, entry);
      return { ...entry };
    }

    return { check: checkEpisode, cancelOwner, get, stats: () => ({ active, queued: queue.length, cached: cache.size, pending: jobs.size }) };
  }

  const api = { createEpisodeSubtitleAvailability, DEFAULT_TTL_MS, DEFAULT_MAX_ENTRIES, DEFAULT_CONCURRENCY };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.LilacEpisodeSubtitleAvailability = api;
})(typeof window !== 'undefined' ? window : globalThis);
