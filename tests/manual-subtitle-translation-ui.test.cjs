const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const os = require('node:os');
const manualSubtitle = require('../src/manual-subtitle-translation.js');
const { SubtitleStore } = require('../electron/subtitle-store.cjs');

const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
const html = read('src/index.html');
const app = read('src/app.js');
const main = read('electron/main.cjs');
const preload = read('electron/preload.cjs');
const store = read('electron/subtitle-store.cjs');
const stage2 = read('src/patch-manager-stage2.js');
const stage2Main = read('electron/patch-manager-stage2.cjs');
const stage2Harness = read('tests/patch-manager-stage2-v0514.electron.cjs');
const stage2Adapter = read('patch-manager/adapters/lilacanime-v0.5.14.cjs');

test('player injects the explicit ChatGPT copy and paste workflow from the active stage2 patch', () => {
  for (const id of ['patch0102ManualStart', 'patch0102ManualCopy', 'patch0102ManualImport', 'patch0102ManualAnswer', 'patch0102ManualApply', 'patch0102ManualStop', 'patch0102ManualDiscard']) {
    assert.ok(stage2.includes(`'${id}'`) || stage2.includes(`"${id}"`), `missing injected control: ${id}`);
  }
  assert.match(stage2, /api\.patchCopyText\(prompt\)/);
  assert.match(stage2, /api\.openExternal\('https:\/\/chatgpt\.com\/'\)/);
  assert.match(stage2, /api\.patchSaveManualSubtitle\(/);
  assert.match(stage2, /patchManualTranslationSession\(key, sourceFingerprint\)/);
  assert.match(stage2, /fingerprintWebVtt\(sourceText\)/);
  assert.match(stage2, /patchManualTranslationSettings/);
  for (const feature of ['현재 묶음 다시 복사', '중단 · 저장', '작업 삭제', '저장 위치 열기', '원본 자막으로 되돌리기']) assert.ok(stage2.includes(feature), `missing translation UX: ${feature}`);
  assert.match(stage2, /공식 SIWC 클라이언트 자격과 등록이 확인되지 않았습니다/);
});

test('ChatGPT workflow writes only to the clipboard and never submits or calls a translation API', () => {
  assert.match(stage2Harness, /patchCopyText:\(\.\.\.args\)=>ipcRenderer\.invoke\('patch:clipboard-copy'/);
  assert.match(stage2Adapter, /patchReadText:\s*\(\)\s*=>\s*ipcRenderer\.invoke\('patch:clipboard-read'\)/);
  assert.match(stage2Main, /ipcMain\.handle\('patch:clipboard-copy'/);
  assert.match(stage2Main, /clipboard\.writeText\(text\)/);
  assert.match(stage2Main, /ipcMain\.handle\('patch:clipboard-read'/);
  assert.match(stage2Main, /const text = clipboard\.readText\(\)/);
  assert.match(stage2, /\$\('#patch0102ManualImport'\)\.addEventListener\('click', importClipboard\)/);
  assert.match(stage2, /response = await api\.patchReadText\(\)/);
  assert.doesNotMatch(stage2, /clipboard\.readText|setInterval\([^\n]*clipboard/i);
  assert.doesNotMatch(stage2Main, /generativelanguage\.googleapis\.com|api\.openai\.com/);
  assert.doesNotMatch(stage2Harness, /sessionToken|cookies/);
  assert.doesNotMatch(stage2Main, /chatgpt\.com[^\n]*DELETE|conversation[^\n]*delete/i);
});

test('manual results are validated, saved with their label, and safely normalized by the persistent store', () => {
  assert.match(stage2Main, /ipcMain\.handle\('patch:manual-subtitle-save'/);
  assert.match(stage2Main, /MAX_TRANSLATED_VTT_CHARS[\s\S]*WEBVTT/);
  assert.match(stage2Main, /fs\.openSync\(file, 'wx'\)/);
  assert.match(stage2Main, /source: 'chatgpt', label: 'ChatGPT 수동 번역'/);
  assert.match(stage2Harness, /patchSaveManualSubtitle:\(\.\.\.args\)=>ipcRenderer\.invoke\('patch:manual-subtitle-save'/);
  assert.match(stage2, /source: 'chatgpt', from: value\.sourcePath/);
  assert.match(store, /SOURCES\.includes\(entry\.source\) \? entry\.source : 'user'/);
  assert.doesNotMatch(store, /SOURCES\s*=\s*\[[^\]]*['"]chatgpt['"]/);

  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'dino-subtitle-store-contract-'));
  try {
    const app = { getPath: name => { assert.equal(name, 'userData'); return root; } };
    const sourceFile = path.join(root, 'manual-chatgpt.vtt');
    fs.writeFileSync(sourceFile, 'WEBVTT\n\n', 'utf8');
    const first = new SubtitleStore({ app });
    const saved = first.save('fixture:episode-1', { source: 'chatgpt', label: 'ChatGPT 수동 번역', path: sourceFile });
    assert.equal(saved.source, 'user', 'unsupported direct source identifiers are normalized to the allowed user source');
    assert.equal(saved.label, 'ChatGPT 수동 번역', 'the user-facing provenance label is preserved');

    const reloaded = new SubtitleStore({ app });
    const restored = reloaded.list('fixture:episode-1');
    assert.equal(restored.length, 1);
    assert.equal(restored[0].source, 'user');
    assert.equal(restored[0].label, 'ChatGPT 수동 번역');
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('keeps a completed translation retryable when saving the subtitle fails', async () => {
  const start = app.indexOf('async function saveManualChatgptResult(state){');
  const end = app.indexOf("\n$('#translateChatgpt')", start);
  assert.notEqual(start, -1);
  assert.notEqual(end, -1);

  const parsed = manualSubtitle.parseWebVtt('WEBVTT\n\n00:00:01.000 --> 00:00:02.000\n原文\n');
  const state = { parsed, batches: manualSubtitle.makeBatches(parsed.cues), index: 0, translations: {}, requestId: 7, sourcePath: 'source.vtt', sourceLabel: '원본 자막', episodeKey: 'reanime:1', busy: false };
  const controls = new Map([
    ['#manualChatgptAnswer', { value: '{"translations":[{"id":1,"text":"번역"}]}' }],
    ['#manualChatgptStatus', { textContent: '' }],
    ['#subtitleState', { textContent: '' }]
  ]);
  let saveAttempts = 0, parseAttempts = 0, attached = null;
  const context = {
    manualChatgptTranslation: state,
    manualChatgptPanelOpen: true,
    currentSubtitle: { path: state.sourcePath },
    currentSubtitlePath: state.sourcePath,
    currentPlaybackContext: {},
    playbackRequestId: state.requestId,
    subtitleStoreKey: () => state.episodeKey,
    manualChatgptIsCurrent: value => Boolean(value && value.requestId === context.playbackRequestId && value.sourcePath === context.currentSubtitle.path && value.episodeKey === state.episodeKey),
    window: {
      LilacManualSubtitle: { ...manualSubtitle, parseResponse: (...args) => { parseAttempts++; return manualSubtitle.parseResponse(...args); } },
      lilac: { saveManualSubtitle: async () => { if (++saveAttempts === 1) throw new Error('disk full'); return { path: 'translated.vtt', url: 'subtitle://translated.vtt' }; }, removeManualTranslationSession: async () => true }
    },
    clearTimeout,
    $: selector => controls.get(selector),
    readManualChatgptPrefs: async () => { context.manualChatgptPrefs = { autoCleanup: true, cleanupTiming: 'immediate' }; return context.manualChatgptPrefs; },
    persistManualChatgptSession: async () => true,
    renderManualChatgptPanel() {},
    renderManualChatgptSavedTools() {},
    ipcMessage: error => String(error?.message || error),
    toast() {},
    attachSubtitle(...args) { attached = args; }
  };
  vm.runInNewContext(`${app.slice(start, end)}\nthis.applyManualChatgptBatch=applyManualChatgptBatch;`, context);

  await context.applyManualChatgptBatch();
  assert.equal(state.index, state.batches.length);
  assert.equal(state.translations[1], '번역');
  assert.equal(state.busy, false);
  assert.match(controls.get('#manualChatgptStatus').textContent, /다시 시도할 수 있습니다/);
  assert.equal(saveAttempts, 1);
  assert.equal(parseAttempts, 1);

  await context.applyManualChatgptBatch();
  assert.equal(saveAttempts, 2);
  assert.equal(parseAttempts, 1);
  assert.equal(context.manualChatgptTranslation, null);
  assert.equal(attached[1], 'ChatGPT 수동 번역');
  assert.equal(controls.get('#subtitleState').textContent, 'ChatGPT 수동 번역을 적용했습니다.');
});
