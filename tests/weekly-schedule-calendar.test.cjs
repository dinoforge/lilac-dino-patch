'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { seoulDateKey, calendarFor, nextSeoulMidnight, dateLabel } = require('../src/weekly-schedule.js');

test('weekly calendar uses Korean civil dates across UTC midnight', () => {
  const beforeMidnight = new Date('2026-10-17T14:59:00Z');
  const calendar = calendarFor(beforeMidnight);
  assert.equal(seoulDateKey(beforeMidnight), '2026-10-17');
  assert.equal(calendar.weekKey, '2026-10-12');
  assert.equal(calendar.todayIndex, 5);
  assert.deepEqual(calendar.dates, ['2026-10-12', '2026-10-13', '2026-10-14', '2026-10-15', '2026-10-16', '2026-10-17', '2026-10-18']);
  assert.deepEqual(calendar.weekdays, [1, 2, 3, 4, 5, 6, 0]);

  const afterMidnight = calendarFor(new Date('2026-10-17T15:01:00Z'));
  assert.equal(afterMidnight.todayKey, '2026-10-18');
  assert.equal(afterMidnight.todayIndex, 6);
  assert.equal(afterMidnight.weekKey, calendar.weekKey);
});

test('weekly calendar advances its week and computes the next Seoul midnight', () => {
  const before = new Date('2026-10-18T14:59:00Z');
  const after = new Date('2026-10-18T15:01:00Z');
  assert.equal(nextSeoulMidnight(before), Date.parse('2026-10-18T15:00:00Z'));
  assert.equal(calendarFor(before).weekKey, '2026-10-12');
  assert.equal(calendarFor(after).weekKey, '2026-10-19');
  assert.equal(dateLabel('2026-10-19'), '10.19');
  assert.throws(() => calendarFor(new Date('invalid')), TypeError);
  assert.throws(() => dateLabel('2026/10/19'), TypeError);
});
