(function installDinoAssDialogueSettings(root) {
  'use strict';
  const enabledKey = 'dinoPatch03AssDialogueStyleEnabled';
  const colorKey = 'dinoPatch03AssDialogueColor';
  const colorPattern = /^#[0-9a-f]{6}$/i;
  const styledFiles = new WeakMap();
  let activeAssSubtitle = null;
  let rendererReleasedAtEnd = false;
  let announceTimer = null;
  const getEnabled = () => {
    try { return root.localStorage?.getItem(enabledKey) === 'true'; } catch { return false; }
  };
  const getColor = () => {
    try {
      const value = root.localStorage?.getItem(colorKey);
      return colorPattern.test(value || '') ? value : '#ffffff';
    } catch { return '#ffffff'; }
  };
  const announce = () => {
    clearTimeout(announceTimer);
    announceTimer = setTimeout(() => root.dispatchEvent(new Event('dino-patch03-ass-dialogue-style-change')), 120);
  };
  function release(subtitle, invalidateRender = false) {
    if (!subtitle || typeof subtitle !== 'object') return;
    if (invalidateRender) subtitle.assRenderGeneration = (Number(subtitle.assRenderGeneration) || 0) + 1;
    if (activeAssSubtitle === subtitle) activeAssSubtitle = null;
    rendererReleasedAtEnd = false;
    const previous = styledFiles.get(subtitle);
    styledFiles.delete(subtitle);
    if (previous?.url) root.URL?.revokeObjectURL(previous.url);
  }
  async function prepare(subtitle, preferences = {}) {
    if (rendererReleasedAtEnd) return null;
    if (subtitle?.assUrl) activeAssSubtitle = subtitle;
    if (!subtitle?.assPath || !getEnabled() || typeof root.lilac?.dinoPatch03StyleAssSubtitle !== 'function') {
      release(subtitle);
      if (subtitle?.assUrl) activeAssSubtitle = subtitle;
      return null;
    }
    rendererReleasedAtEnd = false;
    const picked = { ...preferences, color: getColor(), preserveFileColor: false };
    const signature = JSON.stringify(picked);
    const previous = styledFiles.get(subtitle);
    if (previous?.signature === signature) return previous.url || null;
    const generation = (previous?.generation || 0) + 1;
    styledFiles.set(subtitle, { ...previous, generation });
    try {
      const result = await root.lilac.dinoPatch03StyleAssSubtitle({ path: subtitle.assPath, ...picked });
      const current = styledFiles.get(subtitle);
      if (current?.generation !== generation) return current?.url || null;
      const url = result?.changed > 0 && typeof result.text === 'string'
        ? root.URL.createObjectURL(new Blob([result.text], { type: 'text/plain;charset=utf-8' }))
        : '';
      styledFiles.set(subtitle, { signature, generation, url });
      if (previous?.url && previous.url !== url) root.URL.revokeObjectURL(previous.url);
      return url || null;
    } catch {
      if (styledFiles.get(subtitle)?.generation === generation) {
        styledFiles.set(subtitle, { signature, generation, url: '' });
        if (previous?.url) root.URL.revokeObjectURL(previous.url);
        const state = root.document?.querySelector('#subtitleState');
        if (state) state.textContent = 'ASS 스타일을 적용하지 못해 원본 ASS를 표시합니다.';
      }
      return null;
    }
  }
  function bind() {
    for (const control of root.document.querySelectorAll('[data-dino-ass-style-enabled]')) {
      control.checked = getEnabled();
      control.addEventListener('change', () => {
        try { root.localStorage?.setItem(enabledKey, String(control.checked)); } catch {}
        for (const peer of root.document.querySelectorAll('[data-dino-ass-style-enabled]')) if (peer !== control) peer.checked = control.checked;
        announce();
      });
    }
    for (const control of root.document.querySelectorAll('[data-dino-ass-style-color]')) {
      control.value = getColor();
      control.addEventListener('input', () => {
        const value = String(control.value || '').toLowerCase();
        if (!colorPattern.test(value)) return;
        try { root.localStorage?.setItem(colorKey, value); } catch {}
        for (const peer of root.document.querySelectorAll('[data-dino-ass-style-color]')) if (peer !== control) peer.value = value;
        announce();
      });
    }
    const video = root.document.querySelector('#video');
    if (video?.addEventListener) {
      video.addEventListener('ended', () => {
        const subtitle = activeAssSubtitle;
        if (subtitle?.assUrl) release(subtitle, true);
        rendererReleasedAtEnd = true;
        root.LilacAss?.destroy();
      });
      video.addEventListener('seeked', () => {
        if (!rendererReleasedAtEnd) return;
        rendererReleasedAtEnd = false;
        root.dispatchEvent?.(new Event('dino-patch03-ass-dialogue-style-change'));
      });
    }
  }
  const publicApi = { getEnabled, getColor, prepare, release, isPlaybackEnded: () => rendererReleasedAtEnd };
  if (typeof module !== 'undefined' && module.exports) module.exports = publicApi;
  if (root.document) {
    root.__dinoPatch03AssDialogueStyle = publicApi;
    bind();
  }
})(typeof window !== 'undefined' ? window : globalThis);
