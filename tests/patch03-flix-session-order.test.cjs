'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const candidatePath = path.join(__dirname, '..', 'patches', 'patch03', 'flix-proxy-v065.cjs');

function loadCandidateInternals() {
  const moduleObject = { exports: {} };
  const source = fs.readFileSync(candidatePath, 'utf8');
  const exposeInternals = '\nmodule.exports.__test = { sessions, rewrite, createSegmentTask, fetchSegment, cancelSegmentTask, primeFlix, inFlight, primed, heldLists, primedSessions, MAX_SESSIONS, SESSION_RECENT_GRACE_MS, pruneSessions, createSession, trackSessionRequest, closeFlixProxy };\n';
  new Function('require', 'module', 'exports', `${source}${exposeInternals}`)(
    require, moduleObject, moduleObject.exports
  );
  return moduleObject.exports.__test;
}

function playlist(start, count = 6) {
  return ['#EXTM3U', ...Array.from({ length: count }, (_, index) => `segment-${start + index}.ts`)].join('\n');
}

test('rolling Flix playlists retain only a bounded window of segment order metadata', () => {
  const { sessions, rewrite } = loadCandidateInternals();
  const id = 'test-session';
  const base = 'https://media.example/live/index.m3u8';
  const data = { order: new Map() };
  sessions.set(id, data);

  for (let start = 0; start < 50; start++) rewrite(playlist(start), base, id, 8123);

  assert.ok(data.order.size <= 18, `expected at most 3 six-segment playlists, got ${data.order.size}`);
  assert.equal(data.order.has('https://media.example/live/segment-0.ts'), false);
  assert.equal(data.order.has('https://media.example/live/segment-47.ts'), true,
    'the newest retained prior playlist remains available for in-flight player requests');
  assert.equal(data.order.has('https://media.example/live/segment-54.ts'), true);
  assert.equal(data.orderSnapshots.length, 3);
});

test('repeated identical playlists do not retain duplicate order snapshots', () => {
  const { sessions, rewrite } = loadCandidateInternals();
  const id = 'test-session';
  const base = 'https://media.example/vod/index.m3u8';
  const data = { order: new Map() };
  sessions.set(id, data);
  const body = playlist(1);

  for (let count = 0; count < 100; count++) rewrite(body, base, id, 8123);

  assert.equal(data.order.size, 6);
  assert.equal(data.orderSnapshots.length, 1);
});

function deferredFetch() {
  let startedResolve;
  let responseResolve;
  const started = new Promise(resolve => { startedResolve = resolve; });
  const response = new Promise(resolve => { responseResolve = resolve; });
  const fetch = async (_url, { signal }) => {
    startedResolve();
    return new Promise((resolve, reject) => {
      const onAbort = () => {
        const error = new Error('cancelled');
        error.name = 'AbortError';
        reject(error);
      };
      signal?.addEventListener('abort', onAbort, { once: true });
      response.then(body => {
        signal?.removeEventListener('abort', onAbort);
        resolve(new Response(body, { status: 200 }));
      });
    });
  };
  return { fetch, started, respond: () => responseResolve(Buffer.from('segment')) };
}

test('foreground playback promotes and shares a primed request across playlist replacement', async () => {
  const internals = loadCandidateInternals();
  const originalFetch = global.fetch;
  const pending = deferredFetch();
  global.fetch = pending.fetch;
  const id = 'shared-session';
  const target = 'https://media.example/live/segment-10.webp';
  internals.sessions.set(id, { pk: '', headers: {}, order: new Map() });
  const proxySegment = `http://127.0.0.1:8123/__flix/${id}/${Buffer.from(target).toString('base64url')}`;

  try {
    assert.equal(internals.primeFlix([proxySegment]), 1);
    const task = internals.primed.get(target);
    await pending.started;
    const playback = internals.fetchSegment(target, {});
    assert.equal(task.prefetch, false);

    internals.primeFlix([]);
    assert.equal(task.controller.signal.aborted, false,
      'replacing the upcoming playlist cannot cancel a segment promoted to playback');
    pending.respond();
    assert.deepEqual((await playback).raw, Buffer.from('segment'));
  } finally {
    global.fetch = originalFetch;
    internals.closeFlixProxy();
  }
});

test('replacing upcoming episodes cancels only still-prefetched requests', async () => {
  const internals = loadCandidateInternals();
  const originalFetch = global.fetch;
  const pending = deferredFetch();
  global.fetch = pending.fetch;
  const id = 'episode-change-session';
  const target = 'https://media.example/live/segment-20.webp';
  internals.sessions.set(id, { pk: '', headers: {}, order: new Map() });
  const proxySegment = `http://127.0.0.1:8123/__flix/${id}/${Buffer.from(target).toString('base64url')}`;

  try {
    internals.primeFlix([proxySegment]);
    const task = internals.primed.get(target);
    await pending.started;
    internals.primeFlix([]);
    assert.equal(task.controller.signal.aborted, true);
    assert.equal(internals.primed.size, 0);
    assert.equal(internals.inFlight.has(target), false);
  } finally {
    global.fetch = originalFetch;
    internals.closeFlixProxy();
  }
});

test('session pruning keeps the active and upcoming sessions and removes held playlists for the oldest idle session', () => {
  const internals = loadCandidateInternals();
  const { sessions, heldLists, primedSessions, MAX_SESSIONS, createSession, closeFlixProxy } = internals;
  const activeId = 'active-session';
  const upcomingId = 'upcoming-session';
  sessions.set(activeId, { active: 1, pendingRequests: 0, lastUsedAt: 1, order: new Map() });
  sessions.set(upcomingId, { active: 0, pendingRequests: 0, lastUsedAt: 2, order: new Map() });
  primedSessions.add(upcomingId);

  for (let index = 0; index < MAX_SESSIONS - 2; index++) {
    const id = `idle-${index}`;
    sessions.set(id, { active: 0, pendingRequests: 0, lastUsedAt: 10 + index, order: new Map() });
    if (index === 0) heldLists.set('held-old-playlist', { session: id, upstream: {}, raw: Buffer.alloc(0) });
  }

  try {
    const newestId = createSession({ pk: '', headers: {} });
    assert.equal(sessions.size, MAX_SESSIONS);
    assert.equal(sessions.has(activeId), true);
    assert.equal(sessions.has(upcomingId), true);
    assert.equal(sessions.has(newestId), true);
    assert.equal(sessions.has('idle-0'), false, 'the least recently used idle session is evicted first');
    assert.equal(heldLists.has('held-old-playlist'), false, 'held playlist data is released with its session');
  } finally {
    closeFlixProxy();
  }
});

test('session pruning never evicts in-flight requests and trims them after they finish', () => {
  const internals = loadCandidateInternals();
  const { sessions, MAX_SESSIONS, createSession, trackSessionRequest, pruneSessions, closeFlixProxy } = internals;
  const response = new (require('node:events').EventEmitter)();
  const pendingId = 'pending-session';
  sessions.set(pendingId, { active: 0, pendingRequests: 0, lastUsedAt: 1, order: new Map() });
  trackSessionRequest(sessions.get(pendingId), response);
  for (let index = 1; index < MAX_SESSIONS; index++) {
    const id = `busy-${index}`;
    sessions.set(id, { active: 1, pendingRequests: 0, lastUsedAt: index, order: new Map() });
  }

  try {
    const newestId = createSession({ pk: '', headers: {} });
    assert.equal(sessions.size, MAX_SESSIONS + 1, 'the soft cap does not break a new stream when all old sessions are busy');
    assert.equal(sessions.has(pendingId), true);
    assert.equal(sessions.has(newestId), true);

    response.emit('finish');
    assert.equal(sessions.get(pendingId).pendingRequests, 0);
    sessions.get('busy-1').active = 0;
    assert.equal(pruneSessions(), 1);
    assert.equal(sessions.size, MAX_SESSIONS);
    assert.equal(sessions.has('busy-1'), false);
  } finally {
    closeFlixProxy();
  }
});

test('recent sessions survive the startup grace and are pruned after becoming idle', () => {
  const internals = loadCandidateInternals();
  const { sessions, MAX_SESSIONS, SESSION_RECENT_GRACE_MS, pruneSessions, closeFlixProxy } = internals;
  const now = 100000000;
  for (let index = 0; index <= MAX_SESSIONS; index++) {
    sessions.set(`recent-${index}`, { active: 0, pendingRequests: 0, lastUsedAt: now - 1000, order: new Map() });
  }

  try {
    assert.equal(pruneSessions(null, now), 0, 'a player session touched recently must not be evicted during startup');
    assert.equal(sessions.size, MAX_SESSIONS + 1);
    assert.equal(pruneSessions(null, now + SESSION_RECENT_GRACE_MS + 1), 1);
    assert.equal(sessions.size, MAX_SESSIONS);
  } finally {
    closeFlixProxy();
  }
});
