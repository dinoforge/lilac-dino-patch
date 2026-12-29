'use strict';

const RUNTIME_DESTINATION = 'src/dino-patch03-korean-genre.js';
const SCRIPT_ANCHOR = '<script src="app.js"></script>';
const APP_ANCHOR = 'escapeHtml(g.name)}</span>';
const APP_REPLACEMENT = 'escapeHtml(window.__dinoPatch03GenreLabel(g.name))}</span>';
const SCHEDULE_ANCHOR = '...item.genres.slice(0, 2)';
const SCHEDULE_REPLACEMENT = '...item.genres.slice(0, 2).map(genre => window.__dinoPatch03GenreLabel(genre))';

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

  const app = sourceFiles.get('src/app.js');
  const schedule = sourceFiles.get('src/weekly-schedule.js');
  const html = sourceFiles.get('src/index.html');
  for (const [path, text] of [
    ['src/app.js', app],
    ['src/weekly-schedule.js', schedule],
    ['src/index.html', html],
  ]) {
    if (typeof text !== 'string') throw new Error(`candidate source is missing: ${path}`);
  }
  if (html.includes('dino-patch03-korean-genre.js')) {
    throw new Error('candidate runtime is already connected');
  }

  const result = new Map(sourceFiles);
  result.set('src/app.js', replaceUnique(app, APP_ANCHOR, APP_REPLACEMENT, 'src/app.js'));
  result.set(
    'src/weekly-schedule.js',
    replaceUnique(schedule, SCHEDULE_ANCHOR, SCHEDULE_REPLACEMENT, 'src/weekly-schedule.js'),
  );
  result.set(
    'src/index.html',
    replaceUnique(
      html,
      SCRIPT_ANCHOR,
      `<script src="dino-patch03-korean-genre.js"></script>\n  ${SCRIPT_ANCHOR}`,
      'src/index.html',
    ),
  );
  result.set(RUNTIME_DESTINATION, runtimeSource);
  return result;
}

module.exports = { RUNTIME_DESTINATION, applyCandidate };
