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
      previous.deactivate?.();
      for (const owner of previous.owners) service.cancelOwner(owner);
      for (const item of previous.entries) item.button.onclick = null;
      previous.toolbar.remove();
    }
    const mountId = `dino-patch03-subtitle-${++mountSequence}`;
    let active = true;
    const owners = new Set();
    const itemOwners = new Map();
    const rowOwners = new Map();
    const cancelRequested = new Map();
    let ownerSequence = 0;
    const nextOwner = (kind, index) => `${mountId}:${kind}:${index}:${++ownerSequence}`;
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
    let summaryTimer = null;
    let summaryUpdateQueued = false;
    const paint = item => {
      if (!active) return;
      const state = stateFor(item);
      const activeOwners = itemOwners.get(item.index);
      const rowOwner = rowOwners.get(item.index);
      const stateNode = item.button.closest('.episode-row')?.querySelector('.dino-episode-subtitle-state');
      if (stateNode) {
        stateNode.textContent = statusLabel(state);
        stateNode.dataset.status = state?.status === 'complete' ? String(state.result?.status || 'unknown') : String(state?.status || 'unknown');
      }
      const busy = state?.status === 'queued' || state?.status === 'checking';
      const rowActive = !!rowOwner && activeOwners?.has(rowOwner);
      const batchActive = [...(activeOwners || [])].some(owner => owner.startsWith(`${mountId}:batch:`));
      const cancelling = cancelRequested.has(item.index);
      const batchOnly = busy && !rowActive && batchActive;
      const externalBusy = busy && !rowActive && !batchActive;
      const buttonLabel = cancelling ? '확인 취소 중' : batchOnly ? '해당 회차 일괄 확인 취소' : externalBusy ? '다른 목록에서 확인 중' : busy ? '확인 취소' : '확인';
      item.button.disabled = cancelling || externalBusy;
      item.button.textContent = cancelling ? '취소 중' : batchOnly ? '일괄 항목 취소' : externalBusy ? '다른 목록 확인 중' : busy ? '취소' : '확인';
      item.button.setAttribute('aria-label', `${item.episode?.name || item.episode?.number || '회차'} 한글 자막 ${buttonLabel}`);
      const id = stateNode?.id;
      if (id) item.button.setAttribute('aria-describedby', id);
      refreshSummary();
    };
    const refreshSummary = () => {
      if (!active || summaryUpdateQueued) return;
      summaryUpdateQueued = true;
      const update = () => {
        summaryTimer = null;
        summaryUpdateQueued = false;
        if (active) summary.textContent = countSummary(entries.map(stateFor));
      };
      if (typeof root.setTimeout === 'function') summaryTimer = root.setTimeout(update, 0);
      else Promise.resolve().then(update);
    };
    const cancelConsumer = (item, owner) => {
      const activeOwners = itemOwners.get(item.index);
      if (!activeOwners?.has(owner)) return false;
      service.cancelOwner(owner);
      activeOwners.delete(owner);
      owners.delete(owner);
      if (rowOwners.get(item.index) === owner) rowOwners.delete(item.index);
      if (activeOwners.size) cancelRequested.delete(item.index);
      else cancelRequested.set(item.index, owner);
      paint(item);
      return true;
    };
    const run = (item, owner) => {
      if (!item.identity) return Promise.resolve(null);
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
        if (rowOwners.get(item.index) === owner) rowOwners.delete(item.index);
        if (!activeOwners.size && itemOwners.get(item.index) === activeOwners) itemOwners.delete(item.index);
        if (cancelRequested.get(item.index) === owner) cancelRequested.delete(item.index);
        paint(item);
      });
    };
    for (const item of entries) {
      paint(item);
      item.button.onclick = () => {
        const owner = rowOwners.get(item.index);
        if (owner) { cancelConsumer(item, owner); return; }
        const state = stateFor(item);
        if (state?.status === 'queued' || state?.status === 'checking') {
          const batchOwner = [...(itemOwners.get(item.index) || [])]
            .find(activeOwner => activeOwner.startsWith(`${mountId}:batch:`));
          if (batchOwner) cancelConsumer(item, batchOwner);
          return;
        }
        const rowOwner = nextOwner('row', item.index);
        rowOwners.set(item.index, rowOwner);
        void run(item, rowOwner);
      };
    }
    let batchOwners = [];
    let batchGeneration = 0;
    bulk.onclick = async () => {
      if (bulk.dataset.running === 'true') {
        const stoppingOwners = batchOwners;
        for (const [index, item] of entries.entries()) {
          const batchOwner = stoppingOwners[index];
          if (batchOwner) cancelConsumer(item, batchOwner);
        }
        batchGeneration++;
        batchOwners = [];
        delete bulk.dataset.running;
        bulk.textContent = '보이는 회차 자막 확인';
        refreshSummary();
        return;
      }
      const generation = ++batchGeneration;
      bulk.dataset.running = 'true';
      bulk.textContent = '일괄 확인 취소';
      batchOwners = entries.map(item => nextOwner('batch', item.index));
      const currentBatchOwners = batchOwners;
      await Promise.all(entries.map((item, index) => run(item, currentBatchOwners[index])));
      if (batchGeneration === generation && bulk.dataset.running === 'true') {
        delete bulk.dataset.running;
        bulk.textContent = '보이는 회차 자막 확인';
        batchOwners = [];
      }
      refreshSummary();
    };
    mounted.set(section, { owners, entries, toolbar, deactivate: () => {
      active = false;
      if (summaryTimer !== null) root.clearTimeout?.(summaryTimer);
      summaryTimer = null;
      summaryUpdateQueued = false;
    } });
    refreshSummary();
  }

  root.__dinoPatch03EpisodeSubtitleAvailability = { mount, service };
})(typeof window !== 'undefined' ? window : globalThis);
