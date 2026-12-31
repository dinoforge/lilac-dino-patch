(() => {
  if (globalThis.__dinoPatch03ContinueDetails) return;

  function formatPosition(value) {
    const seconds = Number(value);
    if (!Number.isFinite(seconds) || seconds < 0) return '';
    const whole = Math.floor(seconds);
    const hours = Math.floor(whole / 3600);
    const minutes = Math.floor((whole % 3600) / 60);
    const remainder = whole % 60;
    return hours
      ? `${hours}:${String(minutes).padStart(2, '0')}:${String(remainder).padStart(2, '0')}`
      : `${minutes}:${String(remainder).padStart(2, '0')}`;
  }

  function update(card, item, liveDuration = 0) {
    if (!card || !item) return false;
    const title = card.querySelector('b');
    const visibleTitle = String(title?.textContent || '').trim();
    const episodeLabel = String(card.querySelector(':scope > span')?.textContent || '').trim();
    let originalTitle = '';
    if (title) {
      let original = card.querySelector('.continue-original');
      if (!original) {
        original = card.ownerDocument.createElement('small');
        original.className = 'continue-original';
        card.insertBefore(original, title.nextSibling);
      }
      const candidates = [item.anime?.title_japanese, item.anime?.title_english, item.anime?.title];
      originalTitle = candidates.find(value => typeof value === 'string'
        && value.trim() && value.trim() !== visibleTitle) || '';
      original.hidden = !originalTitle;
      original.textContent = originalTitle ? `원제 ${originalTitle.trim()}` : '';
    }

    const rawPosition = item.positionSeconds;
    const hasStoredPosition = rawPosition !== null && rawPosition !== undefined
      && !(typeof rawPosition === 'string' && !rawPosition.trim());
    const position = hasStoredPosition ? Number(rawPosition) : NaN;
    const rawDuration = item.durationSeconds;
    const hasStoredDuration = rawDuration !== null && rawDuration !== undefined
      && !(typeof rawDuration === 'string' && !rawDuration.trim());
    const storedDuration = hasStoredDuration ? Number(rawDuration) : NaN;
    const duration = Number.isFinite(storedDuration) && storedDuration > 0
      ? storedDuration
      : Number(liveDuration);
    const valid = Number.isFinite(position) && position >= 0
      && Number.isFinite(duration) && duration > 0;
    let detail = card.querySelector('.continue-resume-position');
    if (!detail && valid) {
      detail = card.ownerDocument.createElement('small');
      detail.className = 'continue-resume-position';
      card.append(detail);
    }
    if (!detail) return false;

    const baseLabel = [visibleTitle, originalTitle ? `원제 ${originalTitle.trim()}` : '', episodeLabel]
      .filter(Boolean).join(' · ');
    detail.hidden = !valid;
    if (!valid) {
      card.setAttribute('aria-label', baseLabel);
      return false;
    }

    const positionText = formatPosition(position);
    const durationText = formatPosition(duration);
    detail.textContent = `이어보기 ${positionText} · 전체 ${durationText}`;
    card.setAttribute('aria-label', `${baseLabel} · 저장 위치 ${positionText} / ${durationText}`);
    return true;
  }

  function resumeTarget(positionSeconds, progress, savedDurationSeconds, targetDurationSeconds) {
    const targetDuration = Number(targetDurationSeconds);
    if (!Number.isFinite(targetDuration) || targetDuration <= 0) return null;
    const savedDuration = Number(savedDurationSeconds);
    const position = Number(positionSeconds);
    const positionProgress = Number.isFinite(position) && position >= 0
      && Number.isFinite(savedDuration) && savedDuration > 0
      ? position * 100 / savedDuration
      : null;
    const savedProgress = Number(progress);
    if (Number.isFinite(savedProgress) && savedProgress >= 95
      || Number.isFinite(positionProgress) && positionProgress >= 95) return 0;
    if (positionSeconds !== null && Number.isFinite(position) && position >= 0) {
      return Number.isFinite(savedDuration) && savedDuration > 0
        ? position * targetDuration / savedDuration
        : position;
    }
    return Number.isFinite(savedProgress) && savedProgress > 0
      ? targetDuration * Math.min(100, savedProgress) / 100
      : null;
  }

  function bindSave(snapshot) {
    if (typeof snapshot !== 'function' || !globalThis.document) return false;
    const video = globalThis.document.querySelector('#video');
    if (!video || video.dataset.dinoContinueSaveBound === 'true') return false;
    video.dataset.dinoContinueSaveBound = 'true';
    let lastSignature = '';
    let pendingSignature = '';

    const flush = () => {
      let current;
      try { current = snapshot(); } catch { return false; }
      if (!current || !String(current.key || '')) return false;
      const position = Number(current.positionSeconds);
      const duration = Number(current.durationSeconds);
      if (!Number.isFinite(position) || position < 0 || !Number.isFinite(duration) || duration <= 0) return false;
      const signature = `${String(current.key)}\0${Math.floor(position)}\0${Math.floor(duration)}`;
      if (signature === lastSignature || signature === pendingSignature) return false;
      if (typeof current.save !== 'function') return false;
      pendingSignature = signature;
      let result;
      try { result = current.save(); } catch { pendingSignature = ''; return false; }
      if (result && typeof result.then === 'function') {
        Promise.resolve(result).then(() => { lastSignature = signature; }, () => {}).finally(() => {
          if (pendingSignature === signature) pendingSignature = '';
        });
      } else {
        lastSignature = signature;
        pendingSignature = '';
      }
      return true;
    };

    video.addEventListener('seeked', flush);
    video.addEventListener('ended', flush);
    globalThis.document.addEventListener('visibilitychange', () => {
      if (globalThis.document.visibilityState === 'hidden') flush();
    });
    globalThis.addEventListener('pagehide', flush);
    return true;
  }

  globalThis.__dinoPatch03ContinueDetails = Object.freeze({ formatPosition, resumeTarget, update, bindSave });
})();
