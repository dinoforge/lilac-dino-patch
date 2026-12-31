(() => {
  if (globalThis.__dinoPatch03WeeklySort) return;
  const select = document.querySelector('#dinoPatch03ScheduleSort');
  if (!select) return;
  const status = document.querySelector('#dinoPatch03ScheduleSortStatus');

  const STORAGE_KEY = 'dinoPatch03.weeklyScheduleSort.v1';
  const modes = ['default', 'time', 'episode', 'popularity', 'score', 'uploaded'];
  let requestedMode = 'default';
  let activeMode = 'default';
  let availableModes = new Set(['default']);
  let scheduleStatusBaseText = null;
  let lastScheduleStatusText = null;
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (modes.includes(saved)) requestedMode = saved;
  } catch {}

  function atPath(value, path) {
    let current = value;
    for (const key of path) current = current?.[key];
    return current;
  }

  function numberFrom(item, paths) {
    for (const path of paths) {
      const value = atPath(item, path);
      if (value === null || value === undefined || value === '') continue;
      const number = Number(value);
      if (Number.isFinite(number)) return number;
    }
    return null;
  }

  function timestampFrom(item) {
    const value = atPath(item, ['uploadedAt']) ?? atPath(item, ['uploadAt'])
      ?? atPath(item, ['episodeUploadedAt']) ?? atPath(item, ['episode', 'uploadedAt'])
      ?? atPath(item, ['episode', 'uploadAt']) ?? atPath(item, ['anime', 'latestEpisodeUploadedAt']);
    if (typeof value === 'number' && Number.isFinite(value)) return value < 1e12 ? value * 1000 : value;
    if (typeof value !== 'string' || !value.trim()) return null;
    const parsed = Date.parse(value);
    return Number.isFinite(parsed) ? parsed : null;
  }

  function valueFor(item, mode) {
    if (mode === 'time') {
      const match = /^(\d{2}):(\d{2})$/.exec(String(item?.time || ''));
      return match ? Number(match[1]) * 60 + Number(match[2]) : null;
    }
    if (mode === 'episode') return numberFrom(item, [['latestEpisodeNumber'], ['episode'], ['episode_number'], ['episode', 'number']]);
    if (mode === 'score') return numberFrom(item, [['score'], ['anime', 'score']]);
    if (mode === 'uploaded') return timestampFrom(item);
    if (mode === 'popularity') {
      const count = numberFrom(item, [['views'], ['viewCount'], ['anime', 'views'], ['anime', 'viewCount'], ['anime', 'members'], ['anime', 'favorites']]);
      if (count !== null) return count;
      const rank = numberFrom(item, [['popularity'], ['anime', 'popularity']]);
      return rank !== null && rank > 0 ? -rank : null;
    }
    return null;
  }

  function update(items, timed) {
    const values = Array.isArray(items) ? items : [];
    availableModes = new Set(['default']);
    if (timed && values.some(item => valueFor(item, 'time') !== null)) availableModes.add('time');
    for (const mode of ['episode', 'popularity', 'score', 'uploaded']) {
      if (values.some(item => valueFor(item, mode) !== null)) availableModes.add(mode);
    }
    for (const option of Array.from(select.options || [])) {
      option.disabled = !availableModes.has(option.value);
    }
    activeMode = availableModes.has(requestedMode) ? requestedMode : 'default';
    select.value = activeMode;
    select.title = activeMode === requestedMode
      ? '공급원이 제공하는 정보로 일정을 정렬합니다.'
      : '현재 공급원이 이 정렬에 필요한 정보를 제공하지 않아 기본 순서로 표시합니다.';
    if (status) status.textContent = activeMode === requestedMode
      ? '' : '이 공급원은 선택한 정렬 정보를 제공하지 않아 기본 순서로 표시합니다.';
  }

  function syncScheduleStatus() {
    const scheduleStatus = document.querySelector('#scheduleStatus');
    if (!scheduleStatus) return;
    const current = String(scheduleStatus.textContent || '');
    if (current !== lastScheduleStatusText) scheduleStatusBaseText = current;
    let next = String(scheduleStatusBaseText ?? current);
    if (activeMode !== 'default') {
      const labels = {
        time: '방영 시간순', episode: '회차 번호순', popularity: '인기 정보순',
        score: '평점순', uploaded: '최신 업로드순'
      };
      next = next.replace(/\s*·\s*(?:방영\s*)?시간순\s*$/, '').trimEnd();
      const label = labels[activeMode];
      if (label) next = next ? `${next} · 정렬: ${label}` : `정렬: ${label}`;
    }
    if (scheduleStatus.textContent !== next) scheduleStatus.textContent = next;
    lastScheduleStatusText = next;
  }

  function sort(items) {
    syncScheduleStatus();
    if (!Array.isArray(items) || activeMode === 'default') return items;
    const direction = activeMode === 'time' ? 1 : -1;
    return items.map((item, index) => ({ item, index, value: valueFor(item, activeMode) }))
      .sort((left, right) => {
        if (left.value === null && right.value !== null) return 1;
        if (right.value === null && left.value !== null) return -1;
        if (left.value !== null && right.value !== null && left.value !== right.value)
          return (left.value - right.value) * direction;
        return left.index - right.index;
      }).map(entry => entry.item);
  }

  function setMode(mode) {
    if (!availableModes.has(mode)) return false;
    requestedMode = mode;
    activeMode = mode;
    try { localStorage.setItem(STORAGE_KEY, mode); } catch {}
    return true;
  }

  select.addEventListener('change', () => {
    if (!window.LilacWeeklySchedule?.setSort?.(select.value)) select.value = activeMode;
  });
  globalThis.__dinoPatch03WeeklySort = Object.freeze({ update, sort, setMode, get mode() { return activeMode; } });
})();
