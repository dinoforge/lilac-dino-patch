'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const info = require('../src/detail-playback-info.js');

const anime = { provider: 'miruro', id: 'series-1', mal_id: 'miruro:series-1', year: 2026, season: 'FALL', type: 'TV' };
const episodes = [
  { provider: 'miruro', id: 'ep-1', number: 1, playable: true },
  { provider: 'miruro', id: 'ep-2', number: 2, playable: true }
];

test('detail summary uses only the actually loaded episode list', () => {
  const result = info.summarize({ ...anime, availableEpisodes: 24 }, episodes, []);
  assert.deepEqual(result, {
    lookupStatus: 'loaded', episodeCount: 2, latestEpisodeNumber: 2,
    resolution: '', format: '', qualityEpisode: null, resume: null,
    playbackStatus: 'unchecked', playbackEpisode: null
  });
  assert.equal(info.summarize(anime, null, []).lookupStatus, 'unqueried');
  assert.equal(info.summarize(anime, { error: true }, []).lookupStatus, 'failed');
  assert.deepEqual(info.summarize(anime, { episodes: [] }, []), {
    lookupStatus: 'loaded', episodeCount: 0, latestEpisodeNumber: null,
    resolution: '', format: '', qualityEpisode: null, resume: null,
    playbackStatus: 'none', playbackEpisode: null
  });
});

test('resume history is isolated to the selected source work, season, provider and episode', () => {
  const history = [
    { updated: 8, progress: 52, episode: episodes[1], anime, positionSeconds: 755,
      playbackInfo: { provider: 'miruro', sourceId: 'series-1', width: 1920, height: 1080, format: 'HLS' } },
    { updated: 9, progress: 40, episode: { provider: 'reanime', number: 2 }, anime: { ...anime, provider: 'reanime', id: 'series-1' },
      playbackInfo: { provider: 'reanime', sourceId: 'series-1', width: 3840, height: 2160, format: 'MP4' } },
    { updated: 10, progress: 30, episode: { provider: 'miruro', number: 2 }, anime: { ...anime, season: 'SPRING' } },
    { updated: 11, progress: 65, episode: { provider: 'miruro', number: 2 }, anime: { ...anime, id: 'other-series' } }
  ];
  const result = info.summarize(anime, episodes, history);
  assert.deepEqual(result, {
    lookupStatus: 'loaded', episodeCount: 2, latestEpisodeNumber: 2,
    resolution: '1080p', format: 'HLS', qualityEpisode: { number: 2, name: '' },
    resume: { episode: 2, positionSeconds: 755, progress: 52 },
    playbackStatus: 'unchecked', playbackEpisode: null
  });
});

test('unknown playback facts stay hidden and legacy progress is not converted to a guessed time', () => {
  const history = [{ updated: 1, progress: 23, episode: episodes[0], anime }];
  const result = info.summarize(anime, episodes, history);
  assert.deepEqual(result, {
    lookupStatus: 'loaded', episodeCount: 2, latestEpisodeNumber: 2,
    resolution: '', format: '', qualityEpisode: null,
    resume: { episode: 1, positionSeconds: null, progress: 23 },
    playbackStatus: 'unchecked', playbackEpisode: null
  });
  assert.equal(info.formatPosition(755), '12:35');
  assert.equal(info.formatPosition(null), '');
});

test('episode identity prefers a confirmed source reference over the same episode number', () => {
  assert.equal(info.sameEpisode(episodes[1], { ...episodes[1], id: 'another-source-episode' }), false);
  assert.equal(info.sameEpisode({ provider: 'miruro', number: 2 }, { provider: 'miruro', number: 2 }), true);
  const result = info.summarize(anime, episodes, [{
    updated: 1, progress: 44,
    episode: { provider: 'miruro', id: 'another-source-episode', number: 2 }, anime,
    playbackInfo: { provider: 'miruro', sourceId: 'series-1', width: 3840, height: 2160, format: 'MP4' }
  }]);
  assert.equal(result.resolution, '');
  assert.equal(result.resume, null);
});

test('playback result is isolated to the exact selected source and episode', () => {
  const attempt = { anime, episode: episodes[1], status: 'confirmed', updated: 10 };
  const result = info.summarize(anime, episodes, [], [attempt]);
  assert.equal(result.playbackStatus, 'confirmed');
  assert.equal(result.playbackEpisode, '2화');
  assert.equal(info.summarize({ ...anime, provider: 'reanime' }, episodes, [], [attempt]).playbackStatus, 'unchecked');
  assert.equal(info.summarize(anime, episodes, [], [{ ...attempt, episode: { ...episodes[1], id: 'other-ep' } }]).playbackStatus, 'unchecked');
  assert.equal(info.summarize(anime, episodes, [], [{ ...attempt, status: 'failed' }]).playbackStatus, 'failed');
  assert.equal(info.summarize(anime, episodes, [], [{ ...attempt, status: 'restricted' }]).playbackStatus, 'restricted');
  assert.equal(info.summarize(anime, episodes, [], [{ ...attempt, status: 'checking' }]).playbackStatus, 'checking');
  assert.equal(info.summarize(anime, episodes, [], [{ ...attempt, status: 'unverified' }]).playbackStatus, 'unchecked');
});

test('cross-provider resume keeps the saved time for similar cuts and scales modest duration differences', () => {
  assert.equal(info.crossProviderResumePosition({
    positionSeconds: 755, progress: 52, sourceDurationSeconds: 1450, targetDurationSeconds: 1480
  }), 755);
  assert.equal(info.crossProviderResumePosition({
    positionSeconds: 755, progress: 52, sourceDurationSeconds: 1450, targetDurationSeconds: 1570
  }), Math.floor(1570 * 0.52));
});

test('cross-provider resume rejects unknown, heavily edited, and near-complete runtimes', () => {
  assert.equal(info.crossProviderResumePosition({
    positionSeconds: 90, progress: 7, sourceDurationSeconds: null, targetDurationSeconds: 1400
  }), null);
  assert.equal(info.crossProviderResumePosition({
    positionSeconds: 755, progress: 52, sourceDurationSeconds: 1450, targetDurationSeconds: 1700
  }), null);
  assert.equal(info.crossProviderResumePosition({
    positionSeconds: 1440, progress: 98, sourceDurationSeconds: 1450, targetDurationSeconds: 1480
  }), null);
});

test('cross-provider transfer requires matching external work identity and a unique regular episode', () => {
  const sourceAnime = { provider: 'reanime', id: 'r-42', anilistId: 101, malId: 202, year: 2026, season: 'FALL', type: 'TV' };
  const targetAnime = { provider: 'miruro', id: 'm-91', anilistId: 101, malId: 202, year: 2026, season: 'FALL', type: 'TV' };
  const sourceEpisode = { provider: 'reanime', id: 'ep-r-2', number: 2, seasonNumber: 1, playable: true };
  const targetEpisode = { provider: 'miruro', id: 'ep-m-2', number: 2, seasonNumber: 1, playable: true };
  const source = { anime: sourceAnime, episode: sourceEpisode };
  const target = { anime: targetAnime, episode: targetEpisode };

  assert.equal(info.sameCrossProviderWork(sourceAnime, targetAnime), true);
  assert.equal(info.sameCrossProviderEpisode(sourceEpisode, targetEpisode, 'reanime', 'miruro'), true);
  const transfer = info.providerResumeTransfer(source, target, 755, 1450);
  assert.deepEqual({
    positionSeconds: transfer.positionSeconds,
    progress: transfer.progress,
    sourceDurationSeconds: transfer.sourceDurationSeconds
  }, { positionSeconds: 755, progress: 755 / 1450 * 100, sourceDurationSeconds: 1450 });
  assert.equal(transfer.source.anime.provider, 'reanime');
  assert.equal(transfer.target.episode.provider, 'miruro');
  assert.equal(info.providerResumeTransfer(source, { ...target, anime: { ...targetAnime, malId: 303 } }, 755, 1450), null);
  assert.equal(info.providerResumeTransfer(source, { ...target, anime: { ...targetAnime, season: 'SPRING' } }, 755, 1450), null);
  assert.equal(info.providerResumeTransfer(source, { ...target, episode: { ...targetEpisode, number: 3 } }, 755, 1450), null);
  assert.equal(info.providerResumeTransfer(source, { ...target, episode: { ...targetEpisode, special: true } }, 755, 1450), null);
  assert.equal(info.providerResumeTransfer(source, { ...target, anime: { ...targetAnime, anilistId: 999, malId: undefined } }, 755, 1450), null);
});

test('rapid provider changes preserve a pending position only across the same identified work and episode', () => {
  const sourceAnime = { provider: 'reanime', id: 'r-42', anilistId: 101, malId: 202, year: 2026, season: 'FALL', type: 'TV' };
  const firstTargetAnime = { provider: 'miruro', id: 'm-91', anilistId: 101, malId: 202, year: 2026, season: 'FALL', type: 'TV' };
  const sourceEpisode = { provider: 'reanime', id: 'ep-r-2', number: 2, seasonNumber: 1, playable: true };
  const firstTargetEpisode = { provider: 'miruro', id: 'ep-m-2', number: 2, seasonNumber: 1, playable: true };
  const source = { anime: sourceAnime, episode: sourceEpisode };
  const firstTarget = { anime: firstTargetAnime, episode: firstTargetEpisode };
  const transfer = info.providerResumeTransfer(source, firstTarget, 755, 1450);
  const nextTarget = {
    anime: { provider: 'ohli24', id: 'o-12', anilistId: 101, malId: 202, year: 2026, season: 'FALL', type: 'TV' },
    episode: { provider: 'ohli24', id: 'ep-o-2', number: 2, seasonNumber: 1, playable: true }
  };

  const retargeted = info.retargetProviderResumeTransfer(transfer, firstTarget, nextTarget);
  assert.equal(retargeted.positionSeconds, 755);
  assert.equal(retargeted.progress, 755 / 1450 * 100);
  assert.equal(retargeted.target.anime.provider, 'ohli24');
  assert.equal(info.retargetProviderResumeTransfer(transfer,
    { ...firstTarget, episode: { ...firstTargetEpisode, id: 'ep-m-3', number: 3 } }, nextTarget), null,
  'a different current episode cannot inherit the pending position');
  assert.equal(info.retargetProviderResumeTransfer(transfer, firstTarget,
    { ...nextTarget, anime: { ...nextTarget.anime, season: 'SPRING' } }), null,
  'a different season cannot inherit the pending position');
  assert.equal(info.retargetProviderResumeTransfer(transfer, firstTarget,
    { ...nextTarget, episode: { ...nextTarget.episode, number: 3 } }), null,
  'a different episode cannot inherit the pending position');
});
