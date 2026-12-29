'use strict';

const assert = require('node:assert/strict');
const path = require('node:path');
const { test } = require('node:test');
const asarPath = process.env.DINO_PREVIEW_ASAR ? path.resolve(process.env.DINO_PREVIEW_ASAR) : '';
const loadPackage = () => {
  const asar = require('@electron/asar');
  const files = new Set(asar.listPackage(asarPath)
    .map(file => file.replaceAll('\\', '/').replace(/^\/+/, '').replace(/^\.\//, '')));
  return { asar, files };
};

test('generated ASAR local script and stylesheet references resolve inside the package', {
  skip: !asarPath ? 'set DINO_PREVIEW_ASAR to a generated isolated preview' : false
}, () => {
  const { asar, files } = loadPackage();
  const html = asar.extractFile(asarPath, 'src/index.html').toString('utf8');
  const references = [
    ...[...html.matchAll(/<script\b[^>]*\bsrc\s*=\s*["']([^"']+)["'][^>]*>/gi)]
      .map(match => ({ kind: 'script', value: match[1] })),
    ...[...html.matchAll(/<link\b(?=[^>]*\brel\s*=\s*["'][^"']*stylesheet[^"']*["'])[^>]*\bhref\s*=\s*["']([^"']+)["'][^>]*>/gi)]
      .map(match => ({ kind: 'stylesheet', value: match[1] }))
  ];
  assert.ok(references.length > 0, 'the generated app HTML contains local scripts and stylesheets');

  const missing = references.flatMap(({ kind, value }) => {
    if (/^(?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(value)) return [];
    const clean = value.split(/[?#]/, 1)[0].replaceAll('\\', '/');
    const resolved = clean.startsWith('/')
      ? path.posix.normalize(clean.replace(/^\/+/, ''))
      : path.posix.normalize(path.posix.join('src', clean));
    if (resolved === '..' || resolved.startsWith('../')) return [{ kind, value, resolved, reason: 'escapes ASAR root' }];
    if (!files.has(resolved)) return [{ kind, value, resolved, reason: 'target is absent from ASAR' }];
    return [];
  });
  assert.deepEqual(missing, [], `unresolved generated package references: ${JSON.stringify(missing)}`);
});

test('packaged renderer calls only APIs exposed by its packaged preload', {
  skip: !asarPath ? 'set DINO_PREVIEW_ASAR to a generated isolated preview' : false
}, () => {
  const { asar, files } = loadPackage();
  const preload = asar.extractFile(asarPath, 'electron/preload.cjs').toString('utf8');
  const exposed = new Set([...preload.matchAll(/^\s*([A-Za-z_$][\w$]*)\s*:/gm)].map(match => match[1]));
  const calls = new Map();
  const rendererFiles = ['src/app.js', 'src/integrated-search.js', 'src/dino-settings.js']
    .filter(file => files.has(file));
  for (const file of rendererFiles) {
    const source = asar.extractFile(asarPath, file).toString('utf8');
    for (const match of source.matchAll(/window\.lilac\.([A-Za-z_$][\w$]*)\s*\(/g)) {
      if (!calls.has(match[1])) calls.set(match[1], []);
      calls.get(match[1]).push(file);
    }
  }
  const missing = [...calls]
    .filter(([name]) => !exposed.has(name))
    .map(([name, files]) => ({ name, files: [...new Set(files)] }));
  assert.deepEqual(missing, [], `renderer/preload bridge API mismatch: ${JSON.stringify(missing)}`);
  const app = asar.extractFile(asarPath, 'src/app.js').toString('utf8');
  if (app.includes('const adultCatalog=')) {
    const titleDetailsStart = app.indexOf('function adultCatalogTitleDetails(');
    const titleDetailsEnd = app.indexOf('function adultCatalogLibraryMembershipChanged(', titleDetailsStart);
    assert.ok(titleDetailsStart >= 0 && titleDetailsEnd > titleDetailsStart,
      'the generated Patch 02 renderer contains its self-owned title detail helpers');
    assert.doesNotMatch(app.slice(titleDetailsStart, titleDetailsEnd), /\boriginalTitleOf\s*\(/,
      'Patch 02 title rendering does not assume an originalTitleOf helper from the official host');
    assert.match(app, /updateAdultCatalogCardTitleDetails\(element,item,titleDetails\)/,
      'the renderer passes its locally computed title details into card rendering');
    assert.ok(app.includes('adultCatalogLibraryMembershipChanged(state.library,library)'),
      'the packaged Patch 02 sync writer refreshes saved-state cards when saved work membership changes');
    assert.ok(app.includes('else renderAdultCatalog();return;'),
      'the packaged Patch 02 view entry refreshes cards after off-screen library changes');
    assert.ok(app.includes('function updateAdultCatalogManualBadge(element,item)'),
      'the packaged Patch 02 renderer owns the manual-decision badge helper');
    assert.ok(app.includes('updateAdultCatalogManualBadge(element,item)'),
      'the packaged Adult Catalog card render path updates the manual-decision badge');
  }
});
