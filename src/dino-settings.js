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
#dinoPatchSettings .dino-settings-build{border-left:3px solid var(--lilac)}
#dinoPatchSettings .dino-provider-list{display:flex;flex-wrap:wrap;gap:8px;margin:12px 0}
#dinoPatchSettings .dino-provider{display:inline-flex;align-items:center;min-height:32px;padding:4px 11px;border:1px solid var(--line);border-radius:999px;color:var(--text);font-size:13px}
#dinoPatchSettings .dino-provider-status-list{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,220px),1fr));gap:8px;padding:0;margin:10px 0;list-style:none}
#dinoPatchSettings .dino-provider-status-list li{min-width:0;padding:10px;border:1px solid var(--line);border-radius:10px;overflow-wrap:anywhere}
#dinoPatchSettings .dino-provider-status-list b{display:block;margin-bottom:3px}
#dinoPatchSettings .dino-provider-status-list [data-state=failed],#dinoPatchSettings .dino-provider-status-list [data-state=partial]{border-color:var(--danger,#c34d5a)}
#dinoPatchSettings .setting-switch{min-height:56px}
#dinoPatchSettings .dino-settings-actions{display:flex;flex-wrap:wrap;gap:8px;margin-top:12px}
#dinoPatchSettings button{min-height:44px;max-width:100%;white-space:normal}
#dinoPatchSettings button:focus-visible,#dinoPatchSettings input:focus-visible{outline:2px solid var(--lilac);outline-offset:2px}
#dinoPatchSettings .dino-module-row{padding:14px 0;border-top:1px solid var(--line)}
#dinoPatchSettings .dino-module-state{display:inline-block;margin:6px 8px 0 0;padding:3px 8px;border-radius:999px;background:color-mix(in srgb,var(--lilac) 14%,transparent);font-size:12px}
#dinoPatchSettings [role=status]{min-height:1.45em}
#settingsView .settings-nav button{min-height:44px}
@media(max-width:700px){#dinoPatchSettings .dino-settings-card{padding:14px;margin:12px 0}#dinoPatchSettings .dino-settings-actions>*{flex:1 1 180px}#dinoPatchSettings .dino-provider-status-list{grid-template-columns:1fr}}
@media(max-width:860px){#settingsView .settings-layout{gap:12px;min-width:0}#settingsView .settings-nav{box-sizing:border-box;display:flex;flex-flow:row nowrap;align-items:center;width:100%;min-width:0;max-width:100%;gap:6px;padding:0 2px 7px;overflow-x:auto;overflow-y:hidden;overscroll-behavior-inline:contain;scrollbar-width:thin;scrollbar-color:var(--line) transparent}#settingsView .settings-nav h1{flex:0 0 auto;width:auto;margin:0;padding:0 7px 0 0;font-size:22px}#settingsView .settings-nav button{flex:0 0 auto;width:auto;height:44px;min-height:44px;padding:0 12px;white-space:nowrap}#settingsView .settings-nav button.selected::before{display:none}#settingsView .android-settings{min-width:0}}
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

  function hasValidCurrentSettingsShape(raw) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw) || raw.schemaVersion !== SETTINGS_SCHEMA_VERSION) return false;
    const validGroup = (value, accepted) => value === undefined || (
      typeof value === 'object' && !Array.isArray(value)
      && Object.entries(value).every(([key, item]) => accepted.includes(key) && typeof item === 'boolean')
    );
    if (!validGroup(raw.patch01, ['titleVariantSearch', 'crossProviderResume'])
      || !validGroup(raw.patch02, ['autoMetadataLookup'])) return false;
    if (raw.moduleSettings !== undefined && (typeof raw.moduleSettings !== 'object' || raw.moduleSettings === null || Array.isArray(raw.moduleSettings)
      || Object.entries(raw.moduleSettings).some(([key, value]) => !/^[a-z0-9][a-z0-9._-]{1,119}$/i.test(key) || typeof value !== 'boolean'))) return false;
    return true;
  }

  function migrateSettings(raw) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { settings: normalizeSettings(null), migrated: false, unsupported: false };
    if (raw.schemaVersion === SETTINGS_SCHEMA_VERSION) {
      return hasValidCurrentSettingsShape(raw)
        ? { settings: normalizeSettings(raw), migrated: false, unsupported: false }
        : { settings: normalizeSettings(null), migrated: false, unsupported: false, corrupt: true };
    }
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
    let loadState = typeof storage?.getItem === 'function' && typeof storage?.setItem === 'function' ? 'default' : 'unavailable';
    const listeners = new Set();
    const modules = new Map();
    const providerStatuses = new Map();
    const pathRevisions = new Map();
    if (loadState !== 'unavailable') {
      let saved = null;
      try { saved = storage.getItem(SETTINGS_KEY); }
      catch { loadState = 'unavailable'; }
      if (saved != null && loadState !== 'unavailable') {
        let raw = null;
        try { raw = JSON.parse(saved); }
        catch { loadState = 'corrupt'; }
        if (loadState !== 'corrupt') {
          if (!raw || typeof raw !== 'object' || Array.isArray(raw)) loadState = 'corrupt';
          else {
            const result = migrateSettings(raw);
            settings = result.settings;
            loadState = result.corrupt ? 'corrupt' : result.unsupported ? 'unsupported' : result.migrated ? 'migrated' : 'loaded';
            if (result.migrated) {
              try { storage.setItem(SETTINGS_KEY, JSON.stringify(settings)); }
              catch { loadState = 'migration-save-failed'; }
            }
          }
        }
      }
    }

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
    function persist(next, changedPath = '') {
      if (['unsupported', 'corrupt', 'unavailable'].includes(loadState)) return false;
      if (typeof storage?.setItem !== 'function') return false;
      try { storage.setItem(SETTINGS_KEY, JSON.stringify(next)); }
      catch { loadState = 'save-failed'; return false; }
      settings = next;
      if (changedPath) pathRevisions.set(changedPath, (pathRevisions.get(changedPath) || 0) + 1);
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
      return persist(normalizeSettings(next), path);
    }
    function reset() {
      if (loadState === 'unsupported') return false;
      if (typeof storage?.removeItem !== 'function') return false;
      try { storage.removeItem(SETTINGS_KEY); }
      catch { return false; }
      settings = normalizeSettings(null);
      loadState = 'default';
      for (const path of ['patch01.titleVariantSearch', 'patch01.crossProviderResume', 'patch02.autoMetadataLookup', ...pathRevisions.keys()]) {
        pathRevisions.set(path, (pathRevisions.get(path) || 0) + 1);
      }
      for (const module of modules.values()) for (const setting of module.settings) {
        if (setting.runtimeMutable) {
          const path = `moduleSettings.${setting.storageKey}`;
          pathRevisions.set(path, (pathRevisions.get(path) || 0) + 1);
        }
      }
      notify();
      return true;
    }
    function resetWithConfirmation() {
      if (loadState === 'unsupported') return { ok: false, reason: '더 새 설정 형식이 있어 기존 데이터를 보호했습니다. 이 버전에서는 초기화할 수 없습니다.' };
      if (loadState === 'unavailable') return { ok: false, reason: '설정 저장소에 접근할 수 없어 기존 데이터를 유지했습니다.' };
      if (typeof win?.confirm !== 'function') return { ok: false, reason: '확인 창을 열 수 없어 설정을 초기화하지 않았습니다.' };
      const question = loadState === 'corrupt'
        ? '읽을 수 없는 DinoPatch 설정 값만 삭제하고 기본값으로 시작할까요? 공식 설정, 시청 기록, 다운로드 및 분류 데이터는 건드리지 않습니다.'
        : 'DinoPatch 설정만 기본값으로 초기화할까요? 검색 캐시, 공식 설정, 시청 기록, 다운로드 및 분류 데이터는 유지됩니다.';
      if (!win.confirm(question)) return { ok: false, cancelled: true, reason: '설정 초기화를 취소했습니다. 기존 값을 유지했습니다.' };
      return reset() ? { ok: true } : { ok: false, reason: 'DinoPatch 설정을 지우지 못했습니다. 저장 공간을 확인한 뒤 다시 시도하세요.' };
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
        performanceEvidence: cleanText(raw.performanceEvidence, 640),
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
      if (!['unsupported', 'corrupt', 'unavailable'].includes(loadState) && settingsRows.some(item => item.runtimeMutable)) {
        try { storage?.setItem(SETTINGS_KEY, JSON.stringify(settings)); } catch {}
      }
      const root = doc?.querySelector('#dinoPatchSettings');
      if (root) root.dataset.patch03 = String([...modules.values()].some(item => item.state === 'APPLIED'));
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
        providerStatuses.set(row.provider, {
          state: ['ready', 'partial', 'failed', 'skipped'].includes(row.state) ? row.state : 'unknown',
          results: Number.isSafeInteger(row.resultCount) && row.resultCount >= 0 ? row.resultCount
            : Number.isSafeInteger(row.results) && row.results >= 0 ? row.results : 0,
          pages: Number.isSafeInteger(row.pages) && row.pages >= 0 ? row.pages : 0,
          failures: Number.isSafeInteger(row.failures) && row.failures >= 0 ? row.failures : 0,
          pageLimitReached: row.pageLimitReached === true
        });
      }
      updateProviderStatus();
    }
    function updateProviderStatus() {
      const target = doc?.querySelector('#dinoPatchProviderStatus');
      const list = doc?.querySelector('#dinoPatchProviderRows');
      const labels = { reanime: 'RE:Anime', miruro: 'Miruro', animenosub: 'Animenosub' };
      const stateLabels = { ready: '검색 완료', partial: '일부 응답 실패', failed: '요청 실패', skipped: '검색 생략', unknown: '아직 검색 전' };
      const rows = ['reanime', 'miruro', 'animenosub'].map(provider => [provider,
        providerStatuses.get(provider) || { state: 'unknown', results: 0, pages: 0, failures: 0, pageLimitReached: false }]);
      if (target) {
        const completed = rows.filter(([, status]) => status.state !== 'unknown').length;
        target.textContent = completed ? `최근 통합 검색: ${completed}/3개 공급원 응답 · 검색어는 저장하지 않습니다.`
          : '통합 검색 후 공급원별 결과와 오류 상태가 표시됩니다. 검색어는 저장하지 않습니다.';
      }
      if (list) {
        list.replaceChildren();
        for (const [provider, status] of rows) {
          const item = doc.createElement('li'); item.dataset.state = status.state;
          const name = doc.createElement('b'); name.textContent = labels[provider];
          const details = doc.createElement('span');
          const suffix = status.state === 'unknown' ? '' : ` · 결과 ${status.results}개 · 페이지 ${status.pages}개`;
          const failure = status.failures ? ` · 실패 ${status.failures}` : '';
          const limited = status.pageLimitReached ? ' · 검색 페이지 한도' : '';
          details.textContent = `${stateLabels[status.state]}${suffix}${failure}${limited}`;
          item.append(name, details); list.append(item);
        }
      }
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
      const state = cleanText(source?.dataset?.state, 24);
      if (target) target.textContent = status
        ? `분류 상태${state ? ` (${state})` : ''}: ${status}`
        : 'Adult Catalog를 열면 현재 분류 상태를 표시합니다.';
      if (queueTarget) queueTarget.textContent = count
        ? `재확인 대기: ${count}` : '재확인 대기 상태는 Adult Catalog에서 확인할 수 있습니다.';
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
      const root = doc?.querySelector('#dinoPatchSettings');
      const appliedCount = [...modules.values()].filter(item => item.state === 'APPLIED').length;
      if (root) {
        root.dataset.patch03 = String(appliedCount > 0);
        root.dataset.dinoPatch03ModuleCount = String(modules.size);
        root.dataset.dinoPatch03AppliedCount = String(appliedCount);
      }
      const registryStatus = doc?.querySelector('#dinoPatch03RegistryStatus');
      if (registryStatus) registryStatus.textContent = modules.size
        ? `현재 ASAR 런타임 등록 모듈 ${modules.size}개 · 실제 적용 ${appliedCount}개. 레거시 DoubleSpeedBuffering 기록은 이 목록에 포함하지 않습니다.`
        : '현재 ASAR에 등록된 Patch 03 수정 모듈이 없습니다 · NOT_REQUIRED. 레거시 DoubleSpeedBuffering/Flix 기록은 별도입니다.';
      for (const module of modules.values()) {
        const row = doc.createElement('article'); row.className = 'dino-module-row';
        const title = doc.createElement('h4'); title.textContent = module.title;
        const summary = doc.createElement('p'); summary.textContent = module.summary || '설명 없음';
        const state = doc.createElement('span'); state.className = 'dino-module-state';
        state.textContent = module.state === 'APPLIED' ? '실행 중 적용됨' : module.state === 'PENDING' ? '적용 대기' : module.state === 'INCOMPATIBLE' ? '호환되지 않음' : '공식 해결됨';
        row.append(title, summary, state);
        for (const detail of [module.discovery && `발견 경위: ${module.discovery}`, module.target && `수정 대상: ${module.target}`,
          module.performanceEvidence && `성능 근거: ${module.performanceEvidence}`,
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
      const blocked = ['unsupported', 'corrupt', 'unavailable'].includes(loadState);
      for (const input of doc.querySelectorAll('[data-dino-setting]')) {
        input.checked = get(input.dataset.dinoSetting) === true;
        input.disabled = blocked || (input.dataset.dinoSetting?.startsWith('moduleSettings.')
          && ![...modules.values()].some(module => module.settings.some(setting => `moduleSettings.${setting.storageKey}` === input.dataset.dinoSetting && setting.runtimeMutable)));
      }
      const summary = doc.querySelector('#dinoPatchSettingsStatus');
      if (summary) summary.textContent = loadState === 'unsupported'
        ? '지원하지 않는 설정 버전입니다. 기존 데이터는 보존하고 기본값으로 실행합니다.'
        : loadState === 'corrupt' ? 'DinoPatch 설정을 읽을 수 없습니다. 손상된 원본을 보존하고 설정 변경을 막았습니다. 확인 후 DinoPatch 설정만 초기화할 수 있습니다.'
          : loadState === 'unavailable' ? '설정 저장소에 접근할 수 없습니다. 설정 변경을 막고 기존 사용자 데이터를 보존합니다.'
            : loadState === 'migration-save-failed' ? '이전 설정을 읽었지만 새 형식으로 저장하지 못했습니다. 기존 값을 보존했습니다.'
              : loadState === 'migrated' ? '이전 DinoPatch 설정을 새 형식으로 변환해 저장했습니다.'
                  : loadState === 'saved' ? 'DinoPatch 설정을 이 기기에 저장했습니다.'
                    : loadState === 'save-failed' ? '설정을 저장하지 못했습니다. 기존 저장 값을 유지했습니다. 저장 공간이나 권한을 확인한 뒤 다시 시도하세요.'
                  : loadState === 'loaded' ? '저장된 DinoPatch 설정을 불러왔습니다.'
                    : '기본 DinoPatch 설정을 사용 중입니다. 변경한 값은 이 저장소에만 저장됩니다.';
      const resetButton = doc.querySelector('[data-dino-action="reset"]');
      if (resetButton) resetButton.disabled = loadState === 'unsupported' || loadState === 'unavailable';
      updateBuildInfo();
      const p01 = doc.querySelector('[data-dino-settings-feature="01"]');
      const p02 = doc.querySelector('[data-dino-settings-feature="02"]');
      if (p01) p01.hidden = !featureEnabled('patch01');
      if (p02) p02.hidden = !featureEnabled('patch02');
      updateProviderStatus(); updateSearchCacheStatus(); adultStatus(); renderModules(); updateBuildInfo();
    }
    function updateBuildInfo() {
      const root = doc?.querySelector('#dinoPatchSettings');
      const versionTarget = doc?.querySelector('#dinoPatchBuildInfo');
      const compositionTarget = doc?.querySelector('#dinoPatchCompositionStatus');
      if (!root) return;
      const version = cleanText(root.dataset.dinopatchVersion, 32) || '확인 불가';
      const composition = cleanText(root.dataset.dinoComposition, 16);
      const selected = [['patch01', 'Patch 01'], ['patch02', 'Patch 02']]
        .filter(([key]) => root.dataset[key] === 'true').map(([, label]) => label);
      const compositionNames = { NONE: 'Patch 01·02 없음', '01': 'Patch 01', '02': 'Patch 02', '01+02': 'Patch 01 + Patch 02' };
      const legacy = root.dataset.dinoLegacyDoubleSpeed === 'true';
      if (versionTarget) versionTarget.textContent = `DinoPatch v${version}`;
      if (compositionTarget) compositionTarget.textContent = `현재 ASAR 구성: ${compositionNames[composition] || (selected.length ? selected.join(' + ') : 'Patch 01·02 없음')} · Patch 03은 런타임 등록 모듈 상태로 따로 표시합니다.${legacy ? ' · 과거 DoubleSpeedBuffering 선택도 별도 표식입니다.' : ''}`;
    }
    function updateSearchCacheStatus(message = '') {
      const target = doc?.querySelector('#dinoPatchCacheStatus');
      if (!target) return;
      if (message) { target.textContent = message; return; }
      const bridge = win?.__dinoPatch03Bridge;
      let stats = null;
      try { stats = bridge?.getWorkIndexStats?.(); } catch {}
      if (!stats || !Number.isSafeInteger(stats.searches) || !Number.isSafeInteger(stats.works)) {
        target.textContent = '검색 결과 스냅샷 사용량을 아직 확인할 수 없습니다. 작품 연결과 시청 기록은 초기화 대상이 아닙니다.';
        return;
      }
      target.textContent = `검색 결과 스냅샷 ${stats.searches}개 · 유지 중인 작품 연결 ${stats.works}개. 캐시 비우기는 검색 스냅샷만 대상으로 합니다.`;
    }
    function refreshRuntimeStatus() {
      const bridge = win?.__dinoPatch03Bridge;
      try {
        const rows = bridge?.getSearchDiagnostics?.();
        if (Array.isArray(rows)) recordProviderStatuses(rows);
      } catch {}
      updateSearchCacheStatus(); adultStatus(); updateBuildInfo();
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
      let settingsRailRevealQueued = false;
      const revealSelectedSettingsTab = () => {
        const nav = doc.querySelector('#settingsView .settings-nav');
        const selected = nav?.querySelector('[data-settings-tab][aria-selected="true"]');
        if (!nav || !selected || nav.clientWidth <= 0 || nav.scrollWidth <= nav.clientWidth + 1) return;
        const overflow = win?.getComputedStyle?.(nav)?.overflowX;
        if (overflow && overflow !== 'auto' && overflow !== 'scroll') return;
        const bounds = nav.getBoundingClientRect();
        const left = bounds.left + nav.clientLeft + 8;
        const right = bounds.left + nav.clientLeft + nav.clientWidth - 8;
        const selectedBounds = selected.getBoundingClientRect();
        if (selectedBounds.left < left) nav.scrollLeft = Math.max(0, nav.scrollLeft - (left - selectedBounds.left));
        else if (selectedBounds.right > right) nav.scrollLeft += selectedBounds.right - right;
      };
      const scheduleSettingsRailReveal = () => {
        if (settingsRailRevealQueued) return;
        settingsRailRevealQueued = true;
        const run = () => { settingsRailRevealQueued = false; revealSelectedSettingsTab(); };
        setTimeout(run, 0);
      };
      const settingsNav = doc.querySelector('#settingsView .settings-nav');
      if (settingsNav && typeof win?.MutationObserver === 'function') {
        const navSelectionObserver = new win.MutationObserver(scheduleSettingsRailReveal);
        navSelectionObserver.observe(settingsNav, { subtree: true, attributes: true, attributeFilter: ['aria-selected'] });
      }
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
          const outcome = resetWithConfirmation();
          const status = doc.querySelector('#dinoPatchSettingsStatus');
          if (status) status.textContent = outcome.ok
            ? 'DinoPatch 설정을 기본값으로 초기화했습니다. 검색 캐시·공식 설정·시청 기록·다운로드·분류 데이터는 유지했습니다.'
            : outcome.reason || '설정을 초기화하지 못했습니다.';
        } else if (action === 'clear-search-cache') {
          const result = clearSearchCache();
          updateSearchCacheStatus(result?.ok
            ? `통합 검색 결과 스냅샷 ${Number(result.cleared) || 0}개를 지웠습니다${result.cancelled ? ' · 진행 중 검색도 취소했습니다' : ''}. 작품 연결과 시청 기록은 유지됩니다.`
            : result?.reason || '검색 캐시를 지울 수 없습니다.');
        } else if (action === 'adult') {
          if (!openAdultCatalog(false)) { const status = doc.querySelector('#dinoPatchAdultStatus'); if (status) status.textContent = '이 조합에는 Patch 02 Adult Catalog가 없습니다.'; }
        } else if (action === 'adult-queue') {
          if (!openAdultCatalog(true)) { const status = doc.querySelector('#dinoPatchAdultStatus'); if (status) status.textContent = '이 조합에는 재확인 대기열이 없습니다.'; }
        }
      });
      doc.addEventListener('click', event => {
        const tab = event.target?.closest?.('[data-settings-tab]');
        const viewButton = event.target?.closest?.('[data-view]');
        if (tab || viewButton?.dataset.view === 'settings') scheduleSettingsRailReveal();
        if (tab?.dataset.settingsTab === 'dino') { render(); refreshRuntimeStatus(); }
      }, true);
      win?.addEventListener?.('resize', scheduleSettingsRailReveal, { passive: true });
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
      setTimeout(() => { syncObserver(); scheduleSettingsRailReveal(); }, 0);
    }
    const controller = { key: SETTINGS_KEY, schemaVersion: SETTINGS_SCHEMA_VERSION, get, set, reset, resetWithConfirmation, snapshot,
      revision(path) { return pathRevisions.get(path) || 0; }, storageState: () => loadState,
      subscribe(listener) { if (typeof listener !== 'function') return () => {}; listeners.add(listener); return () => listeners.delete(listener); },
      registerPatch03Module, modules: () => [...modules.values()].map(module => ({ ...module, settings: module.settings.map(item => ({ ...item })) })),
      recordProviderStatuses, providerStatusSnapshot: () => [...providerStatuses].map(([provider, value]) => ({ provider, ...value })),
      clearSearchCache, featureEnabled, openAdultCatalog, openAdultCatalogQueue: () => openAdultCatalog(true), render };
    bind();
    return controller;
  }

  return { SETTINGS_KEY, SETTINGS_SCHEMA_VERSION, DEFAULTS, normalizeSettings, migrateSettings, hasValidCurrentSettingsShape, createController };
});
