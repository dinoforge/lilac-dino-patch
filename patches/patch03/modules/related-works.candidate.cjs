'use strict';

const RUNTIME_DESTINATION = 'src/dino-patch03-related-works.js';
const STYLE_DESTINATION = 'src/dino-patch03-related-works.css';
const LABEL_ANCHOR = "function relationLabel(value=''){return String(value).replace(/_/g,' ').toLowerCase().replace(/^./,c=>c.toUpperCase())}";
const RENDER_ANCHOR = "function renderRelated(groups){\n  const block=$('#relatedBlock'),tabs=$('#detailContent .detail-tabs');if(!block||!groups.length)return;";
const RENDER_REPLACEMENT = "function renderRelated(groups){\n  groups=window.__dinoPatch03RelatedWorks?.prepare(groups)||groups;\n  const block=$('#relatedBlock'),tabs=$('#detailContent .detail-tabs');if(!block||!groups.length)return;block.classList.add('dino-patch03-related-works');";
const CARD_GROUP_ANCHOR = "block.replaceChildren(...groups.map(group=>{const el=document.createElement('div');el.className='related-group';el.innerHTML=";
const CARD_GROUP_REPLACEMENT = "block.replaceChildren(...groups.map(group=>{const el=document.createElement('div');el.className='related-group';if(group.relationType)el.dataset.relationType=group.relationType;el.innerHTML=";
const HTML_SCRIPT_ANCHOR = '<script src="app.js"></script>';

function replaceUnique(text, anchor, replacement, label) {
  const lineEnding = text.includes('\r\n') ? '\r\n' : '\n';
  const hostAnchor = anchor.replace(/\r?\n/g, lineEnding);
  const first = text.indexOf(hostAnchor);
  if (first < 0 || text.indexOf(hostAnchor, first + hostAnchor.length) >= 0) {
    throw new Error(label + ': expected exactly one supported host anchor');
  }
  return text.slice(0, first) + replacement.replace(/\r?\n/g, lineEnding) + text.slice(first + hostAnchor.length);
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
  if (app.includes('__dinoPatch03RelatedWorks') || html.includes('dino-patch03-related-works')) {
    throw new Error('candidate runtime is already connected');
  }

  let nextApp = replaceUnique(app, LABEL_ANCHOR,
    "function relationLabel(value=''){return window.__dinoPatch03RelatedWorks?.label(value)||String(value).replace(/_/g,' ').toLowerCase().replace(/^./,c=>c.toUpperCase())}",
    'src/app.js relation labels');
  nextApp = replaceUnique(nextApp, RENDER_ANCHOR, RENDER_REPLACEMENT, 'src/app.js related renderer');
  nextApp = replaceUnique(nextApp, CARD_GROUP_ANCHOR, CARD_GROUP_REPLACEMENT, 'src/app.js relation type styling');
  const nextHtml = replaceUnique(html, HTML_SCRIPT_ANCHOR,
    '<link rel="stylesheet" href="' + STYLE_DESTINATION.slice(4) + '">\n  <script src="' + RUNTIME_DESTINATION.slice(4) + '"></script>\n  ' + HTML_SCRIPT_ANCHOR,
    'src/index.html related-work resources');

  const candidate = new Map(sourceFiles);
  candidate.set('src/app.js', nextApp);
  candidate.set('src/index.html', nextHtml);
  candidate.set(RUNTIME_DESTINATION, runtimeSource);
  candidate.set(STYLE_DESTINATION, styleSource);
  return candidate;
}

module.exports = { RUNTIME_DESTINATION, STYLE_DESTINATION, applyCandidate };
