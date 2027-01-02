'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

if (!process.versions.electron) {
  assert.ok(process.env.DINO_SEARCH_AUTOCOMPLETE_TEMP_ROOT, 'isolated Electron temp root is required');
  const electronCli = path.join(__dirname, '..', 'node_modules', 'electron', 'cli.js');
  const child = spawnSync(process.execPath, [electronCli, __filename], {
    cwd: path.join(__dirname, '..'),
    env: { ...process.env, DINO_SEARCH_AUTOCOMPLETE_PREFLIGHT: 'pass' },
    stdio: 'inherit',
    timeout: 120000,
  });
  if (child.error) throw child.error;
  process.exit(child.status ?? 1);
}

assert.equal(process.env.DINO_SEARCH_AUTOCOMPLETE_PREFLIGHT, 'pass', 'Node launcher must start the isolated Electron check');
const { app, BrowserWindow } = require('electron');
const tempRoot = path.resolve(process.env.DINO_SEARCH_AUTOCOMPLETE_TEMP_ROOT || '');
assert.ok(process.env.DINO_SEARCH_AUTOCOMPLETE_TEMP_ROOT, 'isolated Electron temp root is required');
for (const name of ['appData', 'userData', 'sessionData', 'temp', 'logs', 'crashDumps', 'cache']) {
  fs.mkdirSync(path.join(tempRoot, name), { recursive: true });
}
app.setPath('appData', path.join(tempRoot, 'appData'));
app.setPath('userData', path.join(tempRoot, 'userData'));
app.setPath('sessionData', path.join(tempRoot, 'sessionData'));
app.setPath('temp', path.join(tempRoot, 'temp'));
app.setPath('logs', path.join(tempRoot, 'logs'));
app.setPath('crashDumps', path.join(tempRoot, 'crashDumps'));
app.commandLine.appendSwitch('user-data-dir', path.join(tempRoot, 'userData'));
app.commandLine.appendSwitch('disk-cache-dir', path.join(tempRoot, 'cache'));
app.commandLine.appendSwitch('crash-dumps-dir', path.join(tempRoot, 'crashDumps'));
app.disableHardwareAcceleration();

async function run() {
  const sourcePath = path.join(__dirname, '..', 'src', 'integrated-search.js');
  const source = fs.readFileSync(sourcePath, 'utf8');
  const html = '<!doctype html><meta charset="utf-8"><div class="search-host">'
    + '<input id="globalSearch"><div class="dino-search-suggestions hidden" data-dino-search-suggestions>'
    + '<div id="globalSearchSuggestions" data-dino-search-suggestion-list role="listbox"></div>'
    + '<button type="button" data-dino-clear-search-history>최근 검색 기록 지우기</button></div></div>';
  await app.whenReady();
  const window = new BrowserWindow({
    show: false,
    width: 480,
    height: 320,
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true },
  });
  await window.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(html));
  await window.webContents.executeJavaScript(source);
  const result = await window.webContents.executeJavaScript(`(() => {
    const input = document.querySelector('#globalSearch');
    const popup = input.parentElement.querySelector('[data-dino-search-suggestions]');
    const list = popup.querySelector('[data-dino-search-suggestion-list]');
    const searches = [], saved = [];
    let candidateReads = 0;
    const autocomplete = window.LilacIntegratedSearch.installSearchAutocomplete({
      document,
      storage: { get: () => [], set: (key, value) => saved.push([key, value]) },
      getCandidates: () => { candidateReads++; return [{
        mal_id: 9123, title: 'Ninja', title_english: 'Ninja', title_japanese: '忍者', title_korean: '닌자'
      }]; },
      search: query => searches.push(query)
    });
    if (!autocomplete) throw new Error('autocomplete binding was not installed');
    const check = (name, condition) => { if (!condition) throw new Error('ELECTRON_CHECK_FAILED: ' + name); };

    input.value = 'にんじゃ';
    input.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true }));
    input.dispatchEvent(new InputEvent('input', {
      bubbles: true, inputType: 'insertCompositionText', data: 'ん', isComposing: true
    }));
    const composingEnter = new KeyboardEvent('keydown', {
      bubbles: true, cancelable: true, key: 'Enter', isComposing: true
    });
    input.dispatchEvent(composingEnter);
    const legacyImeEnter = new KeyboardEvent('keydown', {
      bubbles: true, cancelable: true, key: 'Enter', keyCode: 229, which: 229
    });
    input.dispatchEvent(legacyImeEnter);
    check('composition hides stale options and skips partial-query rendering', candidateReads === 0 && list.children.length === 0);
    check('IME Enter keys do not submit or prevent the input method', searches.length === 0
      && !composingEnter.defaultPrevented && !legacyImeEnter.defaultPrevented);

    input.value = '忍者';
    input.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true, data: '忍者' }));
    check('completed composition renders the intended Japanese title', candidateReads === 1
      && list.querySelectorAll('[role="option"]')[0]?.textContent === '닌자');
    input.dispatchEvent(new InputEvent('input', {
      bubbles: true, inputType: 'insertText', data: '忍者', isComposing: false
    }));
    check('final input does not duplicate the composition render', candidateReads === 1);

    const normalEnter = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, key: 'Enter' });
    input.dispatchEvent(normalEnter);
    check('normal Enter submits the completed query', normalEnter.defaultPrevented
      && searches.length === 1 && searches[0] === '忍者');
    check('completed query is saved once in local history', saved.length === 1);
    return { pass: 6, candidateReads, searches, savedCount: saved.length, optionCount: list.querySelectorAll('[role="option"]').length };
  })()`);
  assert.equal(result.pass, 6);
  console.log('SEARCH_AUTOCOMPLETE_ELECTRON=' + JSON.stringify(result));
  window.destroy();
  app.exit(0);
}

run().catch(error => {
  console.error(error?.stack || error);
  app.exit(1);
});
