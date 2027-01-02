(() => {
  if (globalThis.__dinoPatch03HomeRailDrag) return;
  const doc = globalThis.document;
  if (!doc?.addEventListener || !doc.documentElement?.style) return;

  const cancelHoverByCard = new WeakMap();
  let active = null;
  let suppressedRail = null;
  let suppressClickUntil = 0;
  let suppressHoverUntil = 0;

  function elementOf(target) {
    return target?.nodeType === 1 ? target : target?.parentElement || null;
  }

  function shouldSuppressHoverRequests() {
    return Boolean(active?.dragging || Date.now() < suppressHoverUntil);
  }

  function registerCard(card, cancel) {
    if (!card || typeof cancel !== 'function') return () => {};
    cancelHoverByCard.set(card, cancel);
    return () => cancelHoverByCard.delete(card);
  }

  function begin(event) {
    if (event.button !== 0 || event.pointerType !== 'mouse' || event.isPrimary === false) return;
    const target = elementOf(event.target);
    if (!target || target.closest('button, a, input, select, textarea, [contenteditable="true"]')) return;
    const card = target.closest('.anime-card');
    const rail = target.closest('.poster-rail');
    if (!rail || rail.scrollWidth <= rail.clientWidth + 1) return;
    suppressedRail = null;
    suppressClickUntil = 0;
    active = {
      rail,
      pointerId: event.pointerId,
      card,
      startX: event.clientX,
      startY: event.clientY,
      startScroll: rail.scrollLeft,
      dragging: false,
      userSelect: '',
      scrollBehavior: '',
    };
  }

  function move(event) {
    if (!active || event.pointerId !== active.pointerId) return;
    const dx = event.clientX - active.startX;
    const dy = event.clientY - active.startY;
    if (!active.dragging) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) < 6) return;
      if (Math.abs(dy) >= Math.abs(dx)) {
        active = null;
        return;
      }
      active.dragging = true;
      active.userSelect = doc.documentElement.style.userSelect;
      active.scrollBehavior = active.rail.style.scrollBehavior;
      doc.documentElement.style.userSelect = 'none';
      active.rail.style.scrollBehavior = 'auto';
      cancelHoverByCard.get(active.card)?.();
    }
    event.preventDefault();
    active.rail.scrollLeft = active.startScroll - dx;
  }

  function finish(event, cancelled = false) {
    if (!active || event.pointerId !== active.pointerId) return;
    const finished = active;
    active = null;
    if (!finished.dragging) return;
    doc.documentElement.style.userSelect = finished.userSelect;
    finished.rail.style.scrollBehavior = finished.scrollBehavior;
    if (!cancelled) {
      suppressHoverUntil = Date.now() + 250;
      const releaseTarget = elementOf(event.target);
      if (!releaseTarget || finished.rail.contains(releaseTarget)) {
        suppressedRail = finished.rail;
        suppressClickUntil = Date.now() + 500;
      }
    }
  }

  function cancelHoveredCard(event) {
    if (!shouldSuppressHoverRequests()) return;
    const card = elementOf(event.target)?.closest('.anime-card');
    if (card) cancelHoverByCard.get(card)?.();
  }

  function suppressDragClick(event) {
    if (event.detail === 0 || Date.now() > suppressClickUntil) return;
    const target = elementOf(event.target);
    if (!target || !suppressedRail?.contains(target)) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    suppressedRail = null;
    suppressClickUntil = 0;
  }

  doc.addEventListener('pointerdown', begin, true);
  doc.addEventListener('pointermove', move, { capture: true, passive: false });
  doc.addEventListener('pointerup', event => finish(event), true);
  doc.addEventListener('pointercancel', event => finish(event, true), true);
  doc.addEventListener('pointerover', cancelHoveredCard, true);
  doc.addEventListener('click', suppressDragClick, true);
  globalThis.addEventListener?.('blur', () => {
    if (active) finish({ pointerId: active.pointerId }, true);
  });

  globalThis.__dinoPatch03HomeRailDrag = Object.freeze({
    registerCard,
    shouldSuppressHoverRequests,
  });
})();
