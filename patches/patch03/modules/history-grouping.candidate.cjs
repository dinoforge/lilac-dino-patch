'use strict';

const RUNTIME_DESTINATION = 'src/dino-patch03-history-groups.js';
const STYLE_DESTINATION = 'src/dino-patch03-history-groups.css';
const APP_RENDER_ANCHOR = "}));updateHistorySelectionBar();$('#historyCount').textContent=";
const APP_RENDER_REPLACEMENT = "}));window.__dinoPatch03HistoryGroups?.render(list,state.history,historySelection.active);window.__dinoPatch03HistoryGroups?.setRerender(renderHistory);updateHistorySelectionBar();$('#historyCount').textContent=";
const BUTTON_ANCHOR = '<button id="selectHistory" class="text-btn">선택</button>';

function replaceUnique(text, anchor, replacement, label) {
  const lineEnding = text.includes('\r\n') ? '\r\n' : '\n';
  const hostAnchor = anchor.replace(/\r?\n/g, lineEnding);
  const first = text.indexOf(hostAnchor);
  if (first < 0 || text.indexOf(hostAnchor, first + hostAnchor.length) >= 0) {
    throw new Error(`${label}: expected exactly one supported host anchor`);
  }
  const hostReplacement = replacement.replace(/\r?\n/g, lineEnding);
  return `${text.slice(0, first)}${hostReplacement}${text.slice(first + hostAnchor.length)}`;
}

function applyCandidate(sourceFiles, runtimeSource, styleSource) {
  if (!(sourceFiles instanceof Map)) throw new TypeError('sourceFiles must be a Map');
  if (typeof runtimeSource !== 'string' || !runtimeSource.trim()) throw new TypeError('runtimeSource must be non-empty text');
  if (typeof styleSource !== 'string' || !styleSource.trim()) throw new TypeError('styleSource must be non-empty text');
  if (sourceFiles.has(RUNTIME_DESTINATION) || sourceFiles.has(STYLE_DESTINATION)) {
    throw new Error('candidate resource destination already exists');
  }
  const app = sourceFiles.get('src/app.js');
  const html = sourceFiles.get('src/index.html');
  if (typeof app !== 'string') throw new Error('candidate source is missing: src/app.js');
  if (typeof html !== 'string') throw new Error('candidate source is missing: src/index.html');
  if (app.includes('dinoPatch03HistoryGroups.render(')
      || html.includes('dino-patch03-history-groups.js')
      || html.includes('dino-patch03-history-groups.css')) {
    throw new Error('candidate runtime is already connected');
  }

  const candidate = new Map(sourceFiles);
  candidate.set('src/app.js', replaceUnique(app, APP_RENDER_ANCHOR, APP_RENDER_REPLACEMENT, 'src/app.js'));
  const button = `${BUTTON_ANCHOR}<button id="dinoHistoryGroupToggle" type="button" class="text-btn" aria-pressed="false">작품별 묶기</button>`;
  let transformedHtml = replaceUnique(html, BUTTON_ANCHOR, button, 'src/index.html');
  transformedHtml = replaceUnique(
    transformedHtml,
    '<script src="app.js"></script>',
    `<link rel="stylesheet" href="dino-patch03-history-groups.css">\n  <script src="dino-patch03-history-groups.js"></script>\n  <script src="app.js"></script>`,
    'src/index.html',
  );
  candidate.set('src/index.html', transformedHtml);
  candidate.set(RUNTIME_DESTINATION, runtimeSource);
  candidate.set(STYLE_DESTINATION, styleSource);
  return candidate;
}

module.exports = { RUNTIME_DESTINATION, STYLE_DESTINATION, applyCandidate };
