(function installDinoEpisodeSubtitleAvailability(root) {
  'use strict';
  const core = root.LilacEpisodeSubtitleAvailability;

  function episodeNumber(episode) {
    const direct = Number(episode?.number);
    if (Number.isFinite(direct) && direct > 0) return direct;
    const match = String(episode?.name || episode?.title || '').match(/(?:episode|ep\.?|화)?\s*(\d+(?:\.\d+)?)/i);
    return match ? Number(match[1]) : 0;
  }

  function episodeIdentity(anime, episode) {
    const provider = String(anime?.provider || episode?.provider || '').slice(0, 32);
    const number = episodeNumber(episode);
    const workId = String(anime?.id || anime?.mal_id || anime?.anilistId || anime?.title || '').slice(0, 180);
    const season = String(anime?.season || '').slice(0, 24);
    const year = String(anime?.seasonYear || anime?.year || '').slice(0, 24);
    const format = String(anime?.format || anime?.type || '').slice(0, 24);
    const title = String(anime?.title || anime?.title_korean || anime?.title_english || '').trim().slice(0, 200);
    const episodeId = String(episode?.id || episode?.mal_id || '').slice(0, 160);
    const key = JSON.stringify([provider, workId, season, year, episodeId, number, format]);
    const pick = (source, keys) => {
      const result = {};
      for (const key of keys) if (source?.[key] != null && typeof source[key] !== 'object') result[key] = String(source[key]).slice(0, 200);
      return result;
    };
    return {
      key,
      anime: { ...pick(anime, ['id', 'mal_id', 'anilistId', 'provider', 'title', 'title_korean', 'title_native', 'title_original', 'title_english', 'title_japanese', 'season', 'seasonYear', 'year', 'format', 'type']) },
      episode: { ...pick(episode, ['id', 'mal_id', 'provider', 'name', 'title', 'nativeTitle']), number },
      provider,
      number,
      title
    };
  }

  function statusLabel(snapshot) {
    if (!snapshot) return '미확인';
    if (snapshot.status === 'queued') return '확인 대기';
    if (snapshot.status === 'checking') return '확인 중';
    if (snapshot.status === 'error') return snapshot.result?.reason === 'rate-limited' ? '요청 대기' : '확인 실패';
    const result = snapshot.result;
    if (result?.status === 'found') {
      const sources = Array.isArray(result.sources)
        ? [...new Set(result.sources
          .filter(source => typeof source === 'string')
          .map(source => source.trim().slice(0, 32))
          .filter(Boolean))]
        : [];
      const visibleSources = sources.slice(0, 3);
      const suffix = visibleSources.length
        ? ` · ${visibleSources.join(', ')}${sources.length > visibleSources.length ? ` 외 ${sources.length - visibleSources.length}곳` : ''}`
        : '';
      return `한글 자막 있음${suffix}`;
    }
    if (result?.status === 'not-found') return '한글 자막 없음';
    if (result?.status === 'error' || result?.reason === 'provider-request-failed') return result.reason === 'rate-limited' ? '요청 대기' : '확인 실패';
    if (result?.status === 'cancelled') return '확인 취소';
    return '확인 필요';
  }

  function countSummary(states, pending = false) {
    const counts = { found: 0, notFound: 0, unknown: 0, failed: 0, unchecked: 0 };
    for (const state of states) {
      if (!state) counts.unchecked++;
      else if (state.status === 'queued' || state.status === 'checking') pending = true;
      else if (state.status === 'error' || state.result?.status === 'error') counts.failed++;
      else if (state.result?.status === 'found') counts.found++;
      else if (state.result?.status === 'not-found') counts.notFound++;
      else counts.unknown++;
    }
    return `자막 제공 여부만 확인 · 재생 자막 선택은 바꾸지 않음 · ${states.length}개 표시 · 있음 ${counts.found} · 없음 ${counts.notFound} · 확인 필요 ${counts.unknown} · 실패 ${counts.failed} · 미확인 ${counts.unchecked}${pending ? ' · 확인 중' : ''}`;
  }

  const publicApi = { episodeNumber, episodeIdentity, statusLabel, countSummary };
  if (typeof module !== 'undefined' && module.exports) module.exports = publicApi;
  if (!root.document || !core) return;

  let mountSequence = 0;
  const mounted = new WeakMap();
  const service = core.createEpisodeSubtitleAvailability({
    ttlMs: 10 * 60 * 1000,
    maxEntries: 256,
    maxConcurrent: 2,
    check(identity, { signal, requestId }) {
      const bridge = root.lilac;
      if (typeof bridge?.dinoPatch03SubtitleAvailability !== 'function') return Promise.reject(new Error('subtitle-check-unavailable'));
      const cancel = () => bridge.cancelDinoPatch03SubtitleAvailability?.(requestId);
      if (signal?.aborted) { cancel(); return Promise.reject(Object.assign(new Error('aborted'), { name: 'AbortError' })); }
      signal?.addEventListener('abort', cancel, { once: true });
      return bridge.dinoPatch03SubtitleAvailability({ requestId, anime: identity.anime, episode: identity.episode })
        .finally(() => signal?.removeEventListener('abort', cancel));
    }
  });

  function mount(section, { anime, episodes, page = 0, pageSize = 50 } = {}) {
    if (!section || !root.document || !Array.isArray(episodes)) return;
    const previous = mounted.get(section);
    if (previous) {
      for (const owner of previous.owners) service.cancelOwner(owner);
      for (const item of previous.entries) item.button.onclick = null;
      previous.toolbar.remove();
    }
    const mountId = `dino-patch03-subtitle-${++mountSequence}`;
    const owners = new Set();
    const itemOwners = new Map();
    const cancelRequested = new Set();
    const rows = [...section.querySelectorAll('.dino-episode-subtitle-check')];
    const entries = rows.map(button => {
      const index = Number(button.dataset.subtitleIndex);
      const episode = episodes[index];
      return { button, index, episode, identity: episode ? episodeIdentity(anime, episode) : null };
    }).filter(item => item.identity);
    const toolbar = root.document.createElement('div');
    toolbar.className = 'dino-episode-subtitle-toolbar';
    toolbar.setAttribute('role', 'group');
    toolbar.setAttribute('aria-label', '회차별 한글 자막 확인');
    const bulk = root.document.createElement('button');
    bulk.type = 'button';
    bulk.className = 'dino-episode-subtitle-bulk';
    bulk.textContent = '보이는 회차 자막 확인';
    const summary = root.document.createElement('span');
    summary.className = 'dino-episode-subtitle-summary';
    summary.setAttribute('role', 'status');
    summary.setAttribute('aria-live', 'polite');
    summary.setAttribute('aria-atomic', 'true');
    toolbar.append(bulk, summary);
    section.querySelector('.episode-block-head')?.insertAdjacentElement('afterend', toolbar);
    const stateFor = item => service.get(item.identity.key);
    const paint = item => {
      const state = stateFor(item);
      const stateNode = item.button.closest('.episode-row')?.querySelector('.dino-episode-subtitle-state');
      if (stateNode) {
        stateNode.textContent = statusLabel(state);
        stateNode.dataset.status = state?.status === 'complete' ? String(state.result?.status || 'unknown') : String(state?.status || 'unknown');
      }
      const busy = state?.status === 'queued' || state?.status === 'checking';
      const cancelling = cancelRequested.has(item.index);
      item.button.disabled = cancelling;
      item.button.textContent = cancelling ? '취소 중' : busy ? '취소' : '확인';
      item.button.setAttribute('aria-label', `${item.episode?.name || item.episode?.number || '회차'} 한글 자막 ${cancelling ? '확인 취소 중' : busy ? '확인 취소' : '확인'}`);
      const id = stateNode?.id;
      if (id) item.button.setAttribute('aria-describedby', id);
      refreshSummary();
    };
    const refreshSummary = () => { summary.textContent = countSummary(entries.map(stateFor)); };
    const run = (item, owner) => {
      if (!item.identity) return Promise.resolve(null);
      const current = stateFor(item);
      const currentOwners = itemOwners.get(item.index);
      if ((current?.status === 'queued' || current?.status === 'checking') && currentOwners?.has(owner)) {
        cancelRequested.add(item.index);
        for (const activeOwner of currentOwners) service.cancelOwner(activeOwner);
        paint(item);
        return Promise.resolve(null);
      }
      cancelRequested.delete(item.index);
      item.button.disabled = false;
      owners.add(owner);
      let activeOwners = itemOwners.get(item.index);
      if (!activeOwners) itemOwners.set(item.index, activeOwners = new Set());
      activeOwners.add(owner);
      return service.check(item.identity, {
        owner,
        priority: 2,
        onUpdate: () => paint(item)
      }).catch(() => null).finally(() => {
        activeOwners.delete(owner);
        owners.delete(owner);
        if (!activeOwners.size) itemOwners.delete(item.index);
        cancelRequested.delete(item.index);
        paint(item);
      });
    };
    for (const item of entries) {
      const owner = `${mountId}:row:${item.index}`;
      paint(item);
      item.button.onclick = () => { void run(item, owner); };
    }
    let batchOwners = [];
    bulk.onclick = async () => {
      if (bulk.dataset.running === 'true') {
        for (const item of entries) {
          const batchOwner = `${mountId}:batch:${item.index}`;
          const activeOwners = itemOwners.get(item.index);
          if (!activeOwners?.has(batchOwner)) continue;
          service.cancelOwner(batchOwner);
          activeOwners.delete(batchOwner);
          if (activeOwners.size) cancelRequested.delete(item.index);
          else cancelRequested.add(item.index);
          paint(item);
        }
        batchOwners = [];
        delete bulk.dataset.running;
        bulk.textContent = '보이는 회차 자막 확인';
        refreshSummary();
        return;
      }
      bulk.dataset.running = 'true';
      bulk.textContent = '일괄 확인 취소';
      batchOwners = entries.map(item => `${mountId}:batch:${item.index}`);
      await Promise.all(entries.map((item, index) => run(item, batchOwners[index])));
      if (bulk.dataset.running === 'true') {
        delete bulk.dataset.running;
        bulk.textContent = '보이는 회차 자막 확인';
      }
      batchOwners = [];
      refreshSummary();
    };
    mounted.set(section, { owners, entries, toolbar });
    refreshSummary();
  }

  root.__dinoPatch03EpisodeSubtitleAvailability = { mount, service };
})(typeof window !== 'undefined' ? window : globalThis);
