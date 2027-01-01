'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const app = readFileSync(path.join(__dirname, '..', 'src', 'app.js'), 'utf8');
function extractFunction(name, nextName) {
  const asyncStart = app.indexOf(`async function ${name}(`);
  const start = asyncStart >= 0 ? asyncStart : app.indexOf(`function ${name}(`);
  const end = app.indexOf(`\nfunction ${nextName}(`, start);
  assert.ok(start >= 0 && end > start, `missing ${name}`);
  return vm.runInNewContext(`(${app.slice(start, end).trim()})`);
}

const loadTitleVariants = extractFunction('loadIntegratedSearchTitleVariants', 'setIntegratedSearchStatus');

test('title variant enrichment degrades to the original search when preload APIs are absent', async () => {
  assert.deepEqual(JSON.parse(JSON.stringify(await loadTitleVariants({}, '원제', null))), {
    terms: [], evidence: []
  });
});

test('synchronous evidence adapter failure falls back to the legacy title variant API', async () => {
  const calls = [];
  const result = await loadTitleVariants({
    titleVariantEvidence() { calls.push('evidence'); throw new Error('adapter unavailable'); },
    titleVariants(query, options) { calls.push([query, options.signal]); return ['English title']; }
  }, '원제', 'signal');
  assert.deepEqual(JSON.parse(JSON.stringify(result)), { terms: ['English title'], evidence: [] });
  assert.deepEqual(JSON.parse(JSON.stringify(calls)), ['evidence', ['원제', 'signal']]);
});

test('asynchronous evidence failure preserves results through the legacy variant API', async () => {
  const result = await loadTitleVariants({
    titleVariantEvidence: async () => { throw new Error('IPC unavailable'); },
    titleVariants: async () => ['translated title']
  }, '원제', null);
  assert.deepEqual(JSON.parse(JSON.stringify(result)), { terms: ['translated title'], evidence: [] });
});

test('valid evidence is preferred and its evidence travels with the terms', async () => {
  let fallbackCalls = 0;
  const result = await loadTitleVariants({
    titleVariantEvidence: async () => ({ terms: ['한글 제목'], evidence: [{ kind: 'verified-title' }] }),
    titleVariants: async () => { fallbackCalls++; return ['wrong fallback']; }
  }, 'English title', null);
  assert.deepEqual(JSON.parse(JSON.stringify(result)), {
    terms: ['한글 제목'], evidence: [{ kind: 'verified-title' }]
  });
  assert.equal(fallbackCalls, 0);
});

test('title variant cancellation is propagated instead of silently continuing a stale search', async () => {
  const controller = new AbortController();
  controller.abort();
  await assert.rejects(loadTitleVariants({
    titleVariantEvidence: async () => { throw Object.assign(new Error('cancelled'), { name: 'AbortError' }); },
    titleVariants: async () => { throw new Error('must not run after abort'); }
  }, '원제', controller.signal), { name: 'AbortError' });
});

test('search status exposes loading, warning and completion through the existing live region', () => {
  const status = { textContent: '', dataset: {}, attributes: {}, setAttribute(key, value) { this.attributes[key] = value; } };
  const setStatus = vm.runInNewContext(`(${app.slice(
    app.indexOf('function setIntegratedSearchStatus('),
    app.indexOf('\nfunction normalizeSearchText(', app.indexOf('function setIntegratedSearchStatus('))
  ).trim()})`, { $: selector => selector === '#searchStatus' ? status : null });
  setStatus('검색 중', 'loading', true);
  assert.equal(status.textContent, '검색 중');
  assert.equal(status.dataset.state, 'loading');
  assert.equal(status.attributes['aria-busy'], 'true');
  setStatus('결과 3개 · 일부 공급원 실패', 'warning', false);
  assert.equal(status.dataset.state, 'warning');
  assert.equal(status.attributes['aria-busy'], 'false');
});

test('failed and partial integrated providers expose a separate accessible retry action', () => {
  class FakeElement {
    constructor(tag) { this.tagName = tag; this.dataset = {}; this.children = []; this.attributes = {}; this.listeners = {}; this.className = ''; this.textContent = ''; this.title = ''; this.type = ''; }
    append(...items) { this.children.push(...items); }
    replaceChildren(...items) { this.children = items; }
    addEventListener(name, listener) { this.listeners[name] = listener; }
    setAttribute(name, value) { this.attributes[name] = String(value); }
    getAttribute(name) { return this.attributes[name] ?? null; }
    get classList() { return { remove: () => {}, add: () => {} }; }
    querySelectorAll(selector) {
      const found = [];
      const visit = element => {
        if (selector === '.search-provider-chip' && element.className === 'search-provider-chip') found.push(element);
        if (selector === 'button' && element.tagName === 'button') found.push(element);
        for (const child of element.children || []) visit(child);
      };
      visit(this);
      return found;
    }
  }
  const container = new FakeElement('div');
  const groups = [{ sourceItems: [{ provider: 'reanime' }] }];
  const requestedRetries = [];
  const env = {
    $: selector => selector === '#searchProviderFilters' ? container : null,
    document: { createElement: tag => new FakeElement(tag) },
    currentSearchGroups: groups,
    currentSearchFilter: 'all',
    currentSearchStatuses: [
      { provider: 'reanime', state: 'ready' },
      { provider: 'miruro', state: 'failed' },
      { provider: 'animenosub', state: 'partial' }
    ],
    SOURCE_LABELS: { reanime: 'RE:Anime', miruro: 'Miruro', animenosub: 'Animenosub' },
    LilacIntegratedSearch: { filterGroups: (items, provider) => provider === 'all' ? items : items.filter(group => group.sourceItems.some(item => item.provider === provider)) },
    renderIntegratedSearchCards() {},
    updateIntegratedSearchStatus() {},
    retryIntegratedSearchProvider: provider => requestedRetries.push(provider)
  };
  const start = app.indexOf('function renderIntegratedSearchFilters(');
  const end = app.indexOf('\nasync function retryIntegratedSearchProvider(', start);
  assert.ok(start >= 0 && end > start, 'missing integrated search filter renderer');
  const render = vm.runInNewContext(`(${app.slice(start, end).trim()})`, env);
  render();

  const retryButtons = container.querySelectorAll('button').filter(button => button.dataset.retryProvider);
  assert.deepEqual(retryButtons.map(button => button.dataset.retryProvider), ['miruro', 'animenosub']);
  assert.deepEqual(retryButtons.map(button => button.getAttribute('aria-label')), [
    'Miruro 공급원 다시 검색', 'Animenosub 공급원 다시 검색'
  ]);
  const filterButtons = container.querySelectorAll('.search-provider-chip');
  assert.equal(filterButtons.length, 4, 'the all-results and provider filter controls remain separate from retries');
  let stopped = false;
  retryButtons[0].listeners.click({ stopPropagation() { stopped = true; } });
  assert.equal(stopped, true, 'retry activation does not also change the selected provider filter');
  assert.deepEqual(requestedRetries, ['miruro']);
});

test('retrying one provider replaces only that provider and preserves prior search evidence', async () => {
  const button = { disabled: false };
  const status = { textContent: '기존 검색 상태' };
  const retryRun = { items: [{ provider: 'miruro', id: 'new' }], statuses: [{ provider: 'miruro', state: 'ready' }] };
  const calls = [];
  let applied = null;
  const baseItems = [{ provider: 'miruro', id: 'old' }, { provider: 'reanime', id: 'kept' }];
  const evidence = [{ term: 'verified title', kind: 'anilist' }];
  const env = {
    state: { contentSourceMode: 'integrated', source: 'reanime' },
    currentSearchQuery: '작품 검색',
    currentSearchStatuses: [{ provider: 'miruro', state: 'partial' }, { provider: 'reanime', state: 'ready' }],
    currentSearchItems: baseItems,
    currentSearchTitleVariantEvidence: evidence,
    activeIntegratedSearchController: null,
    doSearch: {},
    AbortController,
    contentSearchProviders: () => ['reanime', 'miruro', 'animenosub'],
    LilacIntegratedSearch: {
      searchProviders: async options => { calls.push(options); return retryRun; },
      mergeSearchResults: (...runs) => ({ items: runs.flatMap(run => run.items), statuses: runs.flatMap(run => run.statuses), evidence: runs[0].titleVariantEvidence })
    },
    SOURCE_LABELS: { miruro: 'Miruro' },
    $: selector => selector.includes('data-retry-provider') ? button : status,
    setIntegratedSearchStatus: (message, state, busy) => Object.assign(status, { textContent: message, state, busy }),
    applyIntegratedSearchResult: result => { applied = result; env.setIntegratedSearchStatus('완료', 'ready', false); },
    renderIntegratedSearchFilters() {}, updateIntegratedSearchStatus() {},
    window: { lilac: { providerCatalog: (...args) => args } },
    searchKoreanCatalog() {}
  };
  const start = app.indexOf('async function retryIntegratedSearchProvider(');
  const end = app.indexOf('\nasync function loadIntegratedSearchTitleVariants(', start);
  assert.ok(start >= 0 && end > start, 'missing integrated provider retry');
  const retry = vm.runInNewContext(`(${app.slice(start, end).trim()})`, env);
  await retry('miruro');

  assert.equal(calls.length, 1);
  assert.deepEqual([...calls[0].providers], ['miruro']);
  assert.equal(calls[0].query, '작품 검색');
  assert.equal(button.disabled, true, 'the retry control is disabled while the targeted request is running');
  assert.deepEqual(JSON.parse(JSON.stringify(applied.items)), [baseItems[1], retryRun.items[0]],
    'the stale result from the retried provider is replaced while other providers are preserved');
  assert.deepEqual(JSON.parse(JSON.stringify(applied.evidence)), evidence);
  assert.equal(env.activeIntegratedSearchController, null);
  assert.equal(status.busy, false);
});

test('leaving a busy search cancels it and clears the live region busy state', () => {
  const start = app.indexOf('function invalidateIntegratedSearch()');
  const end = app.indexOf('\n', start);
  assert.ok(start >= 0 && end > start, 'missing invalidateIntegratedSearch');
  const status = { textContent: '검색 중', dataset: { state: 'loading' }, attributes: { 'aria-busy': 'true' },
    getAttribute(key) { return this.attributes[key]; },
    setAttribute(key, value) { this.attributes[key] = value; } };
  const controller = new AbortController();
  const doSearch = {};
  const setStatus = (message, state, busy) => {
    status.textContent = message;
    status.dataset.state = state;
    status.setAttribute('aria-busy', String(Boolean(busy)));
  };
  const invalidate = vm.runInNewContext(`(${app.slice(start, end).trim()})`, {
    $: selector => selector === '#searchStatus' ? status : null,
    activeIntegratedSearchController: controller,
    doSearch,
    setIntegratedSearchStatus: setStatus
  });
  invalidate();
  assert.equal(controller.signal.aborted, true);
  assert.equal(doSearch.token, 1);
  assert.equal(status.textContent, '검색이 취소되었습니다.');
  assert.equal(status.dataset.state, 'idle');
  assert.equal(status.attributes['aria-busy'], 'false');
});

test('integrated search cards show only distinct supported source labels and expose them accessibly', () => {
  const providers = ['reanime', 'miruro', 'animenosub'];
  const labels = { reanime: 'RE:Anime', miruro: 'Miruro', animenosub: 'Animenosub', linkkf: 'Linkkf' };
  const sourceView = vm.runInNewContext(`(${app.slice(
    app.indexOf('function integratedCardSources('),
    app.indexOf('\nfunction card(', app.indexOf('function integratedCardSources('))
  ).trim()})`, {
    LilacIntegratedSearch: { PROVIDERS: providers },
    SOURCE_LABELS: labels
  });
  const rendered = sourceView({ groupKey: 'anilist:11', sourceItems: [
    { provider: 'reanime', mal_id: 'reanime:11' },
    { provider: 'reanime', mal_id: 'reanime:duplicate' },
    { provider: 'linkkf', mal_id: 'linkkf:11' },
    { provider: 'miruro', id: 'miruro:11' },
    { provider: 'animenosub', mal_id: 'animenosub:11' }
  ] });
  assert.deepEqual(JSON.parse(JSON.stringify(rendered)), [
    { provider: 'reanime', label: 'RE:Anime' },
    { provider: 'miruro', label: 'Miruro' },
    { provider: 'animenosub', label: 'Animenosub' }
  ]);
  assert.deepEqual(JSON.parse(JSON.stringify(sourceView({ sourceItems: [
    { provider: 'reanime', mal_id: 'reanime:11' }
  ] }))), [], 'non-integrated cards do not inherit integrated source labels');

  const cardStart = app.indexOf('function card(a)');
  const cardEnd = app.indexOf('\nfunction renderCards(', cardStart);
  const cardSource = app.slice(cardStart, cardEnd);
  assert.match(cardSource, /chip\.textContent=source\.label/);
  assert.match(cardSource, /검색 공급원 \$\{integratedSourceNames\.join\(', '\)\}/);
  assert.match(cardSource, /row\.setAttribute\('aria-hidden','true'\)/,
    'visible source chips are decorative because the card role exposes the same labels as its accessible name');
});

test('integrated search empty panel separates total provider failure, provider filter emptiness, and no matches', () => {
  const panel = { hidden: true, classList: { toggle(_name, hidden) { panel.hidden = hidden; } } };
  const title = { textContent: '' }, description = { textContent: '' };
  const env = {
    currentSearchQuery: '원제', currentSearchFilter: 'all', currentSearchStatuses: [
      { provider: 'reanime', state: 'failed' }, { provider: 'miruro', state: 'failed' }
    ],
    labels: { reanime: 'RE:Anime', miruro: 'Miruro' }
  };
  const render = vm.runInNewContext(`(${app.slice(
    app.indexOf('function renderIntegratedSearchEmpty('),
    app.indexOf('\nfunction hideIntegratedSearchFilters(', app.indexOf('function renderIntegratedSearchEmpty('))
  ).trim()})`, {
    $: selector => ({ '#searchEmpty': panel, '#searchEmptyTitle': title, '#searchEmptyDescription': description })[selector] || null,
    currentSearchQuery: env.currentSearchQuery,
    currentSearchFilter: env.currentSearchFilter,
    currentSearchStatuses: env.currentSearchStatuses,
    SOURCE_LABELS: env.labels
  });
  render([]);
  assert.equal(panel.hidden, false);
  assert.equal(title.textContent, '검색 결과를 불러오지 못했어요');

  env.currentSearchStatuses = [{ provider: 'reanime', state: 'ready' }, { provider: 'miruro', state: 'partial' }];
  env.currentSearchFilter = 'reanime';
  const filteredRender = vm.runInNewContext(`(${app.slice(
    app.indexOf('function renderIntegratedSearchEmpty('),
    app.indexOf('\nfunction hideIntegratedSearchFilters(', app.indexOf('function renderIntegratedSearchEmpty('))
  ).trim()})`, {
    $: selector => ({ '#searchEmpty': panel, '#searchEmptyTitle': title, '#searchEmptyDescription': description })[selector] || null,
    currentSearchQuery: env.currentSearchQuery,
    currentSearchFilter: env.currentSearchFilter,
    currentSearchStatuses: env.currentSearchStatuses,
    SOURCE_LABELS: env.labels
  });
  filteredRender([]);
  assert.equal(title.textContent, 'RE:Anime 결과가 없어요');
  assert.match(description.textContent, /전체를 선택/);
  filteredRender([{ mal_id: 'one' }]);
  assert.equal(panel.hidden, true);
});
