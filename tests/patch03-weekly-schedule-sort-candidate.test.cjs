'use strict';

const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const test = require('node:test');

const moduleDir = path.join(__dirname, '..', 'patches', 'patch03', 'modules');
const scriptSource = fs.readFileSync(path.join(moduleDir, 'weekly-schedule-sort.js'), 'utf8');
const styleSource = fs.readFileSync(path.join(moduleDir, 'weekly-schedule-sort.css'), 'utf8');
const { applyCandidate, SCRIPT_DESTINATION, STYLE_DESTINATION } = require('../patches/patch03/modules/weekly-schedule-sort.candidate.cjs');
const OFFICIAL_ASAR_SHA256 = '5C48586F0DC7A2F00A099315D8915813590DA25533B0E6861B32A6E139A89786';

const htmlFixture = '<div class="schedule-actions"><button id="scheduleToday" type="button">오늘</button><button id="scheduleRetry" type="button">↻</button></div><script src="app.js"></script><script src="weekly-schedule.js"></script>';
const scheduleFixture = [
  'function render() {',
  '    rail.replaceChildren(...(expanded ? items : items.slice(0, 6)).map(item => {',
  '      return item;',
  '    }));',
  '  }',
  '  async function select(index) {',
  '    selected = index; expanded = false; items = []; const token = ++request;',
  '    items = result.items; timed = result.timed;',
  '  }',
  '  more.onclick = () => { expanded = !expanded; render(); };',
  '  select(selected);',
].join('\n');

function hostFiles(lineEnding = '\n') {
  return new Map([
    ['src/index.html', htmlFixture.replace(/\n/g, lineEnding)],
    ['src/weekly-schedule.js', scheduleFixture.replace(/\n/g, lineEnding)],
  ]);
}

test('weekly sort candidate transforms the fixed official schedule once and keeps input immutable', t => {
  const archivePath = path.join(__dirname, '..', 'validation-evidence', 'lilacanime-v0.5.67-official-source', 'app.asar');
  if (!fs.existsSync(archivePath)) { t.skip('The fixed-hash official source archive is not present in this checkout.'); return; }
  const bytes = fs.readFileSync(archivePath);
  assert.equal(crypto.createHash('sha256').update(bytes).digest('hex').toUpperCase(), OFFICIAL_ASAR_SHA256);
  const asar = require('@electron/asar');
  const source = new Map([
    ['src/index.html', asar.extractFile(archivePath, 'src/index.html').toString('utf8')],
    ['src/weekly-schedule.js', asar.extractFile(archivePath, 'src/weekly-schedule.js').toString('utf8')],
  ]);
  const before = new Map(source);
  const result = applyCandidate(source, scriptSource, styleSource);
  assert.equal(source.get('src/index.html'), before.get('src/index.html'));
  assert.equal(source.get('src/weekly-schedule.js'), before.get('src/weekly-schedule.js'));
  assert.match(result.get('src/index.html'), /id="dinoPatch03ScheduleSort"/);
  assert.ok(result.get('src/index.html').indexOf(SCRIPT_DESTINATION.slice(4)) < result.get('src/index.html').indexOf('weekly-schedule.js'));
  assert.match(result.get('src/weekly-schedule.js'), /__dinoPatch03WeeklySort\?\.update\(items, timed\)/);
  assert.match(result.get('src/weekly-schedule.js'), /sortedItems\.slice\(0, 6\)/);
  assert.doesNotThrow(() => new vm.Script(result.get('src/weekly-schedule.js')));
  for (const file of ['src/index.html', 'src/weekly-schedule.js']) {
    const text = result.get(file);
    assert.equal(text.includes('\r\n'), before.get(file).includes('\r\n'), `${file} keeps the host line ending`);
    assert.equal(text.replace(/\r\n/g, '').includes('\n'), false, `${file} has no mixed line endings`);
  }
  assert.equal(result.get(SCRIPT_DESTINATION), scriptSource);
  assert.equal(result.get(STYLE_DESTINATION), styleSource);
});

test('weekly sort candidate refuses missing, duplicate, connected, and colliding host anchors', () => {
  assert.doesNotThrow(() => applyCandidate(hostFiles(), scriptSource, styleSource));
  const missing = hostFiles(); missing.set('src/weekly-schedule.js', 'function render() {}');
  assert.throws(() => applyCandidate(missing, scriptSource, styleSource), /supported host anchor/);
  const duplicate = hostFiles(); duplicate.set('src/index.html', `${htmlFixture}${htmlFixture}`);
  assert.throws(() => applyCandidate(duplicate, scriptSource, styleSource), /supported host anchor/);
  const connected = hostFiles(); connected.set('src/weekly-schedule.js', `${scheduleFixture}\nwindow.__dinoPatch03WeeklySort.sort(items)`);
  assert.throws(() => applyCandidate(connected, scriptSource, styleSource), /already connected/);
  const collision = hostFiles(); collision.set(SCRIPT_DESTINATION, 'occupied');
  assert.throws(() => applyCandidate(collision, scriptSource, styleSource), /resource destination already exists/);
});

test('weekly sort candidate stays connected to the current KST-aware renderer', () => {
  const source = new Map([
    ['src/index.html', fs.readFileSync(path.join(__dirname, '..', 'src', 'index.html'), 'utf8')],
    ['src/weekly-schedule.js', fs.readFileSync(path.join(__dirname, '..', 'src', 'weekly-schedule.js'), 'utf8')],
  ]);
  const before = new Map(source);
  const result = applyCandidate(source, scriptSource, styleSource);
  assert.equal(source.get('src/index.html'), before.get('src/index.html'));
  assert.equal(source.get('src/weekly-schedule.js'), before.get('src/weekly-schedule.js'));
  assert.match(result.get('src/weekly-schedule.js'), /const sortedItems = window\.__dinoPatch03WeeklySort\?\.sort\(items\) \|\| items/);
  assert.match(result.get('src/weekly-schedule.js'), /timed = result\?\.timed === true; window\.__dinoPatch03WeeklySort\?\.update\(items, timed\)/);
  assert.match(result.get('src/weekly-schedule.js'), /window\.LilacWeeklySchedule\.setSort = mode/);
  assert.equal((result.get('src/weekly-schedule.js').match(/window\.LilacWeeklySchedule = \{/g) || []).length, 1);
  assert.doesNotThrow(() => new vm.Script(result.get('src/weekly-schedule.js')));
  assert.doesNotMatch(result.get('src/index.html'), /weekly-schedule-calendar\.js/);
  assert.ok(result.get('src/index.html').indexOf('dino-patch03-weekly-sort.js') < result.get('src/index.html').indexOf('weekly-schedule.js'));
  assert.match(result.get('src/weekly-schedule.js'), /root\.LilacWeeklyScheduleCalendar = calendarApi/);
});

function loadSortHelper(savedMode = '') {
  const options = ['default', 'time', 'episode', 'popularity', 'score', 'uploaded'].map(value => ({ value, disabled: false }));
  const listeners = new Map();
  const select = { options, value: 'default', title: '', addEventListener(type, callback) { listeners.set(type, callback); } };
  const status = { textContent: '' };
  const scheduleStatus = { textContent: '' };
  const values = new Map(savedMode ? [['dinoPatch03.weeklyScheduleSort.v1', savedMode]] : []);
  const context = vm.createContext({
    document: { querySelector: selector => selector === '#dinoPatch03ScheduleSort' ? select : selector === '#dinoPatch03ScheduleSortStatus' ? status : selector === '#scheduleStatus' ? scheduleStatus : null },
    localStorage: { getItem: key => values.get(key) || null, setItem: (key, value) => values.set(key, value) },
    window: { LilacWeeklySchedule: { setSort: mode => context.__dinoPatch03WeeklySort.setMode(mode) } },
    Date, Number, String, Set, Array, Object, Math, RegExp,
  });
  vm.runInContext(scriptSource, context, { filename: 'weekly-schedule-sort.js' });
  return { context, select, status, scheduleStatus, values, listeners };
}

test('sort modes only enable when provider data exists, sort stably, report the selected order, and never mutate provider arrays', () => {
  const { context, select, status, scheduleStatus, values } = loadSortHelper('score');
  const data = [
    { id: 'a', time: '22:00', episode: 2, views: 100, score: 7.8, uploadedAt: '2026-10-01T00:00:00Z' },
    { id: 'b', time: '19:30', episode: 8, views: 300, score: 8.4, uploadedAt: '2026-10-03T00:00:00Z' },
    { id: 'c', time: '19:30', episode: 8, views: 300, score: 8.4, uploadedAt: '2026-10-03T00:00:00Z' },
    { id: 'missing', time: '', episode: null, views: null, score: null, uploadedAt: '' },
  ];
  const before = JSON.stringify(data);
  const sort = context.__dinoPatch03WeeklySort;
  sort.update(data, true);
  assert.equal(sort.mode, 'score'); assert.equal(select.value, 'score');
  scheduleStatus.textContent = '목요일 · 13개 일정 · 방영 시간순';
  assert.deepEqual(Array.from(sort.sort(data), item => item.id), ['b', 'c', 'a', 'missing']);
  assert.equal(scheduleStatus.textContent, '목요일 · 13개 일정 · 정렬: 평점순');
  sort.setMode('time'); assert.deepEqual(Array.from(sort.sort(data), item => item.id), ['b', 'c', 'a', 'missing']);
  assert.equal(scheduleStatus.textContent, '목요일 · 13개 일정 · 정렬: 방영 시간순');
  sort.setMode('episode'); assert.deepEqual(Array.from(sort.sort(data), item => item.id), ['b', 'c', 'a', 'missing']);
  assert.equal(scheduleStatus.textContent, '목요일 · 13개 일정 · 정렬: 회차 번호순');
  sort.setMode('popularity'); assert.deepEqual(Array.from(sort.sort(data), item => item.id), ['b', 'c', 'a', 'missing']);
  sort.setMode('uploaded'); assert.deepEqual(Array.from(sort.sort(data), item => item.id), ['b', 'c', 'a', 'missing']);
  assert.equal(scheduleStatus.textContent, '목요일 · 13개 일정 · 정렬: 최신 업로드순');
  assert.equal(JSON.stringify(data), before);
  assert.equal(values.get('dinoPatch03.weeklyScheduleSort.v1'), 'uploaded');

  sort.update([{ id: 'no-metadata', time: '', episode: null, score: null }], false);
  assert.equal(sort.mode, 'default'); assert.equal(select.value, 'default');
  sort.sort([{ id: 'no-metadata' }]);
  assert.equal(scheduleStatus.textContent, '목요일 · 13개 일정 · 방영 시간순', 'a provider without sort metadata restores its own status without a stale mode label');
  assert.equal(select.options.find(option => option.value === 'time').disabled, true);
  assert.equal(select.options.find(option => option.value === 'score').disabled, true);
  assert.match(status.textContent, /기본 순서로 표시합니다/);
  assert.equal(values.get('dinoPatch03.weeklyScheduleSort.v1'), 'uploaded', 'a provider without the field does not erase the saved preference');
  assert.equal(sort.setMode('score'), false);
});

test('unknown schedule data is kept in original order and popularity ranks are interpreted lower-is-better', () => {
  const { context } = loadSortHelper();
  const sort = context.__dinoPatch03WeeklySort;
  const items = [{ id: 'rank-2', popularity: 2 }, { id: 'rank-1', popularity: 1 }, { id: 'unknown' }];
  sort.update(items, false); sort.setMode('popularity');
  assert.deepEqual(Array.from(sort.sort(items), item => item.id), ['rank-1', 'rank-2', 'unknown']);
  assert.equal(sort.sort([{ id: 'a' }, { id: 'b' }]).length, 2);
});

test('weekly sort control keeps a 44px touch target and visible keyboard focus', () => {
  assert.match(styleSource, /\.schedule-sort select\{[^}]*min-height:44px/);
  assert.match(styleSource, /\.schedule-sort select:focus-visible\{outline:2px solid/);
  assert.match(styleSource, /@media\(max-width:650px\)\{\.schedule-actions\{flex-wrap:wrap/,
    'the taller control remains inside the compact wrapped action row');
});
