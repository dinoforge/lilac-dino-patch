'use strict';

const SCRIPT_DESTINATION = 'src/dino-patch03-weekly-sort.js';
const STYLE_DESTINATION = 'src/dino-patch03-weekly-sort.css';
const HTML_CONTROL_ANCHOR = '<button id="scheduleToday" type="button">오늘</button>';
const HTML_RESOURCE_ANCHOR = '<script src="weekly-schedule.js"></script>';
const RENDER_ANCHOR = 'function render() {\n    rail.replaceChildren(...(expanded ? items : items.slice(0, 6)).map(item => {';
const RESULT_ANCHOR = 'items = result.items; timed = result.timed;';
const SELECT_ANCHOR = 'selected = index; expanded = false; items = []; const token = ++request;';
const CONTROLLER_ANCHOR = 'more.onclick = () => { expanded = !expanded; render(); };';

function replaceUnique(text, anchor, replacement, label) {
  const lineEnding = text.includes('\r\n') ? '\r\n' : '\n';
  const hostAnchor = anchor.replace(/\r?\n/g, lineEnding);
  const first = text.indexOf(hostAnchor);
  if (first < 0 || text.indexOf(hostAnchor, first + hostAnchor.length) >= 0)
    throw new Error(`${label}: expected exactly one supported host anchor`);
  const hostReplacement = replacement.replace(/\r?\n/g, lineEnding);
  return `${text.slice(0, first)}${hostReplacement}${text.slice(first + hostAnchor.length)}`;
}

function applyCandidate(sourceFiles, scriptSource, styleSource) {
  if (!(sourceFiles instanceof Map)) throw new TypeError('sourceFiles must be a Map');
  if (typeof scriptSource !== 'string' || !scriptSource.trim()) throw new TypeError('scriptSource must be non-empty text');
  if (typeof styleSource !== 'string' || !styleSource.trim()) throw new TypeError('styleSource must be non-empty text');
  if (sourceFiles.has(SCRIPT_DESTINATION) || sourceFiles.has(STYLE_DESTINATION)) throw new Error('candidate resource destination already exists');
  const html = sourceFiles.get('src/index.html'), schedule = sourceFiles.get('src/weekly-schedule.js');
  if (typeof html !== 'string') throw new Error('candidate source is missing: src/index.html');
  if (typeof schedule !== 'string') throw new Error('candidate source is missing: src/weekly-schedule.js');
  if (html.includes('dinoPatch03ScheduleSort') || schedule.includes('__dinoPatch03WeeklySort')) throw new Error('candidate runtime is already connected');

  const candidate = new Map(sourceFiles);
  const control = '<label class="schedule-sort"><span>정렬</span><select id="dinoPatch03ScheduleSort" aria-label="방영표 정렬" aria-describedby="dinoPatch03ScheduleSortStatus"><option value="default">기본 순서</option><option value="time">방영 시간순</option><option value="episode">회차 번호순</option><option value="popularity">인기 정보순</option><option value="score">평점순</option><option value="uploaded">최신 업로드순</option></select><small id="dinoPatch03ScheduleSortStatus" role="status" aria-live="polite"></small></label>';
  let nextHtml = replaceUnique(html, HTML_CONTROL_ANCHOR, `${control}${HTML_CONTROL_ANCHOR}`, 'src/index.html schedule control');
  nextHtml = replaceUnique(nextHtml, HTML_RESOURCE_ANCHOR,
    `<link rel="stylesheet" href="${STYLE_DESTINATION.slice(4)}">\n  <script src="${SCRIPT_DESTINATION.slice(4)}"></script>\n  ${HTML_RESOURCE_ANCHOR}`,
    'src/index.html schedule resources');

  let nextSchedule = replaceUnique(schedule, SELECT_ANCHOR,
    'selected = index; expanded = false; items = []; window.__dinoPatch03WeeklySort?.update(items, false); const token = ++request;',
    'src/weekly-schedule.js clear schedule data');
  nextSchedule = replaceUnique(nextSchedule, RENDER_ANCHOR,
    'function render() {\n    const sortedItems = window.__dinoPatch03WeeklySort?.sort(items) || items;\n    rail.replaceChildren(...(expanded ? sortedItems : sortedItems.slice(0, 6)).map(item => {',
    'src/weekly-schedule.js sorted render');
  nextSchedule = replaceUnique(nextSchedule, RESULT_ANCHOR,
    `${RESULT_ANCHOR} window.__dinoPatch03WeeklySort?.update(items, timed);`,
    'src/weekly-schedule.js sort availability');
  nextSchedule = replaceUnique(nextSchedule, CONTROLLER_ANCHOR,
    `${CONTROLLER_ANCHOR}\n  window.LilacWeeklySchedule = { refresh: () => select(selected), select: index => select(index), setSort: mode => { const accepted = window.__dinoPatch03WeeklySort?.setMode(mode); if (accepted) render(); return Boolean(accepted); }, today: () => select((today.getUTCDay() + 6) % 7) };`,
    'src/weekly-schedule.js sort control');

  candidate.set('src/index.html', nextHtml);
  candidate.set('src/weekly-schedule.js', nextSchedule);
  candidate.set(SCRIPT_DESTINATION, scriptSource);
  candidate.set(STYLE_DESTINATION, styleSource);
  return candidate;
}

module.exports = { SCRIPT_DESTINATION, STYLE_DESTINATION, applyCandidate };
