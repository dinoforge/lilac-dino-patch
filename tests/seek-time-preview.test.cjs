const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const appSource = fs.readFileSync('src/app.js', 'utf8');

function extract(startMarker, endMarker) {
  const start = appSource.indexOf(startMarker);
  const end = appSource.indexOf(endMarker, start);
  assert.ok(start >= 0 && end > start, `Missing source section: ${startMarker}`);
  return appSource.slice(start, end);
}

function createSeekPreviewContext() {
  const listeners = new Map();
  const classes = new Set();
  const seekControl = {
    value: '0',
    addEventListener: (name, handler) => listeners.set(name, handler),
    getBoundingClientRect: () => ({ left: 100, width: 400 })
  };
  const seekPreview = {
    textContent: '',
    title: '',
    style: {},
    classList: {
      add: name => classes.add(name),
      remove: name => classes.delete(name),
      contains: name => classes.has(name)
    }
  };
  const video = { currentTime: 23 };
  const context = vm.createContext({
    playbackDuration: () => 300,
    document: { activeElement: null }
  });
  context.$ = selector => selector === '#playerSeek' ? seekControl : selector === '#playerSeekPreview' ? seekPreview : selector === '#video' ? video : null;

  vm.runInContext(extract('function formatTime(', 'function syncVolumeUI()'), context);
  vm.runInContext(extract('const seekControl=$(\'#playerSeek\')', "$('#fullscreenPlayer').onclick"), context);
  return { context, listeners, seekControl, seekPreview, video, classes };
}

test('seek preview maps normalized positions to bounded playback times', () => {
  const { context } = createSeekPreviewContext();
  assert.deepEqual(JSON.parse(JSON.stringify(context.seekPreviewState(0, 3661))), {
    seconds: 0, label: '00:00', left: 0
  });
  assert.deepEqual(JSON.parse(JSON.stringify(context.seekPreviewState(500, 3661))), {
    seconds: 1830.5, label: '30:30', left: 50
  });
  assert.equal(context.seekPreviewState(1000, 3661).label, '1:01:01');
  assert.equal(context.seekPreviewState(-20, 300).left, 0);
  assert.equal(context.seekPreviewState(1400, 300).left, 100);
  assert.equal(context.seekPreviewState(500, 0), null);
  assert.equal(context.seekPreviewState('bad', 300), null);
});

test('hover preview is visual only while range input remains the explicit seek action', () => {
  const h = createSeekPreviewContext();
  h.listeners.get('pointermove')({ clientX: 300 });
  assert.equal(h.seekPreview.textContent, '02:30');
  assert.equal(h.seekPreview.style.left, '50%');
  assert.equal(h.classes.has('visible'), true);
  assert.equal(h.video.currentTime, 23, 'hover must not seek the video');

  h.listeners.get('pointerleave')();
  assert.equal(h.classes.has('visible'), false);
  h.seekControl.oninput({ target: { value: '500' } });
  assert.equal(h.video.currentTime, 150, 'only the range input changes playback position');
});

test('preview markup is hidden from assistive technology and the range keeps its label', () => {
  const markup = fs.readFileSync('src/index.html', 'utf8');
  const match = markup.match(/<input id="playerSeek"[^>]*aria-label="([^"]+)"[^>]*>[\s\S]*?<span id="playerSeekPreview"[^>]*aria-hidden="true"/);
  assert.ok(match, 'seek range and visual-only preview are present in the player controls');
  assert.equal(match[1], '재생 위치');
});
