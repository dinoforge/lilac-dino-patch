'use strict';

const INITIALS = 'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ';
const LEADING = 'ᄀᄁᄂᄃᄄᄅᄆᄇᄈᄉᄊᄋᄌᄍᄎᄏᄐᄑᄒ';
const COMPAT_TO_INITIAL = new Map(Array.from(INITIALS, (value, index) => [value, INITIALS[index]]));
const LEADING_TO_INITIAL = new Map(Array.from(LEADING, (value, index) => [value, INITIALS[index]]));
const catalogSearchIndexes = new WeakMap();

function normalizeKey(value) {
  return String(value || '').normalize('NFKC').toLocaleLowerCase('ko-KR')
    .replace(/[\s\p{P}\p{S}]/gu, '');
}

function initialFor(char) {
  const point = char.codePointAt(0);
  if (point >= 0xAC00 && point <= 0xD7A3) return INITIALS[Math.floor((point - 0xAC00) / 588)];
  return LEADING_TO_INITIAL.get(char) || COMPAT_TO_INITIAL.get(char) || '';
}

function isInitialConsonant(char) {
  return LEADING_TO_INITIAL.has(char) || COMPAT_TO_INITIAL.has(char);
}

function isKoreanInitialQuery(value) {
  const chars = Array.from(String(value || '').normalize('NFKC'))
    .filter(char => !/[\s\p{P}\p{S}]/u.test(char));
  return chars.length >= 2 && chars.every(isInitialConsonant);
}

function initials(value) {
  return Array.from(String(value || '').normalize('NFKC'))
    .map(initialFor).filter(Boolean).join('');
}

function boundedEditDistance(left, right, limit = 1) {
  const a = Array.from(left), b = Array.from(right);
  if (Math.abs(a.length - b.length) > limit) return limit + 1;
  let previous = Array.from({ length: b.length + 1 }, (_, index) => index);
  for (let row = 1; row <= a.length; row++) {
    const current = [row];
    let rowMin = row;
    for (let column = 1; column <= b.length; column++) {
      const cost = a[row - 1] === b[column - 1] ? 0 : 1;
      current[column] = Math.min(
        current[column - 1] + 1,
        previous[column] + 1,
        previous[column - 1] + cost
      );
      rowMin = Math.min(rowMin, current[column]);
    }
    if (rowMin > limit) return limit + 1;
    previous = current;
  }
  return previous[b.length];
}

function typoSubstringMatch(queryKey, candidateKey, limit = 1) {
  const query = Array.from(queryKey), candidate = Array.from(candidateKey);
  if (query.length < 4 || candidate.length < query.length - limit) return false;
  const minLength = Math.max(1, query.length - limit);
  const maxLength = Math.min(candidate.length, query.length + limit);
  for (let start = 0; start <= candidate.length - minLength; start++) {
    for (let length = minLength; length <= maxLength && start + length <= candidate.length; length++) {
      const distance = boundedEditDistance(query.join(''), candidate.slice(start, start + length).join(''), limit);
      if (distance > 0 && distance <= limit) return true;
    }
  }
  return false;
}

function koreanTitles(item, primaryTitle) {
  const values = [
    typeof primaryTitle === 'function' ? primaryTitle(item) : primaryTitle,
    item?.title_korean, item?.title_ko, item?.korean_title, item?.titleKo,
    item?.displayTitle, item?.title, item?.title_original, item?.title_native
  ];
  for (const field of ['synonyms', 'aliases', 'titleVariants', 'title_variants']) {
    const candidate = item?.[field];
    if (Array.isArray(candidate)) values.push(...candidate.slice(0, 24));
    else if (typeof candidate === 'string') values.push(...candidate.split(/[,|/]/).slice(0, 24));
  }
  return [...new Set(values.map(value => String(value || '').trim().slice(0, 240)))]
    .filter(value => /[가-힣]/u.test(value));
}

function catalogSearchIndex(items) {
  let cached = catalogSearchIndexes.get(items);
  if (cached) return cached;

  // Catalog refreshes replace the array, so the WeakMap naturally drops the
  // prepared keys when a new snapshot arrives without retaining old catalogs.
  cached = items.map((item, index) => ({
    item,
    index,
    titles: koreanTitles(item).map(title => ({ key: normalizeKey(title), initials: initials(title) }))
      .filter(title => title.key)
  }));
  catalogSearchIndexes.set(items, cached);
  return cached;
}

function searchCatalogKorean(query, items, primaryTitle, { limit = 60 } = {}) {
  if (!Array.isArray(items) || !items.length || !/[가-힣ㄱ-ㅎᄀ-ᇂ]/u.test(String(query || ''))) return [];
  const queryKey = normalizeKey(query);
  const initialQuery = isKoreanInitialQuery(query);
  if (Array.from(queryKey).length < 2 && !initialQuery) return [];
  const initialKey = initialQuery ? initials(query) : '';
  const index = catalogSearchIndex(items);
  const rows = [], resolvedTitles = new Array(index.length), dynamicTitles = new Array(index.length);
  for (const record of index) {
    const resolved = typeof primaryTitle === 'function' ? String(primaryTitle(record.item) || '').trim() : '';
    resolvedTitles[record.index] = resolved;
    const dynamicKey = /[가-힣]/u.test(resolved) ? normalizeKey(resolved) : '';
    const dynamic = dynamicKey ? { key: dynamicKey, ...(initialQuery ? { initials: initials(resolved) } : {}) } : null;
    dynamicTitles[record.index] = dynamic;

    let kind = '';
    if (initialQuery) {
      if (record.titles.some(title => title.initials.includes(initialKey)) || dynamic?.initials.includes(initialKey)) kind = 'chosung';
    } else if (record.titles.some(title => title.key === queryKey) || dynamic?.key === queryKey) kind = 'title';
    else if (Array.from(queryKey).length >= 3
      && (record.titles.some(title => title.key.includes(queryKey)) || dynamic?.key.includes(queryKey))) kind = 'alias';
    if (kind) rows.push({ item: record.item, kind, index: record.index });
  }

  // A typo fallback is considered only when there are no exact, alias or chosung
  // hits in the local catalog; it never changes identity or provider IDs.
  if (!rows.length && !initialQuery && Array.from(queryKey).length >= 4
    && /[가-힣]/u.test(String(query || ''))) {
    for (const record of index) {
      const dynamic = dynamicTitles[record.index];
      if (record.titles.some(title => typoSubstringMatch(queryKey, title.key, 1))
        || dynamic && typoSubstringMatch(queryKey, dynamic.key, 1)) {
        rows.push({ item: record.item, kind: 'typo', index: record.index });
      }
    }
  }

  const rank = { title: 0, alias: 1, chosung: 2, typo: 3 };
  rows.sort((a, b) => rank[a.kind] - rank[b.kind] || a.index - b.index);
  const maximum = Math.max(1, Math.min(60, Number(limit) || 60));
  // Provider catalog snapshots can contain repeated rows for the same work.
  // Collapse only stable provider identities before applying the result cap so
  // duplicates cannot crowd distinct seasons or specials out of the search.
  const seen = new Set(), uniqueRows = [];
  for (const row of rows) {
    const rawId = row.item?.id;
    const id = typeof rawId === 'string' || typeof rawId === 'number' ? String(rawId).trim() : '';
    const provider = typeof row.item?.provider === 'string' ? row.item.provider : '';
    const identity = id && provider ? JSON.stringify([provider, id]) : '';
    if (identity && seen.has(identity)) continue;
    if (identity) seen.add(identity);
    uniqueRows.push(row);
  }
  return uniqueRows.slice(0, maximum).map(({ item, kind, index }) => {
    const existingKorean = [item?.title_korean, item?.title_ko, item?.korean_title, item?.titleKo]
      .map(value => String(value || '').trim()).find(value => /[가-힣]/u.test(value));
    const resolvedKorean = resolvedTitles[index] || '';
    const displayTitle = existingKorean || (/[가-힣]/u.test(resolvedKorean) ? resolvedKorean : '');
    return {
      ...item,
      ...(displayTitle ? { title_korean: displayTitle } : {}),
      dinoKoreanSearchMatch: kind
    };
  });
}

function positiveId(value) {
  const number = Number(value);
  return Number.isSafeInteger(number) && number > 0 ? number : null;
}

function releaseYear(value) {
  const match = String(value || '').match(/(?:^|\D)((?:19|20)\d{2})(?:\D|$)/u);
  return match ? Number(match[1]) : null;
}

function seasonCode(value) {
  const text = String(value || '').normalize('NFKC').toUpperCase();
  for (const season of ['WINTER', 'SPRING', 'SUMMER', 'FALL']) {
    if (text.includes(season)) return season;
  }
  return '';
}

function anilistFormat(value) {
  const text = String(value || '').normalize('NFKC').toUpperCase().replace(/[\s_-]/g, '');
  if (/MOVIE|FILM|극장판|영화/u.test(text)) return 'MOVIE';
  if (/TVSHORT|SHORT/u.test(text)) return 'TV_SHORT';
  if (/^TV$/u.test(text)) return 'TV';
  if (/OVA/u.test(text)) return 'OVA';
  if (/ONA/u.test(text)) return 'ONA';
  if (/SPECIAL|스페셜|특별편|총집편/u.test(text)) return 'SPECIAL';
  if (/MUSIC/u.test(text)) return 'MUSIC';
  return '';
}

function metadataCompatible(anime, media) {
  const sourceYear = releaseYear(anime?.year) || releaseYear(anime?.season);
  const mediaYear = positiveId(media?.seasonYear) || positiveId(media?.startDate?.year);
  if (sourceYear && mediaYear && sourceYear !== mediaYear) return false;

  const sourceFormat = [anime?.format, anime?.type].map(anilistFormat).find(Boolean) || '';
  const mediaFormat = anilistFormat(media?.format);
  if (sourceFormat && mediaFormat && sourceFormat !== mediaFormat) return false;

  const sourceSeason = seasonCode(anime?.season);
  const mediaSeason = seasonCode(media?.season);
  if (sourceSeason && mediaSeason && sourceSeason !== mediaSeason) return false;
  return true;
}

function resolveAniListTitleCandidate(items, { title = '', anime = {}, anilistId = null } = {}) {
  if (!Array.isArray(items)) return null;
  const candidates = items.filter(item => item && typeof item === 'object');
  const expectedAniListId = positiveId(anilistId) || positiveId(anime?.anilistId);
  // Only the adapter's canonical malId field is trusted. `mal_id` belongs to
  // the selected provider and may be that provider's own opaque or numeric ID.
  const expectedMalId = positiveId(anime?.malId);

  if (expectedAniListId) {
    const matches = candidates.filter(item => positiveId(item.id) === expectedAniListId);
    if (matches.length !== 1) return null;
    const match = matches[0];
    const actualMalId = positiveId(match.idMal);
    if (expectedMalId && actualMalId && expectedMalId !== actualMalId) return null;
    return metadataCompatible(anime, match) ? match : null;
  }

  if (expectedMalId) {
    const matches = candidates.filter(item => positiveId(item.idMal) === expectedMalId);
    if (matches.length !== 1 || !metadataCompatible(anime, matches[0])) return null;
    return matches[0];
  }

  const expectedTitles = new Set([
    title, anime?.title, anime?.title_korean, anime?.title_english,
    anime?.title_japanese, anime?.title_native, anime?.title_original,
    anime?.romaji, anime?.nativeTitle
  ].map(normalizeKey).filter(value => value.length >= 2));
  if (!expectedTitles.size) return null;

  const exact = candidates.filter(item => {
    const mediaTitles = [item.title?.native, item.title?.english, item.title?.romaji,
      ...(Array.isArray(item.synonyms) ? item.synonyms : [])];
    return mediaTitles.some(value => expectedTitles.has(normalizeKey(value)));
  }).filter(item => metadataCompatible(anime, item));
  return exact.length === 1 ? exact[0] : null;
}

module.exports = {
  normalizeKey,
  isKoreanInitialQuery,
  initials,
  boundedEditDistance,
  searchCatalogKorean,
  resolveAniListTitleCandidate
};
