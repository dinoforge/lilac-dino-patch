const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');

const previewPath = process.env.DINO_COMBINED_PREVIEW_ASAR;
const appSource = fs.readFileSync(path.join(__dirname, '../src/app.js'), 'utf8');
const start = appSource.indexOf('// Detail "재생"');
const end = appSource.indexOf('// A story the source gives in English', start);
assert.ok(start >= 0 && end > start, 'Missing resume helpers in app.js');

function setup(history = []) {
  const state = { history };
  const episodeRef = episode => encodeURIComponent(String(episode.url || episode.token || episode.id || episode.number || ''));
  const context = vm.createContext({ state, episodeRef, playLabel: label => label,
    episodeTitle: item => item?.title_korean || (Number(item?.number) ? `${Number(item.number)}화` : String(item?.name || '회차')),
    episodeDisplayTitle: item => item?.title_korean || item?.title || item?.name || '',
    episodeNumberOf: item => Number(item?.number) || null });
  vm.runInContext(appSource.slice(start, end), context);
  return context;
}

function episode(provider, number, playable = true) {
  return { provider, number, name: String(number), url: `https://${provider}.invalid/watch/${number}`, playable };
}

test('combined ASAR wires verified provider resume through the playback lifecycle', { skip: !previewPath }, () => {
  const asar = require('@electron/asar');
  const packagedApp = asar.extractFile(previewPath, 'src/app.js').toString('utf8');
  const packagedHtml = asar.extractFile(previewPath, 'src/index.html').toString('utf8');
  const helperSource = asar.extractFile(previewPath, 'src/detail-playback-info.js').toString('utf8');
  const helperContext = vm.createContext({ module: { exports: {} }, exports: {} });
  vm.runInContext(helperSource, helperContext);
  const helper = helperContext.module.exports;

  assert.ok(packagedApp.includes('let pendingProviderResume = null;'));
  assert.ok(packagedApp.includes('retargetProviderResumeTransfer(pendingProviderResume,currentPlaybackContext,context)'));
  assert.ok(packagedApp.includes('providerResumeTransfer(currentPlaybackContext,context,Number(dinoResumeVideo.currentTime),dinoSourceDuration)'));
  assert.ok(packagedApp.includes('crossProviderResumePosition({positionSeconds:transfer.positionSeconds'));
  const helperScriptIndex = packagedHtml.indexOf('detail-playback-info.js');
  const appScriptIndex = packagedHtml.indexOf('src="app.js"');
  assert.ok(helperScriptIndex >= 0 && appScriptIndex >= 0 && helperScriptIndex < appScriptIndex);
  assert.equal(typeof helper.providerResumeTransfer, 'function');
  assert.equal(typeof helper.retargetProviderResumeTransfer, 'function');

  const source = {
    anime: { provider: 'reanime', id: 're-42', anilistId: 123, malId: 456, year: 2026, season: 'FALL', type: 'TV' },
    episode: { provider: 'reanime', id: 're-ep-2', number: 2, seasonNumber: 1, playable: true }
  };
  const target = {
    anime: { provider: 'miruro', id: 'mi-42', anilistId: 123, malId: 456, year: 2026, season: 'FALL', type: 'TV' },
    episode: { provider: 'miruro', id: 'mi-ep-2', number: 2, seasonNumber: 1, playable: true }
  };
  const transfer = helper.providerResumeTransfer(source, target, 755, 1450);
  assert.equal(transfer.positionSeconds, 755);
  assert.equal(helper.crossProviderResumePosition({
    positionSeconds: transfer.positionSeconds,
    progress: transfer.progress,
    sourceDurationSeconds: transfer.sourceDurationSeconds,
    targetDurationSeconds: 1480
  }), 755);
});

test('resumeEpisode chooses a playable same-provider history episode only', () => {
  const anime = { mal_id: 42, provider: 'reanime' };
  const selected = episode('reanime', 2);
  const context = setup([
    { episode: episode('reanime', 4, false), progress: 70, anime },
    { episode: episode('miruro', 2), progress: 82, anime: { ...anime, provider: 'miruro' } },
    { episode: selected, progress: 31, anime }
  ]);

  const target = context.resumeEpisode(anime, [selected, episode('reanime', 4, false)]);
  assert.equal(target.episode, selected);
  assert.equal(target.progress, 31);
  assert.equal(target.resume, true);
  assert.equal(target.matched, true);
});

test('resumeEpisode transfers a matching episode only across a verified AniList group', () => {
  const previousAnime = { id: 'reanime-series-1', mal_id: 'reanime:reanime-series-1', provider: 'reanime' };
  const anime = { id: 'miruro-series-1', mal_id: 'miruro:miruro-series-1', provider: 'miruro' };
  const previous = { ...episode('reanime', 2), animeId: previousAnime.id };
  const current = { ...episode('miruro', 2), animeId: anime.id };
  const group = { groupKey: 'anilist:12345', sourceItems: [
    { provider: 'reanime', id: previousAnime.id, mal_id: previousAnime.mal_id },
    { provider: 'miruro', id: anime.id, mal_id: anime.mal_id }
  ] };
  const context = setup([{ episode: previous, anime: previousAnime, progress: 52, positionSeconds: 755, durationSeconds: 1450 }]);

  const target = context.resumeEpisode(anime, [current], group);
  assert.equal(target.episode, current);
  assert.equal(target.crossProvider, true);
  assert.equal(target.matched, true);
  assert.equal(target.progress, 52);
  assert.equal(target.positionSeconds, 755);
  assert.equal(target.durationSeconds, 1450);
  const action = context.resumeAction(target);
  assert.equal(action.label, '2화 이어보기');
  assert.deepEqual(JSON.parse(JSON.stringify(action.options)), {
    resumeMode: 'continue', resumeProgress: 52, resumeTransfer: 'provider', resumeSeconds: 755, resumeSourceDurationSeconds: 1450
  });
});

test('resumeEpisode reuses a persisted verified work identity after the app restarts', () => {
  const anime = { id: 'miruro-series-1', mal_id: 'miruro:miruro-series-1', provider: 'miruro' };
  const saved = { ...episode('reanime', 2), animeId: 'reanime-series-1' };
  const current = { ...episode('miruro', 2), animeId: anime.id };
  const context = setup([{ workIdentityKey: 'mal:54321', episode: saved,
    anime: { provider: 'reanime', id: 'reanime-series-1' }, progress: 40, positionSeconds: 560, durationSeconds: 1400 }]);

  const target = context.resumeEpisode(anime, [current], { groupKey: 'mal:54321', sourceItems: [] });
  assert.equal(target.crossProvider, true);
  assert.equal(target.positionSeconds, 560);
});

test('resumeEpisode refuses cross-provider transfer without strong identity and exact episode evidence', () => {
  const previousAnime = { id: 'reanime-series-1', mal_id: 'reanime:reanime-series-1', provider: 'reanime' };
  const anime = { id: 'miruro-series-1', mal_id: 'miruro:miruro-series-1', provider: 'miruro' };
  const saved = { ...episode('reanime', 2), animeId: previousAnime.id };
  const current = { ...episode('miruro', 2), animeId: anime.id };
  const history = [{ episode: saved, anime: previousAnime, progress: 52, positionSeconds: 755, durationSeconds: 1450 }];
  const context = setup(history);

  assert.equal(context.resumeEpisode(anime, [current], {
    groupKey: 'title:2023:shared-title', sourceItems: [{ provider: 'reanime', id: previousAnime.id }]
  }).matched, false);
  assert.equal(context.resumeEpisode(anime, [current], {
    groupKey: 'anilist:12345', sourceItems: [{ provider: 'reanime', id: 'other-series' }]
  }).matched, false);
  assert.equal(context.resumeEpisode(anime, [{ ...current, number: 3 }], {
    groupKey: 'anilist:12345', sourceItems: [{ provider: 'reanime', id: previousAnime.id }]
  }).matched, false);
  assert.equal(context.resumeEpisode(anime, [{ ...current, dub: true }], {
    groupKey: 'anilist:12345', sourceItems: [{ provider: 'reanime', id: previousAnime.id }]
  }).matched, false);
  assert.equal(context.resumeEpisode(anime, [{ ...current, episodeType: 'special' }], {
    groupKey: 'anilist:12345', sourceItems: [{ provider: 'reanime', id: previousAnime.id }]
  }).matched, false);
});

test('resumeEpisode prefers an exact source record over a newer cross-source record', () => {
  const anime = { id: 'miruro-series-1', mal_id: 'miruro:miruro-series-1', provider: 'miruro' };
  const previousAnime = { id: 'reanime-series-1', mal_id: 'reanime:reanime-series-1', provider: 'reanime' };
  const current = episode('miruro', 2), group = { groupKey: 'mal:54321', sourceItems: [
    { provider: 'reanime', id: previousAnime.id }, { provider: 'miruro', id: anime.id }
  ] };
  const context = setup([
    { episode: { ...episode('reanime', 2), animeId: previousAnime.id }, anime: previousAnime, progress: 70, positionSeconds: 980, durationSeconds: 1400 },
    { episode: current, anime, progress: 35, positionSeconds: 490, durationSeconds: 1400 }
  ]);

  const target = context.resumeEpisode(anime, [current], group);
  assert.equal(target.crossProvider, false);
  assert.equal(target.progress, 35);
});

test('resumeEpisode falls back to the first playable episode when saved episode is unavailable', () => {
  const anime = { mal_id: 7, provider: 'reanime' };
  const first = episode('reanime', 1);
  const context = setup([{ episode: episode('reanime', 3, false), progress: 44, anime }]);

  const target = context.resumeEpisode(anime, [first, episode('reanime', 3, false)]);
  assert.equal(target.episode, first);
  assert.equal(target.progress, 0);
  assert.equal(target.matched, false);
});

test('resumeEpisode does not match number-only history from a different anime on the same provider', () => {
  const anime = { mal_id: 7, provider: 'reanime' };
  const first = { provider: 'reanime', number: 1, name: '1', playable: true };
  const otherAnimeEpisode = { provider: 'reanime', number: 1, name: '1' };
  const context = setup([{ episode: otherAnimeEpisode, progress: 82, anime: { mal_id: 9, provider: 'reanime' } }]);

  const target = context.resumeEpisode(anime, [first]);
  assert.equal(target.episode, first);
  assert.equal(target.progress, 0);
  assert.equal(target.matched, false);
});

test('resumeEpisode keeps number-only legacy history when the same anime is identified', () => {
  const anime = { mal_id: 42, provider: 'reanime' };
  const current = { provider: 'reanime', number: 2, name: '2', playable: true };
  const saved = { provider: 'reanime', number: 2, name: '2' };
  const context = setup([{ episode: saved, progress: 31, anime }]);

  const target = context.resumeEpisode(anime, [current]);
  assert.equal(target.episode, current);
  assert.equal(target.progress, 31);
  assert.equal(target.matched, true);
});

test('resumeEpisode uses matching provider-scoped anime IDs for older history without a MAL ID', () => {
  const anime = { id: 'series-a', provider: 'reanime' };
  const current = { provider: 'reanime', number: 2, name: '2', playable: true };
  const saved = { provider: 'reanime', number: 2, name: '2' };
  const context = setup([{ episode: saved, progress: 46, anime }]);

  const target = context.resumeEpisode(anime, [current]);
  assert.equal(target.progress, 46);
  assert.equal(target.matched, true);
});

test('resumeEpisode preserves a legacy record with an exact URL and no anime metadata', () => {
  const anime = { provider: 'reanime' };
  const url = 'https://re-anime.invalid/watch/legacy-episode';
  const current = { provider: 'reanime', number: 1, url, playable: true };
  const saved = { provider: 'reanime', number: 1, url };
  const context = setup([{ episode: saved, progress: 55, anime: null }]);

  const target = context.resumeEpisode(anime, [current]);
  assert.equal(target.progress, 55);
  assert.equal(target.matched, true);
});

test('resumeAction offers start-over alongside ordinary resume below 95 percent', () => {
  const context = setup();
  const target = { episode: episode('reanime', 3), progress: 28 };
  const primary = context.resumeAction(target);
  const alternate = context.resumeAction(target, 'alternate');

  assert.equal(primary.label, '3화 이어보기');
  assert.equal(primary.showAlternate, true);
  assert.deepEqual(JSON.parse(JSON.stringify(primary.options)), { resumeMode: 'continue', resumeProgress: 28 });
  assert.equal(alternate.label, '3화 처음부터');
  assert.deepEqual(JSON.parse(JSON.stringify(alternate.options)), { resumeProgress: 0 });
});

test('resume action uses a verified Korean episode title when available', () => {
  const context = setup();
  const target = { episode: { ...episode('reanime', 3), title_korean: '다시 만난 날' }, progress: 28 };
  assert.equal(context.resumeAction(target).label, '다시 만난 날 이어보기');
});

test('resumeAction lets users continue at 95 percent or restart explicitly', () => {
  const context = setup();
  const target = { episode: episode('reanime', 3), progress: 96 };
  const primary = context.resumeAction(target);
  const alternate = context.resumeAction(target, 'alternate');

  assert.equal(primary.label, '3화 처음부터');
  assert.deepEqual(JSON.parse(JSON.stringify(primary.options)), { resumeProgress: 0 });
  assert.equal(alternate.label, '3화 이어보기');
  assert.deepEqual(JSON.parse(JSON.stringify(alternate.options)), { resumeMode: 'continue', resumeProgress: 96 });
});

test('resumePosition preserves the 95 percent default and honors an explicit continue choice', () => {
  const context = setup();
  assert.equal(context.resumePosition(28), 28);
  assert.equal(context.resumePosition(96), 0);
  assert.equal(context.resumePosition(96, 'continue'), 96);
  assert.equal(context.resumePosition(100, 'continue'), 0);
  assert.match(appSource, /pendingResumeProgress=providerTransfer\?0:resumePosition\(savedProgress,context\.resumeMode\)/);
});

test('resume choice treats exactly 95 percent as the start-over boundary', () => {
  const context = setup(), episodeTarget = { episode: episode('reanime', 3), progress: 94.99 };
  const belowBoundary = context.resumeAction(episodeTarget);
  assert.equal(belowBoundary.label, '3화 이어보기');
  assert.deepEqual(JSON.parse(JSON.stringify(belowBoundary.options)), { resumeMode: 'continue', resumeProgress: 94.99 });
  assert.equal(context.resumePosition(94.99), 94.99);

  episodeTarget.progress = 95;
  const atBoundary = context.resumeAction(episodeTarget);
  const explicitContinue = context.resumeAction(episodeTarget, 'alternate');
  assert.equal(atBoundary.label, '3화 처음부터');
  assert.deepEqual(JSON.parse(JSON.stringify(atBoundary.options)), { resumeProgress: 0 });
  assert.equal(explicitContinue.label, '3화 이어보기');
  assert.deepEqual(JSON.parse(JSON.stringify(explicitContinue.options)), { resumeMode: 'continue', resumeProgress: 95 });
  assert.equal(context.resumePosition(95), 0);
  assert.equal(context.resumePosition(95, 'continue'), 95);
});

test('detail buttons bind the alternate action and its explicit resume position', () => {
  const context = setup(), classes = new Set(['hidden']), primary = { innerHTML: '' }, selected = [];
  const alternate = {
    classList: { toggle(name, force) { force ? classes.add(name) : classes.delete(name); }, contains: name => classes.has(name) },
    setAttribute(name, value) { this[name] = value; }
  };
  const target = { episode: episode('reanime', 3), progress: 96 };
  context.bindResumeActions(primary, alternate, target, (...args) => selected.push(args));

  assert.equal(primary.innerHTML, '3화 처음부터');
  assert.equal(alternate.textContent, '3화 이어보기');
  assert.equal(alternate.classList.contains('hidden'), false);
  alternate.onclick();
  assert.equal(selected[0][0], target.episode);
  assert.deepEqual(JSON.parse(JSON.stringify(selected[0][1])), { resumeMode: 'continue', resumeProgress: 96 });
});

test('player applies a verified provider checkpoint after the target duration is known and persists it', () => {
  const video = { duration: 1570, currentTime: 0 };
  const stored = [];
  const state = { history: [{ key: 'miruro:ep-2', progress: 0, positionSeconds: 0 }] };
  const context = vm.createContext({
    window: { LilacDetailPlaybackInfo: require('../src/detail-playback-info.js') },
    state, currentHistoryKey: 'miruro:ep-2', pendingProviderResume: { positionSeconds: 755, progress: 52, sourceDurationSeconds: 1450, mediaReady: false },
    pendingResumeSeconds: null, pendingResumeProgress: 0,
    $: () => video, playbackDuration: () => video.duration,
    store: { set(key, value) { stored.push([key, value]); } }, renderContinue() {}
  });
  const start = appSource.indexOf('function applyPendingResume()');
  const open = appSource.indexOf('{', start), stack = [];
  let end = -1;
  for (let i = open; i < appSource.length; i++) {
    if (appSource[i] === '{') stack.push('{');
    else if (appSource[i] === '}' && stack.pop() && stack.length === 0) { end = i + 1; break; }
  }
  assert.ok(start >= 0 && end > start, 'Missing playback resume applicator');
  vm.runInContext(appSource.slice(start, end), context);

  assert.equal(context.applyPendingResume(), false, 'the old media duration is not used before new metadata arrives');
  assert.equal(video.currentTime, 0);
  context.pendingProviderResume.mediaReady = true;
  assert.equal(context.applyPendingResume(), true);
  assert.equal(video.currentTime, Math.floor(1570 * 0.52));
  assert.equal(state.history[0].positionSeconds, video.currentTime);
  assert.equal(state.history[0].durationSeconds, 1570);
  assert.equal(stored.length, 1);
  assert.equal(context.applyPendingResume(), false, 'a checkpoint is applied at most once');
});

test('provider playback history persists source duration for a restart-safe later transfer', () => {
  const video = { currentTime: 615.8 };
  const history = [{ key: 'miruro:ep-2', progress: 0, positionSeconds: 0 }];
  const writes = [];
  const context = vm.createContext({
    state: { history }, currentHistoryKey: 'miruro:ep-2',
    $: () => video, playbackDuration: () => 1480.7,
    store: { set(key, value) { writes.push([key, JSON.parse(JSON.stringify(value))]); } }
  });
  const start = appSource.indexOf('function saveHistorySoon()');
  const open = appSource.indexOf('{', start), stack = [];
  let end = -1;
  for (let i = open; i < appSource.length; i++) {
    if (appSource[i] === '{') stack.push('{');
    else if (appSource[i] === '}' && stack.pop() && stack.length === 0) { end = i + 1; break; }
  }
  assert.ok(start >= 0 && end > start, 'Missing playback history saver');
  vm.runInContext(appSource.slice(start, end), context);

  context.saveHistorySoon();
  assert.equal(history[0].positionSeconds, 615);
  assert.equal(history[0].durationSeconds, 1480);
  assert.equal(writes[0][0], 'history');
  assert.equal(writes[0][1][0].durationSeconds, 1480);
});

test('a newer playback navigation cancels any unresolved provider resume transfer', () => {
  const context = vm.createContext({ latestEpisodeRequestId: 0, historyPlaybackRequestId: 0, playbackRequestId: 10,
    pendingProviderResume: { positionSeconds: 755, mediaReady: false }, pendingResumeSeconds: 755, pendingResumeProgress: 52 });
  const start = appSource.indexOf('function cancelPendingPlaybackLookups()');
  const end = appSource.indexOf('\n', start);
  assert.ok(start >= 0 && end > start, 'Missing playback request cancellation guard');
  vm.runInContext(appSource.slice(start, end), context);

  context.cancelPendingPlaybackLookups();
  assert.equal(context.playbackRequestId, 11);
  assert.equal(context.pendingProviderResume, null);
  assert.equal(context.pendingResumeSeconds, null);
  assert.equal(context.pendingResumeProgress, 0);
});

test('player refuses an incompatible edited runtime without overwriting the saved source position', () => {
  const video = { duration: 1900, currentTime: 0 }, notices = [], stored = [];
  const state = { history: [{ key: 'miruro:ep-2', progress: 0, positionSeconds: 0, durationSeconds: null }] };
  const context = vm.createContext({
    window: { LilacDetailPlaybackInfo: require('../src/detail-playback-info.js') },
    state, currentHistoryKey: 'miruro:ep-2', pendingProviderResume: { positionSeconds: 755, progress: 52, sourceDurationSeconds: 1450, mediaReady: true },
    pendingResumeSeconds: null, pendingResumeProgress: 0,
    $: () => video, playbackDuration: () => video.duration, toast: message => notices.push(message),
    store: { set(key, value) { stored.push([key, value]); } }, renderContinue() {}
  });
  const start = appSource.indexOf('function applyPendingResume()');
  const open = appSource.indexOf('{', start), stack = [];
  let end = -1;
  for (let i = open; i < appSource.length; i++) {
    if (appSource[i] === '{') stack.push('{');
    else if (appSource[i] === '}' && stack.pop() && stack.length === 0) { end = i + 1; break; }
  }
  vm.runInContext(appSource.slice(start, end), context);

  assert.equal(context.applyPendingResume(), false);
  assert.equal(video.currentTime, 0);
  assert.equal(state.history[0].positionSeconds, 0);
  assert.match(notices[0], /영상 길이 또는 편집 차이/);
  assert.equal(stored.length, 0);
  assert.equal(context.applyPendingResume(), false, 'a rejected transfer is not retried automatically');
});

test('completed and unstarted episodes do not show a second resume action', () => {
  const context = setup();
  for (const progress of [0, 100]) {
    const action = context.resumeAction({ episode: episode('reanime', 1), progress });
    assert.equal(action.showAlternate, false);
    assert.equal(action.label, '1화 재생');
    const classes = new Set();
    const alternate = { classList: { toggle(name, force) { force ? classes.add(name) : classes.delete(name); } }, setAttribute() {} };
    context.bindResumeActions({ innerHTML: '' }, alternate, { episode: episode('reanime', 1), progress }, () => {});
    assert.equal(classes.has('hidden'), true);
  }
});
