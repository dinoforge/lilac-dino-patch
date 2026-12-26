'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const Settings = require('../src/dino-settings.js');

function memoryStorage(initial = {}) {
  const values = new Map(Object.entries(initial));
  return {
    getItem(key) { return values.has(key) ? values.get(key) : null; },
    setItem(key, value) { values.set(key, String(value)); },
    removeItem(key) { values.delete(key); },
    has(key) { return values.has(key); },
    value(key) { return values.get(key); }
  };
}

test('DinoPatch settings use a separate namespace and validated defaults', () => {
  const storage = memoryStorage({ library: '["keep"]', history: '["watching"]', settingsTab: 'general' });
  const settings = Settings.createController({ storage });

  assert.equal(settings.get('patch01.titleVariantSearch'), true);
  assert.equal(settings.get('patch01.crossProviderResume'), true);
  assert.equal(settings.get('patch02.autoMetadataLookup'), true);
  assert.equal(settings.set('patch01.titleVariantSearch', false), true);
  assert.equal(settings.get('patch01.titleVariantSearch'), false);
  assert.equal(settings.set('patch02.autoMetadataLookup', 'false'), false);
  assert.equal(JSON.parse(storage.value(Settings.SETTINGS_KEY)).schemaVersion, 1);
  assert.equal(storage.value('library'), '["keep"]');
  assert.equal(storage.value('history'), '["watching"]');
  assert.equal(storage.value('settingsTab'), 'general');
});

test('DinoPatch settings survive controller reload without touching official settings or classification data', () => {
  const storage = memoryStorage({ officialPlayback: '{"source":"integrated"}', dinoAdultCatalogOverrides: '{"version":1}' });
  const first = Settings.createController({ storage });
  assert.equal(first.set('patch01.crossProviderResume', false), true);
  assert.equal(first.set('patch02.autoMetadataLookup', false), true);

  const afterReload = Settings.createController({ storage });
  assert.equal(afterReload.get('patch01.crossProviderResume'), false);
  assert.equal(afterReload.get('patch02.autoMetadataLookup'), false);
  assert.equal(storage.value('officialPlayback'), '{"source":"integrated"}');
  assert.equal(storage.value('dinoAdultCatalogOverrides'), '{"version":1}');
});

test('known v0 settings migrate and unsupported versions are preserved', () => {
  const legacy = memoryStorage({
    [Settings.SETTINGS_KEY]: JSON.stringify({ schemaVersion: 0, preferences: {
      searchTitleVariants: false, resumeAcrossProviders: false, adultCatalogAutoLookup: false
    } })
  });
  const migrated = Settings.createController({ storage: legacy });
  assert.equal(migrated.get('patch01.titleVariantSearch'), false);
  assert.equal(migrated.get('patch01.crossProviderResume'), false);
  assert.equal(migrated.get('patch02.autoMetadataLookup'), false);
  assert.equal(JSON.parse(legacy.value(Settings.SETTINGS_KEY)).schemaVersion, 1);

  const futureValue = JSON.stringify({ schemaVersion: 99, patch01: { titleVariantSearch: false } });
  const future = memoryStorage({ [Settings.SETTINGS_KEY]: futureValue });
  const safeDefault = Settings.createController({ storage: future });
  assert.equal(safeDefault.get('patch01.titleVariantSearch'), true);
  assert.equal(safeDefault.set('patch01.titleVariantSearch', false), false);
  assert.equal(safeDefault.registerPatch03Module({ id: 'future.compat', settings: [
    { key: 'enabled', type: 'boolean', defaultValue: true, runtimeMutable: true }
  ] }), true);
  assert.equal(future.value(Settings.SETTINGS_KEY), futureValue);
});

test('reset removes only the DinoPatch settings key', () => {
  const storage = memoryStorage({
    [Settings.SETTINGS_KEY]: JSON.stringify({ schemaVersion: 1, patch01: { titleVariantSearch: false } }),
    dinoAdultCatalogOverrides: '{"version":1,"entries":[]}',
    dinoAdultCatalogMetadataRetryQueue: '{"version":1,"entries":[]}',
    library: '["keep"]', history: '["keep"]', settingsTab: 'dino'
  });
  const settings = Settings.createController({ storage });
  assert.equal(settings.reset(), true);
  assert.equal(storage.has(Settings.SETTINGS_KEY), false);
  assert.equal(storage.value('dinoAdultCatalogOverrides'), '{"version":1,"entries":[]}');
  assert.equal(storage.value('dinoAdultCatalogMetadataRetryQueue'), '{"version":1,"entries":[]}');
  assert.equal(storage.value('library'), '["keep"]');
  assert.equal(storage.value('history'), '["keep"]');
  assert.equal(storage.value('settingsTab'), 'dino');
});

test('Patch 03 status only lists runtime-registered modules and exposes runtime-safe options', () => {
  const storage = memoryStorage();
  const settings = Settings.createController({ storage });
  assert.deepEqual(settings.modules(), []);
  assert.equal(settings.registerPatch03Module({ id: '../unsafe' }), false);
  assert.equal(settings.registerPatch03Module({
    id: 'layout.compact-status', title: '상태 줄 정리', summary: '공식 화면 상태 표시 수정',
    discovery: '공식 원본에서 재현된 상태 잘림', target: 'Renderer status row',
    state: 'APPLIED', compatibility: '고유 렌더러 연결점 1개', officialResolution: 'NOT_SOLVED',
    settings: [
      { key: 'enabled', type: 'boolean', label: '상태 줄 정리', defaultValue: true, runtimeMutable: true },
      { key: 'rebuild', type: 'boolean', label: '재구성', defaultValue: false, runtimeMutable: false }
    ]
  }), true);
  assert.equal(settings.modules()[0].state, 'APPLIED');
  assert.equal(settings.get('moduleSettings.layout.compact-status.enabled'), true);
  assert.equal(settings.set('moduleSettings.layout.compact-status.enabled', false), true);
  assert.equal(settings.set('moduleSettings.layout.compact-status.rebuild', true), false);
  assert.equal(settings.registerPatch03Module({ id: 'player.controls', settings: [
    { key: 'enabled', type: 'boolean', label: '컨트롤 수정', defaultValue: true, runtimeMutable: true }
  ] }), true);
  assert.equal(settings.get('moduleSettings.player.controls.enabled'), true);
  assert.equal(settings.set('moduleSettings.player.controls.enabled', false), true);
  assert.equal(settings.get('moduleSettings.layout.compact-status.enabled'), false);
  assert.equal(settings.registerPatch03Module({ id: 'a11y.focus', settings: [
    { key: 'enabled', type: 'boolean', label: '포커스 수정', defaultValue: true, runtimeMutable: true },
    { key: 'enabled', type: 'boolean', label: '중복', defaultValue: false, runtimeMutable: true }
  ] }), false);
  assert.equal(settings.registerPatch03Module({ id: 'layout.compact-status', state: 'APPLIED' }), false);
});

test('in-app setting groups follow the exact installed composition marker', () => {
  const root = { dataset: { patch01: 'true', patch02: 'false', patch03: 'true' } };
  const document = {
    documentElement: { dataset: { dinoSettingsBound: 'true' } },
    querySelector(selector) { return selector === '#dinoPatchSettings' ? root : null; }
  };
  const settings = Settings.createController({ document });
  assert.equal(settings.featureEnabled('patch01'), true);
  assert.equal(settings.featureEnabled('patch02'), false);
  assert.equal(settings.featureEnabled('patch03'), true);
});

test('provider diagnostics are in-memory only and cache clearing delegates to the active work index', () => {
  const storage = memoryStorage();
  const win = { __dinoPatch03Bridge: { clearSearchCache: () => ({ ok: true, cleared: 4 }) } };
  const settings = Settings.createController({ storage, window: win });
  settings.recordProviderStatuses([
    { provider: 'reanime', state: 'ready', title: 'private query' },
    { provider: 'miruro', state: 'partial' },
    { provider: 'ohli24', state: 'failed' }
  ]);
  assert.equal(settings.clearSearchCache().cleared, 4);
  assert.equal(storage.has(Settings.SETTINGS_KEY), false);
});

test('Adult Catalog settings actions expand and focus the retry queue', async () => {
  let selectedView = '';
  let scrolled = false;
  let focused = false;
  const summary = { focus() { focused = true; } };
  const retryQueue = {
    open: false,
    querySelector(selector) { return selector === 'summary' ? summary : null; },
    scrollIntoView() { scrolled = true; }
  };
  const document = {
    querySelector(selector) {
      if (selector === '[data-view="adultCatalog"]') return { click() { selectedView = 'adultCatalog'; } };
      if (selector === '#adultCatalogRetryQueue') return retryQueue;
      return null;
    }
  };
  const settings = Settings.createController({ document, storage: memoryStorage() });

  assert.equal(settings.openAdultCatalogQueue(), true);
  await new Promise(resolve => setTimeout(resolve, 5));
  assert.equal(selectedView, 'adultCatalog');
  assert.equal(retryQueue.open, true);
  assert.equal(scrolled, true);
  assert.equal(focused, true);
});

test('settings refuse to claim persistence when storage is unavailable', () => {
  const settings = Settings.createController();
  assert.equal(settings.get('patch01.titleVariantSearch'), true);
  assert.equal(settings.set('patch01.titleVariantSearch', false), false);
  assert.equal(settings.get('patch01.titleVariantSearch'), true);
});
