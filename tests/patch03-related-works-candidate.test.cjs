'use strict';

const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const test = require('node:test');

const moduleDir = path.join(__dirname, '..', 'patches', 'patch03', 'modules');
const runtimeSource = fs.readFileSync(path.join(moduleDir, 'related-works.js'), 'utf8');
const styleSource = fs.readFileSync(path.join(moduleDir, 'related-works.css'), 'utf8');
const { applyCandidate, RUNTIME_DESTINATION, STYLE_DESTINATION } = require('../patches/patch03/modules/related-works.candidate.cjs');
const OFFICIAL_ASAR_SHA256 = '5C48586F0DC7A2F00A099315D8915813590DA25533B0E6861B32A6E139A89786';

function hostFiles(lineEnding = '\r\n') {
  return new Map([
    ['src/app.js',
      "function relationLabel(value=''){return String(value).replace(/_/g,' ').toLowerCase().replace(/^./,c=>c.toUpperCase())}" + lineEnding
      + "function renderRelated(groups){" + lineEnding
      + "  const block=$('#relatedBlock'),tabs=$('#detailContent .detail-tabs');if(!block||!groups.length)return;" + lineEnding
      + "  block.replaceChildren(...groups.map(group=>{const el=document.createElement('div');el.className='related-group';el.innerHTML='<h3></h3>';return el}));" + lineEnding
      + "  tabs.classList.remove('hidden');" + lineEnding
      + "}" + lineEnding],
    ['src/index.html', '<main><script src="app.js"></script></main>'],
  ]);
}

function loadRuntime({ turkishLocale = false } = {}) {
  const window = {};
  const context = vm.createContext({ window, globalThis: window });
  if (turkishLocale) {
    vm.runInContext("String.prototype.toLocaleUpperCase = function() { return this.replace(/i/g, 'İ').toUpperCase(); }; String.prototype.toLocaleLowerCase = function() { return this.replace(/I/g, 'ı').replace(/İ/g, 'i').toLowerCase(); };", context);
  }
  vm.runInContext(runtimeSource, context);
  return window.__dinoPatch03RelatedWorks;
}

test('related-work labels use clear Korean relationship names and preserve unknown names', () => {
  const api = loadRuntime();
  assert.equal(api.label('SEQUEL'), '정식 후속작');
  assert.equal(api.label('SIDE_STORY'), '외전');
  assert.equal(api.label('spin-off'), '스핀오프');
  assert.equal(api.label('unreviewed_relation'), 'Unreviewed relation');
  assert.equal(api.label(''), '');
});

test('related-work labels stay stable under Turkish casing rules', () => {
  const api = loadRuntime({ turkishLocale: true });
  assert.equal(api.label('ADAPTATION'), '원작·각색 관계');
  assert.equal(api.label('COMPILATION'), '모음 작품');
  assert.equal(api.label('unreviewed_relation'), 'Unreviewed relation');
});

test('related works sort confirmed relation types and dedupe only stable identities', () => {
  const api = loadRuntime();
  const sequel = { anilistId: 101, malId: 201, title: 'Verified sequel' };
  const input = [
    { name: '외전', items: [{ anilistId: 202, title: 'Story' }] },
    { name: '정식 후속작', items: [sequel, { anilist_id: 101, mal_id: 201, title: 'Duplicate via source' }, { anilistId: 101, malId: 999, title: 'Conflicting global IDs' }, { title: 'Ambiguous one' }, { title: 'Ambiguous one' }] },
    { name: '전편', items: [
      { provider: 'reanime', id: 'same-local-id', title: 'Provider A' },
      { provider: 'miruro', id: 'same-local-id', title: 'Provider B' },
      { provider: 'reanime', id: 'season-shared-id', season: 'spring', year: 2024, type: 'TV', title: 'Older season' },
      { provider: 'reanime', id: 'season-shared-id', season: 'fall', year: 2025, type: 'TV', title: 'Newer season' },
    ] },
    { name: '미확인 관계', items: [{ title: 'Keep unknown relation' }] },
    { name: '빈 관계', items: [] },
    null,
  ];
  const before = JSON.stringify(input);
  const output = api.prepare(input);
  assert.deepEqual(output.map(group => group.name), ['정식 후속작', '전편', '외전', '미확인 관계']);
  assert.equal(output[0].items.length, 4, 'only the exact verified ID pair is removed; conflicting and ambiguous entries remain');
  assert.equal(output[1].items.length, 4, 'provider-local IDs stay namespaced and do not merge season/year variants');
  assert.equal(output[3].items[0].title, 'Keep unknown relation');
  assert.equal(JSON.stringify(input), before, 'the source relation groups and records remain untouched');
});

test('related-work candidate transforms the pinned official host and keeps source immutable', t => {
  const archivePath = path.join(__dirname, '..', 'validation-evidence', 'lilacanime-v0.5.67-official-source', 'app.asar');
  if (!fs.existsSync(archivePath)) {
    t.skip('The fixed-hash official source archive is not present in this checkout.');
    return;
  }
  const bytes = fs.readFileSync(archivePath);
  assert.equal(crypto.createHash('sha256').update(bytes).digest('hex').toUpperCase(), OFFICIAL_ASAR_SHA256);
  const asar = require('@electron/asar');
  const source = new Map([
    ['src/app.js', asar.extractFile(archivePath, 'src/app.js').toString('utf8')],
    ['src/index.html', asar.extractFile(archivePath, 'src/index.html').toString('utf8')],
  ]);
  const originalApp = source.get('src/app.js');
  const originalHtml = source.get('src/index.html');
  const output = applyCandidate(source, runtimeSource, styleSource);
  const app = output.get('src/app.js');
  const html = output.get('src/index.html');
  assert.equal(source.get('src/app.js'), originalApp);
  assert.equal(source.get('src/index.html'), originalHtml);
  assert.match(app, /__dinoPatch03RelatedWorks\?\.prepare\(groups\)/);
  assert.match(app, /dataset\.relationType=group\.relationType/);
  assert.doesNotThrow(() => new vm.Script(app));
  assert.ok(html.indexOf('dino-patch03-related-works.css') < html.indexOf('<script src="app.js"></script>'));
  assert.ok(html.indexOf('dino-patch03-related-works.js') < html.indexOf('<script src="app.js"></script>'));
  assert.equal(output.get(RUNTIME_DESTINATION), runtimeSource);
  assert.equal(output.get(STYLE_DESTINATION), styleSource);
  assert.match(styleSource, /max-width:\s*680px/);
});

test('related-work candidate refuses unknown, duplicate, and preconnected host structures', () => {
  const good = hostFiles('\n');
  assert.doesNotThrow(() => applyCandidate(good, runtimeSource, styleSource));
  const missing = hostFiles('\n');
  missing.set('src/app.js', 'const noRelations = true;');
  assert.throws(() => applyCandidate(missing, runtimeSource, styleSource), /supported host anchor/);
  const duplicate = hostFiles('\n');
  duplicate.set('src/app.js', duplicate.get('src/app.js') + duplicate.get('src/app.js'));
  assert.throws(() => applyCandidate(duplicate, runtimeSource, styleSource), /supported host anchor/);
  const connected = hostFiles('\n');
  connected.set('src/app.js', connected.get('src/app.js') + '\n__dinoPatch03RelatedWorks');
  assert.throws(() => applyCandidate(connected, runtimeSource, styleSource), /already connected/);
  const collision = hostFiles('\n');
  collision.set(RUNTIME_DESTINATION, 'existing');
  assert.throws(() => applyCandidate(collision, runtimeSource, styleSource), /resource destination already exists/);
});
