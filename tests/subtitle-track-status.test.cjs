const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');

const appSource = fs.readFileSync(path.join(__dirname, '../src/app.js'), 'utf8');
const start = appSource.indexOf('function isKoreanTrack(track)');
const end = appSource.indexOf('// Korean translation', start);
assert.ok(start >= 0 && end > start, 'Subtitle track UI section exists');
const trackSource = appSource.slice(start, end);

function element() {
  const classes = new Set();
  return {
    attributes: {}, children: [], classList: {
      toggle(name, enabled) { if (enabled) classes.add(name); else classes.delete(name); },
      contains(name) { return classes.has(name); }
    },
    replaceChildren(...items) { this.children = items; },
    setAttribute(name, value) { this.attributes[name] = value; }
  };
}

function harness(provider, tracks = [], providerSubtitleTracks = async () => ({ tracks: [] })) {
  const selectors = [
    '#subtitleTracks', '#subtitleTrackList', '#subtitleTracks .sheet-tracks-head b',
    '#psSubtitleSources [data-source="linkkf"]', '#psSubtitleSources [data-source="reanime"]',
    '#subtitleTrackState', '#reloadSubtitleTracks'
  ];
  const elements = new Map(selectors.map(selector => [selector, element()]));
  const sourceLabel = element();
  const sourceButton = { ...element(), querySelector: () => sourceLabel };
  let calls = 0;
  const context = vm.createContext({
    currentPlaybackContext: { episode: { provider }, subtitleTracks: tracks, subtitleTrackStatus: tracks.length ? 'loaded' : 'idle' },
    playbackRequestId: 1,
    window: { lilac: { providerSubtitleTracks: async episode => { calls++; return providerSubtitleTracks(episode); } } },
    $: selector => elements.get(selector) || element(),
    $$: () => [sourceButton],
    openSheet: () => 'reanime',
    escapeHtml: value => String(value),
    selectSubtitleTrack() {},
    document: { createElement: () => element() }
  });
  vm.runInContext(`${trackSource}\nglobalThis.renderTracks = renderSubtitleTracks; globalThis.loadTracks = loadMissingSubtitleTracks; globalThis.preferredKoreanSubtitleTrack = preferredKoreanSubtitleTrack;`, context);
  return { context, elements, calls: () => calls };
}

test('Miruro empty track list is reported as empty and has no unsupported retry', async () => {
  const h = harness('miruro');
  h.context.currentPlaybackContext.subtitleTrackStatus = 'loaded';
  h.context.renderTracks();
  assert.equal(h.elements.get('#subtitleTrackState').textContent, '이 회차에는 선택 가능한 자막 트랙이 없습니다.');
  assert.equal(h.elements.get('#reloadSubtitleTracks').classList.contains('hidden'), true);
  await h.context.loadTracks();
  assert.equal(h.calls(), 0);
});

test('Re:Anime distinguishes an empty response from a failed request and can retry', async () => {
  let shouldFail = true;
  const h = harness('reanime', [], async () => {
    if (shouldFail) throw new Error('temporary provider failure');
    return { tracks: [], referer: 'https://example.invalid/' };
  });

  await h.context.loadTracks();
  assert.equal(h.context.currentPlaybackContext.subtitleTrackStatus, 'error');
  assert.match(h.elements.get('#subtitleTrackState').textContent, /불러오지 못했습니다/);
  assert.equal(h.elements.get('#reloadSubtitleTracks').classList.contains('hidden'), false);

  shouldFail = false;
  await h.context.loadTracks();
  assert.equal(h.calls(), 2);
  assert.equal(h.context.currentPlaybackContext.subtitleTrackStatus, 'loaded');
  assert.equal(h.elements.get('#subtitleTrackState').textContent, '이 회차에는 선택 가능한 자막 트랙이 없습니다.');
  assert.equal(h.elements.get('#reloadSubtitleTracks').classList.contains('hidden'), false);
});

test('concurrent subtitle refreshes share one in-flight provider request', async () => {
  let finish;
  const h = harness('reanime', [], () => new Promise(resolve => { finish = resolve; }));
  const first = h.context.loadTracks();
  const second = h.context.loadTracks();
  assert.strictEqual(second, first, 'callers share the same track lookup promise');
  assert.equal(h.calls(), 0, 'the provider request starts after the shared promise is installed');
  await Promise.resolve();
  assert.equal(h.calls(), 1, 'overlapping server restore and refresh actions make one IPC call');
  finish({ tracks: [{ url: 'https://example.invalid/ko.vtt', label: '한국어', language: 'ko' }] });
  await Promise.all([first, second]);
  assert.equal(h.context.currentPlaybackContext.subtitleTracks.length, 1);
  assert.equal(h.context.currentPlaybackContext.tracksLoading, false);
  assert.equal(h.context.currentPlaybackContext.subtitleTrackStatus, 'loaded');
});

test('available tracks remain selectable and hide retry', () => {
  const h = harness('reanime', [{ url: 'https://example.invalid/ko.vtt', label: '한국어', language: 'ko', format: 'vtt' }]);
  h.context.renderTracks();
  assert.equal(h.elements.get('#subtitleTrackState').textContent, '1개 트랙');
  assert.equal(h.elements.get('#subtitleTrackList').children.length, 1);
  assert.equal(h.elements.get('#reloadSubtitleTracks').classList.contains('hidden'), true);
});

test('Korean dialogue tracks sort before translated and signs-only tracks while manual selection stays marked', () => {
  const tracks = [
    { url: 'signs', label: '한국어 Signs & Songs', language: 'ko' },
    { url: 'default', label: '한국어', language: 'ko', default: true },
    { url: 'ai', label: '한국어 AI 번역', language: 'ko', translatedUrl: 'https://example.invalid/translated.vtt' },
    { url: 'full', label: '한국어 Full', language: 'ko' },
    { url: 'english', label: 'English Full', language: 'en' },
    { url: 'japanese', label: 'Japanese Full', language: 'ja' }
  ];
  const h = harness('reanime', tracks);
  h.context.currentPlaybackContext.selectedSubtitleTrack = 'signs';
  assert.equal(h.context.preferredKoreanSubtitleTrack(tracks).url, 'full');

  h.context.renderTracks();
  const buttons = h.elements.get('#subtitleTrackList').children;
  assert.deepEqual(Array.from(buttons, button => button.title), [
    '한국어 Full', '한국어', '한국어 AI 번역', '한국어 Signs & Songs', 'English Full', 'Japanese Full'
  ]);
  assert.equal(buttons.find(button => button.title === '한국어 Signs & Songs').attributes['aria-pressed'], 'true',
    'reordering the choices keeps the user-selected track visibly selected');
});

test('English translation labels receive translated-track priority and an honest UI marker', () => {
  const tracks = [
    { url: 'translated', label: 'Korean Translation', language: 'ko', default: true },
    { url: 'regular', label: '한국어', language: 'ko' },
    { url: 'dialogue', label: 'Korean Full', language: 'ko' }
  ];
  const h = harness('reanime', tracks);

  assert.equal(h.context.preferredKoreanSubtitleTrack(tracks).url, 'dialogue');
  h.context.renderTracks();
  const buttons = h.elements.get('#subtitleTrackList').children;
  assert.deepEqual(Array.from(buttons, button => button.title), [
    'Korean Full', '한국어', 'Korean Translation'
  ]);
  assert.match(buttons.find(button => button.title === 'Korean Translation').innerHTML, /번역 트랙/);
});
