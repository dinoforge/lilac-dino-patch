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
  const seen = new Set();
  return [
    item?.title,
    item?.title_english,
    item?.title_japanese,
    item?.romaji,
    item?.title_native,
    item?.title_original,
    ...(Array.isArray(item?.synonyms) ? item.synonyms.slice(0, 24) : [])
  ].filter(value => typeof value === 'string').map(value => value.trim())
    .filter(value => value.length >= 3 && value.length <= 300)
    .filter(value => {
      const key = normalized(value);
      if (!key || seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .slice(0, MAX_TITLES_PER_LOOKUP);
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
  if (!Array.isArray(items) || items.length > MAX_CATALOG_ITEMS) {
    return { valid: false, requests: [], diagnostics: [{ code: 'REQUEST_INPUT_INVALID', count: 1 }] };
  }
  const requests = new Map();
  const titleCandidates = [];
  const diagnostics = new Map();
  const count = (code, amount = 1) => diagnostics.set(code, (diagnostics.get(code) || 0) + amount);
  for (const item of items) {
    if (item?.provider !== 'reanime' || hasExplicitHentaiGenre(item.genres)) continue;
    if (typeof item.id !== 'string' || !/^[\p{L}\p{N}._~-]{1,200}$/u.test(item.id) ||
      item.mal_id !== `reanime:${item.id}`) {
      count('IDENTITY_UNRESOLVED');
      continue;
    }
    const anilistId = positiveId(item.anilistId);
    const malId = positiveId(item.malId);
    const kind = anilistId ? 'id' : malId ? 'idMal' : null;
    const id = anilistId || malId;
    if (kind) {
      const key = `${kind}:${id}`;
      if (!requests.has(key)) requests.set(key, {
        kind, id, linkedIds: { anilistIds: new Set(), malIds: new Set() }, sourceWorkKeys: new Set()
      });
      const request = requests.get(key);
      if (anilistId) request.linkedIds.anilistIds.add(anilistId);
      if (malId) request.linkedIds.malIds.add(malId);
      request.sourceWorkKeys.add(item.mal_id);
      continue;
    }
    const identity = sourceIdentity(item);
    if (identity) titleCandidates.push(identity);
    else count('IDENTITY_UNRESOLVED');
  }

  // A shared exact title or alias can bind one AniList result to multiple source
  // identities. Suppress every affected source item instead of choosing one by
  // request order, even when their primary display titles differ.
  const titleOwners = new Map();
  for (const identity of titleCandidates) {
    for (const title of new Set(identity.titles.map(normalized).filter(Boolean))) {
      const key = [title, identity.year, identity.format, identity.season].join('|');
      if (!titleOwners.has(key)) titleOwners.set(key, new Set());
      titleOwners.get(key).add(identity.workKey);
    }
  }
  const ambiguousWorkKeys = new Set();
  for (const workKeys of titleOwners.values()) {
    if (workKeys.size > 1) for (const workKey of workKeys) ambiguousWorkKeys.add(workKey);
  }
  const selected = titleCandidates.filter(identity => !ambiguousWorkKeys.has(identity.workKey))
    .slice(0, MAX_TITLE_LOOKUP_ITEMS);
  const selectedKeys = new Set(selected.map(identity => identity.workKey));
  for (const identity of titleCandidates) {
    if (ambiguousWorkKeys.has(identity.workKey)) count('IDENTITY_AMBIGUOUS');
    else if (!selectedKeys.has(identity.workKey)) count('IDENTITY_LOOKUP_DEFERRED');
  }
  const searchRequests = new Map();
  for (const identity of selected) {
    for (const title of identity.titles) {
      const key = normalized(title);
      if (!searchRequests.has(key)) searchRequests.set(key, { kind: 'search', title, identities: [] });
      const request = searchRequests.get(key);
      if (!request.identities.some(existing => existing.workKey === identity.workKey)) request.identities.push(identity);
    }
  }
  return {
    valid: true,
    requests: [...requests.values(), ...searchRequests.values()],
    diagnostics: [...diagnostics].map(([code, count]) => ({ code, count }))
  };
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
  // AniList genres is part of the requested metadata contract. Only a complete
  // string array can establish either explicit Hentai or an explicit negative.
  if (!media || !Array.isArray(media.genres) ||
    !media.genres.every(genre => typeof genre === 'string' && genre.trim().length > 0 && genre.length <= 120)) return null;
  const confirmedHentai = hasExplicitHentaiGenre(media.genres);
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
    status: confirmedHentai ? 'CONFIRMED_HENTAI' : 'NOT_HENTAI',
    anilistId,
    malId,
    year,
    format: typeof media.format === 'string' ? media.format : '',
    season: typeof media.season === 'string' ? media.season : '',
    titles,
    evidence: { field: 'genres', value: confirmedHentai ? 'Hentai' : 'no-explicit-hentai-genre' }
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

function safeDiagnostic(code, requested, { count = 1, httpStatus, phase = 'lookup' } = {}) {
  const result = { code, count, requested, phase };
  if (Number.isInteger(httpStatus) && httpStatus >= 100 && httpStatus <= 599) result.httpStatus = httpStatus;
  return result;
}

function diagnoseMetadataError(error) {
  const message = typeof error?.message === 'string' ? error.message : '';
  const rawStatus = error?.httpStatus ?? error?.status ?? error?.statusCode;
  const parsedStatus = Number(rawStatus) || Number(/(?:AniList\s+)?HTTP\s+(\d{3})/i.exec(message)?.[1]);
  const httpStatus = Number.isInteger(parsedStatus) && parsedStatus >= 100 && parsedStatus <= 599 ? parsedStatus : undefined;
  const code = typeof error?.code === 'string' ? error.code.toUpperCase() : '';
  const name = typeof error?.name === 'string' ? error.name.toLowerCase() : '';
  const lowerMessage = message.toLowerCase();
  const transportCodes = new Set();
  const pendingErrors = [{ value: error, depth: 0 }];
  const seenErrors = new Set();
  while (pendingErrors.length && seenErrors.size < 12) {
    const current = pendingErrors.shift();
    const value = current?.value;
    if (!value || (typeof value !== 'object' && typeof value !== 'function') || seenErrors.has(value)) continue;
    seenErrors.add(value);
    if (typeof value.code === 'string') transportCodes.add(value.code.toUpperCase());
    if (current.depth >= 4) continue;
    if (value.cause) pendingErrors.push({ value: value.cause, depth: current.depth + 1 });
    if (Array.isArray(value.errors)) {
      for (const nested of value.errors.slice(0, 4)) {
        pendingErrors.push({ value: nested, depth: current.depth + 1 });
      }
    }
  }
  if (httpStatus === 429 || code === 'ANILIST_RATE_LIMITED' || code === 'HTTP_429') return { code: 'HTTP_429', httpStatus: 429 };
  if (code.includes('GRAPHQL') || /graphql(?: response)? error/.test(lowerMessage)) return { code: 'GRAPHQL_ERROR' };
  if (name === 'syntaxerror' || ['RESPONSE', 'ANILIST_RESPONSE', 'RESPONSE_FORMAT_ERROR'].includes(code)) {
    return { code: 'RESPONSE_FORMAT_ERROR' };
  }
  const hasTransportCode = (...codes) => codes.some(item => transportCodes.has(item));
  if (name === 'timeouterror' || name === 'aborterror' || hasTransportCode(
    'TIMEOUT', 'ANILIST_TIMEOUT', 'ETIMEDOUT', 'UND_ERR_CONNECT_TIMEOUT',
    'UND_ERR_HEADERS_TIMEOUT', 'UND_ERR_BODY_TIMEOUT', 'ERR_REQUEST_TIMEOUT',
    'ERR_SOCKET_TIMEOUT', 'ERR_CONNECTION_TIMED_OUT'
  ) || /timed? ?out|timeout/.test(lowerMessage)) {
    return { code: 'NETWORK_TIMEOUT' };
  }
  if (httpStatus) return { code: 'HTTP_REQUEST_FAILED', httpStatus };
  if (hasTransportCode('ERR_PROXY_CONNECTION_FAILED', 'ERR_TUNNEL_CONNECTION_FAILED',
    'ERR_HTTP_PROXY_TUNNEL_FAILED', 'UND_ERR_PROXY')) {
    return { code: 'PROXY_CONNECTION_FAILED' };
  }
  if ([...transportCodes].some(item =>
    ['CERT_HAS_EXPIRED', 'CERT_NOT_YET_VALID', 'UNABLE_TO_VERIFY_LEAF_SIGNATURE',
      'UNABLE_TO_GET_ISSUER_CERT', 'SELF_SIGNED_CERT_IN_CHAIN', 'DEPTH_ZERO_SELF_SIGNED_CERT',
      'ERR_TLS_CERT_ALTNAME_INVALID', 'ERR_CERT_AUTHORITY_INVALID'].includes(item) ||
      item.startsWith('CERT_') || item.startsWith('ERR_CERT_'))) {
    return { code: 'TLS_CERTIFICATE_ERROR' };
  }
  if ([...transportCodes].some(item => item.startsWith('ERR_TLS_') || item.startsWith('ERR_SSL_'))) {
    return { code: 'TLS_HANDSHAKE_FAILED' };
  }
  if (hasTransportCode('ENOTFOUND', 'EAI_AGAIN', 'EAI_FAIL', 'EAI_NONAME', 'EAI_NODATA', 'ERR_NAME_NOT_RESOLVED')) {
    return { code: 'DNS_LOOKUP_FAILED' };
  }
  if (hasTransportCode('ECONNREFUSED', 'ECONNRESET', 'EHOSTUNREACH', 'ENETUNREACH',
    'EHOSTDOWN', 'ENETDOWN', 'EPIPE', 'UND_ERR_SOCKET', 'ERR_CONNECTION_REFUSED',
    'ERR_CONNECTION_RESET', 'ERR_ADDRESS_UNREACHABLE')) {
    return { code: 'NETWORK_CONNECTION_FAILED' };
  }
  return { code: 'NETWORK_ERROR' };
}

function emitMetadataDiagnostics(onDiagnostic, diagnostics, requested, phase = 'lookup') {
  if (typeof onDiagnostic !== 'function') return;
  for (const entry of diagnostics) {
    try {
      onDiagnostic(safeDiagnostic(entry.code, requested, {
        count: entry.count,
        httpStatus: entry.httpStatus,
        phase: entry.phase || phase
      }));
    } catch { /* diagnostic logging must not affect classification */ }
  }
}

async function lookupAdultCatalogMetadata(items, requestGraphql, { onDiagnostic } = {}) {
  const unavailable = (code, requested, options = {}) => {
    const diagnostic = safeDiagnostic(code, requested, { ...options, phase: options.phase || 'request' });
    emitMetadataDiagnostics(onDiagnostic, [diagnostic], requested);
    return { available: false, requested, records: [], diagnostics: [diagnostic] };
  };
  if (typeof requestGraphql !== 'function') return unavailable('HTTP_REQUEST_FAILED', 0, { phase: 'client' });
  const catalog = catalogQueries(items);
  if (!catalog.valid) return unavailable('REQUEST_INPUT_INVALID', 0, { phase: 'input' });
  if (!catalog.requests.length) {
    emitMetadataDiagnostics(onDiagnostic, catalog.diagnostics, 0);
    return {
      available: true, requested: 0, records: [], diagnostics: catalog.diagnostics,
      revalidated: { anilistIds: [], malIds: [], sourceWorkKeys: [] }
    };
  }

  try {
    const batches = [];
    const revalidatedAniListIds = new Set();
    const revalidatedMalIds = new Set();
    let requestFailure = null;
    let failedOffset = catalog.requests.length;
    for (let offset = 0; offset < catalog.requests.length; offset += MAX_REQUESTS_PER_QUERY) {
      const requests = catalog.requests.slice(offset, offset + MAX_REQUESTS_PER_QUERY);
      const { query, variables } = buildQuery(requests);
      let data;
      try {
        data = await requestGraphql(query, variables, {
          maxWait: 8000,
          maxAttempts: 1,
          rejectGraphqlErrors: true,
          rejectHttpNotFound: true
        });
      } catch (error) {
        const diagnosis = diagnoseMetadataError(error);
        const phase = ['GRAPHQL_ERROR', 'RESPONSE_FORMAT_ERROR'].includes(diagnosis.code) ? 'response' : 'request';
        requestFailure = { ...diagnosis, phase };
        failedOffset = offset;
        break;
      }
      if (Array.isArray(data?.errors) && data.errors.length) {
        requestFailure = { code: 'GRAPHQL_ERROR', phase: 'response' };
        failedOffset = offset;
        break;
      }
      let mediaIndex = 0;
      let searchIndex = 0;
      const malformed = !data || typeof data !== 'object' || requests.some(request => {
        if (request.kind === 'search') {
          // AniList aliases the root Page field directly, so data.search0 is the page
          // object itself (pageInfo/media), not an object containing another Page.
          const page = data[`search${searchIndex++}`];
          return !page || typeof page !== 'object' || Array.isArray(page) ||
            !Array.isArray(page.media) || !page.media.every(media => media && typeof media === 'object' && !Array.isArray(media)) ||
            typeof page.pageInfo?.hasNextPage !== 'boolean';
        }
        const key = `media${mediaIndex++}`;
        return !Object.hasOwn(data, key) ||
          (data[key] !== null && (typeof data[key] !== 'object' || Array.isArray(data[key])));
      });
      if (malformed) {
        requestFailure = { code: 'RESPONSE_FORMAT_ERROR', phase: 'response' };
        failedOffset = offset;
        break;
      }
      batches.push({ requests, data });
    }

    const records = [];
    const sourceCandidates = new Map();
    const outcomeCounts = new Map(catalog.diagnostics.map(entry => [entry.code, entry.count]));
    const countOutcome = code => outcomeCounts.set(code, (outcomeCounts.get(code) || 0) + 1);
    for (const { requests, data } of batches) {
      let mediaIndex = 0;
      let searchIndex = 0;
      for (const request of requests) {
        if (request.kind !== 'search') {
          const media = data[`media${mediaIndex++}`];
          if (!media) {
            // A successful null lookup is authoritative for this exact queried ID.
            for (const id of request.linkedIds.anilistIds) revalidatedAniListIds.add(id);
            for (const id of request.linkedIds.malIds) revalidatedMalIds.add(id);
            countOutcome('METADATA_NOT_REGISTERED');
            continue;
          }
          const returnedAniListId = positiveId(media.id), returnedMalId = positiveId(media.idMal);
          const requestedId = positiveId(request.id);
          const requestedFieldId = request.kind === 'id' ? returnedAniListId : returnedMalId;
          const linkedAniListIds = [...request.linkedIds.anilistIds];
          const linkedMalIds = [...request.linkedIds.malIds];
          const linkedIdsMatch = (linked, returned) => linked.length === 0
            || (linked.length === 1 && linked[0] === returned);
          if (!requestedId || requestedFieldId !== requestedId
            || !linkedIdsMatch(linkedAniListIds, returnedAniListId)
            || !linkedIdsMatch(linkedMalIds, returnedMalId)) {
            countOutcome('IDENTITY_CONFLICT');
            continue;
          }
          const record = toHentaiRecord(media);
          if (record) {
            records.push(record);
            for (const id of linkedAniListIds) revalidatedAniListIds.add(id);
            for (const id of linkedMalIds) revalidatedMalIds.add(id);
            if (returnedAniListId) revalidatedAniListIds.add(returnedAniListId);
            if (returnedMalId) revalidatedMalIds.add(returnedMalId);
          } else countOutcome('METADATA_INCOMPLETE');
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
          for (const media of matches) {
            const id = positiveId(media?.id);
            if (id) bucket.media.set(id, media);
          }
        }
      }
    }
    const revalidatedSourceKeys = [];
    for (const { identity, media, incomplete } of sourceCandidates.values()) {
      if (incomplete || media.size === 0) {
        countOutcome('IDENTITY_UNRESOLVED');
        continue;
      }
      if (media.size !== 1) {
        countOutcome('IDENTITY_AMBIGUOUS');
        continue;
      }
      const [candidate] = media.values();
      const matchingTitle = identity.titles.find(title => {
        const names = [candidate.title?.romaji, candidate.title?.english, candidate.title?.native,
          ...(Array.isArray(candidate.synonyms) ? candidate.synonyms : [])];
        return names.some(name => normalized(name) === normalized(title));
      });
      if (!matchingTitle) {
        countOutcome('IDENTITY_UNRESOLVED');
        continue;
      }
      const record = toHentaiRecord(candidate, {
        provider: identity.provider, id: identity.id, workKey: identity.workKey,
        title: matchingTitle, year: identity.year, format: identity.format, season: identity.season
      });
      if (record) {
        records.push(record);
        revalidatedSourceKeys.push(identity.workKey);
      } else countOutcome('METADATA_INCOMPLETE');
    }
    const diagnostics = [...outcomeCounts].filter(([, count]) => count > 0)
      .map(([code, count]) => ({ code, count }));
    const retryWorkKeys = requestFailure
      ? [...new Set(catalog.requests.slice(failedOffset).flatMap(request => request.kind === 'search'
        ? request.identities.map(identity => identity.workKey)
        : [...request.sourceWorkKeys]))]
      : [];
    if (requestFailure) {
      diagnostics.push(safeDiagnostic(requestFailure.code, catalog.requests.length, {
        httpStatus: requestFailure.httpStatus, phase: requestFailure.phase
      }));
    }
    emitMetadataDiagnostics(onDiagnostic, diagnostics, catalog.requests.length);
    const revalidated = {
      anilistIds: [...revalidatedAniListIds], malIds: [...revalidatedMalIds], sourceWorkKeys: revalidatedSourceKeys
    };
    return {
      available: !requestFailure || batches.length > 0, requested: catalog.requests.length, records, diagnostics,
      ...(batches.length ? { revalidated } : {}),
      ...(requestFailure ? { retryWorkKeys } : {})
    };
  } catch (error) {
    const diagnosis = diagnoseMetadataError(error);
    const phase = ['GRAPHQL_ERROR', 'RESPONSE_FORMAT_ERROR'].includes(diagnosis.code) ? 'response' : 'request';
    return unavailable(diagnosis.code, catalog.requests.length, { httpStatus: diagnosis.httpStatus, phase });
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
