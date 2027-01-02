'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const runtimeAsar = process.env.PATCH02_SOURCE_ASAR ? path.resolve(process.env.PATCH02_SOURCE_ASAR) : '';
const asar = runtimeAsar ? require('@electron/asar') : null;
const readRuntimeFile = relative => runtimeAsar
  ? asar.extractFile(runtimeAsar, relative.replaceAll('\\', '/')).toString('utf8')
  : readFileSync(path.join(__dirname, '..', relative), 'utf8');
const runtimeApp = readRuntimeFile('src/app.js');
const runtimeHasManualTitleSnapshot = !runtimeAsar ||
  (runtimeApp.includes('function adultCatalogSnapshot(item)') &&
    runtimeApp.includes('const synonyms=Array.isArray(item.synonyms)?'));
const loadMetadataModule = () => {
  if (!runtimeAsar) return require('../electron/adult-catalog-metadata.cjs');
  const module = { exports: {} };
  new Function('module', 'exports', readRuntimeFile('electron/adult-catalog-metadata.cjs'))(module, module.exports);
  return module.exports;
};
const { buildQuery, catalogQueries, lookupAdultCatalogMetadata, MAX_REQUESTS_PER_QUERY } = loadMetadataModule();

const app = readRuntimeFile('src/app.js');
const html = readFileSync(path.join(__dirname, '..', 'src/index.html'), 'utf8');
function extractFunction(name, next, context = {}) {
  const syncStart=app.indexOf(`function ${name}(`);
  const asyncStart=app.indexOf(`async function ${name}(`);
  const start=asyncStart>=0&& (syncStart<0||asyncStart<syncStart)?asyncStart:syncStart;
  const end = app.indexOf(`\nfunction ${next}(`, start);
  assert.ok(start >= 0 && end > start, `missing ${name}`);
  return vm.runInNewContext(`(${app.slice(start, end).trim()})`, context);
}

function identityFunction() {
  return extractFunction('adultCatalogIdentity', 'adultCatalogSnapshotUrl', {
    adultCatalogProviderLabels: { reanime: 'RE:Anime', miruro: 'Miruro', animenosub: 'Animenosub', ohli24: 'Ohli24', linkkf: 'Linkkf' }
  });
}

function extractAdultCatalogFilter(name, next, context = {}) {
  const adultCatalogProviderLabels = { reanime: 'RE:Anime', miruro: 'Miruro', animenosub: 'Animenosub', ohli24: 'Ohli24', linkkf: 'Linkkf' };
  const adultCatalogSearchMetadataValues = extractFunction('adultCatalogSearchMetadataValues', 'adultCatalogIdentity', {
    adultCatalogProviderLabels
  });
  const adultCatalogItemYear = extractFunction('adultCatalogItemYear', 'adultCatalogItemFormat');
  const adultCatalogItemFormat = extractFunction('adultCatalogItemFormat', 'adultCatalogFacetOptions', {
    normalizeSearchText: context.normalizeSearchText || (value => String(value || '').normalize('NFKC').toLocaleLowerCase().trim())
  });
  return extractFunction(name, next, { adultCatalogSearchMetadataValues, adultCatalogItemYear, adultCatalogItemFormat, ...context });
}

test('manual exclusions keep an identity-safe title snapshot for the Adult Catalog manager', () => {
  const providers={reanime:'https://reanime.to',miruro:'https://www.miruro.to',animenosub:'https://animenosub.to',ohli24:'https://www.ohli24.net',linkkf:'https://linkkf.app'};
  const labels={reanime:'RE:Anime',miruro:'Miruro',animenosub:'Animenosub',ohli24:'Ohli24',linkkf:'Linkkf'};
  const adultCatalogIdentity=identityFunction();
  const adultCatalogSnapshotUrl=extractFunction('adultCatalogSnapshotUrl','adultCatalogSnapshot',{URL,adultCatalogProviderOrigins:providers});
  const adultCatalogSnapshot=extractFunction('adultCatalogSnapshot','normalizeAdultCatalogMetadataRecord',{
    URL,adultCatalogIdentity,adultCatalogProviderOrigins:providers,adultCatalogSnapshotUrl
  });
  const values=new Map();
  const storage={get:(key,fallback)=>values.has(key)?values.get(key):fallback,set:(key,value)=>values.set(key,value)};
  const adultCatalogOverrideKey='dinoAdultCatalogOverrides';
  const readAdultCatalogOverrides=extractFunction('readAdultCatalogOverrides','writeAdultCatalogOverride',{
    adultCatalogOverrideKey,adultCatalogSnapshot,adultCatalogIdentity,adultCatalogProviderLabels:labels
  });
  const writeAdultCatalogOverride=extractFunction('writeAdultCatalogOverride','writeAdultCatalogOverridesBatch',{
    adultCatalogOverrideKey,adultCatalogSnapshot,adultCatalogIdentity,readAdultCatalogOverrides
  });
  const excluded=item({id:'excluded-work',mal_id:'reanime:excluded-work',title:'직접 제외한 작품',title_native:'除外作品',synonyms:['Exclude alias']});
  assert.equal(writeAdultCatalogOverride(storage,'reanime:excluded-work','exclude',excluded),true);
  const raw=values.get(adultCatalogOverrideKey);
  assert.equal(raw.entries[0].action,'exclude');
  assert.equal(raw.entries[0].item.mal_id,'reanime:excluded-work');
  assert.equal(raw.entries[0].item.title_native,'除外作品');
  const restored=readAdultCatalogOverrides(storage).get('reanime:excluded-work');
  assert.equal(restored.item.title,'직접 제외한 작품');
  assert.deepEqual(JSON.parse(JSON.stringify(restored.item.synonyms)),['Exclude alias']);
  assert.equal(writeAdultCatalogOverride(storage,'reanime:excluded-work','auto'),true);
  assert.equal(readAdultCatalogOverrides(storage).has('reanime:excluded-work'),false,
    'automatic restore removes only this work key from the DinoPatch override store');
});

const item = (overrides = {}) => ({
  provider: 'reanime', id: 'series-77', mal_id: 'reanime:series-77', title: 'Example Japanese Title',
  title_english: 'Example English Title', synonyms: ['Example Alias'], year: 2021, season: 'FALL 2021',
  type: 'TV', anilistId: 100, malId: 200, genres: [], ...overrides
});
// A GraphQL root alias (search0: Page(...)) resolves directly to this Page value.
const searchPage = (media, hasNextPage = false) => ({ pageInfo: { hasNextPage }, media });

test('Adult Catalog refresh invalidation tracks saved work membership, not history-only or metadata updates', () => {
  const changed = extractFunction('adultCatalogLibraryMembershipChanged', 'updateAdultCatalogManualBadge');
  const previous = [{ mal_id: 'rean:one', title: 'Old title' }, { mal_id: 'rean:two', title: 'Two' }];
  assert.equal(changed(previous, previous), false, 'the same library reference is unchanged');
  assert.equal(changed(previous, previous.map(work => ({ ...work }))), false,
    'record clones with the same saved work IDs do not force a catalog render');
  assert.equal(changed(previous, [...previous, { mal_id: 'rean:three' }]), true,
    'a newly saved work invalidates visible saved-state cards');
  assert.equal(changed(previous, [previous[1]]), true,
    'a removed work invalidates visible saved-state cards');
});

test('manual classification badge is scoped to Adult Catalog cards and follows state changes', () => {
  const document = {
    createElement() {
      return { className: '', textContent: '', parentNode: null, remove() { this.parentNode?.remove(this); } };
    }
  };
  const updateBadge = extractFunction('updateAdultCatalogManualBadge', 'reconcileAdultCatalogCards', { document });
  const poster = {
    children: [],
    querySelector(selector) { return selector === '.adult-catalog-manual-badge'
      ? this.children.find(child => child.className === 'adult-catalog-manual-badge') || null : null; },
    append(child) { child.parentNode = this; this.children.push(child); },
    remove(child) { this.children = this.children.filter(item => item !== child); child.parentNode = null; }
  };
  const card = { classList: { contains: name => name === 'adult-catalog-card' }, querySelector: selector => selector === '.poster' ? poster : null };

  updateBadge(card, { adultCatalogManual: true });
  assert.equal(poster.children.length, 1);
  assert.equal(poster.children[0].textContent, '직접 지정');
  updateBadge(card, { adultCatalogManual: true });
  assert.equal(poster.children.length, 1, 'stable updates do not duplicate the badge');
  updateBadge(card, { adultCatalogManual: false });
  assert.equal(poster.children.length, 0, 'removing a manual decision clears its badge');
  updateBadge({ classList: { contains: () => false }, querySelector: () => poster }, { adultCatalogManual: true });
  assert.equal(poster.children.length, 0, 'the badge does not leak into non-catalog host cards');
});

test('title refresh keeps the manual classification in an Adult Catalog card accessible name', () => {
  const start = app.indexOf('function refreshTitleElements(');
  const end = app.indexOf('\n// A saved item\'s title', start);
  assert.ok(start >= 0 && end > start, 'missing refreshTitleElements');
  const work = { title: 'Example', title_native: '原題', adultCatalogManual: true };
  const titleDetails = [{ label: '원어', value: '原題' }];
  const titleLine = { textContent: '', title: '', hidden: true };
  const titleNode = { dataset: { titleFor: 'work-key' }, textContent: '' };
  const card = {
    classList: { contains: name => name === 'adult-catalog-card' },
    textContent: '',
    querySelector(selector) {
      if (selector === '[data-title-for]') return titleNode;
      if (selector === '.adult-catalog-title-details') return titleLine;
      return null;
    },
    insertBefore() {},
    getAttribute(name) { return this[name] ?? null; },
    setAttribute(name, value) { this[name] = value; }
  };
  const updateTitleDetails = extractFunction('updateAdultCatalogCardTitleDetails', 'adultCatalogLibraryMembershipChanged', {
    document: { createElement: () => titleLine },
    titleOf: value => value.title,
    adultCatalogTitleDetails: () => titleDetails
  });
  const refresh = vm.runInNewContext(`(${app.slice(start, end).trim()})`, {
    $$: selector => selector === '[data-title-for]' ? [titleNode]
      : selector === '.anime-card' || selector === '.adult-catalog-card' ? [card] : [],
    titleAnime: new Map([['work-key', work]]),
    titleOf: value => value.title,
    updateAdultCatalogCardTitleDetails: updateTitleDetails,
    adultCatalogTitleDetails: () => titleDetails,
    originalTitleOf: () => 'Original title',
    heroPicks: [],
    refreshSearchAutocomplete() {},
    currentPlaybackContext: null,
    updatePlayerTitle() {}
  });

  refresh();
  assert.equal(card['aria-label'], 'Example 직접 지정 원어 原題');
  work.adultCatalogManual = false;
  refresh();
  assert.equal(card['aria-label'], 'Example 원어 原題');
});

function createRendererGrid(document) {
  const grid = {
    children: [],
    classList: { remove() {} },
    get lastElementChild() { return this.children.at(-1) || null; },
    append(element) { this.insertBefore(element, null); },
    insertBefore(element, before) {
      if (element.parentNode === this) {
        const currentIndex = this.children.indexOf(element);
        this.children.splice(currentIndex, 1);
      }
      const index = before ? this.children.indexOf(before) : this.children.length;
      this.children.splice(index < 0 ? this.children.length : index, 0, element);
      element.parentNode = this;
      return element;
    },
    replaceChild(element, current) {
      const index = this.children.indexOf(current);
      this.removeChild(current);
      this.insertBefore(element, this.children[index] || null);
      return current;
    },
    removeChild(element) {
      const index = this.children.indexOf(element);
      if (index < 0) throw new Error('renderer grid child is missing');
      this.children.splice(index, 1);
      element.parentNode = null;
      if (document.activeElement === element || document.activeElement?.closest?.('.adult-catalog-card') === element)
        document.activeElement = document.body;
      return element;
    }
  };
  return grid;
}

function createRendererCard(value, document) {
  const classes = new Set();
  const element = {
    value, dataset: {}, parentNode: null,
    get isConnected() { return Boolean(this.parentNode); },
    classList: { add: name => classes.add(name), contains: name => classes.has(name) },
    closest(selector) { return selector === '.adult-catalog-card' && classes.has('adult-catalog-card') ? element : null; },
    querySelector(selector) { return selector === '.heart' ? element.heart : null; },
    focus() { document.activeElement = element; }
  };
  element.heart = {
    closest(selector) { return selector === '.adult-catalog-card' ? element : null; },
    matches(selector) { return selector === '.heart'; },
    focus() { document.activeElement = element.heart; }
  };
  return element;
}

test('empty catalog and retry filters avoid title normalization while active filters still match titles', () => {
  let normalizeCalls = 0;
  const normalize = value => { normalizeCalls++; return String(value || '').toLocaleLowerCase(); };
  const filterItems = extractAdultCatalogFilter('filterAdultCatalogItems', 'renderAdultCatalog', {
    titleOf: item => item.title_korean || item.title,
    normalizeSearchText: normalize
  });
  const filterRetryEntries = extractAdultCatalogFilter('filterAdultCatalogRetryEntries', 'updateAdultCatalogRetrySelectionControls', {
    adultCatalogRetryItemTitle: item => item.title,
    normalizeSearchText: normalize
  });
  const items = [
    { title: 'The First Work', title_korean: '장송의 프리렌' },
    { title: 'Another Work', title_korean: '다른 작품' }
  ];
  const retries = [['a', { title: '장송의 프리렌' }], ['b', { title: '다른 작품' }]];

  assert.equal(filterItems(items, '', normalize), items);
  assert.equal(filterRetryEntries(retries, '', normalize), retries);
  assert.equal(normalizeCalls, 0, 'blank filters do not normalize every cached title');
  assert.deepEqual(filterItems(items, '프리렌', normalize).map(item => item.title_korean), ['장송의 프리렌']);
  assert.deepEqual(filterRetryEntries(retries, '프리렌', normalize).map(([key]) => key), ['a']);
  assert.ok(normalizeCalls > 0, 'non-empty filters retain title matching');
});

test('Adult Catalog card rerenders reuse visible DOM nodes without stale item content', () => {
  const start = app.indexOf('function renderAdultCatalogCards(items) {');
  const end = app.indexOf('\nconst adultCatalog=', start);
  assert.ok(start >= 0 && end > start, 'missing renderAdultCatalogCards');
  let created = 0;
  const state = { library: [] };
  const adultCatalog = { renderRevision: 0 };
  const document = { body: {}, activeElement: null };
  const grid = createRendererGrid(document);
  const reconcileAdultCatalogCards = extractFunction('reconcileAdultCatalogCards', 'renderAdultCatalogCards', { document });
  let titleDetailsUpdates = 0;
  const renderCards = vm.runInNewContext(`(${app.slice(start, end).trim()})`, {
    $: () => grid,
    titleOf: value => value.title,
    adultCatalogTitleDetails: value => [
      ...(value.title_native ? [{ label: '원어', value: value.title_native }] : []),
      ...(value.title_english ? [{ label: '영어', value: value.title_english }] : [])
    ],
    adultCatalogIdentity: value => ({ workKey: String(value.mal_id ?? value.id ?? value.title ?? '') }),
    imageOf: value => value.image || '',
    saved: id => state.library.some(item => item.mal_id === id),
    state,
    adultCatalog,
    document,
    reconcileAdultCatalogCards,
    updateAdultCatalogManualBadge() {},
    card: value => {
      created++;
      const element = createRendererCard(value, document);
      element.saved = state.library.some(item => item.mal_id === value.mal_id);
      return element;
    },
    updateAdultCatalogCardTitleDetails(element, value, details) {
      titleDetailsUpdates++;
      element.secondaryTitle = details.map(({ label, value: title }) => `${label} · ${title}`).join(' / ');
    }
  });
  const items = Array.from({ length: 80 }, (_, index) => ({
    mal_id: `work-${index}`, title: `Work ${index}`, title_english: `Work ${index}`, year: 2024
  }));
  const originalIterations = 20;
  for (let iteration = 0; iteration < originalIterations; iteration++) renderCards(items);
  assert.equal(created, items.length,
    `same-condition baseline recreated ${items.length * originalIterations} cards; keyed renderer should create only one per visible item`);
  assert.equal(titleDetailsUpdates, items.length, 'unchanged visible data does not repeat title-detail DOM updates');
  const initialNodes = [...grid.children];
  assert.equal(initialNodes.length, 80);
  for (let iteration = 0; iteration < originalIterations; iteration++) {
    renderCards(items);
    assert.equal(grid.children[17], initialNodes[17], 'unchanged visible cards keep their DOM nodes');
  }

  items[17] = { ...items[17], title: 'Updated work title' };
  renderCards(items);
  assert.equal(created, 81, 'an immutable item replacement creates only its changed card');
  assert.notEqual(grid.children[17], initialNodes[17]);
  assert.equal(grid.children[16], initialNodes[16]);

  items[18] = { ...items[18], title_english: 'Mutated title' };
  const beforeMutationNodes = [...grid.children];
  renderCards(items);
  assert.equal(created, 82, 'an immutable title change replaces only its changed card');
  assert.notEqual(grid.children[18], beforeMutationNodes[18]);
  assert.equal(grid.children[18].secondaryTitle, '영어 · Mutated title');
  assert.equal(titleDetailsUpdates, items.length * 3, 'each changed visible page updates title details once');

  const beforeLibraryChange = [...grid.children];
  document.activeElement = beforeLibraryChange[17].heart;
  state.library = [{ mal_id: 'work-17' }];
  renderCards(items);
  assert.equal(created, 83, 'changing the library snapshot invalidates only the card whose saved state changed');
  assert.notEqual(grid.children[17], beforeLibraryChange[17]);
  assert.equal(grid.children[17].saved, true);
  assert.equal(document.activeElement, grid.children[17].heart,
    'replacing the focused card after a saved-state change moves focus to the matching card action');
  assert.equal(grid.children[16], beforeLibraryChange[16]);
  assert.equal(titleDetailsUpdates, items.length * 4);

  const beforeNativeMutation = [...grid.children];
  items[19].title_native = '日本語の新しい題名';
  adultCatalog.renderRevision++;
  renderCards(items);
  assert.equal(created, 83, 'an in-place native-title change reuses its card node');
  assert.equal(grid.children[19], beforeNativeMutation[19]);
  assert.equal(grid.children[19].secondaryTitle, '원어 · 日本語の新しい題名 / 영어 · Work 19');
  assert.equal(titleDetailsUpdates, items.length * 5, 'native-title changes propagate into rendered card details');
});

test('Adult Catalog card title details avoid duplicate DOM writes on stable rerenders', () => {
  const updateTitleDetails = extractFunction('updateAdultCatalogCardTitleDetails', 'adultCatalogLibraryMembershipChanged', {
    adultCatalogTitleDetails: value => value.native ? [{ label: '원어', value: value.native }] : [],
    titleOf: value => value.title
  });
  let writes = 0;
  const fallback = { hidden: true, hasAttribute: () => false };
  const line = {
    _text: '원어 · Original', _title: '원어 · Original', _hidden: false,
    get textContent() { return this._text; },
    set textContent(value) { if (value !== this._text) writes++; this._text = value; },
    get title() { return this._title; },
    set title(value) { if (value !== this._title) writes++; this._title = value; },
    get hidden() { return this._hidden; },
    set hidden(value) { if (value !== this._hidden) writes++; this._hidden = value; }
  };
  const element = {
    ariaLabel: 'Example 원어 Original',
    classList: { contains: value => value === 'adult-catalog-card' },
    querySelector: selector => selector === '.anime-card-native' ? fallback : line,
    getAttribute: name => name === 'aria-label' ? element.ariaLabel : null,
    setAttribute(name, value) { if (name === 'aria-label' && value !== this.ariaLabel) writes++; this.ariaLabel = value; }
  };
  const value = { title: 'Example', native: 'Original' };
  updateTitleDetails(element, value);
  assert.equal(writes, 0, 'a stable render should not rewrite identical title and accessibility values');
  value.native = 'Changed Original';
  updateTitleDetails(element, value);
  assert.equal(writes, 3, 'changed text, tooltip and accessible name are each updated once');
  assert.equal(line.textContent, '원어 · Changed Original');
  assert.equal(element.ariaLabel, 'Example 원어 Changed Original');
  const afterChange = writes;
  updateTitleDetails(element, value);
  assert.equal(writes, afterChange, 'the next stable render performs no duplicate DOM writes');
  value.adultCatalogManual = true;
  updateTitleDetails(element, value);
  assert.equal(element.ariaLabel, 'Example 직접 지정 원어 Changed Original',
    'the accessible card name announces its manual classification state');
  value.adultCatalogManual = false;
  updateTitleDetails(element, value);
  assert.equal(element.ariaLabel, 'Example 원어 Changed Original',
    'the accessible card name removes a manual decision after it is cleared');
});

test('Adult Catalog card refreshes in-place title metadata without rebuilding unchanged cards', () => {
  const start = app.indexOf('function renderAdultCatalogCards(items) {');
  const end = app.indexOf('\nconst adultCatalog=', start);
  assert.ok(start >= 0 && end > start, 'missing renderAdultCatalogCards');
  const state = { library: [] };
  const adultCatalog = { renderRevision: 0 };
  const document = { body: {}, activeElement: null };
  const grid = createRendererGrid(document);
  const reconcileAdultCatalogCards = extractFunction('reconcileAdultCatalogCards', 'renderAdultCatalogCards', { document });
  let created = 0;
  const renderCards = vm.runInNewContext(`(${app.slice(start, end).trim()})`, {
    $: () => grid,
    titleOf: value => value.title,
    adultCatalogTitleDetails: value => value.title_native ? [{ label: '원어', value: value.title_native }] : [],
    adultCatalogIdentity: value => ({ workKey: String(value.mal_id ?? value.id ?? value.title ?? '') }),
    imageOf: value => value.image || '',
    saved: id => state.library.some(item => item.mal_id === id),
    state,
    adultCatalog,
    document,
    reconcileAdultCatalogCards,
    updateAdultCatalogManualBadge() {},
    card: value => {
      created++;
      return createRendererCard(value, document);
    },
    updateAdultCatalogCardTitleDetails(element, value, details) { element.secondaryTitle = details.map(({ value: title }) => title).join(' / '); }
  });
  const item = { mal_id: 'work-native', title: 'Display title', title_native: '原題 A' };
  const items = [item];
  renderCards(items);
  const initial = grid.children[0];
  assert.equal(initial.secondaryTitle, '原題 A');

  item.title_native = '原題 B';
  adultCatalog.renderRevision++;
  renderCards(items);
  assert.equal(grid.children[0], initial, 'secondary-title refresh should reuse the card node');
  assert.equal(grid.children[0].secondaryTitle, '原題 B', 'in-place metadata updates must not remain stale');
  assert.equal(created, 1, 'metadata-only refresh must not rebuild the card');
});

test('Adult Catalog retry search caches title terms and invalidates in-place title changes', () => {
  let normalizeCalls = 0;
  const normalizedValues = [];
  const normalize = value => { normalizeCalls++; normalizedValues.push(String(value || '')); return String(value || '').normalize('NFKC').toLocaleLowerCase().replace(/\s+/g, ' ').trim(); };
  const filterRetryEntries = extractAdultCatalogFilter('filterAdultCatalogRetryEntries', 'updateAdultCatalogRetrySelectionControls', {
    adultCatalogRetryItemTitle: item => item.title_korean || item.title || '제목 정보 없음',
    normalizeSearchText: normalize
  });
  const first = { title: 'Series One', title_english: 'Series One', title_native: '原題 一', synonyms: ['Alias One', '別名 一'] };
  const second = { title: 'Series Two', title_english: 'Series Two', title_native: '原題 二', synonyms: ['Alias Two'] };
  const entries = [['first', first], ['second', second]];

  assert.deepEqual(filterRetryEntries(entries, 'alias one', normalize).map(([key]) => key), ['first']);
  const initialNormalizationCount = normalizeCalls;
  assert.ok(initialNormalizationCount > 0);
  assert.deepEqual(filterRetryEntries(entries, '原題 二', normalize).map(([key]) => key), ['second']);
  assert.equal(normalizeCalls, initialNormalizationCount,
    'changing the retry query reuses normalized title and synonym terms');

  first.title_native = '新しい原題';
  first.synonyms.push('새 별칭');
  normalizedValues.length = 0;
  const beforeMutationNormalizationCount = normalizeCalls;
  assert.deepEqual(filterRetryEntries(entries, '새 별칭', normalize).map(([key]) => key), ['first']);
  assert.equal(normalizedValues.includes('Series Two'), false,
    'an unchanged queue item reuses its own cached title terms while another item is rebuilt');
  assert.ok(normalizeCalls > beforeMutationNormalizationCount);
  assert.deepEqual(filterRetryEntries(entries, '新しい原題', normalize).map(([key]) => key), ['first']);
  assert.deepEqual(filterRetryEntries(entries, '새 별칭', normalize).map(([key]) => key), ['first']);
  assert.equal(normalizeCalls, beforeMutationNormalizationCount + 9,
    'in-place title and synonym edits rebuild only the affected retry entry once');

  first.synonyms = first.synonyms.filter(alias => alias !== 'Alias One');
  const beforeDeletionNormalizationCount = normalizeCalls;
  assert.deepEqual(filterRetryEntries(entries, 'alias one', normalize), [],
    'a removed alias no longer leaves a stale search hit');
  assert.ok(normalizeCalls > beforeDeletionNormalizationCount);
  const afterDeletionNormalizationCount = normalizeCalls;
  assert.deepEqual(filterRetryEntries(entries, '새 별칭', normalize).map(([key]) => key), ['first']);
  assert.equal(normalizeCalls, afterDeletionNormalizationCount,
    'the recomputed item and unchanged queue item both reuse cached terms');

  first.synonyms[1] = '대체 별칭';
  const beforeReplacementNormalizationCount = normalizeCalls;
  assert.deepEqual(filterRetryEntries(entries, '새 별칭', normalize), [],
    'a replaced alias no longer leaves a stale search hit');
  assert.ok(normalizeCalls > beforeReplacementNormalizationCount);
  const afterReplacementNormalizationCount = normalizeCalls;
  assert.deepEqual(filterRetryEntries(entries, '대체 별칭', normalize).map(([key]) => key), ['first']);
  assert.equal(normalizeCalls, afterReplacementNormalizationCount);
});

test('Adult Catalog filters search by source identity and season metadata, and refresh metadata terms in place', () => {
  const normalize = value => String(value || '').normalize('NFKC').toLocaleLowerCase().replace(/\s+/g, ' ').trim();
  const labels = { reanime: 'RE:Anime', miruro: 'Miruro', animenosub: 'Animenosub', ohli24: 'Ohli24', linkkf: 'Linkkf' };
  const metadataValues = extractFunction('adultCatalogSearchMetadataValues', 'adultCatalogIdentity', {
    adultCatalogProviderLabels: labels
  });
  const filterItems = extractAdultCatalogFilter('filterAdultCatalogItems', 'renderAdultCatalog', {
    titleOf: item => item.title_korean || item.title,
    normalizeSearchText: normalize,
    adultCatalogSearchMetadataValues: metadataValues
  });
  const filterRetryEntries = extractAdultCatalogFilter('filterAdultCatalogRetryEntries', 'updateAdultCatalogRetrySelectionControls', {
    adultCatalogRetryItemTitle: item => item.title,
    normalizeSearchText: normalize,
    adultCatalogSearchMetadataValues: metadataValues
  });
  const retryTitleDetails = extractFunction('adultCatalogRetryTitleDetails', 'filterAdultCatalogRetryEntries', {
    adultCatalogTitleDetails: () => [],
    adultCatalogRetryItemTitle: item => item.title,
    adultCatalogProviderLabels: labels
  });
  const work = { provider: 'reanime', id: 'series-77', title: 'Series One', title_korean: '작품 하나', year: 2021, type: 'TV', season: 'FALL 2021' };
  const items = [work, { provider: 'miruro', id: 'movie-12', title: 'Another Work', year: 2024, type: 'Movie' }];
  const retries = [['reanime:series-77', work], ['miruro:movie-12', items[1]]];

  assert.deepEqual(filterItems(items, 'series-77', normalize), [work], 'the library filter finds a stable provider item ID');
  assert.deepEqual(filterItems(items, '2021', normalize), [work], 'the library filter finds an item by year');
  assert.deepEqual(filterItems(items, normalize('RE:Anime'), normalize), [work], 'the library filter finds an item by provider');
  assert.deepEqual(filterItems(items, normalize('Movie'), normalize), [items[1]], 'the library filter finds an item by format');
  assert.deepEqual(filterRetryEntries(retries, 'series-77', normalize).map(([key]) => key), ['reanime:series-77']);
  assert.deepEqual(filterRetryEntries(retries, normalize('2024'), normalize).map(([key]) => key), ['miruro:movie-12']);
  assert.deepEqual(JSON.parse(JSON.stringify(retryTitleDetails(work))), [
    { label: '공급원', value: 'RE:Anime' }, { label: 'ID', value: 'series-77' }, { label: '연도', value: '2021' }
  ], 'retry rows expose the same identity fields that the management search can match');

  work.year = 2022;
  work.season = 'FALL 2022';
  work.id = 'replacement-90';
  assert.deepEqual(filterItems(items, '2021', normalize), [], 'in-place metadata changes remove stale search matches');
  assert.deepEqual(filterRetryEntries(retries, 'series-77', normalize), [], 'in-place identity changes remove stale retry matches');
  assert.deepEqual(filterRetryEntries(retries, 'replacement-90', normalize).map(([key]) => key), ['reanime:series-77']);
});

test('Adult Catalog year sorting puts dated work newest first and unknown dates last', () => {
  const start = app.indexOf('function sortAdultCatalogItems(');
  const end = app.indexOf('\nasync function loadAdultCatalogPage', start);
  assert.ok(start >= 0 && end > start, 'missing Adult Catalog sorter');
  const yearStart = app.indexOf('function adultCatalogItemYear(');
  const yearEnd = app.indexOf('\nfunction adultCatalogItemFormat(', yearStart);
  assert.ok(yearStart >= 0 && yearEnd > yearStart, 'missing Adult Catalog year resolver');
  const adultCatalogItemYear = vm.runInNewContext(`(${app.slice(yearStart, yearEnd).trim()})`);
  const sortItems = vm.runInNewContext(`(${app.slice(start, end).trim()})`, {
    titleOf: item => item.title,
    adultCatalogItemYear
  });
  const old = { title: 'Older Work', year: '', season_year: '2019-01-01' };
  const newest = { title: 'Newer Work', year: 2024 };
  const sameYearEarlier = { title: 'A Work', year: '미확인', startDate: { year: 2024 } };
  const unknown = { title: 'Unknown Year', year: 'TBA', season_year: '' };
  const items = [unknown, old, newest, sameYearEarlier];

  assert.equal(adultCatalogItemYear(old), '2019', 'an empty primary year falls through to the available season year');
  assert.equal(adultCatalogItemYear(sameYearEarlier), '2024', 'an unparseable primary year falls through to a valid start date');
  assert.equal(adultCatalogItemYear(unknown), '', 'unparseable dates remain unknown');
  assert.equal(sortItems(items, 'year'), items, 'sorting retains the existing in-place list update contract');
  assert.deepEqual(items.map(item => item.title), ['A Work', 'Newer Work', 'Older Work', 'Unknown Year']);
  const scored = [{ title: 'Low Score', score: 7 }, { title: 'High Score', score: 9 }];
  assert.deepEqual(sortItems(scored, 'score').map(item => item.title), ['High Score', 'Low Score'], 'existing score order remains intact');
  assert.match(html, /<option value="year">연도순 · 최신작 먼저<\/option>/, 'the year sort is exposed in the Adult Catalog control');
  assert.match(html, /제목, 별칭, 공급원, 연도 또는 작품 ID/, 'the search control explains its expanded scope');
});

test('Adult Catalog reuses filtered and sorted results until data or display criteria change', () => {
  let filters = 0;
  let sorts = 0;
  const displayItems = extractFunction('adultCatalogDisplayItems', 'rememberAdultCatalogMetadataRetryItems', {
    normalizeSearchText: value => String(value || '').trim().toLowerCase(),
    filterAdultCatalogItems(items, query, normalize, selected) {
      filters++;
      return items.filter(item => (!query || normalize(item.title).includes(query)) &&
        (!selected.provider || item.provider === selected.provider));
    },
    sortAdultCatalogItems(items, sort) {
      sorts++;
      if (sort === 'title') items.sort((a, b) => a.title.localeCompare(b.title));
      return items;
    }
  });
  const catalog = { renderRevision: 3 };
  const sourceItems = [{ provider: 'reanime', title: 'Beta' }, { provider: 'miruro', title: 'Alpha' }];
  const filtersForDisplay = { provider: '', year: '', format: '', status: '' };
  const first = displayItems(catalog, sourceItems, '', filtersForDisplay, 'title');
  const stable = displayItems(catalog, sourceItems, '', filtersForDisplay, 'title');
  assert.equal(stable, first, 'unchanged rerenders reuse the same filtered and sorted array');
  assert.deepEqual(first.map(item => item.title), ['Alpha', 'Beta']);
  assert.equal(filters, 1);
  assert.equal(sorts, 1);

  const providerFiltered = displayItems(catalog, sourceItems, '', { ...filtersForDisplay, provider: 'reanime' }, 'title');
  assert.deepEqual(providerFiltered.map(item => item.title), ['Beta']);
  assert.equal(filters, 2, 'a filter change recomputes results');
  assert.equal(sorts, 2);

  catalog.renderRevision++;
  const changedData = displayItems(catalog, sourceItems, '', { ...filtersForDisplay, provider: 'reanime' }, 'title');
  assert.notEqual(changedData, providerFiltered, 'a catalog revision invalidates the display cache');
  assert.equal(filters, 3);
  assert.equal(sorts, 3);
});

test('Adult Catalog combines provider, year, format, and manual classification filters with search', () => {
  const normalize = value => String(value || '').normalize('NFKC').toLocaleLowerCase().replace(/\s+/g,' ').trim();
  const providers={reanime:'RE:Anime',miruro:'Miruro',animenosub:'Animenosub',ohli24:'Ohli24',linkkf:'Linkkf'};
  const adultCatalogItemYear=extractFunction('adultCatalogItemYear','adultCatalogItemFormat');
  const adultCatalogItemFormat=extractFunction('adultCatalogItemFormat','adultCatalogFacetOptions',{
    normalizeAdultCatalogText:normalize,normalizeSearchText:normalize
  });
  const adultCatalogFacetOptions=extractFunction('adultCatalogFacetOptions','filterAdultCatalogItems',{
    adultCatalogProviderLabels:providers,adultCatalogItemYear,adultCatalogItemFormat,
    normalizeAdultCatalogText:normalize,normalizeSearchText:normalize
  });
  const filterItems=extractAdultCatalogFilter('filterAdultCatalogItems','renderAdultCatalog',{
    titleOf:item=>item.title_korean||item.title,normalizeSearchText:normalize
  });
  const items=[
    {provider:'reanime',id:'show-manual',title:'Frieren season two',title_korean:'프리렌',year:2023,type:'TV',adultCatalogManual:true},
    {provider:'reanime',id:'show-auto',title:'Frieren season one',title_korean:'프리렌',year:2022,type:'TV'},
    {provider:'miruro',id:'movie-auto',title:'Frieren movie',title_korean:'프리렌',year:2023,type:'Movie'}
  ];
  const facets=adultCatalogFacetOptions(items);
  assert.deepEqual(JSON.parse(JSON.stringify(facets.providers)),[
    {value:'miruro',label:'Miruro'},{value:'reanime',label:'RE:Anime'}
  ]);
  assert.deepEqual(JSON.parse(JSON.stringify(facets.years)),['2023','2022']);
  assert.deepEqual(JSON.parse(JSON.stringify(facets.formats)),[
    {value:'movie',label:'Movie'},{value:'tv',label:'TV'}
  ]);
  assert.deepEqual(filterItems(items,'프리렌',normalize,{
    provider:'reanime',year:'2023',format:'tv',status:'manual'
  }).map(work=>work.id),['show-manual'],'all selected filters are combined with the text query');
  assert.deepEqual(filterItems(items,'',normalize,{provider:'reanime',status:'automatic'}).map(work=>work.id),['show-auto']);
  assert.equal(filterItems(items,'',normalize,{}),items,'no active filter keeps the source collection and does no search normalization');
  assert.match(html,/id="adultCatalogClearFilters"[^>]*disabled>필터 초기화/);
  assert.match(html,/id="adultCatalogStatusFilter"/);
  assert.match(html,/id="adultCatalogFilterSummary"[^>]*aria-live="polite"/);
});

test('Adult Catalog keeps a selected facet while its loaded options update and exposes mobile layout controls', () => {
  const controls=new Map();
  for(const id of ['adultCatalogProviderFilter','adultCatalogYearFilter','adultCatalogFormatFilter','adultCatalogStatusFilter']){
    controls.set(id,{value:'',dataset:{},children:[],replaceChildren(...children){this.children=children;}});
  }
  const renderOptions=extractFunction('renderAdultCatalogFilterOptions','sortAdultCatalogItems',{
    $:selector=>controls.get(selector.slice(1))||null,
    document:{createElement:name=>({tagName:name,value:'',textContent:''})}
  });
  renderOptions({providers:[{value:'reanime',label:'RE:Anime'}],years:['2023'],formats:[{value:'tv',label:'TV'}]},
    {provider:'reanime',year:'2023',format:'tv',status:'manual'});
  assert.deepEqual([...controls.values()].map(control=>control.value),['reanime','2023','tv','manual']);
  const previousProviderOptions=controls.get('adultCatalogProviderFilter').children;
  renderOptions({providers:[{value:'reanime',label:'RE:Anime'},{value:'miruro',label:'Miruro'}],years:['2024','2023'],formats:[{value:'tv',label:'TV'}]},
    {provider:'reanime',year:'2023',format:'tv',status:'manual'});
  assert.equal(controls.get('adultCatalogProviderFilter').value,'reanime');
  assert.notEqual(controls.get('adultCatalogProviderFilter').children,previousProviderOptions,
    'new source metadata refreshes available choices without clearing the current facet');
  assert.match(app,/adultCatalogClearFilters'\)\.onclick=\(\)=>/);
  assert.ok(app.includes("for(const id of ['adultCatalogProviderFilter','adultCatalogYearFilter','adultCatalogFormatFilter','adultCatalogStatusFilter'])$('#'+id).onchange=renderAdultCatalog;"));
  const css=readFileSync(path.join(__dirname,'..','src','adult-catalog.css'),'utf8');
  assert.match(css,/@media\(max-width:700px\)/);
  assert.match(css,/@media\(max-width:430px\)/);
  assert.match(html,/<div class="adult-catalog-primary-controls">[\s\S]*id="adultCatalogSearch"[\s\S]*id="adultCatalogSort"/);
  assert.match(html,/<fieldset class="adult-catalog-facet-fields"><legend>분류 조건<\/legend>[\s\S]*id="adultCatalogProviderFilter"[\s\S]*id="adultCatalogStatusFilter"/);
});

test('Adult Catalog active-filter chips identify each condition and allow one condition to be cleared at a time', () => {
  const entries=extractFunction('adultCatalogActiveFilterEntries','renderAdultCatalogActiveFilters');
  assert.deepEqual(JSON.parse(JSON.stringify(entries('frieren',{provider:'reanime',year:'2023',format:'tv',status:'manual'},
    {query:'Frieren',provider:'RE:Anime',year:'2023',format:'TV',status:'직접 지정'}))),[
    {key:'query',controlId:'adultCatalogSearch',label:'검색: Frieren'},
    {key:'provider',controlId:'adultCatalogProviderFilter',label:'공급원: RE:Anime'},
    {key:'year',controlId:'adultCatalogYearFilter',label:'연도: 2023'},
    {key:'format',controlId:'adultCatalogFormatFilter',label:'형식: TV'},
    {key:'status',controlId:'adultCatalogStatusFilter',label:'분류: 직접 지정'}
  ]);
  assert.match(html,/id="adultCatalogActiveFilters"[^>]*aria-label="적용 중인 검색 조건"[^>]*hidden/);
  assert.match(app,/button\.setAttribute\('aria-label',`검색 조건 해제: \$\{entry\.label\}`\)/);
  assert.match(app,/if\(control\)control\.value='';\s*adultCatalog\.displayPage=0;\s*renderAdultCatalog\(\);/);
  assert.match(app,/const restoreFocus=document\.activeElement===button/);
  assert.match(app,/nextChip\|\|/);
  assert.match(app,/focusEntry\?\.controlId\|\|entry\.controlId/);
  assert.match(app,/\.focus\?\.\(\)/);
  const css=readFileSync(path.join(__dirname,'..','src','adult-catalog.css'),'utf8');
  assert.match(css,/\.adult-catalog-active-filters\{display:flex;flex-wrap:wrap/);
  assert.match(css,/\.adult-catalog-filter-chip:focus-visible/);
});

test('Adult Catalog reuses stable filter chips before clearing one condition and resetting paging', () => {
  const controls=new Map([
    ['adultCatalogSearch',{value:'Frieren'}],
    ['adultCatalogProviderFilter',{value:'reanime',selectedOptions:[{textContent:'RE:Anime'}]}],
    ['adultCatalogYearFilter',{value:'2023',selectedOptions:[{textContent:'2023'}]}],
    ['adultCatalogFormatFilter',{value:'tv',selectedOptions:[{textContent:'TV'}]}],
    ['adultCatalogStatusFilter',{value:'manual',selectedOptions:[{textContent:'직접 지정'}]}]
  ]);
  const container={hidden:true,dataset:{},children:[],replaceChildren(...children){this.children=children;}};
  const buttons=[];
  const document={activeElement:null,createElement(tag){
    const button={tag,attributes:{},handlers:{},dataset:{},setAttribute(name,value){this.attributes[name]=value;},
      focus(){document.activeElement=this;},
      addEventListener(name,handler){this.handlers[name]=handler;}};
    buttons.push(button);
    return button;
  }};
  const catalog={displayPage:4};
  let renders=0;
  let render;
  const activeEntries=extractFunction('adultCatalogActiveFilterEntries','renderAdultCatalogActiveFilters');
  render=extractFunction('renderAdultCatalogActiveFilters','renderAdultCatalogFilterOptions',{
    adultCatalogActiveFilterEntries:activeEntries,
    adultCatalog:catalog,
    $:selector=>selector==='#adultCatalogActiveFilters'?container:controls.get(selector.slice(1))||null,
    document,
    renderAdultCatalog(){renders++;render('frieren',{provider:controls.get('adultCatalogProviderFilter').value,year:controls.get('adultCatalogYearFilter').value,
      format:controls.get('adultCatalogFormatFilter').value,status:controls.get('adultCatalogStatusFilter').value});}
  });

  render('frieren',{provider:'reanime',year:'2023',format:'tv',status:'manual'});
  assert.equal(container.hidden,false);
  assert.equal(container.children.length,5);
  const yearChip=container.children.find(button=>button.textContent==='연도: 2023 ×');
  const initialChildren=container.children.slice();
  assert.ok(yearChip);
  assert.equal(yearChip.attributes['aria-label'],'검색 조건 해제: 연도: 2023');
  assert.equal(yearChip.title,'이 검색 조건만 해제합니다.');
  render('frieren',{provider:'reanime',year:'2023',format:'tv',status:'manual'});
  assert.deepEqual(container.children,initialChildren,
    'a metadata-only catalog render keeps the existing active chips and keyboard focus target');
  assert.equal(buttons.length,5,'stable active-filter state does not recreate chip elements');
  controls.get('adultCatalogYearFilter').value='2024';
  controls.get('adultCatalogYearFilter').selectedOptions=[{textContent:'2024'}];
  render('frieren',{provider:'reanime',year:'2024',format:'tv',status:'manual'});
  const updatedYearChip=container.children.find(button=>button.textContent==='연도: 2024 ×');
  assert.ok(updatedYearChip);
  assert.notEqual(updatedYearChip,yearChip,'a changed facet creates the updated accessible chip');
  assert.equal(updatedYearChip.attributes['aria-label'],'검색 조건 해제: 연도: 2024');
  document.activeElement=updatedYearChip;
  updatedYearChip.handlers.click();
  assert.equal(controls.get('adultCatalogYearFilter').value,'');
  assert.equal(controls.get('adultCatalogProviderFilter').value,'reanime');
  assert.equal(controls.get('adultCatalogFormatFilter').value,'tv');
  assert.equal(controls.get('adultCatalogStatusFilter').value,'manual');
  assert.equal(controls.get('adultCatalogSearch').value,'Frieren');
  assert.equal(catalog.displayPage,0);
  assert.equal(renders,1);
  assert.equal(document.activeElement.dataset.filterKey,'format',
    'keyboard removal focuses the adjacent active condition instead of dropping focus');
});

test('Adult Catalog search and management controls form one responsive query panel above the result grid', () => {
  const start=html.indexOf('<section id="adultCatalogQueryPanel"');
  const end=html.indexOf('</section>',start);
  assert.ok(start>=0&&end>start,'the catalog query panel is present and bounded');
  const retryQueue=html.indexOf('<details id="adultCatalogRetryQueue"');
  const manualDecisions=html.indexOf('<details id="adultCatalogManualDecisions"');
  assert.ok(start<retryQueue&&start<manualDecisions,
    'primary search and filter controls precede the secondary metadata and manual-management panels');
  const panel=html.slice(start,end);
  const controls=['adultCatalogSearch','adultCatalogSort','adultCatalogProviderFilter','adultCatalogYearFilter','adultCatalogFormatFilter','adultCatalogStatusFilter'];
  assert.ok(panel.includes('id="adultCatalogQueryTitle">작품 찾기</h2>'));
  assert.ok(panel.includes('id="adultCatalogFilterSummary"'));
  assert.ok(panel.includes('id="adultCatalogActiveFilters"'));
  assert.ok(!panel.includes('id="adultCatalogGrid"'),'the control panel stays separate from result cards');
  let last=-1;
  for(const id of controls){
    const next=panel.indexOf(`id="${id}"`);
    assert.ok(next>last,`${id} remains in the intended primary-to-secondary order`);
    last=next;
  }
  const css=readFileSync(path.join(__dirname,'..','src','adult-catalog.css'),'utf8');
  assert.match(css,/#adultCatalogView \.adult-catalog-query-panel\{[^}]*border-radius:14px/);
  assert.match(css,/#adultCatalogView \.catalog-filter-fields\{[^}]*grid-template-columns:minmax\(0,1fr\)/);
  assert.match(css,/#adultCatalogView \.adult-catalog-primary-controls\{[^}]*grid-template-columns:minmax\(0,1\.65fr\) minmax\(170px,1fr\)/);
  assert.match(css,/#adultCatalogView \.adult-catalog-facet-fields\{[^}]*grid-template-columns:repeat\(4,minmax\(0,1fr\)\)/);
  assert.match(css,/@media\(max-width:700px\)\{\s*#adultCatalogView \.adult-catalog-query-panel/);
  assert.match(css,/@media\(max-width:700px\)\{[\s\S]*#adultCatalogView \.adult-catalog-facet-fields\{grid-template-columns:repeat\(2,minmax\(0,1fr\)\)/);
  assert.match(css,/@media\(max-width:430px\)\{\s*#adultCatalogView \.adult-catalog-primary-controls\{grid-template-columns:minmax\(0,1fr\)\}\s*#adultCatalogView \.adult-catalog-facet-fields\{grid-template-columns:minmax\(0,1fr\)\}/);
});

test('retry queue visible-page selection toggles without clearing selections on other pages', () => {
  const toggleVisible = extractFunction('toggleAdultCatalogRetryVisibleSelection', 'toggleAdultCatalogRetryFilteredSelection');
  const catalog = {
    metadataRetryItems: new Map([['page-a', {}], ['page-b', {}], ['other-page', {}]]),
    metadataRetryVisibleKeys: new Set(['page-a', 'page-b', 'stale-key']),
    metadataRetryFilteredKeys: new Set(['page-a', 'page-b']),
    metadataRetrySelection: new Set(['other-page', 'page-a']),
    metadataRetrying: false, metadataRetryPage: 0, metadataRetryPageCount: 2, metadataRetryMatchCount: 3
  };
  const ids = ['adultCatalogRetrySelectionCount', 'adultCatalogMetadataRetrySelected', 'adultCatalogRetryIncludeSelected',
    'adultCatalogRetryExcludeSelected', 'adultCatalogRetryClearSelection',
    'adultCatalogRetrySelectVisible', 'adultCatalogRetrySelectFiltered', 'adultCatalogRetryPrevious', 'adultCatalogRetryNext', 'adultCatalogRetryPaging',
    'adultCatalogRetryQueueSummary', 'adultCatalogRetryPageStatus'];
  const elements = new Map(ids.map(id => [id, { attributes: {}, setAttribute(name, value) { this.attributes[name] = value; } }]));
  const updateControls = extractFunction('updateAdultCatalogRetrySelectionControls', 'toggleAdultCatalogRetryVisibleSelection', {
    adultCatalog: catalog, $: selector => elements.get(selector.slice(1)) || null
  });

  assert.equal(toggleVisible(catalog), true, 'a partial page selection is completed');
  assert.deepEqual([...catalog.metadataRetrySelection].sort(), ['other-page', 'page-a', 'page-b']);
  updateControls();
  assert.equal(elements.get('adultCatalogRetrySelectVisible').textContent, '현재 페이지 선택 해제');
  assert.equal(elements.get('adultCatalogRetrySelectVisible').attributes['aria-pressed'], 'true');
  assert.equal(elements.get('adultCatalogRetryIncludeSelected').disabled,false,'bulk direct inclusion is available for selected entries');
  assert.equal(elements.get('adultCatalogRetryExcludeSelected').disabled,false,'bulk direct exclusion is available for selected entries');
  assert.equal(toggleVisible(catalog), false, 'a fully selected visible page can be deselected');
  assert.deepEqual([...catalog.metadataRetrySelection], ['other-page'],
    'selection on a different page is retained');
  updateControls();
  assert.equal(elements.get('adultCatalogRetrySelectVisible').textContent, '현재 페이지 선택');
  assert.equal(elements.get('adultCatalogRetrySelectVisible').attributes['aria-pressed'], 'false');
  catalog.metadataRetrySelection.clear();
  updateControls();
  assert.equal(elements.get('adultCatalogRetryIncludeSelected').disabled,true,'bulk direct inclusion requires selected entries');
  assert.equal(elements.get('adultCatalogRetryExcludeSelected').disabled,true,'bulk direct exclusion requires selected entries');
  catalog.metadataRetryVisibleKeys = new Set(['stale-key']);
  assert.equal(toggleVisible(catalog), null, 'stale visible keys do not create a selection action');
  const html = readFileSync(path.join(__dirname, '..', 'src', 'index.html'), 'utf8');
  assert.match(html, /id="adultCatalogRetrySelectVisible"[^>]*aria-pressed="false"/,
    'the visible-page selection control exposes its initial toggle state');
});

test('retry queue selects only the filtered search results and preserves outside selections', () => {
  const toggleFiltered = extractFunction('toggleAdultCatalogRetryFilteredSelection', 'renderAdultCatalogRetryQueue');
  const catalog = {
    metadataRetryItems: new Map([['match-a', {}], ['match-b', {}], ['other-search', {}]]),
    metadataRetryFilteredKeys: new Set(['match-a', 'match-b', 'removed-entry']),
    metadataRetryVisibleKeys: new Set(['match-a']),
    metadataRetrySelection: new Set(['other-search', 'match-a']),
    metadataRetrying: false, metadataRetryPage: 0, metadataRetryPageCount: 1, metadataRetryMatchCount: 2
  };
  const elements = new Map(['adultCatalogRetrySelectionCount', 'adultCatalogMetadataRetrySelected', 'adultCatalogRetryIncludeSelected',
    'adultCatalogRetryExcludeSelected', 'adultCatalogRetryClearSelection',
    'adultCatalogRetrySelectVisible', 'adultCatalogRetrySelectFiltered', 'adultCatalogRetryPrevious', 'adultCatalogRetryNext',
    'adultCatalogRetryPaging', 'adultCatalogRetryQueueSummary', 'adultCatalogRetryPageStatus']
    .map(id => [id, { attributes: {}, setAttribute(name, value) { this.attributes[name] = value; } }]));
  const updateControls = extractFunction('updateAdultCatalogRetrySelectionControls', 'toggleAdultCatalogRetryVisibleSelection', {
    adultCatalog: catalog, $: selector => elements.get(selector.slice(1)) || null
  });

  assert.equal(toggleFiltered(catalog), true, 'a partially selected filter is completed');
  assert.deepEqual([...catalog.metadataRetrySelection].sort(), ['match-a', 'match-b', 'other-search']);
  updateControls();
  assert.equal(elements.get('adultCatalogRetrySelectFiltered').textContent, '검색 결과 전체 선택 해제');
  assert.equal(elements.get('adultCatalogRetrySelectFiltered').attributes['aria-pressed'], 'true');
  assert.equal(toggleFiltered(catalog), false, 'a fully selected filtered result can be deselected');
  assert.deepEqual([...catalog.metadataRetrySelection], ['other-search'], 'items outside the filter remain selected');
  catalog.metadataRetryFilteredKeys = new Set(['removed-entry']);
  assert.equal(toggleFiltered(catalog), null, 'removed queue entries are ignored');

  const html = readFileSync(path.join(__dirname, '..', 'src', 'index.html'), 'utf8');
  assert.match(html, /id="adultCatalogRetrySelectFiltered"[^>]*aria-pressed="false"/,
    'the search-result selection control exposes its initial toggle state');
  assert.match(html,/id="adultCatalogRetryIncludeSelected"/);
  assert.match(html,/선택 항목 야애니로 직접 지정/,'the queue offers a clearly labeled bulk manual inclusion action');
  assert.match(html,/id="adultCatalogRetryExcludeSelected"/);
  assert.match(html,/선택 항목 일반 작품으로 직접 제외/,'the queue offers a clearly labeled bulk manual exclusion action');
  assert.match(app,/\$\('#adultCatalogRetryIncludeSelected'\)\.onclick=\(\)=>applySelectedAdultCatalogRetryDecision\('include'\)/);
  assert.match(app,/\$\('#adultCatalogRetryExcludeSelected'\)\.onclick=\(\)=>applySelectedAdultCatalogRetryDecision\('exclude'\)/);
});

test('adult catalog filter matches native and original titles retained in catalogue snapshots', () => {
  const normalize = value => String(value || '').normalize('NFKC').toLocaleLowerCase().replace(/\s+/g, ' ').trim();
  const filterItems = extractAdultCatalogFilter('filterAdultCatalogItems', 'renderAdultCatalog', {
    titleOf: item => item.title,
    normalizeSearchText: normalize,
    normalizeAdultCatalogText: normalize
  });
  const items = [
    { id: 'native-title-only', title: 'Local display title', title_native: '葬送のフリーレン' },
    { id: 'original-title-only', title: '다른 표시 제목', title_original: 'Sousou no Frieren' },
    { id: 'japanese-title-only', title: '다른 표시 제목', title_japanese: '日本語表示題名' },
    { id: 'english-title-only', title: '다른 표시 제목', title_english: 'English translation' },
    { id: 'alias-only', title: '다른 표시 제목', synonyms: ['공식 별칭', 'Short Alias'] }
  ];

  assert.deepEqual(filterItems(items, '葬送のフリーレン').map(item => item.id), ['native-title-only']);
  assert.deepEqual(filterItems(items, 'sousou no frieren').map(item => item.id), ['original-title-only']);
  assert.deepEqual(filterItems(items, '日本語表示題名').map(item => item.id), ['japanese-title-only']);
  assert.deepEqual(filterItems(items, 'english translation').map(item => item.id), ['english-title-only']);
  assert.deepEqual(filterItems(items, 'short alias').map(item => item.id), ['alias-only']);
});

test('adult catalog title normalization is reused until source title data changes', () => {
  let normalizeCalls = 0;
  const normalize = value => { normalizeCalls++; return String(value || '').normalize('NFKC').toLocaleLowerCase().trim(); };
  const filterItems = extractAdultCatalogFilter('filterAdultCatalogItems', 'renderAdultCatalog', {
    titleOf: value => value.title_korean || value.title,
    normalizeSearchText: normalize
  });
  const work = { title: 'Original Display', title_korean: '한국어 표시', title_original: 'Original Work', synonyms: ['First Alias'] };

  assert.deepEqual(filterItems([work], 'first', normalize), [work]);
  const initialNormalizationCount = normalizeCalls;
  assert.ok(initialNormalizationCount > 0);
  assert.deepEqual(filterItems([work], 'original', normalize), [work]);
  assert.equal(normalizeCalls, initialNormalizationCount,
    'changing the query reuses normalized title data for an unchanged catalogue item');

  work.title_original = 'Replacement Original';
  work.synonyms.push('Second Alias');
  assert.deepEqual(filterItems([work], 'replacement original', normalize), [work]);
  assert.deepEqual(filterItems([work], 'second alias', normalize), [work]);
  assert.deepEqual(filterItems([work], 'first alias', normalize), [work]);
  assert.ok(normalizeCalls > initialNormalizationCount,
    'in-place title and synonym changes invalidate the cached search terms');

  const alternateNormalizer = value => String(value || '').toLocaleUpperCase();
  assert.deepEqual(filterItems([work], 'SECOND ALIAS', alternateNormalizer), [work],
    'changing normalizer identity rebuilds normalized terms');
});

test('adult catalog cached title fields invalidate independently without rebuilding query snapshots', () => {
  let normalizeCalls = 0;
  const normalize = value => { normalizeCalls++; return String(value || '').toLocaleLowerCase(); };
  const filterItems = extractAdultCatalogFilter('filterAdultCatalogItems', 'renderAdultCatalog', {
    titleOf: value => value.title_korean || value.title,
    normalizeSearchText: normalize
  });
  const work = { title: 'Display', title_english: 'English', title_japanese: 'Japanese',
    title_native: 'Native', title_original: 'Original', romaji: 'Romaji', synonyms: ['Alias'] };

  assert.deepEqual(filterItems([work], 'display', normalize), [work]);
  const initialNormalizeCalls = normalizeCalls;
  assert.deepEqual(filterItems([work], 'english', normalize), [work]);
  assert.equal(normalizeCalls, initialNormalizeCalls, 'unchanged cached title fields are not normalized again');

  for (const [field, value, query] of [
    ['title', 'Changed display', 'changed display'],
    ['title_english', 'Changed English', 'changed english'],
    ['title_japanese', 'Changed Japanese', 'changed japanese'],
    ['title_native', 'Changed Native', 'changed native'],
    ['title_original', 'Changed Original', 'changed original'],
    ['romaji', 'Changed Romaji', 'changed romaji']
  ]) {
    work[field] = value;
    assert.deepEqual(filterItems([work], query, normalize), [work], `${field} changes invalidate the cached terms`);
  }
  work.synonyms[0] = 'Changed alias';
  assert.deepEqual(filterItems([work], 'changed alias', normalize), [work], 'in-place alias edits invalidate cached terms');
});

test('adult catalog manual inclusion preserves sanitized title aliases and work identity after settings reload', { skip: runtimeAsar && !runtimeHasManualTitleSnapshot ? 'candidate ASAR predates manual title snapshot support' : false }, () => {
  const identity = identityFunction();
  const snapshot = extractFunction('adultCatalogSnapshot', 'normalizeAdultCatalogMetadataRecord', {
    adultCatalogIdentity: identity,
    adultCatalogSnapshotUrl: () => ''
  });
  const overrideKey = 'dinoAdultCatalogOverrides';
  const read = extractFunction('readAdultCatalogOverrides', 'writeAdultCatalogOverride', {
    adultCatalogOverrideKey: overrideKey,
    adultCatalogIdentity: identity,
    adultCatalogSnapshot: snapshot
  });
  const write = extractFunction('writeAdultCatalogOverride', 'writeAdultCatalogOverridesBatch', {
    adultCatalogOverrideKey: overrideKey,
    adultCatalogIdentity: identity,
    adultCatalogSnapshot: snapshot,
    readAdultCatalogOverrides: read
  });
  const longAlias = '장'.repeat(300);
  const variants = item({
    title: '로컬 표시 제목', title_native: '日本語ネイティブ題名', title_japanese: '日本語表示題名',
    title_original: 'Original romanized title', title_english: 'English translation',
    romaji: 'Romaji lookup title',
    synonyms: ['공식 별칭', ' 공식 별칭 ', '저장 검색 별칭', '저장\u0000 검색 별칭', 42, null, {}, '', longAlias,
      ...Array.from({ length: 18 }, (_, index) => `추가 별칭 ${index + 1}`)]
  });
  const values = new Map();
  const storage = { get: (key, fallback) => values.has(key) ? values.get(key) : fallback, set: (key, value) => values.set(key, value) };

  assert.equal(write(storage, variants.mal_id, 'include', variants), true);
  const workB = item({ id: 'series-88', mal_id: 'reanime:series-88', title: '다른 작품', synonyms: ['다른 작품 별칭'] });
  assert.equal(write(storage, workB.mal_id, 'exclude', workB), true);
  const workC = item({ id: 'series-99', mal_id: 'reanime:series-99', title: '세 번째 작품', synonyms: ['세 번째 별칭'] });
  assert.equal(write(storage, workC.mal_id, 'include', workC), true);
  const persisted = JSON.parse(JSON.stringify(values.get(overrideKey)));
  const restartedValues = new Map([[overrideKey, persisted]]);
  const restartedStorage = { get: (key, fallback) => restartedValues.has(key) ? restartedValues.get(key) : fallback,
    set: (key, value) => restartedValues.set(key, value) };
  const overrides = read(restartedStorage);
  const reloaded = overrides.get(variants.mal_id);
  const excluded = overrides.get(workB.mal_id);
  const otherIncluded = overrides.get(workC.mal_id);
  assert.equal(reloaded.action, 'include');
  assert.equal(excluded.action, 'exclude');
  assert.equal(excluded.item.title, workB.title, 'manual exclusions retain a sanitized title for management after reload');
  assert.deepEqual(JSON.parse(JSON.stringify(excluded.item.synonyms)), ['다른 작품 별칭']);
  assert.equal(otherIncluded.action, 'include');
  for (const field of ['title_native', 'title_japanese', 'title_original', 'title_english', 'romaji']) {
    assert.equal(reloaded.item[field], variants[field], `${field} survives settings reload`);
  }
  const savedAliases = JSON.parse(JSON.stringify(reloaded.item.synonyms));
  assert.equal(savedAliases[0], '공식 별칭');
  assert.equal(savedAliases.filter(alias => alias === '공식 별칭').length, 1, 'trimmed duplicate aliases collapse');
  assert.equal(savedAliases.filter(alias => alias === '저장 검색 별칭').length, 1, 'control-character-normalized duplicate aliases collapse');
  assert.equal(savedAliases.includes('저장 검색 별칭'), true);
  assert.equal(savedAliases.some(alias => typeof alias !== 'string' || /[\x00-\x1f\x7f]/.test(alias)), false,
    'invalid values and control characters do not survive snapshot storage');
  assert.equal(savedAliases.find(alias => alias.startsWith('장')).length, 240, 'long aliases are length-bounded');
  assert.equal(savedAliases.length, 16, 'alias count is bounded after sanitization and de-duplication');
  assert.deepEqual(JSON.parse(JSON.stringify(otherIncluded.item.synonyms)), ['세 번째 별칭']);
  assert.equal(otherIncluded.item.mal_id, workC.mal_id, 'another included work retains only its own title identity');

  const normalize = value => String(value || '').normalize('NFKC').toLocaleLowerCase().replace(/\s+/g, ' ').trim();
  const filterItems = extractAdultCatalogFilter('filterAdultCatalogItems', 'renderAdultCatalog', {
    titleOf: value => value.title_korean || value.title,
    normalizeSearchText: normalize
  });
  assert.deepEqual(filterItems([reloaded.item, otherIncluded.item], normalize('저장 검색 별칭'), normalize).map(value => value.mal_id),
    [variants.mal_id], 'saved aliases remain searchable after settings reload without leaking across works');
  assert.equal(write(restartedStorage, variants.mal_id, 'include', workB), false,
    'mismatched provider identity cannot overwrite another work snapshot');
});

test('adult catalog secondary titles stay distinct and are available for the rendered title context', { skip: runtimeAsar && !runtimeHasManualTitleSnapshot ? 'candidate ASAR predates manual title snapshot support' : false }, () => {
  const titleDetails = extractFunction('adultCatalogTitleDetails', 'updateAdultCatalogCardTitleDetails', {
    titleOf: value => value.title_korean || value.title
  });
  const variants = {
    title_korean: '공식 한국어 번역', title_native: '日本語ネイティブ題名',
    title_japanese: '日本語表示題名', title_original: 'Original romanized title',
    title_english: 'English translation', romaji: 'Romaji lookup title'
  };
  assert.deepEqual(JSON.parse(JSON.stringify(titleDetails(variants))), [
    { label: '원어', value: '日本語ネイティブ題名' },
    { label: '일본어', value: '日本語表示題名' },
    { label: '원제', value: 'Original romanized title' },
    { label: '영어', value: 'English translation' },
    { label: '로마자', value: 'Romaji lookup title' }
  ]);
  assert.deepEqual(JSON.parse(JSON.stringify(titleDetails({ title_korean: '한국어', title_native: '한국어', title_original: '  한국어  ' }))), []);
});

function retryStateHelpers() {
  const identity = identityFunction();
  const codes = new Set(['HTTP_REQUEST_FAILED','HTTP_429','NETWORK_TIMEOUT','NETWORK_ERROR','DNS_LOOKUP_FAILED',
    'TLS_CERTIFICATE_ERROR','TLS_HANDSHAKE_FAILED','PROXY_CONNECTION_FAILED','NETWORK_CONNECTION_FAILED','GRAPHQL_ERROR',
    'RESPONSE_FORMAT_ERROR','REQUEST_INPUT_INVALID','IDENTITY_UNRESOLVED','IDENTITY_AMBIGUOUS',
    'IDENTITY_CONFLICT','IDENTITY_LOOKUP_DEFERRED','METADATA_NOT_REGISTERED','NO_EXPLICIT_HENTAI_EVIDENCE','METADATA_INCOMPLETE']);
  const snapshot = extractFunction('adultCatalogMetadataRetrySnapshot', 'sanitizeAdultCatalogMetadataDiagnostics', {
    adultCatalogIdentity: identity
  });
  const sanitize = extractFunction('sanitizeAdultCatalogMetadataDiagnostics', 'persistAdultCatalogMetadataRetryState', {
    ADULT_CATALOG_METADATA_DIAGNOSTIC_CODES: codes
  });
  const persist = extractFunction('persistAdultCatalogMetadataRetryState', 'hydrateAdultCatalogMetadataRetryQueue', {
    adultCatalogMetadataRetrySnapshot: snapshot,
    sanitizeAdultCatalogMetadataDiagnostics: sanitize,
    adultCatalogMetadataRetryQueueKey: 'dinoAdultCatalogMetadataRetryQueue',
    ADULT_CATALOG_METADATA_RETRY_MAX: 1500
  });
  const hydrate = extractFunction('hydrateAdultCatalogMetadataRetryQueue', 'toggleLibrary', {
    adultCatalogMetadataRetrySnapshot: snapshot,
    adultCatalogIdentity: identity,
    sanitizeAdultCatalogMetadataDiagnostics: sanitize,
    persistAdultCatalogMetadataRetryState: persist,
    adultCatalogMetadataRetryQueueKey: 'dinoAdultCatalogMetadataRetryQueue',
    readAdultCatalogOverrides: () => new Map(),
    ADULT_CATALOG_METADATA_RETRY_MAX: 1500,
    ADULT_CATALOG_METADATA_RETRY_TTL: 90 * 24 * 60 * 60 * 1000
  });
  return { snapshot, sanitize, persist, hydrate };
}

function retryStateCatalog() {
  return { metadataRetryItems: new Map(), metadataRetrySavedAt: new Map(), metadataRetryDiagnostics: [],
    metadataRetryQueueLoaded: false, metadataRetryPersistenceFailed: false, metadataRetryOmittedCount: 0,
    metadataRetryExpiredCount: 0, metadataUnavailable: false };
}

test('adult metadata retry work and sanitized request-limit status survive app restart', () => {
  const { snapshot, persist, hydrate } = retryStateHelpers();
  const now = 2_000_000_000_000;
  const first = retryStateCatalog();
  const sensitive = item({
    title: '작품 제목',
    title_english: 'English title',
    title_japanese: '日本語表示題名',
    title_native: '日本語ネイティブ題名',
    title_original: 'Original romanized title',
    romaji: 'Romaji lookup title',
    synonyms: ['Alias A', '別名 B'],
    url: 'https://reanime.to/anime/series-77?token=do-not-save',
    images: { webp: { large_image_url: 'https://private.invalid/secret' } },
    privateResponseBody: 'do-not-save'
  });
  first.metadataRetryItems.set(sensitive.mal_id, snapshot(sensitive));
  first.metadataRetrySavedAt.set(sensitive.mal_id, now - 1000);
  first.metadataRetryDiagnostics = [{ code: 'HTTP_429', phase: 'request', count: 3, httpStatus: 429,
    message: 'private response must not be persisted', url: 'https://private.invalid/?token=secret' }];

  const values = new Map();
  const storage = { get: (key, fallback) => values.has(key) ? values.get(key) : fallback, set: (key, value) => values.set(key, value) };
  assert.equal(persist({ storage, catalog: first, now }), true);
  const encoded = JSON.stringify(values.get('dinoAdultCatalogMetadataRetryQueue'));
  assert.doesNotMatch(encoded, /privateResponseBody|private\.invalid|do-not-save|token=secret|private response/);

  const restored = retryStateCatalog();
  hydrate({ storage, catalog: restored, now });
  assert.equal(restored.metadataRetryItems.size, 1);
  assert.equal(restored.metadataRetryItems.get('reanime:series-77').title, '작품 제목');
  assert.equal(restored.metadataRetryItems.get('reanime:series-77').season, 'FALL 2021');
  assert.equal(restored.metadataRetryItems.get('reanime:series-77').title_english, 'English title');
  assert.equal(restored.metadataRetryItems.get('reanime:series-77').title_japanese, '日本語表示題名');
  assert.equal(restored.metadataRetryItems.get('reanime:series-77').title_native, '日本語ネイティブ題名');
  assert.equal(restored.metadataRetryItems.get('reanime:series-77').title_original, 'Original romanized title');
  assert.equal(restored.metadataRetryItems.get('reanime:series-77').romaji, 'Romaji lookup title');
  assert.deepEqual(JSON.parse(JSON.stringify(restored.metadataRetryItems.get('reanime:series-77').synonyms)), ['Alias A', '別名 B']);
  assert.equal(restored.metadataRetrySavedAt.get('reanime:series-77'), now - 1000);
  assert.equal(restored.metadataUnavailable, true);
  assert.deepEqual(JSON.parse(JSON.stringify(restored.metadataRetryDiagnostics)), [{ code: 'HTTP_429', phase: 'request', count: 3, httpStatus: 429 }]);
});

test('adult metadata retry state rejects stale and mismatched work while surfacing lost queue entries', () => {
  const { hydrate } = retryStateHelpers();
  const now = 2_000_000_000_000;
  const values = new Map([['dinoAdultCatalogMetadataRetryQueue', {
    version: 1, savedAt: now, omittedCount: 4, entries: [
      { workKey: 'reanime:expired', savedAt: now - 91 * 24 * 60 * 60 * 1000, item: item({ id: 'expired', mal_id: 'reanime:expired' }) },
      { workKey: 'reanime:other', savedAt: now, item: item({ id: 'actual', mal_id: 'reanime:actual' }) }
    ], diagnostics: [{ code: 'HTTP_429', phase: 'request', httpStatus: 429 }, { code: 'UNSAFE_PRIVATE', message: 'ignored' }]
  }]]);
  const storage = { get: (key, fallback) => values.get(key) ?? fallback, set: (key, value) => values.set(key, value) };
  const catalog = retryStateCatalog();
  hydrate({ storage, catalog, now });
  assert.equal(catalog.metadataRetryItems.size, 0);
  assert.equal(catalog.metadataRetryExpiredCount, 1);
  assert.equal(catalog.metadataRetryOmittedCount, 4);
  assert.deepEqual(JSON.parse(JSON.stringify(catalog.metadataRetryDiagnostics)), [{ code: 'HTTP_429', phase: 'request', httpStatus: 429 }]);
  assert.equal(values.get('dinoAdultCatalogMetadataRetryQueue').entries.length, 0,
    'expired entries are removed from persistent state without clearing the visible omission count');
});

test('adult metadata retry persistence failure is visible and keeps in-memory work', () => {
  const { snapshot, persist } = retryStateHelpers();
  const catalog = retryStateCatalog();
  catalog.metadataRetryItems.set('reanime:series-77', snapshot(item()));
  const ok = persist({ storage: { set() { throw new Error('quota') } }, catalog, now: 2_000_000_000_000 });
  assert.equal(ok, false);
  assert.equal(catalog.metadataRetryPersistenceFailed, true);
  assert.equal(catalog.metadataRetryItems.size, 1);
});

test('retry queue storage is bounded without dropping live work and reports entries omitted after restart', () => {
  const { snapshot, persist, hydrate } = retryStateHelpers();
  const now = 2_000_000_000_000;
  const catalog = retryStateCatalog();
  for (let index = 0; index < 1501; index++) {
    const work = item({ id: `series-${index}`, mal_id: `reanime:series-${index}` });
    catalog.metadataRetryItems.set(work.mal_id, snapshot(work));
    catalog.metadataRetrySavedAt.set(work.mal_id, now);
  }
  const values = new Map();
  const storage = { get: (key, fallback) => values.has(key) ? values.get(key) : fallback, set: (key, value) => values.set(key, value) };
  assert.equal(persist({ storage, catalog, now }), true);
  assert.equal(catalog.metadataRetryItems.size, 1501, 'the current session retains all retryable work');
  assert.equal(values.get('dinoAdultCatalogMetadataRetryQueue').entries.length, 1500);
  assert.equal(values.get('dinoAdultCatalogMetadataRetryQueue').omittedCount, 1);

  const restored = retryStateCatalog();
  hydrate({ storage, catalog: restored, now });
  assert.equal(restored.metadataRetryItems.size, 1500);
  assert.equal(restored.metadataRetryOmittedCount, 1);
  assert.equal(restored.metadataRetryOmittedUnrestored, true);
  restored.metadataRetryItems.clear();
  restored.metadataRetrySavedAt.clear();
  persist({ storage, catalog: restored, now });
  assert.equal(values.get('dinoAdultCatalogMetadataRetryQueue').omittedCount, 1,
    'a later retry cannot falsely claim that omitted entries were recovered');
});

test('AniList adapter queries page-scoped numeric work IDs and emits explicit Hentai evidence', async () => {
  let received;
  const result = await lookupAdultCatalogMetadata([
    item(), item({ id: 'duplicate', mal_id: 'reanime:duplicate', title: 'Example English Title', anilistId: 101, malId: 201 }),
    item({ provider: 'miruro', id: '77', mal_id: 'miruro:77' }),
    item({ id: 'already-tagged', mal_id: 'reanime:already-tagged', genres: [{ name: ' Hentai ' }] })
  ], async (query, variables, options) => {
    received = { query, variables, options };
    return {
      media0: { id: 100, idMal: 200, seasonYear: 2021, startDate: { year: 2020 }, format: 'TV', season: 'FALL',
        title: { romaji: 'Example Japanese Title', english: 'Example English Title', native: '日本語題名' },
        synonyms: ['Example Alias'], genres: ['Hentai'], isAdult: false },
      media1: { id: 101, idMal: 201, seasonYear: 2021, format: 'TV', season: 'FALL',
        title: { romaji: 'Example Japanese Title', english: 'Example English Title' }, synonyms: [], genres: ['Hentai'] }
    };
  });

  assert.equal(result.available, true);
  assert.equal(result.requested, 2);
  assert.equal(received.variables.media0Id, 100);
  assert.equal(received.variables.media1Id, 101);
  assert.match(received.query, /Media\(id: \$media0Id, type: ANIME\)/);
  assert.doesNotMatch(received.query, /isAdult/);
  assert.deepEqual(received.options, {
    maxWait: 8000, maxAttempts: 1, rejectGraphqlErrors: true, rejectHttpNotFound: true
  });
  assert.equal(result.records.length, 2);
  assert.equal(result.records[0].source, 'AniList GraphQL');
  assert.deepEqual(result.records[0].titles, ['Example Japanese Title', 'Example English Title', '日本語題名', 'Example Alias']);

  const identity = identityFunction();
  const classify = extractFunction('classifyAdultCatalogItem', 'adultCatalogMetadataNeedsLookup', { adultCatalogIdentity: identity });
  const classified = classify(item(), { verifiedMetadata: result.records });
  assert.equal(classified.status, 'CONFIRMED_HENTAI');
  assert.equal(classified.evidence[0].source, 'AniList GraphQL');
});

test('ID based AniList results must echo the requested and linked identifiers before revalidation or classification', async () => {
  const source = item();
  const response = overrides => ({
    media0: { id: 100, idMal: 200, seasonYear: 2021, format: 'TV', season: 'FALL',
      title: { romaji: 'Example Japanese Title', english: 'Example English Title' },
      synonyms: [], genres: ['Hentai'], ...overrides }
  });
  for (const mismatch of [response({ id: 101 }), response({ idMal: 201 })]) {
    const result = await lookupAdultCatalogMetadata([source], async () => mismatch);
    assert.equal(result.available, true);
    assert.deepEqual(result.records, [], 'a mismatched external identifier cannot confirm a work');
    assert.deepEqual(result.diagnostics, [{ code: 'IDENTITY_CONFLICT', count: 1 }]);
    assert.deepEqual(result.revalidated, { anilistIds: [], malIds: [], sourceWorkKeys: [] },
      'conflicting identity data must not invalidate previously verified cache entries');
  }

  const valid = await lookupAdultCatalogMetadata([source], async () => response({}));
  assert.equal(valid.records.length, 1);
  assert.deepEqual(valid.revalidated, { anilistIds: [100], malIds: [200], sourceWorkKeys: [] });

  const incomplete = await lookupAdultCatalogMetadata([source], async () => response({ genres: undefined }));
  assert.equal(incomplete.records.length, 0);
  assert.deepEqual(incomplete.diagnostics,[{code:'METADATA_INCOMPLETE',count:1}]);
  assert.deepEqual(incomplete.revalidated,{anilistIds:[],malIds:[],sourceWorkKeys:[]},
    'an identity-matching response with missing classification fields must not invalidate a previously verified cache record');
});

test('AniList classification accepts the same alternate source-year fields as the Adult Catalog', () => {
  const adultCatalogIdentity=identityFunction();
  const classify=extractFunction('classifyAdultCatalogItem', 'adultCatalogMetadataNeedsLookup', {
    adultCatalogIdentity
  });
  const verifiedMetadata=[{
    source:'AniList GraphQL',status:'CONFIRMED_HENTAI',anilistId:100,malId:200,year:2021,
    format:'TV',season:'FALL',titles:['Example Series'],
    evidence:{field:'genres',value:'hentai'}
  }];
  const yearFields=[{season_year:2021},{seasonYear:2021},{startDate:{year:2021}}];
  for(const [index,yearField] of yearFields.entries()){
    const source={provider:'reanime',id:`alternate-year-${index}`,mal_id:`reanime:alternate-year-${index}`,
      title:'Example Series',type:'TV',season:'FALL 2021',anilistId:100,malId:200,...yearField};
    assert.equal(classify(source,{verifiedMetadata}).status,'CONFIRMED_HENTAI',
      `source year variant ${Object.keys(yearField)[0]} should not cause a false identity mismatch`);
  }
});

test('AniList classification rejects conflicting years but accepts an exact strong-ID title when year metadata is absent', () => {
  const adultCatalogIdentity=identityFunction();
  const classify=extractFunction('classifyAdultCatalogItem', 'adultCatalogMetadataNeedsLookup', { adultCatalogIdentity });
  const verifiedMetadata=[{
    source:'AniList GraphQL',status:'CONFIRMED_HENTAI',anilistId:100,malId:200,year:2021,
    format:'TV',season:'FALL',titles:['Example Series'],evidence:{field:'genres',value:'hentai'}
  }];
  const identifiedWithoutYear={provider:'reanime',id:'no-year',mal_id:'reanime:no-year',title:'Example Series',type:'TV',
    anilistId:100,malId:200,year:null,season_year:null,seasonYear:null,startDate:{year:null}};
  const strongIdResult=classify(identifiedWithoutYear,{verifiedMetadata});
  assert.equal(strongIdResult.status,'CONFIRMED_HENTAI',
    'an exact title and echoed external ID can identify the work without a source year');
  assert.equal(strongIdResult.evidence[0].basis,'id-title');

  const conflict=classify({...identifiedWithoutYear,year:2021,season_year:2022},{verifiedMetadata});
  assert.equal(conflict.status,'REVIEW_REQUIRED','conflicting source year fields are not silently resolved by field order');
  assert.equal(conflict.conflict,true);
  assert.equal(conflict.evidence[0].yearConflict,true);

  const wrongYear=classify({...identifiedWithoutYear,year:2022},{verifiedMetadata});
  assert.equal(wrongYear.status,'REVIEW_REQUIRED','a stable ID does not erase a concrete year disagreement');
  assert.equal(wrongYear.evidence[0].yearMismatch,true);

  const malformed=classify({...identifiedWithoutYear,year:'not a year'},{verifiedMetadata});
  assert.equal(malformed.status,'REVIEW_REQUIRED','malformed source year metadata remains uncertain');

  const mixedMalformed=classify({...identifiedWithoutYear,year:2021,season_year:'not a year'},{verifiedMetadata});
  assert.equal(mixedMalformed.status,'REVIEW_REQUIRED','a valid year does not hide a conflicting malformed year field');
  assert.equal(mixedMalformed.evidence[0].yearMismatch,true);

  const manual=classify({...identifiedWithoutYear,year:2021,seasonYear:2022},{verifiedMetadata,
    manual:{workKey:'reanime:no-year',action:'exclude'}});
  assert.equal(manual.status,'NOT_HENTAI','the user decision still takes priority over automatic ambiguity');
});

test('items without external IDs use bounded exact title, year, and format lookup', async () => {
  const source = item({ id: 'unmapped-ova', mal_id: 'reanime:unmapped-ova', title: 'Verified Original Title',
    title_english: 'Verified English Alias', title_japanese: 'Verified Native Title', romaji: 'Verified Original Title',
    anilistId: null, malId: null, year: 2021, type: 'OVA' });
  const requests = catalogQueries([source]);
  assert.equal(requests.valid, true);
  assert.equal(requests.requests.length, 2);
  assert.ok(requests.requests.every(request => request.kind === 'search'));
  assert.ok(requests.requests.every(request => request.identities[0].workKey === source.mal_id));
  assert.ok(requests.requests.length <= 2);
  const built = buildQuery(requests.requests);
  assert.match(built.query, /Page\(perPage: 5\) \{ pageInfo \{ hasNextPage \} media\(search: \$search0Title, type: ANIME\)/);
  assert.equal(Object.keys(built.variables).length, 2);

  const media = { id: 700, idMal: 800, seasonYear: 2021, format: 'OVA', season: 'FALL',
    title: { romaji: 'Verified Original Title', english: 'Verified English Alias', native: 'Verified Native Title' },
    synonyms: [], genres: ['Hentai'] };
  const result = await lookupAdultCatalogMetadata([source], async () => ({
    search0: searchPage([media]), search1: searchPage([media])
  }));

  assert.equal(result.available, true);
  assert.equal(result.records.length, 1);
  assert.equal(result.records[0].matchMethod, 'exact-title-year-format');
  assert.deepEqual(result.records[0].sourceMatch, {
    provider: 'reanime', id: 'unmapped-ova', workKey: 'reanime:unmapped-ova',
    title: 'Verified Original Title', year: 2021, format: 'OVA', season: 'FALL'
  });

  const identity = identityFunction();
  const classify = extractFunction('classifyAdultCatalogItem', 'adultCatalogMetadataNeedsLookup', { adultCatalogIdentity: identity });
  assert.equal(classify(source, { verifiedMetadata: result.records }).status, 'CONFIRMED_HENTAI');
  assert.equal(classify({ ...source, id: 'other-source', mal_id: 'reanime:other-source' }, { verifiedMetadata: result.records }).status, 'UNKNOWN');
});

test('normalized duplicate title variants do not consume the bounded lookup slot needed by the original title', async () => {
  const source = item({
    id: 'normalized-title-duplicate', mal_id: 'reanime:normalized-title-duplicate',
    title: 'Example Exact Title', title_english: ' example   exact title ',
    title_japanese: '原作の日本語題名', title_native: '原作の日本語題名',
    title_original: '', romaji: '', anilistId: null, malId: null, year: 2021, type: 'TV', season: 'FALL 2021'
  });
  const queries = catalogQueries([source]).requests;
  assert.deepEqual(queries.map(request => request.title), ['Example Exact Title', '原作の日本語題名'],
    'normalization removes duplicate variants before applying the existing two-title request bound');
  const media = { id: 710, idMal: 810, seasonYear: 2021, format: 'TV', season: 'FALL',
    title: { native: '原作の日本語題名' }, synonyms: [], genres: ['Drama'] };
  const result = await lookupAdultCatalogMetadata([source], async () => ({
    search0: searchPage([]), search1: searchPage([media])
  }));
  assert.equal(result.records.length, 1, 'the original-title hit remains eligible for exact identity matching');
  assert.equal(result.records[0].sourceMatch.title, '原作の日本語題名');
});

test('a provider-supplied exact synonym can fill an unused bounded lookup slot', async () => {
  const source = item({
    id: 'provider-synonym-only', mal_id: 'reanime:provider-synonym-only',
    title: '표시용 제목', title_english: '', title_japanese: '', romaji: '', title_native: '', title_original: '',
    synonyms: ['공급원 원제 별칭', '두 번째 별칭'], anilistId: null, malId: null,
    year: 2021, type: 'OVA', season: 'FALL 2021'
  });
  const queries = catalogQueries([source]).requests;
  assert.deepEqual(queries.map(request => request.title), ['표시용 제목', '공급원 원제 별칭'],
    'only the first bounded provider synonym is considered after distinct title fields');
  const media = { id: 711, idMal: 811, seasonYear: 2021, format: 'OVA', season: 'FALL',
    title: { romaji: '공급원 원제 별칭' }, synonyms: [], genres: ['Drama'] };
  const result = await lookupAdultCatalogMetadata([source], async () => ({
    search0: searchPage([]), search1: searchPage([media])
  }));
  assert.equal(result.records.length, 1);
  assert.equal(result.records[0].sourceMatch.title, '공급원 원제 별칭');
  assert.equal(result.records[0].status, 'NOT_HENTAI', 'the existing explicit-genre rule remains unchanged');
});

test('title lookup rejects wrong year, format, season, near titles, and ambiguous AniList matches', async () => {
  const source = item({ id: 'unmapped-title', mal_id: 'reanime:unmapped-title', title: 'Exact Catalog Title',
    title_english: '', title_japanese: '', romaji: '', synonyms: [], anilistId: null, malId: null, year: 2021, type: 'TV', season: 'FALL 2021' });
  const candidate = overrides => ({ id: 900, idMal: 901, seasonYear: 2021, format: 'TV', season: 'FALL',
    title: { romaji: 'Exact Catalog Title' }, synonyms: [], genres: ['Hentai'], ...overrides });
  const lookup = async (media, hasNextPage = false) => lookupAdultCatalogMetadata([source], async () => ({
    search0: searchPage(Array.isArray(media) ? media : [media], hasNextPage)
  }));

  for (const wrong of [
    candidate({ seasonYear: 2020 }),
    candidate({ format: 'MOVIE' }),
    candidate({ season: 'SPRING' }),
    candidate({ season: null }),
    candidate({ title: { romaji: 'Exact Catalog Title Season 2' } }),
    [candidate({}), candidate({ id: 902, idMal: 903 })]
  ]) {
    const result = await lookup(wrong);
    assert.equal(result.available, true);
    assert.deepEqual(result.records, []);
  }

  const adultOnly = await lookup(candidate({ genres: ['Ecchi'], isAdult: true }));
  assert.deepEqual(adultOnly.records.map(record=>record.status), ['NOT_HENTAI'],
    'an exact match with complete non-Hentai genres is cached as a negative, not inferred from the adult flag');
  const classify=extractFunction('classifyAdultCatalogItem','adultCatalogMetadataNeedsLookup',{
    adultCatalogIdentity:identityFunction()
  });
  assert.equal(classify(source,{verifiedMetadata:adultOnly.records}).status,'NOT_HENTAI',
    'an exact source-title match keeps the negative outcome without loosening the Hentai criterion');
  const incompleteMetadata=await lookup(candidate({genres:undefined}));
  assert.deepEqual(incompleteMetadata.revalidated.sourceWorkKeys,[],
    'a title match without a complete genre list cannot invalidate a prior source-bound record');
  const partialSearch = await lookup(candidate({}), true);
  assert.equal(partialSearch.available, true);
  assert.deepEqual(partialSearch.records, []);
  assert.deepEqual(partialSearch.revalidated.sourceWorkKeys, []);
  const duplicateSources = await lookupAdultCatalogMetadata([
    source, { ...source, id: 'same-work-other-slug', mal_id: 'reanime:same-work-other-slug' }
  ], async () => { throw new Error('duplicate identity must be skipped without querying'); });
  assert.deepEqual(duplicateSources, {
    available: true, requested: 0, records: [], diagnostics: [{ code: 'IDENTITY_AMBIGUOUS', count: 2 }],
    revalidated: { anilistIds: [], malIds: [], sourceWorkKeys: [] }
  });
});

test('shared exact aliases across distinct source identities stay unresolved before AniList lookup', async () => {
  const source = (id, title) => item({
    id, mal_id: `reanime:${id}`, title, title_english: title,
    title_japanese: '共有された原題', romaji: '', title_native: '', title_original: '', synonyms: [],
    anilistId: null, malId: null
  });
  const result = await lookupAdultCatalogMetadata([
    source('alias-one', 'First Display Title'),
    source('alias-two', 'Second Display Title')
  ], async () => { throw new Error('ambiguous shared aliases must not issue AniList requests'); });
  assert.deepEqual(result, {
    available: true, requested: 0, records: [], diagnostics: [{ code: 'IDENTITY_AMBIGUOUS', count: 2 }],
    revalidated: { anilistIds: [], malIds: [], sourceWorkKeys: [] }
  });
});

test('large ID pages preserve verified batches and retry only failed or unattempted source work', async () => {
  const items=Array.from({length:36},(_,index)=>item({id:`batch-${index}`,mal_id:`reanime:batch-${index}`,
    title:`Batch title ${index}`,title_english:'',title_japanese:'',anilistId:10_000+index,malId:null,year:2021,type:'TV'}));
  const batchSizes=[];
  const result=await lookupAdultCatalogMetadata(items,async(query,variables)=>{
    const keys=Object.keys(variables);
    batchSizes.push(keys.length);
    assert.ok(keys.length<=MAX_REQUESTS_PER_QUERY);
    return Object.fromEntries(keys.map((key,index)=>[
      `media${index}`,{id:variables[key],idMal:null,seasonYear:2021,format:'TV',season:'FALL',
        title:{romaji:`Batch title ${Number(variables[key])-10_000}`},synonyms:[],genres:['Hentai']}
    ]));
  });
  assert.equal(result.available,true);
  assert.equal(result.requested,36);
  assert.deepEqual(batchSizes,[12,12,12]);
  assert.equal(result.records.length,36);

  let failedBatchCalls=0;
  const partial=await lookupAdultCatalogMetadata(items.slice(0,13),async(_query,variables)=>{
    failedBatchCalls++;
    if(failedBatchCalls===2)throw Object.assign(new Error('rate limited'),{status:429});
    return Object.fromEntries(Object.keys(variables).map((key,index)=>[
      `media${index}`,{id:variables[key],seasonYear:2021,format:'TV',title:{romaji:`Batch title ${Number(variables[key])-10_000}`},genres:['Hentai']}
    ]));
  });
  assert.equal(failedBatchCalls,2);
  assert.equal(partial.available,true,'a failed later batch does not invalidate verified earlier responses');
  assert.equal(partial.records.length,12);
  assert.equal(partial.records[0].anilistId,10_000);
  assert.equal(partial.records.at(-1).anilistId,10_011);
  assert.deepEqual(partial.retryWorkKeys,[items[12].mal_id]);
  assert.equal(partial.revalidated.anilistIds.length,12);
  assert.deepEqual(partial.diagnostics,[{
    code:'HTTP_429',count:1,requested:13,phase:'request',httpStatus:429
  }]);
});

test('adult rating, Ecchi, missing genres, unsafe identifiers, and overlarge pages never confirm Hentai', async () => {
  let calls = 0;
  const query = async () => {
    calls++;
    return {
      media0: { id: 100, idMal: 200, seasonYear: 2021, title: { romaji: 'Example Japanese Title' }, genres: ['Ecchi'], isAdult: true },
      media1: { id: 101, idMal: 201, seasonYear: 2021, title: { romaji: 'Another Title' }, genres: [], isAdult: true },
      search0: searchPage([]), search1: searchPage([])
    };
  };
  const nonHentai = await lookupAdultCatalogMetadata([
    item({ anilistId: 100, malId: 200 }),
    item({ id: 'numeric-mal', mal_id: 'reanime:numeric-mal', anilistId: null, malId: 201 }),
    item({ id: 'not-safe', mal_id: 'reanime:not-safe', anilistId: '1 OR 1=1', malId: null })
  ], query);
  assert.equal(nonHentai.available, true);
  assert.deepEqual(nonHentai.records.map(record => record.status), ['NOT_HENTAI', 'NOT_HENTAI'],
    'complete exact-ID genre responses persist as explicit negative evidence without treating adult rating or Ecchi as Hentai');
  assert.equal(nonHentai.records.every(record => record.evidence.value === 'no-explicit-hentai-genre'), true);
  assert.equal(calls, 1);

  const unavailable = await lookupAdultCatalogMetadata(Array(37).fill(item()), query);
  assert.deepEqual(unavailable, {
    available: false, requested: 0, records: [],
    diagnostics: [{ code: 'REQUEST_INPUT_INVALID', count: 1, requested: 0, phase: 'input' }]
  });
  assert.equal(calls, 1);
});

test('AniList failures retain a sanitized diagnostic category and never become confirmed results', async () => {
  const sensitiveError = Object.assign(new Error('token=secret https://graphql.anilist.co/private response body'), {
    code: 'rate-limit', status: 429
  });
  const logged = [];
  const result = await lookupAdultCatalogMetadata([item()], async () => { throw sensitiveError; }, {
    onDiagnostic: entry => logged.push(entry)
  });
  assert.equal(result.available, false);
  assert.equal(result.records.length, 0);
  assert.equal(result.requested, 1);
  assert.equal(Object.hasOwn(result, 'revalidated'), false);
  assert.deepEqual(result.diagnostics, [{
    code: 'HTTP_429', count: 1, requested: 1, phase: 'request', httpStatus: 429
  }]);
  assert.deepEqual(logged, result.diagnostics);
  assert.doesNotMatch(JSON.stringify({ result, logged }), /secret|graphql\.anilist\.co|response body/);
});

test('AniList transport, GraphQL, timeout, and parse errors are classified without copying their text', async () => {
  const dnsFailure = new TypeError('fetch failed with a private request URL');
  dnsFailure.cause = Object.assign(new Error('getaddrinfo ENOTFOUND secret.example'), { code: 'ENOTFOUND' });
  const tlsFailure = new TypeError('fetch failed with certificate details');
  tlsFailure.cause = new AggregateError([
    Object.assign(new Error('private certificate path'), { code: 'CERT_HAS_EXPIRED' })
  ], 'private TLS text');
  const proxyFailure = new TypeError('proxy URL contains private credentials');
  proxyFailure.cause = Object.assign(new Error('private tunnel data'), { code: 'ERR_PROXY_CONNECTION_FAILED' });
  const connectionFailure = new TypeError('fetch failed with private host');
  connectionFailure.cause = Object.assign(new Error('socket private address'), { code: 'ECONNRESET' });
  const cases = [
    { error: Object.assign(new Error('server response https://private.example/a?key=x'), { code: 'http', status: 503 }), code: 'HTTP_REQUEST_FAILED', httpStatus: 503 },
    { error: Object.assign(new Error('too many requests'), { code: 'rate-limit', status: 429 }), code: 'HTTP_429', httpStatus: 429 },
    { error: Object.assign(new Error('request timed out secret'), { code: 'timeout' }), code: 'NETWORK_TIMEOUT' },
    { error: Object.assign(new Error('AniList GraphQL details with private payload'), { code: 'graphql' }), code: 'GRAPHQL_ERROR' },
    { error: Object.assign(new SyntaxError('Unexpected token in private response'), { code: 'ERR_BODY_PARSE_FAILURE' }), code: 'RESPONSE_FORMAT_ERROR' },
    { error: Object.assign(new Error('invalid JSON private payload'), { code: 'response' }), code: 'RESPONSE_FORMAT_ERROR' },
    { error: dnsFailure, code: 'DNS_LOOKUP_FAILED' },
    { error: tlsFailure, code: 'TLS_CERTIFICATE_ERROR' },
    { error: proxyFailure, code: 'PROXY_CONNECTION_FAILED' },
    { error: connectionFailure, code: 'NETWORK_CONNECTION_FAILED' },
    { error: new Error('socket unavailable https://private.example/token=secret'), code: 'NETWORK_ERROR' }
  ];
  for (const expected of cases) {
    let calls = 0;
    const result = await lookupAdultCatalogMetadata([item()], async () => {
      calls++;
      throw expected.error;
    });
    assert.equal(calls, 1, 'one metadata query attempt per explicit action');
    assert.equal(result.available, false);
    assert.equal(result.diagnostics[0].code, expected.code);
    if (expected.httpStatus) assert.equal(result.diagnostics[0].httpStatus, expected.httpStatus);
    assert.doesNotMatch(JSON.stringify(result), /private|secret|payload|graphql\.anilist\.co/);
  }
});

test('nested transport diagnostics are bounded, cycle-safe, and never expose raw causes', async () => {
  const cyclic = Object.assign(new Error('private outer message'), { code: 'ERR_NETWORK' });
  cyclic.cause = cyclic;
  const result = await lookupAdultCatalogMetadata([item()], async () => { throw cyclic; });
  assert.equal(result.diagnostics[0].code, 'NETWORK_ERROR');
  assert.doesNotMatch(JSON.stringify(result), /private|ERR_NETWORK/);
});

test('compound transport failures use stable privacy-safe category precedence', async () => {
  const privateText = 'https://user:password@secret.example/path?token=private';
  const transport = code => Object.assign(new Error(privateText), { code });
  const compound = new AggregateError([
    transport('ENOTFOUND'),
    transport('CERT_HAS_EXPIRED'),
    transport('ECONNRESET'),
    transport('ERR_PROXY_CONNECTION_FAILED')
  ], privateText);
  const mixed = await lookupAdultCatalogMetadata([item()], async () => { throw compound; });
  assert.equal(mixed.diagnostics[0].code, 'PROXY_CONNECTION_FAILED',
    'proxy transport codes take precedence over TLS, DNS, and socket codes');
  assert.doesNotMatch(JSON.stringify(mixed), /user:password|secret\.example|token=private/);

  const rateLimit = Object.assign(new Error(privateText), { code: 'HTTP_429', status: 429 });
  rateLimit.cause = compound;
  const limited = await lookupAdultCatalogMetadata([item()], async () => { throw rateLimit; });
  assert.equal(limited.diagnostics[0].code, 'HTTP_429',
    'an explicit rate limit takes precedence over nested transport failures');
  assert.equal(limited.diagnostics[0].httpStatus, 429);
  assert.doesNotMatch(JSON.stringify(limited), /user:password|secret\.example|token=private/);
});

test('GraphQL response errors, malformed shape, missing metadata, and failed identity stay distinct', async () => {
  const graphql = await lookupAdultCatalogMetadata([item()], async () => ({
    errors: [{ message: 'private GraphQL payload' }]
  }));
  assert.deepEqual(graphql.diagnostics, [{ code: 'GRAPHQL_ERROR', count: 1, requested: 1, phase: 'response' }]);

  const malformed = await lookupAdultCatalogMetadata([item()], async () => ({ other: null }));
  assert.deepEqual(malformed.diagnostics, [{ code: 'RESPONSE_FORMAT_ERROR', count: 1, requested: 1, phase: 'response' }]);

  const malformedArray = await lookupAdultCatalogMetadata([item()], async () => ({ media0: [] }));
  assert.deepEqual(malformedArray.diagnostics, [{ code: 'RESPONSE_FORMAT_ERROR', count: 1, requested: 1, phase: 'response' }]);

  const missing = await lookupAdultCatalogMetadata([item()], async () => ({ media0: null }));
  assert.deepEqual(missing.diagnostics, [{ code: 'METADATA_NOT_REGISTERED', count: 1 }]);

  const unresolved = await lookupAdultCatalogMetadata([item({
    id: 'no-identity', mal_id: 'reanime:no-identity', anilistId: null, malId: null, year: null
  })], async () => { throw new Error('must not query without an exact identity'); });
  assert.deepEqual(unresolved.diagnostics, [{ code: 'IDENTITY_UNRESOLVED', count: 1 }]);
});

test('official patched AniList client bounds metadata retries and exposes GraphQL failures', {
  skip: !runtimeAsar
}, async () => {
  const source = readRuntimeFile('electron/anilist-client.cjs');
  const module = { exports: {} };
  new Function('module', 'exports', source)(module, module.exports);
  let calls = 0;
  const client = module.exports.createAnilistClient({
    interval: 0,
    fetch: async () => {
      calls++;
      return {
        ok: false, status: 429,
        headers: { get: name => name === 'retry-after' ? '60' : null },
        body: { cancel: async () => {} }
      };
    }
  });
  const options = { cache: false, maxWait: 50, maxAttempts: 1, rejectGraphqlErrors: true, rejectHttpNotFound: true };
  await assert.rejects(client('query { Media(id: 1) { id } }', {}, options), error => error.status === 429);
  assert.equal(calls, 1, '429 is not retried inside a metadata lookup');
  await assert.rejects(client('query { Media(id: 1) { id } }', {}, options), error => error.status === 429);
  assert.equal(calls, 1, 'shared Retry-After cooldown rejects repeated clicks before another HTTP request');

  const graphqlClient = module.exports.createAnilistClient({
    interval: 0,
    fetch: async () => ({
      ok: true, status: 200,
      headers: { get: () => null },
      json: async () => ({ data: { media0: null }, errors: [{ message: 'private partial error' }] })
    })
  });
  await assert.rejects(
    graphqlClient('query { Media(id: 1) { id } }', {}, options),
    error => error.code === 'graphql'
  );
});

test('metadata records require exact Hentai genre plus stable identity, year, and title fields', async () => {
  const cases = [
    { genres: ['Ecchi'], isAdult: true },
    { genres: ['Hentai'], title: { romaji: 'Example Japanese Title' }, seasonYear: null },
    { genres: ['Hentai'], title: { romaji: '' }, seasonYear: 2021 },
    { genres: [' HENTAI '], title: { romaji: 'Example Japanese Title' }, seasonYear: 2021 }
  ];
  for (const [index, media] of cases.entries()) {
    const result = await lookupAdultCatalogMetadata([item()], async () => ({ media0: {
      id: 100, idMal: 200, seasonYear: 2021, title: { romaji: 'Example Japanese Title' }, ...media
    } }));
    if (index === 0) {
      assert.equal(result.records.length, 1);
      assert.equal(result.records[0].status, 'NOT_HENTAI');
    } else if (index === 3) {
      assert.equal(result.records.length, 1);
      assert.equal(result.records[0].status, 'CONFIRMED_HENTAI');
    } else {
      assert.equal(result.records.length, 0);
    }
  }

  for (const malformedGenres of [undefined, 'Ecchi', [null], ['']]) {
    const result = await lookupAdultCatalogMetadata([item()], async () => ({ media0: {
      id: 100, idMal: 200, seasonYear: 2021, title: { romaji: 'Example Japanese Title' },
      ...(malformedGenres === undefined ? {} : { genres: malformedGenres })
    } }));
    assert.deepEqual(result.records, [], 'missing or malformed genre data cannot become a negative record');
  }
});

test('verified negative AniList metadata survives cache reload and avoids repeat lookup', async () => {
  const work=item();
  const result=await lookupAdultCatalogMetadata([work],async()=>({media0:{
    id:100,idMal:200,seasonYear:2021,format:'TV',season:'FALL',
    title:{romaji:'Example Japanese Title',english:'Example English Title'},synonyms:['Example Alias'],genres:['Drama']
  }}));
  assert.equal(result.records.length,1);
  assert.equal(result.records[0].status,'NOT_HENTAI');

  const identity=identityFunction();
  const normalize=extractFunction('normalizeAdultCatalogMetadataRecord','adultCatalogMetadataKey');
  const metadataKey=extractFunction('adultCatalogMetadataKey','hydrateAdultCatalogMetadataCache');
  const cacheKey='dinoAdultCatalogVerifiedMetadata';
  const ttl=90*24*60*60*1000;
  const max=256;
  const hydrate=extractFunction('hydrateAdultCatalogMetadataCache','readAdultCatalogMetadata',{
    normalizeAdultCatalogMetadataRecord:normalize,adultCatalogMetadataKey:metadataKey,
    adultCatalogMetadataCacheKey:cacheKey,ADULT_CATALOG_METADATA_CACHE_MAX:max,ADULT_CATALOG_METADATA_CACHE_TTL:ttl
  });
  const cache=extractFunction('cacheAdultCatalogMetadata','readAdultCatalogOverrides',{
    normalizeAdultCatalogMetadataRecord:normalize,adultCatalogMetadataKey:metadataKey,
    hydrateAdultCatalogMetadataCache:hydrate,adultCatalogMetadataCacheKey:cacheKey,
    ADULT_CATALOG_METADATA_CACHE_MAX:max,ADULT_CATALOG_METADATA_CACHE_TTL:ttl
  });
  const classify=extractFunction('classifyAdultCatalogItem','adultCatalogMetadataNeedsLookup',{
    adultCatalogIdentity:identity
  });
  const needsLookup=extractFunction('adultCatalogMetadataNeedsLookup','updateAdultCatalogDecision',{
    adultCatalogIdentity:identity,classifyAdultCatalogItem:classify
  });
  const values=new Map();
  const storage={get:(key,fallback)=>values.has(key)?values.get(key):fallback,set:(key,value)=>values.set(key,value)};
  const firstCatalog={dynamicMetadata:new Map(),metadataCacheLoaded:false};
  const now=2_000_000_000_000;
  cache(result.records,{storage,catalog:firstCatalog,now,revalidated:result.revalidated});
  assert.equal(firstCatalog.dynamicMetadata.size,1);
  assert.equal(classify(work,{verifiedMetadata:[...firstCatalog.dynamicMetadata.values()]}).status,'NOT_HENTAI');

  const restartedCatalog={dynamicMetadata:new Map(),metadataCacheLoaded:false};
  hydrate({storage,catalog:restartedCatalog,now:now+1000});
  const restored=[...restartedCatalog.dynamicMetadata.values()].map(({cachedAt,...record})=>record);
  assert.equal(classify(work,{verifiedMetadata:restored}).status,'NOT_HENTAI');
  assert.equal(needsLookup(work,{verifiedMetadata:restored}),false,
    'a fresh verified negative result does not trigger another metadata request');
  const incomplete=await lookupAdultCatalogMetadata([work],async()=>({media0:{
    id:100,idMal:200,seasonYear:2021,format:'TV',season:'FALL',
    title:{romaji:'Example Japanese Title',english:'Example English Title'},synonyms:['Example Alias']
  }}));
  assert.deepEqual(incomplete.revalidated,{anilistIds:[],malIds:[],sourceWorkKeys:[]});
  cache(incomplete.records,{storage,catalog:restartedCatalog,now:now+1000,revalidated:incomplete.revalidated});
  assert.equal([...restartedCatalog.dynamicMetadata.values()][0]?.status,'NOT_HENTAI',
    'an incomplete recheck cannot erase the older verified negative result');
  assert.equal(needsLookup(work,{verifiedMetadata:[],manual:{workKey:work.mal_id,action:'exclude'}}),false,
    'an explicit user exclusion remains authoritative and does not trigger metadata lookup');
  assert.equal(needsLookup(work,{verifiedMetadata:[],manual:{workKey:work.mal_id,action:'include'}}),false,
    'an explicit user inclusion also remains authoritative while AniList automation is skipped');
  assert.equal(needsLookup({...work,title:'Unrelated title',title_english:'Other unrelated title',synonyms:[]},{verifiedMetadata:restored}),true,
    'cached metadata that no longer validates against the catalogue identity is looked up again');
  const expiredCatalog={dynamicMetadata:new Map(),metadataCacheLoaded:false};
  hydrate({storage,catalog:expiredCatalog,now:now+ttl+1});
  assert.equal(expiredCatalog.dynamicMetadata.size,0);
  assert.equal(needsLookup(work,{verifiedMetadata:[]}),true,
    'expired negative evidence is revalidated instead of treated as a permanent exclusion');
});

test('classification details distinguish dated cached evidence from packaged metadata and manual decisions', () => {
  const work=item();
  const record={source:'AniList GraphQL',status:'NOT_HENTAI',anilistId:100,malId:200,year:2021,format:'TV',season:'FALL',
    titles:['Example Japanese Title','Example English Title'],evidence:{field:'genres',value:'no-explicit-hentai-genre'},cachedAt:Date.UTC(2026,11,27)};
  const identity=identityFunction();
  const classify=extractFunction('classifyAdultCatalogItem','adultCatalogMetadataNeedsLookup',{adultCatalogIdentity:identity});
  const evidenceLabel=extractFunction('adultClassificationEvidenceLabel','adultClassificationPanelMarkup');
  const panelMarkup=extractFunction('adultClassificationPanelMarkup','bindAdultClassificationControls',{
    adultCatalogIdentity:identity,adultCatalogProviderLabels:{reanime:'RE:Anime'},escapeHtml:value=>String(value),
    adultClassificationLabel:extractFunction('adultClassificationLabel','adultClassificationEvidenceLabel'),
    adultClassificationEvidenceLabel:extractFunction('adultClassificationEvidenceLabel','adultClassificationPanelMarkup')
  });
  const cached=classify(work,{verifiedMetadata:[record]});
  assert.equal(cached.status,'NOT_HENTAI');
  assert.match(evidenceLabel(cached),/저장 확인 2026-12-27/);
  assert.match(evidenceLabel(cached),/일 전 확인|오늘 확인/);
  const html=panelMarkup(work,cached,null);
  assert.match(html,/data-adult-classification-evidence/);
  assert.match(html,/저장 확인 2026-12-27/);

  const packaged=classify(work,{verifiedMetadata:[{...record,cachedAt:undefined}]});
  assert.match(evidenceLabel(packaged),/확인 시각이 기록되지 않은 패키지 메타데이터/);

  const manual=classify(work,{verifiedMetadata:[record],manual:{workKey:work.mal_id,action:'exclude'}});
  assert.equal(manual.status,'NOT_HENTAI');
  assert.equal(evidenceLabel(manual),'사용자 직접 결정이 자동 분류보다 우선합니다.');
});

test('renderer metadata reads keep verified cache time for classification freshness details', () => {
  const cachedAt=Date.UTC(2026,11,27);
  const cacheRecord={source:'AniList GraphQL',status:'NOT_HENTAI',anilistId:100,malId:200,year:2021,format:'TV',season:'FALL',
    titles:['Example Japanese Title'],evidence:{field:'genres',value:'no-explicit-hentai-genre'},cachedAt};
  const read=extractFunction('readAdultCatalogMetadata','cacheAdultCatalogMetadata',{
    adultCatalog:{dynamicMetadata:new Map([['anilist:100',cacheRecord]])},
    hydrateAdultCatalogMetadataCache(){},
    $:()=>({textContent:'{"version":1,"records":[]}'})
  });
  assert.equal(read()[0].cachedAt,cachedAt,
    'the renderer can tell a stored verified record from metadata without a recorded verification time');
});

test('catalog page metadata requests omit fresh verified cache entries and manual decisions', async () => {
  const identity=identityFunction();
  const cachedItem=item();
  const cachedResponse=await lookupAdultCatalogMetadata([cachedItem],async()=>({media0:{
    id:100,idMal:200,seasonYear:2021,format:'TV',season:'FALL',
    title:{romaji:'Example Japanese Title',english:'Example English Title'},synonyms:['Example Alias'],genres:['Drama']
  }}));
  const verifiedMetadata=cachedResponse.records;
  const manualItem=item({id:'manual-work',mal_id:'reanime:manual-work',anilistId:300,malId:400});
  const manual={workKey:manualItem.mal_id,action:'exclude'};
  const unresolvedItem=item({id:'unresolved-work',mal_id:'reanime:unresolved-work',
    title:'Unresolved Work',title_english:'Unresolved Translation',anilistId:900,malId:901});
  const classify=extractFunction('classifyAdultCatalogItem','adultCatalogMetadataNeedsLookup',{
    adultCatalogIdentity:identity
  });
  const needsLookup=extractFunction('adultCatalogMetadataNeedsLookup','updateAdultCatalogDecision',{
    adultCatalogIdentity:identity,classifyAdultCatalogItem:classify
  });
  const catalog={loading:false,metadataRetrying:false,done:false,request:0,offset:0,started:false,error:false,
    metadataRetryItems:new Map(),metadataRetrySavedAt:new Map(),metadataDiagnostics:[],metadataRetryDiagnostics:[],
    metadataUnavailable:false,seen:new Set()};
  let received;
  const window={DinoPatchSettings:{get:()=>true},lilac:{
    providerCatalog:async()=>({data:[cachedItem,manualItem,unresolvedItem],done:true,total:3}),
    adultCatalogMetadata:async items=>{received=items;return {available:true,records:[],diagnostics:[],retryWorkKeys:[]}}
  }};
  const load=extractFunction('loadAdultCatalogPage','adultCatalogDisplayItems',{
    adultCatalog:catalog,window,store:{},renderAdultCatalog(){},hydrateAdultCatalogManualEntriesForPage(){},
    adultCatalogMetadataNeedsLookup:needsLookup,readAdultCatalogMetadata:()=>verifiedMetadata,
    readAdultCatalogOverrides:()=>new Map([[manual.workKey,manual]]),adultCatalogIdentity:identity,
    sanitizeAdultCatalogMetadataDiagnostics:entries=>Array.isArray(entries)?entries:[],
    cacheAdultCatalogMetadata(){},rememberAdultCatalogMetadataRetryItems(){},persistAdultCatalogMetadataRetryState(){},
    classifyAdultCatalogItems(){}
  });
  await load();
  assert.deepEqual(received.map(entry=>entry.mal_id),[unresolvedItem.mal_id],
    'only the unresolved page work crosses the renderer-to-main AniList lookup boundary');
  assert.equal(catalog.done,true);
  assert.equal(catalog.loading,false);
});

test('Patch 02 setting changes outside the catalog refresh or cancel the cached page for next entry', () => {
  const settingsStart=app.indexOf('const dinoSettingsRuntimeState=');
  const settingsEnd=app.indexOf('\nwindow.DinoPatchSettings?.subscribe?.(handleDinoSettingsChange);',settingsStart);
  const cancelStart=app.indexOf('function cancelAdultCatalogPage() {');
  const cancelEnd=app.indexOf('\n// verifiedMetadata must be supplied',cancelStart);
  assert.ok(settingsStart>=0&&settingsEnd>settingsStart&&cancelStart>=0&&cancelEnd>cancelStart);
  const source=`${app.slice(cancelStart,cancelEnd)}\n${app.slice(settingsStart,settingsEnd)}`;

  function runtime({enabled,loading=false,active=false}={}) {
    const catalog={loading,metadataRetrying:false,request:4,offset:36,done:true,started:true,seen:new Set(['old-page'])};
    let loads=0;
    const context=vm.createContext({
      adultCatalog:catalog,
      window:{DinoPatchSettings:{get:()=>enabled}},
      $:()=>({classList:{contains:()=>active}}),
      renderAdultCatalog(){},
      loadAdultCatalogPage(){loads++}
    });
    const handlers=vm.runInContext(`(()=>{${source}\nreturn {handle:handleDinoSettingsChange,state:dinoSettingsRuntimeState}})()`,context);
    return {catalog,handlers,get loads(){return loads}};
  }

  const enabledWhileHidden=runtime({enabled:false});
  enabledWhileHidden.handlers.handle({patch02:{autoMetadataLookup:true}});
  assert.equal(enabledWhileHidden.catalog.offset,0);
  assert.equal(enabledWhileHidden.catalog.started,false);
  assert.equal(enabledWhileHidden.catalog.done,false);
  assert.equal(enabledWhileHidden.catalog.seen.size,0);
  assert.equal(enabledWhileHidden.loads,0,'reloading waits until the Adult Catalog view is opened');

  const disabledWhileLoading=runtime({enabled:true,loading:true});
  disabledWhileLoading.handlers.handle({patch02:{autoMetadataLookup:false}});
  assert.equal(disabledWhileLoading.catalog.request,5,'the in-flight page becomes stale');
  assert.equal(disabledWhileLoading.catalog.loading,false);
  assert.equal(disabledWhileLoading.catalog.started,false);
  assert.equal(disabledWhileLoading.catalog.offset,0);
  assert.equal(disabledWhileLoading.loads,0,'a disabled setting does not start another page request');
});

test('bulk direct decisions persist safe snapshots once and reject an unsafe item without partial writes', () => {
  const origins={reanime:'https://reanime.to',miruro:'https://www.miruro.to',animenosub:'https://animenosub.to',ohli24:'https://www.ohli24.net',linkkf:'https://linkkf.app'};
  const labels={reanime:'RE:Anime',miruro:'Miruro',animenosub:'Animenosub',ohli24:'Ohli24',linkkf:'Linkkf'};
  const adultCatalogIdentity=identityFunction();
  const adultCatalogSnapshotUrl=extractFunction('adultCatalogSnapshotUrl','adultCatalogSnapshot',{URL,adultCatalogProviderOrigins:origins});
  const adultCatalogSnapshot=extractFunction('adultCatalogSnapshot','normalizeAdultCatalogMetadataRecord',{
    URL,adultCatalogIdentity,adultCatalogProviderOrigins:origins,adultCatalogSnapshotUrl
  });
  const retained={workKey:'linkkf:keep-existing',action:'exclude'};
  let stored={version:1,entries:[retained]},writes=0;
  const storage={get(_key,fallback){return stored??fallback},set(key,value){assert.equal(key,'dinoAdultCatalogOverrides');writes++;stored=value}};
  const read=extractFunction('readAdultCatalogOverrides','writeAdultCatalogOverride',{
    adultCatalogOverrideKey:'dinoAdultCatalogOverrides',adultCatalogSnapshot,adultCatalogIdentity,adultCatalogProviderLabels:labels
  });
  const batch=extractFunction('writeAdultCatalogOverridesBatch','cancelAdultCatalogPage',{
    adultCatalogOverrideKey:'dinoAdultCatalogOverrides',adultCatalogSnapshot,adultCatalogIdentity,readAdultCatalogOverrides:read
  });
  const first=item({id:'batch-first',mal_id:'reanime:batch-first',url:'https://reanime.to/anime/batch-first'});
  const second=item({id:'batch-second',mal_id:'reanime:batch-second',url:'https://reanime.to/anime/batch-second'});
  const result=batch(storage,[first,first,second],'include');
  assert.equal(result.ok,true);
  assert.equal(result.updated,2,'duplicate selected work keys are deduplicated');
  assert.equal(writes,1,'the entire selection is persisted in one write');
  assert.deepEqual(Array.from(stored.entries,entry=>entry.workKey),['linkkf:keep-existing','reanime:batch-first','reanime:batch-second']);
  assert.ok(stored.entries.slice(1).every(entry=>entry.action==='include'&&entry.item.mal_id===entry.workKey));

  const before=JSON.stringify(stored),beforeWrites=writes;
  const unsafe=item({provider:'ohli24',id:'missing-route',mal_id:'ohli24:missing-route'});
  const rejected=batch(storage,[first,unsafe],'exclude');
  assert.deepEqual(JSON.parse(JSON.stringify(rejected)),{ok:false,reason:'unsafe-source-route',updated:0},
    'an unsafe selected item blocks the complete batch');
  assert.equal(JSON.stringify(stored),before,'failed validation leaves every saved decision unchanged');
  assert.equal(writes,beforeWrites,'failed validation performs no storage write');
  const unavailable={get(){return stored},set(){throw new Error('storage unavailable')}};
  const failed=batch(unavailable,[first],'include');
  assert.deepEqual(JSON.parse(JSON.stringify(failed)),{ok:false,reason:'storage',updated:0},
    'a storage failure leaves the batch unapplied');
  assert.equal(JSON.stringify(stored),before,'storage failure keeps all prior decisions intact');
});

test('bulk direct decisions remove selected retries while preserving unselected work and user overrides', () => {
  const first=item({id:'retry-include-a',mal_id:'reanime:retry-include-a'});
  const second=item({id:'retry-include-b',mal_id:'reanime:retry-include-b'});
  const pending=item({id:'retry-pending',mal_id:'reanime:retry-pending'});
  let overrides=new Map([['linkkf:retained',{workKey:'linkkf:retained',action:'include'}]]),writes=0;
  const storage={set(key){assert.equal(key,'dinoAdultCatalogOverrides');writes++}};
  const catalog={metadataRetryItems:new Map([[first.mal_id,first],[second.mal_id,second],[pending.mal_id,pending]]),metadataRetrySavedAt:new Map([[first.mal_id,10],[second.mal_id,20],[pending.mal_id,30]]),metadataRetrySelection:new Set([first.mal_id,second.mal_id]),metadataRetryDiagnostics:[{code:'NETWORK_ERROR'}],metadataUnavailable:true,classifications:new Map(),items:new Map(),renderRevision:0};
  const apply=extractFunction('applyAdultCatalogRetryDecisions','hydrateAdultCatalogManualEntries',{
    adultCatalogIdentity:value=>({provider:value.provider,workKey:value.mal_id}),
    readAdultCatalogOverrides:()=>overrides,
    writeAdultCatalogOverridesBatch(_storage,items,action){
      const entries=items.map(value=>({identity:{provider:value.provider,workKey:value.mal_id},item:value,entry:{workKey:value.mal_id,action,item:value}}));
      for(const entry of entries)overrides.set(entry.entry.workKey,entry.entry);
      storage.set('dinoAdultCatalogOverrides',{version:1,entries:[...overrides.values()]});
      return {ok:true,updated:entries.length,entries};
    },
    classifyAdultCatalogItem:(value,{manual})=>({workKey:value.mal_id,status:manual.action==='include'?'CONFIRMED_HENTAI':'NOT_HENTAI',manual:manual.action}),
    setAdultCatalogCardItem:(value,key,record)=>{value.items.set(key,record);value.renderRevision++},
    deleteAdultCatalogCardItem:(value,key)=>{if(value.items.delete(key))value.renderRevision++},
    persistAdultCatalogMetadataRetryState:()=>false
  });

  const included=apply([first.mal_id,second.mal_id],'include',{storage,catalog,verifiedMetadata:[]});
  assert.deepEqual(JSON.parse(JSON.stringify(included)),{ok:true,updated:2,queuePersisted:false});
  assert.equal(writes,1,'manual decision storage is written once for the selected group');
  assert.equal(catalog.metadataRetryItems.size,1,'unselected retry work remains available');
  assert.deepEqual([...catalog.metadataRetrySelection],[],'completed selection is cleared');
  assert.equal(catalog.items.get(first.mal_id).adultCatalogManual,true);
  assert.equal(catalog.items.get(second.mal_id).adultCatalogManual,true);
  assert.equal(overrides.get('linkkf:retained').action,'include','unselected user overrides are preserved');
  assert.equal(included.queuePersisted,false,'retry-queue persistence is reported separately from the saved manual action');

  catalog.metadataRetrySelection.add(pending.mal_id);
  const excluded=apply([pending.mal_id],'exclude',{storage,catalog,verifiedMetadata:[]});
  assert.equal(excluded.updated,1);
  assert.equal(writes,2);
  assert.equal(catalog.metadataRetryItems.size,0);
  assert.equal(catalog.metadataUnavailable,false);
  assert.equal(catalog.metadataRetryDiagnostics.length,0);
  assert.equal(catalog.items.has(pending.mal_id),false,'direct exclusion never adds an item to the adult list');
  assert.equal(overrides.get(pending.mal_id).action,'exclude');
});

test('retry queue hydration removes works already decided manually before metadata requests resume', () => {
  const decided=item({id:'manual-retry',mal_id:'reanime:manual-retry'});
  const pending=item({id:'still-pending',mal_id:'reanime:still-pending'});
  let persisted=0;
  const catalog={metadataRetryQueueLoaded:false,metadataRetryItems:new Map(),metadataRetrySavedAt:new Map(),metadataRetryPersistenceFailed:false,metadataRetryOmittedCount:0,metadataRetryOmittedUnrestored:false,metadataRetryDiagnostics:[],metadataRetryExpiredCount:0,metadataUnavailable:false};
  const hydrate=extractFunction('hydrateAdultCatalogMetadataRetryQueue','toggleLibrary',{
    ADULT_CATALOG_METADATA_RETRY_MAX:50,ADULT_CATALOG_METADATA_RETRY_TTL:100000,
    adultCatalogMetadataRetryQueueKey:'dinoAdultCatalogMetadataRetryQueue',
    adultCatalogMetadataRetrySnapshot:value=>value,
    adultCatalogIdentity:value=>({workKey:value.mal_id}),
    readAdultCatalogOverrides:()=>new Map([[decided.mal_id,{workKey:decided.mal_id,action:'exclude'}]]),
    sanitizeAdultCatalogMetadataDiagnostics:value=>value,
    persistAdultCatalogMetadataRetryState:()=>{persisted++;return true}
  });
  const data={version:1,omittedCount:0,diagnostics:[],entries:[
    {workKey:decided.mal_id,item:decided,savedAt:9000},
    {workKey:pending.mal_id,item:pending,savedAt:9000}
  ]};
  hydrate({storage:{get:()=>data},catalog,now:10000});
  assert.deepEqual([...catalog.metadataRetryItems.keys()],[pending.mal_id],
    `only unresolved works stay eligible for automatic metadata lookup: ${JSON.stringify({keys:[...catalog.metadataRetryItems.keys()],persisted,failed:catalog.metadataRetryPersistenceFailed,expired:catalog.metadataRetryExpiredCount})}`);
  assert.equal(persisted,1,'stale manually decided queue entries are removed from saved retry state');
  assert.equal(catalog.metadataRetryQueueLoaded,true);
});

test('bulk restoring manual decisions writes once and reapplies only automatic RE:Anime results', () => {
  const reanime=item({id:'bulk-reanime',mal_id:'reanime:bulk-reanime',title:'Bulk RE:Anime'});
  const miruro=item({provider:'miruro',id:'bulk-miruro',mal_id:'miruro:bulk-miruro',title:'Bulk Miruro'});
  const retained={workKey:'linkkf:retained',action:'exclude'};
  const entries=new Map([
    [reanime.mal_id,{workKey:reanime.mal_id,action:'exclude',item:reanime}],
    [miruro.mal_id,{workKey:miruro.mal_id,action:'include',item:miruro}],
    [retained.workKey,retained]
  ]);
  const storage={overrides:entries,writes:0,set(key,value){
    assert.equal(key,'dinoAdultCatalogOverrides');
    this.writes++;
    this.overrides=new Map(value.entries.map(entry=>[entry.workKey,entry]));
  }};
  const catalog={classifications:new Map(),items:new Map(),renderRevision:0};
  const restore=extractFunction('restoreAdultCatalogManualDecisions','applyAdultCatalogRetryDecisions',{
    adultCatalogOverrideKey:'dinoAdultCatalogOverrides',
    readAdultCatalogOverrides:storage=>storage.overrides,
    adultCatalogIdentity:item=>({provider:item.provider,workKey:item.mal_id}),
    classifyAdultCatalogItem:item=>({workKey:item.mal_id,status:item.provider==='reanime'?'CONFIRMED_HENTAI':'NOT_HENTAI'}),
    setAdultCatalogCardItem:(catalog,key,value)=>{catalog.items.set(key,value);catalog.renderRevision++},
    deleteAdultCatalogCardItem:(catalog,key)=>{if(catalog.items.delete(key))catalog.renderRevision++}
  });

  const result=restore([reanime.mal_id,miruro.mal_id],{storage,catalog,verifiedMetadata:[]});
  assert.deepEqual(JSON.parse(JSON.stringify(result)),{ok:true,restored:2});
  assert.equal(storage.writes,1,'the selected group is persisted in one write');
  assert.deepEqual([...storage.overrides.keys()],[retained.workKey],'unselected user decisions are preserved');
  assert.equal(catalog.classifications.get(reanime.mal_id).status,'CONFIRMED_HENTAI');
  assert.equal(catalog.items.get(reanime.mal_id).adultCatalogManual,false,
    'a RE:Anime item returns only when its automatic classification qualifies');
  assert.equal(catalog.classifications.get(miruro.mal_id).status,'NOT_HENTAI');
  assert.equal(catalog.items.has(miruro.mal_id),false,'manual inclusion does not turn other providers into the automatic list');
});

test('bulk restore storage failure leaves saved decisions and catalog state untouched', () => {
  const selectedItem=item({id:'failed-bulk-work',mal_id:'reanime:failed-bulk-work',title:'Failed bulk work'});
  const retained={workKey:'linkkf:retained-after-failure',action:'exclude'};
  const overrides=new Map([
    [selectedItem.mal_id,{workKey:selectedItem.mal_id,action:'include',item:selectedItem}],
    [retained.workKey,retained]
  ]);
  const storage={set(){throw new Error('storage unavailable')}};
  const catalog={classifications:new Map(),items:new Map(),renderRevision:0};
  const restore=extractFunction('restoreAdultCatalogManualDecisions','applyAdultCatalogRetryDecisions',{
    adultCatalogOverrideKey:'dinoAdultCatalogOverrides',
    readAdultCatalogOverrides:()=>overrides,
    adultCatalogIdentity:item=>({provider:item.provider,workKey:item.mal_id}),
    classifyAdultCatalogItem:item=>({workKey:item.mal_id,status:'CONFIRMED_HENTAI'}),
    setAdultCatalogCardItem:(catalog,key,value)=>{catalog.items.set(key,value);catalog.renderRevision++},
    deleteAdultCatalogCardItem:(catalog,key)=>{if(catalog.items.delete(key))catalog.renderRevision++}
  });

  const result=restore([selectedItem.mal_id],{storage,catalog,verifiedMetadata:[]});
  assert.deepEqual(JSON.parse(JSON.stringify(result)),{ok:false,restored:0});
  assert.deepEqual([...overrides.keys()],[selectedItem.mal_id,retained.workKey]);
  assert.equal(catalog.classifications.size,0);
  assert.equal(catalog.items.size,0);
  assert.equal(catalog.renderRevision,0);
});

test('saved manual decision manager exposes working per-item checkboxes and batch controls', () => {
  class Element {
    constructor(tag){this.tagName=tag;this.children=[];this.attributes={};this.listeners={};this.dataset={};this.textContent='';this.className='';this.disabled=false;}
    append(...children){this.children.push(...children)}
    replaceChildren(...children){this.children=[...children]}
    setAttribute(name,value){this.attributes[name]=String(value)}
    getAttribute(name){return this.attributes[name]??null}
    addEventListener(name,callback){this.listeners[name]=callback}
  }
  const selectedItem=item({id:'selected-work',mal_id:'reanime:selected-work',title:'선택 작품'});
  const entries=new Map([[selectedItem.mal_id,{workKey:selectedItem.mal_id,action:'exclude',item:selectedItem}]]);
  const elements=new Map([
    ['#adultCatalogManualDecisions',new Element('details')],
    ['#adultCatalogManualSearch',new Element('input')],
    ['#adultCatalogManualActionFilter',new Element('select')],
    ['#adultCatalogManualSort',new Element('select')],
    ['#adultCatalogManualVisibleCount',new Element('span')],
    ['#adultCatalogManualDecisionList',new Element('ul')],
    ['#adultCatalogManualEmpty',new Element('p')],
    ['#adultCatalogManualPaging',new Element('nav')],
    ['#adultCatalogManualPrevious',new Element('button')],
    ['#adultCatalogManualPageStatus',new Element('span')],
    ['#adultCatalogManualNext',new Element('button')],
    ['#adultCatalogManualDecisionCount',new Element('span')],
    ['#adultCatalogManualDecisionStatus',new Element('p')],
    ['#adultCatalogManualSelectPage',new Element('button')],
    ['#adultCatalogManualSelectResults',new Element('button')],
    ['#adultCatalogManualSelectAll',new Element('button')],
    ['#adultCatalogManualClearSelection',new Element('button')],
    ['#adultCatalogManualRestoreSelected',new Element('button')],
    ['#adultCatalogManualSelectionCount',new Element('span')]
  ]);
  const adultCatalog={manualDecisionSelection:new Set()};
  const labels={reanime:'RE:Anime'};
  const normalizeSearchText=value=>String(value||'').normalize('NFKC').toLowerCase().replace(/\s+/g,' ').trim();
  const adultCatalogRetryItemTitle=item=>item?.title||'제목 정보 없음';
  const $=selector=>elements.get(selector);
  const filter=extractFunction('filterAdultCatalogManualDecisionEntries','updateAdultCatalogManualDecisionControls',{
    normalizeSearchText,adultCatalogProviderLabels:labels,adultCatalogRetryItemTitle
  });
  const update=extractFunction('updateAdultCatalogManualDecisionControls','renderAdultCatalogManualDecisions',{
    adultCatalog,$
  });
  const render=extractFunction('renderAdultCatalogManualDecisions','toggleAdultCatalogManualDecisionSelection',{
    adultCatalog,$,document:{createElement:tag=>new Element(tag)},store:{},
    readAdultCatalogOverrides:()=>entries,
    adultCatalogProviderLabels:labels,normalizeSearchText,filterAdultCatalogManualDecisionEntries:filter,
    adultCatalogManualDecisionPageSize:80,adultCatalogManualDecisionPage:0,adultCatalogManualDecisionFilterKey:'',
    adultCatalogRetryItemTitle,
    adultCatalogTitleDetails:()=>[],
    updateAdultCatalogManualDecisionControls:update
  });
  const toggleScope=extractFunction('toggleAdultCatalogManualDecisionScopeSelection','filterAdultCatalogManualDecisionEntries',{
    adultCatalog,$,store:{},readAdultCatalogOverrides:()=>entries,
    filterAdultCatalogManualDecisionEntries:filter,adultCatalogManualDecisionPageSize:80,adultCatalogManualDecisionPage:0,
    renderAdultCatalogManualDecisions:render
  });
  const toggle=extractFunction('toggleAdultCatalogManualDecisionSelection','clearAdultCatalogManualDecisionSelection',{
    toggleAdultCatalogManualDecisionScopeSelection:toggleScope
  });
  const clear=extractFunction('clearAdultCatalogManualDecisionSelection','restoreSelectedAdultCatalogManualDecisions',{
    adultCatalog,renderAdultCatalogManualDecisions:render
  });
  render();
  const row=elements.get('#adultCatalogManualDecisionList').children[0];
  const checkbox=row.children[0].children[0];
  assert.equal(checkbox.type,'checkbox');
  assert.equal(checkbox.getAttribute('aria-label'),'선택 작품 직접 제외 항목 선택');
  assert.equal(elements.get('#adultCatalogManualSelectAll').disabled,false);

  checkbox.checked=true;
  checkbox.listeners.change();
  assert.equal(adultCatalog.manualDecisionSelection.has(selectedItem.mal_id),true);
  assert.equal(elements.get('#adultCatalogManualSelectionCount').textContent,'1개 선택');
  assert.equal(elements.get('#adultCatalogManualClearSelection').disabled,false);
  assert.equal(elements.get('#adultCatalogManualRestoreSelected').disabled,false);

  toggle();
  assert.equal(adultCatalog.manualDecisionSelection.size,0,'select all toggles a fully selected list off');
  toggle();
  assert.deepEqual([...adultCatalog.manualDecisionSelection],[selectedItem.mal_id],'select all adds every saved work key');
  clear();
  assert.equal(adultCatalog.manualDecisionSelection.size,0,'clear selection drops every selected work key');

  const blockStart=html.indexOf('<details id="adultCatalogManualDecisions"');
  const blockEnd=html.indexOf('</details>',blockStart);
  const markup=html.slice(blockStart,blockEnd);
  for(const id of ['adultCatalogManualSelectAll','adultCatalogManualClearSelection','adultCatalogManualRestoreSelected','adultCatalogManualSelectionCount']){
    assert.match(markup,new RegExp(`id="${id}"`));
  }
  for(const id of ['adultCatalogManualSelectPage','adultCatalogManualSelectResults']){
    assert.match(markup,new RegExp(`id="${id}"`));
  }
  for(const id of ['adultCatalogManualSearch','adultCatalogManualActionFilter','adultCatalogManualSort','adultCatalogManualVisibleCount',
    'adultCatalogManualEmpty','adultCatalogManualPaging','adultCatalogManualPrevious','adultCatalogManualNext']){
    assert.match(markup,new RegExp(`id="${id}"`));
  }
});

test('manual decision filtering searches titles, providers and IDs and keeps stable sort choices', () => {
  const labels={reanime:'RE:Anime',miruro:'Miruro',animenosub:'Animenosub'};
  const adultCatalogRetryItemTitle=value=>value?.title||'제목 정보 없음';
  const filter=extractFunction('filterAdultCatalogManualDecisionEntries','updateAdultCatalogManualDecisionControls',{
    normalizeSearchText:value=>String(value||'').normalize('NFKC').toLowerCase().replace(/\s+/g,' ').trim(),
    adultCatalogProviderLabels:labels,adultCatalogRetryItemTitle
  });
  const entries=[
    {workKey:'reanime:a-1',action:'include',item:{provider:'reanime',id:'a-1',title:'프리렌'}},
    {workKey:'miruro:b-2',action:'exclude',item:{provider:'miruro',id:'b-2',title:'블루 아카이브'}},
    {workKey:'animenosub:c-3',action:'exclude',item:{provider:'animenosub',id:'c-3',title:'나루토'}}
  ];
  const before=JSON.stringify(entries);
  assert.deepEqual(Array.from(filter(entries,'프리렌'),entry=>entry.workKey),['reanime:a-1']);
  assert.deepEqual(Array.from(filter(entries,'miruro'),entry=>entry.workKey),['miruro:b-2']);
  assert.deepEqual(Array.from(filter(entries,'b-2','exclude'),entry=>entry.workKey),['miruro:b-2']);
  assert.deepEqual(Array.from(filter(entries,'','include'),entry=>entry.workKey),['reanime:a-1']);
  const ascending=Array.from(filter(entries,'','all','title-asc'),entry=>entry.workKey);
  const descending=Array.from(filter(entries,'','all','title-desc'),entry=>entry.workKey);
  assert.deepEqual(descending,[...ascending].reverse());
  const providers=Array.from(filter(entries,'','all','source'),entry=>labels[entry.item.provider]);
  assert.deepEqual(providers,[...providers].sort((left,right)=>left.localeCompare(right,'ko')));
  assert.equal(JSON.stringify(entries),before,'filtering and sorting never mutate the saved override order');
});

test('manual decision list paginates 81 saved works and keeps hidden selections explicit after filtering', () => {
  class Element {
    constructor(tag){this.tagName=tag;this.children=[];this.attributes={};this.listeners={};this.dataset={};this.textContent='';this.className='';this.disabled=false;this.hidden=false;this.value='';}
    append(...children){this.children.push(...children)}
    replaceChildren(...children){this.children=[...children]}
    setAttribute(name,value){this.attributes[name]=String(value)}
    getAttribute(name){return this.attributes[name]??null}
    addEventListener(name,callback){this.listeners[name]=callback}
  }
  const entries=new Map(Array.from({length:81},(_,index)=>{
    const id=String(index).padStart(3,'0'),workKey=`reanime:${id}`;
    return [workKey,{workKey,action:index%2?'exclude':'include',item:{provider:'reanime',id,title:`작품 ${id}`}}];
  }));
  const elements=new Map([
    ['#adultCatalogManualDecisions',new Element('details')],['#adultCatalogManualSearch',new Element('input')],
    ['#adultCatalogManualActionFilter',new Element('select')],['#adultCatalogManualSort',new Element('select')],
    ['#adultCatalogManualVisibleCount',new Element('span')],['#adultCatalogManualDecisionList',new Element('ul')],
    ['#adultCatalogManualEmpty',new Element('p')],['#adultCatalogManualPaging',new Element('nav')],
    ['#adultCatalogManualPrevious',new Element('button')],['#adultCatalogManualPageStatus',new Element('span')],
    ['#adultCatalogManualNext',new Element('button')],['#adultCatalogManualDecisionCount',new Element('span')],
    ['#adultCatalogManualDecisionStatus',new Element('p')],['#adultCatalogManualSelectPage',new Element('button')],
    ['#adultCatalogManualSelectResults',new Element('button')],['#adultCatalogManualSelectAll',new Element('button')],
    ['#adultCatalogManualClearSelection',new Element('button')],['#adultCatalogManualRestoreSelected',new Element('button')],
    ['#adultCatalogManualSelectionCount',new Element('span')]
  ]);
  const adultCatalog={manualDecisionSelection:new Set(['reanime:000'])};
  const labels={reanime:'RE:Anime'};
  const adultCatalogRetryItemTitle=value=>value?.title||'제목 정보 없음';
  const normalizeSearchText=value=>String(value||'').normalize('NFKC').toLowerCase().replace(/\s+/g,' ').trim();
  const $=selector=>elements.get(selector);
  const filter=extractFunction('filterAdultCatalogManualDecisionEntries','updateAdultCatalogManualDecisionControls',{
    normalizeSearchText,adultCatalogProviderLabels:labels,adultCatalogRetryItemTitle
  });
  const update=extractFunction('updateAdultCatalogManualDecisionControls','renderAdultCatalogManualDecisions',{adultCatalog,$});
  const state={adultCatalogManualDecisionPageSize:80,adultCatalogManualDecisionPage:0,adultCatalogManualDecisionFilterKey:''};
  const render=extractFunction('renderAdultCatalogManualDecisions','toggleAdultCatalogManualDecisionSelection',{
    adultCatalog,$,document:{createElement:tag=>new Element(tag)},store:{},readAdultCatalogOverrides:()=>entries,
    adultCatalogProviderLabels:labels,adultCatalogRetryItemTitle,adultCatalogTitleDetails:()=>[],normalizeSearchText,
    filterAdultCatalogManualDecisionEntries:filter,updateAdultCatalogManualDecisionControls:update,
    get adultCatalogManualDecisionPageSize(){return state.adultCatalogManualDecisionPageSize},
    get adultCatalogManualDecisionPage(){return state.adultCatalogManualDecisionPage},
    set adultCatalogManualDecisionPage(value){state.adultCatalogManualDecisionPage=value},
    get adultCatalogManualDecisionFilterKey(){return state.adultCatalogManualDecisionFilterKey},
    set adultCatalogManualDecisionFilterKey(value){state.adultCatalogManualDecisionFilterKey=value}
  });
  const toggleScope=extractFunction('toggleAdultCatalogManualDecisionScopeSelection','filterAdultCatalogManualDecisionEntries',{
    adultCatalog,$,store:{},readAdultCatalogOverrides:()=>entries,filterAdultCatalogManualDecisionEntries:filter,
    get adultCatalogManualDecisionPageSize(){return state.adultCatalogManualDecisionPageSize},
    get adultCatalogManualDecisionPage(){return state.adultCatalogManualDecisionPage},
    renderAdultCatalogManualDecisions:render
  });
  render();
  assert.equal(elements.get('#adultCatalogManualDecisionList').children.length,80);
  assert.equal(elements.get('#adultCatalogManualVisibleCount').textContent,'1–80 / 81개 표시');
  assert.equal(elements.get('#adultCatalogManualPaging').hidden,false);
  assert.equal(elements.get('#adultCatalogManualNext').disabled,false);
  assert.equal(elements.get('#adultCatalogManualSelectPage').disabled,false);
  assert.equal(elements.get('#adultCatalogManualSelectResults').disabled,false);

  toggleScope('page');
  assert.equal(adultCatalog.manualDecisionSelection.size,80,'current page selection adds only the 80 displayed works');
  assert.equal(adultCatalog.manualDecisionSelection.has('reanime:080'),false);
  assert.equal(elements.get('#adultCatalogManualSelectionCount').textContent,'80개 선택');

  state.adultCatalogManualDecisionPage=1;
  render();
  assert.equal(elements.get('#adultCatalogManualDecisionList').children.length,1);
  assert.equal(elements.get('#adultCatalogManualPageStatus').textContent,'2 / 2페이지');
  assert.equal(elements.get('#adultCatalogManualNext').disabled,true);
  assert.equal(elements.get('#adultCatalogManualSelectPage').getAttribute('aria-pressed'),'false');
  assert.equal(elements.get('#adultCatalogManualSelectionCount').textContent,'80개 선택');
  toggleScope('page');
  assert.equal(adultCatalog.manualDecisionSelection.size,81,'selecting the last page preserves the existing first-page selection');
  assert.equal(elements.get('#adultCatalogManualSelectAll').getAttribute('aria-pressed'),'true');

  elements.get('#adultCatalogManualSearch').value='작품 080';
  render();
  assert.equal(elements.get('#adultCatalogManualDecisionList').children.length,1);
  assert.equal(elements.get('#adultCatalogManualPrevious').disabled,true,'filter changes reset to the first result page');
  assert.equal(elements.get('#adultCatalogManualVisibleCount').textContent,'1–1 / 1개 표시');
  assert.equal(elements.get('#adultCatalogManualSelectionCount').textContent,'81개 선택 · 현재 검색 결과 1개',
    'selection outside the current filter remains selected and is called out');
  toggleScope('results');
  assert.equal(adultCatalog.manualDecisionSelection.size,80,'search-result selection toggle removes only the selected matching work');
  assert.equal(adultCatalog.manualDecisionSelection.has('reanime:000'),true,'search-result changes preserve selections outside the query');
  assert.equal(elements.get('#adultCatalogManualSelectionCount').textContent,'80개 선택 · 현재 검색 결과 0개');
  toggleScope('results');
  assert.equal(adultCatalog.manualDecisionSelection.size,81,'search-result selection adds every matching work');
  assert.equal(elements.get('#adultCatalogManualSelectResults').getAttribute('aria-pressed'),'true');

  elements.get('#adultCatalogManualActionFilter').value='exclude';
  render();
  assert.equal(elements.get('#adultCatalogManualDecisionList').children.length,0);
  assert.equal(elements.get('#adultCatalogManualEmpty').hidden,false);
  assert.match(elements.get('#adultCatalogManualEmpty').textContent,/필터에 맞는/);
  assert.equal(elements.get('#adultCatalogManualSelectResults').disabled,true);
  assert.equal(elements.get('#adultCatalogManualSelectionCount').textContent,'81개 선택 · 현재 검색 결과 0개');
  assert.equal(adultCatalog.manualDecisionSelection.has('reanime:000'),true,'changing filters does not clear hidden selections');
});
