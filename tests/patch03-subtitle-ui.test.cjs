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

test('bulk subtitle checks join an active row check instead of cancelling it', async () => {
  class Element {
    constructor() { this.dataset = {}; this.attributes = {}; this.children = []; this.textContent = ''; this.disabled = false; }
    setAttribute(name, value) { this.attributes[name] = String(value); }
    append(...children) { this.children.push(...children); }
    remove() { this.removed = true; }
  }
  const stateNode = new Element();
  stateNode.id = 'episode-subtitle-state-1';
  const row = { querySelector: selector => selector === '.dino-episode-subtitle-state' ? stateNode : null };
  const button = new Element();
  button.dataset.subtitleIndex = '0';
  button.closest = selector => selector === '.episode-row' ? row : null;
  const head = { insertAdjacentElement(_position, element) { this.toolbar = element; } };
  const section = {
    querySelectorAll: selector => selector === '.dino-episode-subtitle-check' ? [button] : [],
    querySelector: selector => selector === '.episode-block-head' ? head : null
  };
  const requests = [], cancelled = [];
  const root = {
    document: { createElement: () => new Element() },
    LilacEpisodeSubtitleAvailability: { createEpisodeSubtitleAvailability },
    lilac: {
      dinoPatch03SubtitleAvailability: ({ requestId }) => new Promise(resolve => requests.push({ requestId, resolve })),
      cancelDinoPatch03SubtitleAvailability: requestId => cancelled.push(requestId)
    }
  };
  const sourcePath = path.join(__dirname, '..', 'patches', 'patch03', 'modules', 'episode-subtitle-availability-ui.js');
  const context = vm.createContext({ window: root });
  vm.runInContext(fs.readFileSync(sourcePath, 'utf8'), context);
  const ui = root.__dinoPatch03EpisodeSubtitleAvailability;
  const anime = { provider: 'reanime', id: 'work-1', title: '작품' };
  const episode = { provider: 'reanime', id: 'episode-1', number: 1, name: '1화' };
  ui.mount(section, {
    anime,
    episodes: [episode]
  });

  button.onclick();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(requests.length, 1);
  assert.equal(ui.service.get(episodeIdentity(anime, episode).key)?.status, 'checking');

  const bulk = head.toolbar.children[0];
  const batch = bulk.onclick();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(requests.length, 1, 'the batch shares the provider lookup already in flight');
  assert.deepEqual(cancelled, [], 'joining the batch does not cancel the row owner');

  requests[0].resolve({ status: 'found', sources: ['RE:Anime'] });
  await batch;
  assert.equal(button.textContent, '확인');
  assert.equal(stateNode.textContent, '한글 자막 있음 · RE:Anime');
  assert.equal(ui.service.stats().active, 0);
});
