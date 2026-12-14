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
  const cases = [
    { error: Object.assign(new Error('server response https://private.example/a?key=x'), { code: 'http', status: 503 }), code: 'HTTP_REQUEST_FAILED', httpStatus: 503 },
    { error: Object.assign(new Error('too many requests'), { code: 'rate-limit', status: 429 }), code: 'HTTP_429', httpStatus: 429 },
    { error: Object.assign(new Error('request timed out secret'), { code: 'timeout' }), code: 'NETWORK_TIMEOUT' },
    { error: Object.assign(new Error('AniList GraphQL details with private payload'), { code: 'graphql' }), code: 'GRAPHQL_ERROR' },
    { error: Object.assign(new SyntaxError('Unexpected token in private response'), { code: 'ERR_BODY_PARSE_FAILURE' }), code: 'RESPONSE_FORMAT_ERROR' },
    { error: Object.assign(new Error('invalid JSON private payload'), { code: 'response' }), code: 'RESPONSE_FORMAT_ERROR' },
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
