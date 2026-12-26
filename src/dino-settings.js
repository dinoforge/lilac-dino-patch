(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (!root || !root.document || root.DinoPatchSettings) return;
  let storage = null;
  try { storage = root.localStorage; } catch {}
  root.DinoPatchSettings = api.createController({ window: root, document: root.document, storage });
})(typeof globalThis !== 'undefined' ? globalThis : null, function () {
  'use strict';

  const SETTINGS_KEY = 'lilacDinoPatch.settings.v1';
  const SETTINGS_SCHEMA_VERSION = 1;
  const DEFAULTS = Object.freeze({
    schemaVersion: SETTINGS_SCHEMA_VERSION,
    patch01: Object.freeze({ titleVariantSearch: true, crossProviderResume: true }),
    patch02: Object.freeze({ autoMetadataLookup: true }),
    moduleSettings: Object.freeze({})
  });
  const MODULE_STATES = new Set(['APPLIED', 'PENDING', 'INCOMPATIBLE', 'OFFICIALLY_SOLVED']);
  const RESOLUTION_STATES = new Set(['UNRESOLVED', 'NOT_SOLVED', 'PARTIAL', 'SOLVED']);
  const CSS = `
#dinoPatchSettings{--dino-card:color-mix(in srgb,var(--panel) 82%,var(--text) 3%)}
#dinoPatchSettings .dino-settings-intro{max-width:72ch;color:var(--muted)}
#dinoPatchSettings .dino-settings-card{margin:16px 0;padding:18px;border:1px solid var(--line);border-radius:var(--ott-radius,14px);background:var(--dino-card)}
#dinoPatchSettings .dino-settings-card h3{margin:0 0 6px;font-size:17px}
#dinoPatchSettings .dino-settings-card>p{color:var(--muted)}
#dinoPatchSettings .dino-provider-list{display:flex;flex-wrap:wrap;gap:8px;margin:12px 0}
#dinoPatchSettings .dino-provider{display:inline-flex;align-items:center;min-height:32px;padding:4px 11px;border:1px solid var(--line);border-radius:999px;color:var(--text);font-size:13px}
#dinoPatchSettings .setting-switch{min-height:56px}
#dinoPatchSettings .dino-settings-actions{display:flex;flex-wrap:wrap;gap:8px;margin-top:12px}
#dinoPatchSettings button{min-height:44px;max-width:100%;white-space:normal}
#dinoPatchSettings button:focus-visible,#dinoPatchSettings input:focus-visible{outline:2px solid var(--lilac);outline-offset:2px}
#dinoPatchSettings .dino-module-row{padding:14px 0;border-top:1px solid var(--line)}
#dinoPatchSettings .dino-module-state{display:inline-block;margin:6px 8px 0 0;padding:3px 8px;border-radius:999px;background:color-mix(in srgb,var(--lilac) 14%,transparent);font-size:12px}
#dinoPatchSettings [role=status]{min-height:1.45em}
@media(max-width:860px){#dinoPatchSettings .dino-settings-card{padding:14px;margin:12px 0}#dinoPatchSettings .dino-settings-actions>*{flex:1 1 180px}}
`;

  function cleanText(value, max = 240) {
    return typeof value === 'string' ? value.replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, max) : '';
  }

  function normalizeSettings(value) {
    const raw = value && typeof value === 'object' && !Array.isArray(value) ? value : {};
    const patch01 = raw.patch01 && typeof raw.patch01 === 'object' && !Array.isArray(raw.patch01) ? raw.patch01 : {};
    const patch02 = raw.patch02 && typeof raw.patch02 === 'object' && !Array.isArray(raw.patch02) ? raw.patch02 : {};
    const modules = raw.moduleSettings && typeof raw.moduleSettings === 'object' && !Array.isArray(raw.moduleSettings)
      ? raw.moduleSettings : {};
    const moduleSettings = {};
    for (const [key, enabled] of Object.entries(modules).slice(0, 80)) {
      if (/^[a-z0-9][a-z0-9._-]{1,119}$/i.test(key) && typeof enabled === 'boolean') moduleSettings[key] = enabled;
    }
    return {
      schemaVersion: SETTINGS_SCHEMA_VERSION,
      patch01: {
        titleVariantSearch: typeof patch01.titleVariantSearch === 'boolean' ? patch01.titleVariantSearch : DEFAULTS.patch01.titleVariantSearch,
        crossProviderResume: typeof patch01.crossProviderResume === 'boolean' ? patch01.crossProviderResume : DEFAULTS.patch01.crossProviderResume
      },
      patch02: {
        autoMetadataLookup: typeof patch02.autoMetadataLookup === 'boolean' ? patch02.autoMetadataLookup : DEFAULTS.patch02.autoMetadataLookup
      },
      moduleSettings
    };
  }

  function migrateSettings(raw) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { settings: normalizeSettings(null), migrated: false, unsupported: false };
    if (raw.schemaVersion === SETTINGS_SCHEMA_VERSION) return { settings: normalizeSettings(raw), migrated: false, unsupported: false };
    if (raw.schemaVersion === 0) {
      const old = raw.preferences && typeof raw.preferences === 'object' ? raw.preferences : raw;
      return { settings: normalizeSettings({
        patch01: {
          titleVariantSearch: old.titleVariantSearch ?? old.searchTitleVariants,
          crossProviderResume: old.crossProviderResume ?? old.resumeAcrossProviders
        },
        patch02: { autoMetadataLookup: old.autoMetadataLookup ?? old.adultCatalogAutoLookup },
        moduleSettings: old.moduleSettings
      }), migrated: true, unsupported: false };
    }
    return { settings: normalizeSettings(null), migrated: false, unsupported: true };
  }

  function createController({ window: win = null, document: doc = null, storage = null } = {}) {
    let settings = normalizeSettings(null);
    let loadState = typeof storage?.getItem === 'function'
      && typeof storage?.setItem === 'function'
      && typeof storage?.removeItem === 'function' ? 'default' : 'unavailable';
    const listeners = new Set();
    const modules = new Map();
    const providerStatuses = new Map();
    try {
      const saved = storage?.getItem(SETTINGS_KEY);
      if (saved != null) {
        const result = migrateSettings(JSON.parse(saved));
        settings = result.settings;
        loadState = result.unsupported ? 'unsupported' : result.migrated ? 'migrated' : 'loaded';
        if (result.migrated) storage.setItem(SETTINGS_KEY, JSON.stringify(settings));
      }
    } catch { loadState = 'unavailable'; }

    function notify() {
      for (const listener of listeners) {
        try { listener(snapshot()); } catch {}
      }
      render();
    }
    function snapshot() {
      return JSON.parse(JSON.stringify(settings));
    }
    function get(path) {
      if (typeof path !== 'string') return undefined;
      if (path.startsWith('moduleSettings.')) return settings.moduleSettings[path.slice('moduleSettings.'.length)];
      const parts = path.split('.');
      let value = settings;
      for (const part of parts) value = value && Object.hasOwn(value, part) ? value[part] : undefined;
      return value;
    }
    function persist(next) {
      if (loadState === 'unsupported') return false;
      if (typeof storage?.setItem !== 'function') return false;
      try { storage.setItem(SETTINGS_KEY, JSON.stringify(next)); }
      catch { return false; }
      settings = next;
      loadState = 'saved';
      notify();
      return true;
    }
    function set(path, value) {
      if (typeof path !== 'string' || typeof value !== 'boolean') return false;
      const next = snapshot();
      if (path === 'patch01.titleVariantSearch' || path === 'patch01.crossProviderResume') next.patch01[path.slice(8)] = value;
      else if (path === 'patch02.autoMetadataLookup') next.patch02.autoMetadataLookup = value;
      else if (path.startsWith('moduleSettings.')) {
        const key = path.slice('moduleSettings.'.length);
        const descriptor = [...modules.values()].flatMap(module => module.settings).find(item => item.storageKey === key && item.runtimeMutable);
        if (!descriptor) return false;
        next.moduleSettings[key] = value;
      } else return false;
      return persist(normalizeSettings(next));
    }
    function reset() {
      if (typeof storage?.removeItem !== 'function') return false;
      try { storage.removeItem(SETTINGS_KEY); }
      catch { return false; }
      settings = normalizeSettings(null);
      loadState = 'default';
      notify();
      return true;
    }
    function registerPatch03Module(raw) {
      if (!raw || typeof raw !== 'object' || !/^[a-z0-9][a-z0-9._-]{1,79}$/i.test(String(raw.id || ''))) return false;
      const id = String(raw.id);
      if (modules.has(id)) return false;
      const state = MODULE_STATES.has(raw.state) ? raw.state : raw.applied === true ? 'APPLIED' : 'PENDING';
      const settingsRows = Array.isArray(raw.settings) ? raw.settings.slice(0, 24).flatMap(item => {
        if (!item || item.type !== 'boolean' || !/^[a-z0-9][a-z0-9._-]{1,119}$/i.test(String(item.key || ''))) return [];
        const key = String(item.key);
        return [{ key, storageKey: `${id}.${key}`, label: cleanText(item.label, 100) || key, description: cleanText(item.description, 300),
          defaultValue: item.defaultValue === true, runtimeMutable: item.runtimeMutable === true }];
      }) : [];
      if (new Set(settingsRows.map(item => item.key)).size !== settingsRows.length
        || settingsRows.some(item => [...modules.values()].some(module => module.settings.some(existing => existing.storageKey === item.storageKey)))) return false;
      const module = {
        id, title: cleanText(raw.title, 120) || id, summary: cleanText(raw.summary, 360),
        discovery: cleanText(raw.discovery, 360), target: cleanText(raw.target, 160),
        state, compatibility: cleanText(raw.compatibility, 240), reason: cleanText(raw.reason, 360),
        officialResolution: RESOLUTION_STATES.has(raw.officialResolution) ? raw.officialResolution : 'UNRESOLVED',
        settings: settingsRows, restartRequired: raw.restartRequired === true
      };
      modules.set(id, module);
      const next = snapshot();
      for (const setting of settingsRows) {
        if (setting.runtimeMutable && typeof next.moduleSettings[setting.storageKey] !== 'boolean') next.moduleSettings[setting.storageKey] = setting.defaultValue;
      }
      settings = normalizeSettings(next);
      if (loadState !== 'unsupported' && settingsRows.some(item => item.runtimeMutable)) {
        try { storage?.setItem(SETTINGS_KEY, JSON.stringify(settings)); } catch {}
      }
      render();
      return true;
    }
    function clearSearchCache() {
      const bridge = win?.__dinoPatch03Bridge;
      if (typeof bridge?.clearSearchCache !== 'function') return { ok: false, reason: '검색 캐시 연결을 사용할 수 없습니다.' };
      try { return bridge.clearSearchCache(); }
      catch { return { ok: false, reason: '검색 캐시를 지우지 못했습니다.' }; }
    }
    function recordProviderStatuses(rows) {
      providerStatuses.clear();
      for (const row of Array.isArray(rows) ? rows : []) {
        if (!['reanime', 'miruro', 'animenosub'].includes(row?.provider)) continue;
        providerStatuses.set(row.provider, ['ready', 'partial', 'failed', 'skipped'].includes(row.state) ? row.state : 'unknown');
      }
      updateProviderStatus();
    }
    function updateProviderStatus() {
      const target = doc?.querySelector('#dinoPatchProviderStatus');
      if (!target) return;
      if (!providerStatuses.size) { target.textContent = '통합 검색 후 공급원 응답 상태가 표시됩니다. 검색어는 저장하지 않습니다.'; return; }
      const ready = [...providerStatuses.values()].filter(value => value === 'ready').length;
      const issues = [...providerStatuses].filter(([, state]) => ['partial', 'failed'].includes(state)).length;
      target.textContent = `최근 통합 검색: ${ready}/${providerStatuses.size}개 공급원 정상 응답${issues ? ` · 일부 실패 ${issues}개` : ''}`;
    }
    function featureEnabled(key) {
      const root = doc?.querySelector('#dinoPatchSettings');
      return root?.dataset?.[key] === 'true';
    }
    function adultStatus() {
      const source = doc?.querySelector('#adultCatalogStatus');
      const queue = doc?.querySelector('#adultCatalogRetryQueueCount');
      const status = cleanText(source?.textContent, 380);
      const count = cleanText(queue?.textContent, 48);
      const target = doc?.querySelector('#dinoPatchAdultStatus');
      const queueTarget = doc?.querySelector('#dinoPatchAdultQueue');
      const cacheTarget = doc?.querySelector('#dinoPatchAdultCache');
      if (target) target.textContent = status || 'Adult Catalog를 열면 현재 분류 상태를 표시합니다.';
      if (queueTarget) queueTarget.textContent = count ? `재확인 대기: ${count}` : '재확인 대기 상태는 Adult Catalog에서 확인할 수 있습니다.';
      if (cacheTarget) {
        try {
          const raw = storage?.getItem('dinoAdultCatalogVerifiedMetadata');
          const saved = raw ? JSON.parse(raw) : null;
          cacheTarget.textContent = saved?.version === 1 && Array.isArray(saved.entries)
            ? `확정 메타데이터 캐시: ${saved.entries.length}개 · 내용은 이 화면에 노출하지 않습니다.`
            : raw ? '메타데이터 캐시 형식이 확인되지 않았습니다. 원본 값은 수정하지 않았습니다.'
              : '확정 메타데이터 캐시가 없습니다.';
        } catch { cacheTarget.textContent = '확정 메타데이터 캐시를 읽지 못했습니다. 원본 값은 수정하지 않았습니다.'; }
      }
    }
    function renderModules() {
      const list = doc?.querySelector('#dinoPatch03Modules');
      const empty = doc?.querySelector('#dinoPatch03Empty');
      if (!list) return;
      list.replaceChildren();
      empty && (empty.hidden = modules.size > 0);
      for (const module of modules.values()) {
        const row = doc.createElement('article'); row.className = 'dino-module-row';
        const title = doc.createElement('h4'); title.textContent = module.title;
        const summary = doc.createElement('p'); summary.textContent = module.summary || '설명 없음';
        const state = doc.createElement('span'); state.className = 'dino-module-state';
        state.textContent = module.state === 'APPLIED' ? '실행 중 적용됨' : module.state === 'PENDING' ? '적용 대기' : module.state === 'INCOMPATIBLE' ? '호환되지 않음' : '공식 해결됨';
        row.append(title, summary, state);
        for (const detail of [module.discovery && `발견 경위: ${module.discovery}`, module.target && `수정 대상: ${module.target}`,
          module.compatibility && `호환성: ${module.compatibility}`, module.reason && `보류 사유: ${module.reason}`,
          `공식 해결 판정: ${module.officialResolution}`]) {
          if (!detail) continue;
          const p = doc.createElement('p'); p.textContent = detail; row.append(p);
        }
        for (const setting of module.settings) {
          if (!setting.runtimeMutable) continue;
          const label = doc.createElement('label'); label.className = 'setting-switch';
          const text = doc.createElement('span'); const strong = doc.createElement('b'); strong.textContent = setting.label;
          const small = doc.createElement('small'); small.textContent = setting.description || '적용된 모듈의 런타임 설정입니다.';
          text.append(strong, small); const input = doc.createElement('input'); input.type = 'checkbox';
          input.dataset.dinoSetting = `moduleSettings.${setting.storageKey}`; input.checked = get(`moduleSettings.${setting.storageKey}`) ?? setting.defaultValue;
          label.append(text, input); row.append(label);
        }
        if (module.restartRequired) { const p = doc.createElement('p'); p.textContent = '이 모듈은 ASAR 재구성이 필요합니다. 적용 및 제거는 관리자 트랜잭션에서만 진행됩니다.'; row.append(p); }
        list.append(row);
      }
    }
    function render() {
      if (!doc) return;
      for (const input of doc.querySelectorAll('[data-dino-setting]')) input.checked = get(input.dataset.dinoSetting) === true;
      const summary = doc.querySelector('#dinoPatchSettingsStatus');
      if (summary) summary.textContent = loadState === 'unsupported'
        ? '지원하지 않는 설정 버전입니다. 기존 데이터는 보존하고 기본값으로 실행합니다.'
        : loadState === 'unavailable' ? '설정을 읽거나 저장할 수 없습니다. 기존 사용자 데이터는 변경하지 않았습니다.'
          : 'DinoPatch 설정만 별도 저장합니다. 설정 초기화는 이 저장소만 지웁니다.';
      const p01 = doc.querySelector('[data-dino-settings-feature="01"]');
      const p02 = doc.querySelector('[data-dino-settings-feature="02"]');
      const p03 = doc.querySelector('[data-dino-settings-feature="03"]');
      if (p01) p01.hidden = !featureEnabled('patch01');
      if (p02) p02.hidden = !featureEnabled('patch02');
      if (p03) p03.hidden = !featureEnabled('patch03');
      updateProviderStatus(); adultStatus(); renderModules();
    }
    function navigateTo(view, focusSelector = '', scrollSelector = '') {
      const button = doc?.querySelector(`[data-view="${view}"]`);
      if (!button) return false;
      button.click();
      if (focusSelector || scrollSelector) setTimeout(() => {
        const target = scrollSelector ? doc.querySelector(scrollSelector) : null;
        target?.scrollIntoView?.({ block: 'start' });
        if (focusSelector) doc.querySelector(focusSelector)?.focus();
      }, 0);
      return true;
    }
    function openAdultCatalog(queue = false) {
      const opened = navigateTo('adultCatalog');
      if (!opened) return false;
      setTimeout(() => {
        if (queue) {
          const target = doc?.querySelector('#adultCatalogRetryQueue');
          if (target) {
            target.open = true;
            target.scrollIntoView?.({ block: 'start' });
            target.querySelector?.('summary')?.focus?.();
          }
        } else {
          doc?.querySelector('#adultCatalogSearch')?.focus?.();
        }
      }, 0);
      return true;
    }
    function bind() {
      if (!doc || !doc.querySelector('#dinoPatchSettings') || doc.documentElement.dataset.dinoSettingsBound === 'true') return;
      doc.documentElement.dataset.dinoSettingsBound = 'true';
      const style = doc.createElement('style'); style.dataset.dinoSettingsStyle = 'true'; style.textContent = CSS;
      if (!doc.querySelector('style[data-dino-settings-style]')) doc.head?.append(style);
      doc.addEventListener('change', event => {
        const input = event.target?.closest?.('[data-dino-setting]');
        if (input && !set(input.dataset.dinoSetting, input.checked)) {
          input.checked = get(input.dataset.dinoSetting) === true;
          const summary = doc.querySelector('#dinoPatchSettingsStatus'); if (summary) summary.textContent = '설정을 저장하지 못했습니다. 저장 공간을 확인한 뒤 다시 시도하세요.';
        }
      });
      doc.addEventListener('click', event => {
        const button = event.target?.closest?.('[data-dino-action]'); if (!button) return;
        const action = button.dataset.dinoAction;
        if (action === 'reset') {
          if (reset()) { const status = doc.querySelector('#dinoPatchSettingsStatus'); if (status) status.textContent = 'DinoPatch 설정을 기본값으로 돌렸습니다. 캐시, 시청 기록 및 분류 데이터는 건드리지 않았습니다.'; }
        } else if (action === 'clear-search-cache') {
          const result = clearSearchCache(), status = doc.querySelector('#dinoPatchCacheStatus');
          if (status) status.textContent = result?.ok ? `통합 검색 결과 스냅샷 ${Number(result.cleared) || 0}개를 지웠습니다. 작품 연결과 시청 기록은 유지됩니다.` : result?.reason || '검색 캐시를 지울 수 없습니다.';
        } else if (action === 'adult') {
          if (!openAdultCatalog(false)) { const status = doc.querySelector('#dinoPatchAdultStatus'); if (status) status.textContent = '이 조합에는 Patch 02 Adult Catalog가 없습니다.'; }
        } else if (action === 'adult-queue') {
          if (!openAdultCatalog(true)) { const status = doc.querySelector('#dinoPatchAdultStatus'); if (status) status.textContent = '이 조합에는 재확인 대기열이 없습니다.'; }
        }
      });
      doc.addEventListener('click', event => {
        const tab = event.target?.closest?.('[data-settings-tab]');
        if (tab?.dataset.settingsTab === 'dino') { render(); }
      }, true);
      doc.addEventListener('keydown', event => {
        const current = event.target?.closest?.('[data-settings-tab]');
        if (!current || !['ArrowDown', 'ArrowRight', 'ArrowUp', 'ArrowLeft'].includes(event.key)) return;
        const tabs = [...doc.querySelectorAll('[data-settings-tab]')]; const index = tabs.indexOf(current);
        if (index < 0 || !tabs.length) return;
        event.preventDefault(); const delta = ['ArrowDown', 'ArrowRight'].includes(event.key) ? 1 : -1;
        const next = tabs[(index + delta + tabs.length) % tabs.length]; next.focus(); next.click();
      });
      const pane = doc.querySelector('#dinoPatchSettings');
      let observer = null;
      const stopObserving = () => { observer?.disconnect(); observer = null; };
      const startObserving = () => {
        if (!featureEnabled('patch02') || observer || typeof MutationObserver !== 'function') return;
        const status = doc.querySelector('#adultCatalogStatus'), queue = doc.querySelector('#adultCatalogRetryQueueCount');
        if (!status && !queue) return;
        observer = new MutationObserver(adultStatus);
        for (const node of [status, queue]) if (node) observer.observe(node, { childList: true, subtree: true, characterData: true });
      };
      const syncObserver = () => {
        const settingsView = doc.querySelector('#settingsView');
        const inSettings = !settingsView || settingsView.classList?.contains('active');
        if (inSettings && doc.querySelector('[data-settings-tab="dino"]')?.getAttribute('aria-selected') === 'true' && !pane?.hidden) startObserving();
        else stopObserving();
      };
      doc.addEventListener('click', event => {
        if (event.target?.closest?.('[data-settings-tab]') || event.target?.closest?.('[data-view]')) setTimeout(syncObserver, 0);
      }, true);
      render();
      setTimeout(syncObserver, 0);
    }
    const controller = { key: SETTINGS_KEY, schemaVersion: SETTINGS_SCHEMA_VERSION, get, set, reset, snapshot,
      subscribe(listener) { if (typeof listener !== 'function') return () => {}; listeners.add(listener); return () => listeners.delete(listener); },
      registerPatch03Module, modules: () => [...modules.values()].map(module => ({ ...module, settings: module.settings.map(item => ({ ...item })) })),
      recordProviderStatuses, clearSearchCache, featureEnabled, openAdultCatalog, openAdultCatalogQueue: () => openAdultCatalog(true), render };
    bind();
    return controller;
  }

  return { SETTINGS_KEY, SETTINGS_SCHEMA_VERSION, DEFAULTS, normalizeSettings, migrateSettings, createController };
});
