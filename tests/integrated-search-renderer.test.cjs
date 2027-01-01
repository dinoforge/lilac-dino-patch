'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { mergeProviderRetryResults } = require('../src/integrated-search.js');

const app = readFileSync(path.join(__dirname, '..', 'src', 'app.js'), 'utf8');
const bridge = readFileSync(path.join(__dirname, '..', 'patches', 'patch03', 'patch03-bridge.js'), 'utf8');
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
    activeIntegratedSearchRetryProvider: null,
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
  const end = app.indexOf('\nfunction restoreIntegratedSearchRetryFocus(', start);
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
  env.activeIntegratedSearchRetryProvider = 'miruro';
  render();
  const busyRetryButtons = container.querySelectorAll('button').filter(button => button.dataset.retryProvider);
  assert.equal(busyRetryButtons.every(button => button.disabled), true,
    'all supplier retries are disabled while the shared retry controller is occupied');
  assert.deepEqual(busyRetryButtons.map(button => button.textContent), ['검색 중…', '대기 중']);
});

test('retrying one provider replaces only that provider and preserves prior search evidence', async () => {
  const button = { disabled: false, setAttribute(name, value) { this[name] = value; } };
  const status = { textContent: '기존 검색 상태' };
  const retryRun = { items: [{ provider: 'miruro', id: 'new' }], statuses: [{ provider: 'miruro', state: 'ready', attempts: 1, successes: 1, failures: 0, pages: 1 }] };
  const calls = [];
  let finishRetry;
  const retryResponse = new Promise(resolve => { finishRetry = resolve; });
  let applied = null;
  const baseItems = [{ provider: 'miruro', id: 'old' }, { provider: 'reanime', id: 'kept' }];
  const evidence = [{ term: 'verified title', kind: 'anilist', identity: {
    anilistId: '501', title: 'verified title'
  } }];
  const env = {
    state: { contentSourceMode: 'integrated', source: 'reanime' },
    currentSearchQuery: '작품 검색',
    currentSearchStatuses: [{ provider: 'miruro', state: 'partial' }, { provider: 'reanime', state: 'ready' }, { provider: 'animenosub', state: 'failed' }],
    currentSearchItems: baseItems,
    currentSearchTitleVariantEvidence: evidence,
    activeIntegratedSearchRetryProvider: null,
    activeIntegratedSearchController: null,
    doSearch: {},
    AbortController, document: { activeElement: null },
    contentSearchProviders: () => ['reanime', 'miruro', 'animenosub'],
    LilacIntegratedSearch: {
      searchProviders: options => { calls.push(options); return retryResponse; },
      mergeProviderRetryResults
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
  const pending = retry('miruro', button);

  assert.equal(calls.length, 1);
  assert.deepEqual([...calls[0].providers], ['miruro']);
  assert.equal(calls[0].query, '작품 검색');
  assert.equal(button.disabled, true, 'the retry control is disabled while the targeted request is running');
  assert.equal(env.activeIntegratedSearchRetryProvider, 'miruro');
  await retry('miruro', button);
  await retry('animenosub', { disabled: false });
  assert.equal(calls.length, 1, 'repeated or cross-provider clicks do not abort and duplicate the active retry');
  finishRetry(retryRun);
  await pending;
  assert.deepEqual(JSON.parse(JSON.stringify(applied.items)), [baseItems[1], retryRun.items[0]],
    'the stale result from the retried provider is replaced while other providers are preserved');
  assert.deepEqual(JSON.parse(JSON.stringify(applied.titleVariantEvidence)), evidence);
  assert.equal(env.activeIntegratedSearchController, null);
  assert.equal(env.activeIntegratedSearchRetryProvider, null);
  assert.equal(button.disabled, false, 'the new result state releases the old retry control');
  assert.equal(status.busy, false);
});

test('keyboard retry focus moves to the matching source filter when a successful response removes the retry button', async () => {
  const retryButton = { dataset: { retryProvider: 'miruro' }, disabled: false, setAttribute(name, value) { this[name] = value; } };
  const status = { textContent: '기존 검색 상태' };
  const document = { activeElement: retryButton };
  const providerFilter = { dataset: { provider: 'miruro' }, focus() { document.activeElement = this; } };
  const retryContainer = {
    retryButtons: [retryButton], filterButtons: [providerFilter],
    querySelectorAll(selector) { return selector === '.search-provider-retry' ? this.retryButtons : selector === '.search-provider-chip' ? this.filterButtons : []; }
  };
  const retryRun = { items: [{ provider: 'miruro', id: 'fresh' }], statuses: [{ provider: 'miruro', state: 'ready' }] };
  const env = {
    state: { contentSourceMode: 'integrated', source: 'reanime' }, currentSearchQuery: '작품',
    currentSearchStatuses: [{ provider: 'miruro', state: 'partial' }, { provider: 'reanime', state: 'ready' }],
    currentSearchItems: [{ provider: 'miruro', id: 'old' }, { provider: 'reanime', id: 'kept' }],
    currentSearchTitleVariantEvidence: [], activeIntegratedSearchRetryProvider: null,
    activeIntegratedSearchController: null, doSearch: {}, AbortController, document,
    contentSearchProviders: () => ['reanime', 'miruro'],
    LilacIntegratedSearch: { searchProviders: async () => retryRun, mergeProviderRetryResults },
    SOURCE_LABELS: { miruro: 'Miruro' },
    $: selector => selector === '#searchProviderFilters' ? retryContainer : status,
    setIntegratedSearchStatus() {},
    applyIntegratedSearchResult(result) { env.applied = result; retryContainer.retryButtons = []; retryContainer.filterButtons = [providerFilter]; },
    renderIntegratedSearchFilters() {}, updateIntegratedSearchStatus() {},
    restoreIntegratedSearchRetryFocus: null,
    window: { lilac: { providerCatalog() {} } }, searchKoreanCatalog() {}
  };
  const focusStart = app.indexOf('function restoreIntegratedSearchRetryFocus(');
  const focusEnd = app.indexOf('\nasync function retryIntegratedSearchProvider(', focusStart);
  env.restoreIntegratedSearchRetryFocus = vm.runInNewContext(`(${app.slice(focusStart, focusEnd).trim()})`, env);
  const retryStart = app.indexOf('async function retryIntegratedSearchProvider(');
  const retryEnd = app.indexOf('\nasync function loadIntegratedSearchTitleVariants(', retryStart);
  const retry = vm.runInNewContext(`(${app.slice(retryStart, retryEnd).trim()})`, env);

  await retry('miruro', retryButton);

  assert.equal(document.activeElement, providerFilter,
    'focus lands on the same supplier filter when a complete retry removes its retry button');
  assert.deepEqual(env.applied.items.map(item => item.id), ['kept', 'fresh']);
});

test('generated Patch 03 bridge restores keyboard focus to the remaining supplier control after retry rerender', async () => {
  const initialButton = { dataset: { retryProvider: 'miruro' }, disabled: false, setAttribute(name, value) { this[name] = value; } };
  const status = { textContent: '기존 검색 상태', setAttribute(name, value) { this[name] = value; } };
  const document = { activeElement: initialButton };
  const providerFilter = { dataset: { provider: 'miruro' }, focus() { document.activeElement = this; } };
  const retryContainer = {
    retryButtons: [initialButton], filterButtons: [providerFilter],
    querySelectorAll(selector) { return selector === '.search-provider-retry' ? this.retryButtons : selector === '.search-provider-chip' ? this.filterButtons : []; }
  };
  const retryRun = { items: [{ provider: 'miruro', id: 'fresh' }], statuses: [{ provider: 'miruro', state: 'ready' }] };
  const env = {
    document, AbortController, api: { searchProviders: async () => retryRun, mergeProviderRetryResults },
    integratedMode: () => true, currentQuery: '작품', providers: ['miruro'],
    resultStatuses: [{ provider: 'miruro', state: 'partial' }],
    resultItems: [{ provider: 'miruro', id: 'old' }], resultTitleVariantEvidence: [],
    activeSearchRetryProvider: null, activeSearchController: null, searchSequence: 0,
    labels: { miruro: 'Miruro' }, cachedCatalog() {}, localKoreanCatalog() {},
    workIndex: { rememberSearch() {} }, renderFilters() {}, updateSearchStatus() {},
    applyResults(result) {
      env.resultItems = result.items;
      env.resultStatuses = result.statuses;
      retryContainer.retryButtons = [];
      retryContainer.filterButtons = [providerFilter];
    }
  };
  document.querySelector = selector => selector === '#searchProviderFilters' ? retryContainer : selector === '#searchStatus' ? status : null;
  document.querySelectorAll = selector => retryContainer.querySelectorAll(selector.replace('#searchProviderFilters ', ''));
  const focusStart = bridge.indexOf('function restoreSearchRetryFocus(');
  const focusEnd = bridge.indexOf('\n  async function retrySearchProvider(', focusStart);
  env.restoreSearchRetryFocus = vm.runInNewContext(`(${bridge.slice(focusStart, focusEnd).trim()})`, env);
  const retryStart = bridge.indexOf('async function retrySearchProvider(');
  const retryEnd = bridge.indexOf('\n  function applyResults(', retryStart);
  const retry = vm.runInNewContext(`(${bridge.slice(retryStart, retryEnd).trim()})`, env);

  await retry('miruro', initialButton);
  assert.equal(retryContainer.retryButtons.length, 0, 'a ready response removes the retry control');
  assert.equal(document.activeElement, providerFilter,
    'a complete result moves focus to its supplier filter after the retry control disappears');
  assert.deepEqual(env.resultItems.map(item => item.id), ['fresh']);
  const stillFailedRetryButton = { dataset: { retryProvider: 'miruro' }, focus() { document.activeElement = this; } };
  retryContainer.retryButtons = [stillFailedRetryButton];
  document.activeElement = initialButton;
  env.restoreSearchRetryFocus('miruro');
  assert.equal(document.activeElement, stillFailedRetryButton,
    'the same bridge helper prefers an available retry control after a failed or partial rerender');
});

test('incomplete provider retry keeps previous rows until a complete response arrives', async () => {
  const status = { textContent: '기존 검색 상태', setAttribute(name, value) { this[name] = value; } };
  const baseItems = [{ provider: 'miruro', id: 'old' }, { provider: 'reanime', id: 'kept' }];
  const retryRun = { items: [], statuses: [{ provider: 'miruro', state: 'failed', attempts: 1, successes: 0, failures: 1, failureKinds: ['network'] }] };
  const env = {
    state: { contentSourceMode: 'integrated', source: 'reanime' },
    currentSearchQuery: '작품 검색',
    currentSearchStatuses: [
      { provider: 'miruro', state: 'partial', attempts: 2, successes: 1, failures: 1, failureKinds: ['timeout'] },
      { provider: 'reanime', state: 'ready', attempts: 1, successes: 1, failures: 0 }
    ],
    currentSearchItems: baseItems,
    currentSearchTitleVariantEvidence: [{ term: '검증된 제목', kind: 'anilist', identity: {
      anilistId: 502, title_english: '검증된 제목'
    } }],
    activeIntegratedSearchRetryProvider: null,
    activeIntegratedSearchController: null,
    doSearch: {},
    AbortController, document: { activeElement: null },
    contentSearchProviders: () => ['reanime', 'miruro'],
    LilacIntegratedSearch: {
      searchProviders: async () => retryRun,
      mergeProviderRetryResults
    },
    SOURCE_LABELS: { miruro: 'Miruro' },
    $: () => status,
    setIntegratedSearchStatus: (message, state, busy) => Object.assign(status, { textContent: message, state, busy }),
    applyIntegratedSearchResult: result => { env.applied = result; },
    renderIntegratedSearchFilters() {},
    updateIntegratedSearchStatus() {},
    window: { lilac: { providerCatalog: (...args) => args } },
    searchKoreanCatalog() {}
  };
  const start = app.indexOf('async function retryIntegratedSearchProvider(');
  const end = app.indexOf('\nasync function loadIntegratedSearchTitleVariants(', start);
  const retry = vm.runInNewContext(`(${app.slice(start, end).trim()})`, env);
  await retry('miruro');

  assert.deepEqual(env.applied.items.map(result => result.id), ['kept', 'old']);
  assert.equal(env.applied.statuses.find(item => item.provider === 'miruro').state, 'partial');
  assert.deepEqual(env.applied.statuses.find(item => item.provider === 'miruro').failureKinds, ['timeout', 'network']);
  assert.deepEqual(env.applied.titleVariantEvidence, [{ term: '검증된 제목', kind: 'anilist', identity: {
    anilistId: '502', title: '검증된 제목'
  } }]);
});

test('leaving search during a provider retry aborts it and ignores a late response', async () => {
  let finishRetry;
  const retryResponse = new Promise(resolve => { finishRetry = resolve; });
  const status = { textContent: 'Miruro 다시 검색 중', attributes: { 'aria-busy': 'true' },
    getAttribute(name) { return this.attributes[name] ?? null; },
    setAttribute(name, value) { this.attributes[name] = String(value); } };
  const applied = [];
  const env = {
    state: { contentSourceMode: 'integrated', source: 'reanime' },
    currentSearchQuery: '검색 중인 작품',
    currentSearchStatuses: [{ provider: 'miruro', state: 'failed' }],
    currentSearchItems: [{ provider: 'reanime', id: 'keep' }],
    currentSearchTitleVariantEvidence: [],
    activeIntegratedSearchRetryProvider: null,
    activeIntegratedSearchController: null,
    doSearch: {}, AbortController, document: { activeElement: null },
    contentSearchProviders: () => ['reanime', 'miruro'],
    LilacIntegratedSearch: {
      searchProviders: () => retryResponse,
      mergeProviderRetryResults
    },
    SOURCE_LABELS: { miruro: 'Miruro' },
    $: selector => selector === '#searchStatus' ? status : null,
    setIntegratedSearchStatus(message, state, busy) {
      status.textContent = message;
      status.state = state;
      status.setAttribute('aria-busy', String(busy));
    },
    applyIntegratedSearchResult: result => applied.push(result),
    renderIntegratedSearchFilters() {}, updateIntegratedSearchStatus() {},
    window: { lilac: { providerCatalog: (...args) => args } },
    searchKoreanCatalog() {}
  };
  const retryStart = app.indexOf('async function retryIntegratedSearchProvider(');
  const retryEnd = app.indexOf('\nasync function loadIntegratedSearchTitleVariants(', retryStart);
  const retry = vm.runInNewContext(`(${app.slice(retryStart, retryEnd).trim()})`, env);
  const pending = retry('miruro');
  const controller = env.activeIntegratedSearchController;
  assert.ok(controller);
  assert.equal(controller.signal.aborted, false);

  const invalidateStart = app.indexOf('function invalidateIntegratedSearch(');
  const invalidateEnd = app.indexOf('\n', invalidateStart);
  const invalidate = vm.runInNewContext(`(${app.slice(invalidateStart, invalidateEnd).trim()})`, env);
  invalidate();
  assert.equal(controller.signal.aborted, true, 'leaving the search aborts its provider retry');

  finishRetry({ items: [{ provider: 'miruro', id: 'late' }], statuses: [{ provider: 'miruro', state: 'ready' }] });
  await pending;
  assert.equal(applied.length, 0, 'a late retry response cannot repaint the departed search screen');
  assert.equal(env.activeIntegratedSearchRetryProvider, null);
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
  assert.match(cardSource, /variant:'제목 변형 일치'/,
    'verified title-variant matches have a visible and accessible relevance label');
  assert.match(cardSource, /originalTitleOf\(a\),searchMatchLabel,integratedSourceNames/,
    'screen readers hear whether a result matched by alias, initials, or typo');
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
