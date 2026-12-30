(() => {
  if (globalThis.__dinoPatch03HistoryGroups) return;
  const STORAGE_KEY = 'dinoPatch03.historyGroupByWork';
  const openGroups = new Set();
  let rerenderHistory = null;

  function identityPart(value) {
    return typeof value === 'string' || typeof value === 'number'
      ? String(value).normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase()
      : '';
  }

  function numericWorkId(value) {
    if (!(typeof value === 'string' || typeof value === 'number')) return '';
    const text = String(value).trim();
    if (!/^[1-9]\d{0,14}$/.test(text)) return '';
    const id = Number(text);
    return Number.isSafeInteger(id) ? String(id) : '';
  }

  function externalIdsFor(item) {
    const anime = item?.anime;
    const ids = {
      anilist: numericWorkId(anime?.anilistId),
      mal: numericWorkId(anime?.malId),
    };
    const key = String(item?.workIdentityKey || '').trim().match(/^(anilist|mal):([1-9]\d*)$/i);
    if (!key) return { ids, conflict: false };
    const kind = key[1].toLowerCase();
    if (ids[kind] && ids[kind] !== key[2]) return { ids, conflict: true };
    ids[kind] ||= key[2];
    return { ids, conflict: false };
  }

  function ambiguousExternalIds(items) {
    const links = { anilist: new Map(), mal: new Map() };
    for (const item of items) {
      const external = externalIdsFor(item);
      if (external.conflict || !external.ids.anilist || !external.ids.mal) continue;
      for (const [kind, id, paired] of [
        ['anilist', external.ids.anilist, external.ids.mal],
        ['mal', external.ids.mal, external.ids.anilist],
      ]) {
        let values = links[kind].get(id);
        if (!values) links[kind].set(id, values = new Set());
        values.add(paired);
      }
    }
    const ambiguous = new Set();
    for (const kind of ['anilist', 'mal']) {
      for (const [id, paired] of links[kind]) if (paired.size > 1) ambiguous.add(`${kind}:${id}`);
    }
    return ambiguous;
  }

  function stableWorkKey(item, ambiguousIds = new Set()) {
    const anime = item?.anime;
    const id = anime?.mal_id ?? anime?.id;
    const provider = anime?.provider ?? item?.episode?.provider ?? item?.resolveKind;
    const season = identityPart(item?.season ?? anime?.season);
    const year = identityPart(anime?.seasonYear ?? anime?.year ?? item?.year);
    const format = identityPart(anime?.type ?? anime?.format);
    const providerWorkKey = () => {
      if ((typeof id !== 'string' && typeof id !== 'number') || !String(id).trim()) return null;
      if (typeof provider !== 'string' || !provider.trim()) return null;
      return `provider\u0000${provider.trim().toLowerCase()}\u0000${String(id).trim()}\u0000${season}\u0000${year}\u0000${format}`;
    };
    const external = externalIdsFor(item);
    if (external.conflict
      || Object.entries(external.ids).some(([kind, value]) => value && ambiguousIds.has(`${kind}:${value}`))) {
      return providerWorkKey();
    }
    // Provider records often already carry verified AniList or MAL IDs even
    // when the optional workIdentityKey has not been written to history yet.
    // Use those IDs across providers; never infer identity from a title.
    const { anilist: anilistId, mal: malId } = external.ids;
    const externalId = anilistId ? `anilist:${anilistId}` : malId ? `mal:${malId}` : '';
    if (externalId) return `external\u0000${externalId}\u0000${season}\u0000${year}\u0000${format}`;
    return providerWorkKey();
  }

  function groupHistoryRecords(items) {
    const groups = new Map();
    const ordered = [];
    const ambiguousIds = ambiguousExternalIds(items);
    items.forEach((item, index) => {
      const key = stableWorkKey(item, ambiguousIds);
      let group = key ? groups.get(key) : null;
      if (!group) {
        group = { key, items: [], indexes: [], firstIndex: index };
        ordered.push(group);
        if (key) groups.set(key, group);
      }
      group.items.push(item);
      group.indexes.push(index);
    });
    for (const group of ordered) {
      const ranked = group.indexes.map(index => {
        const timestamp = Number(items[index]?.updated);
        return { index, timestamp: Number.isSafeInteger(timestamp) && timestamp > 0 ? timestamp : null };
      }).sort((left, right) => left.timestamp !== null && right.timestamp !== null
        ? right.timestamp - left.timestamp || left.index - right.index
        : left.timestamp !== null ? -1 : right.timestamp !== null ? 1 : left.index - right.index);
      group.indexes = ranked.map(entry => entry.index);
      group.items = group.indexes.map(index => items[index]);
      group.latestUpdated = ranked[0]?.timestamp ?? null;
    }
    ordered.sort((left, right) => left.latestUpdated !== null && right.latestUpdated !== null
      ? right.latestUpdated - left.latestUpdated || left.firstIndex - right.firstIndex
      : left.latestUpdated !== null ? -1 : right.latestUpdated !== null ? 1 : left.firstIndex - right.firstIndex);
    return ordered;
  }

  function readEnabled() {
    try { return localStorage.getItem(STORAGE_KEY) === 'true'; }
    catch { return false; }
  }

  function setButtonState(button, enabled, selectionActive) {
    if (!button) return;
    button.disabled = Boolean(selectionActive);
    button.setAttribute('aria-pressed', String(enabled));
    button.textContent = enabled ? '작품별 묶기 켬' : '작품별 묶기';
    button.title = selectionActive
      ? '기록 선택 중에는 개별 회차를 유지합니다.'
      : '검증된 작품 ID가 같거나 같은 공급원 작품 ID를 가진 회차 기록을 묶습니다.';
  }

  function groupRows(list, items, selectionActive) {
    const button = document.getElementById('dinoHistoryGroupToggle');
    const enabled = readEnabled();
    setButtonState(button, enabled, selectionActive);
    if (!enabled || selectionActive) return;

    const rows = Array.from(list.children);
    if (rows.length !== items.length) return;
    const ordered = [];
    const groups = groupHistoryRecords(items);
    const visibleGroupKeys = new Set(groups.filter(group => group.key && group.items.length > 1).map(group => group.key));
    for (const key of openGroups) if (!visibleGroupKeys.has(key)) openGroups.delete(key);
    for (const group of groups) {
      if (!group.key || group.items.length < 2) {
        ordered.push(rows[group.indexes[0]]);
        continue;
      }
      const wrapper = document.createElement('section');
      wrapper.className = 'history-work-group';
      wrapper.setAttribute('aria-label', `${group.items.length}개 회차 기록`);

      const head = document.createElement('div');
      head.className = 'history-work-head';
      head.append(rows[group.indexes[0]]);

      const details = document.createElement('div');
      details.className = 'history-work-episodes';
      details.id = `dinoHistoryEpisodes${ordered.length}`;
      details.setAttribute('role', 'list');
      details.setAttribute('aria-label', '이 작품의 이전 회차 기록');
      const isOpen = openGroups.has(group.key);
      details.hidden = !isOpen;

      const expand = document.createElement('button');
      expand.type = 'button';
      expand.className = 'history-work-expand text-btn';
      expand.setAttribute('aria-controls', details.id);
      expand.setAttribute('aria-expanded', String(isOpen));
      const olderCount = group.items.length - 1;
      expand.textContent = isOpen ? `이전 기록 ${olderCount}개 접기` : `이전 기록 ${olderCount}개 보기`;
      expand.addEventListener('click', event => {
        event.stopPropagation();
        const nextOpen = details.hidden;
        details.hidden = !nextOpen;
        expand.setAttribute('aria-expanded', String(nextOpen));
        expand.textContent = nextOpen ? `이전 기록 ${olderCount}개 접기` : `이전 기록 ${olderCount}개 보기`;
        if (nextOpen) openGroups.add(group.key);
        else openGroups.delete(group.key);
      });
      head.append(expand);
      for (const index of group.indexes.slice(1)) details.append(rows[index]);
      wrapper.append(head, details);
      ordered.push(wrapper);
    }
    list.replaceChildren(...ordered);
  }

  function toggle() {
    const button = document.getElementById('dinoHistoryGroupToggle');
    if (!button || button.disabled) return;
    const enabled = !readEnabled();
    try { localStorage.setItem(STORAGE_KEY, String(enabled)); }
    catch { return; }
    setButtonState(button, enabled, false);
    rerenderHistory?.();
  }

  const button = document.getElementById('dinoHistoryGroupToggle');
  button?.addEventListener('click', toggle);
  globalThis.__dinoPatch03HistoryGroups = Object.freeze({
    groupHistoryRecords,
    render: groupRows,
    setRerender(callback) { rerenderHistory = typeof callback === 'function' ? callback : null; },
    storageKey: STORAGE_KEY,
  });
})();
