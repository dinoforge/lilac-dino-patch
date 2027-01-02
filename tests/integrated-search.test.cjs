const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const previewPath = process.env.DINO_COMBINED_PREVIEW_ASAR;
const sourcePath = file => file === 'src/patch03-bridge.js'
  ? path.join(__dirname, '..', 'patches', 'patch03', 'patch03-bridge.js')
  : path.join(__dirname, '..', file);
const readPackageFile = file => previewPath
  ? require('@electron/asar').extractFile(previewPath, file).toString('utf8')
  : fs.readFileSync(sourcePath(file), 'utf8');
const loadCommonJs = source => {
  const module = { exports: {} };
  new Function('module', 'exports', source)(module, module.exports);
  return module.exports;
};
const loadCommonJsWithTurkishLocale = source => {
  const module = { exports: {} };
  const context = vm.createContext({ module, exports: module.exports });
  vm.runInContext("String.prototype.toLocaleLowerCase = function() { return this.replace(/I/g, 'ı').replace(/İ/g, 'i').toLowerCase(); };", context);
  vm.runInContext(source, context);
  return module.exports;
};
const koreanSearch = loadCommonJs(readPackageFile('electron/dino-korean-search.cjs'));
const integratedSearch = loadCommonJs(readPackageFile('src/integrated-search.js'));
const { groupResults, rankGroups, filterGroups, chooseSource, searchProviders, mergeSearchResults,
  mergeProviderRetryResults, providerFailureSummary } = integratedSearch;
const appSource = readPackageFile('src/app.js');
const mainSource = readPackageFile('electron/main.cjs');
const htmlSource = readPackageFile('src/index.html');
const integratedSearchCss = readPackageFile('src/integrated-search.css');
const bridgeSource = readPackageFile('src/patch03-bridge.js');
const rendererOwnsIntegratedSearch = appSource.includes('function detailSourcePickerMarkup(');

function assertBridgeDetailPickerContract() {
  const start = bridgeSource.indexOf('function renderSourcePicker(');
  const end = bridgeSource.indexOf('\n  async function loadVerifiedEpisodeCounts', start);
  assert.ok(start >= 0 && end > start, 'Missing packaged detail source picker');
  const picker = bridgeSource.slice(start, end);
  assert.match(picker, /for \(const item of group\.sourceItems\)/);
  assert.match(picker, /button\.dataset\.providerSource = id/);
  assert.match(picker, /button\.setAttribute\('aria-pressed', String\(id === String\(activeId\)\)\)/);
  assert.doesNotMatch(picker, /sourceSearchStatuses|resultStatuses/);
  assert.match(picker, /window\.openDetail\(id, \{ sourceSelection: true \}\)/);
}

const item = (provider, id, values = {}) => ({ provider, mal_id: `${provider}:${id}`, title: '같은 제목', ...values });

test('integrated provider allowlist is three while original standalone and work-index sources remain supported', async () => {
  assert.deepEqual(integratedSearch.PROVIDERS, ['reanime', 'miruro', 'animenosub']);
  assert.equal(Object.isFrozen(integratedSearch.PROVIDERS), true);
  assert.deepEqual(integratedSearch.OFFICIAL_SOURCES,
    ['reanime', 'miruro', 'animenosub', 'ohli24', 'linkani', 'linkkf']);
  assert.deepEqual(integratedSearch.WORK_INDEX_PROVIDERS,
    ['reanime', 'miruro', 'animenosub', 'ohli24', 'linkani']);
  assert.ok(bridgeSource.includes('const singleSources = Array.isArray(api?.OFFICIAL_SOURCES)'),
    'official individual-provider selection reads the full source list from the bridge');
  assert.ok(bridgeSource.includes("selected !== 'integrated' && !singleSources.includes(selected)"),
    'the integrated-provider reduction does not remove official individual modes');
  for (const provider of ['ohli24', 'linkani', 'linkkf'])
    assert.match(htmlSource, new RegExp(`(?:data-value|option value)="${provider}"`, 'i'));
  for (const provider of integratedSearch.OFFICIAL_SOURCES) {
    let standaloneCalls = 0;
    const result = await searchProviders({ providers: [provider], query: 'official individual search',
      search: async requested => { standaloneCalls++; assert.equal(requested, provider); return []; },
      localSearch: async () => null
    });
    assert.equal(standaloneCalls, 1);
    assert.equal(result.statuses[0].provider, provider);
  }
  assert.deepEqual(integratedSearch.providersNeedingTitleVariants({
    items: [item('ohli24', 'official', { title: '한국 공식 검색 결과' })],
    statuses: [{ provider: 'ohli24', state: 'ready', resultCount: 1 }]
  }, ['ohli24'], '한국 공식 검색 결과'), [],
  'the original individual provider search remains eligible for its own Korean-title match');
});

test('search suggestions match Japanese kana, Korean initials, English aliases, and one typo', () => {
  const candidates = [
    { provider: 'reanime', id: 'detective', title: '명탐정 코난', title_english: 'Detective Conan',
      title_japanese: '名探偵コナン', synonyms: ['Case Closed'], year: 1996, type: 'TV' },
    { provider: 'miruro', id: 'frieren', title: 'フリーレン', title_english: 'Frieren', year: 2023, type: 'TV' },
    { provider: 'animenosub', id: 'other', title: '다른 작품', title_english: 'Another Work' }
  ];

  const initials = integratedSearch.searchAutocompleteRows('ㅁㅌㅈㅋㄴ', candidates);
  assert.equal(initials.anime[0].query, '명탐정 코난');
  assert.equal(initials.anime[0].detail, '1996 · TV');
  assert.equal(integratedSearch.searchAutocompleteRows('ふりーれん', candidates).anime[0].query, 'フリーレン');
  assert.equal(integratedSearch.searchAutocompleteRows('detectiv', candidates).anime[0].query, '명탐정 코난');

  const recent = integratedSearch.searchAutocompleteRows('', candidates,
    ['Case Closed', ' case closed ', 'Frieren', 'A '.repeat(150)], 3);
  assert.deepEqual(recent.recent.map(row => row.query), ['Case Closed', 'Frieren', 'A '.repeat(150).slice(0, 200)]);
  assert.deepEqual(recent.anime, []);
});

test('integrated search dispatches and title-variant fallback stay inside the three-provider allowlist', async () => {
  const initialCalls = [];
  const first = await searchProviders({
    providers: integratedSearch.PROVIDERS,
    query: '한국어 제목',
    search: async (provider, query) => { initialCalls.push(`${provider}:${query}`); return []; },
    localSearch: async () => null
  });
  assert.deepEqual(initialCalls, ['reanime:한국어 제목'],
    'Korean unsupported-query providers are skipped during the first request');
  const missing = integratedSearch.providersNeedingTitleVariants(first, integratedSearch.PROVIDERS, '한국어 제목');
  assert.deepEqual(missing, integratedSearch.PROVIDERS);
  const fallbackCalls = [];
  await searchProviders({
    providers: missing, query: '', terms: ['Original English Title', '日本語の原題'],
    search: async (provider, query) => { fallbackCalls.push(`${provider}:${query}`); return []; },
    localSearch: async () => null
  });
  assert.equal(fallbackCalls.length, 6);
  assert.deepEqual([...new Set(fallbackCalls.map(call => call.split(':')[0]))].sort(),
    ['animenosub', 'miruro', 'reanime']);
  assert.equal(fallbackCalls.some(call => /^(?:ohli24|linkani):/.test(call)), false);
  assert.equal(integratedSearch.providerConnectionDiagnostics({
    statuses: [...integratedSearch.OFFICIAL_SOURCES.map(provider => ({ provider, state: 'ready' }))]
  }).some(row => ['ohli24', 'linkani', 'linkkf'].includes(row.provider)), false);
});

test('legacy integrated cache does not surface excluded providers and preserves shared title data', () => {
  const { createWorkIndex, WORK_INDEX_KEY } = integratedSearch;
  const values = new Map();
  const storage = { getItem: key => values.get(key) || null, setItem: (key, value) => values.set(key, String(value)) };
  const sources = ['reanime', 'miruro', 'animenosub', 'ohli24', 'linkani'].map((provider, index) => ({
    provider, id: `legacy-${index}`, mal_id: `${provider}:legacy-${index}`,
    title: `Source ${provider}`, title_english: 'Shared English Title',
    anilistId: 818181, year: 2026, type: 'TV'
  }));
  values.set(WORK_INDEX_KEY, JSON.stringify({
    version: 1,
    works: [{ id: 'legacy-work', sources, names: ['Saved shared title', 'Manual alias'],
      titles: { ko: '저장한 한국어 제목', koSource: 'manual', koCheckedAt: 1900000000000, manual: true },
      checkedAt: 1900000000000, attemptedAt: 1900000000000, outcome: 'verified', updatedAt: 1900000000000 }],
    searches: [{ query: 'old integrated query', time: 1900000000000,
      sourceIds: sources.map(source => `${source.provider}:${source.mal_id}`),
      statuses: sources.map(source => ({ provider: source.provider, state: 'ready', resultCount: 1 })) }]
  }));
  const index = createWorkIndex(storage, { clock: () => 1900000000001 });
  const anchor = index.find(sources[0]);
  assert.deepEqual(anchor.sources.map(source => source.provider).sort(),
    ['animenosub', 'linkani', 'miruro', 'ohli24', 'reanime'],
    'provider identity history stays intact for the original individual-source features');
  assert.deepEqual([...new Set(groupResults(anchor.sources).flatMap(group => group.sourceItems.map(source => source.provider)))].sort(),
    ['animenosub', 'miruro', 'reanime'],
    'integrated result grouping still exposes only the three supported sources');
  assert.equal(anchor.titles.ko, '저장한 한국어 제목');
  assert.equal(anchor.titles.manual, true);
  assert.ok(anchor.names.includes('Manual alias'));
  assert.equal(index.readSearch('old integrated query'), null,
    'old five-source result snapshots are rerun and never shown as current integrated results');
  assert.equal(JSON.parse(values.get(WORK_INDEX_KEY)).works[0].sources.length, 5,
    'opening the cache does not rewrite or erase the original user-owned snapshot');

  const partialMigrationValues = new Map();
  const partialMigrationStorage = { getItem: key => partialMigrationValues.get(key) || null,
    setItem: (key, value) => partialMigrationValues.set(key, String(value)) };
  partialMigrationValues.set(WORK_INDEX_KEY, JSON.stringify({ version: 1,
    works: [{ id: 'allowed-work', sources: [{ provider: 'reanime', id: 'same-local-id',
      mal_id: 'reanime:same-local-id', title: 'Allowed cached work' }] }],
    searches: [{ query: 'stale excluded provider result', time: 1900000000000,
      sourceIds: ['ohli24:same-local-id'],
      statuses: ['reanime', 'miruro', 'animenosub'].map(provider => ({ provider, state: 'ready' })) }]
  }));
  const partiallyMigratedIndex = createWorkIndex(partialMigrationStorage, { clock: () => 1900000000001 });
  assert.equal(partiallyMigratedIndex.readSearch('stale excluded provider result'), null,
    'a filtered provider-local ID cannot collide with and surface an integrated source cache row');

  const currentValues = new Map();
  const currentStorage = { getItem: key => currentValues.get(key) || null,
    setItem: (key, value) => currentValues.set(key, String(value)) };
  const currentIndex = createWorkIndex(currentStorage, { clock: () => 1900000000001 });
  currentIndex.remember({ sourceItems: sources });
  currentIndex.rememberSearch('current integrated query', { items: sources, titleVariantsResolved: true,
    statuses: sources.map(source => ({ provider: source.provider, state: 'ready', resultCount: 1 })) });
  currentIndex.flush();
  const saved = JSON.parse(currentValues.get(WORK_INDEX_KEY));
  assert.equal(saved.searches[0].sourceIds.length, 3);
  assert.deepEqual(saved.searches[0].statuses.map(status => status.provider).sort(),
    ['animenosub', 'miruro', 'reanime']);
  assert.deepEqual(currentIndex.readSearch('current integrated query').items.map(source => source.provider).sort(),
    ['animenosub', 'miruro', 'reanime']);
});

test('integrated search cards preserve long translated titles across two visible lines without changing other catalogs', () => {
  assert.match(integratedSearchCss, /#searchGrid \.anime-card h3\s*\{[^}]*-webkit-line-clamp:2/s);
  assert.match(integratedSearchCss, /#searchGrid \.anime-card h3\s*\{[^}]*overflow-wrap:anywhere/s);
  assert.doesNotMatch(integratedSearchCss, /\.poster-grid \.anime-card h3\s*\{/);
});

test('integrated source filters adapt to two and one column layouts on narrow screens', () => {
  assert.match(integratedSearchCss, /@media\(max-width:650px\)\{\.search-provider-filters\{grid-template-columns:repeat\(2,minmax\(0,1fr\)\)/);
  assert.match(integratedSearchCss, /@media\(max-width:380px\)\{\.search-provider-filters\{grid-template-columns:minmax\(0,1fr\)\}/);
});

test('groups exact AniList identities while retaining each provider item', () => {
  const groups = groupResults([
    item('reanime', 'a', { anilistId: 100, title: '한국어 제목' }),
    item('miruro', 'b', { anilistId: 100, title: 'Same Title' }),
    item('animenosub', 'c', { anilistId: 200, title: '같은 제목' })
  ], 'miruro');

  assert.equal(groups.length, 2);
  assert.equal(groups[0].title, 'Same Title', 'the selected provider supplies the preferred card metadata');
  assert.deepEqual(groups[0].sourceItems.map(source => source.provider), ['miruro', 'reanime']);
  assert.equal(groups[0].sourceCount, 2);
  assert.equal(groups[1].sourceItems.length, 1);
});

test('a unique MAL ID bridges an AniList item and an item without an AniList ID', () => {
  const groups = groupResults([
    item('reanime', 'a', { anilistId: 100, malId: 900 }),
    item('animenosub', 'b', { malId: 900 })
  ]);

  assert.equal(groups.length, 1);
  assert.deepEqual(groups[0].sourceItems.map(source => source.provider), ['reanime', 'animenosub']);
});

test('conflicting external ID aliases cannot merge same-title works and a valid alias is not hidden by an empty primary field', () => {
  const conflict = groupResults([
    item('reanime', 'a', { anilistId: '', anilist_id: 100, title: 'Same Title', year: 2024, type: 'TV' }),
    item('miruro', 'b', { anilistId: 200, title: 'Same Title', year: 2024, type: 'TV' })
  ]);
  assert.equal(conflict.length, 2, 'the hidden AniList ID conflict must prevent a title-only merge');

  const fallback = groupResults([
    item('reanime', 'a', { anilistId: '', anilist_id: 100, malId: 0, mal_id_external: '900', title: 'Native Name', year: 2024, type: 'TV' }),
    item('animenosub', 'b', { anilistId: 100, malId: 900, title: 'English Name', year: 2024, type: 'TV' })
  ]);
  assert.equal(fallback.length, 1);
  assert.deepEqual(fallback[0].preferenceKeys.slice(0, 2), ['mal:900', 'anilist:100']);
  assert.equal(fallback[0].sourceItems.length, 2);
});

test('a compatible source carrying both external IDs joins groups linked by separate IDs', () => {
  const groups = groupResults([
    item('reanime', 'anilist-only', { anilistId: 100, title: '일본어 제목', year: 2024, type: 'TV' }),
    item('animenosub', 'mal-only', { malId: 900, title: 'English listing title', year: 2024, type: 'TV' }),
    item('miruro', 'bridge', { anilistId: 100, malId: 900, title: '공급원 표기 제목', year: 2024, type: 'TV' })
  ]);

  assert.equal(groups.length, 1);
  assert.deepEqual(groups[0].sourceItems.map(source => source.provider).sort(), ['animenosub', 'miruro', 'reanime']);
  assert.deepEqual(groups[0].sourceItems.map(({ provider, mal_id }) => [provider, mal_id]).sort(), [
    ['animenosub', 'animenosub:mal-only'], ['miruro', 'miruro:bridge'], ['reanime', 'reanime:anilist-only']
  ]);
  assert.deepEqual(new Set(groups[0].sourceItems.map(source => source.anilistId).filter(Boolean)), new Set([100]));
  assert.deepEqual(new Set(groups[0].sourceItems.map(source => source.malId).filter(Boolean)), new Set([900]));
});

test('ambiguous MAL bridges stay separate and standalone Linkkf is excluded from aggregation', () => {
  const groups = groupResults([
    item('reanime', 'a', { anilistId: 100, malId: 900 }),
    item('miruro', 'b', { anilistId: 101, malId: 900 }),
    item('linkkf', 'c', { malId: 900 })
  ]);

  assert.equal(groups.length, 2);
  assert.deepEqual(groups.map(group => group.sourceItems.length), [1, 1]);
  assert.equal(groups.flatMap(group => group.sourceItems).some(source => source.provider === 'linkkf'), false);
});

test('same-title seasons and candidates without stable IDs remain separate', () => {
  const groups = groupResults([
    item('reanime', 'season-1', { anilistId: 100 }),
    item('miruro', 'season-2', { anilistId: 101 }),
    item('animenosub', 'unknown-1'),
    item('animenosub', 'unknown-2')
  ]);

  assert.equal(groups.length, 4);
  assert.ok(groups.every(group => group.sourceItems.length === 1));
});

test('synonyms alone never join different works without the same explicit title on both providers', () => {
  const synonymOnly = groupResults([
    item('reanime', 'weak-alias-a', { title: 'First Work', synonyms: ['Common Franchise Alias'], year: 2021, type: 'TV' }),
    item('miruro', 'weak-alias-b', { title: 'Second Work', synonyms: ['Common Franchise Alias'], year: 2021, type: 'TV' })
  ]);
  assert.equal(synonymOnly.length, 2, 'one shared synonym is not enough to merge different provider identities');

  const titleAgainstSynonym = groupResults([
    item('reanime', 'explicit-title', { title: 'First Work', title_english: 'Known English Alias', year: 2021, type: 'TV' }),
    item('miruro', 'weak-cross-alias', { title: 'Second Work', synonyms: ['Known English Alias'], year: 2021, type: 'TV' })
  ]);
  assert.equal(titleAgainstSynonym.length, 2, 'a one-sided synonym cannot establish a cross-provider join');

  const anchoredTitle = groupResults([
    item('reanime', 'anchored-ko', { title: '葬送のフリーレン', title_korean: '장송의 프리렌', year: 2023, type: 'TV' }),
    item('miruro', 'anchored-en', { title: 'Sousou no Frieren', title_korean: '장송의 프리렌', year: 2023, type: 'TV' })
  ]);
  assert.equal(anchoredTitle.length, 1, 'a shared explicit title still connects compatible provider records');
});

test('distinct same-title groups with conflicting formats receive unique detail keys', () => {
  const groups = groupResults([
    item('reanime', 'series-a', { title: 'Twin Name', year: 2024, type: 'TV' }),
    item('animenosub', 'movie-a', { title: 'Twin Name', year: 2024, type: 'Movie' }),
    item('miruro', 'series-b', { title: 'Twin Name', year: 2024, type: 'TV' }),
  ]);

  assert.equal(groups.length, 2);
  assert.equal(new Set(groups.map(group => group.groupKey)).size, 2);
  assert.deepEqual(groups.map(group => group.sourceItems.map(source => source.provider)), [
    ['reanime', 'miruro'],
    ['animenosub']
  ]);
  assert.ok(groups.every(group => group.preferenceKeys.length === 1 && group.preferenceKeys[0] === group.groupKey));
  assert.equal(chooseSource(groups[0], { sourceId: 'reanime:series-a' }).provider, 'reanime');
  assert.equal(chooseSource(groups[1], { sourceId: 'animenosub:movie-a' }).provider, 'animenosub');
});

test('duplicate provider entries collapse by provider item ID, not by title', () => {
  const groups = groupResults([
    item('reanime', 'same', { anilistId: 100, title: '먼저 온 제목' }),
    item('reanime', 'same', { anilistId: 100, title: '늦게 온 중복' }),
    item('reanime', 'different', { anilistId: 100, title: '같은 작품의 다른 항목' })
  ]);

  assert.equal(groups.length, 1);
  assert.equal(groups[0].sourceItems.length, 2);
  assert.equal(groups[0].sourceItems[0].title, '먼저 온 제목');
});

test('provider filters retain groups that include that provider and source choice honors the filter', () => {
  const groups = groupResults([
    item('reanime', 'a', { anilistId: 100 }),
    item('miruro', 'b', { anilistId: 100 }),
    item('ohli24', 'c', { anilistId: 200 })
  ]);
  assert.equal(groups.length, 1, 'excluded providers do not enter integrated result groups');

  const filtered = filterGroups(groups, 'miruro');
  assert.equal(filtered.length, 1);
  assert.equal(chooseSource(filtered[0], { provider: 'miruro', preferredProvider: 'reanime' }).provider, 'miruro');
  assert.equal(chooseSource(filtered[0], { preferredProvider: 'reanime' }).provider, 'reanime');
  assert.equal(chooseSource(filtered[0], { sourceId: 'miruro:b' }).provider, 'miruro');
});

test('source selection disambiguates a provider-local ID collision by provider', () => {
  const sharedId = 'same-local-id';
  const group = { sourceItems: [
    item('reanime', sharedId, { title: 'Shared Work', anilistId: 500 }),
    item('miruro', sharedId, { title: 'Shared Work', anilistId: 500 })
  ] };
  assert.equal(chooseSource(group, { sourceId: sharedId, preferredSourceProvider: 'miruro' }).provider, 'miruro');
  assert.equal(chooseSource(group, { sourceId: sharedId }).provider, 'reanime', 'legacy sourceId-only calls keep the first exact match');
});

test('search checks every provider and records a successful empty result separately from an error', async () => {
  const calls = [];
  const result = await searchProviders({
    providers: ['reanime', 'miruro'],
    query: 'test',
    search: async (provider, query) => {
      calls.push(`${provider}:${query}`);
      if (provider === 'miruro') throw new Error('offline');
      return { data: [] };
    }
  });

  assert.deepEqual(calls, ['reanime:test', 'miruro:test']);
  assert.equal(result.statuses.find(status => status.provider === 'reanime').state, 'ready');
  assert.equal(result.statuses.find(status => status.provider === 'reanime').resultCount, 0);
  assert.equal(result.statuses.find(status => status.provider === 'miruro').state, 'failed');
});

test('Korean query uses the local Korean catalog and skips providers that return newest posts for Korean searches', async () => {
  const calls = [], localCalls = [];
  const result = await searchProviders({
    providers: ['reanime', 'animenosub', 'miruro'],
    query: '한국 제목',
    terms: ['Korean Title'],
    localSearch: async provider => {
      localCalls.push(provider);
      return provider === 'reanime' ? [item('reanime', 'local')] : null;
    },
    search: async (provider, query) => {
      calls.push(`${provider}:${query}`);
      return { data: [item(provider, query)] };
    }
  });

  assert.deepEqual(calls, ['reanime:한국 제목', 'reanime:Korean Title', 'animenosub:Korean Title', 'miruro:Korean Title']);
  assert.deepEqual(localCalls, ['reanime', 'animenosub', 'miruro']);
  assert.equal(result.items.some(anime => anime.mal_id === 'reanime:local'), true);
  assert.equal(result.statuses.find(status => status.provider === 'animenosub').state, 'ready');
});

test('completed Hangul titles stay normal searches while explicit consonant queries use initials', () => {
  for (const query of ['장송의 프리렌', '장송의프리렌', '프리렌', '프리렌 2기']) {
    assert.equal(koreanSearch.isKoreanInitialQuery(query), false, `${query} is a title, not an initial query`);
    assert.equal(integratedSearch.isKoreanInitialQuery(query), false, `${query} reaches provider and title-variant search`);
  }
  for (const query of ['ㅈㅅㅇㅍㄹㄹ', 'ᄌᄉᄋᄑᄅᄅ']) {
    assert.equal(koreanSearch.isKoreanInitialQuery(query), true);
    assert.equal(integratedSearch.isKoreanInitialQuery(query), true);
  }

  const aliasOnlyKoreanTitle = item('reanime', 'frieren-alias', {
    title: 'Frieren', synonyms: ['장송의 프리렌']
  });
  assert.equal(integratedSearch.itemSearchMatch(aliasOnlyKoreanTitle, 'ㅈㅅㅇㅍㄹㄹ'), 'chosung',
    'initial search also checks Korean aliases when the provider title is English');
  assert.equal(rankGroups([groupResults([aliasOnlyKoreanTitle])[0]], 'ㅈㅅㅇㅍㄹㄹ')[0].searchMatchKind, 'chosung');
  assert.equal(integratedSearch.itemSearchMatch(item('reanime', 'frieren-original', {
    title: 'Frieren', originalTitle: '장송의 프리렌'
  }), '장송의 프리렌'), 'alias', 'provider originalTitle fields are searchable as title aliases');

  const catalog = [
    { provider: 'reanime', mal_id: 'reanime:frieren', title: 'Frieren', title_korean: '장송의 프리렌', anilistId: 100 },
    { provider: 'reanime', mal_id: 'reanime:season-2', title: 'Frieren Season 2', title_korean: '프리렌 2기', anilistId: 200 }
  ];
  assert.deepEqual(koreanSearch.searchCatalogKorean('장송의 프리렌', catalog).map(row => row.anilistId), [100]);
  assert.deepEqual(koreanSearch.searchCatalogKorean('장송의프리렌', catalog).map(row => row.anilistId), [100]);
  assert.deepEqual(koreanSearch.searchCatalogKorean('프리렌', catalog).map(row => row.anilistId), [100, 200]);
  assert.deepEqual(koreanSearch.searchCatalogKorean('프리렌 2기', catalog).map(row => row.anilistId), [200]);
  assert.deepEqual(koreanSearch.searchCatalogKorean('ㅈㅅㅇㅍㄹㄹ', catalog).map(row => row.anilistId), [100]);
  assert.deepEqual(koreanSearch.searchCatalogKorean('장송의 프리랜', catalog).map(row => row.anilistId), [100]);

  const calls = [];
  return searchProviders({
    providers: ['reanime'], query: '장송의 프리렌',
    search: async (provider, query) => { calls.push(`${provider}:${query}`); return { data: [] }; }
  }).then(() => {
    assert.ok(calls.includes('reanime:장송의 프리렌'), 'the raw Korean title reaches its provider');
  });
});

test('catalog search reuses static keys while observing title and catalog refreshes', () => {
  const catalog = [{ provider: 'reanime', mal_id: 'reanime:frieren', title: 'Frieren' }];
  let cachedTitle = '장송의 프리렌';
  assert.equal(koreanSearch.searchCatalogKorean('장송의 프리렌', catalog, () => cachedTitle).length, 1);

  cachedTitle = '새 한국 제목';
  assert.equal(koreanSearch.searchCatalogKorean('장송의 프리렌', catalog, () => cachedTitle).length, 0,
    'the cached catalog index must not freeze changing display-title metadata');
  assert.equal(koreanSearch.searchCatalogKorean('새 한국 제목', catalog, () => cachedTitle).length, 1);

  const refreshedCatalog = [{ ...catalog[0], title_korean: '새 한국 제목' }];
  assert.equal(koreanSearch.searchCatalogKorean('새 한국 제목', refreshedCatalog).length, 1,
    'a replaced catalog snapshot gets its own normalized search index');
  assert.equal(koreanSearch.searchCatalogKorean('장송의 프리렌', refreshedCatalog).length, 0,
    'the previous catalog snapshot cannot leak stale titles into refreshed results');
});

test('Korean catalog deduplicates stable provider IDs before its 60-result cap', () => {
  const catalog = [
    ...Array.from({ length: 65 }, () => ({
      provider: 'reanime', id: 'repeat', title: 'Frieren', title_korean: '장송의 프리렌'
    })),
    { provider: 'reanime', id: 'season-2', title: 'Frieren Season 2', title_korean: '장송의 프리렌 2기' },
    { provider: 'reanime', id: 'special', title: 'Frieren Special', title_korean: '장송의 프리렌 특별편' },
    { provider: 'animenosub', id: 'repeat', title: 'Frieren', title_korean: '장송의 프리렌' },
    { id: 'providerless', title: 'Frieren', title_korean: '장송의 프리렌' },
    { id: 'providerless', title: 'Frieren', title_korean: '장송의 프리렌' }
  ];
  const results = koreanSearch.searchCatalogKorean('장송의 프리렌', catalog);
  assert.deepEqual(results.map(row => [row.provider || '', row.id]), [
    ['reanime', 'repeat'], ['animenosub', 'repeat'], ['', 'providerless'], ['', 'providerless'],
    ['reanime', 'season-2'], ['reanime', 'special']
  ]);
  assert.equal(results.length, 6, 'only duplicates with a stable provider and provider item ID are collapsed');
  assert.equal(results[0].title_korean, '장송의 프리렌');
});

test('exact Korean titles rank above typo candidates and similar works remain separate', () => {
  const ranked = rankGroups([
    groupResults([item('reanime', 'typo', { title: '장송의 프리랜', title_korean: '장송의 프리랜' })])[0],
    groupResults([item('reanime', 'exact', { title: '장송의 프리렌', title_korean: '장송의 프리렌' })])[0]
  ], '장송의 프리렌');
  assert.equal(ranked[0].sourceItems[0].mal_id, 'reanime:exact');
  assert.equal(ranked[0].searchMatchKind, 'exact');
  assert.equal(ranked[1].searchMatchKind, 'typo');

  const exactAboveInitials = rankGroups([
    groupResults([item('reanime', 'initial-match', { title: 'Unrelated Provider Title', dinoKoreanSearchMatch: 'chosung' })])[0],
    groupResults([item('miruro', 'exact-match', { title: '장송의 프리렌' })])[0]
  ], '장송의 프리렌');
  assert.equal(exactAboveInitials[0].sourceItems[0].mal_id, 'miruro:exact-match');
  assert.equal(exactAboveInitials[0].searchMatchKind, 'exact', 'an exact title remains above a provider consonant hint');
  assert.equal(exactAboveInitials[1].searchMatchKind, 'chosung');

  const distinct = groupResults([
    item('reanime', 'one', { title: '프리렌', anilistId: 101 }),
    item('miruro', 'two', { title: '프리렌 2기', anilistId: 102 })
  ], 'reanime');
  assert.equal(distinct.length, 2, 'title similarity never merges separate AniList identities');
});

test('single-character Latin and Japanese title typos rank below exact titles without merging works', () => {
  const rankedLatin = rankGroups([
    groupResults([item('reanime', 'latin-unrelated', { title: 'A Different Series' })])[0],
    groupResults([item('miruro', 'latin-typo', { title: 'Frieren' })])[0],
    groupResults([item('animenosub', 'latin-exact', { title: 'Frieron' })])[0]
  ], 'Frieron');
  assert.deepEqual(rankedLatin.map(group => group.sourceItems[0].mal_id), [
    'animenosub:latin-exact', 'miruro:latin-typo', 'reanime:latin-unrelated'
  ]);
  assert.deepEqual(rankedLatin.map(group => group.searchMatchKind), ['exact', 'typo', '']);

  const rankedJapanese = rankGroups([
    groupResults([item('reanime', 'japanese-unrelated', { title: '別の作品です' })])[0],
    groupResults([item('miruro', 'japanese-typo', { title: '葬送のフリーレン' })])[0]
  ], '葬送のフリーレソ');
  assert.equal(rankedJapanese[0].sourceItems[0].mal_id, 'miruro:japanese-typo');
  assert.equal(rankedJapanese[0].searchMatchKind, 'typo');
  assert.equal(rankedJapanese.length, 2, 'fuzzy ranking does not merge or discard separate results');

  const staleKoreanHint = rankGroups([
    groupResults([item('reanime', 'stale-korean-hint', { title: 'Unrelated Title', dinoKoreanSearchMatch: 'typo' })])[0]
  ], 'Frieron');
  assert.equal(staleKoreanHint[0].searchMatchKind, '', 'a stale Korean-only provider hint cannot rank an unrelated English title');
});

test('mixed-language title terms and width variants match one work without admitting short ambiguous terms', () => {
  const mixed=groupResults([item('reanime','mixed-title',{
    title:'Frieren: Beyond Journey’s End',title_korean:'장송의 프리렌',title_japanese:'葬送のフリーレン',title_romaji:'Sousou no Frieren'
  })])[0];
  const unrelated=groupResults([item('miruro','unrelated-mixed',{
    title:'A Different Series',title_korean:'다른 작품'
  })])[0];
  const ranked=rankGroups([unrelated,mixed],'장송의 Frieren');
  assert.equal(ranked[0].groupKey,mixed.groupKey);
  assert.equal(ranked[0].searchMatchKind,'contains',
    'tokens may be covered by different verified title fields on the same source record');
  assert.equal(groupResults([mixed.sourceItems[0],unrelated.sourceItems[0]]).length,2,
    'mixed title terms do not merge different provider identities');

  const fullWidthLatin=rankGroups([mixed],'Ｆｒｉｅｒｅｎ');
  assert.equal(fullWidthLatin[0].groupKey,mixed.groupKey,'NFKC equates fullwidth and Latin title spellings');
  const halfWidthKana=rankGroups([mixed],'ｿｳｿｳﾉﾌﾘｰﾚﾝ');
  assert.equal(halfWidthKana[0].groupKey,mixed.groupKey,'NFKC equates halfwidth kana with the native title');

  const ambiguous=groupResults([item('reanime','short-mixed',{
    title:'AI',title_korean:'프리렌'
  })])[0];
  assert.equal(rankGroups([ambiguous],'ＡＩ 프리렌').length,0,
    'short Latin terms are not expanded into a broad cross-language match');
});

test('hiragana and katakana spellings share a search key without changing work identity', () => {
  const katakana = item('reanime', 'kana-katakana', {
    title: 'Frieren', title_japanese: '葬送のフリーレン', title_romaji: 'Sousou no Frieren', year: 2023, type: 'TV'
  });
  const hiragana = item('reanime', 'kana-hiragana', {
    title: 'Frieren: Beyond Journey’s End', title_japanese: '葬送のふりーれん', title_romaji: 'Sousou no Frieren', year: 2023, type: 'TV'
  });
  const groups = groupResults([katakana, hiragana]);
  assert.equal(groups.length, 2, 'same-provider source identities are not merged by kana search equivalence');
  const ranked = rankGroups(groups, '葬送のフリーレン');
  assert.deepEqual(ranked.map(group => group.searchMatchKind), ['exact', 'contains']);
  const mixed = rankGroups([groups[1]], '葬送のフリーレン Frieren');
  assert.equal(mixed[0].searchMatchKind, 'contains', 'mixed kana and roman title terms are checked across the same item');
});

test('verified title variants outrank a fuzzy direct title but do not displace exact results', () => {
  const variant = groupResults([item('reanime', 'variant', {
    title: 'Sousou no Frieren', title_korean: '장송의 프리랜', anilistId: 501
  })])[0];
  const exact = groupResults([item('miruro', 'exact', {
    title: '장송의 프리렌', anilistId: 502
  })])[0];
  const evidence = [{ term: 'Sousou no Frieren', kind: 'anilist', identity: {
    anilistId: 501, title_english: 'Sousou no Frieren', title_romaji: 'Sousou no Frieren'
  } }];
  const ranked = rankGroups([variant, exact], '장송의 프리렌', { titleVariantEvidence: evidence });
  assert.deepEqual(ranked.map(group => group.searchMatchKind), ['exact', 'variant']);
  assert.equal(ranked[1].groupKey, variant.groupKey,
    'an identity-verified translation rescues a one-character Korean typo match');
});

test('Korean integrated search drops unrelated provider hits but keeps identity-linked and matching seasons', () => {
  const groups = groupResults([
    item('reanime', 'frieren', { anilistId: 100, title: 'Frieren', title_korean: '장송의 프리렌' }),
    item('miruro', 'frieren-en', { anilistId: 100, title: 'Sousou no Frieren' }),
    item('reanime', 'frieren-s2', { anilistId: 200, title: 'Frieren Season 2', title_korean: '프리렌 2기', synonyms: ['장송의 프리렌'] }),
    item('animenosub', 'unrelated', { anilistId: 300, title: 'Dusk Beyond the End of the World' }),
    item('ohli24', 'weak-variant', { anilistId: 400, title: 'The Frieren Side Story' })
  ], 'reanime');

  const ranked = rankGroups(groups, '장송의 프리렌');
  assert.deepEqual(ranked.map(group => group.groupKey), ['anilist:100', 'anilist:200']);
  assert.equal(ranked.some(group => group.sourceItems.some(source => source.mal_id === 'animenosub:unrelated')), false,
    'provider fallback noise must not inflate Korean search results');
  assert.equal(ranked.some(group => group.sourceItems.some(source => source.mal_id === 'ohli24:weak-variant')), false,
    'a partial English title alone is not enough to connect an unverified provider item');
  assert.equal(ranked[0].sourceItems.length, 2, 'a source connected by a stable external ID stays grouped');
  assert.ok(ranked.some(group => group.sourceItems.some(source => source.mal_id === 'reanime:frieren-s2')),
    'a separately identified season with the Korean franchise alias remains available');
});

test('full Korean-to-foreign-title search keeps only results supported by title or identity evidence', async () => {
  const anchor = item('reanime', 'korean-anchor', {
    title: '장송의 프리렌', title_korean: '장송의 프리렌', anilistId: 100, year: 2023, type: 'TV'
  });
  const first = await searchProviders({
    providers: ['reanime', 'miruro'], query: '장송의 프리렌',
    localSearch: async provider => provider === 'reanime' ? [anchor] : null,
    search: async provider => provider === 'reanime' ? { data: [anchor] } : { data: [] }
  });
  const missing = integratedSearch.providersNeedingTitleVariants(first, ['reanime', 'miruro'], '장송의 프리렌');
  assert.deepEqual(missing, ['miruro']);

  const evidence = [{ term: 'Sousou no Frieren', kind: 'anilist', identity: {
    anilistId: 100, malId: 500, year: 2023, type: 'TV', season: 'FALL',
    title_native: '葬送のフリーレン', title_english: 'Sousou no Frieren',
    title_romaji: 'Sousou no Frieren', synonyms: ['장송의 프리렌']
  } }];
  const foreignOnly = item('miruro', 'foreign-only', {
    title: 'Sousou no Frieren', year: 2023, type: 'TV'
  });
  const unrelated = item('miruro', 'unrelated', {
    title: 'Completely Different Show', anilistId: 900, year: 2023, type: 'TV'
  });
  const conflictingSeason = item('miruro', 'season-2', {
    title: 'Sousou no Frieren Season 2', year: 2023, type: 'TV', season: 2
  });
  const wrongYear = item('miruro', 'wrong-year', {
    title: 'Sousou no Frieren', year: 2024, type: 'TV'
  });
  const second = await searchProviders({
    providers: missing, query: '', terms: ['Sousou no Frieren'], titleVariantEvidence: evidence,
    search: async () => ({ data: [foreignOnly, unrelated, conflictingSeason, wrongYear] })
  });
  const merged = mergeSearchResults(first, second);
  const ranked = rankGroups(groupResults(merged.items, 'reanime'), '장송의 프리렌', {
    titleVariantEvidence: merged.titleVariantEvidence
  });

  assert.equal(ranked[0].searchMatchKind, 'exact');
  assert.ok(ranked.some(group => group.sourceItems.some(source => source.mal_id === 'miruro:foreign-only')),
    'a title and identity-checked overseas result with no Korean title remains visible');
  assert.equal(ranked.find(group => group.sourceItems.some(source => source.mal_id === 'miruro:foreign-only')).searchMatchKind, 'variant');
  assert.equal(ranked.some(group => group.sourceItems.some(source => source.mal_id === 'miruro:unrelated')), false,
    'a broad provider fallback result is rejected');
  assert.equal(ranked.some(group => group.sourceItems.some(source => source.mal_id === 'miruro:season-2')), false,
    'a different season is rejected even when it was returned for a verified title query');
  assert.equal(ranked.some(group => group.sourceItems.some(source => source.mal_id === 'miruro:wrong-year')), false,
    'conflicting release metadata is rejected');
  assert.equal(ranked.some(group => group.sourceItems.some(source => source.mal_id === 'miruro:foreign-only')
    && group.sourceItems.some(source => source.id === 'korean-anchor')), false,
    'relevance evidence does not merge provider identities');
});

test('source-item title evidence is scoped to one provider and stable source ID', () => {
  const item = { provider: 'reanime', id: 'source-1', title: 'Original title', title_english: 'English title' };
  const evidence = integratedSearch.sourceTitleVariantEvidence([item], ['English title', 'Another title']);
  assert.deepEqual(evidence, [{ term: 'English title', kind: 'source-item', provider: 'reanime', sourceId: 'source-1' }]);
});

test('AniList title resolver requires stable identity or an exact compatible title', () => {
  const resolve = koreanSearch.resolveAniListTitleCandidate;
  const media = (id, extra = {}) => ({ id, idMal: id + 1000, format: 'TV', season: 'FALL', seasonYear: 2024,
    title: { native: '葬送のフリーレン', english: 'Frieren: Beyond Journey’s End', romaji: 'Sousou no Frieren' },
    synonyms: ['장송의 프리렌'], ...extra });
  const target = media(1);

  assert.equal(resolve([{ ...target, title: { ...target.title, english: 'The Frieren Side Story' } }], { title: 'Frieren' }), null,
    'a unique partial title match is insufficient');
  assert.equal(resolve([target], { title: '장송의 프리렌', anime: { year: 2024, type: 'TV', season: 'Fall 2024' } }), target);
  assert.equal(resolve([media(2), media(3)], { title: '장송의 프리렌', anime: { mal_id: 1003 } }), null,
    'a provider-local mal_id cannot break an exact-title collision');
  assert.equal(resolve([target, media(4)], { title: '무관한 이름', anime: { malId: 1004 } })?.id, 4,
    'the normalized canonical MAL ID selects the actual MAL-linked media');
  assert.equal(resolve([target], { title: '장송의 프리렌', anime: { malId: 9999 } }), null,
    'a canonical MAL ID conflict does not fall back to title');
  assert.equal(resolve([target], { title: 'wrong title', anime: { anilistId: 1, year: 2023 } }), null,
    'known year mismatch rejects an AniList ID candidate');
  assert.equal(resolve([media(7, { seasonYear: null, startDate: { year: 2022 } })],
    { title: '장송의 프리렌', anime: { year: 2024 } }), null,
    'startDate.year is used when AniList has no seasonYear');
  assert.equal(resolve([media(5, { format: 'MOVIE' })], { title: '장송의 프리렌', anime: { type: 'TV' } }), null,
    'series and movie formats do not cross-match');
  assert.equal(resolve([media(8, { format: 'TV' })],
    { title: '장송의 프리렌', anime: { format: 'ANIME', type: 'Movie' } }), null,
    'an unsupported format field does not hide a known source type');
  assert.equal(resolve([media(6, { season: 'WINTER' })], { title: '장송의 프리렌', anime: { season: 'Fall 2024' } }), null,
    'known airing seasons must agree');
});

test('main-process Korean title variants return trusted identity evidence through the registered IPC handler', async () => {
  const mainProcessSource = fs.readFileSync(sourcePath('electron/main.cjs'), 'utf8');
  const titleStart = mainProcessSource.indexOf("function titleCompareKey(value=''){");
  const titleEnd = mainProcessSource.indexOf('\nasync function wikidataKoreanTitles', titleStart);
  const variantStart = mainProcessSource.indexOf('const titleVariantCache=new Map();');
  const variantEnd = mainProcessSource.indexOf('\n// Tries each Korean title', variantStart);
  assert.ok(titleStart >= 0 && titleEnd > titleStart, 'main process contains the AniList title candidate path');
  assert.ok(variantStart >= 0 && variantEnd > variantStart, 'main process contains the shared title-variant path');

  const requested = [];
  const media = [{
    id: 10, idMal: 20, format: 'TV', seasonYear: 2023, startDate: { year: 2023 },
    title: { native: '葬送のフリーレン', english: 'Frieren: Beyond Journey’s End', romaji: 'Sousou no Frieren' },
    synonyms: ['장송의 프리렌']
  }];
  const context = vm.createContext({
    requestAniListGraphQL: async (query, variables) => {
      requested.push({ query, variables });
      return { ok: true, json: async () => ({ data: { Page: { media } } }) };
    },
    hasHangul: value => /[가-힣]/u.test(String(value || '')),
    titleCompareKey: value => String(value || '').normalize('NFKC').toLowerCase()
      .replace(/…/g, '...').replace(/[\\s:：'’"“”!！?？.,·・\\-–—~〜()（）]/g, ''),
    displayTitleStore: () => ({ 'reanime:catalog-1': { ko: '장송의 프리렌', en: 'Sousou no Frieren' } }),
    withSeason: value => value,
    tmdbKey: () => false,
    tmdbFetch: async () => null,
    ipcMain: { handlers: new Map(), handle(channel, callback) { this.handlers.set(channel, callback); } }
  });

  vm.runInContext(`${mainProcessSource.slice(titleStart, titleEnd)}\n${mainProcessSource.slice(variantStart, variantEnd)}\nthis.titleVariantEvidence = titleSearchVariantEvidence;`, context);
  const handlerStart = mainProcessSource.indexOf("ipcMain.handle('titles:variant-evidence'");
  const handlerEnd = mainProcessSource.indexOf(');', handlerStart) + 2;
  assert.ok(handlerStart >= 0 && handlerEnd > handlerStart, 'main process registers the title-evidence IPC channel');
  vm.runInContext(mainProcessSource.slice(handlerStart, handlerEnd), context);

  const callback = context.ipcMain.handlers.get('titles:variant-evidence');
  assert.equal(typeof callback, 'function');
  const data = JSON.parse(JSON.stringify(await callback({}, '장송의 프리렌')));
  assert.ok(requested.some(entry => entry.variables.search === '장송의 프리렌'));
  assert.ok(data.terms.includes('Sousou no Frieren'));
  assert.ok(data.evidence.some(entry => entry.kind === 'source-item'
    && entry.provider === 'reanime' && entry.sourceId === 'catalog-1'));
  assert.ok(data.evidence.some(entry => entry.kind === 'anilist'
    && entry.identity.anilistId === 10 && entry.identity.malId === 20
    && entry.identity.year === 2023 && entry.term === 'Sousou no Frieren'));
});

test('legacy and evidence title lookups share one cache entry for equivalent query spelling', async () => {
  const mainProcessSource = fs.readFileSync(sourcePath('electron/main.cjs'), 'utf8');
  const titleStart = mainProcessSource.indexOf("function titleCompareKey(value=''){");
  const titleEnd = mainProcessSource.indexOf('\nasync function wikidataKoreanTitles', titleStart);
  const variantStart = mainProcessSource.indexOf('const titleVariantCache=new Map();');
  const variantEnd = mainProcessSource.indexOf('\nfunction subtitleNotFoundError', variantStart);
  assert.ok(titleStart >= 0 && titleEnd > titleStart && variantStart >= 0 && variantEnd > variantStart);

  const requested = [];
  const context = vm.createContext({
    hasHangul: value => /[가-힣]/u.test(String(value || '')),
    displayTitleStore: () => ({}),
    withSeason: value => value,
    tmdbKey: () => true,
    tmdbFetch: async (pathname, params) => {
      requested.push({ pathname, query: params.query });
      return { results: [] };
    }
  });
  vm.runInContext(`${mainProcessSource.slice(titleStart, titleEnd)}\n${mainProcessSource.slice(variantStart, variantEnd)}\nthis.legacy=titleSearchVariants;this.evidence=titleSearchVariantEvidence;`, context);

  const [legacy, evidence] = await Promise.all([
    context.legacy('Frieren: Beyond Journey’s End'),
    context.evidence(' frieren beyond journey’s end ')
  ]);
  assert.equal(Array.isArray(legacy), true);
  assert.equal(Array.isArray(evidence.terms), true);
  assert.deepEqual(requested.map(entry => entry.pathname).sort(), ['/search/movie', '/search/tv'],
    'the legacy fallback and identity-aware API must share the same TMDB work for normalized title variants');
  assert.ok(requested.every(entry => entry.query === 'Frieren: Beyond Journey’s End'));
});

test('title variant cache refreshes after a saved Korean-to-foreign title mapping changes', async () => {
  const mainProcessSource = fs.readFileSync(sourcePath('electron/main.cjs'), 'utf8');
  const variantStart = mainProcessSource.indexOf('const titleVariantCache=new Map();');
  const variantEnd = mainProcessSource.indexOf('\n// Tries each Korean title', variantStart);
  const storeStart = mainProcessSource.indexOf('function storeIndexKorean(');
  const storeEnd = mainProcessSource.indexOf('\nasync function fetchReanimeCatalog', storeStart);
  assert.ok(variantStart >= 0 && variantEnd > variantStart && storeStart >= 0 && storeEnd > storeStart);

  const storedTitles = {};
  const context = vm.createContext({
    requestAniListGraphQL: async () => ({ ok: true, json: async () => ({ data: { Page: { media: [] } } }) }),
    anilistMediaCandidates: async () => [],
    hasHangul: value => /[가-힣]/u.test(String(value || '')),
    titleCompareKey: value => String(value || '').normalize('NFKC').toLowerCase()
      .replace(/…/g, '...').replace(/[\s:：'’"“”!！?？.,·・\-–—~〜()（）]/g, ''),
    displayTitleStore: () => storedTitles,
    withSeason: value => value,
    tmdbKey: () => false,
    tmdbFetch: async () => null
  });
  vm.runInContext(`${mainProcessSource.slice(variantStart, variantEnd)}\n${mainProcessSource.slice(storeStart, storeEnd)}\nthis.variantEvidence=titleSearchVariantEvidence;this.storeKorean=storeIndexKorean;`, context);

  const before = JSON.parse(JSON.stringify(await context.variantEvidence('장송의 프리렌')));
  assert.equal(before.terms.includes('Sousou no Frieren'), false);
  context.storeKorean('reanime', { id: 'source-1', title: 'Sousou no Frieren' }, '장송의 프리렌', 'wikidata');
  const after = JSON.parse(JSON.stringify(await context.variantEvidence('장송의 프리렌')));
  assert.ok(after.terms.includes('Sousou no Frieren'), 'a catalog title update must invalidate the old query result');
  assert.ok(after.evidence.some(entry => entry.kind === 'source-item' && entry.sourceId === 'source-1'));

  let releaseOldLookup, lookupStartedResolve;
  const lookupStarted = new Promise(resolve => { lookupStartedResolve = resolve; });
  let anilistLookup = async () => [];
  context.anilistMediaCandidates = (...args) => anilistLookup(...args);
  anilistLookup = () => new Promise(resolve => {
    releaseOldLookup = () => resolve([]);
    lookupStartedResolve();
  });
  const pendingOld = context.variantEvidence('새로운 한국어 작품');
  await lookupStarted;
  context.storeKorean('reanime', { id: 'source-2', title: 'New Korean Work' }, '새로운 한국어 작품', 'wikidata');
  anilistLookup = async () => [];
  const fresh = JSON.parse(JSON.stringify(await context.variantEvidence('새로운 한국어 작품')));
  assert.ok(fresh.terms.includes('New Korean Work'));
  releaseOldLookup();
  const afterPending = JSON.parse(JSON.stringify(await pendingOld));
  assert.deepEqual(afterPending.terms, fresh.terms,
    'an in-flight lookup from an older title-store revision must resolve against the newer mapping');
});

test('generated preview provider search preserves distinct works without English title variants', { skip: !previewPath }, async () => {
  const generatedMain = readPackageFile('electron/main.cjs');
  const helper = loadCommonJs(readPackageFile('electron/dino-korean-search.cjs'));
  new vm.Script(generatedMain, { filename: 'generated electron/main.cjs' });
  const start = generatedMain.indexOf('async function searchCatalogIndex(provider,query){');
  const end = generatedMain.indexOf('\n// Other-language spellings', start);
  assert.ok(start >= 0 && end > start, 'generated main contains the patched catalog search function');
  let rows = [
    { provider: 'reanime', mal_id: 'reanime:frieren', title: 'Frieren', title_korean: '장송의 프리렌', anilistId: 100 }
  ];
  let variantCalls = 0, displayStoreReads = 0, titleVariantResults = ['Frieren'];
  const searchContext = vm.createContext({
    require: name => name === './dino-korean-search.cjs' ? helper : (() => { throw new Error(`unexpected module ${name}`); })(),
    titleCompareKey: value => String(value || '').normalize('NFKC').toLowerCase().replace(/[\s:：'’"“”!！?？.,·・\-–—~〜()（）]/g, ''),
    CATALOGS: { reanime: { wikidata: false } },
    catalogIndex: () => ({ items: rows }),
    displayTitleStore: () => { displayStoreReads++; return {}; },
    indexKorean: (_provider, row) => row.title_korean,
    titleSearchVariants: async () => { variantCalls++; return titleVariantResults; },
    hasHangul: value => /[가-힣]/u.test(String(value || ''))
  });
  vm.runInContext(`${generatedMain.slice(start, end)}\nthis.runSearch = searchCatalogIndex;`, searchContext);
  const ordinary = await searchContext.runSearch('reanime', '장송의 프리렌');
  assert.equal(variantCalls, 1, 'ordinary Hangul invokes the external title-variant lookup');
  assert.equal(displayStoreReads, 1, 'the title-cache snapshot is read once per catalog query');
  assert.equal(ordinary[0].mal_id, 'reanime:frieren');
  variantCalls = 0;
  const initials = await searchContext.runSearch('reanime', 'ㅈㅅㅇㅍㄹㄹ');
  assert.equal(variantCalls, 0, 'explicit consonant-only input skips title-variant lookup');
  assert.equal(displayStoreReads, 2, 'each subsequent query takes one fresh title-cache snapshot');
  assert.equal(initials[0].mal_id, 'reanime:frieren');

  titleVariantResults = [];
  rows = [
    ...Array.from({ length: 65 }, () => ({
      provider: 'reanime', id: 'frieren-tv', mal_id: 'reanime:frieren', title: 'Frieren', title_korean: '장송의 프리렌'
    })),
    { provider: 'reanime', id: 'frieren-season-2', mal_id: 'reanime:frieren-s2', title: 'Frieren Season 2', title_korean: '장송의 프리렌 2기' },
    { provider: 'reanime', id: 'frieren-special', mal_id: 'reanime:frieren-special', title: 'Frieren Special', title_korean: '장송의 프리렌 특별편' }
  ];
  const deduplicated = await searchContext.runSearch('reanime', '장송의 프리렌');
  assert.equal(variantCalls, 1, 'a missing English title variant does not bypass Korean catalog search');
  assert.deepEqual(Array.from(deduplicated, row => row.id), ['frieren-tv', 'frieren-season-2', 'frieren-special'],
    'the generated provider search deduplicates provider IDs before the cap when English variants are unavailable');
  assert.equal(deduplicated[0].title_korean, '장송의 프리렌', 'the Korean-enriched result wins duplicate resolution');
  assert.equal(deduplicated[1].title_korean, '장송의 프리렌 2기', 'a distinct season remains separate');

  const aniStart = generatedMain.indexOf('function titleCompareKey(value=\'\'){');
  const aniEnd = generatedMain.indexOf('\nasync function wikidataKoreanTitles', aniStart);
  assert.ok(aniStart >= 0 && aniEnd > aniStart, 'generated main contains the patched AniList title resolver path');
  let responseItems = [], aniQuery = '';
  const aniContext = vm.createContext({
    require: name => name === './dino-korean-search.cjs' ? helper : (() => { throw new Error(`unexpected module ${name}`); })(),
    anilist: async query => { aniQuery = query; return { Page: { media: responseItems } }; }
  });
  vm.runInContext(`${generatedMain.slice(aniStart, aniEnd)}\nthis.lookupMedia = anilistMedia;`, aniContext);
  responseItems = [{ id: 10, idMal: 20, format: 'TV', season: 'FALL', seasonYear: 2024,
    title: { native: '葬送のフリーレン', english: 'The Frieren Story', romaji: 'Sousou no Frieren' }, synonyms: [] }];
  assert.equal(await aniContext.lookupMedia('Frieren', {}), null, 'generated resolver rejects partial-only API hits');
  assert.match(aniQuery, /season seasonYear startDate\{year\}/);
  assert.match(aniQuery, /id idMal format season seasonYear startDate\{year\} synonyms title\{romaji english native\}/);
  responseItems[0].title.english = 'Frieren';
  assert.equal((await aniContext.lookupMedia('Frieren', {}))?.id, 10, 'generated resolver accepts an exact title');
  responseItems = [{ ...responseItems[0], id: 11 }];
  assert.equal(await aniContext.lookupMedia('missing title', { anilistId: 10 }), null,
    'generated resolver does not return an unrelated first row for an ID query');

  const titleStart = generatedMain.indexOf('const titleVariantCache=new Map();');
  const titleEnd = generatedMain.indexOf('\n// Tries each Korean title', titleStart);
  assert.ok(titleStart >= 0 && titleEnd > titleStart, 'generated main contains the shared title-variant data path');
  const evidenceContext = vm.createContext({
    hasHangul: value => /[가-힣]/u.test(String(value || '')),
    titleCompareKey: value => String(value || '').normalize('NFKC').toLowerCase()
      .replace(/[\s:：'’"“”!！?？.,·・\-–—~〜()（）]/g, ''),
    displayTitleStore: () => ({ 'reanime:catalog-1': { ko: '장송의 프리렌', en: 'Sousou no Frieren' } }),
    withSeason: value => value,
    tmdbKey: () => false,
    tmdbFetch: async () => null,
    anilistMedia: async () => ({ id: 10, idMal: 20, format: 'TV', season: 'FALL', seasonYear: 2024,
      title: { native: '葬送のフリーレン', english: 'Sousou no Frieren', romaji: 'Sousou no Frieren' },
      synonyms: ['장송의 프리렌'] })
  });
  vm.runInContext(`${generatedMain.slice(titleStart, titleEnd)}\nthis.lookupVariantData = titleSearchVariantData;`, evidenceContext);
  const emptyVariantData = await evidenceContext.lookupVariantData(' ');
  assert.ok(emptyVariantData && typeof emptyVariantData === 'object' && !Array.isArray(emptyVariantData),
    'empty variant requests return the structured result contract');
  assert.deepEqual(Array.from(emptyVariantData.terms), []);
  assert.deepEqual(Array.from(emptyVariantData.evidence), []);
  const variantData = await evidenceContext.lookupVariantData('장송의 프리렌');
  assert.ok(variantData.terms.includes('Sousou no Frieren'));
  assert.ok(variantData.evidence.some(entry => entry.kind === 'source-item'
    && entry.provider === 'reanime' && entry.sourceId === 'catalog-1'));
  assert.ok(variantData.evidence.some(entry => entry.kind === 'anilist'
    && entry.identity.anilistId === 10 && entry.term === 'Sousou no Frieren'));
  assert.match(generatedMain, /ipcMain\.handle\('titles:variant-evidence'/);
  const generatedPreload = readPackageFile('electron/preload.cjs');
  assert.match(generatedPreload, /createSearchRequestId: \(\) => createDinoSearchRequestId\(\)/,
    'the preload returns an opaque request ID rather than accepting a cross-context AbortSignal');
  assert.match(generatedPreload, /cancelSearchRequest: \(channel, requestId\) =>/);
  assert.match(generatedPreload, /titleVariantEvidence: \(query, options = \{\}\) => dinoSearchInvoke\('titles:variant-evidence', \[query\], options\)/);
});

test('search limits concurrent provider requests and reports partial provider failures', async () => {
  let active = 0, maximum = 0;
  const result = await searchProviders({
    providers: ['reanime'],
    query: 'one',
    terms: ['two', 'three'],
    concurrency: 2,
    search: async (_provider, query) => {
      active++; maximum = Math.max(maximum, active);
      await new Promise(resolve => setTimeout(resolve, 5));
      active--;
      if (query === 'two') throw new Error('one title variant failed');
      return { data: [item('reanime', query)] };
    }
  });

  assert.equal(maximum, 2);
  assert.equal(result.statuses[0].state, 'partial');
  assert.equal(result.statuses[0].resultCount, 2);
});

test('provider failures expose bounded diagnostic kinds without leaking raw messages or URLs', async () => {
  const result = await searchProviders({
    providers: ['reanime', 'miruro', 'ohli24', 'linkani'],
    query: 'Safe Title',
    concurrency: 4,
    localSearch: async () => null,
    search: async provider => {
      if (provider === 'reanime') throw new Error('Linkani HTTP 429 https://private.invalid/?token=secret');
      if (provider === 'miruro') {
        const error = new Error('provider search timed out');
        error.code = 'PROVIDER_SEARCH_TIMEOUT';
        throw error;
      }
      if (provider === 'ohli24') throw new TypeError('fetch failed');
      throw new SyntaxError('Unexpected token in JSON response');
    }
  });

  assert.deepEqual(result.statuses.map(status => status.failureKinds), [
    ['http-429'], ['timeout'], ['network'], ['parse']
  ]);
  assert.equal(JSON.stringify(result).includes('private.invalid'), false);
  assert.equal(JSON.stringify(result).includes('secret'), false);
});

test('generic provider TypeError is not mislabeled as a network failure', async () => {
  const result = await searchProviders({
    providers: ['animenosub'],
    query: 'Safe Title',
    localSearch: async () => { throw new TypeError('Cannot read properties of undefined'); },
    search: async () => []
  });
  assert.deepEqual(result.statuses[0].failureKinds, ['provider-error']);
});

test('provider failure summaries are safe UI labels and the packaged bridge renders them', () => {
  assert.equal(providerFailureSummary({ failureKinds: ['http-429', 'timeout', 'parse', 'secret-detail'] }),
    'HTTP 429, 시간 초과, 응답 형식 오류');
  assert.equal(providerFailureSummary({ failureKinds: ['unknown'] }), '');
  assert.match(bridgeSource, /api\.providerFailureSummary\?\.\(item\)/);
  assert.match(bridgeSource, /응답 오류: \$\{failures\.map\(item =>/);
});

test('a superseded Korean search stops queued provider title variants and aborts its active request signal', async () => {
  const controller = new AbortController();
  const calls = [];
  let activeSignal;
  const pending = searchProviders({
    providers: ['reanime', 'miruro', 'ohli24'],
    query: '장송의 프리렌',
    terms: ['Sousou no Frieren', 'Frieren'],
    concurrency: 1,
    signal: controller.signal,
    search: async (provider, term, _cursor, options) => {
      calls.push(`${provider}:${term}`);
      activeSignal = options?.signal;
      await new Promise(resolve => options.signal.addEventListener('abort', resolve, { once: true }));
      return [];
    }
  });
  await new Promise(resolve => setImmediate(resolve));
  controller.abort();
  const result = await pending;
  assert.deepEqual(calls, ['reanime:장송의 프리렌'], 'queued title variants are never sent after cancellation');
  assert.equal(activeSignal.aborted, true, 'the active provider adapter receives an abort notification');
  assert.ok(result.statuses.every(status => status.state === 'cancelled'));
  assert.ok(result.statuses.every(status => status.failureKinds.includes('cancelled')));
  assert.equal(result.statuses.find(status => status.provider === 'reanime').attempts, 1);
  assert.equal(result.statuses.find(status => status.provider === 'miruro').attempts, 0,
    'an unstarted provider request is not counted as an attempt');
});

test('merged query and title-variant runs deduplicate provider items and preserve partial errors', () => {
  const merged = mergeSearchResults(
    { items: [item('reanime', 'a')], statuses: [
      { provider: 'reanime', state: 'ready', attempts: 1, successes: 1, failures: 0 },
      { provider: 'miruro', state: 'failed', attempts: 1, successes: 0, failures: 1, failureKinds: ['http-429'] }
    ] },
    { items: [item('reanime', 'a', { title: 'duplicate' }), item('miruro', 'b')], statuses: [
      { provider: 'reanime', state: 'partial', attempts: 2, successes: 1, failures: 1, failureKinds: ['timeout'] },
      { provider: 'miruro', state: 'partial', attempts: 2, successes: 1, failures: 1, failureKinds: ['network'] }
    ] }
  );

  assert.equal(merged.items.length, 2);
  assert.deepEqual(merged.statuses.map(status => [status.provider, status.state, status.resultCount]), [
    ['reanime', 'partial', 1], ['miruro', 'partial', 1]
  ]);
  assert.deepEqual(merged.statuses.map(status => status.failureKinds), [['timeout'], ['http-429', 'network']]);
});

test('incomplete provider retries preserve prior rows while ready retries replace them', () => {
  const prior = {
    items: [item('miruro', 'old-a'), item('reanime', 'other-source')],
    statuses: [
      { provider: 'miruro', state: 'partial', attempts: 2, successes: 1, failures: 1, pages: 1, failureKinds: ['timeout'] },
      { provider: 'reanime', state: 'ready', attempts: 1, successes: 1, failures: 0, pages: 1 }
    ],
    titleVariantEvidence: [{ term: 'verified alias', kind: 'anilist', identity: {
      anilistId: '501', title: 'verified alias'
    } }]
  };
  const failed = mergeProviderRetryResults(prior, {
    items: [],
    statuses: [{ provider: 'miruro', state: 'failed', attempts: 1, successes: 0, failures: 1, pages: 0, failureKinds: ['network'] }]
  }, 'miruro');
  assert.deepEqual(failed.items.map(result => result.mal_id), ['reanime:other-source', 'miruro:old-a']);
  assert.deepEqual(failed.statuses.map(status => [status.provider, status.state, status.resultCount]), [
    ['reanime', 'ready', 1], ['miruro', 'partial', 1]
  ]);
  assert.deepEqual(failed.statuses.find(status => status.provider === 'miruro').failureKinds, ['timeout', 'network']);
  assert.deepEqual(failed.titleVariantEvidence, prior.titleVariantEvidence);

  const partial = mergeProviderRetryResults(prior, {
    items: [item('miruro', 'new-b')],
    statuses: [{ provider: 'miruro', state: 'partial', attempts: 2, successes: 1, failures: 1, pages: 1, failureKinds: ['parse'] }]
  }, 'miruro');
  assert.deepEqual(partial.items.map(result => result.mal_id), ['reanime:other-source', 'miruro:new-b', 'miruro:old-a']);
  assert.equal(partial.statuses.find(status => status.provider === 'miruro').state, 'partial');
  assert.equal(partial.statuses.find(status => status.provider === 'miruro').resultCount, 2);

  const ready = mergeProviderRetryResults(prior, {
    items: [item('miruro', 'fresh')],
    statuses: [{ provider: 'miruro', state: 'ready', attempts: 1, successes: 1, failures: 0, pages: 1 }]
  }, 'miruro');
  assert.deepEqual(ready.items.map(result => result.mal_id), ['reanime:other-source', 'miruro:fresh']);
  assert.equal(ready.statuses.find(status => status.provider === 'miruro').state, 'ready');
});

test('merged title-variant cancellation remains visible as partial or cancelled provider state', () => {
  const merged = mergeSearchResults(
    { items: [item('reanime', 'retained')], statuses: [
      { provider: 'reanime', state: 'ready', attempts: 1, successes: 1, failures: 0, pages: 1 },
      { provider: 'miruro', state: 'skipped', attempts: 0, successes: 0, failures: 0 }
    ] },
    { items: [], statuses: [
      { provider: 'reanime', state: 'partial', attempts: 1, successes: 0, failures: 0, failureKinds: ['cancelled'] },
      { provider: 'miruro', state: 'cancelled', attempts: 0, successes: 0, failures: 0, failureKinds: ['cancelled'] }
    ] }
  );

  assert.deepEqual(merged.statuses.map(status => [status.provider, status.state]), [
    ['reanime', 'partial'], ['miruro', 'cancelled']
  ]);
  assert.deepEqual(merged.statuses.map(status => status.failureKinds), [['cancelled'], ['cancelled']]);
  assert.deepEqual(merged.items.map(result => result.mal_id), ['reanime:retained'],
    'cancelling later title variants does not discard the already successful provider result');
});

test('detail source picker identifies the active raw provider item without inventing providers', () => {
  if (!rendererOwnsIntegratedSearch) {
    assertBridgeDetailPickerContract();
    return;
  }
  const start = appSource.indexOf('function detailSourcePickerMarkup(');
  const end = appSource.indexOf('\nasync function openDetail', start);
  assert.ok(start >= 0 && end > start, 'Missing detail source picker');
  const context = vm.createContext({
    SOURCE_LABELS: { reanime: 'RE:Anime', miruro: 'Miruro' },
    escapeHtml: value => String(value).replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character])
  });
  vm.runInContext(`${appSource.slice(start, end)}\nthis.renderPicker = detailSourcePickerMarkup;`, context);
  const markup = context.renderPicker({ sourceItems: [item('reanime', 'one'), item('miruro', 'two')] }, item('miruro', 'two'));
  assert.match(markup, /RE:Anime/);
  assert.match(markup, /Miruro/);
  assert.match(markup, /data-detail-source="miruro:two" data-detail-provider="miruro" aria-pressed="true"/);
  assert.equal(context.renderPicker({ sourceItems: [item('reanime', 'one')] }, item('reanime', 'one')), '');
});

test('selecting a grouped provider opens its exact source item through the official detail entry point', () => {
  if (!rendererOwnsIntegratedSearch) {
    assertBridgeDetailPickerContract();
    assert.match(bridgeSource, /sourceId: \(options\?\.sourceSelection \|\| !inIntegratedSearch \|\| currentFilter === 'all'\) \? id : ''/);
    assert.match(bridgeSource, /const selectedId = String\(selected\?\.mal_id \?\? id\)/);
    assert.match(bridgeSource, /officialOpenDetail\.call\(this, selectedId\)/);
    return;
  }
  const group = groupResults([
    item('reanime', 'one', { anilistId: 100 }),
    item('miruro', 'two', { anilistId: 100 })
  ], 'reanime')[0];
  const buttons = group.sourceItems.map(source => ({ dataset: { detailSource: source.mal_id }, onclick: null }));
  const opened = [];
  const start = appSource.indexOf('function detailSourcePickerMarkup(');
  const end = appSource.indexOf('\nfunction refreshDetailSourcePicker', start);
  assert.ok(start >= 0 && end > start, 'Missing detail source picker binding');
  const context = vm.createContext({
    SOURCE_LABELS: { reanime: 'RE:Anime', miruro: 'Miruro' },
    escapeHtml: value => String(value),
    $$: () => buttons,
    openDetail: (id, options) => opened.push({ id, options })
  });
  vm.runInContext(`${appSource.slice(start, end)}\nthis.bindPicker = bindDetailSourcePicker;`, context);
  context.bindPicker(group);
  const selected = group.sourceItems.find(source => source.provider === 'miruro');
  buttons.find(button => button.dataset.detailSource === selected.mal_id).onclick();
  assert.equal(opened.length, 1);
  assert.equal(opened[0].id, 'miruro:two');
  assert.equal(opened[0].options.groupKey, group.groupKey);
  assert.equal(opened[0].options.sourceId, 'miruro:two');
  assert.equal(opened[0].options.rememberSource, true);
});

test('detail source picker only lists observed providers and does not infer sources from search hit counts', () => {
  if (!rendererOwnsIntegratedSearch) {
    assertBridgeDetailPickerContract();
    assert.match(bridgeSource, /function renderSourcePicker\(group, activeId, searching = false\)/);
    return;
  }
  const start = appSource.indexOf('function detailSourcePickerMarkup(');
  const end = appSource.indexOf('\nfunction bindDetailSourcePicker', start);
  assert.ok(start >= 0 && end > start, 'Missing detail source picker');
  const context = vm.createContext({
    SOURCE_LABELS: { reanime: 'RE:Anime', miruro: 'Miruro', animenosub: 'Animenosub', ohli24: '애니24', linkkf: 'Linkkf' },
    escapeHtml: value => String(value)
  });
  vm.runInContext(`${appSource.slice(start, end)}\nthis.renderPicker = detailSourcePickerMarkup;`, context);
  const searchOnly = { sourceItems: [], sourceSearchStatuses: [{ provider: 'reanime', state: 'ready', resultCount: 7 }] };
  assert.equal(context.renderPicker(searchOnly, item('reanime', 'anchor')), '');
  const group = { sourceItems: [item('reanime', 'one'), item('miruro', 'two')], sourceSearchStatuses: [{ provider: 'ohli24', state: 'ready', resultCount: 12 }] };
  const markup = context.renderPicker(group, group.sourceItems[0]);
  assert.match(markup, /data-detail-source="reanime:one"/);
  assert.match(markup, /data-detail-source="miruro:two"/);
  assert.doesNotMatch(markup, /data-detail-source="ohli24:/);
});

test('search UI loads the grouping model before app code and routes source changes through real item IDs', () => {
  if (!rendererOwnsIntegratedSearch) {
    const moduleIndex = htmlSource.indexOf('src="integrated-search.js"');
    const appIndex = htmlSource.indexOf('src="app.js"');
    const bridgeIndex = htmlSource.indexOf('src="patch03-bridge.js"');
    assert.ok(moduleIndex >= 0 && moduleIndex < appIndex && appIndex < bridgeIndex,
      'the official renderer must load before the bridge, and the model before both');
    assert.match(htmlSource, /id="searchStatus"/);
    assert.match(bridgeSource, /api\.searchProviders\(\{ \.\.\.options, query \}\)/);
    assert.match(bridgeSource, /api\.groupResults\(localized, selectedProvider\(\)\)/);
    assert.match(bridgeSource, /status\.insertAdjacentElement\('afterend', filterRoot\)/);
    assertBridgeDetailPickerContract();
    return;
  }
  assert.match(htmlSource, /id="searchProviderFilters"[^>]*role="group"/);
  assert.ok(htmlSource.indexOf('src="integrated-search.js"') < htmlSource.indexOf('src="app.js"'));
  assert.match(appSource, /LilacIntegratedSearch\.searchProviders\(/);
  assert.match(appSource, /const first=await LilacIntegratedSearch\.searchProviders\(\{\.\.\.searchOptions,query\}\)/);
  assert.match(appSource, /let activeIntegratedSearchController=null;/);
  assert.match(appSource, /function invalidateIntegratedSearch\(\)\{[^\n]*activeIntegratedSearchController\?\.abort\(\);activeIntegratedSearchController=null;activeIntegratedSearchRetryProvider=null;[^\n]*doSearch\.token=/,
    'leaving search aborts active requests and invalidates any late results');
  assert.match(appSource, /signal:requestController\?\.signal\|\|null/,
    'new provider requests receive the current query cancellation signal');
  assert.match(appSource, /loadIntegratedSearchTitleVariants\(window\.lilac,query,requestController\?\.signal\)/,
    'optional title-variant adapters preserve the main search and share its cancellation signal');
  assert.match(appSource, /if\(!terms&&typeof lilac\?\.titleVariants==='function'\)/,
    'a missing or failed evidence adapter falls back only when the legacy title API exists');
  assert.match(appSource, /titleVariantEvidence:Array\.isArray\(variantData\?\.evidence\)\?variantData\.evidence:\[\]/,
    'the overseas provider run receives the trusted identity evidence');
  assert.match(mainSource, /ipcMain\.handle\('titles:variant-evidence',\(_,query\)=>titleSearchVariantEvidence\(query\)/,
    'the main process provides title variants together with their source identity');
  assert.match(mainSource, /function anilistMediaCandidates\(title,anime=\{\}\)/,
    'AniList title matching retains native and synonym fields for verified variants');
  assert.match(appSource, /extra=await LilacIntegratedSearch\.searchProviders\(\{\.\.\.searchOptions,providers:missingProviders,query:'',terms,\s*titleVariantEvidence:Array\.isArray\(variantData\?\.evidence\)\?variantData\.evidence:\[\],localSearch:async\(\)=>null\}\)/);
  assert.match(appSource, /catch\(error\)\{if\(token!==doSearch\.token\)return;applyIntegratedSearchResult\(first\);setIntegratedSearchStatus\(/,
    'a failed optional title-variant request preserves the primary provider results');
  assert.match(appSource, /applyIntegratedSearchResult\(LilacIntegratedSearch\.mergeSearchResults\(first,extra\)\)/,
    'the renderer merges title variants only after the additional provider search resolves');
  assert.match(appSource, /applyIntegratedSearchResult\(LilacIntegratedSearch\.mergeProviderRetryResults\(/,
    'provider retries use the shared incomplete-result retention policy');
  assert.match(bridgeSource, /api\.mergeProviderRetryResults\(/,
    'the packaged Patch 03 bridge uses the same provider retry merge policy');
  const applyResultStart=appSource.indexOf('function applyIntegratedSearchResult(result){');
  const applyResultEnd=appSource.indexOf('\nfunction updateIntegratedSearchStatus',applyResultStart);
  assert.ok(applyResultStart>=0&&applyResultEnd>applyResultStart,'the renderer result application path is present');
  assert.match(appSource.slice(applyResultStart,applyResultEnd),
    /rankGroups\(\s*LilacIntegratedSearch\.groupResults\(matchItems,state\.source\),currentSearchQuery,\s*\{titleVariantEvidence:result\?\.titleVariantEvidence\}\)/,
    'verified overseas title evidence reaches the final Korean relevance filter');
  assert.match(appSource, /LilacIntegratedSearch\.chooseSource\(group,\{provider:sourceId\?'all':currentSearchFilter,preferredProvider:state\.source,sourceId:requestedSourceId,preferredSourceProvider:preferredSourceProvider\|\|\(sourceId\?'':savedPreference\?\.provider\)\}\)/);
  assert.match(appSource, /openDetail\(button\.dataset\.detailSource,\{groupKey:group\.groupKey,sourceId:button\.dataset\.detailSource,rememberSource:true,preferredSourceProvider:button\.dataset\.detailProvider,sourceGroup:group\}\)/);
  assert.match(appSource, /function showHomeList\(list,label\)\{invalidateIntegratedSearch\(\);switchView\('search'\);hideIntegratedSearchFilters\(\);\$\('#filterBar'\)\.classList\.toggle\('hidden',state\.source!=='linkkf'\)/);
});

test('switching integrated provider filters reuses card nodes until the result groups change', () => {
  if (!rendererOwnsIntegratedSearch) return;
  const start = appSource.indexOf('function renderIntegratedSearchCards()');
  const end = appSource.indexOf('\nfunction renderIntegratedSearchEmpty', start);
  assert.ok(start >= 0 && end > start, 'Missing integrated search card renderer');
  const groupA = { groupKey: 'a', sourceItems: [{ provider: 'reanime' }] };
  const groupB = { groupKey: 'b', sourceItems: [{ provider: 'miruro' }] };
  const grid = { children: [], replaceChildren(...items) { this.children = items; } };
  let created = 0, lastEmptyGroups = null;
  const context = vm.createContext({
    currentSearchGroups: [groupA, groupB], currentSearchFilter: 'all', renderedIntegratedSearchGroups: null,
    LilacIntegratedSearch: { filterGroups },
    $: selector => selector === '#searchGrid' ? grid : null,
    card: item => { created++; return { item, hidden: false }; },
    renderIntegratedSearchEmpty: groups => { lastEmptyGroups = groups; }
  });
  vm.runInContext(`${appSource.slice(start, end)}\nthis.renderCards = renderIntegratedSearchCards;`, context);

  context.renderCards();
  const nodes = [...grid.children];
  assert.equal(created, 2);
  context.currentSearchFilter = 'reanime';
  context.renderCards();
  assert.equal(created, 2, 'provider filter changes must not recreate cards or their event handlers');
  assert.equal(grid.children[0], nodes[0]);
  assert.equal(grid.children[1], nodes[1]);
  assert.equal(nodes[0].hidden, false);
  assert.equal(nodes[1].hidden, true);
  assert.equal(lastEmptyGroups.length, 1);

  context.currentSearchFilter = 'all';
  context.renderCards();
  assert.equal(nodes.every(node => !node.hidden), true, 'resetting to all restores the existing cards');
  context.currentSearchGroups = [{ groupKey: 'c', sourceItems: [{ provider: 'animenosub' }] }];
  context.renderCards();
  assert.equal(created, 3, 'a new result group list replaces the previous card set');
  assert.equal(grid.children.length, 1);
});


test('Dino work index behaves like the original local Korean title cache without mutating source settings', () => {
  const {createWorkIndex,WORK_INDEX_KEY}=integratedSearch;
  const values=new Map([['contentSource','reanime'],['lilacDinoPatch.searchMode','integrated']]);
  const storage={getItem:key=>values.get(key)||null,setItem:(key,value)=>values.set(key,String(value))};
  let now=1900000000000;
  const first=createWorkIndex(storage,{clock:()=>now});
  const anchor=item('reanime','first',{title:'한국 제목',anilistId:12345,year:2026,type:'TV'});
  const secondary=item('miruro','second',{title:'English Title',anilistId:12345,year:2026,type:'TV'});
  first.remember({sourceItems:[anchor,secondary]},{checked:true,names:['원본에서 가져온 한글 제목']});
  first.rememberSearch('한국 제목',{items:[anchor,secondary],statuses:[
    {provider:'reanime',state:'ready',resultCount:1},
    {provider:'miruro',state:'ready',resultCount:1}
  ],titleVariantsResolved:true});
  assert.equal(first.find(anchor).sources.length,2);
  first.flush();
  assert.equal(values.get('contentSource'),'reanime');
  assert.equal(values.get('lilacDinoPatch.searchMode'),'integrated');
  assert.ok(values.get(WORK_INDEX_KEY));
  const second=createWorkIndex(storage,{clock:()=>now});
  assert.equal(second.find(anchor).fresh,true);
  assert.equal(second.find(anchor).sources.length,2);
  assert.equal(second.find(anchor).names.includes('원본에서 가져온 한글 제목'),true);
  assert.equal(second.readSearch('한국 제목').items.length,2);
  const cleared=second.clearSearchResults();
  assert.deepEqual(cleared,{cleared:1,saved:true});
  assert.equal(second.readSearch('한국 제목'),null,'settings cache clear removes only reusable search snapshots');
  assert.equal(second.find(anchor).sources.length,2,'verified work/provider links survive search snapshot cleanup');
  now+=7*60*60*1000;
  assert.equal(second.readSearch('한국 제목'),null,'successful query cache expires');
  assert.equal(second.find(anchor).fresh,true,'verified source mapping lives longer than query results');
  now+=29*24*60*60*1000;
  assert.equal(second.find(anchor).fresh,true,'verified connections remain reusable for 30 days');
  now+=24*60*60*1000;
  assert.equal(second.find(anchor).fresh,false,'verified connection TTL triggers revalidation after 30 days');
  second.invalidate(anchor);
  second.flush();
  assert.equal(second.find(anchor).fresh,false);
});

test('Korean search cache preserves variant identity evidence and rejects legacy snapshots once', () => {
  const {createWorkIndex,WORK_INDEX_KEY}=integratedSearch;
  const values=new Map(),storage={getItem:key=>values.get(key)||null,setItem:(key,value)=>values.set(key,String(value))};
  const index=createWorkIndex(storage,{clock:()=>1000});
  const anchor=item('reanime','cache-anchor',{title:'한국 작품',title_korean:'한국 작품',anilistId:123,year:2024,type:'TV'});
  index.remember({sourceItems:[anchor]});
  index.rememberSearch('한국 작품',{items:[anchor],statuses:[{provider:'reanime',state:'ready'}],
    titleVariantsResolved:true,titleVariantEvidence:[{term:'Foreign Title',kind:'anilist',identity:{
      anilistId:123,year:2024,type:'TV',title_english:'Foreign Title'
    }}]});
  index.flush();
  const restored=createWorkIndex(storage,{clock:()=>1001}).readSearch('한국 작품');
  assert.deepEqual(restored.titleVariantEvidence,[{term:'Foreign Title',kind:'anilist',identity:{
    anilistId:'123',year:2024,type:'TV',title:'Foreign Title'
  }}]);

  const legacyStorage={getItem:key=>key===WORK_INDEX_KEY?JSON.stringify({version:1,works:[],searches:[{
    query:'한국작품',time:1000,sourceIds:[],statuses:[{provider:'reanime',state:'ready'}]
  }]}):null,setItem(){}};
  assert.equal(createWorkIndex(legacyStorage,{clock:()=>1001}).readSearch('한국 작품'),null,
    'an old Korean cache without variant-stage state is re-queried rather than rendered incomplete');
});

test('corrupted work cache is isolated from official settings and conflicting seasons never merge', () => {
  const {createWorkIndex,WORK_INDEX_KEY}=integratedSearch;
  const values=new Map([['contentSource','miruro'],[WORK_INDEX_KEY],['userTheme','dark']]);
  values.set(WORK_INDEX_KEY,'{invalid JSON');
  const storage={getItem:key=>values.get(key)||null,setItem:(key,v)=>values.set(key,String(v))};
  const index=createWorkIndex(storage);
  assert.equal(index.stats().works,0);
  const first=item('reanime','s1',{anilistId:100,year:2023,title:'Same Title'});
  const other=item('miruro','s2',{anilistId:200,year:2026,title:'Same Title'});
  index.remember({sourceItems:[first]},{checked:true});
  index.remember({sourceItems:[other]},{checked:true});
  assert.equal(index.stats().works,2);
  assert.equal(index.find(first).sources.length,1);
  index.flush();
  assert.equal(values.get('contentSource'),'miruro');
  assert.equal(values.get('userTheme'),'dark');
});


test('verified sources, missing matches and transient errors use distinct 30/7/3-day revalidation TTLs', () => {
  const {createWorkIndex,WORK_INDEX_KEY}=integratedSearch;
  let now=1900000000000;
  const stored=new Map();
  const storage={getItem:key=>stored.get(key)||null,setItem:(key,value)=>stored.set(key,String(value))};
  const idx=createWorkIndex(storage,{clock:()=>now});
  const anchor=item('reanime','test-unique',{title:'Unique Anime',anilistId:777777,year:2026,type:'TV'});
  const other=item('miruro','test-match',{title:'Unique Anime',anilistId:777777,year:2026,type:'TV'});
  const sources={sourceItems:[anchor,other]};
  const DAY=24*60*60*1000;
  idx.remember(sources,{checked:true,attempted:true,outcome:'verified'});
  assert.equal(idx.find(anchor).outcome,'verified');
  now+=29*DAY;
  assert.equal(idx.find(anchor).fresh,true);
  now+=DAY;
  assert.equal(idx.find(anchor).fresh,false,'30-day positive refresh threshold');

  idx.remember(sources,{checked:true,attempted:true,outcome:'missing'});
  assert.equal(idx.find(anchor).outcome,'missing');
  now+=6*DAY;
  assert.equal(idx.find(anchor).fresh,true);
  now+=DAY;
  assert.equal(idx.find(anchor).fresh,false,'7-day verified-missing refresh threshold');

  idx.remember(sources,{attempted:true,outcome:'error'});
  assert.equal(idx.find(anchor).outcome,'error');
  now+=2*DAY;
  assert.equal(idx.find(anchor).fresh,true);
  now+=DAY;
  assert.equal(idx.find(anchor).fresh,false,'3-day transient-error refresh threshold');
  assert.equal(idx.find(anchor).sources.length,2,'cached verified links survive expiry and temporary errors');
  idx.flush();

  const fresh=createWorkIndex(storage,{clock:()=>now});
  assert.equal(fresh.find(anchor).outcome,'error','scan outcome persists after restart');
  assert.equal(fresh.find(anchor).sources.length,2);
  fresh.invalidate(anchor);
  assert.equal(fresh.find(anchor).fresh,false,'manual refresh bypasses all policy TTLs');
  assert.ok(stored.has(WORK_INDEX_KEY));
});

test('old local-index entries without scan outcome stay readable and revalidate after 7 days', () => {
  const {createWorkIndex,WORK_INDEX_KEY}=integratedSearch;
  const DAY=24*60*60*1000,now=1900000000000;
  const anchor=item('reanime','older',{title:'Legacy Work',anilistId:987654,year:2024,type:'TV'});
  const old={version:1,works:[{id:'reanime:older',sources:[anchor],names:['Legacy Work'],checkedAt:now-8*DAY,updatedAt:now-8*DAY}],searches:[]};
  const storage={getItem:key=>key===WORK_INDEX_KEY?JSON.stringify(old):null,setItem:()=>{}};
  const idx=createWorkIndex(storage,{clock:()=>now});
  assert.equal(idx.find(anchor).sources.length,1);
  assert.equal(idx.find(anchor).fresh,false);
});


test('three-source observed catalog cards share one work without being counted as verified', () => {
  const {createWorkIndex,PROVIDERS,WORK_INDEX_KEY}=integratedSearch;
  const backing=new Map();
  const storage={getItem:key=>backing.get(key)||null,setItem:(key,value)=>backing.set(key,String(value))};
  let now=1900000000000;
  const index=createWorkIndex(storage,{clock:()=>now});
  const base={title:'Common title',title_english:'Common title',year:2026,type:'TV',anilistId:120091};
  const sources=PROVIDERS.map((provider,i)=>({...base,provider,id:'s'+i,mal_id:provider+':s'+i}));
  assert.equal(index.observe(sources).added,3);
  assert.equal(index.stats().works,1);
  assert.ok(PROVIDERS.every(provider=>index.stats().providers[provider]===1));
  assert.equal(index.find(sources[0]).fresh,false);
  assert.equal(index.observe(sources).added,0);
  index.remember({sourceItems:sources},{checked:true,attempted:true,outcome:'verified'});
  const verified=index.find(sources[0]);
  assert.equal(verified.fresh,true);
  const more={...sources[0],displayTitle:'동일 작품'};
  assert.equal(index.observe([more]).updated,1,'new known Korean title is retained');
  assert.equal(index.find(more).outcome,'verified','observing original cards never resets successful verification');
  index.flush();
  const restored=createWorkIndex(storage,{clock:()=>now});
  assert.equal(restored.find(more).sources.length,3);
  assert.ok(backing.has(WORK_INDEX_KEY));
  const conflicting={...sources[1],id:'new-season',mal_id:'miruro:new-season',anilistId:120092,year:2025};
  assert.equal(restored.observe([conflicting]).added,1);
  assert.equal(restored.stats().works,2,'conflicting years and media IDs remain separate works');
});

test('identical raw source IDs across providers are namespaced in search snapshots', () => {
  const {createWorkIndex,WORK_INDEX_KEY}=integratedSearch;
  const backing=new Map();
  const storage={getItem:key=>backing.get(key)||null,setItem:(key,value)=>backing.set(key,String(value))};
  const one={provider:'reanime',id:'a',mal_id:'same-id',anilistId:900101,title:'Shared ID',year:2026,type:'TV'};
  const two={provider:'miruro',id:'b',mal_id:'same-id',anilistId:900101,title:'Shared ID',year:2026,type:'TV'};
  const index=createWorkIndex(storage);
  index.observe([one,two]);
  assert.equal(index.find(one).sources.length,2,'overlapping raw IDs must not overwrite different suppliers');
  index.rememberSearch('Shared ID',{items:[one,two],statuses:[
    {provider:'reanime',state:'ready'},{provider:'miruro',state:'ready'}
  ]});
  assert.equal(index.readSearch('Shared ID').items.length,2);
  assert.deepEqual(index.readSearch('Shared ID').items.map(x=>x.provider),['reanime','miruro']);
  index.flush();
  const stored=JSON.parse(backing.get(WORK_INDEX_KEY));
  assert.equal(stored.searches[0].sourceIds.length,2);
  const restarted=createWorkIndex(storage);
  assert.deepEqual(restarted.readSearch('Shared ID').items.map(x=>x.provider),['reanime','miruro']);

  const old={version:1,works:stored.works,searches:[{...stored.searches[0],sourceIds:['same-id']}]};
  const legacyStore={getItem:key=>key===WORK_INDEX_KEY?JSON.stringify(old):null,setItem:()=>{}};
  assert.equal(createWorkIndex(legacyStore).readSearch('Shared ID'),null,
    'ambiguous legacy snapshots must be rechecked rather than guessed');
});


test('work index can retain 1200 distinct local works across restart without changing official settings', () => {
  const {createWorkIndex,WORK_INDEX_KEY}=integratedSearch;
  const backing=new Map([['contentSource','reanime'],['lilacDinoPatch.searchMode','integrated']]);
  const storage={getItem:key=>backing.get(key)||null,setItem:(key,value)=>backing.set(key,String(value))};
  const index=createWorkIndex(storage);
  for(let i=0;i<1200;i++)index.observe([{
    provider:'reanime',id:'growing-'+i,mal_id:'reanime:growing-'+i,
    title:'Growth Work '+i,year:2025,anilistId:210000+i,type:'TV'
  }],{limit:1});
  assert.equal(index.stats().works,1200);
  assert.equal(index.flush(),true);
  const restored=createWorkIndex(storage);
  assert.equal(restored.stats().providers.reanime,1200);
  assert.ok(backing.get(WORK_INDEX_KEY).length<1900000);
  assert.equal(backing.get('contentSource'),'reanime');
  assert.equal(backing.get('lilacDinoPatch.searchMode'),'integrated');
});

test('work index reports disk quota errors and retains retryable in-memory changes', () => {
  const {createWorkIndex,WORK_INDEX_KEY}=integratedSearch;
  const backing=new Map();
  let blocked=true;
  const storage={getItem:key=>backing.get(key)||null,setItem:(key,value)=>{
    if(key===WORK_INDEX_KEY&&blocked)throw Error('Quota exceeded');
    backing.set(key,String(value));
  }};
  const index=createWorkIndex(storage);
  index.observe([{provider:'reanime',id:'keep',mal_id:'reanime:keep',title:'Keep Work'}]);
  assert.equal(index.flush(),false);
  assert.equal(backing.has(WORK_INDEX_KEY),false);
  blocked=false;
  assert.equal(index.flush(),true);
  assert.equal(createWorkIndex(storage).stats().works,1);
});


test('one work keeps shared Korean, English and Japanese titles above the three integrated suppliers', () => {
  const {createWorkIndex,PROVIDERS,WORK_INDEX_KEY}=integratedSearch;
  const map=new Map([['contentSource','reanime'],['userTheme','dark']]);
  let now=1900000000000;
  const storage={getItem:k=>map.get(k)||null,setItem:(k,v)=>map.set(k,String(v))};
  const idx=createWorkIndex(storage,{clock:()=>now});
  const sources=PROVIDERS.map((provider,i)=>({
    provider,id:'canonical-'+i,mal_id:provider+':canonical-'+i,
    title:i===2?'공급원 한국어 제목':'Japanese Anime Title',
    title_english:'Japanese Anime Title',
    title_japanese:'日本語の作品名',
    year:2026,type:'TV',anilistId:551199
  }));
  const passive=idx.observe(sources);
  assert.equal(passive.added,3);
  assert.equal(idx.stats().works,1,'all three integrated providers share a single work row');
  assert.equal(idx.find(sources[0]).titles.ko,'공급원 한국어 제목');
  assert.equal(idx.find(sources[0]).titles.koSource,'provider');
  assert.equal(idx.find(sources[0]).titles.en,'Japanese Anime Title');
  assert.equal(idx.find(sources[0]).titles.ja,'日本語の作品名');

  now+=1000;
  idx.rememberTitles(sources[1],{ko:'원본에서 확인한 공식 한국어 제목',en:'Official English Title'},
    {source:'official'});
  for(const source of sources){
    assert.equal(idx.find(source).titles.ko,'원본에서 확인한 공식 한국어 제목');
    assert.equal(idx.find(source).titles.koSource,'official');
    assert.equal(idx.find(source).titles.koCheckedAt,now);
    assert.equal(idx.find(source).titles.manual,false);
  }
  idx.flush();
  const data=JSON.parse(map.get(WORK_INDEX_KEY));
  assert.equal(data.works.length,1);
  assert.equal(data.works[0].sources.length,3);
  assert.equal(data.works[0].titles.ko,'원본에서 확인한 공식 한국어 제목');
  assert.equal(data.works[0].sources[2].title,'공급원 한국어 제목',
    'canonical Korean must not replace the site title needed for its API');

  const restarted=createWorkIndex(storage,{clock:()=>now});
  assert.equal(restarted.find(sources[2]).titles.ko,'원본에서 확인한 공식 한국어 제목');
  assert.equal(map.get('contentSource'),'reanime');
  assert.equal(map.get('userTheme'),'dark');
});

test('user-edited Korean title is authoritative and reset allows original resolver again', () => {
  const {createWorkIndex,WORK_INDEX_KEY}=integratedSearch;
  const raw=new Map();
  let now=1900000000000;
  const storage={getItem:k=>raw.get(k)||null,setItem:(k,v)=>raw.set(k,String(v))};
  const db=createWorkIndex(storage,{clock:()=>now});
  const a={provider:'reanime',id:'a',mal_id:'reanime:a',title:'Initial Korean? English',
    anilistId:112233,year:2025,type:'TV'};
  const b={provider:'miruro',id:'b',mal_id:'miruro:b',title:'Initial Korean? English',
    anilistId:112233,year:2025,type:'TV'};
  db.observe([a,b]);
  db.rememberTitles(a,{ko:'원본 한국어 제목'}, {source:'official'});
  now+=3000;
  assert.equal(db.rememberTitles(b,{ko:'내가 지정한 대표 제목'}, {source:'manual'}),true);
  assert.equal(db.find(a).titles.manual,true);
  assert.equal(db.find(b).titles.koCheckedAt,now);
  assert.equal(db.rememberTitles(a,{ko:'다시 조회한 한국어 제목'}, {source:'official'}),false);
  db.remember({sourceItems:[{...a,displayTitle:'공급원 표시 제목'}]},
    {checked:true,outcome:'verified'});
  assert.equal(db.find(a).titles.ko,'내가 지정한 대표 제목');
  assert.equal(db.rememberTitles(a,{ko:'English only'}, {source:'manual'}),false,
    'manual edit cannot accidentally remove the only Korean title');
  db.flush();
  const read=createWorkIndex(storage,{clock:()=>now});
  assert.equal(read.find(b).titles.ko,'내가 지정한 대표 제목');
  assert.equal(read.find(b).titles.koSource,'manual');
  assert.equal(read.find(b).titles.manual,true);
  assert.equal(read.resetManualKoreanTitle(b),true);
  assert.equal(read.find(a).titles.manual,false);
  assert.equal(read.find(a).titles.koSource,'provider');
  assert.equal(read.rememberTitles(a,{ko:'다시 조회한 한국어 제목'}, {source:'official'}),true);
  assert.equal(read.find(b).titles.ko,'다시 조회한 한국어 제목');
  read.flush();
  assert.equal(JSON.parse(raw.get(WORK_INDEX_KEY)).works[0].titles.manual,false);
});

test('legacy v1 work caches gain a conservative Korean representative without losing provider IDs', () => {
  const {createWorkIndex,WORK_INDEX_KEY}=integratedSearch;
  const anchor={provider:'animenosub',id:'old',mal_id:'animenosub:old',title:'기존의 한국어 제목',
    title_english:'Older English Name',anilistId:448899,year:2024,type:'TV'};
  const other={provider:'miruro',id:'other',mal_id:'miruro:other',title:'Older English Name',
    anilistId:448899,year:2024,type:'TV'};
  const old={version:1,works:[{id:'animenosub:old',sources:[anchor,other],
    names:['기존의 한국어 제목','Older English Name'],checkedAt:100,
    updatedAt:100,attemptedAt:100,outcome:'verified'}],searches:[]};
  const raw=new Map([[WORK_INDEX_KEY,JSON.stringify(old)]]);
  const storage={getItem:k=>raw.get(k)||null,setItem:(k,v)=>raw.set(k,String(v))};
  const index=createWorkIndex(storage,{clock:()=>200});
  assert.equal(index.stats().works,1);
  assert.equal(index.find(anchor).titles.ko,'기존의 한국어 제목');
  assert.equal(index.find(other).titles.en,'Older English Name');
  assert.equal(index.find(anchor).titles.koSource,'provider');
  assert.equal(index.find(anchor).sources.length,2);
  assert.equal(index.find(anchor).checkedAt,100);
});


test('per-source episode refresh persists independently of work title and provider verification',()=>{
  const {createWorkIndex,WORK_INDEX_KEY}=integratedSearch;
  const map=new Map(), storage={getItem:k=>map.get(k)||null,setItem:(k,v)=>map.set(k,String(v))};
  let now=1900000000000;
  const idx=createWorkIndex(storage,{clock:()=>now});
  const a={provider:'reanime',mal_id:'reanime:airing',id:'airing',
    title:'방영 작품',anilistId:89001,year:2026,status:'airing'};
  const b={...a,provider:'miruro',id:'miruro-airing',mal_id:'miruro:airing',
    title:'Airing Series'};
  idx.observe([a,b]);
  idx.remember({sourceItems:[a,b]},{checked:true,outcome:'verified'});
  idx.rememberTitles(a,{ko:'내가 직접 정한 한국어 작품명'},{source:'manual'});
  const verifiedAt=idx.find(a).checkedAt;
  assert.equal(idx.rememberEpisode(a,{count:10,latest:10}),true);
  assert.equal(idx.episodeState(b),null);
  now+=10000;
  assert.equal(idx.rememberEpisode(b,{count:9,latest:9}),true);
  assert.equal(idx.rememberEpisode(a,{count:11,latest:11}),true);
  assert.equal(idx.episodeState(a).newEpisodes,1);
  assert.equal(idx.episodeState(b).latest,9);
  assert.equal(idx.find(b).checkedAt,verifiedAt,
    'episode refresh must never alter integrated-provider matching verification');
  assert.equal(idx.find(a).titles.ko,'내가 직접 정한 한국어 작품명');
  assert.equal(idx.find(a).titles.manual,true);
  const previous=idx.episodeState(a);
  now+=1000;
  assert.equal(idx.rememberEpisode(a,null),true);
  assert.equal(idx.episodeState(a).state,'error');
  assert.equal(idx.episodeState(a).latest,11,'provider outage never means zero available episodes');
  assert.equal(idx.episodeState(a).checkedAt,previous.checkedAt);
  idx.flush();
  assert.equal(JSON.parse(map.get(WORK_INDEX_KEY)).works[0].sources.length,2);
  const reloaded=createWorkIndex(storage,{clock:()=>now});
  assert.equal(reloaded.episodeState(a).latest,11);
  assert.equal(reloaded.episodeState(b).latest,9);
  assert.equal(reloaded.find(a).titles.ko,'내가 직접 정한 한국어 작품명');
  reloaded.observe([a]);
  assert.equal(reloaded.episodeState(a).latest,11,
    'passive catalog card must not erase a saved episode snapshot');
});

test('SQLite hydration preserves the newer per-supplier episode snapshot',()=>{
  const {createWorkIndex}=integratedSearch;
  const cache={getItem:()=>null,setItem:()=>{}};
  let now=1900000000000;
  const idx=createWorkIndex(cache,{clock:()=>now});
  const a={provider:'animenosub',id:'show',mal_id:'animenosub:show',title:'한국 작품',year:2026,
    anilistId:77777};
  idx.observe([a]);
  idx.rememberEpisode(a,{count:15,latest:15});
  const older=idx.exportRows()[0];
  now+=100000;
  idx.rememberEpisode(a,{count:16,latest:16});
  idx.importRows([older]);
  assert.equal(idx.episodeState(a).latest,16);
  const newer=structuredClone(idx.exportRows()[0]);
  newer.sources[0].dinoEpisode={...newer.sources[0].dinoEpisode,
    latest:17,count:17,attemptedAt:now+10,checkedAt:now+10,newEpisodes:1};
  idx.importRows([newer]);
  assert.equal(idx.episodeState(a).latest,17,
    'newer SQLite episode state should hydrate the local cache');
});

test('multilingual title variants reserve Latin and Japanese slots despite many Korean aliases', () => {
  const {titleVariantTerms}=integratedSearch;
  const terms=titleVariantTerms({
    query:'보랏빛 작품',limit:3,
    displayTitles:['보라 제목 1','보라 제목 2','Purple Anime','紫のアニメ','Violet Anime'],
    variants:['보라 추가 제목']
  });
  assert.deepEqual(terms,['Purple Anime','紫のアニメ','보라 제목 1']);
  assert.deepEqual(titleVariantTerms({query:'Purple Anime',
    displayTitles:['紫のアニメ','보랏빛 작품','English Variant'],limit:3}),
    ['紫のアニメ','보랏빛 작품','English Variant']);
});

test('provider playback requires corroborating episode identity beyond provider-local numbers', () => {
  const {uniqueSameEpisode}=integratedSearch;
  const reference={provider:'reanime',number:7,dub:false};
  const right={number:7,dub:false,url:'https://video.example/episode-7'};
  assert.equal(uniqueSameEpisode([right,{number:7,dub:true}],reference,'miruro'),null,
    'matching numbers alone do not identify the same video');
  assert.equal(uniqueSameEpisode([{...right,title:'Episode 7'}],reference,'miruro'),null,
    'provider-generated episode labels are not descriptive identity');
  assert.equal(uniqueSameEpisode([{...right,title:'The Beginning'}],
    {...reference,title:'The Beginning'},'miruro').provider,'miruro');
  assert.equal(uniqueSameEpisode([{...right,number:8,title:'The Beginning'}],
    {...reference,title:'Episode 7: The Beginning'},'miruro').number,8,
    'matching descriptive titles can bridge different numbering schemes');
  assert.equal(uniqueSameEpisode([{...right,number:8,airedDate:'2026-10-03'}],
    {...reference,airedDate:'2026-10-03'},'miruro').number,8,
    'the same verified air date can bridge different numbering schemes');
  assert.equal(uniqueSameEpisode([{...right,title:'The Beginning',url:'https://video.example/episode-7-alt'},
    {...right,title:'The Beginning',url:'https://video.example/episode-7-alt-2'}],
    {...reference,title:'The Beginning'},'miruro'),null,'ambiguous corroborated matches are rejected');
  assert.equal(uniqueSameEpisode([{...right,title:'The Beginning'},
    {...right,title:'The Beginning',dub:true,url:'https://video.example/episode-7-dub'}],
    {...reference,title:'The Beginning'},'miruro').url,'https://video.example/episode-7',
    'a unique matching edition remains selectable');
  assert.equal(uniqueSameEpisode([{...right,provider:'linkani'}],reference,'miruro'),null);
  assert.equal(uniqueSameEpisode([{...right,special:true}],reference,'miruro'),null);
  assert.equal(uniqueSameEpisode([{...right,number:8}],reference,'miruro'),null);
  assert.equal(uniqueSameEpisode([{...right,season:1,title:'The Beginning'}],
    {...reference,season:2,title:'The Beginning'},'miruro'),null,
    'conflicting seasons override matching episode titles');
  assert.equal(uniqueSameEpisode([{...right,season:2}],
    {...reference,season:2},'miruro').provider,'miruro',
    'matching explicit season and episode number is sufficient');
  assert.equal(uniqueSameEpisode([right],{...reference,dub:undefined},'miruro'),null,
    'unknown audio edition is not assumed to be subtitles');
});

test('rapid manual title edits and reset receive increasing durable timestamps', () => {
  const {createWorkIndex}=integratedSearch;
  const bag=new Map();
  const storage={getItem:key=>bag.get(key)||null,setItem:(key,v)=>bag.set(key,String(v))};
  const anchor=item('reanime','rapid-title',{year:2026,anilistId:987654,type:'TV'});
  const index=createWorkIndex(storage,{clock:()=>1900000000000});
  index.remember({sourceItems:[anchor]});
  assert.equal(index.rememberTitles(anchor,{ko:'첫 번째 수동 제목'},{source:'manual'}),true);
  const first=index.find(anchor).titles.koCheckedAt;
  assert.equal(index.rememberTitles(anchor,{ko:'두 번째 수동 제목'},{source:'manual'}),true);
  const second=index.find(anchor).titles.koCheckedAt;
  assert.ok(second>first,'later edits cannot have equal SQLite revision times');
  assert.equal(index.resetManualKoreanTitle(anchor),true);
  assert.ok(index.find(anchor).titles.koCheckedAt>second);
  assert.equal(index.flush(),true);
  assert.equal(JSON.parse(bag.get(integratedSearch.WORK_INDEX_KEY))
    .works[0].titles.manual,false);
});

test('only integrated suppliers show connection reasons rather than treating search hits as links',()=>{
  const {providerConnectionDiagnostics}=integratedSearch;
  const rows=providerConnectionDiagnostics({
    linked:[{provider:'animenosub'}],
    statuses:[
      {provider:'reanime',state:'ready',resultCount:0},
      {provider:'miruro',state:'ready',resultCount:5},
      {provider:'ohli24',state:'partial',resultCount:2},
      {provider:'linkani',state:'failed',resultCount:0}
    ],
    unverified:['miruro']
  });
  const byProvider=Object.fromEntries(rows.map(row=>[row.provider,row.reason]));
  assert.deepEqual(byProvider,{
    reanime:'not-found',miruro:'needs-identity-check',animenosub:'linked'
  });
  const uncertain=providerConnectionDiagnostics({statuses:[{
    provider:'miruro',state:'ready',resultCount:3
  }]});
  assert.equal(uncertain.find(row=>row.provider==='miruro').reason,'unrelated-results');
  assert.equal(uncertain.some(row=>row.provider==='linkani'),false);
  assert.equal(providerConnectionDiagnostics({statuses:[{
    provider:'linkani',state:'ready',pageLimitReached:true,resultCount:1
  }]}).some(row=>row.provider==='linkani'),false);
});

test('partially successful provider lookups can try another official title before giving up',()=>{
  const {providersNeedingTitleVariants}=integratedSearch;
  assert.deepEqual(providersNeedingTitleVariants({statuses:[
    {provider:'miruro',state:'partial',resultCount:0},
    {provider:'reanime',state:'failed',resultCount:0},
    {provider:'linkani',state:'ready',resultCount:2}
  ]}),['miruro']);
});

test('episode zero, specials, OVA, previews and false episode numbers are excluded from regular counts',()=>{
  const {excludedEpisode,playableEpisodeNumber,episodeMetrics}=integratedSearch;
  assert.equal(excludedEpisode({number:0}),true);
  assert.equal(excludedEpisode({name:'0화'}),true);
  assert.equal(excludedEpisode({name:'Episode 0'}),true);
  assert.equal(excludedEpisode({name:'Trailer'}),true);
  assert.equal(excludedEpisode({name:'PV1'}),true);
  assert.equal(excludedEpisode({type:'movie',number:1}),true);
  assert.equal(excludedEpisode({name:'특별편 1화'}),true);
  assert.equal(excludedEpisode({name:'OVA 1',number:1}),true);
  assert.equal(excludedEpisode({kind:'special',number:1}),true);
  assert.equal(excludedEpisode({number:7,isRecap:true}),true);
  assert.equal(excludedEpisode({number:7,is_recap:true}),true);
  assert.equal(playableEpisodeNumber({name:'0화'}),null);
  assert.equal(playableEpisodeNumber({number:7}),7);
  assert.equal(playableEpisodeNumber({number:0}),null);
  const facts=episodeMetrics({episodes:[
    {number:0},{name:'특별편 1화'},{type:'OVA',number:2},{number:9,isRecap:true},
    {number:1},{number:2},{number:2,dub:true},{name:'3화'}
  ]});
  assert.deepEqual(facts,{count:3,latest:3});
});

test('season and cour identity prevents incorrect automatic episode switching',()=>{
  const {episodeSegment,uniqueSameEpisode}=integratedSearch;
  assert.equal(episodeSegment({season:'시즌 2'}),'part:2');
  assert.equal(episodeSegment({cour:2}),'part:2');
  const reference={number:3,dub:false,season:2};
  assert.equal(uniqueSameEpisode([{number:3,season:1}],reference,'miruro'),null);
  assert.equal(uniqueSameEpisode([{number:3}],reference,'miruro'),null,
    'unknown season is not enough evidence for automatic playback switching');
  assert.equal(uniqueSameEpisode([{number:3,season:2,dub:false}],reference,'miruro').number,3);
  assert.equal(uniqueSameEpisode([{number:3,season:2,isSpecial:true}],reference,'miruro'),null);
});

test('diagnostic explanations distinguish ID, season, year and format without authorizing unsafe links',()=>{
  const {identityDifference,identityMatch}=integratedSearch;
  const a={provider:'reanime',id:'a',title:'Same Work',year:2026,type:'TV',season:1};
  assert.equal(identityDifference(a,{provider:'miruro',title:'Same Work',year:2025,type:'TV',season:1}),'year-different');
  assert.equal(identityDifference(a,{provider:'miruro',title:'Same Work',year:2026,type:'TV',season:2}),'season-different');
  assert.equal(identityDifference(a,{provider:'miruro',title:'Same Work',year:2026,type:'OVA',season:1}),'format-different');
  assert.equal(identityDifference({...a,anilistId:123},{provider:'miruro',title:'Same Work',year:2026,anilistId:456}),'id-conflict');
  assert.equal(identityDifference(a,{provider:'miruro',title:'Same Work',year:'',type:'TV',season:1}),'year-unconfirmed');
  assert.equal(identityMatch(a,{provider:'miruro',title:'Same Work',year:2025}),false);
});

test('provider search tracks only actual queried titles, including merged multilingual retries',async()=>{
  const first=await searchProviders({providers:['miruro'],query:'English Title',
    search:async()=>({data:[]})});
  const second=await searchProviders({providers:['miruro'],terms:['日本語のタイトル','English Variant'],search:async()=>({data:[]})});
  const combined=mergeSearchResults(first,second);
  assert.deepEqual(combined.statuses[0].queries,['English Title','日本語のタイトル','English Variant']);
  assert.equal(combined.statuses[0].attempts,3);
  assert.equal(combined.statuses[0].resultCount,0);
});

test('provider search collapses case and whitespace variants before dispatch without rewriting punctuation',async()=>{
  const calls=[];
  const result=await searchProviders({providers:['reanime'],query:'  Frieren   Beyond Journey’s End  ',
    terms:['frieren beyond journey’s end','Frieren Beyond Journey’s End','Frieren: Beyond Journey’s End'],
    localSearch:async()=>null,
    search:async(_provider,term)=>{calls.push(term);return {data:[]}}
  });
  assert.deepEqual(calls,['Frieren   Beyond Journey’s End','Frieren: Beyond Journey’s End'],
    'whitespace and casing duplicates share one request while punctuation remains an independent search term');
  assert.equal(result.statuses[0].attempts,2);
  assert.deepEqual(result.statuses[0].queries,['Frieren   Beyond Journey’s End','Frieren: Beyond Journey’s End']);
});

test('search identity and dispatch normalization stay stable under Turkish casing rules',async()=>{
  const localeIntegratedSearch=loadCommonJsWithTurkishLocale(readPackageFile('src/integrated-search.js'));
  assert.equal(localeIntegratedSearch.identityMatch(
    {provider:'reanime',id:'isekai-a',title:'Isekai Idol',year:2026,type:'TV'},
    {provider:'miruro',id:'isekai-b',title:'isekai idol',year:2026,type:'TV'}
  ),true,'the same English title must not split into different aliases on a Turkish-locale machine');
  const calls=[];
  const result=await localeIntegratedSearch.searchProviders({providers:['reanime'],query:'Isekai Idol',terms:['isekai idol'],
    localSearch:async()=>null,search:async(_provider,term)=>{calls.push(term);return []}});
  assert.deepEqual(calls,['Isekai Idol'],'deduplication keeps the original first query while suppressing its casing-only variant');
  assert.equal(result.statuses[0].attempts,1);
});

test('Adult Catalog title de-duplication and local suggestions use stable casing for English titles', {
  skip: Boolean(previewPath && !appSource.includes('function adultCatalogTitleDetails('))
    ? 'Patch 02 is not selected in this package composition'
    : false
}, () => {
  const detailsStart=appSource.indexOf('function adultCatalogTitleDetails(');
  const detailsEnd=appSource.indexOf('\nfunction updateAdultCatalogCardTitleDetails(',detailsStart);
  const packagedCatalogHelper=Boolean(previewPath&&appSource.includes('function normalizeAdultCatalogText('));
  const normalizeName=packagedCatalogHelper?'normalizeAdultCatalogText':'normalizeSearchText';
  const normalizeStart=appSource.indexOf(`function ${normalizeName}(`);
  const normalizeEnd=appSource.indexOf('\nfunction ',normalizeStart+1);
  assert.ok(detailsStart>=0&&detailsEnd>detailsStart&&normalizeStart>=0&&normalizeEnd>normalizeStart,
    'the Adult Catalog title and its host-safe search normalizer are present');
  const context=vm.createContext({});
  vm.runInContext("String.prototype.toLocaleLowerCase = function() { return this.replace(/I/g, 'ı').replace(/İ/g, 'i').toLowerCase(); };",context);
  vm.runInContext(`${appSource.slice(detailsStart,detailsEnd)}\n${appSource.slice(normalizeStart,normalizeEnd)}`,context);
  const result=JSON.parse(vm.runInContext(`JSON.stringify({
    normalized:${normalizeName}('  Isekai   Idol  '),
    details:adultCatalogTitleDetails({title_native:'異世界アイドル',title_english:'ISEKAI IDOL'},'Isekai Idol')
  })`,context));
  assert.equal(result.normalized,'isekai idol');
  assert.deepEqual(result.details,[{label:'원어',value:'異世界アイドル'}],
    'a casing-only English title does not appear again as a redundant secondary title');
  if(packagedCatalogHelper){
    const retryStart=appSource.indexOf('function filterAdultCatalogRetryEntries(');
    const retryEnd=appSource.indexOf('\nfunction ',retryStart+1);
    assert.ok(retryStart>=0&&retryEnd>retryStart);
    assert.match(appSource.slice(retryStart,retryEnd),/normalizeAdultCatalogText/,
      'packaged Adult Catalog consumers use the helper included with Patch 02');
    assert.doesNotMatch(appSource.slice(retryStart,retryEnd),/normalizeSearchText/,
      'the official host does not need to provide a DinoPatch search helper');
  }
});

test('provider results cannot claim another supplier identity',async()=>{
  const result=await searchProviders({providers:['reanime','miruro'],query:'Frieren',
    localSearch:async()=>null,
    search:async provider=>provider==='reanime'?{data:[
      {provider:'reanime',mal_id:'reanime:frieren',title:'Frieren'},
      {provider:'miruro',mal_id:'miruro:wrong-source',title:'Injected source row'}
    ]}:{data:[{provider:'miruro',mal_id:'miruro:frieren',title:'Frieren'}]}
  });
  const reanime=result.statuses.find(status=>status.provider==='reanime');
  assert.equal(reanime.state,'partial');
  assert.equal(reanime.resultCount,1);
  assert.ok(reanime.failureKinds.includes('provider-error'));
  assert.deepEqual(result.items.map(item=>item.provider),['reanime','miruro']);
  assert.equal(result.items.some(item=>item.mal_id==='miruro:wrong-source'),false);
});

test('malformed provider payload is reported as a provider failure',async()=>{
  const result=await searchProviders({providers:['reanime'],query:'Frieren',
    localSearch:async()=>null,search:async()=>({data:{items:[]}})});
  assert.equal(result.statuses[0].state,'failed');
  assert.ok(result.statuses[0].failureKinds.includes('provider-error'));
  assert.equal(result.items.length,0);
});

test('malformed explicit provider identities are rejected instead of defaulting to the requested source',async()=>{
  const result=await searchProviders({providers:['reanime'],query:'Frieren',
    localSearch:async()=>null,search:async()=>({data:[{provider:{name:'reanime'},mal_id:'bad:1',title:'Frieren'}]})});
  assert.equal(result.statuses[0].state,'failed');
  assert.equal(result.statuses[0].resultCount,0);
  assert.ok(result.statuses[0].failureKinds.includes('provider-error'));
});

test('valid provider results survive alongside malformed and cross-provider rows',async()=>{
  const result=await searchProviders({providers:['reanime'],query:'Frieren',localSearch:async()=>null,
    search:async()=>({data:[
      {provider:'reanime',mal_id:'reanime:frieren',title:'Sousou no Frieren'},
      {provider:{name:'reanime'},mal_id:'invalid:provider-shape',title:'Invalid provider shape'},
      {provider:'miruro',mal_id:'miruro:wrong-provider',title:'Wrong provider result'}
    ]})});
  assert.equal(result.statuses[0].state,'partial');
  assert.equal(result.statuses[0].resultCount,1);
  assert.ok(result.statuses[0].failureKinds.includes('provider-error'));
  assert.deepEqual(result.items.map(item=>item.mal_id),['reanime:frieren']);
});

test('slow supplier request times out without blocking other supplier results',async()=>{
  const result=await searchProviders({providers:['reanime','miruro'],query:'Safe Title',timeoutMs:100,
    localSearch:async()=>null,
    search:async provider=>provider==='reanime'?new Promise(()=>{}):{data:[{
      provider:'miruro',mal_id:'miruro:found',title:'Safe Title',year:2026
    }]}
  });
  assert.equal(result.statuses.find(x=>x.provider==='reanime').state,'failed');
  assert.equal(result.statuses.find(x=>x.provider==='miruro').state,'ready');
  assert.equal(result.items.length,1);
});
