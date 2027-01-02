const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const test = require('node:test');

const runtimePath = path.join(__dirname, '../patches/patch03/modules/op-ed-skip-shortcut.js');
const runtimeSource = fs.readFileSync(runtimePath, 'utf8');
const registrySource = fs.readFileSync(path.join(__dirname, '../tools/dino-patch-manager/native-rust/src/patch03_registry.rs'), 'utf8');
const moduleSource = fs.readFileSync(path.join(__dirname, '../tools/dino-patch-manager/native-rust/src/patch03_player_convenience.rs'), 'utf8');
const mainSource = fs.readFileSync(path.join(__dirname, '../tools/dino-patch-manager/native-rust/src/main.rs'), 'utf8');

class Element {
  constructor(tag = 'div') {
    this.tagName = tag.toUpperCase();
    this.children = [];
    this.attributes = new Map();
    this.listeners = new Map();
    this.className = '';
    this.textContent = '';
    this.id = '';
    this.parent = null;
  }
  append(...nodes) {
    for (const node of nodes) {
      node.parent = this;
      this.children.push(node);
    }
  }
  after(...nodes) {
    this.parent?.append(...nodes);
    this.parent?.register?.(...nodes);
  }
  closest(selector) {
    return selector === '.ps-row' ? this.closestRow : null;
  }
  addEventListener(name, callback) {
    const callbacks = this.listeners.get(name) || [];
    callbacks.push(callback);
    this.listeners.set(name, callbacks);
  }
  setAttribute(name, value) {
    this.attributes.set(name, String(value));
  }
  getAttribute(name) {
    return this.attributes.get(name) ?? null;
  }
  contains(target) {
    return target === this || this.children.some(child => child.contains(target));
  }
  click() {
    for (const callback of this.listeners.get('click') || []) callback({ target: this });
  }
}

function createHarness() {
  const byId = new Map();
  const documentListeners = new Map();
  const windowListeners = new Map();
  const storage = new Map();
  const root = new Element('div');
  root.register = (...nodes) => {
    const visit = node => {
      if (node.id) byId.set(node.id, node);
      for (const child of node.children) visit(child);
    };
    for (const node of nodes) visit(node);
  };

  const playPane = new Element('section');
  playPane.register = (...nodes) => root.register(...nodes);
  playPane.id = 'playPane';
  const seekRow = new Element('div');
  seekRow.className = 'ps-row ps-speed';
  const seekSteps = new Element('div');
  seekSteps.id = 'psSeekSteps';
  seekSteps.closestRow = seekRow;
  seekRow.append(seekSteps);
  playPane.append(seekRow);
  root.append(playPane);
  root.register(playPane, seekRow, seekSteps);

  const document = {
    hidden: false,
    activeElement: new Element('body'),
    querySelector: selector => selector === '#playerSettings [data-ps-pane="play"]' ? playPane : null,
    getElementById: id => byId.get(id) || null,
    createElement: tag => new Element(tag),
    addEventListener(name, callback) {
      const callbacks = documentListeners.get(name) || [];
      callbacks.push(callback);
      documentListeners.set(name, callbacks);
    }
  };
  const window = {
    addEventListener(name, callback) {
      const callbacks = windowListeners.get(name) || [];
      callbacks.push(callback);
      windowListeners.set(name, callbacks);
    }
  };
  const localStorage = {
    getItem: key => storage.get(key) ?? null,
    setItem: (key, value) => storage.set(key, String(value)),
    removeItem: key => storage.delete(key)
  };
  const context = vm.createContext({ document, window, localStorage });
  const run = () => vm.runInContext(runtimeSource, context);
  const dispatch = (target, name, event) => {
    for (const callback of target.get(name) || []) callback(event);
  };
  return { byId, document, documentListeners, dispatch, localStorage, run, seekRow, storage, windowListeners };
}

function keyEvent(code, overrides = {}) {
  return {
    code,
    repeat: false,
    ctrlKey: false,
    altKey: false,
    metaKey: false,
    shiftKey: false,
    prevented: false,
    stopped: false,
    preventDefault() { this.prevented = true; },
    stopImmediatePropagation() { this.stopped = true; },
    ...overrides
  };
}

function injectedOpEdBranch() {
  const literal = moduleSource.match(/^const OP_ED_NEW_BRANCH: &str = (".*");$/m)?.[1];
  assert.ok(literal, 'the generated OP/ED player branch is available');
  return JSON.parse(literal);
}

function runInjectedOpEdBranch(storedCode, pressedCode) {
  const skip = { clicks: 0, classList: { contains: () => false }, click() { this.clicks++; } };
  const event = keyEvent(pressedCode);
  const context = vm.createContext({
    document: { activeElement: { matches: () => false } },
    localStorage: { getItem: () => storedCode },
    playerSettingsOpen: () => false,
    $: selector => selector === '#skipNow' ? skip : null,
    toast: () => {}
  });
  vm.runInContext(`(function(event) { ${injectedOpEdBranch()}\n})`, context)(event);
  return { event, skip };
}

test('OP/ED setting is injected once with the official S default and accessible status', () => {
  const harness = createHarness();
  harness.run();
  harness.run();
  const row = harness.byId.get('dinoOpEdShortcutRow');
  const capture = harness.byId.get('dinoOpEdShortcutCapture');
  const status = harness.byId.get('dinoOpEdShortcutStatus');
  assert.ok(row);
  assert.equal(harness.seekRow.parent.children.filter(node => node.id === 'dinoOpEdShortcutRow').length, 1);
  assert.equal(capture.textContent, '단축키: S');
  assert.equal(capture.getAttribute('aria-pressed'), 'false');
  assert.equal(status.getAttribute('role'), 'status');
  assert.equal(status.getAttribute('aria-live'), 'polite');
});

test('a user can capture an unused letter and the selection is persisted for the player handler', () => {
  const harness = createHarness();
  harness.run();
  harness.byId.get('dinoOpEdShortcutCapture').click();
  const event = keyEvent('KeyK');
  harness.dispatch(harness.windowListeners, 'keydown', event);
  assert.equal(harness.storage.get('opEdSkipKey'), 'KeyK');
  assert.equal(event.prevented, true);
  assert.equal(event.stopped, true);
  assert.equal(harness.byId.get('dinoOpEdShortcutCapture').textContent, '단축키: K');
});

test('reserved or modified keys are rejected and Escape cancels capture', () => {
  const harness = createHarness();
  harness.run();
  const capture = harness.byId.get('dinoOpEdShortcutCapture');
  capture.click();
  const reserved = keyEvent('KeyF');
  harness.dispatch(harness.windowListeners, 'keydown', reserved);
  assert.equal(harness.storage.has('opEdSkipKey'), false);
  assert.match(harness.byId.get('dinoOpEdShortcutStatus').textContent, /다른 플레이어 기능/);
  const modified = keyEvent('KeyK', { ctrlKey: true });
  harness.dispatch(harness.windowListeners, 'keydown', modified);
  assert.equal(harness.storage.has('opEdSkipKey'), false);
  const escape = keyEvent('Escape');
  harness.dispatch(harness.windowListeners, 'keydown', escape);
  assert.equal(capture.textContent, '단축키: S');
  assert.match(harness.byId.get('dinoOpEdShortcutStatus').textContent, /취소/);
});

test('the generated player handler falls back from stale reserved keys and keeps UI reservations aligned', () => {
  const uiReserved = runtimeSource.match(/const RESERVED_CODES = new Set\(\[([^\]]+)\]\)/)?.[1];
  const playerReserved = injectedOpEdBranch().match(/const dinoSkipReservedCodes = new Set\(\[([^\]]+)\]\)/)?.[1];
  assert.ok(uiReserved);
  assert.ok(playerReserved);
  const values = text => [...text.matchAll(/'(Key[A-Z])'/g)].map(match => match[1]);
  assert.deepEqual(values(playerReserved), values(uiReserved));

  const staleReservedAction = runInjectedOpEdBranch('KeyC', 'KeyC');
  assert.equal(staleReservedAction.skip.clicks, 0);
  assert.equal(staleReservedAction.event.prevented, false);

  const defaultAction = runInjectedOpEdBranch('KeyC', 'KeyS');
  assert.equal(defaultAction.skip.clicks, 1);
  assert.equal(defaultAction.event.prevented, true);

  const configuredAction = runInjectedOpEdBranch('KeyK', 'KeyK');
  assert.equal(configuredAction.skip.clicks, 1);
  assert.equal(configuredAction.event.prevented, true);
});

test('reset returns the key to the official default without an additional request path', () => {
  const harness = createHarness();
  harness.storage.set('opEdSkipKey', 'KeyK');
  harness.run();
  harness.byId.get('dinoOpEdShortcutReset').click();
  assert.equal(harness.storage.has('opEdSkipKey'), false);
  assert.equal(harness.byId.get('dinoOpEdShortcutCapture').textContent, '단축키: S');
  assert.equal(harness.windowListeners.get('keydown').length, 1);
  assert.doesNotMatch(runtimeSource, /fetch\s*\(/);
});

test('the candidate episodeTitle body prefers explicit Korean fields and retains the official fallback', () => {
  const body = moduleSource.match(/const KOREAN_EPISODE_TITLE_WITH_EXPLICIT_KOREAN: &str = r#"([\s\S]*?)"#;/)?.[1];
  assert.ok(body, 'candidate renderer body is available for direct behavior checks');
  const context = vm.createContext({});
  vm.runInContext(body, context);
  for (const field of ['title_korean', 'title_ko', 'korean_title', 'titleKo']) {
    assert.equal(context.episodeTitle({ [field]: '  한국어 회차명  ', name: '12' }), '한국어 회차명');
  }
  assert.equal(context.episodeTitle({ title_korean: 'English only', name: '12' }), '12화');
  assert.equal(context.episodeTitle({ number: 3 }), '3화');
  assert.equal(context.episodeTitle({ name: 'OVA' }), 'OVA');
});

test('new player modules are only reachable through isolated validation candidates', () => {
  assert.match(registrySource, /isolated_validation_candidate_registry\(\)[\s\S]*with_additional_modules\(player_convenience::isolated_validation_modules\(\)\)/);
  const productionStart = registrySource.indexOf('pub fn production_registry()');
  const candidatesStart = registrySource.indexOf('#[path = "patch03_registry_candidates.rs"]', productionStart);
  assert.ok(productionStart >= 0 && candidatesStart > productionStart);
  assert.doesNotMatch(registrySource.slice(productionStart, candidatesStart), /op-ed-skip-shortcut|korean-episode-title-display/);
  assert.match(moduleSource, /episode\?\.title_korean/);
  assert.match(moduleSource, /episode\?\.title_ko/);
  assert.match(moduleSource, /episode\?\.korean_title/);
  assert.match(moduleSource, /episode\?\.titleKo/);
  assert.match(moduleSource, /name\+'화':name/);
  assert.doesNotMatch(runtimeSource, /fetch\s*\(|resolveTitles|translate/);
  assert.doesNotMatch(injectedOpEdBranch(), /fetch\s*\(|resolveTitles|translate/);
  assert.match(moduleSource, /src\/dino-patch03-op-ed-shortcut\.js/);
  assert.match(moduleSource, /OP_ED_SCRIPT_TAG/);
  assert.match(moduleSource, /OP_ED_SCRIPT_PATH/);
  assert.match(moduleSource, /isolated_validation_modules\(\)/);
  assert.match(mainSource, /registeredModuleCount"\], 11/);
});
