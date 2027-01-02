'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const crypto = require('node:crypto');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const { applyCandidate, RUNTIME_DESTINATION } = require('../patches/patch03/modules/home-rail-drag.candidate.cjs');

const runtimeSource = fs.readFileSync(
  path.join(__dirname, '..', 'patches', 'patch03', 'modules', 'home-rail-drag.js'),
  'utf8',
);
const nativeRegistrySource = fs.readFileSync(
  path.join(__dirname, '..', 'tools', 'dino-patch-manager', 'native-rust', 'src', 'patch03_registry_candidates.rs'),
  'utf8',
);
const nativeRegistryModuleSource = fs.readFileSync(
  path.join(__dirname, '..', 'tools', 'dino-patch-manager', 'native-rust', 'src', 'patch03_registry.rs'),
  'utf8',
);
const OFFICIAL_ASAR_SHA256 = '5C48586F0DC7A2F00A099315D8915813590DA25533B0E6861B32A6E139A89786';

function hostFiles(lineEnding = '\n') {
  const app = [
    "for(const type of ['pointerenter','focus'])el.addEventListener(type,()=>readyArtwork(a),{once:true});",
    "if(/^(animenosub|reanime|miruro|ohli24|linkani):/.test(String(a.mal_id))){",
    "    let rest=0;const ask=()=>{clearTimeout(rest);rest=setTimeout(()=>{rest=-1;window.lilac.providerDetail(a).catch(()=>{})},120)};",
    "    el.addEventListener('pointerenter',()=>{if(rest!==-1)ask()});el.addEventListener('focus',()=>{if(rest!==-1)ask()});el.addEventListener('pointerleave',()=>{if(rest!==-1)clearTimeout(rest)});",
    '  }',
  ].join(lineEnding);
  return new Map([
    ['src/app.js', app],
    ['src/index.html', `<html>${lineEnding}<script src="app.js"></script>${lineEnding}</html>`],
  ]);
}

test('home drag candidate patches both hover request paths and loads its helper before app.js', () => {
  const source = hostFiles('\r\n');
  const original = new Map(source);
  const patched = applyCandidate(source, runtimeSource);
  const app = patched.get('src/app.js');
  const html = patched.get('src/index.html');

  assert.equal(source.get('src/app.js'), original.get('src/app.js'));
  assert.equal(source.get('src/index.html'), original.get('src/index.html'));
  assert.match(app, /registerCard\(el, cancelHomeHover\)/);
  assert.match(app, /el\.closest\('\.poster-rail'\) \? window\.__dinoPatch03HomeRailDrag : null/);
  assert.match(app, /if \(!dinoHomeRailDrag\) \{\s*let providerRest=0;/);
  assert.match(app, /shouldSuppressHoverRequests\(\)\) readyArtwork\(a\)/);
  assert.match(app, /providerDetail\(a\)\.catch/);
  assert.match(app, /if\(!dinoHomeRailDrag\.shouldSuppressHoverRequests\(\)\)window\.lilac\.providerDetail/);
  assert.ok(html.indexOf(`src="${RUNTIME_DESTINATION.slice(4)}"`)
    < html.indexOf('src="app.js"'));
  assert.equal(patched.get(RUNTIME_DESTINATION), runtimeSource);
  for (const file of ['src/app.js', 'src/index.html']) {
    const text = patched.get(file);
    assert.ok(text.includes('\r\n'));
    assert.equal(text.replace(/\r\n/g, '').includes('\n'), false);
  }
});

test('native validation registry reads home replacement templates from the candidate module', () => {
  assert.match(nativeRegistrySource, /candidate_template_constant\(candidate_source, "ARTWORK_ANCHOR"\)/);
  assert.match(nativeRegistrySource, /candidate_template_constant\(candidate_source, "ARTWORK_REPLACEMENT"\)/);
  assert.match(nativeRegistrySource, /candidate_template_constant\(candidate_source, "PROVIDER_HOVER_ANCHOR"\)/);
  assert.match(nativeRegistrySource, /candidate_template_constant\(candidate_source, "PROVIDER_HOVER_REPLACEMENT"\)/);
  assert.match(nativeRegistryModuleSource, /#\[cfg\(feature = "isolated-validation-candidates"\)\][\s\S]*?pub\(crate\) fn isolated_validation_candidate_registry\(\)[\s\S]*?requested_label_candidates::isolated_validation_candidate_registry\(\)/);
});

test('home drag candidate rejects missing, duplicate, and already connected host structures', () => {
  const missing = hostFiles();
  missing.set('src/app.js', 'const unrelated = true;');
  assert.throws(() => applyCandidate(missing, runtimeSource), /supported host anchor/);

  const duplicate = hostFiles();
  duplicate.set('src/app.js', `${duplicate.get('src/app.js')}\n${duplicate.get('src/app.js')}`);
  assert.throws(() => applyCandidate(duplicate, runtimeSource), /supported host anchor/);

  const connected = hostFiles();
  connected.set('src/index.html', `${connected.get('src/index.html')}\n<script src="${RUNTIME_DESTINATION.slice(4)}"></script>`);
  assert.throws(() => applyCandidate(connected, runtimeSource), /already connected/);
});

test('home drag candidate transforms the pinned official v0.5.67 host and preserves source line endings', t => {
  const archivePath = path.join(
    __dirname,
    '..',
    'validation-evidence',
    'lilacanime-v0.5.67-official-source',
    'app.asar',
  );
  if (!fs.existsSync(archivePath)) {
    t.skip('The fixed-hash official source archive is not present in this checkout.');
    return;
  }

  const archiveBytes = fs.readFileSync(archivePath);
  assert.equal(crypto.createHash('sha256').update(archiveBytes).digest('hex').toUpperCase(), OFFICIAL_ASAR_SHA256);
  const asar = require('@electron/asar');
  const packageJson = JSON.parse(asar.extractFile(archivePath, 'package.json').toString('utf8'));
  assert.equal(packageJson.version, '0.5.67');
  const source = new Map([
    ['src/app.js', asar.extractFile(archivePath, 'src/app.js').toString('utf8')],
    ['src/index.html', asar.extractFile(archivePath, 'src/index.html').toString('utf8')],
  ]);
  const patched = applyCandidate(source, runtimeSource);
  const app = patched.get('src/app.js');
  const html = patched.get('src/index.html');

  assert.match(app, /registerCard\(el, cancelHomeHover\)/);
  assert.match(app, /shouldSuppressHoverRequests\(\)/);
  assert.match(app, /providerDetail\(a\)\.catch/);
  assert.doesNotThrow(() => new vm.Script(app));
  assert.ok(html.indexOf('dino-patch03-home-rail-drag.js') < html.indexOf('<script src="app.js"></script>'));
  for (const file of ['src/app.js', 'src/index.html']) {
    const text = patched.get(file);
    assert.equal(text.replace(/\r\n/g, '').includes('\n'), false);
  }
});

function createEventTarget() {
  const listeners = new Map();
  return {
    listeners,
    addEventListener(type, callback, options) {
      const rows = listeners.get(type) || [];
      rows.push({ callback, options });
      listeners.set(type, rows);
    },
    dispatch(type, event) {
      for (const row of listeners.get(type) || []) row.callback(event);
    },
  };
}

function createElement(parent = null) {
  const listeners = new Map();
  return {
    nodeType: 1,
    parentElement: parent,
    closest(selector) {
      if (selector === '.anime-card') return this;
      if (selector.startsWith('button,')) return null;
      if (selector === '.poster-rail') return parent;
      return null;
    },
    addEventListener(type, callback) {
      const rows = listeners.get(type) || [];
      rows.push(callback);
      listeners.set(type, rows);
    },
    dispatch(type, event = {}) {
      for (const callback of listeners.get(type) || []) callback(event);
    },
  };
}

function previewHarness(cardCount = 2) {
  let now = 1000;
  const documentTarget = createEventTarget();
  const windowTarget = createEventTarget();
  const documentElement = { style: { userSelect: '', scrollBehavior: '' } };
  const cards = Array.from({ length: cardCount }, () => createElement(null));
  let railTraversalCount = 0;
  let railVisitedCount = 0;
  const rail = {
    clientWidth: 100,
    scrollWidth: 500,
    scrollLeft: 20,
    style: { scrollBehavior: 'smooth' },
    contains(target) { return cards.includes(target); },
    querySelectorAll(selector) {
      if (selector !== '.anime-card') return [];
      railTraversalCount += 1;
      railVisitedCount += cards.length;
      return cards;
    },
  };
  for (const card of cards) {
    card.parentElement = rail;
    card.closest = selector => selector === '.anime-card' ? card : selector === '.poster-rail' ? rail : null;
  }

  class FakeDate extends Date { static now() { return now; } }
  let nextTimer = 0;
  const timers = new Map();
  const context = {
    document: { ...documentTarget, documentElement },
    addEventListener: windowTarget.addEventListener.bind(windowTarget),
    Date: FakeDate,
    WeakMap,
    Object,
    setTimeout(callback, delay) {
      const id = ++nextTimer;
      timers.set(id, { callback, delay });
      return id;
    },
    clearTimeout(id) { timers.delete(id); },
  };
  context.window = context;
  context.document.addEventListener = documentTarget.addEventListener.bind(documentTarget);
  context.document.dispatch = documentTarget.dispatch.bind(documentTarget);
  vm.runInNewContext(runtimeSource, context, { filename: 'home-rail-drag.js' });
  let cancellations = 0;
  for (const card of cards) {
    context.__dinoPatch03HomeRailDrag.registerCard(card, () => { cancellations += 1; });
  }

  return {
    context,
    cardOne: cards[0],
    cardTwo: cards[1],
    cards,
    rail,
    get cancellations() { return cancellations; },
    get pendingTimers() { return timers.size; },
    get railTraversalCount() { return railTraversalCount; },
    get railVisitedCount() { return railVisitedCount; },
    setNow(value) { now = value; },
    dispatch(type, event) { documentTarget.dispatch(type, event); },
    runTimers() {
      const pending = Array.from(timers.values());
      timers.clear();
      for (const timer of pending) timer.callback();
      return pending.map(timer => timer.delay);
    },
  };
}

test('horizontal drag cancels pending hover work, scrolls only the rail, and suppresses the post-drag click', () => {
  const harness = previewHarness();
  const begin = {
    button: 0, pointerType: 'mouse', isPrimary: true, pointerId: 4,
    clientX: 120, clientY: 40, target: harness.cardOne,
  };
  harness.dispatch('pointerdown', begin);
  let prevented = false;
  harness.dispatch('pointermove', {
    pointerId: 4, clientX: 100, clientY: 42,
    preventDefault() { prevented = true; },
  });

  assert.equal(prevented, true);
  assert.equal(harness.rail.scrollLeft, 40);
  assert.equal(harness.cancellations, 1, 'drag start cancels only the card under the pointer');
  assert.equal(harness.railTraversalCount, 0);
  assert.equal(harness.context.__dinoPatch03HomeRailDrag.shouldSuppressHoverRequests(), true);

  harness.dispatch('pointerup', { pointerId: 4 });

  harness.dispatch('pointerover', { target: harness.cardTwo });
  assert.equal(harness.cancellations, 2, 'entering the next card cancels only that card');
  let clickPrevented = false;
  let clickStopped = false;
  harness.dispatch('click', {
    detail: 1,
    target: harness.cardOne,
    preventDefault() { clickPrevented = true; },
    stopImmediatePropagation() { clickStopped = true; },
  });
  assert.equal(clickPrevented, true);
  assert.equal(clickStopped, true);
});

test('ending a rail drag outside it does not suppress the next intentional card click', () => {
  const harness = previewHarness();
  harness.dispatch('pointerdown', {
    button: 0, pointerType: 'mouse', isPrimary: true, pointerId: 15,
    clientX: 120, clientY: 40, target: harness.cardOne,
  });
  harness.dispatch('pointermove', {
    pointerId: 15, clientX: 90, clientY: 40,
    preventDefault() {},
  });
  harness.dispatch('pointerup', { pointerId: 15, target: { nodeType: 1 } });

  let clickPrevented = false;
  let clickStopped = false;
  harness.dispatch('click', {
    detail: 1,
    target: harness.cardOne,
    preventDefault() { clickPrevented = true; },
    stopImmediatePropagation() { clickStopped = true; },
  });
  assert.equal(clickPrevented, false);
  assert.equal(clickStopped, false);
});

test('drag start avoids enumerating 100, 500, or 1,000 card rails', () => {
  for (const cardCount of [100, 500, 1000]) {
    const harness = previewHarness(cardCount);
    harness.dispatch('pointerdown', {
      button: 0, pointerType: 'mouse', isPrimary: true, pointerId: 12,
      clientX: 100, clientY: 30, target: harness.cardOne,
    });
    harness.dispatch('pointermove', {
      pointerId: 12, clientX: 80, clientY: 30,
      preventDefault() {},
    });
    assert.equal(harness.cancellations, 1, `${cardCount} cards: cancel current card only`);
    assert.equal(harness.railTraversalCount, 0, `${cardCount} cards: no whole-rail query`);
    assert.equal(harness.railVisitedCount, 0, `${cardCount} cards: no hidden node visits`);
  }
});

test('transformed hover callbacks do not fire artwork or provider detail requests during a drag', () => {
  const harness = previewHarness();
  const candidate = applyCandidate(hostFiles(), runtimeSource);
  const appContext = harness.context;
  let artworkRequests = 0;
  let providerDetailRequests = 0;
  appContext.__card = harness.cardOne;
  appContext.__anime = { mal_id: 'reanime:work-1' };
  appContext.__readyArtwork = () => { artworkRequests += 1; };
  appContext.lilac = { providerDetail: async () => { providerDetailRequests += 1; return {}; } };
  const appSnippet = [
    'const el = globalThis.__card;',
    'const a = globalThis.__anime;',
    'const readyArtwork = globalThis.__readyArtwork;',
    candidate.get('src/app.js'),
  ].join('\n');
  vm.runInContext(appSnippet, appContext, { filename: 'transformed-home-app.js' });

  harness.cardOne.dispatch('pointerenter');
  assert.equal(harness.pendingTimers, 2, 'the original artwork and detail waits are scheduled');
  harness.dispatch('pointerdown', {
    button: 0, pointerType: 'mouse', isPrimary: true, pointerId: 8,
    clientX: 100, clientY: 30, target: harness.cardOne,
  });
  harness.dispatch('pointermove', {
    pointerId: 8, clientX: 80, clientY: 30,
    preventDefault() {},
  });
  assert.equal(harness.pendingTimers, 0, 'the drag cancels already scheduled hover callbacks');
  harness.runTimers();
  assert.equal(artworkRequests, 0);
  assert.equal(providerDetailRequests, 0);

  harness.dispatch('pointerup', { pointerId: 8 });
  harness.setNow(1400);
  harness.cardOne.dispatch('pointerenter');
  assert.deepEqual(harness.runTimers(), [120, 120]);
  assert.equal(artworkRequests, 1, 'normal deliberate hover keeps its artwork behavior');
  assert.equal(providerDetailRequests, 1, 'normal deliberate hover keeps its provider detail behavior');
});

test('transformed non-home cards keep their original immediate artwork and delayed detail behavior', () => {
  const harness = previewHarness();
  const candidate = applyCandidate(hostFiles(), runtimeSource);
  const card = createElement(null);
  card.closest = selector => selector === '.anime-card' ? card : null;
  harness.context.__card = card;
  harness.context.__anime = { mal_id: 'miruro:work-2' };
  let artworkRequests = 0;
  let providerDetailRequests = 0;
  harness.context.__readyArtwork = () => { artworkRequests += 1; };
  harness.context.lilac = { providerDetail: async () => { providerDetailRequests += 1; return {}; } };
  const appSnippet = [
    'const el = globalThis.__card;',
    'const a = globalThis.__anime;',
    'const readyArtwork = globalThis.__readyArtwork;',
    candidate.get('src/app.js'),
  ].join('\n');
  vm.runInContext(appSnippet, harness.context, { filename: 'transformed-non-home-app.js' });

  card.dispatch('pointerenter');
  assert.equal(artworkRequests, 1, 'non-home artwork keeps the official immediate hover path');
  assert.equal(harness.pendingTimers, 1, 'provider detail remains debounced');
  harness.runTimers();
  assert.equal(providerDetailRequests, 1);
});

test('vertical scrolling, keyboard-generated clicks, and focused-card preparation are not hijacked', () => {
  const harness = previewHarness();
  harness.dispatch('pointerdown', {
    button: 0, pointerType: 'mouse', isPrimary: true, pointerId: 5,
    clientX: 40, clientY: 20, target: harness.cardOne,
  });
  let prevented = false;
  harness.dispatch('pointermove', {
    pointerId: 5, clientX: 41, clientY: 40,
    preventDefault() { prevented = true; },
  });
  assert.equal(prevented, false);
  assert.equal(harness.rail.scrollLeft, 20);
  assert.equal(harness.cancellations, 0);

  harness.dispatch('click', {
    detail: 0,
    target: harness.cardOne,
    preventDefault() { prevented = true; },
    stopImmediatePropagation() { throw new Error('keyboard click should not be stopped'); },
  });
  assert.equal(prevented, false);

  harness.setNow(2000);
  assert.equal(harness.context.__dinoPatch03HomeRailDrag.shouldSuppressHoverRequests(), false);
});
