'use strict';

const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const test = require('node:test');

const helperPath = path.join(__dirname, '..', 'patches', 'patch03', 'modules', 'korean-genre-labels.js');
const helperSource = fs.readFileSync(helperPath, 'utf8');
const koreanCatalogTagLabel = require('../patches/patch03/modules/korean-catalog-tags.js');
const { applyCandidate, RUNTIME_DESTINATION } = require('../patches/patch03/modules/korean-genre-labels.candidate.cjs');
const OFFICIAL_ASAR_SHA256 = '5C48586F0DC7A2F00A099315D8915813590DA25533B0E6861B32A6E139A89786';

function createLabeler() {
  const context = vm.createContext({});
  vm.runInContext(helperSource, context, { filename: helperPath });
  return context.__dinoPatch03GenreLabel;
}

test('Patch 03 genre candidate localizes known labels without changing unknown labels', () => {
  const label = createLabeler();

  assert.equal(label('Action'), '액션');
  assert.equal(label('  SCI-Fi  '), 'SF');
  assert.equal(label('Slice_of-Life'), '일상');
  assert.equal(label('Horror'), '공포');
  assert.equal(label('Provider-specific new label'), 'Provider-specific new label');
});

test('Patch 03 genre candidate preserves non-string inputs', () => {
  const label = createLabeler();

  assert.equal(label(null), null);
  assert.equal(label(7), 7);
  assert.equal(label(undefined), undefined);
});

test('genre and catalog display helpers use consistent labels for overlapping taxonomy terms', () => {
  const label = createLabeler();
  const shared = [
    ['Josei', '여성향'],
    ['Historical', '시대극'],
    ['Seinen', '청년향'],
    ['Shounen', '소년향'],
    ['Shoujo', '소녀향'],
    ['Shounen Ai', '소년애'],
    ['Shoujo Ai', '소녀애'],
  ];

  for (const [source, expected] of shared) {
    assert.equal(label(source), expected, `genre label for ${source}`);
    assert.equal(koreanCatalogTagLabel(source), expected, `catalog tag label for ${source}`);
  }
});

test('official v0.5.67 source still exposes the requested raw-label display sites', t => {
  const archivePath = path.join(__dirname, '..', 'validation-evidence', 'lilacanime-v0.5.67-official-source', 'app.asar');
  if (!fs.existsSync(archivePath)) {
    t.skip('The fixed-hash official source archive is not present in this checkout.');
    return;
  }

  const actualHash = crypto.createHash('sha256').update(fs.readFileSync(archivePath)).digest('hex').toUpperCase();
  assert.equal(actualHash, OFFICIAL_ASAR_SHA256);
  const asar = require('@electron/asar');
  const packageJson = JSON.parse(asar.extractFile(archivePath, 'package.json').toString('utf8'));
  const app = asar.extractFile(archivePath, 'src/app.js').toString('utf8');
  const schedule = asar.extractFile(archivePath, 'src/weekly-schedule.js').toString('utf8');

  assert.equal(packageJson.version, '0.5.67');
  assert.equal(app.split('escapeHtml(g.name)}</span>').length - 1, 1);
  assert.equal(schedule.split('...item.genres.slice(0, 2)]').length - 1, 1);
});

test('candidate transforms the fixed official source and loads its helper before official consumers', t => {
  const archivePath = path.join(__dirname, '..', 'validation-evidence', 'lilacanime-v0.5.67-official-source', 'app.asar');
  if (!fs.existsSync(archivePath)) {
    t.skip('The fixed-hash official source archive is not present in this checkout.');
    return;
  }

  assert.equal(
    crypto.createHash('sha256').update(fs.readFileSync(archivePath)).digest('hex').toUpperCase(),
    OFFICIAL_ASAR_SHA256,
  );
  const asar = require('@electron/asar');
  const source = new Map([
    ['src/app.js', asar.extractFile(archivePath, 'src/app.js').toString('utf8')],
    ['src/weekly-schedule.js', asar.extractFile(archivePath, 'src/weekly-schedule.js').toString('utf8')],
    ['src/index.html', asar.extractFile(archivePath, 'src/index.html').toString('utf8')],
  ]);
  const originalApp = source.get('src/app.js');
  const originalHtml = source.get('src/index.html');
  const candidate = applyCandidate(source, helperSource);

  assert.equal(source.get('src/app.js'), originalApp, 'preview must not mutate its input');
  assert.equal(source.get('src/index.html'), originalHtml, 'preview must not mutate its input');
  assert.match(candidate.get('src/app.js'), /escapeHtml\(window\.__dinoPatch03GenreLabel\(g\.name\)\)\}<\/span>/);
  assert.match(candidate.get('src/weekly-schedule.js'), /slice\(0, 2\)\.map\(genre => window\.__dinoPatch03GenreLabel\(genre\)\)/);
  assert.doesNotThrow(() => new vm.Script(candidate.get('src/app.js')));
  assert.doesNotThrow(() => new vm.Script(candidate.get('src/weekly-schedule.js')));
  const candidateHtml = candidate.get('src/index.html');
  assert.ok(candidateHtml.indexOf('dino-patch03-korean-genre.js') < candidateHtml.indexOf('<script src="app.js"></script>'));
  assert.equal(candidate.get(RUNTIME_DESTINATION), helperSource);
  for (const path of ['src/app.js', 'src/weekly-schedule.js', 'src/index.html']) {
    const transformed = candidate.get(path);
    assert.equal((transformed.match(/\n/g) || []).length, (transformed.match(/\r\n/g) || []).length);
  }

  const context = vm.createContext({});
  vm.runInContext(candidate.get(RUNTIME_DESTINATION), context, { filename: RUNTIME_DESTINATION });
  assert.equal(context.__dinoPatch03GenreLabel('Romance'), '로맨스');
  assert.equal(context.__dinoPatch03GenreLabel('Provider-defined genre'), 'Provider-defined genre');
});

test('candidate refuses missing, duplicate, or already-connected host structure', () => {
  const clean = new Map([
    ['src/app.js', 'x escapeHtml(g.name)}</span> y'],
    ['src/weekly-schedule.js', 'x ...item.genres.slice(0, 2) y'],
    ['src/index.html', 'x <script src="app.js"></script> y'],
  ]);
  assert.doesNotThrow(() => applyCandidate(clean, helperSource));
  assert.throws(() => applyCandidate(new Map(), helperSource), /source is missing/);
  assert.throws(() => applyCandidate(new Map([
    ['src/app.js', 'escapeHtml(g.name)}</span> escapeHtml(g.name)}</span>'],
    ['src/weekly-schedule.js', '...item.genres.slice(0, 2)'],
    ['src/index.html', '<script src="app.js"></script>'],
  ]), helperSource), /exactly one supported host anchor/);
  const duplicateSchedule = new Map(clean);
  duplicateSchedule.set('src/weekly-schedule.js', '...item.genres.slice(0, 2) ...item.genres.slice(0, 2)');
  assert.throws(() => applyCandidate(duplicateSchedule, helperSource), /src\/weekly-schedule\.js/);
  const duplicateHtml = new Map(clean);
  duplicateHtml.set('src/index.html', '<script src="app.js"></script><script src="app.js"></script>');
  assert.throws(() => applyCandidate(duplicateHtml, helperSource), /src\/index\.html/);
  const alreadyConnected = new Map(clean);
  alreadyConnected.set('src/index.html', 'dino-patch03-korean-genre.js ' + clean.get('src/index.html'));
  assert.throws(() => applyCandidate(alreadyConnected, helperSource), /already connected/);
  const runtimeCollision = new Map(clean);
  runtimeCollision.set(RUNTIME_DESTINATION, 'preexisting');
  assert.throws(() => applyCandidate(runtimeCollision, helperSource), /destination already exists/);
});
