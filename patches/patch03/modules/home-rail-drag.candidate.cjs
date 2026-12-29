'use strict';

const RUNTIME_DESTINATION = 'src/dino-patch03-home-rail-drag.js';
const SCRIPT_ANCHOR = '<script src="app.js"></script>';
const ARTWORK_ANCHOR = "for(const type of ['pointerenter','focus'])el.addEventListener(type,()=>readyArtwork(a),{once:true});";
const ARTWORK_REPLACEMENT = `const dinoHomeRailDrag = el.closest('.poster-rail') ? window.__dinoPatch03HomeRailDrag : null;
  let rest = 0;
  let cancelHomeHover = () => {};
  if (dinoHomeRailDrag) {
    let hoverPrepare = 0;
    cancelHomeHover = () => {
      clearTimeout(hoverPrepare); hoverPrepare = 0;
      if (rest !== -1) { clearTimeout(rest); rest = 0; }
    };
    dinoHomeRailDrag.registerCard(el, cancelHomeHover);
    const prepareArtwork = () => {
      if (dinoHomeRailDrag.shouldSuppressHoverRequests()) return;
      clearTimeout(hoverPrepare);
      hoverPrepare = setTimeout(() => {
        hoverPrepare = 0;
        if (!dinoHomeRailDrag.shouldSuppressHoverRequests()) readyArtwork(a);
      }, 120);
    };
    el.addEventListener('pointerenter', prepareArtwork);
    el.addEventListener('pointerleave', cancelHomeHover);
    el.addEventListener('focus', () => readyArtwork(a), {once:true});
  } else {
    for(const type of ['pointerenter','focus'])el.addEventListener(type,()=>readyArtwork(a),{once:true});
  }`;
const PROVIDER_HOVER_ANCHOR = `if(/^(animenosub|reanime|miruro|ohli24|linkani):/.test(String(a.mal_id))){
    let rest=0;const ask=()=>{clearTimeout(rest);rest=setTimeout(()=>{rest=-1;window.lilac.providerDetail(a).catch(()=>{})},120)};
    el.addEventListener('pointerenter',()=>{if(rest!==-1)ask()});el.addEventListener('focus',()=>{if(rest!==-1)ask()});el.addEventListener('pointerleave',()=>{if(rest!==-1)clearTimeout(rest)});
  }`;
const PROVIDER_HOVER_REPLACEMENT = `if(/^(animenosub|reanime|miruro|ohli24|linkani):/.test(String(a.mal_id))){
    if (!dinoHomeRailDrag) {
      let providerRest=0;const ask=()=>{clearTimeout(providerRest);providerRest=setTimeout(()=>{providerRest=-1;window.lilac.providerDetail(a).catch(()=>{})},120)};
      el.addEventListener('pointerenter',()=>{if(providerRest!==-1)ask()});el.addEventListener('focus',()=>{if(providerRest!==-1)ask()});el.addEventListener('pointerleave',()=>{if(providerRest!==-1)clearTimeout(providerRest)});
    } else {
      const ask=()=>{
        if(dinoHomeRailDrag.shouldSuppressHoverRequests()){cancelHomeHover();return}
        clearTimeout(rest);
        rest=setTimeout(()=>{
          rest=-1;
          if(!dinoHomeRailDrag.shouldSuppressHoverRequests())window.lilac.providerDetail(a).catch(()=>{});
        },120);
      };
      el.addEventListener('pointerenter',()=>{if(rest!==-1)ask()});
      el.addEventListener('focus',()=>{if(rest!==-1)ask()});
    }
  }`;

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

function applyCandidate(sourceFiles, runtimeSource) {
  if (!(sourceFiles instanceof Map)) throw new TypeError('sourceFiles must be a Map');
  if (typeof runtimeSource !== 'string' || !runtimeSource.trim()) {
    throw new TypeError('runtimeSource must be non-empty text');
  }
  if (sourceFiles.has(RUNTIME_DESTINATION)) {
    throw new Error('candidate runtime destination already exists');
  }
  const app = sourceFiles.get('src/app.js');
  const html = sourceFiles.get('src/index.html');
  if (typeof app !== 'string') throw new Error('candidate source is missing: src/app.js');
  if (typeof html !== 'string') throw new Error('candidate source is missing: src/index.html');
  if (app.includes('dinoHomeRailDrag?.shouldSuppressHoverRequests()') || html.includes(RUNTIME_DESTINATION.slice(4))) {
    throw new Error('candidate runtime is already connected');
  }

  const candidate = new Map(sourceFiles);
  let transformedApp = replaceUnique(app, ARTWORK_ANCHOR, ARTWORK_REPLACEMENT, 'src/app.js');
  transformedApp = replaceUnique(
    transformedApp,
    PROVIDER_HOVER_ANCHOR,
    PROVIDER_HOVER_REPLACEMENT,
    'src/app.js',
  );
  candidate.set('src/app.js', transformedApp);
  candidate.set(
    'src/index.html',
    replaceUnique(
      html,
      SCRIPT_ANCHOR,
      `<script src="dino-patch03-home-rail-drag.js"></script>\n  ${SCRIPT_ANCHOR}`,
      'src/index.html',
    ),
  );
  candidate.set(RUNTIME_DESTINATION, runtimeSource);
  return candidate;
}

module.exports = { RUNTIME_DESTINATION, applyCandidate };
