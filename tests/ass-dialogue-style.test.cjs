'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const { stylePlainAssDialogue } = require('../electron/ass-dialogue-style.cjs');
const mainSource = fs.readFileSync(path.join(__dirname, '../electron/main.cjs'), 'utf8');
const assDialogueSettingsSource = fs.readFileSync(path.join(__dirname, '../patches/patch03/modules/ass-dialogue-settings.js'), 'utf8');

function loadAssDialogueSettings() {
  const sandbox = { module: { exports: {} }, setTimeout, clearTimeout };
  vm.runInNewContext(assDialogueSettingsSource, sandbox);
  return sandbox.module.exports;
}

function loadBrowserAssDialogueSettings() {
  const videoListeners = new Map(), emitted = [], revoked = [];
  const enabled = 'true';
  const video = { addEventListener: (name, listener) => videoListeners.set(name, listener) };
  const window = {
    document: { querySelectorAll: () => [], querySelector: selector => selector === '#video' ? video : null },
    localStorage: { getItem: key => key === 'dinoPatch03AssDialogueStyleEnabled' ? enabled : null },
    URL: { createObjectURL: () => 'blob:styled-ass', revokeObjectURL: url => revoked.push(url) },
    lilac: { dinoPatch03StyleAssSubtitle: async () => ({ changed: 1, text: 'styled ASS' }) },
    LilacAss: { destroy: () => emitted.push('renderer-destroyed') },
    dispatchEvent: event => emitted.push(event.type)
  };
  class TestEvent { constructor(type) { this.type = type; } }
  const sandbox = { window, Event: TestEvent, Blob, setTimeout, clearTimeout };
  vm.runInNewContext(assDialogueSettingsSource, sandbox);
  return { api: window.__dinoPatch03AssDialogueStyle, emitted, revoked, videoListeners };
}

const header = `[Script Info]\nScriptType: v4.00+\nPlayResX: 1920\nPlayResY: 1080\n\n[V4+ Styles]\nFormat: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding\nStyle: Default,Arial,20,&H00F0F0F0,&H000000FF,&H00000000,&H64000000,0,0,0,0,100,100,0,0,1,2,1,2,20,20,30,1\nStyle: Sign,Arial,18,&H00FFFFFF,&H000000FF,&H00000000,&H64000000,0,0,0,0,100,100,0,0,1,2,1,2,20,20,30,1\n\n[Events]\nFormat: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text\n`;

test('plain default dialogue uses a cloned style while special ASS and named styles stay intact', () => {
  const source = `${header}Dialogue: 0,0:00:01.00,0:00:03.00,Default,,0,0,0,,안녕하세요\nDialogue: 0,0:00:01.00,0:00:03.00,Default,,0,0,0,,{\\an8}화면 위 문구\nDialogue: 1,0:00:01.00,0:00:03.00,Default,,0,0,0,,레이어 효과\nDialogue: 0,0:00:01.00,0:00:03.00,Sign,,0,0,0,,간판`;
  const result = stylePlainAssDialogue(source, { size: 150, bold: true, outline: 3, position: 12 });

  assert.equal(result.changed, 1);
  assert.match(result.text, /Style: DinoPatchPlain,Arial,30,/);
  assert.match(result.text, /DinoPatchPlain,,0,0,0,,안녕하세요/);
  assert.match(result.text, /Default,,0,0,0,,\{\\an8\}화면 위 문구/);
  assert.match(result.text, /1,0:00:01\.00,0:00:03\.00,Default/);
  assert.match(result.text, /,Sign,,0,0,0,,간판/);
});

test('file colors remain intact by default; explicit and validated user colors change only cloned style colors', () => {
  const source = `${header}Dialogue: 0,0:00:01.00,0:00:03.00,Default,,0,0,0,,Plain line`;
  const preserve = stylePlainAssDialogue(source, { preserveFileColor: true });
  const override = stylePlainAssDialogue(source, { preserveFileColor: false });
  const selected = stylePlainAssDialogue(source, { preserveFileColor: false, color: '#12a4ef' });
  const invalid = stylePlainAssDialogue(source, { preserveFileColor: false, color: 'red; injected' });

  assert.match(preserve.text, /Style: DinoPatchPlain,Arial,20,&H00F0F0F0/);
  assert.match(override.text, /Style: DinoPatchPlain,Arial,20,&H00FFFFFF/);
  assert.match(override.text, /Style: DinoPatchPlain,Arial,20,&H00FFFFFF,&H000000FF,&H00000000,&H64000000/);
  assert.match(selected.text, /Style: DinoPatchPlain,Arial,20,&H00EFA412/);
  assert.match(invalid.text, /Style: DinoPatchPlain,Arial,20,&H00FFFFFF/);
});

test('ASS newline format is retained and transformed output is safe to run repeatedly', () => {
  const source = `${header}Dialogue: 0,0:00:01.00,0:00:03.00,Default,,0,0,0,,Plain line`.replace(/\n/g, '\r\n');
  const first = stylePlainAssDialogue(source, { size: 120, outline: 2 });
  const second = stylePlainAssDialogue(first.text, { size: 120, outline: 2 });

  assert.equal(first.changed, 1);
  assert.ok(first.text.includes('\r\n'));
  assert.equal(second.changed, 0);
  assert.equal(second.skipped, true);
});

test('unknown or malformed ASS format is rejected without changing source text', () => {
  for (const source of [
    '[Script Info]\nPlayResY: 1080\n[Events]\nFormat: Layer, Start, End, Style, Effect, Text\nDialogue: 0,0:00:01.00,0:00:03.00,Default,,Plain line',
    '[Script Info]\n[Events]\nFormat: Layer, Start, End, Text\nDialogue: 0,0:00:01.00,0:00:03.00,Plain line'
  ]) {
    const result = stylePlainAssDialogue(source, { size: 999, outline: 99 });
    assert.equal(result.text, source);
    assert.equal(result.changed, 0);
    assert.equal(result.skipped, true);
  }
});

test('position, size, weight and outline are clamped before a style is emitted', () => {
  const source = `${header}Dialogue: 0,0:00:01.00,0:00:03.00,Default,,0,0,0,,Plain line`;
  const result = stylePlainAssDialogue(source, { size: 999, bold: false, outline: 99, position: -100 });
  assert.equal(result.changed, 1);
  assert.match(result.text, /Style: DinoPatchPlain,Arial,36,/);
  assert.match(result.text, /,0,0,0,0,100,100,0,0,1,6,1,2,20,20,65,/);
});

test('the selected font and shadow are applied only to safe default dialogue', () => {
  const source = `${header}Dialogue: 0,0:00:01.00,0:00:03.00,Default,,0,0,0,,Plain line`;
  const result = stylePlainAssDialogue(source, { fontName: 'Nanum Gothic', shadow: 2.5 });
  const invalidFont = stylePlainAssDialogue(source, { fontName: 'Name,Injected,Value', shadow: 99 });
  assert.match(result.text, /Style: DinoPatchPlain,Nanum Gothic,20,/);
  assert.match(result.text, /,1,2,2\.5,2,20,20,/);
  assert.match(invalidFont.text, /Style: DinoPatchPlain,Arial,20,/);
  assert.match(invalidFont.text, /,2,6,2,20,20,/);
});

test('ASS style settings stay opt-in and invalid saved colors fall back safely', async () => {
  const assDialogueSettings = loadAssDialogueSettings();
  assert.equal(assDialogueSettings.getEnabled(), false);
  assert.equal(assDialogueSettings.getColor(), '#ffffff');
  assert.equal(await assDialogueSettings.prepare({ assPath: 'user-data/subtitles/item.ass' }), null);
});

test('browser renderer API is exposed and generated ASS resources are released on end, then restored after seek', async () => {
  const { api, emitted, revoked, videoListeners } = loadBrowserAssDialogueSettings();
  assert.equal(typeof api?.prepare, 'function');
  const subtitle = { assUrl: 'file:///original.ass', assPath: 'user-data/subtitles/item.ass' };

  assert.equal(await api.prepare(subtitle), 'blob:styled-ass');
  videoListeners.get('ended')();
  assert.deepEqual(revoked, ['blob:styled-ass']);
  assert.deepEqual(emitted, ['renderer-destroyed']);
  assert.equal(subtitle.assRenderGeneration, 1);
  assert.equal(api.isPlaybackEnded(), true);

  videoListeners.get('seeked')();
  assert.deepEqual(emitted, ['renderer-destroyed', 'dino-patch03-ass-dialogue-style-change']);
  assert.equal(api.isPlaybackEnded(), false);
});

test('the main-process ASS helper only reads real subtitle files under userData/subtitles', async t => {
  const start = mainSource.indexOf("ipcMain.handle('subtitle:style-ass'");
  const end = mainSource.indexOf('\n  async function findOnlineSubtitle', start);
  assert.ok(start >= 0 && end > start, 'subtitle style IPC is installed');
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'lilac-ass-style-boundary-'));
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  const userData = path.join(directory, 'user-data'), subtitleRoot = path.join(userData, 'subtitles'), outside = path.join(directory, 'outside.ass');
  fs.mkdirSync(subtitleRoot, { recursive: true });
  const inside = path.join(subtitleRoot, 'episode.ass'), source = `${header}Dialogue: 0,0:00:01.00,0:00:03.00,Default,,0,0,0,,Plain line`;
  fs.writeFileSync(inside, source); fs.writeFileSync(outside, source);
  const handlers = new Map(), context = vm.createContext({ fs, path, Buffer, app: { getPath: () => userData }, stylePlainAssDialogue, ipcMain: { handle: (name, handler) => handlers.set(name, handler) } });
  vm.runInContext(mainSource.slice(start, end), context);
  const handle = handlers.get('subtitle:style-ass');
  assert.equal((await handle({}, { path: inside, fontName: 'Nanum Gothic' })).changed, 1);
  assert.throws(() => handle({}, { path: outside }), /변환할 ASS 자막 파일이 없습니다/);
  assert.throws(() => handle({}, { path: path.join(subtitleRoot, 'missing.ass') }), /변환할 ASS 자막 파일이 없습니다/);
});
