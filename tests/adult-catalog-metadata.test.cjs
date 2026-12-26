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
function extractFunction(name, next, context = {}) {
  const start = app.indexOf(`function ${name}(`);
  const end = app.indexOf(`\nfunction ${next}(`, start);
  assert.ok(start >= 0 && end > start, `missing ${name}`);
  return vm.runInNewContext(`(${app.slice(start, end).trim()})`, context);
}

function identityFunction() {
  return extractFunction('adultCatalogIdentity', 'adultCatalogSnapshotUrl', {
    adultCatalogProviderLabels: { reanime: 'RE:Anime', miruro: 'Miruro', animenosub: 'Animenosub', ohli24: 'Ohli24', linkkf: 'Linkkf' }
  });
}

const item = (overrides = {}) => ({
  provider: 'reanime', id: 'series-77', mal_id: 'reanime:series-77', title: 'Example Japanese Title',
  title_english: 'Example English Title', synonyms: ['Example Alias'], year: 2021, season: 'FALL 2021',
  type: 'TV', anilistId: 100, malId: 200, genres: [], ...overrides
});
// A GraphQL root alias (search0: Page(...)) resolves directly to this Page value.
const searchPage = (media, hasNextPage = false) => ({ pageInfo: { hasNextPage }, media });

test('empty catalog and retry filters avoid title normalization while active filters still match titles', () => {
  let normalizeCalls = 0;
  const normalize = value => { normalizeCalls++; return String(value || '').toLocaleLowerCase(); };
  const filterItems = extractFunction('filterAdultCatalogItems', 'renderAdultCatalog', {
    titleOf: item => item.title_korean || item.title,
    normalizeSearchText: normalize
  });
  const filterRetryEntries = extractFunction('filterAdultCatalogRetryEntries', 'updateAdultCatalogRetrySelectionControls', {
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

test('Adult Catalog retry search caches title terms and invalidates in-place title changes', () => {
  let normalizeCalls = 0;
  const normalizedValues = [];
  const normalize = value => { normalizeCalls++; normalizedValues.push(String(value || '')); return String(value || '').normalize('NFKC').toLocaleLowerCase().replace(/\s+/g, ' ').trim(); };
  const filterRetryEntries = extractFunction('filterAdultCatalogRetryEntries', 'updateAdultCatalogRetrySelectionControls', {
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

test('adult catalog filter matches native and original titles retained in catalogue snapshots', () => {
  const normalize = value => String(value || '').normalize('NFKC').toLocaleLowerCase().replace(/\s+/g, ' ').trim();
  const filterItems = extractFunction('filterAdultCatalogItems', 'renderAdultCatalog', {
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
  const filterItems = extractFunction('filterAdultCatalogItems', 'renderAdultCatalog', {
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
  const filterItems = extractFunction('filterAdultCatalogItems', 'renderAdultCatalog', {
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
  const write = extractFunction('writeAdultCatalogOverride', 'cancelAdultCatalogPage', {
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
  assert.equal(excluded.item, undefined, 'exclude action does not attach an unverified title snapshot');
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
  const filterItems = extractFunction('filterAdultCatalogItems', 'renderAdultCatalog', {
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
  const classify = extractFunction('classifyAdultCatalogItem', 'updateAdultCatalogDecision', { adultCatalogIdentity: identity });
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
  const classify = extractFunction('classifyAdultCatalogItem', 'updateAdultCatalogDecision', { adultCatalogIdentity: identity });
  assert.equal(classify(source, { verifiedMetadata: result.records }).status, 'CONFIRMED_HENTAI');
  assert.equal(classify({ ...source, id: 'other-source', mal_id: 'reanime:other-source' }, { verifiedMetadata: result.records }).status, 'UNKNOWN');
});

test('title lookup rejects wrong year, format, season, near titles, and ambiguous AniList matches', async () => {
  const source = item({ id: 'unmapped-title', mal_id: 'reanime:unmapped-title', title: 'Exact Catalog Title',
    title_english: '', title_japanese: '', romaji: '', anilistId: null, malId: null, year: 2021, type: 'TV', season: 'FALL 2021' });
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
  assert.deepEqual(adultOnly.records, []);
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
  assert.deepEqual(nonHentai.records, []);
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
    if (index === 3) {
      assert.equal(result.records.length, 1);
    } else {
      assert.equal(result.records.length, 0);
    }
  }
});
