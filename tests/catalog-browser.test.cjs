const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createCatalogBrowser } = require('../electron/catalog-browser.cjs');

function setup(overrides = {}) {
  const requests = [];
  const deps = {
    reanimeBase: 'https://reanime.test', animenosubBase: 'https://animenosub.test', ohliBase: 'https://ohli.test',
    linkaniBase: 'https://linkani.test',
    reanimeFetch: async url => { requests.push(url); return url.includes('facets=true') ? { facets: { genres: { Action: 100, Comedy: 200 }, format: { TV: 100, MOVIE: 30 } } } : { results: Array.from({ length: 36 }, (_, at) => ({ mal_id: String(Number(new URL(url).searchParams.get('offset')) + at), title: `작품 ${at}` })), total: 80 }; },
    reanimeItems: root => root.results,
    animenosubFetch: async url => { requests.push(url); return '<input name="genre[]" value="action"><input name="type" value="tv"><input name="type" value="movie"><input name="season[]" value="winter-2026"><input name="season[]" value="spring-2026"><input name="season[]" value="fall-2025">'; },
    animenosubItems: () => [],
    linkkfTags: async () => ({ genres: [{ id: 10, name: '액션' }], formats: [{ id: 20, name: '극장판' }], years: [{ id: 30, name: '2026년' }] }),
    linkkfFilter: async request => { requests.push(request); return { data: [{ mal_id: 'linkkf:1' }], total: 100, totalPages: 3 }; },
    miruroApi: async (name, request) => { requests.push(request); return { data: [{ id: 'show' }], next_cursor: 'next:cursor', has_more: true }; },
    miruroItem: raw => ({ mal_id: `miruro:${raw.id}` }),
    ohliBrowse: async (page, format) => { requests.push({ provider: 'ohli24', page, format }); return {
      data: [{ mal_id: 'ohli:tv', type: 'TV' }, { mal_id: 'ohli:movie', type: 'Movie' }], done: page > 1
    }; },
    linkaniFetch: async url => { requests.push(url); return '<a href="/list/2/class/action/">액션</a><a href="/list/2/class/月/">월</a><a href="/list/2/year/2026/">2026년</a><a href="/list/2/year/2025/">2025년</a><a href="/list/2/page/2/">→</a>'; },
    linkaniItems: html => [{ mal_id: `linkani:${requests.length}`, title: html }],
    ...overrides
  };
  return { browser: createCatalogBrowser(deps), requests, deps };
}

test('RE:Anime applies genre, format, year, quarter and sort to the full catalog', async () => {
  const { browser, requests } = setup();
  const first = await browser.browse('reanime', { genre: 'Action', format: 'TV', year: '2026', season: 'FALL', sort: 'score' });
  const url = new URL(requests.at(-1));
  for (const [name, value] of Object.entries({ genre: 'Action', format: 'TV', year: '2026', season: 'FALL', sort: 'score_desc', offset: '0', limit: '36' })) assert.equal(url.searchParams.get(name), value);
  assert.equal(first.total, 80); assert.equal(first.nextOffset, 36); assert.equal(first.done, false);
  await browser.browse('reanime', { genre: 'Comedy', offset: first.nextOffset, sort: 'popular' });
  assert.equal(new URL(requests.at(-1)).searchParams.get('offset'), '36');
  assert.equal(new URL(requests.at(-1)).searchParams.get('genre'), 'Comedy');
});

test('RE:Anime empty results finish and retain a zero total', async () => {
  const h = setup(), original = h.deps.reanimeFetch;
  h.deps.reanimeFetch = url => url.includes('facets=true') ? original(url) : Promise.resolve({ results: [], total: 0 });
  const result = await h.browser.browse('reanime', { year: '1800', season: 'WINTER' });
  assert.equal(result.done, true); assert.equal(result.total, 0); assert.deepEqual(result.data, []);
});

test('facet requests are shared and failed requests can be retried', async () => {
  const h = setup(); await Promise.all([h.browser.facets('reanime'), h.browser.facets('reanime')]);
  assert.equal(h.requests.length, 1);
  let calls = 0;
  const retry = setup({ reanimeFetch: async () => { if (++calls === 1) throw new Error('offline'); return { facets: { genres: { Comedy: 1 }, format: { TV: 1 } } }; } });
  await assert.rejects(retry.browser.facets('reanime'), /offline/);
  assert.equal((await retry.browser.facets('reanime')).genres[0].name, '코미디'); assert.equal(calls, 2);
});

test('unsupported and unknown filters are rejected instead of silently ignored', async () => {
  const h = setup();
  for (const request of [{ genre: 'unknown' }, { format: 'unknown' }, { season: 'FALL' }, { year: 'NaN' }, { year: '2026', season: 'unknown' }]) await assert.rejects(h.browser.browse('reanime', request));
  await assert.rejects(h.browser.browse('miruro', { genre: 'Action' }));
  await assert.rejects(h.browser.browse('ohli24', { year: '2026' }));
  await assert.rejects(h.browser.browse('linkani', { genre: 'missing' }), /장르/);
});

test('Animenosub keeps its native slugs and combines available seasons for a year', async () => {
  const h = setup(), facets = await h.browser.facets('animenosub');
  assert.deepEqual(facets.yearOptions.map(item => item.value), ['2026', '2025']);
  const result = await h.browser.browse('animenosub', { genre: 'action', format: 'tv', year: '2026', sort: 'popular' });
  const params = new URL(h.requests.at(-1)).searchParams;
  assert.equal(params.get('genre[0]'), 'action'); assert.equal(params.get('type'), 'tv');
  assert.equal(params.get('season[0]'), 'winter-2026'); assert.equal(params.get('season[1]'), 'spring-2026');
  assert.equal(result.done, true);
});

test('Animenosub missing quarter returns empty instead of the unfiltered list', async () => {
  const h = setup(); await h.browser.facets('animenosub');
  const count = h.requests.length, result = await h.browser.browse('animenosub', { year: '2026', season: 'SUMMER' });
  assert.deepEqual(result.data, []); assert.equal(result.done, true); assert.equal(h.requests.length, count);
});

test('Linkkf filters with its taxonomy IDs and actual page boundary', async () => {
  const h = setup(), result = await h.browser.browse('linkkf', { genre: '10', format: '20', year: '30', offset: 3 });
  assert.deepEqual(h.requests[0], { page: 3, limit: 36, seasonTypeIds: [20], genreIds: [10], yearIds: [30] });
  assert.equal(result.done, true); assert.equal(result.total, 100);
});

test('Linkkf DNS failure uses the existing LinkAni catalog and filters while other failures remain errors', async () => {
  const dns = Object.assign(new Error('Linkkf DNS failure'), { code: 'LINKKF_DNS' });
  const h = setup({ linkkfTags: async () => { throw dns; } });
  const facets = await h.browser.facets('linkkf');
  assert.equal(facets.fallback, 'linkani');
  assert.match(facets.note, /링크애니의 분류와 작품/);
  assert.deepEqual(facets.genres.map(item => item.value), ['action']);
  const result = await h.browser.browse('linkkf', { genre: 'action', year: '2026', offset: 2 });
  assert.equal(result.fallback, 'linkani');
  assert.match(result.note, /Linkkf에 연결할 수 없어/);
  assert.equal(h.requests.at(-1), 'https://linkani.test/list/2/class/action/year/2026/page/2/');

  const unavailable = Object.assign(new Error('Linkkf HTTP 503'), { code: 'LINKKF_HTTP' });
  const failure = setup({ linkkfTags: async () => { throw unavailable; } });
  await assert.rejects(failure.browser.facets('linkkf'), /HTTP 503/);
  assert.equal(failure.requests.length, 0, 'an HTTP failure must not switch providers');
});

test('concurrent Linkkf facets and browsing share one DNS fallback and one LinkAni taxonomy load', async () => {
  let tagCalls = 0, taxonomyCalls = 0, listCalls = 0;
  const h = setup({
    linkkfTags: async () => { tagCalls++; throw Object.assign(new Error('DNS failure'), { code: 'LINKKF_DNS' }); },
    linkaniFetch: async url => {
      h.requests.push(url);
      if (url === 'https://linkani.test/list/2/') taxonomyCalls++;
      else listCalls++;
      return '<a href="/list/2/class/action/">액션</a><a href="/list/2/year/2026/">2026년</a>';
    }
  });
  const [facets, result] = await Promise.all([
    h.browser.facets('linkkf'),
    h.browser.browse('linkkf', { genre: 'action', year: '2026' })
  ]);
  assert.equal(facets.fallback, 'linkani');
  assert.equal(result.fallback, 'linkani');
  assert.equal(tagCalls, 1);
  assert.equal(taxonomyCalls, 1);
  assert.equal(listCalls, 1);
});

test('Miruro sends only its supported year and quarter filters and preserves cursor pagination', async () => {
  const h = setup(), first = await h.browser.browse('miruro', { year: '2026', season: 'SPRING', sort: 'popular' });
  assert.equal(first.nextOffset, 'next:cursor'); assert.equal(first.done, false);
  await h.browser.browse('miruro', { year: '2026', season: 'SPRING', offset: first.nextOffset });
  assert.equal(h.requests.at(-1).cursor, 'next:cursor'); assert.equal(h.requests.at(-1).season_year, '2026'); assert.equal(h.requests.at(-1).season, 'SPRING');
});

test('Ani24 uses the current provider catalog and carries its format filter through paging', async () => {
  const h = setup(), first = await h.browser.browse('ohli24', { format: 'Movie' });
  assert.equal(first.data.length, 1); assert.equal(first.data[0].mal_id, 'ohli:movie'); assert.equal(first.done, false);
  await h.browser.browse('ohli24', { format: 'Movie', offset: first.nextOffset });
  assert.deepEqual(h.requests, [
    { provider: 'ohli24', page: 1, format: 'Movie' },
    { provider: 'ohli24', page: 2, format: 'Movie' }
  ]);
});

test('LinkAni facets and browse reuse its live year and class routes, excluding weekday classes from genres', async () => {
  const h = setup(), facets = await h.browser.facets('linkani');
  assert.deepEqual(facets.genres.map(item => item.value), ['action']);
  assert.deepEqual(facets.yearOptions.map(item => item.value), ['2026', '2025']);
  assert.equal(facets.season, false);
  const result = await h.browser.browse('linkani', { genre: 'action', year: '2026', offset: 2 });
  assert.equal(h.requests.at(-1), 'https://linkani.test/list/2/class/action/year/2026/page/2/');
  assert.equal(result.done, false);
  assert.equal(result.nextOffset, 3);
});

test('recent update sorting retains source order and applies available filters', async () => {
  const data = [{ mal_id: 'match', year: 2026, season: 'FALL', type: 'TV', genres: [{ name: 'Action' }] }, { mal_id: 'outside', year: 2025, season: 'FALL', type: 'TV', genres: [{ name: 'Action' }] }];
  const h = setup({ updates: { snapshot: async () => data, page: async () => ({ data: [{ mal_id: 'movie', type: 'Movie' }, { mal_id: 'tv', type: 'TV' }], nextOffset: 1, done: true }) } });
  const result = await h.browser.browse('reanime', { sort: 'updated', year: '2026', genre: 'Action' });
  assert.deepEqual(result.data.map(item => item.mal_id), ['match']); assert.equal(result.total, 1);
  const ohli = await h.browser.browse('ohli24', { sort: 'updated', format: 'TV' });
  assert.deepEqual(ohli.data.map(item => item.mal_id), ['tv']);

  const lowercase = setup({
    reanimeFetch: async url => url.includes('facets=true') ? { facets: { genres: { action: 1 }, format: { TV: 1 } } } : { results: [], total: 0 },
    updates: { snapshot: async () => data }
  });
  const normalized = await lowercase.browser.browse('reanime', { sort: 'updated', genre: 'action' });
  assert.deepEqual(normalized.data.map(item => item.mal_id), ['match', 'outside']);
});

test('ReAnime year sort uses the indexed release catalog and applies all facets', async () => {
  const data = [{ mal_id: 'fall', year: 2026, season: 'FALL', type: 'TV', genres: [{ name: 'Action' }] }, { mal_id: 'winter', year: 2026, season: 'WINTER', type: 'TV', genres: [{ name: 'Comedy' }] }];
  const h = setup({ reanimeReleaseItems: () => data });
  const result = await h.browser.browse('reanime', { sort: 'year', year: '2026', genre: 'Action' });
  assert.deepEqual(result.data.map(item => item.mal_id), ['fall']); assert.equal(result.total, 1);
  const pending = setup({ reanimeReleaseItems: () => null });
  await assert.rejects(pending.browser.browse('reanime', { sort: 'year' }), /분기 정보/);
});
