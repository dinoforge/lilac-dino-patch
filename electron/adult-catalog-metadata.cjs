'use strict';

const MAX_CATALOG_ITEMS = 36;
const MAX_TITLE_LOOKUP_ITEMS = 8;
const MAX_TITLES_PER_LOOKUP = 2;
const MAX_TITLE_CANDIDATES = 5;
const MAX_REQUESTS_PER_QUERY = 12;
const MEDIA_FIELDS = 'id idMal format season seasonYear startDate { year } title { romaji english native } synonyms genres';
const MEDIA_FORMATS = new Set(['TV', 'TV_SHORT', 'MOVIE', 'SPECIAL', 'OVA', 'ONA', 'MUSIC']);
const MEDIA_SEASONS = new Set(['WINTER', 'SPRING', 'SUMMER', 'FALL']);

function positiveId(value) {
  if (!(typeof value === 'number' || (typeof value === 'string' && /^\d+$/.test(value.trim())))) return null;
  const id = Number(value);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

function normalized(value) {
  return typeof value === 'string' ? value.normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase() : '';
}

function hasExplicitHentaiGenre(genres) {
  return Array.isArray(genres) && genres.some(genre => normalized(typeof genre === 'string' ? genre : genre?.name) === 'hentai');
}

function sourceTitleValues(item) {
  return [...new Set([
    item?.title,
    item?.title_english,
    item?.title_japanese,
    item?.romaji,
    item?.title_native,
    item?.title_original
  ].filter(value => typeof value === 'string').map(value => value.trim())
    .filter(value => value.length >= 3 && value.length <= 300))].slice(0, MAX_TITLES_PER_LOOKUP);
}

function seasonName(value) {
  const season = typeof value === 'string' ? value.toUpperCase().match(/\b(WINTER|SPRING|SUMMER|FALL)\b/)?.[1] : '';
  return MEDIA_SEASONS.has(season) ? season : '';
}

function sourceIdentity(item) {
  if (item?.provider !== 'reanime' || typeof item.id !== 'string' ||
    !/^[\p{L}\p{N}._~-]{1,200}$/u.test(item.id) || item.mal_id !== `reanime:${item.id}`) return null;
  const year = positiveId(item.year);
  const format = typeof item.type === 'string' ? item.type.trim().toUpperCase() : '';
  const titles = sourceTitleValues(item);
  if (!year || year < 1900 || year > 2100 || !MEDIA_FORMATS.has(format) || !titles.length) return null;
  return {
    provider: 'reanime', id: item.id, workKey: item.mal_id,
    title: titles[0], titles, year, format, season: seasonName(item.season)
  };
}

function catalogQueries(items) {
  if (!Array.isArray(items) || items.length > MAX_CATALOG_ITEMS) return { valid: false, requests: [] };
  const requests = new Map();
  const titleCandidates = [];
  for (const item of items) {
    if (item?.provider !== 'reanime' || typeof item.id !== 'string' ||
      !/^[\p{L}\p{N}._~-]{1,200}$/u.test(item.id) || item.mal_id !== `reanime:${item.id}` ||
      hasExplicitHentaiGenre(item.genres)) continue;
    const anilistId = positiveId(item.anilistId);
    const malId = positiveId(item.malId);
    const kind = anilistId ? 'id' : malId ? 'idMal' : null;
    const id = anilistId || malId;
    if (kind) {
      const key = `${kind}:${id}`;
      if (!requests.has(key)) requests.set(key, { kind, id, linkedIds: { anilistIds: new Set(), malIds: new Set() } });
      const request = requests.get(key);
      if (anilistId) request.linkedIds.anilistIds.add(anilistId);
      if (malId) request.linkedIds.malIds.add(malId);
      continue;
    }
    const identity = sourceIdentity(item);
    if (identity) titleCandidates.push(identity);
  }

  // If the provider has duplicate entries with the same title/year/format/season,
  // a title lookup cannot safely bind AniList metadata to either source ID.
  const identityCounts = new Map();
  for (const identity of titleCandidates) {
    const key = [normalized(identity.titles[0]), identity.year, identity.format, identity.season].join('|');
    identityCounts.set(key, (identityCounts.get(key) || 0) + 1);
  }
  const selected = titleCandidates.filter(identity => {
    const key = [normalized(identity.titles[0]), identity.year, identity.format, identity.season].join('|');
    return identityCounts.get(key) === 1;
  }).slice(0, MAX_TITLE_LOOKUP_ITEMS);
  const searchRequests = new Map();
  for (const identity of selected) {
    for (const title of identity.titles) {
      const key = normalized(title);
      if (!searchRequests.has(key)) searchRequests.set(key, { kind: 'search', title, identities: [] });
      const request = searchRequests.get(key);
      if (!request.identities.some(existing => existing.workKey === identity.workKey)) request.identities.push(identity);
    }
  }
  return { valid: true, requests: [...requests.values(), ...searchRequests.values()] };
}

function buildQuery(requests) {
  const variables = {};
  const declarations = [];
  const fields = [];
  let idIndex = 0;
  let searchIndex = 0;
  requests.forEach(request => {
    if (request.kind === 'search') {
      const alias = `search${searchIndex++}`;
      const variable = `${alias}Title`;
      variables[variable] = request.title;
      declarations.push(`$${variable}: String`);
      fields.push(`${alias}: Page(perPage: ${MAX_TITLE_CANDIDATES}) { pageInfo { hasNextPage } media(search: $${variable}, type: ANIME) { ${MEDIA_FIELDS} } }`);
      return;
    }
    const alias = `media${idIndex++}`;
    const variable = `${alias}Id`;
    variables[variable] = request.id;
    declarations.push(`$${variable}: Int`);
    fields.push(`${alias}: Media(${request.kind}: $${variable}, type: ANIME) { ${MEDIA_FIELDS} }`);
  });
  return { query: `query(${declarations.join(', ')}) { ${fields.join(' ')} }`, variables };
}

function toHentaiRecord(media, sourceMatch = null) {
  if (!media || !hasExplicitHentaiGenre(media.genres)) return null;
  const anilistId = positiveId(media.id);
  const malId = positiveId(media.idMal);
  const year = positiveId(media.seasonYear) || positiveId(media.startDate?.year);
  const titles = [...new Set([
    media.title?.romaji,
    media.title?.english,
    media.title?.native,
    ...(Array.isArray(media.synonyms) ? media.synonyms : [])
  ].filter(value => typeof value === 'string').map(value => value.trim()).filter(value => value && value.length <= 300))].slice(0, 32);
  if ((!anilistId && !malId && !sourceMatch) || !year || !titles.length) return null;
  const record = {
    source: 'AniList GraphQL',
    status: 'CONFIRMED_HENTAI',
    anilistId,
    malId,
    year,
    format: typeof media.format === 'string' ? media.format : '',
    season: typeof media.season === 'string' ? media.season : '',
    titles,
    evidence: { field: 'genres', value: 'Hentai' }
  };
  if (sourceMatch) {
    record.matchMethod = 'exact-title-year-format';
    record.sourceMatch = { ...sourceMatch };
  }
  return record;
}

function exactTitleYearFormatMatch(media, identity, requestedTitle) {
  if (!media || !identity || typeof requestedTitle !== 'string') return false;
  const titles = [media.title?.romaji, media.title?.english, media.title?.native,
    ...(Array.isArray(media.synonyms) ? media.synonyms : [])]
    .filter(value => typeof value === 'string').map(normalized).filter(Boolean);
  if (!titles.includes(normalized(requestedTitle)) || !identity.titles.some(title => titles.includes(normalized(title)))) return false;
  const year = positiveId(media.seasonYear) || positiveId(media.startDate?.year);
  if (year !== identity.year || media.format !== identity.format || !MEDIA_FORMATS.has(media.format)) return false;
  const foundSeason = seasonName(media.season);
  if (identity.season && identity.season !== foundSeason) return false;
  return true;
}

async function lookupAdultCatalogMetadata(items, requestGraphql) {
  if (typeof requestGraphql !== 'function') return { available: false, requested: 0, records: [] };
  const catalog = catalogQueries(items);
  if (!catalog.valid) return { available: false, requested: 0, records: [] };
  if (!catalog.requests.length) return { available: true, requested: 0, records: [], revalidated: { anilistIds: [], malIds: [], sourceWorkKeys: [] } };

  try {
    const batches = [];
    const revalidatedAniListIds = new Set();
    const revalidatedMalIds = new Set();
    for (let offset = 0; offset < catalog.requests.length; offset += MAX_REQUESTS_PER_QUERY) {
      const requests = catalog.requests.slice(offset, offset + MAX_REQUESTS_PER_QUERY);
      const { query, variables } = buildQuery(requests);
      const data = await requestGraphql(query, variables, { maxWait: 8000 });
      let mediaIndex = 0;
      let searchIndex = 0;
      const malformed = requests.some(request => {
        if (request.kind === 'search') {
          // AniList aliases the root Page field directly, so data.search0 is the page
          // object itself (pageInfo/media), not an object containing another Page.
          const page = data?.[`search${searchIndex++}`];
          return !Array.isArray(page?.media) || typeof page?.pageInfo?.hasNextPage !== 'boolean';
        }
        return !Object.hasOwn(data || {}, `media${mediaIndex++}`);
      });
      if (!data || typeof data !== 'object' || malformed) {
        return { available: false, requested: catalog.requests.length, records: [] };
      }
      batches.push({ requests, data });
    }

    const records = [];
    const sourceCandidates = new Map();
    for (const { requests, data } of batches) {
      let mediaIndex = 0;
      let searchIndex = 0;
      for (const request of requests) {
        if (request.kind !== 'search') {
          const media = data[`media${mediaIndex++}`];
          for (const id of request.linkedIds.anilistIds) revalidatedAniListIds.add(id);
          for (const id of request.linkedIds.malIds) revalidatedMalIds.add(id);
          const returnedAniListId = positiveId(media?.id), returnedMalId = positiveId(media?.idMal);
          if (returnedAniListId) revalidatedAniListIds.add(returnedAniListId);
          if (returnedMalId) revalidatedMalIds.add(returnedMalId);
          const record = toHentaiRecord(media);
          if (record) records.push(record);
          continue;
        }
        const page = data[`search${searchIndex++}`];
        const candidates = page.media;
        for (const identity of request.identities) {
          let bucket = sourceCandidates.get(identity.workKey);
          if (!bucket) sourceCandidates.set(identity.workKey, bucket = { identity, media: new Map(), incomplete: false });
          if (page.pageInfo.hasNextPage) {
            bucket.incomplete = true;
            continue;
          }
          const matches = candidates.filter(media => exactTitleYearFormatMatch(media, identity, request.title));
          if (!matches.length) continue;
          for (const media of matches) {
            const id = positiveId(media?.id);
            if (id) bucket.media.set(id, media);
          }
        }
      }
    }
    const revalidatedSourceKeys = [];
    for (const { identity, media, incomplete } of sourceCandidates.values()) {
      if (!incomplete) revalidatedSourceKeys.push(identity.workKey);
      if (media.size !== 1 || incomplete) continue;
      const [candidate] = media.values();
      const matchingTitle = identity.titles.find(title => {
        const names = [candidate.title?.romaji, candidate.title?.english, candidate.title?.native,
          ...(Array.isArray(candidate.synonyms) ? candidate.synonyms : [])];
        return names.some(name => normalized(name) === normalized(title));
      });
      if (!matchingTitle) continue;
      const record = toHentaiRecord(candidate, {
        provider: identity.provider, id: identity.id, workKey: identity.workKey,
        title: matchingTitle, year: identity.year, format: identity.format, season: identity.season
      });
      if (record) records.push(record);
    }
    return {
      available: true, requested: catalog.requests.length, records,
      revalidated: {
        anilistIds: [...revalidatedAniListIds], malIds: [...revalidatedMalIds], sourceWorkKeys: revalidatedSourceKeys
      }
    };
  } catch {
    return { available: false, requested: catalog.requests.length, records: [] };
  }
}

module.exports = {
  MAX_CATALOG_ITEMS,
  MAX_TITLE_LOOKUP_ITEMS,
  MAX_TITLES_PER_LOOKUP,
  MAX_REQUESTS_PER_QUERY,
  catalogQueries,
  buildQuery,
  exactTitleYearFormatMatch,
  hasExplicitHentaiGenre,
  lookupAdultCatalogMetadata,
  toHentaiRecord
};
