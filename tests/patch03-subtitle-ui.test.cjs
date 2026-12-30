'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  episodeIdentity,
  episodeNumber,
  statusLabel,
  countSummary
} = require('../patches/patch03/modules/episode-subtitle-availability-ui.js');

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
