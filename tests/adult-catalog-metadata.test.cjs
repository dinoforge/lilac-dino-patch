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
  assert.equal(received.options.maxWait, 8000);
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
    available: true, requested: 0, records: [], revalidated: { anilistIds: [], malIds: [], sourceWorkKeys: [] }
  });
});

test('large ID pages are split into bounded sequential requests and partial batches never confirm results', async () => {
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
    if(failedBatchCalls===2)throw new Error('429');
    return Object.fromEntries(Object.keys(variables).map((key,index)=>[
      `media${index}`,{id:variables[key],seasonYear:2021,format:'TV',title:{romaji:'Batch title 0'},genres:['Hentai']}
    ]));
  });
  assert.equal(failedBatchCalls,2);
  assert.equal(partial.available,false);
  assert.deepEqual(partial.records,[]);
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
  assert.deepEqual(unavailable, { available: false, requested: 0, records: [] });
  assert.equal(calls, 1);
});

test('AniList failures remain unavailable and do not become empty confirmed results', async () => {
  const result = await lookupAdultCatalogMetadata([item()], async () => { throw new Error('429'); });
  assert.equal(result.available, false);
  assert.equal(result.records.length, 0);
  assert.equal(result.requested, 1);
  assert.equal(Object.hasOwn(result, 'revalidated'), false);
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
