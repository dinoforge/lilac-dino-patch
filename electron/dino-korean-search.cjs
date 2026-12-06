'use strict';

const INITIALS = 'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ';
const LEADING = 'ᄀᄁᄂᄃᄄᄅᄆᄇᄈᄉᄊᄋᄌᄍᄎᄏᄐᄑᄒ';
const COMPAT_TO_INITIAL = new Map(Array.from(INITIALS, (value, index) => [value, INITIALS[index]]));
const LEADING_TO_INITIAL = new Map(Array.from(LEADING, (value, index) => [value, INITIALS[index]]));

function normalizeKey(value) {
  return String(value || '').normalize('NFKC').toLocaleLowerCase('ko-KR')
    .replace(/[\s\p{P}\p{S}]/gu, '');
}

function initialFor(char) {
  const point = char.codePointAt(0);
  if (point >= 0xAC00 && point <= 0xD7A3) return INITIALS[Math.floor((point - 0xAC00) / 588)];
  return LEADING_TO_INITIAL.get(char) || COMPAT_TO_INITIAL.get(char) || '';
}

function isInitialQuery(value) {
  const chars = Array.from(String(value || '').normalize('NFKC'))
    .filter(char => !/[\s\p{P}\p{S}]/u.test(char));
  return chars.length >= 2 && chars.every(char => Boolean(initialFor(char)));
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

function matchKind(query, titles) {
  const key = normalizeKey(query);
  if (!key) return '';
  const initialQuery = isInitialQuery(query)
    ? Array.from(String(query).normalize('NFKC')).map(initialFor).filter(Boolean).join('') : '';
  if (initialQuery) {
    return titles.some(title => initials(title).includes(initialQuery)) ? 'chosung' : '';
  }

  if (titles.some(title => normalizeKey(title) === key)) return 'title';
  if (Array.from(key).length >= 3 && titles.some(title => normalizeKey(title).includes(key))) return 'alias';
  return '';
}

function searchCatalogKorean(query, items, primaryTitle, { limit = 60 } = {}) {
  if (!Array.isArray(items) || !items.length || !/[가-힣ㄱ-ㅎᄀ-ᇂ]/u.test(String(query || ''))
    || normalizeKey(query).length < 2 && !isInitialQuery(query)) return [];
  const rows = [];
  for (let index = 0; index < items.length; index++) {
    const item = items[index];
    const kind = matchKind(query, koreanTitles(item, primaryTitle));
    if (kind) rows.push({ item, kind, index });
  }

  // A typo fallback is considered only when there are no exact, alias or chosung
  // hits in the local catalog; it never changes identity or provider IDs.
  if (!rows.length && !isInitialQuery(query) && Array.from(normalizeKey(query)).length >= 4
    && /[가-힣]/u.test(String(query || ''))) {
    for (let index = 0; index < items.length; index++) {
      const item = items[index];
      const titles = koreanTitles(item, primaryTitle), key = normalizeKey(query);
      if (titles.some(title => typoSubstringMatch(key, normalizeKey(title), 1)))
        rows.push({ item, kind: 'typo', index });
    }
  }

  const rank = { title: 0, alias: 1, chosung: 2, typo: 3 };
  rows.sort((a, b) => rank[a.kind] - rank[b.kind] || a.index - b.index);
  const maximum = Math.max(1, Math.min(60, Number(limit) || 60));
  return rows.slice(0, maximum).map(({ item, kind }) => {
    const existingKorean = [item?.title_korean, item?.title_ko, item?.korean_title, item?.titleKo]
      .map(value => String(value || '').trim()).find(value => /[가-힣]/u.test(value));
    const resolvedKorean = typeof primaryTitle === 'function' ? String(primaryTitle(item) || '').trim() : '';
    const displayTitle = existingKorean || (/[가-힣]/u.test(resolvedKorean) ? resolvedKorean : '');
    return {
      ...item,
      ...(displayTitle ? { title_korean: displayTitle } : {}),
      dinoKoreanSearchMatch: kind
    };
  });
}

module.exports = { normalizeKey, isInitialQuery, initials, boundedEditDistance, searchCatalogKorean };
