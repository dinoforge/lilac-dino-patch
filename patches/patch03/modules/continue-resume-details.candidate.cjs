'use strict';

const RUNTIME_DESTINATION = 'src/dino-patch03-continue-resume-details.js';
const STYLE_DESTINATION = 'src/dino-patch03-continue-resume-details.css';
const RENDER_ANCHOR = 'el.onclick=()=>playHistoryItem(h);';
const RENDER_REPLACEMENT = 'window.__dinoPatch03ContinueDetails?.update(el,h);el.onclick=()=>playHistoryItem(h);';
const LIVE_POSITION_ANCHOR = 'item.progress=Math.max(0,Math.min(100,Math.round(v.currentTime/duration*100)));';
const LIVE_POSITION_REPLACEMENT = 'item.progress=Math.max(0,Math.min(100,Math.round(v.currentTime/duration*100)));item.positionSeconds=Math.max(0,Math.floor(v.currentTime));item.durationSeconds=Math.floor(duration);';
const LIVE_CARD_ANCHOR = "card.querySelector(':scope > span').textContent=`EP.${item.episode?.number||1} · ${item.progress}%`";
const LIVE_CARD_REPLACEMENT = "card.querySelector(':scope > span').textContent=`EP.${item.episode?.number||1} · ${item.progress}%`;window.__dinoPatch03ContinueDetails?.update(card,item,duration)";
const RESUME_CONTEXT_ANCHOR = 'resumeProgress:item.progress,replacesHistory:';
const RESUME_CONTEXT_REPLACEMENT = 'resumeSeconds:Number.isFinite(item.positionSeconds)?Math.max(0,item.positionSeconds):null,resumeDurationSeconds:Number.isFinite(item.durationSeconds)?Math.max(0,item.durationSeconds):null,resumeProgress:item.progress,replacesHistory:';
const RESUME_TARGET_ANCHOR = 'const target=pendingResumeSeconds??duration*pendingResumeProgress/100;';
const RESUME_TARGET_REPLACEMENT = 'const target=window.__dinoPatch03ContinueDetails?.resumeTarget(pendingResumeSeconds,currentPlaybackContext?.resumeProgress??pendingResumeProgress,currentPlaybackContext?.resumeDurationSeconds,duration)??(pendingResumeSeconds??duration*pendingResumeProgress/100);';
const SAVE_BIND_ANCHOR = 'init();';
const SAVE_BIND_REPLACEMENT = `window.__dinoPatch03ContinueDetails?.bindSave(()=>{
  const duration=playbackDuration(),video=$('#video');
  if(!currentHistoryKey||!duration||!Number.isFinite(video.currentTime))return null;
  const item=state.history.find(x=>(x.key||x.src)===currentHistoryKey);if(!item)return null;
  item.progress=Math.max(0,Math.min(100,Math.round(video.currentTime/duration*100)));
  item.positionSeconds=Math.max(0,Math.floor(video.currentTime));item.durationSeconds=Math.floor(duration);
  if(item.progress>=WATCHED_PERCENT)item.watched=true;item.updated=Date.now();
  return {key:currentHistoryKey,positionSeconds:item.positionSeconds,durationSeconds:item.durationSeconds,save:()=>saveHistorySoon()};
});
init();`;
const SCRIPT_ANCHOR = '<script src="app.js"></script>';
const SCRIPT_REPLACEMENT = `<link rel="stylesheet" href="dino-patch03-continue-resume-details.css">
  <script src="dino-patch03-continue-resume-details.js"></script>
  <script src="app.js"></script>`;

function replaceUnique(text, anchor, replacement, label) {
  const lineEnding = text.includes('\r\n') ? '\r\n' : '\n';
  const hostAnchor = anchor.replace(/\r?\n/g, lineEnding);
  const first = text.indexOf(hostAnchor);
  if (first < 0 || text.indexOf(hostAnchor, first + hostAnchor.length) >= 0) {
    throw new Error(`${label}: expected exactly one supported host anchor`);
  }
  return `${text.slice(0, first)}${replacement.replace(/\r?\n/g, lineEnding)}${text.slice(first + hostAnchor.length)}`;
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
  if (app.includes('__dinoPatch03ContinueDetails')
      || html.includes(RUNTIME_DESTINATION.slice(4))
      || html.includes(STYLE_DESTINATION.slice(4))) {
    throw new Error('candidate runtime is already connected');
  }

  let transformedApp = replaceUnique(app, RENDER_ANCHOR, RENDER_REPLACEMENT, 'src/app.js render hook');
  transformedApp = replaceUnique(transformedApp, LIVE_POSITION_ANCHOR, LIVE_POSITION_REPLACEMENT, 'src/app.js live position hook');
  transformedApp = replaceUnique(transformedApp, LIVE_CARD_ANCHOR, LIVE_CARD_REPLACEMENT, 'src/app.js live card hook');
  transformedApp = replaceUnique(transformedApp, RESUME_CONTEXT_ANCHOR, RESUME_CONTEXT_REPLACEMENT, 'src/app.js resume context hook');
  transformedApp = replaceUnique(transformedApp, RESUME_TARGET_ANCHOR, RESUME_TARGET_REPLACEMENT, 'src/app.js resume target hook');
  transformedApp = replaceUnique(transformedApp, SAVE_BIND_ANCHOR, SAVE_BIND_REPLACEMENT, 'src/app.js playback persistence hook');
  const transformedHtml = replaceUnique(html, SCRIPT_ANCHOR, SCRIPT_REPLACEMENT, 'src/index.html resource order');
  const candidate = new Map(sourceFiles);
  candidate.set('src/app.js', transformedApp);
  candidate.set('src/index.html', transformedHtml);
  candidate.set(RUNTIME_DESTINATION, runtimeSource);
  candidate.set(STYLE_DESTINATION, styleSource);
  return candidate;
}

module.exports = {
  RUNTIME_DESTINATION,
  STYLE_DESTINATION,
  RENDER_ANCHOR,
  RENDER_REPLACEMENT,
  LIVE_POSITION_ANCHOR,
  LIVE_POSITION_REPLACEMENT,
  LIVE_CARD_ANCHOR,
  LIVE_CARD_REPLACEMENT,
  RESUME_CONTEXT_ANCHOR,
  RESUME_CONTEXT_REPLACEMENT,
  RESUME_TARGET_ANCHOR,
  RESUME_TARGET_REPLACEMENT,
  SAVE_BIND_ANCHOR,
  SAVE_BIND_REPLACEMENT,
  SCRIPT_ANCHOR,
  SCRIPT_REPLACEMENT,
  applyCandidate,
};
