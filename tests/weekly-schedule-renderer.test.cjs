'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

class FakeClassList {
  constructor() { this.values = new Set(); }
  add(value) { this.values.add(value); }
  remove(value) { this.values.delete(value); }
  contains(value) { return this.values.has(value); }
  toggle(value, force) {
    const enabled = force === undefined ? !this.values.has(value) : Boolean(force);
    if (enabled) this.values.add(value); else this.values.delete(value);
    return enabled;
  }
}

class FakeElement {
  constructor(id = '') {
    this.id = id;
    this.children = [];
    this.classList = new FakeClassList();
    this.attrs = new Map();
    this.nodes = new Map();
    this.textContent = '';
    this.innerHTML = '';
  }
  querySelector(selector) {
    if (!this.nodes.has(selector)) this.nodes.set(selector, new FakeElement(selector));
    return this.nodes.get(selector);
  }
  replaceChildren(...children) { this.children = children; }
  setAttribute(name, value) { this.attrs.set(name, String(value)); }
  getAttribute(name) { return this.attrs.get(name); }
  insertBefore(node, reference) {
    const index = this.children.indexOf(reference);
    this.children.splice(index < 0 ? this.children.length : index, 0, node);
  }
  focus() { this.focused = true; }
}

function makeRenderer(now) {
  const section = new FakeElement('scheduleSection');
  const selectors = ['#scheduleTabs', '#scheduleRail', '#scheduleStatus', '#scheduleMore', '#scheduleWeek', '.schedule-credit', '#scheduleToday', '#scheduleRetry', 'h2'];
  for (const selector of selectors) section.nodes.set(selector, new FakeElement(selector));
  const tabList = section.querySelector('#scheduleTabs');
  const status = section.querySelector('#scheduleStatus');
  const timers = new Map();
  let nextTimer = 1;
  const calls = [];
  let source = 'reanime';
  const schedule = new FakeElement('scheduleSection');
  const fakeWindow = {
    lilac: {
      async providerSchedule(provider, day) {
        calls.push({ provider, day });
        const item = { id: [provider, day].join('-'), title: [provider, day].join(':'),
          episode: 2, track: 'sub', sourceNote: 'RE:Anime schedule', genres: ['액션'] };
        return { provider, native: true, timed: false, items: [item] };
      }
    },
    addEventListener() {}
  };
  const document = {
    querySelector(selector) { return selector === '#scheduleSection' ? section : null; },
    createElement() { return new FakeElement(); }
  };
  class TestDate extends Date {
    constructor(...args) { super(...(args.length ? args : [now.value])); }
    static now() { return now.value; }
  }
  const context = {
    document,
    window: fakeWindow,
    state: { get source() { return source; }, current: [], airing: [], season: [], library: [] },
    Date: TestDate,
    setTimeout(callback, delay) { const id = nextTimer++; timers.set(id, { callback, delay }); return id; },
    clearTimeout(id) { timers.delete(id); },
    escapeHtml: value => String(value),
    imageOf: () => '',
    titleOf: anime => anime.title,
    rememberAnime() {},
    openDetail() {},
    doSearch() {}
  };
  const script = fs.readFileSync(path.join(__dirname, '..', 'src', 'weekly-schedule.js'), 'utf8');
  vm.runInNewContext(script, context, { filename: 'weekly-schedule.js' });
  return {
    calls, section, status, tabs: tabList, fakeWindow,
    get source() { return source; }, set source(value) { source = value; },
    async flush() { await new Promise(resolve => setImmediate(resolve)); },
    async fireNextTimer() {
      const [id, timer] = timers.entries().next().value || [];
      assert.ok(id, 'expected a scheduled rollover timer');
      timers.delete(id);
      timer.callback();
      await new Promise(resolve => setImmediate(resolve));
    }
  };
}

test('schedule renderer follows KST midnight and refreshes the newly selected weekday', async () => {
  const now = { value: Date.parse('2026-10-17T14:59:00Z') };
  const app = makeRenderer(now);
  assert.equal(typeof app.fakeWindow.LilacWeeklyScheduleCalendar.calendarFor, 'function');
  await app.flush();
  assert.deepEqual(app.calls.map(call => call.day), [6]);
  assert.equal(app.tabs.children[5].querySelector('span').innerHTML, '토<i>오늘</i>');

  now.value = Date.parse('2026-10-17T15:00:01Z');
  await app.fireNextTimer();
  assert.deepEqual(app.calls.map(call => call.day), [6, 0]);
  assert.equal(app.tabs.children[6].querySelector('span').innerHTML, '일<i>오늘</i>');
  assert.equal(app.tabs.children[6].getAttribute('aria-selected'), 'true');
  assert.match(app.status.textContent, /^일요일 · 1개 작품/);
});

test('schedule renderer accepts a request from the currently selected provider', async () => {
  const app = makeRenderer({ value: Date.parse('2026-10-17T15:00:00Z') });
  await app.flush();
  app.source = 'miruro';
  await app.fakeWindow.LilacWeeklySchedule.select(1);
  await app.flush();
  assert.deepEqual(app.calls.map(call => call.provider), ['reanime', 'miruro']);
  assert.equal(app.section.querySelector('#scheduleRail').children[0].innerHTML.includes('miruro:2'), true);
  assert.match(app.status.textContent, /^화요일 · 1개 작품/);
});

test('schedule card accessible name includes the visible episode and provider details', async () => {
  const app = makeRenderer({ value: Date.parse('2026-10-17T15:00:00Z') });
  await app.flush();
  const label = app.section.querySelector('#scheduleRail').children[0].getAttribute('aria-label');
  assert.match(label, /2화/);
  assert.match(label, /자막/);
  assert.match(label, /RE:Anime schedule/);
  assert.match(label, /액션/);
});
test('calendar helper ships inside the existing weekly schedule package resource', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'src', 'index.html'), 'utf8');
  const source = fs.readFileSync(path.join(__dirname, '..', 'src', 'weekly-schedule.js'), 'utf8');
  assert.doesNotMatch(html, /weekly-schedule-calendar\.js/);
  assert.match(source, /root\.LilacWeeklyScheduleCalendar = calendarApi/);
});
