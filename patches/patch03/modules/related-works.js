(function (root) {
  const labels = new Map([
    ['SEQUEL', '정식 후속작'],
    ['PREQUEL', '전편'],
    ['SIDE_STORY', '외전'],
    ['SPIN_OFF', '스핀오프'],
    ['ADAPTATION', '원작·각색 관계'],
    ['SOURCE', '원작 기반'],
    ['PARENT', '상위 작품'],
    ['ALTERNATIVE', '대체 설정·판본'],
    ['SUMMARY', '요약·총집편'],
    ['COMPILATION', '모음 작품'],
    ['CONTAINS', '포함 작품'],
    ['CHARACTER', '등장인물 관련'],
    ['OTHER', '기타 관련 작품'],
  ]);
  const order = new Map([
    ['SEQUEL', 0], ['PREQUEL', 1], ['SIDE_STORY', 2], ['SPIN_OFF', 3],
    ['ADAPTATION', 4], ['SOURCE', 5], ['PARENT', 6], ['ALTERNATIVE', 7],
    ['SUMMARY', 8], ['COMPILATION', 9], ['CONTAINS', 10], ['CHARACTER', 11], ['OTHER', 12],
  ]);
  const reverseLabels = new Map([...labels].map(([type, label]) => [label, type]));
  const ANI_ID_KEYS = ['anilistId', 'anilist_id', 'aniListId'];
  const MAL_ID_KEYS = ['malId', 'mal_id'];

  function relationType(value) {
    const text = String(value ?? '').trim();
    if (!text) return '';
    const upper = text.normalize('NFKC').replace(/[\s-]+/g, '_').toLocaleUpperCase();
    return labels.has(upper) ? upper : reverseLabels.get(text) || '';
  }

  function label(value = '') {
    const type = relationType(value);
    if (type) return labels.get(type);
    return String(value).replace(/_/g, ' ').trim().toLocaleLowerCase()
      .replace(/^./u, first => first.toLocaleUpperCase());
  }

  function positiveId(value) {
    if (!(typeof value === 'number' || (typeof value === 'string' && /^\d+$/.test(value.trim())))) return '';
    const id = Number(value);
    return Number.isSafeInteger(id) && id > 0 ? String(id) : '';
  }

  function uniqueId(item, keys) {
    let found = '';
    for (const key of keys) {
      const id = positiveId(item[key]);
      if (!id) continue;
      if (found && found !== id) return null;
      found = id;
    }
    return found;
  }

  function identityKey(item) {
    if (!item || typeof item !== 'object') return '';
    const aniId = uniqueId(item, ANI_ID_KEYS);
    const malId = uniqueId(item, MAL_ID_KEYS);
    if (aniId === null || malId === null) return '';
    if (aniId && malId) return 'anilist:' + aniId + '|mal:' + malId;
    if (aniId) return 'anilist:' + aniId;
    if (malId) return 'mal:' + malId;
    const provider = String(item.provider || '').trim().toLocaleLowerCase();
    const local = item.id ?? item.mal_id;
    if (provider && local !== null && local !== undefined && String(local).trim()) {
      const season = String(item.season ?? '').normalize('NFKC').trim().toLocaleLowerCase();
      const year = String(item.year ?? item.seasonYear ?? '').match(/(?:19|20)\d{2}/)?.[0] || '';
      const format = String(item.type ?? item.format ?? '').normalize('NFKC').trim().toLocaleLowerCase();
      return 'provider:' + provider + ':' + String(local).trim() + ':' + season + ':' + year + ':' + format;
    }
    return '';
  }

  function prepare(groups) {
    if (!Array.isArray(groups)) return [];
    return groups
      .map((group, index) => {
        if (!group || typeof group !== 'object' || !Array.isArray(group.items)) return null;
        const type = relationType(group.relationType || group.type || group.name);
        const seen = new Set();
        const items = group.items.length < 2 ? group.items : group.items.filter(item => {
          const key = identityKey(item);
          if (!key) return true;
          if (seen.has(key)) return false;
          seen.add(key);
          return true;
        });
        return {
          ...group,
          name: type ? labels.get(type) : String(group.name || '관련 작품'),
          relationType: type,
          items,
          order: order.get(type) ?? 100,
          index,
        };
      })
      .filter(group => group && group.items.length)
      .sort((left, right) => left.order - right.order || left.index - right.index)
      .map(({ order: _order, index: _index, ...group }) => group);
  }

  const api = Object.freeze({ label, prepare });
  if (root) root.__dinoPatch03RelatedWorks = api;
})(typeof window !== 'undefined' ? window : globalThis);
