'use strict';

const RUNTIME_DESTINATION = 'electron/dino-patch03-korean-tags.cjs';
const OPTION_ANCHOR = "const option = (value, name = value) => ({ value: String(value), name: String(name) });";
const TAGS_ANCHOR = "Object.keys(data.tags || {}).sort().map(name => option(name))";
const OPTION_REPLACEMENT = `${OPTION_ANCHOR}\nconst dinoPatch03TagLabel = require('./dino-patch03-korean-tags.cjs');`;
const TAGS_REPLACEMENT = "Object.keys(data.tags || {}).sort((a, b) => dinoPatch03TagLabel(a).localeCompare(dinoPatch03TagLabel(b), 'ko') || a.localeCompare(b)).map(name => option(name, dinoPatch03TagLabel(name)))";

function replaceUnique(text, anchor, replacement, label) {
  const first = text.indexOf(anchor);
  if (first < 0 || text.indexOf(anchor, first + anchor.length) >= 0) {
    throw new Error(`${label}: expected exactly one supported host anchor`);
  }
  const lineEnding = text.includes('\r\n') ? '\r\n' : '\n';
  const hostReplacement = replacement.replace(/\r?\n/g, lineEnding);
  return `${text.slice(0, first)}${hostReplacement}${text.slice(first + anchor.length)}`;
}

function applyCandidate(sourceFiles, runtimeSource) {
  if (!(sourceFiles instanceof Map)) throw new TypeError('sourceFiles must be a Map');
  if (typeof runtimeSource !== 'string' || !runtimeSource.trim()) {
    throw new TypeError('runtimeSource must be non-empty text');
  }
  if (sourceFiles.has(RUNTIME_DESTINATION)) {
    throw new Error('candidate runtime destination already exists');
  }
  const catalogBrowser = sourceFiles.get('electron/catalog-browser.cjs');
  if (typeof catalogBrowser !== 'string') throw new Error('candidate source is missing: electron/catalog-browser.cjs');
  if (catalogBrowser.includes('dino-patch03-korean-tags.cjs')) {
    throw new Error('candidate runtime is already connected');
  }

  let result = replaceUnique(catalogBrowser, OPTION_ANCHOR, OPTION_REPLACEMENT, 'electron/catalog-browser.cjs');
  result = replaceUnique(result, TAGS_ANCHOR, TAGS_REPLACEMENT, 'electron/catalog-browser.cjs');
  const candidate = new Map(sourceFiles);
  candidate.set('electron/catalog-browser.cjs', result);
  candidate.set(RUNTIME_DESTINATION, runtimeSource);
  return candidate;
}

module.exports = { RUNTIME_DESTINATION, applyCandidate };
