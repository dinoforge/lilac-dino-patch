'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const {
  episodeIdentity,
  episodeNumber,
  statusLabel,
  countSummary
} = require('../patches/patch03/modules/episode-subtitle-availability-ui.js');
const { createEpisodeSubtitleAvailability } = require('../src/episode-subtitle-availability.js');

function createSubtitleUiHarness(episodes) {
  class Element {
    constructor() { this.dataset = {}; this.attributes = {}; this.children = []; this._textContent = ''; this.textWriteCount = 0; this.disabled = false; }
    get textContent() { return this._textContent; }
    set textContent(value) { this._textContent = String(value); this.textWriteCount++; }
    setAttribute(name, value) { this.attributes[name] = String(value); }
    append(...children) { this.children.push(...children); }
    remove() { this.removed = true; }
  }
  const stateNodes = episodes.map((_, index) => {
    const stateNode = new Element();
    stateNode.id = `episode-subtitle-state-${index + 1}`;
    return stateNode;
  });
  const buttons = episodes.map((_, index) => {
    const row = { querySelector: selector => selector === '.dino-episode-subtitle-state' ? stateNodes[index] : null };
    const button = new Element();
    button.dataset.subtitleIndex = String(index);
    button.closest = selector => selector === '.episode-row' ? row : null;
    return button;
  });
  const head = { insertAdjacentElement(_position, element) { this.toolbar = element; } };
  const section = {
    querySelectorAll: selector => selector === '.dino-episode-subtitle-check' ? buttons : [],
    querySelector: selector => selector === '.episode-block-head' ? head : null
  };
  const requests = [], cancelled = [];
  const anime = { provider: 'reanime', id: 'work-1', title: '작품' };
  const summaryTimers = new Map();
  let summaryTimerSequence = 0;
  const root = {
    document: { createElement: () => new Element() },
    LilacEpisodeSubtitleAvailability: { createEpisodeSubtitleAvailability },
    setTimeout: callback => {
      const id = ++summaryTimerSequence;
      summaryTimers.set(id, callback);
      return id;
    },
    clearTimeout: id => summaryTimers.delete(id),
    lilac: {
      dinoPatch03SubtitleAvailability: ({ requestId }) => new Promise(resolve => requests.push({ requestId, resolve })),
      cancelDinoPatch03SubtitleAvailability: requestId => cancelled.push(requestId)
    }
  };
  const sourcePath = path.join(__dirname, '..', 'patches', 'patch03', 'modules', 'episode-subtitle-availability-ui.js');
  const context = vm.createContext({ window: root });
  vm.runInContext(fs.readFileSync(sourcePath, 'utf8'), context);
  const ui = root.__dinoPatch03EpisodeSubtitleAvailability;
  ui.mount(section, { anime, episodes });
  return {
    ui, anime, section, buttons, stateNodes,
    bulk: head.toolbar.children[0], summary: head.toolbar.children[1], requests, cancelled,
    pendingSummaryUpdates: () => summaryTimers.size,
    flushSummaryUpdates: () => {
      while (summaryTimers.size) {
        const [id, callback] = summaryTimers.entries().next().value;
        summaryTimers.delete(id);
        callback();
      }
    }
  };
}

const nextTurn = () => new Promise(resolve => setImmediate(resolve));

test('subtitle availability identity keeps provider, season, format and episode separate', () => {
  const anime = { provider: 'reanime', id: 'work-1', title: 'Frieren', seasonYear: 2023, format: 'TV' };
  const first = episodeIdentity(anime, { number: 1, name: 'Episode 1' });
  const second = episodeIdentity(anime, { number: 2, name: 'Episode 2' });
  const otherSeason = episodeIdentity({ ...anime, seasonYear: 2024 }, { number: 1, name: 'Episode 1' });
  const winter2023 = episodeIdentity({ ...anime, season: 'WINTER', seasonYear: 2023 }, { number: 1, name: 'Episode 1' });
  const sameSeasonDifferentYear = episodeIdentity({ ...anime, season: 'WINTER', seasonYear: 2024 }, { number: 1, name: 'Episode 1' });
  const sameNumberDifferentProviderEpisode = episodeIdentity(anime, { id: 'special-1', number: 1, name: 'Episode 1' });
  const otherProvider = episodeIdentity({ ...anime, provider: 'miruro' }, { number: 1, name: 'Episode 1' });

  assert.equal(first.number, 1);
  assert.notEqual(first.key, second.key);
  assert.notEqual(first.key, otherSeason.key);
  assert.notEqual(winter2023.key, sameSeasonDifferentYear.key);
  assert.notEqual(first.key, sameNumberDifferentProviderEpisode.key);
  assert.notEqual(first.key, otherProvider.key);
  assert.equal(first.anime.provider, 'reanime');
  assert.equal(first.episode.number, 1);
});

test('episode number parser accepts the provider title forms used by the episode list', () => {
  assert.equal(episodeNumber({ name: 'EP. 12' }), 12);
  assert.equal(episodeNumber({ title: 'Episode 3.5' }), 3.5);
  assert.equal(episodeNumber({ name: 'OVA Special' }), 0);
});

test('availability status labels distinguish found, absent, unknown, queued and failed checks', () => {
  assert.equal(statusLabel({ status: 'complete', result: { status: 'found' } }), '한글 자막 있음');
  assert.equal(statusLabel({ status: 'complete', result: { status: 'found', sources: ['RE:Anime', 'Miruro', 'RE:Anime', '', 2] } }), '한글 자막 있음 · RE:Anime, Miruro');
  assert.equal(statusLabel({ status: 'complete', result: { status: 'found', sources: ['RE:Anime', 'Miruro', '링크애니', '애니24'] } }), '한글 자막 있음 · RE:Anime, Miruro, 링크애니 외 1곳');
  assert.equal(statusLabel({ status: 'complete', result: { status: 'not-found' } }), '한글 자막 없음');
  assert.equal(statusLabel({ status: 'complete', result: { status: 'unknown' } }), '확인 필요');
  assert.equal(statusLabel({ status: 'queued' }), '확인 대기');
  assert.equal(statusLabel({ status: 'checking' }), '확인 중');
  assert.equal(statusLabel({ status: 'error', result: { reason: 'rate-limited' } }), '요청 대기');
  assert.equal(statusLabel({ status: 'error' }), '확인 실패');
  assert.equal(statusLabel({ status: 'complete', result: { status: 'error', reason: 'provider-request-failed' } }), '확인 실패');
  assert.equal(statusLabel({ status: 'complete', result: { status: 'error', reason: 'rate-limited' } }), '요청 대기');
});

test('visible-page count summary retains all outcome buckets', () => {
  const result = countSummary([
    { status: 'complete', result: { status: 'found' } },
    { status: 'complete', result: { status: 'not-found' } },
    { status: 'complete', result: { status: 'unknown' } },
    { status: 'error', result: { reason: 'provider-request-failed' } },
    { status: 'complete', result: { status: 'error', reason: 'rate-limited' } },
    null
  ]);

  assert.equal(result, '자막 제공 여부만 확인 · 재생 자막 선택은 바꾸지 않음 · 6개 표시 · 있음 1 · 없음 1 · 확인 필요 1 · 실패 2 · 미확인 1');
});

test('a new visible-page owner starts fresh work after the prior owner cancels the same in-flight episode', async () => {
  const calls = [];
  const availability = createEpisodeSubtitleAvailability({
    maxConcurrent: 1,
    check: (identity, options) => new Promise(resolve => calls.push({ identity, options, resolve }))
  });
  const identity = { key: 'reanime:work-1:episode-4', request: { provider: 'reanime', number: 4 } };
  const abandoned = availability.check(identity, { owner: 'old-page' });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(calls.length, 1);

  availability.cancelOwner('old-page');
  assert.equal(calls[0].options.signal.aborted, true);
  const current = availability.check(identity, { owner: 'current-page' });
  assert.equal(availability.stats().queued, 1, 'the new owner is queued behind the settling cancelled request');

  calls[0].resolve({ status: 'found', marker: 'stale' });
  assert.equal(await abandoned, null, 'cancelled work does not publish a stale result');
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(calls.length, 2, 'the new owner receives its own provider request');
  assert.equal(calls[1].options.signal.aborted, false);
  calls[1].resolve({ status: 'found', marker: 'current' });
  assert.deepEqual(await current, { status: 'found', marker: 'current' });
  assert.deepEqual(availability.get(identity.key).result, { status: 'found', marker: 'current' });
});

test('row cancellation removes only its consumer while a joined batch keeps the lookup', async () => {
  const episode = { provider: 'reanime', id: 'episode-1', number: 1, name: '1화' };
  const harness = createSubtitleUiHarness([episode]);
  const { ui, anime, buttons: [button], stateNodes: [stateNode], bulk, requests, cancelled } = harness;
  button.onclick();
  await nextTurn();
  assert.equal(requests.length, 1);
  assert.equal(ui.service.get(episodeIdentity(anime, episode).key)?.status, 'checking');

  const batch = bulk.onclick();
  await nextTurn();
  assert.equal(requests.length, 1, 'the batch shares the provider lookup already in flight');
  button.onclick();
  assert.deepEqual(cancelled, [], 'cancelling the row owner does not abort the batch owner');
  assert.equal(button.textContent, '일괄 항목 취소');
  assert.equal(button.disabled, false, 'the row control can cancel its batch consumer for this episode only');

  requests[0].resolve({ status: 'found', sources: ['RE:Anime'] });
  await batch;
  await nextTurn();
  assert.equal(button.textContent, '확인');
  assert.equal(stateNode.textContent, '한글 자막 있음 · RE:Anime');
  assert.equal(ui.service.stats().active, 0);
});

test('a row control cancels only its own batch item and leaves the rest of the batch running', async () => {
  const episodes = [
    { provider: 'reanime', id: 'episode-1', number: 1, name: '1화' },
    { provider: 'reanime', id: 'episode-2', number: 2, name: '2화' }
  ];
  const { ui, anime, buttons, stateNodes, bulk, requests, cancelled } = createSubtitleUiHarness(episodes);
  const batch = bulk.onclick();
  await nextTurn();
  assert.equal(requests.length, 2);

  buttons[0].onclick();
  assert.deepEqual(cancelled, [requests[0].requestId], 'only the first episode consumer is cancelled');
  assert.equal(buttons[0].textContent, '취소 중');
  assert.equal(buttons[1].textContent, '일괄 항목 취소');
  assert.equal(bulk.dataset.running, 'true', 'the batch remains active for its other episode');

  requests[0].resolve({ status: 'found', sources: ['stale'] });
  await nextTurn();
  assert.equal(buttons[0].textContent, '확인');
  assert.equal(stateNodes[0].textContent, '미확인', 'a cancelled batch item does not publish its late result');
  assert.equal(bulk.dataset.running, 'true');

  requests[1].resolve({ status: 'found', sources: ['Miruro'] });
  await batch;
  await nextTurn();
  assert.equal(stateNodes[1].textContent, '한글 자막 있음 · Miruro');
  assert.equal(bulk.dataset.running, undefined);
  assert.equal(ui.service.stats().active, 0);
});

test('batch cancellation removes only its consumer while an active row check continues', async () => {
  const episode = { provider: 'reanime', id: 'episode-1', number: 1, name: '1화' };
  const harness = createSubtitleUiHarness([episode]);
  const { ui, buttons: [button], stateNodes: [stateNode], bulk, requests, cancelled } = harness;
  button.onclick();
  await nextTurn();
  const batch = bulk.onclick();
  await nextTurn();
  assert.equal(requests.length, 1);

  await bulk.onclick();
  assert.deepEqual(cancelled, [], 'cancelling the batch leaves the row owner attached to the provider request');
  assert.equal(bulk.dataset.running, undefined);
  assert.equal(button.textContent, '취소');
  assert.equal(button.disabled, false);
  assert.equal(ui.service.stats().active, 1);

  requests[0].resolve({ status: 'found', sources: ['Miruro'] });
  await batch;
  await nextTurn();
  assert.equal(button.textContent, '확인');
  assert.equal(stateNode.textContent, '한글 자막 있음 · Miruro');
  assert.equal(ui.service.stats().active, 0);
});

test('a cancelled batch cannot overwrite or stop a fresh batch while an old provider result settles', async () => {
  const episode = { provider: 'reanime', id: 'episode-1', number: 1, name: '1화' };
  const harness = createSubtitleUiHarness([episode]);
  const { ui, anime, buttons: [button], bulk, requests, cancelled } = harness;
  const oldBatch = bulk.onclick();
  await nextTurn();
  assert.equal(requests.length, 1);
  await bulk.onclick();
  assert.deepEqual(cancelled, [requests[0].requestId]);

  const currentBatch = bulk.onclick();
  await nextTurn();
  assert.equal(requests.length, 2, 'a fresh owner gets a separate request while the cancelled provider call settles');
  assert.notEqual(requests[0].requestId, requests[1].requestId);
  requests[0].resolve({ status: 'found', marker: 'stale' });
  await oldBatch;
  await nextTurn();
  assert.equal(bulk.dataset.running, 'true', 'the earlier batch completion does not clear the newer batch state');
  assert.equal(button.textContent, '일괄 항목 취소');

  requests[1].resolve({ status: 'found', sources: ['RE:Anime'], marker: 'current' });
  await currentBatch;
  await nextTurn();
  assert.deepEqual(ui.service.get(episodeIdentity(anime, episode).key).result,
    { status: 'found', sources: ['RE:Anime'], marker: 'current' });
  assert.equal(button.textContent, '확인');
  assert.equal(bulk.dataset.running, undefined);
});

test('a previous episode-list mount cannot repaint the new mount after a stale response', async () => {
  const oldEpisode = { provider: 'reanime', id: 'episode-old', number: 1, name: '1화' };
  const currentEpisode = { provider: 'reanime', id: 'episode-current', number: 2, name: '2화' };
  const harness = createSubtitleUiHarness([oldEpisode]);
  const { ui, anime, section, buttons: [button], stateNodes: [stateNode], requests, cancelled } = harness;
  button.onclick();
  await nextTurn();
  assert.equal(requests.length, 1);

  ui.mount(section, { anime, episodes: [currentEpisode] });
  assert.deepEqual(cancelled, [requests[0].requestId], 'leaving the episode list cancels its old consumer');
  button.onclick();
  await nextTurn();
  assert.equal(requests.length, 2, 'the new episode receives its own provider lookup');
  assert.equal(stateNode.textContent, '확인 중');

  requests[0].resolve({ status: 'found', sources: ['stale source'] });
  await nextTurn();
  assert.equal(stateNode.textContent, '확인 중', 'the prior mount cannot overwrite the new episode state');
  assert.equal(button.textContent, '취소');

  requests[1].resolve({ status: 'found', sources: ['Miruro'] });
  await nextTurn();
  assert.equal(stateNode.textContent, '한글 자막 있음 · Miruro');
  assert.equal(button.textContent, '확인');
});

test('batch completion coalesces aggregate live-summary writes', async () => {
  const episodes = [
    { provider: 'reanime', id: 'episode-1', number: 1, name: '1화' },
    { provider: 'reanime', id: 'episode-2', number: 2, name: '2화' }
  ];
  const harness = createSubtitleUiHarness(episodes);
  const { bulk, requests, summary, pendingSummaryUpdates, flushSummaryUpdates } = harness;
  flushSummaryUpdates();

  const batch = bulk.onclick();
  await nextTurn();
  assert.equal(requests.length, 2);
  flushSummaryUpdates();
  const writesBeforeCompletion = summary.textWriteCount;

  for (const request of requests) request.resolve({ status: 'found', sources: ['RE:Anime'] });
  await batch;
  await nextTurn();
  assert.equal(pendingSummaryUpdates(), 1, 'the batch schedules one aggregate update for all completed rows');
  flushSummaryUpdates();

  assert.equal(summary.textWriteCount - writesBeforeCompletion, 1);
  assert.match(summary.textContent, /있음 2/);
});
