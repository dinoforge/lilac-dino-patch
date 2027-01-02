const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const LilacIntegratedSearch = require('../src/integrated-search.js');

const appSource = fs.readFileSync(path.join(__dirname, '../src/app.js'), 'utf8');
const start = appSource.indexOf('function normalizeSearchText');
const end = appSource.indexOf('\nconst searchAutocompleteControls', start);
assert.ok(start >= 0 && end > start, 'Missing local search suggestion helpers');
const context = vm.createContext({ LilacIntegratedSearch });
vm.runInContext(`${appSource.slice(start, end)}\nthis.searchHelpers = { nextRecentSearches, buildSearchSuggestionData };`, context);
const { nextRecentSearches, buildSearchSuggestionData } = context.searchHelpers;

test('recent searches are normalized, deduplicated newest first, and capped at ten', () => {
  const history = ['Demon Slayer', ' Frieren ', 'DEMON SLAYER', 'ＡＢＣ'];
  const next = JSON.parse(JSON.stringify(nextRecentSearches(history, '  demon   slayer  ')));
  assert.deepEqual(next, ['demon   slayer', 'Frieren', 'ＡＢＣ']);
  const capped = JSON.parse(JSON.stringify(nextRecentSearches(Array.from({ length: 12 }, (_, index) => `Show ${index}`), 'Newest')));
  assert.equal(capped.length, 10);
  assert.equal(capped[0], 'Newest');
  assert.equal(capped.at(-1), 'Show 8');
});

test('suggestions match cached Korean, English, and Japanese titles without duplicate works', () => {
  const titles = [
    { mal_id: 1, title: 'Kimetsu no Yaiba', title_english: 'Demon Slayer', title_japanese: '鬼滅の刃', year: 2019, type: 'TV' },
    { mal_id: 1, title: 'Kimetsu no Yaiba', title_english: 'Demon Slayer', title_japanese: '鬼滅の刃', year: 2019, type: 'TV' },
    { mal_id: 2, title: 'Sousou no Frieren', title_english: "Frieren: Beyond Journey's End", title_japanese: '葬送のフリーレン', year: 2023, type: 'TV' }
  ];
  const getKnown = item => item.mal_id === 1 ? { ko: '귀멸의 칼날' } : { ko: '장송의 프리렌' };
  const rows = JSON.parse(JSON.stringify(buildSearchSuggestionData('귀멸', titles, ['귀멸의 칼날', '다른 작품'], getKnown)));
  assert.deepEqual(rows.recent.map(item => item.label), ['귀멸의 칼날']);
  assert.deepEqual(rows.anime.map(item => [item.label, item.query, item.detail]), [['귀멸의 칼날', '귀멸의 칼날', '2019 · TV']]);

  const englishRows = JSON.parse(JSON.stringify(buildSearchSuggestionData('frieren', titles, [], getKnown, 'ko')));
  assert.deepEqual(englishRows.anime.map(item => item.label), ['장송의 프리렌']);
  const japaneseRows = JSON.parse(JSON.stringify(buildSearchSuggestionData('鬼滅', titles, [], getKnown, 'ko')));
  assert.deepEqual(japaneseRows.anime.map(item => item.label), ['귀멸의 칼날']);
});

test('main search suggestions match Korean initials, hiragana against katakana, and a one-character typo', () => {
  const titles = [
    { mal_id: 3, title: 'Sousou no Frieren', title_english: 'Frieren: Beyond Journey’s End', title_japanese: '葬送のフリーレン' },
    { mal_id: 4, title: 'Frieren: Beyond Journey’s End', title_english: 'Frieren: Beyond Journey’s End', title_japanese: 'フリーレン' }
  ];
  const getKnown = item => item.mal_id === 3 ? { ko: '장송의 프리렌', en: 'Frieren: Beyond Journey’s End' }
    : { ko: '프리렌', en: 'Frieren: Beyond Journey’s End' };

  const initials = JSON.parse(JSON.stringify(buildSearchSuggestionData('ㅈㅅㅇㅍㄹㄹ', titles, [], getKnown)));
  assert.deepEqual(initials.anime.map(item => item.label), ['장송의 프리렌']);

  const kana = JSON.parse(JSON.stringify(buildSearchSuggestionData('ふりーれん', titles, [], getKnown)));
  assert.deepEqual(kana.anime.map(item => item.label), ['프리렌', '장송의 프리렌'],
    'exact kana matches rank ahead of longer titles containing the same pronunciation');

  const typo = JSON.parse(JSON.stringify(buildSearchSuggestionData('Frieran', titles, [], getKnown)));
  assert.deepEqual(typo.anime.map(item => item.label), ['장송의 프리렌', '프리렌']);
  const english = JSON.parse(JSON.stringify(buildSearchSuggestionData('Frieran', titles, [], getKnown, 'en')));
  assert.deepEqual(english.anime.map(item => item.label), [
    'Frieren: Beyond Journey’s End', 'Frieren: Beyond Journey’s End'
  ], 'the alternate English display preference stays available');
});

test('search suggestions wait for IME composition and do not submit its Enter key', () => {
  const bindingStart = appSource.indexOf('function bindSearchAutocomplete(');
  const bindingEnd = appSource.indexOf("\ndocument.addEventListener('pointerdown',event=>{for(const control of searchAutocompleteControls)", bindingStart);
  assert.ok(bindingStart >= 0 && bindingEnd > bindingStart, 'Missing search autocomplete event bindings');

  const calls = { renders: 0, closes: 0, searches: [] };
  const makeTarget = () => {
    const listeners = new Map();
    return {
      listeners,
      addEventListener(type, listener) {
        const group = listeners.get(type) || [];
        group.push(listener);
        listeners.set(type, group);
      },
      dispatch(type, event = {}) {
        for (const listener of listeners.get(type) || []) listener({ type, ...event });
      }
    };
  };
  const input = makeTarget();
  const popup = makeTarget();
  const list = makeTarget();
  input.value = '';
  input.parentElement = { querySelector: () => popup };
  popup.classList = {
    values: new Set(['hidden']),
    contains(value) { return this.values.has(value); },
    add(value) { this.values.add(value); },
    remove(value) { this.values.delete(value); }
  };
  list.dataset = {};
  list.querySelector = () => null;
  const nodes = new Map([['#globalSearch', input], ['#globalSearchSuggestions', list]]);
  const context = vm.createContext({
    $: selector => nodes.get(selector),
    searchAutocompleteControls: [],
    renderSearchAutocomplete: () => calls.renders++,
    closeSearchAutocomplete: () => calls.closes++,
    doSearch: query => calls.searches.push(query)
  });
  vm.runInContext(appSource.slice(bindingStart, bindingEnd), context);
  context.bindSearchAutocomplete('globalSearch', 'globalSearchSuggestions');

  input.value = 'にんじゃ';
  input.dispatch('compositionstart');
  input.dispatch('input', { isComposing: true });
  input.dispatch('keydown', { key: 'Enter', isComposing: true });
  input.dispatch('keydown', { key: 'Enter', keyCode: 229 });
  assert.equal(calls.renders, 0);
  assert.equal(calls.closes, 1);
  assert.deepEqual(calls.searches, []);

  input.value = '忍者';
  input.dispatch('compositionend');
  assert.equal(calls.renders, 1);
  input.dispatch('input', { isComposing: false });
  assert.equal(calls.renders, 1, 'the final non-composing input does not duplicate the completed composition render');
  input.dispatch('keydown', { key: 'Enter', keyCode: 13 });
  assert.deepEqual(calls.searches, ['忍者']);
});

test('Patch 01 autocomplete waits for the completed IME value before rendering or searching', () => {
  const makeElement = () => {
    const listeners = new Map();
    const attributes = new Map();
    const classes = new Set(['hidden']);
    const element = {
      id: '', value: '', dataset: {}, children: [], parentElement: null,
      classList: {
        add(value) { classes.add(value); },
        remove(value) { classes.delete(value); },
        contains(value) { return classes.has(value); },
        toggle(value, force) {
          const enabled = force === undefined ? !classes.has(value) : Boolean(force);
          if (enabled) classes.add(value); else classes.delete(value);
          return enabled;
        }
      },
      addEventListener(type, listener) {
        const group = listeners.get(type) || [];
        group.push(listener);
        listeners.set(type, group);
      },
      dispatch(type, event = {}) {
        for (const listener of listeners.get(type) || []) listener({ type, ...event });
      },
      setAttribute(name, value) { attributes.set(name, String(value)); },
      removeAttribute(name) { attributes.delete(name); },
      getAttribute(name) { return attributes.get(name) ?? null; },
      append(...items) { this.children.push(...items); },
      replaceChildren(...items) { this.children = items; },
      querySelector() { return null; },
      querySelectorAll(selector) {
        return selector === '[role="option"]'
          ? this.children.filter(child => child.getAttribute?.('role') === 'option') : [];
      }
    };
    return element;
  };

  const input = makeElement();
  input.id = 'globalSearch';
  const popup = makeElement();
  const list = makeElement();
  list.id = 'globalSearchSuggestions';
  popup.querySelector = () => list;
  popup.parentElement = { contains: () => true };
  input.parentElement = { classList: makeElement().classList, querySelector: () => popup };
  const document = {
    querySelectorAll: () => [input],
    createElement: () => makeElement(),
    addEventListener() {}
  };
  let candidateReads = 0;
  const searches = [];
  const autocomplete = LilacIntegratedSearch.installSearchAutocomplete({
    document,
    storage: { get: () => [], set() {} },
    getCandidates: () => { candidateReads++; return []; },
    search: query => searches.push(query)
  });
  assert.ok(autocomplete);

  input.value = 'にんじゃ';
  input.dispatch('compositionstart');
  input.dispatch('input', { isComposing: true });
  input.onkeydown({ key: 'Enter', isComposing: true, preventDefault() {} });
  input.onkeydown({ key: 'Enter', keyCode: 229, preventDefault() {} });
  assert.equal(candidateReads, 0);
  assert.deepEqual(searches, []);

  input.value = '忍者';
  input.dispatch('compositionend');
  assert.equal(candidateReads, 1);
  input.dispatch('input', { isComposing: false });
  assert.equal(candidateReads, 1, 'the final non-composing input does not duplicate the completed composition render');
  input.onkeydown({ key: 'Enter', keyCode: 13, preventDefault() {} });
  assert.deepEqual(searches, ['忍者']);
});
