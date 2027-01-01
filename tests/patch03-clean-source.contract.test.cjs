'use strict';

const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { test } = require('node:test');

const sourceRoot = process.env.PATCH03_SOURCE_ROOT ? path.resolve(process.env.PATCH03_SOURCE_ROOT) : '';
const runtimeAsar = process.env.PATCH03_SOURCE_ASAR ? path.resolve(process.env.PATCH03_SOURCE_ASAR) : '';
const asar = runtimeAsar ? require('@electron/asar') : null;
const cleanSourceOnly = sourceRoot || runtimeAsar ? undefined : 'run with PATCH03_SOURCE_ROOT or PATCH03_SOURCE_ASAR';
const read = relative => runtimeAsar
  ? asar.extractFile(runtimeAsar, relative.replaceAll('\\', '/')).toString('utf8')
  : fs.readFileSync(path.join(sourceRoot, relative), 'utf8');
const loadIntegratedSearch = () => {
  if (!runtimeAsar) return require(path.join(sourceRoot, 'src', 'integrated-search.js'));
  const module = { exports: {} };
  new Function('module', 'exports', read('src/integrated-search.js'))(module, module.exports);
  return module.exports;
};

class FakeClassList {
  constructor(values = []) { this.values = new Set(values); }
  add(value) { this.values.add(value); }
  remove(value) { this.values.delete(value); }
  contains(value) { return this.values.has(value); }
  toggle(value, force) {
    const next = force === undefined ? !this.values.has(value) : Boolean(force);
    if (next) this.values.add(value); else this.values.delete(value);
    return next;
  }
}

class FakeElement {
  constructor(tagName = 'div', register = () => {}) {
    this.tagName = tagName.toUpperCase();
    this.children = [];
    this.parentElement = null;
    this.attributes = new Map();
    this.dataset = {};
    this.listeners = new Map();
    this.classList = new FakeClassList();
    this.className = '';
    this.value = '';
    this.textContent = '';
    this.disabled = false;
    this.open = false;
    this.isConnected = true;
    this._id = '';
    this._register = register;
  }
  set id(value) { this._id = String(value); this._register(this); }
  get id() { return this._id; }
  setAttribute(name, value) { this.attributes.set(name, String(value)); }
  getAttribute(name) { return this.attributes.get(name) ?? null; }
  addEventListener(name, callback) { this.listeners.set(name, callback); }
  append(...nodes) {
    for (const node of nodes) {
      if (!node) continue;
      node.parentElement = this;
      this.children.push(node);
    }
  }
  replaceChildren(...nodes) { this.children = []; this.append(...nodes); }
  insertAdjacentElement(_where, node) { this.append(node); return node; }
  before(node) {
    if (!this.parentElement) return;
    node.parentElement = this.parentElement;
    const siblings = this.parentElement.children;
    siblings.splice(siblings.indexOf(this), 0, node);
  }
  remove() {
    if (this.parentElement) this.parentElement.children = this.parentElement.children.filter(item => item !== this);
    this.isConnected = false;
  }
  click() { if(this.disabled)return;this.listeners.get('click')?.({ target: this, currentTarget: this, stopPropagation() {} }); }
  matches(selector) {
    if (selector === 'button') return this.tagName === 'BUTTON';
    if (selector === '.search-provider-chip') return this.className === 'search-provider-chip';
    if (selector === '.search-provider-retry') return this.className === 'search-provider-retry';
    if (selector.startsWith('[data-retry-provider="') && selector.endsWith('"]'))
      return this.dataset.retryProvider === selector.slice(21, -2);
    if (selector === 'option[value="integrated"]') return this.tagName === 'OPTION' && this.value === 'integrated';
    if (selector === 'button[data-value="integrated"]') return this.tagName === 'BUTTON' && this.dataset.value === 'integrated';
    if (selector === '[data-provider-source][aria-pressed="true"]') return this.dataset.providerSource != null && this.attributes.get('aria-pressed') === 'true';
    if (selector === '[data-provider-source]') return this.dataset.providerSource != null;
    if (selector === '.detail-source-picker') return this.className.split(/\s+/).includes('detail-source-picker');
    if (selector === '.detail-actions') return this.className.split(/\s+/).includes('detail-actions');
    if (selector === '.detail-meta') return this.className.split(/\s+/).includes('detail-meta');
    return false;
  }
  querySelectorAll(selector) {
    const found = [];
    const visit = parent => {
      for (const child of parent.children) {
        if (child.matches(selector)) found.push(child);
        visit(child);
      }
    };
    visit(this);
    return found;
  }
  querySelector(selector) { return this.querySelectorAll(selector)[0] || null; }
}

function makeBridgeContext(api, options = {}) {
  const byId = new Map();
  const register = element => { if (element.id) byId.set(element.id, element); };
  const element = (id, tag = 'div') => { const item = new FakeElement(tag, register); item.id = id; return item; };
  const sourceSelect = element('contentSource', 'select');
  const sourceChoices = element('sourceChoices');
  const searchStatus = element('searchStatus');
  const searchGrid = element('searchGrid');
  const detailContent = element('detailContent');
  const detailMeta = new FakeElement('div', register); detailMeta.className = 'detail-meta';
  const detailActions = new FakeElement('div', register); detailActions.className = 'detail-actions';
  detailContent.append(detailMeta, detailActions);
  const detailDialog = element('detailDialog'); detailDialog.open = true;
  const searchView = element('searchView'); searchView.classList.add('active');
  const pageSearch = element('pageSearch', 'input');
  const globalSearch = element('globalSearch', 'input');
  const elements = new Map([
    ['#contentSource', sourceSelect], ['#sourceChoices', sourceChoices], ['#searchStatus', searchStatus],
    ['#searchGrid', searchGrid], ['#detailContent', detailContent], ['#detailDialog', detailDialog],
    ['#searchView', searchView], ['#pageSearch', pageSearch], ['#globalSearch', globalSearch]
  ]);
  const calls = { catalog: [], originalSearch: [], details: [], cards: [], timers: [] };
  const storage = new Map([['contentSource', 'integrated'], ['contentSourceProvider', 'reanime']]);
  const localStorage = {
    getItem(key) { return storage.has(key) ? storage.get(key) : null; },
    setItem(key, value) { storage.set(key, String(value)); },
    removeItem(key) { storage.delete(key); }
  };
  let filterRoot = null;
  const document = {
    querySelector(selector) {
      if (elements.has(selector)) return elements.get(selector);
      if (selector === '#searchProviderFilters') return filterRoot;
      if (selector === '#filterMore' || selector === '#filterBar' || selector === '#filterPanel') return null;
      if (selector === '#detailContent .detail-actions') return detailContent.querySelector('.detail-actions');
      return null;
    },
    querySelectorAll(selector) {
      if (selector === '#detailDialog') return byId.has('detailDialog') ? [byId.get('detailDialog')] : [];
      if (selector === '#searchProviderFilters .search-provider-retry') return filterRoot?.querySelectorAll('.search-provider-retry')||[];
      return [];
    },
    createElement(tag) { return new FakeElement(tag, el => { if (el.id === 'searchProviderFilters') filterRoot = el; }); }
  };
  const anime = provider => ({
    provider,
    id: `${provider}-frieren-s2`,
    mal_id: `${provider}:${provider}-frieren-s2`,
    anilistId: 182255,
    malId: 59978,
    title: 'Frieren Season 2',
    title_english: 'Frieren: Beyond Journey’s End Season 2',
    title_japanese: '葬送のフリーレン 第2期',
    year: 2026,
    type: 'TV',
    availableEpisodeCount: 24
  });
  const results = {
    reanime: [anime('reanime')],
    miruro: [anime('miruro')],
    animenosub: [], ohli24: [], linkani: []
  };
  const window = {
    LilacIntegratedSearch: api,
    lilac: {
      providerCatalog: async (provider, query, _offset, _sort, request) => {
        calls.catalog.push({ provider, query, request });
        return options.providerCatalog ? options.providerCatalog(provider, query, results[provider] || []) : results[provider] || [];
      },
      providerDetail: async item => ({ data: item, episodes: [] }),
      providerResolve: async episode => episode
    },
    doSearch: async query => { calls.originalSearch.push(query); return 'official-search'; },
    openDetail: async id => {
      calls.details.push(id);
      detailDialog.open = true;
      return options.openDetail ? options.openDetail(id) : id;
    },
    syncSettingChoices() {},
    renderCards(_selector, groups) { calls.cards.push(groups); },
    rememberAnime() {},
    titleOf: item => item.title,
    cancelPendingPlaybackLookups() {},
    saveRecentSearch() {},
    switchView(view) { searchView.classList.toggle('active', view === 'search'); },
    showHomeList(list) { this.switchView('search'); this.renderCards('#searchGrid', list); },
    toast() {},
    location: { reload() { calls.reloaded = (calls.reloaded || 0) + 1; } }
  };
  const context = vm.createContext({
    window,
    document,
    localStorage,
    AbortController,
    setTimeout(callback, delay) { calls.timers.push({ callback, delay }); return calls.timers.length; }
  });
  vm.runInContext('this.window=window;', context);
  vm.runInContext(read('src/patch03-bridge.js'), context, { filename: 'src/patch03-bridge.js' });
  return { context, window, document, calls, storage, elements, sourceSelect, detailContent, detailDialog, searchView };
}

test('runtime contract suite reads an explicit source tree or packaged ASAR', { skip: cleanSourceOnly }, () => {
  assert.ok(read('package.json').includes('LilacAnime'));
});
test('Patch 03 manifest SHA pins every current runtime module source', () => {
  const repoRoot = path.resolve(__dirname, '..');
  const manifest = JSON.parse(fs.readFileSync(path.join(repoRoot, 'patches', 'patch03', 'manifest.json'), 'utf8'));
  assert.ok(Array.isArray(manifest.runtimeModules) && manifest.runtimeModules.length > 0,
    'the shared manifest must list runtime modules');
  for (const entry of manifest.runtimeModules) {
    const sourcePath = path.join(repoRoot, ...entry.source.split('/'));
    assert.ok(fs.existsSync(sourcePath), `runtime source exists: ${entry.source}`);
    const sourceBytes = fs.readFileSync(sourcePath);
    const actual = createHash('sha256').update(sourceBytes).digest('hex').toUpperCase();
    assert.equal(entry.sha256.toUpperCase(), actual, `manifest pins exact source bytes: ${entry.source}`);
  }
});
test('pinned official IPC signatures stay the boundary for catalog, detail, and resolve', { skip: cleanSourceOnly }, () => {
  const preload = read('electron/preload.cjs');
  const main = read('electron/main.cjs');
  const bridge = read('src/patch03-bridge.js');
  assert.match(preload, /(?:function providerCatalog\(provider, query = '', offset = 0, sort = '', options = \{\}\)\s*\{\s*return cancelableSearchInvoke|providerCatalog:\s*\(provider, query = '', offset = 0, sort = '', options = \{\}\)\s*=> dinoSearchInvoke)\('provider:catalog'/,
    'catalog requests retain their cancellable provider IPC contract');
  for (const [name, channel] of [['providerDetail', 'provider:detail'], ['providerResolve', 'provider:resolve']]) {
    assert.match(preload, new RegExp(`${name}:[\\s\\S]{0,180}?ipcRenderer\\.invoke\\('${channel}'`));
    assert.ok(main.includes(`ipcMain.handle('${channel}'`), `${channel} remains in official main`);
    assert.ok(bridge.includes(name), `${name} remains in the Patch 03 bridge`);
  }
  assert.match(read('src/app.js'), /window\.lilac\.providerResolve\(ep\)/);
});

test('the patch preserves the official detail dialog and exposes one integrated setting', { skip: cleanSourceOnly }, () => {
  const html = read('src/index.html');
  const app = read('src/app.js');
  assert.equal((html.match(/id="detailDialog"/g) || []).length, 1);
  assert.equal((html.match(/option value="integrated"/g) || []).length, 1);
  assert.equal((html.match(/button data-value="integrated"/g) || []).length, 1);
  assert.match(html, /integrated-search\.js[\s\S]*app\.js[\s\S]*patch03-bridge\.js/);
  assert.match(app, /LilacIntegratedSearch\?\.initializeSourceSettings\(localStorage\)/);
  assert.match(app, /LilacIntegratedSearch\?\.officialSourceForState\?\.\(dinoSourceSettings, savedContentSource\)/);
  const bridge = read('src/patch03-bridge.js');
  assert.match(bridge, /saveSourceSelection\(localStorage, selected\)/);
  assert.doesNotMatch(bridge, /localStorage\.setItem\('contentSource', 'integrated'\)/);
});

test('the same official identity is grouped while different seasons remain separate', { skip: cleanSourceOnly }, () => {
  const { PROVIDERS, groupResults } = loadIntegratedSearch();
  assert.deepEqual(PROVIDERS, ['reanime', 'miruro', 'animenosub']);
  assert.equal(PROVIDERS.includes('linkkf'), false);
  const grouped = groupResults([
    { provider: 'reanime', id: 'r-s2', mal_id: 'reanime:r-s2', anilistId: 182255, malId: 59978, title: 'Frieren S2', year: 2026, type: 'TV' },
    { provider: 'miruro', id: 'm-s2', mal_id: 'miruro:m-s2', anilistId: 182255, malId: 59978, title: 'Frieren Season 2', year: 2026, type: 'TV' },
    { provider: 'reanime', id: 'r-s1', mal_id: 'reanime:r-s1', anilistId: 154587, malId: 52991, title: 'Frieren', year: 2023, type: 'TV' }
  ]);
  assert.equal(grouped.length, 2);
  assert.equal(grouped.find(item => item.sourceItems.length === 2).sourceItems.length, 2);
});

test('bridge performs integrated search through the three approved catalog calls and keeps individual mode delegated', { skip: cleanSourceOnly }, async () => {
  const app = makeBridgeContext(loadIntegratedSearch());
  await app.window.doSearch('Frieren Season 2');
  assert.equal(app.storage.get('contentSource'), 'reanime', 'legacy integrated mode is restored to its original provider');
  assert.equal(app.storage.get('lilacDinoPatch.searchMode'), 'integrated');
  assert.deepEqual([...new Set(app.calls.catalog.map(call => call.provider))].sort(), ['animenosub', 'miruro', 'reanime']);
  assert.equal(app.calls.catalog.some(call => call.provider === 'linkkf'), false);
  const snapshot = app.window.__dinoPatch03Bridge.getSearchSnapshot();
  assert.equal(snapshot.length, 1);
  assert.deepEqual(snapshot[0].sourceItems.map(item => item.provider).sort(), ['miruro', 'reanime']);
  app.sourceSelect.onchange({ target: { value: 'ohli24' } });
  assert.equal(app.storage.get('contentSource'), 'ohli24');
  assert.equal(app.storage.get('contentSourceProvider'), 'ohli24');
  const callsBeforeIndividualSearch = app.calls.catalog.length;
  await app.window.doSearch('individual query');
  assert.deepEqual(app.calls.originalSearch, ['individual query']);
  assert.equal(app.calls.catalog.length, callsBeforeIndividualSearch);
  app.sourceSelect.onchange({ target: { value: 'integrated' } });
  assert.equal(app.storage.get('contentSource'), 'ohli24', 'integrated mode must not overwrite the official provider setting');
  assert.equal(app.storage.get('lilacDinoPatch.searchMode'), 'integrated');
  assert.equal(app.storage.get('contentSourceProvider'), 'ohli24');
  assert.equal(app.calls.timers.at(-1).delay, 600);
});

test('group source selection calls the original detail entry point and renders one picker in the same dialog', { skip: cleanSourceOnly }, async () => {
  const app = makeBridgeContext(loadIntegratedSearch());
  await app.window.doSearch('Frieren Season 2');
  await app.window.openDetail('reanime:reanime-frieren-s2');
  assert.equal(app.calls.details.length, 1);
  assert.equal(app.document.querySelectorAll('#detailDialog').length, 1);
  const pickers = app.detailContent.querySelectorAll('.detail-source-picker');
  assert.equal(pickers.length, 1);
  const choices = pickers[0].querySelectorAll('[data-provider-source]');
  assert.equal(choices.length, 2);
  assert.ok(choices.every(button => !/\d+화/.test(button.textContent)), 'catalog episode estimates must not be shown as loaded episode counts');
  choices.find(button => button.dataset.providerSource === 'miruro:miruro-frieren-s2').click();
  await Promise.resolve();
  assert.equal(app.calls.details.at(-1), 'miruro:miruro-frieren-s2');
  assert.equal(app.detailContent.querySelectorAll('.detail-source-picker').length, 1);
  assert.equal(app.detailDialog.open, true);
});

test('a provider filter selects that provider as the initial detail source', { skip: cleanSourceOnly }, async () => {
  const app = makeBridgeContext(loadIntegratedSearch());
  await app.window.doSearch('Frieren Season 2');
  assert.equal(app.document.querySelector('#searchProviderFilters').getAttribute('role'), 'group');
  app.document.querySelector('#searchProviderFilters').querySelectorAll('button')
    .find(button => button.dataset.provider === 'miruro').click();

  await app.window.openDetail('reanime:reanime-frieren-s2');

  assert.equal(app.calls.details.at(-1), 'miruro:miruro-frieren-s2');
  assert.equal(app.detailContent.querySelector('[data-provider-source][aria-pressed="true"]')?.dataset.providerSource,
    'miruro:miruro-frieren-s2');
});

test('provider failures remain distinct from empty results and do not suppress healthy providers', { skip: cleanSourceOnly }, async () => {
  const api = loadIntegratedSearch();
  const app = makeBridgeContext(api);
  let failMiruroOnce = true;
  let failAnimenosubOnce = true;
  let releaseMiruroRetry;
  const miruroRetryGate = new Promise(resolve => { releaseMiruroRetry = resolve; });
  const reanime = {
    provider: 'reanime', id: 'known-title', mal_id: 'reanime:known-title', anilistId: 999001,
    title: 'Independent result', year: 2025, type: 'TV'
  };
  const miruro = { ...reanime, provider: 'miruro', id: 'miruro-known-title', mal_id: 'miruro:miruro-known-title' };
  app.window.lilac.providerCatalog = async (provider, query) => {
    app.calls.catalog.push({ provider, query });
    if (provider === 'miruro' && failMiruroOnce) { failMiruroOnce = false; throw new Error('test-only provider failure'); }
    if (provider === 'miruro') return miruroRetryGate;
    if (provider === 'animenosub' && failAnimenosubOnce) { failAnimenosubOnce = false; throw new Error('test-only provider failure'); }
    if (provider === 'reanime') return [reanime];
    return [];
  };
  await app.window.doSearch('Independent result');
  assert.ok(app.window.__dinoPatch03Bridge.getSearchSnapshot().some(group => group.title === 'Independent result'));
  const statuses = app.document.querySelector('#searchProviderFilters').querySelectorAll('button');
  assert.ok(statuses.some(button => button.dataset.provider === 'miruro' && button.dataset.state === 'failed'));
  assert.ok(statuses.some(button => button.dataset.provider === 'animenosub' && button.dataset.state === 'failed'));
  assert.match(app.document.querySelector('#searchStatus').textContent, /응답 오류: Miruro/);
  const retry = statuses.find(button => button.dataset.retryProvider === 'miruro');
  assert.equal(retry.getAttribute('aria-label'), 'Miruro 공급원 다시 검색');
  retry.click();
  const queuedRetry = statuses.find(button => button.dataset.retryProvider === 'animenosub');
  assert.ok(queuedRetry, 'the second failed provider keeps its own retry action');
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(retry.disabled, true, 'the active provider retry is disabled while its request is pending');
  assert.equal(queuedRetry.disabled, true, 'other provider retries wait instead of aborting the active request');
  queuedRetry.click();
  assert.equal(app.calls.catalog.filter(call => call.provider === 'animenosub').length, 1,
    'a cross-provider click cannot start a competing retry');
  releaseMiruroRetry([miruro]);
  for (let attempt = 0; attempt < 20; attempt++) {
    await new Promise(resolve => setImmediate(resolve));
    if (!app.document.querySelector('#searchProviderFilters').querySelectorAll('button')
      .some(button => button.dataset.retryProvider === 'miruro')) break;
  }
  const afterRetry = app.document.querySelector('#searchProviderFilters').querySelectorAll('button');
  assert.ok(!afterRetry.some(button => button.dataset.retryProvider === 'miruro'),
    'a successful targeted retry removes only the stale failure action');
  assert.ok(afterRetry.some(button => button.dataset.provider === 'miruro' && button.dataset.state === 'ready'),
    'the previously failed supplier is shown as ready after its retry');
  assert.ok(app.window.__dinoPatch03Bridge.getSearchSnapshot().some(group =>
    group.sourceItems.some(item => item.provider === 'reanime')
      && group.sourceItems.some(item => item.provider === 'miruro')),
  'the retried provider is merged with the healthy result without dropping it');
  assert.equal(app.calls.catalog.filter(call => call.provider === 'miruro').length, 2,
    'retry issues one additional request to the failed provider only');
});

test('title variants query ready-empty and skipped providers, avoid failed providers, and remain capped at three terms', { skip: cleanSourceOnly }, async () => {
  const api = loadIntegratedSearch();
  const app = makeBridgeContext(api);
  const calls = [];
  const anchor = { provider: 'reanime', id: 'anchor', mal_id: 'reanime:anchor', anilistId: 888001,
    title: 'Frieren', year: 2025, type: 'TV' };
  app.window.lilac.providerCatalog = async (provider, query) => {
    calls.push({ provider, query });
    if (provider === 'animenosub') throw new Error('test-only failed provider');
    if (provider === 'reanime') return [anchor];
    return [];
  };
  app.window.lilac.titleVariants = async () => ['Frieren EN', '葬送のフリーレン', 'Frieren Japanese', 'extra term ignored'];
  await app.window.doSearch('Frieren Season 2');
  const variantCalls = calls.filter(call => call.query !== 'Frieren Season 2');
  assert.ok(variantCalls.length > 0);
  assert.ok(variantCalls.every(call => call.provider === 'miruro'));
  assert.ok(!variantCalls.some(call => call.query === 'extra term ignored'));
  assert.ok(calls.some(call => call.provider === 'reanime' && call.query === 'Frieren Season 2'));
  assert.ok(calls.some(call => call.provider === 'animenosub' && call.query === 'Frieren Season 2'));
  assert.ok(!variantCalls.some(call => call.provider === 'animenosub'));
});

test('leaving integrated search aborts pending title evidence without starting fallback requests', { skip: cleanSourceOnly }, async () => {
  const api = loadIntegratedSearch();
  const app = makeBridgeContext(api);
  let evidenceSignal = null, fallbackLookups = 0;
  api.searchProviders = async options => ({ items: [], statuses: [{ provider: options.providers[0], state: 'ready', count: 0 }] });
  api.providersNeedingTitleVariants = () => ['miruro'];
  app.window.lilac.titleVariantEvidence = (_query, options) => new Promise((_resolve, reject) => {
    evidenceSignal = options.signal;
    options.signal.addEventListener('abort', () => {
      const error = new Error('cancelled title evidence fixture'); error.name = 'AbortError'; reject(error);
    }, { once: true });
  });
  app.window.lilac.titleVariants = async () => { fallbackLookups++; return ['Fallback title']; };

  const searching = app.window.doSearch('cancel title evidence');
  for (let attempt = 0; attempt < 12 && !evidenceSignal; attempt++) await Promise.resolve();
  assert.ok(evidenceSignal, 'identity-backed title lookup should receive the active search signal');
  app.window.switchView('library');
  assert.equal(evidenceSignal.aborted, true, 'leaving the search screen aborts the pending title lookup');
  await searching;
  assert.equal(fallbackLookups, 0, 'cancelled title evidence must not start the legacy fallback request');
});

test('provider switching during title evidence prevents the legacy variant lookup from starting', { skip: cleanSourceOnly }, async () => {
  const api = loadIntegratedSearch();
  const app = makeBridgeContext(api);
  let evidenceSignal = null, fallbackLookups = 0;
  api.searchProviders = async options => ({ items: [], statuses: [{ provider: options.providers[0], state: 'ready', resultCount: 0 }] });
  api.providersNeedingTitleVariants = () => ['miruro'];
  app.window.lilac.titleVariantEvidence = (_query, options) => new Promise((_resolve, reject) => {
    evidenceSignal = options.signal;
    options.signal.addEventListener('abort', () => {
      const error = new Error('cancelled provider switch fixture'); error.name = 'AbortError'; reject(error);
    }, { once: true });
  });
  app.window.lilac.titleVariants = async () => { fallbackLookups++; return ['Fallback title']; };

  const searching = app.window.doSearch('cancel title evidence on provider switch');
  for (let attempt = 0; attempt < 12 && !evidenceSignal; attempt++) await Promise.resolve();
  assert.ok(evidenceSignal, 'identity-backed title lookup receives the active signal');
  app.sourceSelect.onchange({ target: { value: 'miruro' } });
  assert.equal(evidenceSignal.aborted, true, 'provider switch aborts pending identity-backed title lookup');
  await searching;
  assert.equal(fallbackLookups, 0, 'cancelled title evidence cannot start another title lookup');
});

test('switching source mode aborts an in-flight aggregate before its delayed reload', { skip: cleanSourceOnly }, async () => {
  const api = loadIntegratedSearch();
  const app = makeBridgeContext(api);
  let signal = null, finishSearch = null;
  api.searchProviders = options => new Promise(resolve => {
    signal = options.signal;
    finishSearch = resolve;
  });

  const searching = app.window.doSearch('slow query before provider switch');
  for (let attempt = 0; attempt < 8 && !signal; attempt++) await Promise.resolve();
  assert.ok(signal, 'integrated provider aggregation started');
  app.sourceSelect.onchange({ target: { value: 'miruro' } });
  assert.equal(signal.aborted, true, 'changing to a single provider aborts current aggregation before reload');
  assert.match(app.document.querySelector('#searchStatus').textContent, /공급원 전환을 준비/,
    'the search status explains why aggregation stopped while the renderer reloads');
  finishSearch({ items: [], statuses: [{ provider: 'reanime', state: 'ready', resultCount: 0 }] });
  await searching;
  assert.equal(app.calls.cards.length, 0, 'the old aggregate cannot repaint the screen after provider switch');
});

test('opening a source detail aborts an in-flight search before stale results can repaint', { skip: cleanSourceOnly }, async () => {
  const api = loadIntegratedSearch();
  const app = makeBridgeContext(api);
  let signal = null, finishSearch = null;
  api.searchProviders = options => new Promise(resolve => {
    signal = options.signal;
    finishSearch = resolve;
  });

  const searching = app.window.doSearch('slow query before detail source switch');
  for (let attempt = 0; attempt < 8 && !signal; attempt++) await Promise.resolve();
  assert.ok(signal, 'integrated provider aggregation started');
  const detail = app.window.openDetail('reanime:reanime-frieren-s2', { sourceSelection: true });
  assert.equal(signal.aborted, true, 'opening the detail/source picker leaves the pending search flow');
  finishSearch({ items: [], statuses: [{ provider: 'reanime', state: 'ready', resultCount: 0 }] });
  await Promise.all([searching, detail]);
  assert.equal(app.calls.cards.length, 0, 'late search results do not repaint the search screen behind detail');
});

test('Korean integrated searches retry providers skipped for the original query with safe title variants', { skip: cleanSourceOnly }, async () => {
  const api = loadIntegratedSearch();
  const app = makeBridgeContext(api);
  const anchor = { provider: 'reanime', id: 'ko-anchor', mal_id: 'reanime:ko-anchor', anilistId: 1888001,
    title: '한국어 작품', year: 2025, type: 'TV' };
  const variants = ['miruro', 'animenosub'].map(provider => ({ ...anchor, provider, id: `${provider}-anchor`, mal_id: `${provider}:${provider}-anchor` }));
  const calls = [];
  app.window.lilac.providerCatalog = async (provider, query) => {
    calls.push({ provider, query });
    if (query === '한국어 작품') return provider === 'reanime' ? [anchor] : [];
    if (query === 'Korean Work') return variants.filter(item => item.provider === provider);
    return [];
  };
  app.window.lilac.titleVariants = async () => ['Korean Work'];

  await app.window.doSearch('한국어 작품');

  assert.equal(calls.some(call => ['miruro', 'animenosub'].includes(call.provider) && /[가-힣]/.test(call.query)), false,
    'providers that skip Korean catalog queries remain skipped for the original query');
  assert.deepEqual(calls.filter(call => call.query === 'Korean Work').map(call => call.provider).sort(), ['animenosub', 'miruro']);
  const grouped = app.window.__dinoPatch03Bridge.getSearchSnapshot();
  assert.equal(grouped.length, 1);
  assert.deepEqual(grouped[0].sourceItems.map(item => item.provider).sort(), ['animenosub', 'miruro', 'reanime']);
});

test('a delayed old detail cannot replace the most recently selected source picker', { skip: cleanSourceOnly }, async () => {
  const api = loadIntegratedSearch();
  const pending = new Map();
  const app = makeBridgeContext(api, { openDetail: id => new Promise(resolve => pending.set(id, resolve)) });
  await app.window.doSearch('Frieren Season 2');
  const oldDetail = app.window.openDetail('reanime:reanime-frieren-s2');
  const newestDetail = app.window.openDetail('miruro:miruro-frieren-s2');
  for (let attempt = 0; attempt < 10 && pending.size < 2; attempt++) await Promise.resolve();
  assert.equal(pending.size, 2, 'both official detail requests should reach the renderer before either response resolves');
  pending.get('miruro:miruro-frieren-s2')('newest detail');
  await newestDetail;
  assert.equal(app.detailContent.querySelectorAll('.detail-source-picker').length, 1);
  assert.equal(app.detailContent.querySelector('[data-provider-source][aria-pressed="true"]')?.dataset.providerSource, 'miruro:miruro-frieren-s2');
  pending.get('reanime:reanime-frieren-s2')('late detail');
  await oldDetail;
  assert.equal(app.detailContent.querySelectorAll('.detail-source-picker').length, 1);
  assert.equal(app.detailContent.querySelector('[data-provider-source][aria-pressed="true"]')?.dataset.providerSource, 'miruro:miruro-frieren-s2');
});

test('Linkkf stays on the official individual search path and is not aggregated', { skip: cleanSourceOnly }, async () => {
  const app = makeBridgeContext(loadIntegratedSearch());
  app.sourceSelect.onchange({ target: { value: 'linkkf' } });
  assert.equal(app.storage.get('contentSource'), 'linkkf');
  assert.equal(app.storage.get('contentSourceProvider'), 'linkkf');
  await app.window.doSearch('Linkkf query');
  assert.deepEqual(app.calls.originalSearch, ['Linkkf query']);
  assert.equal(app.calls.catalog.length, 0);
  assert.equal(app.window.__dinoPatch03Bridge.providers.includes('linkkf'), false);
});

test('late integrated results cannot overwrite an original home list', { skip: cleanSourceOnly }, async () => {
  const api = loadIntegratedSearch();
  const app = makeBridgeContext(api);
  const pending = [];
  app.window.lilac.providerCatalog = (provider, query, _offset, _sort, options) =>
    new Promise(resolve => pending.push({ provider, query, signal: options?.signal, resolve }));

  const searching = app.window.doSearch('slow integrated query');
  for (let attempt = 0; attempt < 10 && pending.length < api.PROVIDERS.length; attempt++) await Promise.resolve();
  assert.equal(pending.length, api.PROVIDERS.length);

  const homeItems = [{ provider: 'reanime', mal_id: 'home:1', title: 'Home item' }];
  app.window.showHomeList(homeItems, 'All titles');
  assert.ok(pending.every(request => request.signal?.aborted),
    'returning to a home list aborts the packaged bridge provider requests');
  for (const request of pending) request.resolve([]);
  await searching;

  assert.deepEqual(app.calls.cards.at(-1), homeItems);
});
