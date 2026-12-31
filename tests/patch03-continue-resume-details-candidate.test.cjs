'use strict';

const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const moduleRoot = path.join(root, 'patches', 'patch03', 'modules');
const {
  RUNTIME_DESTINATION,
  STYLE_DESTINATION,
  applyCandidate,
} = require(path.join(moduleRoot, 'continue-resume-details.candidate.cjs'));
const historyRuntime = fs.readFileSync(path.join(moduleRoot, 'history-grouping.js'), 'utf8');
const historyStyle = fs.readFileSync(path.join(moduleRoot, 'history-grouping.css'), 'utf8');
const { applyCandidate: applyHistoryCandidate } = require(path.join(moduleRoot, 'history-grouping.candidate.cjs'));
const candidateSource = fs.readFileSync(path.join(moduleRoot, 'continue-resume-details.candidate.cjs'), 'utf8');
const runtimeSource = fs.readFileSync(path.join(moduleRoot, 'continue-resume-details.js'), 'utf8');
const styleSource = fs.readFileSync(path.join(moduleRoot, 'continue-resume-details.css'), 'utf8');
const registrySource = fs.readFileSync(
  path.join(root, 'tools', 'dino-patch-manager', 'native-rust', 'src', 'patch03_registry_candidates.rs'),
  'utf8',
);

function rustCandidateConstant(name) {
  const marker = `const ${name} = `;
  const first = candidateSource.indexOf(marker);
  assert.ok(first >= 0, `missing candidate constant ${name}`);
  assert.equal(candidateSource.indexOf(marker, first + marker.length), -1, `duplicate candidate constant ${name}`);
  const tail = candidateSource.slice(first + marker.length);
  const delimiter = tail[0];
  assert.ok(['`', '"', "'"].includes(delimiter), `unsupported candidate literal ${name}`);
  const end = tail.indexOf(delimiter, 1);
  assert.ok(end > 0, `unterminated candidate literal ${name}`);
  const value = tail.slice(1, end);
  assert.ok(!value.includes('\\'), `escaped candidate literal ${name}`);
  if (delimiter === '`') assert.ok(!value.includes('${'), `interpolated candidate literal ${name}`);
  assert.match(tail.slice(end + 1), /^\s*;/, `missing candidate literal terminator ${name}`);
  return value;
}

test('native registry candidate templates are plain literals readable by its Rust extractor', () => {
  for (const name of [
    'RENDER_ANCHOR', 'RENDER_REPLACEMENT', 'LIVE_POSITION_ANCHOR', 'LIVE_POSITION_REPLACEMENT',
    'LIVE_CARD_ANCHOR', 'LIVE_CARD_REPLACEMENT', 'RESUME_CONTEXT_ANCHOR', 'RESUME_CONTEXT_REPLACEMENT',
    'RESUME_TARGET_ANCHOR', 'RESUME_TARGET_REPLACEMENT', 'SAVE_BIND_ANCHOR', 'SAVE_BIND_REPLACEMENT',
    'SCRIPT_ANCHOR', 'SCRIPT_REPLACEMENT',
  ]) assert.ok(rustCandidateConstant(name).length > 0, name);
});

function officialHost(version) {
  const metadata = {
    '0.5.67': {
      path: path.join(root, 'validation-evidence', 'lilacanime-v0.5.67-official-source', 'app.asar'),
      sha256: '5C48586F0DC7A2F00A099315D8915813590DA25533B0E6861B32A6E139A89786',
    },
    '0.5.68': {
      path: path.join(root, 'validation-evidence', 'lilacanime-v0.5.68-patch03-transaction', 'install', 'resources', 'app.asar'),
      sha256: '863C005D760F3EFBB7FFF48DCEA493D62844D360063CA0EA9AFE20D197E975A2',
    },
  }[version];
  assert.ok(metadata, `unsupported pinned host ${version}`);
  assert.ok(fs.existsSync(metadata.path), `fixed-hash official v${version} host is missing`);
  const bytes = fs.readFileSync(metadata.path);
  assert.equal(crypto.createHash('sha256').update(bytes).digest('hex').toUpperCase(), metadata.sha256);
  const asar = require('@electron/asar');
  const packageJson = JSON.parse(asar.extractFile(metadata.path, 'package.json').toString('utf8'));
  assert.equal(packageJson.version, version);
  return new Map([
    ['src/app.js', asar.extractFile(metadata.path, 'src/app.js').toString('utf8')],
    ['src/index.html', asar.extractFile(metadata.path, 'src/index.html').toString('utf8')],
  ]);
}

for (const version of ['0.5.67', '0.5.68']) {
  test(`continue resume details candidate transforms pinned official v${version}`, () => {
    const source = officialHost(version);
    const before = new Map(source);
    const patched = applyCandidate(source, runtimeSource, styleSource);
    const app = patched.get('src/app.js');
    const html = patched.get('src/index.html');
    assert.equal(source.get('src/app.js'), before.get('src/app.js'), 'candidate generation leaves source bytes unchanged');
    assert.equal(source.get('src/index.html'), before.get('src/index.html'), 'candidate generation leaves source bytes unchanged');
    assert.match(app, /__dinoPatch03ContinueDetails\?\.update\(el,h\)/);
    assert.match(app, /__dinoPatch03ContinueDetails\?\.update\(card,item,duration\)/);
    assert.match(app, /__dinoPatch03ContinueDetails\?\.bindSave/);
    assert.match(app, /resumeSeconds:Number\.isFinite\(item\.positionSeconds\)/);
    assert.match(app, /__dinoPatch03ContinueDetails\?\.resumeTarget\(pendingResumeSeconds,currentPlaybackContext\?\.resumeProgress/);
    assert.ok(html.indexOf('dino-patch03-continue-resume-details.css') < html.indexOf('<script src="app.js"></script>'));
    assert.ok(html.indexOf('dino-patch03-continue-resume-details.js') < html.indexOf('<script src="app.js"></script>'));
    assert.equal(patched.get(RUNTIME_DESTINATION), runtimeSource);
    assert.equal(patched.get(STYLE_DESTINATION), styleSource);
    assert.doesNotThrow(() => new vm.Script(app));
    assert.doesNotThrow(() => new vm.Script(runtimeSource));
    for (const file of ['src/app.js', 'src/index.html']) {
      const text = patched.get(file);
      assert.equal(text.replace(/\r\n/g, '').includes('\n') && text.includes('\r\n'), false, `${version} keeps one line-ending style`);
    }
  });
}

for (const version of ['0.5.67', '0.5.68']) {
  test(`history grouping and continue details compose against the pinned v${version} host`, () => {
    const host = officialHost(version);
    const before = new Map(host);
    const originalSaveCalls = (host.get('src/app.js').match(/saveHistorySoon\(\)/g) || []).length;
    const historyConnected = applyHistoryCandidate(host, historyRuntime, historyStyle);
    const combined = applyCandidate(historyConnected, runtimeSource, styleSource);
    const html = combined.get('src/index.html');
    const patchedApp = combined.get('src/app.js');
    assert.equal(host.get('src/app.js'), before.get('src/app.js'), 'candidate composition leaves official source immutable');
    assert.equal(host.get('src/index.html'), before.get('src/index.html'), 'candidate composition leaves official markup immutable');
    assert.doesNotThrow(() => new vm.Script(patchedApp));
    assert.match(patchedApp, /__dinoPatch03HistoryGroups\?\.render\(list,state\.history,historySelection\.active\)/);
    assert.match(patchedApp, /__dinoPatch03ContinueDetails\?\.update\(el,h\)/);
    assert.match(patchedApp, /__dinoPatch03ContinueDetails\?\.bindSave/);
    assert.equal((patchedApp.match(/saveHistorySoon\(\)/g) || []).length, originalSaveCalls + 1,
      'continue position details add one call to the official history save path and no parallel writer');
    const historyScript = html.indexOf('dino-patch03-history-groups.js');
    const resumeScript = html.indexOf('dino-patch03-continue-resume-details.js');
    const hostScript = html.indexOf('<script src="app.js"></script>');
    assert.ok(historyScript >= 0 && resumeScript >= 0 && hostScript >= 0);
    assert.ok(historyScript < hostScript && resumeScript < hostScript,
      'both optional runtimes load before the shared official app renderer');
    assert.equal(combined.get('src/dino-patch03-history-groups.js'), historyRuntime);
    assert.equal(combined.get('src/dino-patch03-continue-resume-details.js'), runtimeSource);
  });
}

test('resume time display uses saved position and duration without changing history records', () => {
  const document = { createElement: () => ({ className: '', hidden: false, textContent: '' }) };
  const episode = { textContent: 'EP.3 · 25% 시청' };
  const title = { textContent: '은하열차', nextSibling: episode };
  const card = {
    ownerDocument: document,
    dataset: {},
    attrs: { 'aria-label': '이어서 보기 · 은하열차 · EP.3 · 25% 시청' },
    children: [title, episode],
    getAttribute(name) { return this.attrs[name] || ''; },
    setAttribute(name, value) { this.attrs[name] = String(value); },
    querySelector(selector) {
      if (selector === 'b') return title;
      if (selector === ':scope > span') return episode;
      return this.children.find(child => selector === `.${child.className}`) || null;
    },
    insertBefore(child, reference) {
      const index = this.children.indexOf(reference);
      this.children.splice(index < 0 ? this.children.length : index, 0, child);
    },
    append(child) { this.children.push(child); },
  };
  const record = {
    positionSeconds: 312,
    durationSeconds: 1460,
    progress: 25,
    anime: { title: '은하열차', title_japanese: '銀河列車', title_english: 'Galaxy Train' },
  };
  const original = JSON.stringify(record);
  const context = vm.createContext({ document });
  vm.runInContext(runtimeSource, context);
  assert.equal(context.__dinoPatch03ContinueDetails.update(card, record), true);
  assert.equal(card.querySelector('.continue-original').textContent, '원제 銀河列車');
  assert.equal(card.querySelector('.continue-resume-position').textContent, '이어보기 5:12 · 전체 24:20');
  assert.equal(card.attrs['aria-label'], '은하열차 · 원제 銀河列車 · EP.3 · 25% 시청 · 저장 위치 5:12 / 24:20');
  assert.equal(context.__dinoPatch03ContinueDetails.update(card, { positionSeconds: 90 }, 1400), true);
  assert.equal(card.querySelector('.continue-resume-position').textContent, '이어보기 1:30 · 전체 23:20');
  assert.equal(card.querySelector('.continue-original').hidden, true, 'reused cards hide stale original title data');
  assert.equal(card.attrs['aria-label'], '은하열차 · EP.3 · 25% 시청 · 저장 위치 1:30 / 23:20', 'accessible labels are rebuilt without stale or repeated fields');
  assert.equal(JSON.stringify(record), original, 'display-only module does not mutate persisted history');
  assert.equal(context.__dinoPatch03ContinueDetails.update(card, { progress: 25 }), false);
  assert.equal(card.querySelector('.continue-resume-position').hidden, true, 'invalid stored timing stays hidden');
  assert.equal(card.attrs['aria-label'], '은하열차 · EP.3 · 25% 시청', 'invalid timing removes old resume text without duplicating it');
  assert.equal(context.__dinoPatch03ContinueDetails.update(card, { positionSeconds: null, progress: 25 }, 1400), false,
    'a missing stored position must not be coerced to zero when a live duration is available');
  assert.equal(card.querySelector('.continue-resume-position').hidden, true,
    'unknown position stays hidden instead of advertising 0:00 as a saved position');
  assert.equal(context.__dinoPatch03ContinueDetails.update(card, { positionSeconds: '', durationSeconds: '', progress: 25 }, 1400), false,
    'blank persisted timing is treated as missing data');
  assert.equal(context.__dinoPatch03ContinueDetails.resumeTarget(312, 25, 1460, 1480), 312 * 1480 / 1460);
  assert.equal(context.__dinoPatch03ContinueDetails.resumeTarget(null, 25, null, 1480), 370);
  assert.equal(context.__dinoPatch03ContinueDetails.resumeTarget(null, 0, null, 1480), null);
  assert.equal(context.__dinoPatch03ContinueDetails.resumeTarget(1400, 96, 1460, 1480), 0, 'the official 95 percent restart rule wins over exact seconds');
  assert.equal(context.__dinoPatch03ContinueDetails.resumeTarget(1387, 80, 1460, 1480), 0, 'position ratio also protects a stale progress field');
  assert.match(styleSource, /aspect-ratio: 16 \/ 9/);
  assert.match(styleSource, /-webkit-line-clamp: 2/);
  assert.match(styleSource, /@media \(max-width: 760px\)/);
});

test('seek and renderer lifecycle flushes are keyed, coalesced, and do not add timers', () => {
  const listeners = new Map();
  const video = {
    dataset: {},
    addEventListener(type, handler) { listeners.set(`video:${type}`, handler); },
  };
  const documentListeners = new Map();
  const document = {
    visibilityState: 'visible',
    querySelector: selector => selector === '#video' ? video : null,
    addEventListener(type, handler) { documentListeners.set(type, handler); },
  };
  const windowListeners = new Map();
  const context = vm.createContext({
    document,
    addEventListener(type, handler) { windowListeners.set(type, handler); },
  });
  vm.runInContext(runtimeSource, context);
  let snapshot = { key: 'work:ep-3', positionSeconds: 312.9, durationSeconds: 1460, saves: 0 };
  const bind = () => context.__dinoPatch03ContinueDetails.bindSave(() => ({
    key: snapshot.key,
    positionSeconds: snapshot.positionSeconds,
    durationSeconds: snapshot.durationSeconds,
    save: () => { snapshot.saves += 1; },
  }));
  assert.equal(bind(), true);
  assert.equal(bind(), false, 'binding twice does not register another handler set');
  assert.ok(listeners.has('video:ended'), 'end is flushed before automatic next-episode handling');
  listeners.get('video:seeked')();
  listeners.get('video:seeked')();
  assert.equal(snapshot.saves, 1, 'same seek position is saved once');
  snapshot.positionSeconds = 315;
  listeners.get('video:seeked')();
  assert.equal(snapshot.saves, 2, 'a new position is saved');
  document.visibilityState = 'hidden';
  documentListeners.get('visibilitychange')();
  windowListeners.get('pagehide')();
  assert.equal(snapshot.saves, 2, 'hidden and pagehide duplicate is coalesced');
  snapshot.key = 'another-work:ep-1';
  windowListeners.get('pagehide')();
  assert.equal(snapshot.saves, 3, 'a changed work key is not mistaken for a duplicate');
  snapshot.positionSeconds = 1460;
  listeners.get('video:ended')();
  assert.equal(snapshot.saves, 4, 'end-of-episode position is stored before the next episode starts');
  listeners.get('video:ended')();
  assert.equal(snapshot.saves, 4, 'repeat ended notification is coalesced');
});

test('candidate rejects unsafe host anchors and connects to the production registry', () => {
  const source = officialHost('0.5.68');
  assert.throws(() => applyCandidate(new Map([['src/app.js', 'init();'], ['src/index.html', source.get('src/index.html')]]), runtimeSource, styleSource), /supported host anchor/);
  const duplicate = new Map(source);
  duplicate.set('src/app.js', `${duplicate.get('src/app.js')}\n${duplicate.get('src/app.js')}`);
  assert.throws(() => applyCandidate(duplicate, runtimeSource, styleSource), /supported host anchor/);
  const alreadyConnected = applyCandidate(source, runtimeSource, styleSource);
  alreadyConnected.delete(RUNTIME_DESTINATION);
  alreadyConnected.delete(STYLE_DESTINATION);
  assert.throws(() => applyCandidate(alreadyConnected, runtimeSource, styleSource), /already connected/);
  assert.match(registrySource, /continue_resume_details/);
  assert.match(registrySource, /dino\.patch03\.module\.continue-resume-position-details/);
  const production = registrySource.match(/pub\(crate\) fn production_requested_module_registry\(\)[\s\S]*?\n}\n/);
  assert.ok(production, 'reviewed Patch 03 modules should have a production registry entrypoint');
  assert.match(production[0], /StaticCandidateModule::genre_labels/);
  assert.match(production[0], /StaticCandidateModule::catalog_tags/);
  assert.match(production[0], /StaticCandidateModule::home_rail_drag/);
  assert.match(production[0], /StaticCandidateModule::history_grouping/);
  assert.match(production[0], /StaticCandidateModule::continue_resume_details/);
});
