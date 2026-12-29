'use strict';

const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const test = require('node:test');

const runtimePath = path.join(__dirname, '..', 'patches', 'patch03', 'modules', 'korean-catalog-tags.js');
const runtimeSource = fs.readFileSync(runtimePath, 'utf8');
const { applyCandidate, RUNTIME_DESTINATION } = require('../patches/patch03/modules/korean-catalog-tags.candidate.cjs');
const OFFICIAL_ASAR_SHA256 = '5C48586F0DC7A2F00A099315D8915813590DA25533B0E6861B32A6E139A89786';
const archivePath = path.join(__dirname, '..', 'validation-evidence', 'lilacanime-v0.5.67-official-source', 'app.asar');

function loadLabeler(source = runtimeSource) {
  const moduleStub = { exports: null };
  vm.runInNewContext(source, { module: moduleStub }, { filename: runtimePath });
  return moduleStub.exports;
}

test('tag candidate translates known names and preserves unknown names and input types', () => {
  const label = loadLabeler();
  assert.equal(label(' Action '), '액션');
  assert.equal(label('Sci-Fi'), 'SF');
  assert.equal(label('Slice_of_Life'), '일상');
  assert.equal(label('Provider custom tag'), 'Provider custom tag');
  assert.equal(label(null), null);
  assert.equal(label(4), 4);
});

test('official v0.5.67 catalog keeps raw tag values separate from display names', t => {
  if (!fs.existsSync(archivePath)) {
    t.skip('The fixed-hash official source archive is not present in this checkout.');
    return;
  }

  const bytes = fs.readFileSync(archivePath);
  assert.equal(crypto.createHash('sha256').update(bytes).digest('hex').toUpperCase(), OFFICIAL_ASAR_SHA256);
  const asar = require('@electron/asar');
  const packageJson = JSON.parse(asar.extractFile(archivePath, 'package.json').toString('utf8'));
  const catalogBrowser = asar.extractFile(archivePath, 'electron/catalog-browser.cjs').toString('utf8');
  assert.equal(packageJson.version, '0.5.67');
  assert.equal(catalogBrowser.split("Object.keys(data.tags || {}).sort().map(name => option(name))").length - 1, 1);
  assert.equal(catalogBrowser.split("const option = (value, name = value) => ({ value: String(value), name: String(name) });").length - 1, 1);

  const source = new Map([['electron/catalog-browser.cjs', catalogBrowser]]);
  const candidate = applyCandidate(source, runtimeSource);
  assert.equal(source.get('electron/catalog-browser.cjs'), catalogBrowser);
  assert.match(candidate.get('electron/catalog-browser.cjs'), /option\(name, dinoPatch03TagLabel\(name\)\)/);
  assert.match(candidate.get('electron/catalog-browser.cjs'), /value: String\(value\), name: String\(name\)/);
  assert.match(candidate.get('electron/catalog-browser.cjs'), /localeCompare\(dinoPatch03TagLabel\(b\), 'ko'\)/);
  assert.doesNotThrow(() => new vm.Script(candidate.get('electron/catalog-browser.cjs')));
  assert.equal(candidate.get(RUNTIME_DESTINATION), runtimeSource);

  const candidateBrowser = candidate.get('electron/catalog-browser.cjs');
  assert.equal((candidateBrowser.match(/\n/g) || []).length, (candidateBrowser.match(/\r\n/g) || []).length);
  const optionStart = candidateBrowser.indexOf('Object.keys(data.tags || {})');
  const optionEndMarker = '.map(name => option(name, dinoPatch03TagLabel(name)))';
  const optionEnd = candidateBrowser.indexOf(optionEndMarker, optionStart) + optionEndMarker.length;
  assert.ok(optionStart >= 0 && optionEnd >= optionStart + optionEndMarker.length);
  const optionsExpression = candidateBrowser.slice(optionStart, optionEnd);
  const label = loadLabeler();
  const options = new Function(
    'data',
    'option',
    'dinoPatch03TagLabel',
    `return ${optionsExpression};`,
  )(
    { tags: { Comedy: 1, Action: 1, Horror: 1 } },
    (value, name = value) => ({ value: String(value), name: String(name) }),
    label,
  );
  assert.deepEqual(options, [
    { value: 'Horror', name: '공포' },
    { value: 'Action', name: '액션' },
    { value: 'Comedy', name: '코미디' },
  ]);
});

test('tag candidate refuses missing, duplicate, and already-connected host anchors', () => {
  const valid = new Map([['electron/catalog-browser.cjs', `${"const option = (value, name = value) => ({ value: String(value), name: String(name) });"}\nObject.keys(data.tags || {}).sort().map(name => option(name))`]]);
  assert.doesNotThrow(() => applyCandidate(valid, runtimeSource));
  assert.throws(() => applyCandidate(new Map(), runtimeSource), /source is missing/);
  const duplicate = new Map([['electron/catalog-browser.cjs', `${valid.get('electron/catalog-browser.cjs')}\nObject.keys(data.tags || {}).sort().map(name => option(name))`]]);
  assert.throws(() => applyCandidate(duplicate, runtimeSource), /expected exactly one supported host anchor/);
  const connected = new Map([['electron/catalog-browser.cjs', `require('./dino-patch03-korean-tags.cjs');\n${valid.get('electron/catalog-browser.cjs')}`]]);
  assert.throws(() => applyCandidate(connected, runtimeSource), /already connected/);
  const collision = new Map(valid);
  collision.set(RUNTIME_DESTINATION, 'existing module');
  assert.throws(() => applyCandidate(collision, runtimeSource), /destination already exists/);
});
