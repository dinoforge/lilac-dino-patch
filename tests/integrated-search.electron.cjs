// Packaged renderer/preload Phase 1 smoke test with synthetic IPC only; run with:
// npm run test:phase1-electron
// To run against a patched official source copy, set LILAC_FUNCTIONAL_SOURCE_ROOT.
let testStage = 'initialization';

const { app, BrowserWindow, ipcMain, session } = require('electron');
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const asar = require('@electron/asar');

const repo = path.resolve(__dirname, '..');
const officialSourceRoot = process.env.LILAC_FUNCTIONAL_SOURCE_ROOT
  ? path.resolve(process.env.LILAC_FUNCTIONAL_SOURCE_ROOT)
  : null;
const sourceProfile = process.env.LILAC_FUNCTIONAL_PROFILE
  || (officialSourceRoot
    ? 'patched-official-source'
    : 'packaged-root');
assert.ok(['patched-official-source', 'packaged-root'].includes(sourceProfile),
  `unsupported functional source profile: ${sourceProfile}`);
assert.ok(!officialSourceRoot || path.resolve(officialSourceRoot).toLocaleLowerCase() !== repo.toLocaleLowerCase(),
  'the DinoPatch repository is not an extracted official source tree; use LILAC_FUNCTIONAL_ASAR_PATH to test a composed patch artifact');
const isPatchedOfficialProfile = sourceProfile === 'patched-official-source';
const expectPatch02 = process.env.LILAC_FUNCTIONAL_EXPECT_PATCH02 === '1';
const expectManualCatalogBadge = process.env.LILAC_FUNCTIONAL_EXPECT_MANUAL_BADGE !== '0';
const expectSettings44pxTargets = process.env.LILAC_FUNCTIONAL_SETTINGS_44PX !== '0';
const expectPatch01 = process.env.LILAC_FUNCTIONAL_EXPECT_PATCH01 === '1' || !expectPatch02;
const usesSeparateDinoSearchMode = expectPatch01 || isPatchedOfficialProfile;
const asarPath = officialSourceRoot ? null : path.resolve(process.env.LILAC_FUNCTIONAL_ASAR_PATH
  || path.join(repo, 'dist', 'win-unpacked', 'resources', 'app.asar'));
if (asarPath) assert.ok(fs.existsSync(asarPath), `packaged app.asar exists: ${asarPath}`);
const appRoot = officialSourceRoot || path.join(asarPath, 'src');
const htmlPath = path.join(appRoot, officialSourceRoot ? 'src' : '', 'index.html');
const preloadPath = officialSourceRoot
  ? path.join(officialSourceRoot, 'electron', 'preload.cjs')
  : path.join(asarPath, 'electron', 'preload.cjs');
const preloadSource = officialSourceRoot
  ? fs.readFileSync(preloadPath, 'utf8')
  : asar.extractFile(asarPath, 'electron/preload.cjs').toString('utf8');
const appScriptSource = officialSourceRoot
  ? fs.readFileSync(path.join(officialSourceRoot, 'src', 'app.js'), 'utf8')
  : asar.extractFile(asarPath, 'src/app.js').toString('utf8');
const rendererHtmlSource = officialSourceRoot
  ? fs.readFileSync(path.join(officialSourceRoot, 'src', 'index.html'), 'utf8')
  : asar.extractFile(asarPath, 'src/index.html').toString('utf8');
const continueResumeRuntimeSource = officialSourceRoot
  ? (() => {
    const file = path.join(officialSourceRoot, 'src', 'dino-patch03-continue-resume-details.js');
    return fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
  })()
  : (() => {
    try { return asar.extractFile(asarPath, 'src/dino-patch03-continue-resume-details.js').toString('utf8'); }
    catch { return ''; }
  })();
const adultCatalogCssSource = expectPatch02
  ? (officialSourceRoot
    ? fs.readFileSync(path.join(officialSourceRoot, 'src', 'adult-catalog.css'), 'utf8')
    : asar.extractFile(asarPath, 'src/adult-catalog.css').toString('utf8'))
  : '';
const supportsExpiredProxyHistoryMigration = appScriptSource.includes('function sanitizeExpiredProxyHistory');
const supportsDetailResumeChoice = appScriptSource.includes('function bindResumeActions')
  && appScriptSource.includes('detail-resume-choice');
const supportsPlaybackDiagnostics = appScriptSource.includes('function showPlayerFailure')
  && appScriptSource.includes('function recordPlayerFailure')
  && appScriptSource.includes('copyPlayerDiagnostics');
const supportsPatch02Metadata = appScriptSource.includes('function retryAdultCatalogMetadata')
  && appScriptSource.includes('metadataRetryQueue');
const supportsAdultCatalogSyncRefresh = appScriptSource.includes('adultCatalogLibraryMembershipChanged(state.library,library)')
  && appScriptSource.includes('else renderAdultCatalog();return;');
if (expectPatch02) assert.ok(supportsAdultCatalogSyncRefresh,
  'the generated Patch 02 ASAR includes both active-sync and view-reentry catalog refresh paths');
if (expectPatch02) assert.match(adultCatalogCssSource,
  /#adultCatalogView \.adult-catalog-manual-decisions\{\s*box-sizing:border-box;width:100%;/,
  'the generated Patch 02 ASAR includes the full-width manual decision manager layout');
const supportsLiveProgressFlush = (appScriptSource.includes('window.addEventListener(\'beforeunload\',flushPlaybackHistory)')
  && appScriptSource.includes('window.addEventListener(\'pagehide\',flushPlaybackHistory)'))
  || (rendererHtmlSource.includes('dino-patch03-continue-resume-details.js')
    && appScriptSource.includes('window.__dinoPatch03ContinueDetails?.bindSave')
    && continueResumeRuntimeSource.includes("video.addEventListener('seeked', flush)")
    && continueResumeRuntimeSource.includes("globalThis.addEventListener('pagehide', flush)"));
const expectsExpiredProxyHistoryMigration = expectPatch01 && !isPatchedOfficialProfile && supportsExpiredProxyHistoryMigration;
const channels = [...new Set([
  ...[...preloadSource.matchAll(/(?:ipcRenderer\.invoke|dinoSearchInvoke|cancelableSearchInvoke)\(\s*['"]([^'"]+)['"]/g)].map(match => match[1])
])];
assert.ok(channels.includes('provider:catalog'));
assert.ok(channels.includes('provider:detail'));
assert.ok(fs.existsSync(htmlPath));

const requestedTempRoot = process.env.LILAC_FUNCTIONAL_TEMP_ROOT;
const tempRoot = requestedTempRoot
  ? path.resolve(requestedTempRoot)
  : fs.mkdtempSync(path.join(os.tmpdir(), 'lilac-integrated-search-'));
const relativeTempRoot = path.relative(path.resolve(os.tmpdir()), tempRoot);
assert.ok(relativeTempRoot && !path.isAbsolute(relativeTempRoot) && relativeTempRoot !== '..' && !relativeTempRoot.startsWith(`..${path.sep}`),
  'the functional test root must stay inside the configured OS Temp directory');
fs.mkdirSync(tempRoot, { recursive: true });
if (!requestedTempRoot && process.env.LILAC_FUNCTIONAL_KEEP_TEMP !== '1') {
  process.on('exit', () => { try { fs.rmSync(tempRoot, { recursive: true, force: true }); } catch {} });
}
const runtimePaths = Object.fromEntries(['appData', 'userData', 'sessionData', 'temp', 'cache', 'logs', 'crashDumps']
  .map(name => [name, path.join(tempRoot, name)]));
const userData = runtimePaths.userData;
const sessionData = runtimePaths.sessionData;
const downloadsRoot = path.join(tempRoot, 'downloads');
for (const directory of [...Object.values(runtimePaths), downloadsRoot]) fs.mkdirSync(directory, { recursive: true });
assert.equal(fs.realpathSync.native(tempRoot).toLocaleLowerCase(), path.resolve(tempRoot).toLocaleLowerCase(),
  'the functional test root must not traverse a symlink or junction');

const videoPath = path.join(tempRoot, 'synthetic-episode.mp4');
const subtitlePath = path.join(tempRoot, 'synthetic-korean.vtt');
execFileSync(require('ffmpeg-static'), [
  '-hide_banner', '-loglevel', 'error', '-f', 'lavfi', '-i', 'color=c=0x3f80a8:s=320x180:r=24',
  '-t', '12', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', videoPath
], { stdio: 'pipe' });
fs.writeFileSync(subtitlePath, 'WEBVTT\n\n00:00:00.500 --> 00:00:04.000\n한국어 합성 자막 첫 문장\n\n00:00:04.500 --> 00:00:08.000\n한국어 합성 자막 두 번째 문장\n');
const videoUrl = pathToFileURL(videoPath).href;
const subtitleUrl = pathToFileURL(subtitlePath).href;

app.setPath('userData', userData);
app.setPath('appData', runtimePaths.appData);
app.setPath('sessionData', sessionData);
app.setPath('temp', runtimePaths.temp);
app.setPath('logs', runtimePaths.logs);
app.setPath('crashDumps', runtimePaths.crashDumps);
app.commandLine.removeSwitch('user-data-dir');
app.commandLine.appendSwitch('user-data-dir', userData);
app.commandLine.appendSwitch('disk-cache-dir', runtimePaths.cache);
app.commandLine.appendSwitch('crash-dumps-dir', runtimePaths.crashDumps);
app.disableHardwareAcceleration();

const captureRoot = process.env.LILAC_FUNCTIONAL_CAPTURE_ROOT
  ? path.resolve(process.env.LILAC_FUNCTIONAL_CAPTURE_ROOT)
  : null;
if (captureRoot) fs.mkdirSync(captureRoot, { recursive: true });

const blockedRequests = [];
const ipcCalls = [];
const searchCancelCalls = [];
const rendererErrors = [];
let copiedDiagnostics = '';
let titleVariantsResolved = false;
let titleVariantSearchStarted = false;
let delayedProviderSearchStarted = false;
let resolveDelayedProviderSearchStarted;
let resolveDelayedProviderSearchResults;
const delayedProviderSearchStartedPromise = new Promise(resolve => { resolveDelayedProviderSearchStarted = resolve; });
const delayedProviderSearchResults = new Promise(resolve => { resolveDelayedProviderSearchResults = resolve; });
let win;
process.on('uncaughtException', fail);
process.on('unhandledRejection', fail);

function fail(error) {
  console.error(`E2E_STAGE=${testStage}`);
  console.error(error?.stack || error);
  console.error(`Recent IPC: ${JSON.stringify(ipcCalls.slice(-20))}`);
  console.error(`Renderer errors: ${JSON.stringify(rendererErrors)}`);
  process.exitCode = 1;
  try { win?.destroy(); } catch {}
  app.exit(1);
}

const items = {
  reanime: {
    provider: 'reanime', id: 'ra-smoke', mal_id: 'reanime:ra-smoke', title: '통합 검색 테스트',
    title_english: 'Unified Search Test', anilistId: 100, malId: 900, year: 2026, type: 'TV'
  },
  animenosub: {
    provider: 'animenosub', id: 'as-smoke', mal_id: 'animenosub:as-smoke', title: '통합 검색 테스트',
    title_english: 'Unified Search Test', malId: 900, year: 2026, type: 'TV'
  },
  miruro: {
    provider: 'miruro', id: 'mi-smoke', mal_id: 'miruro:mi-smoke', title: '통합 검색 테스트',
    title_english: 'Unified Search Test', anilistId: 100, malId: 900, year: 2026, type: 'TV'
  },
  ohli24: {
    provider: 'ohli24', id: 'oh-smoke', mal_id: 'ohli24:oh-smoke', title: '별도 작품',
    title_english: 'Separate Work', anilistId: 200, year: 2025, type: 'TV'
  },
  linkkf: {
    provider: 'linkkf', id: 'lk-smoke', mal_id: 'linkkf:lk-smoke', title: '식별자 없는 작품',
    title_english: 'Unlinked Work', year: 2024, type: 'TV'
  }
};

function providerSearch(provider, query) {
  if (!String(query || '').trim()) return { data: [], total: 0, nextOffset: null, done: true };
  if (query === '해외 단독 검색') {
    const unrelated = provider === 'ohli24' ? {
      ...items.ohli24, title: '기본 검색 무관 결과', title_english: 'Unrelated Default Result'
    } : null;
    return { data: unrelated ? [unrelated] : [], total: unrelated ? 1 : 0, nextOffset: null, done: true };
  }
  if (query === 'English Variant') {
    const overseas = provider === 'miruro' ? {
      provider: 'miruro', id: 'mi-overseas-variant', mal_id: 'miruro:mi-overseas-variant',
      title: 'English Variant', title_english: 'English Variant', anilistId: 300,
      malId: 990, year: 2024, type: 'OVA'
    } : null;
    return { data: overseas ? [overseas] : [], total: overseas ? 1 : 0, nextOffset: null, done: true };
  }
  if (query === '경합 확인 테스트') {
    const raceItem = provider === 'reanime' ? { ...items.reanime, title: query, title_english: query } : null;
    return { data: raceItem ? [{ ...raceItem }] : [], total: raceItem ? 1 : 0, nextOffset: null, done: true };
  }
  const item = items[provider];
  return { data: item ? [{ ...item }] : [], total: item ? 1 : 0, nextOffset: null, done: true };
}

function linkkfSearch(query) {
  return String(query || '').trim() ? [{ ...items.linkkf }] : [];
}

function reanimeEpisodes() {
  return [1, 2].map(number => ({
    provider: 'reanime', id: `ra-smoke-episode-${number}`, animeId: items.reanime.id,
    name: String(number), number, title: `${number}화`,
    url: `https://reanime.to/watch/${items.reanime.id}?ep=${number}`, playable: true
  }));
}

async function fixture(channel, args) {
  const call = { channel, args };
  ipcCalls.push(call);
  switch (channel) {
    case 'anime:season':
    case 'anime:top': return { data: [] };
    case 'provider:schedule': {
      const weekdayNames = ['일', '월', '화', '수', '목', '금', '토'];
      const weekday = weekdayNames[Number(args[1])] || '알 수 없는';
      return {
        provider: args[0], native: false, timed: true, note: '격리 테스트 합성 방영 일정',
        items: [{
          title: `합성 ${weekday}요일 일정`, originalTitle: `Synthetic ${weekday} Schedule`,
          time: '19:00', episode: 2, genres: ['테스트']
        }]
      };
    }
    case 'downloads:list': return [];
    case 'downloads:root': return downloadsRoot;
    case 'provider:catalog':
      if (args[0] === 'reanime' && args[1] === '검색 전환 지연 테스트') {
        delayedProviderSearchStarted = true;
        resolveDelayedProviderSearchStarted();
        return delayedProviderSearchResults;
      }
      call.result = providerSearch(args[0], args[1]);
      return call.result;
    case 'provider:season': return { data: [], label: '모의 시즌' };
    case 'provider:quarter': return { items: [], label: '모의 분기' };
    case 'provider:airing':
    case 'provider:latest-episodes': return { data: [] };
    case 'provider:detail': return {
      data: { ...args[0], synopsis: '모의 상세 정보' },
      episodes: args[0]?.provider === 'reanime' ? reanimeEpisodes() : [], unavailable: false
    };
    case 'provider:resolve': return {
      url: videoUrl, subtitleUrl, subtitleLabel: 'Re:Anime 한국어 자막',
      subtitleTracks: [{ url: subtitleUrl, label: '한국어', language: 'ko', format: 'vtt' }],
      servers: [], referer: ''
    };
    case 'app:diagnostic-info': return { version: '0.5.9', platform: 'win32', arch: 'x64' };
    case 'clipboard:copy-text': copiedDiagnostics = String(args[0] || ''); return true;
    case 'subtitle-store:list':
    case 'jimaku:list':
    case 'oped:get': return [];
    case 'subtitle:find': return null;
    case 'linkkf:search': return linkkfSearch(args[0]);
    case 'catalog:search-korean': return args[1] !== '통합 검색 테스트' ? []
      : args[0] === 'reanime' ? [{ ...items.reanime }]
      : args[0] === 'animenosub' ? [{ ...items.animenosub }] : [];
    case 'titles:variant-evidence': return call.result = args[0] === '해외 단독 검색' ? {
      terms: ['English Variant'],
      evidence: [{ term: 'English Variant', kind: 'anilist', identity: {
        anilistId: 300, malId: 990, year: 2024, type: 'OVA', title_english: 'English Variant'
      } }]
    } : args[0] === '제목 변형 검색' ? {
      terms: ['Unified Search Test'],
      evidence: [{ term: 'Unified Search Test', kind: 'anilist', identity: {
        anilistId: 100, malId: 900, year: 2026, type: 'TV', title_english: 'Unified Search Test'
      } }]
    } : { terms: [], evidence: [] };
    case 'titles:variants':
      if (args[0] === '통합 검색 테스트') {
        titleVariantSearchStarted = true;
        await new Promise(resolve => setTimeout(resolve, 1000));
        titleVariantsResolved = true;
        return ['stale-only variant must never reach providers'];
      }
      return args[0] === '경합 확인 테스트' ? []
        : args[0] === '해외 단독 검색' ? ['English Variant'] : ['Unified Search Test'];
    case 'titles:resolve': return [];
    case 'catalog:index:state': return { sources: [], tmdb: false };
    case 'tmdb:get': return { key: '' };
    case 'gemini:get': return { localModels: [] };
    case 'subtitle-cache:usage': return { total: 0, removable: 0 };
    case 'update:state': return { status: 'disabled', current: 'smoke' };
    case 'catalog:activate': return { sources: [], tmdb: false };
    case 'device-sync:status': return { server: '', connected: false };
    case 'cover:data': return args[0] || '';
    case 'anime:overview': return { synopsis: '' };
    default: return undefined;
  }
}

async function waitFor(label, predicate, timeoutMs = 5000) {
  const deadline = Date.now() + timeoutMs;
  let last;
  while (Date.now() < deadline) {
    last = await predicate();
    if (last) return last;
    await new Promise(resolve => setTimeout(resolve, 30));
  }
  throw new Error(`Timed out waiting for ${label}`);
}

app.whenReady().then(async () => {
  testStage = 'window creation and renderer load';
  ipcMain.on('dino:search:cancel', (_event, channel, requestId) => {
    searchCancelCalls.push({ channel, requestId });
  });
  session.defaultSession.webRequest.onBeforeRequest((details, callback) => {
    if (/^(?:file:|data:|blob:)/i.test(details.url)) callback({ cancel: false });
    else { blockedRequests.push(details.url); callback({ cancel: true }); }
  });

  for (const channel of channels) ipcMain.handle(channel, (_event, ...args) => fixture(channel, args));

  const createWindow = () => {
    const mobileViewport = process.env.LILAC_FUNCTIONAL_VIEWPORT === 'mobile';
    const requestedWindowWidth = Number(process.env.LILAC_FUNCTIONAL_WINDOW_WIDTH);
    const mobileWindowWidth = Number.isInteger(requestedWindowWidth)
      && requestedWindowWidth >= 320 && requestedWindowWidth <= 500
      ? requestedWindowWidth
      : 430;
    const window = new BrowserWindow({
      show: process.env.LILAC_FUNCTIONAL_SHOW_WINDOW === '1',
      width: mobileViewport ? mobileWindowWidth : 1200,
      height: 900,
      webPreferences: {
        preload: preloadPath,
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
        backgroundThrottling: false
      }
    });
    window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    window.webContents.on('console-message', details => {
      if (details.level === 'error') {
        rendererErrors.push(`${details.message ?? 'Unspecified renderer error'} (${details.sourceId ?? 'unknown'}:${details.lineNumber ?? 'unknown'})`);
      }
    });
    window.webContents.on('render-process-gone', (_event, details) => fail(new Error(`Renderer exited: ${details.reason}`)));
    return window;
  };

  const saveCapture = async (name, revealSelector = null) => {
    if (!captureRoot) return null;
    if (revealSelector) {
      await win.webContents.executeJavaScript(`document.querySelector(${JSON.stringify(revealSelector)})?.scrollIntoView({ block: 'start', inline: 'nearest' })`);
    }
    await win.webContents.executeJavaScript(`(async () => {
      const activeView = document.querySelector('.view.active');
      const animations = activeView?.getAnimations({ subtree: true }) || [];
      await Promise.all(animations.map(animation => animation.finished.catch(() => {})));
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      await document.fonts?.ready;
    })()`);
    await new Promise(resolve => setTimeout(resolve, 350));
    const destination = path.join(captureRoot, name);
    const image = await win.webContents.capturePage();
    fs.writeFileSync(destination, image.toPNG(), { flag: 'wx' });
    return destination;
  };

  win = createWindow();
  await win.loadFile(htmlPath);

  await waitFor('initial app render', () => win.webContents.executeJavaScript('Boolean(window.lilac && document.querySelector("#searchButton"))'));
  if (process.env.LILAC_FUNCTIONAL_ONLY_OVERSEAS_VARIANT === '1') {
    testStage = 'focused Korean search with a trusted foreign-only title variant';
    await win.webContents.executeJavaScript(`(() => {
      state.contentSourceMode = 'integrated';
      state.source = 'reanime';
      localStorage.setItem('contentSource', 'integrated');
      localStorage.setItem('contentSourceProvider', 'reanime');
      doSearch('해외 단독 검색');
    })()`);
    const result = await waitFor('trusted overseas-only variant result', async () => {
      const state = await win.webContents.executeJavaScript(`({
        cards: [...document.querySelectorAll('#searchGrid .anime-card')].map(card => ({ id: card.dataset.id, text: card.textContent.trim() })),
        status: document.querySelector('#searchStatus')?.textContent || '',
        providers: [...document.querySelectorAll('#searchProviderFilters [data-provider]')].map(button => ({ provider: button.dataset.provider, text: button.textContent }))
      })`);
      return state.cards.length === 1
        && state.cards[0].id === 'miruro:mi-overseas-variant'
        && state.cards[0].text.includes('English Variant')
        && state.status.includes('1개 작품')
        && state.providers.some(entry => entry.provider === 'miruro' && entry.text.includes('1'))
        ? state : null;
    });
    assert.equal(result.cards[0].id, 'miruro:mi-overseas-variant',
      'the foreign-only provider result keeps its provider-qualified identity');
    assert.ok(ipcCalls.some(call => call.channel === 'provider:catalog'
      && call.args[0] === 'miruro' && call.args[1] === 'English Variant'),
    'the Korean query actually runs the trusted foreign title variant against the overseas provider');
    assert.ok(ipcCalls.some(call => call.channel === 'titles:variant-evidence'
      && call.args[0] === '해외 단독 검색'), 'the renderer requests trusted title identity evidence');
    assert.deepEqual(blockedRequests, [], `unexpected external request attempts were blocked: ${blockedRequests.join(', ')}`);
    assert.deepEqual(rendererErrors, [], `renderer console errors: ${rendererErrors.join('; ')}`);
    console.log('Focused overseas variant smoke passed: a Korean query retained one foreign-provider-only result with trusted AniList identity evidence; unrelated base results were filtered.');
    win.close();
    app.quit();
    return;
  }
  const isolatedSignalBridge = await win.webContents.executeJavaScript(`(async () => {
    try {
      const result = await window.lilac.providerCatalog('reanime', 'bridge probe', 0, '', {
        signal: new AbortController().signal
      });
      return { count: Array.isArray(result?.data) ? result.data.length : 0 };
    } catch (error) {
      return { name: error?.name || '', error: String(error?.message || error) };
    }
  })()`);
  assert.deepEqual(isolatedSignalBridge, { count: 1 }, 'the renderer AbortSignal crosses the preload boundary safely');
  assert.ok(ipcCalls.some(call => call.channel === 'provider:catalog' && call.args[1] === 'bridge probe'),
    'the cancelable search bridge reaches the provider IPC handler');
  for (const key of ['appData', 'userData', 'sessionData', 'temp', 'logs', 'crashDumps']) {
    assert.equal(fs.realpathSync.native(app.getPath(key)).toLocaleLowerCase(), fs.realpathSync.native(runtimePaths[key]).toLocaleLowerCase(),
      `Electron ${key} must use the isolated functional-test path`);
  }
  assert.equal(fs.realpathSync.native(app.commandLine.getSwitchValue('user-data-dir')).toLocaleLowerCase(),
    fs.realpathSync.native(userData).toLocaleLowerCase(), 'Chromium user-data-dir must use the isolated profile');
  assert.equal(fs.realpathSync.native(app.commandLine.getSwitchValue('disk-cache-dir')).toLocaleLowerCase(),
    fs.realpathSync.native(runtimePaths.cache).toLocaleLowerCase(), 'Chromium cache must use the isolated profile');
  const expiredEpisode = {
    provider: 'reanime', id: 'ra-smoke-episode-1', animeId: items.reanime.id,
    name: '1', number: 1, title: '1화', url: 'https://reanime.to/watch/ra-smoke?ep=1', playable: true
  };
  const migrationHistory = isPatchedOfficialProfile || !expectsExpiredProxyHistoryMigration
    ? [{
      key: 'miruro:synthetic-previous-episode',
      src: videoUrl,
      name: '기존 합성 재생 · 1화', subtitleTitle: '기존 합성 재생', progress: 41, updated: Date.now(),
      episode: {
        provider: 'miruro', id: 'mi-previous-episode', animeId: 'mi-previous-series',
        name: '1', number: 1, title: '1화', url: videoUrl, playable: true
      },
      anime: { provider: 'miruro', id: 'mi-previous-series', mal_id: 'miruro:synthetic-previous-series', title: '기존 합성 재생' }
    }]
    : [
      {
        key: 'reanime:https://reanime.to/watch/ra-smoke?ep=1',
        src: 'http://127.0.0.1:41001/__flix/expired-session-one/master.m3u8',
        name: '통합 검색 테스트 · 1화', subtitleTitle: '통합 검색 테스트', progress: 41, updated: Date.now(),
        episode: expiredEpisode, anime: { ...items.reanime }
      },
      {
        src: 'http://127.0.0.1:41002/__flix/expired-session-two/master.m3u8',
        name: '이전 직접 재생 · 1화', subtitleTitle: '이전 직접 재생', progress: 18, updated: Date.now() - 1000,
        episode: null
      }
    ];
  const syntheticLibrary = [{ provider: 'reanime', id: 'synthetic-favorite-01', mal_id: 'reanime:synthetic-favorite-01', title: '합성 즐겨찾기' }];
  const syntheticSeriesSubtitlePick = { 'reanime:100': { source: 'animenosub', at: 1760000000000 } };
  await win.webContents.executeJavaScript(`(() => {
    localStorage.setItem('theme', 'light');
    localStorage.setItem('contentSource', 'integrated');
    localStorage.setItem('contentSourceProvider', 'miruro');
    localStorage.setItem('defaultSpeed', '1.25');
    localStorage.setItem('subtitleSource', 'animenosub');
    localStorage.setItem('subtitleSize', '108');
    localStorage.setItem('subtitleSync', '125');
    localStorage.setItem('library', ${JSON.stringify(JSON.stringify(syntheticLibrary))});
    localStorage.setItem('seriesSubtitlePick', ${JSON.stringify(JSON.stringify(syntheticSeriesSubtitlePick))});
    localStorage.setItem('history', ${JSON.stringify(JSON.stringify(migrationHistory))});
    // Keep the live renderer state aligned with the synthetic profile. Reloading
    // pauses the initially empty video element, whose normal history flush would
    // otherwise overwrite the fixture before startup migration can read it.
    state.history = ${JSON.stringify(migrationHistory)};
  })()`);
  const seededHistoryBeforeMigration = await win.webContents.executeJavaScript(`({
    stored: JSON.parse(localStorage.getItem('history') || '[]'),
    live: state.history
  })`);
  assert.equal(seededHistoryBeforeMigration.stored.length, migrationHistory.length,
    'the synthetic history is stored before reload');
  assert.equal(seededHistoryBeforeMigration.live.length, migrationHistory.length,
    'the live renderer history matches the synthetic profile before unload handlers run');
  const legacyProfileBeforeMigration = await win.webContents.executeJavaScript(`({
    contentSource: localStorage.getItem('contentSource'),
    provider: localStorage.getItem('contentSourceProvider')
  })`);
  assert.equal(legacyProfileBeforeMigration.contentSource, 'integrated', 'reproduces the legacy Dino sentinel in the original setting key');
  assert.equal(legacyProfileBeforeMigration.provider, 'miruro');
  const migrationReload = new Promise(resolve => win.webContents.once('did-finish-load', resolve));
  win.webContents.reload();
  await migrationReload;
  const migratedHistoryLabel = expectsExpiredProxyHistoryMigration ? 'expired local proxy history migration' : 'valid synthetic watch history persistence';
  const migratedHistory = await waitFor(migratedHistoryLabel, async () => {
    const state = await win.webContents.executeJavaScript(`(() => {
      const entries = JSON.parse(localStorage.getItem('history') || '[]');
      return {
        entries,
        continueCards: document.querySelectorAll('#continueRail .continue-card').length
      };
    })()`);
    if (!expectsExpiredProxyHistoryMigration) {
      return state.entries.length === 1 && state.entries[0]?.src === videoUrl
        && state.entries[0]?.progress === 41 && state.continueCards === 1 ? state : null;
    }
    return state.entries.length === 2 && state.entries[0]?.src === '' && state.entries[1]?.src === ''
      && state.entries[1]?.key === 'expired-flix:expired-session-two' && state.continueCards === 1 ? state : null;
  }).catch(async error => {
    const diagnostic = await win.webContents.executeJavaScript(`(() => {
      return {
        stateHistory: state.history,
        filteredHistory: latestHistoryByAnime(state.history),
        continueSectionClass: document.querySelector('#continueSection')?.className,
        continueCardCount: document.querySelectorAll('#continueRail .continue-card').length,
        persistedHistory: JSON.parse(localStorage.getItem('history') || '[]')
      };
    })()`).catch(rendererError => ({ snapshotError: String(rendererError) }));
    throw new Error(`${error.message}; renderer errors: ${JSON.stringify(rendererErrors)}; renderer snapshot: ${JSON.stringify(diagnostic)}`);
  });
  if (!expectsExpiredProxyHistoryMigration) {
    assert.equal(migratedHistory.entries[0].episode.url, videoUrl,
      'valid synthetic playback metadata and its resume position survive startup');
  } else {
    assert.equal(migratedHistory.entries[0].episode.url, expiredEpisode.url,
      'watch metadata survives while the expired proxy address is removed');
    assert.equal(migratedHistory.entries[1].playbackSourceExpired, true,
      'legacy direct-play history remains in storage and records why it cannot resume');
  }
  assert.equal(migratedHistory.entries[0].progress, 41);
  assert.equal(migratedHistory.continueCards, 1,
    'the history without a playable source does not appear in continue watching');
  const seededProfile = await win.webContents.executeJavaScript(`({
    theme: localStorage.getItem('theme'),
    light: document.body.classList.contains('light'),
    contentSource: localStorage.getItem('contentSource'),
    provider: localStorage.getItem('contentSourceProvider'),
    dinoSearchMode: localStorage.getItem('lilacDinoPatch.searchMode'),
    speed: localStorage.getItem('defaultSpeed'),
    subtitleSource: localStorage.getItem('subtitleSource'),
    subtitleSize: localStorage.getItem('subtitleSize'),
    subtitleSync: localStorage.getItem('subtitleSync'),
    library: JSON.parse(localStorage.getItem('library') || '[]'),
    seriesSubtitlePick: JSON.parse(localStorage.getItem('seriesSubtitlePick') || '{}')
  })`);
  assert.equal(seededProfile.theme, 'light');
  assert.equal(seededProfile.light, true, 'the synthetic Light theme is applied by the official renderer');
  assert.equal(seededProfile.contentSource, usesSeparateDinoSearchMode ? 'miruro' : 'integrated',
    'the selected source profile preserves its declared content-source schema');
  assert.equal(seededProfile.provider, 'miruro');
  assert.equal(seededProfile.dinoSearchMode, usesSeparateDinoSearchMode ? 'integrated' : null);
  assert.equal(seededProfile.speed, '1.25');
  assert.equal(seededProfile.subtitleSource, 'animenosub');
  assert.equal(seededProfile.subtitleSize, '108');
  assert.equal(seededProfile.subtitleSync, '125');
  assert.deepEqual(seededProfile.library, syntheticLibrary);
  assert.deepEqual(seededProfile.seriesSubtitlePick, syntheticSeriesSubtitlePick);

  testStage = 'official weekly schedule tabs';
  await waitFor('initial official weekly schedule', () => win.webContents.executeJavaScript(`
    document.querySelector('#scheduleRail')?.getAttribute('aria-busy') === 'false'
      && document.querySelectorAll('#scheduleRail .schedule-show').length === 1
  `));
  const scheduleCallsBeforeWeekdayClicks = ipcCalls.filter(call => call.channel === 'provider:schedule').length;
  const weekdays = ['월', '화', '수', '목', '금', '토', '일'];
  for (let index = 0; index < weekdays.length; index++) {
    await win.webContents.executeJavaScript(`document.querySelectorAll('#scheduleTabs [role="tab"]')[${index}].click()`);
    const dayState = await waitFor(`${weekdays[index]}요일 schedule content`, () => win.webContents.executeJavaScript(`(() => {
      const tabs = [...document.querySelectorAll('#scheduleTabs [role="tab"]')];
      const selected = tabs.findIndex(button => button.getAttribute('aria-selected') === 'true');
      return {
        selected,
        busy: document.querySelector('#scheduleRail')?.getAttribute('aria-busy') || '',
        status: document.querySelector('#scheduleStatus')?.textContent || '',
        cards: [...document.querySelectorAll('#scheduleRail .schedule-show')].map(button => button.textContent.trim())
      };
    })()`).then(state => state.selected === index && state.busy === 'false' && state.cards.length === 1 ? state : null));
    assert.ok(dayState.status.includes(`${weekdays[index]}요일`));
    assert.ok(dayState.cards[0].includes(`합성 ${weekdays[index]}요일 일정`));
    if (index === 0) await saveCapture('official-v058-weekly-schedule-monday.png', '#scheduleSection');
  }
  assert.equal(ipcCalls.filter(call => call.channel === 'provider:schedule').length - scheduleCallsBeforeWeekdayClicks, 7,
    'the existing official weekly schedule requests each selected weekday through its provider contract');

  await saveCapture('official-v058-weekly-schedule-sunday.png', '#scheduleSection');

  if (!expectPatch01 && expectPatch02) {
    testStage = 'Patch 02 standalone detail classification UI';
    await win.webContents.executeJavaScript(`(() => {
      const item = ${JSON.stringify(items.reanime)};
      state.top = [item];
      rememberAnime(item);
      document.querySelector('#seeAllTop').click();
      document.querySelector('#searchGrid .anime-card').click();
    })()`);
    await waitFor('Patch 02 standalone classification detail', () => win.webContents.executeJavaScript(
      'Boolean(document.querySelector("#detailContent [data-adult-classification-panel]"))'
    ));
    const initialClassification = await win.webContents.executeJavaScript(`(() => {
      const panel = document.querySelector('#detailContent [data-adult-classification-panel]');
      const buttons = [...panel.querySelectorAll('[data-adult-classification-action]')];
      return {
        state: panel.dataset.classificationState,
        action: panel.dataset.manualAction,
        pressed: buttons.filter(button => button.getAttribute('aria-pressed') === 'true').map(button => button.dataset.adultClassificationAction),
        minHeights: buttons.map(button => parseFloat(getComputedStyle(button).minHeight)),
        fits: panel.scrollWidth <= panel.clientWidth
      };
    })()`);
    assert.equal(initialClassification.action, 'auto');
    assert.deepEqual(initialClassification.pressed, ['auto']);
    assert.equal(initialClassification.fits, true);
    if (process.env.LILAC_FUNCTIONAL_EXPECT_PATCH_UI === '1') {
      assert.ok(initialClassification.minHeights.every(height => height >= 44),
        `Patch 02 standalone detail actions have accessible targets (${initialClassification.minHeights.join(', ')}px)`);
    }
    await win.webContents.executeJavaScript("document.querySelector('#detailContent [data-adult-classification-action=\"exclude\"]').click()");
    const excluded = await win.webContents.executeJavaScript(`(() => {
      const panel = document.querySelector('#detailContent [data-adult-classification-panel]');
      return { action: panel.dataset.manualAction, state: panel.dataset.classificationState,
        saved: document.querySelector('[data-adult-classification-save]')?.textContent || '' };
    })()`);
    assert.deepEqual(excluded, { action: 'exclude', state: 'NOT_HENTAI', saved: '저장됨 · 이 작품에만 적용' });
    await win.webContents.executeJavaScript("document.querySelector('#detailContent [data-adult-classification-action=\"auto\"]').click()");
    const automaticAgain = await win.webContents.executeJavaScript(`(() => ({
      action: document.querySelector('#detailContent [data-adult-classification-panel]')?.dataset.manualAction,
      state: document.querySelector('#detailContent [data-adult-classification-panel]')?.dataset.classificationState,
      pressed: [...document.querySelectorAll('#detailContent [data-adult-classification-action]')]
        .filter(button => button.getAttribute('aria-pressed') === 'true').map(button => button.dataset.adultClassificationAction)
    }))()`);
    assert.deepEqual(automaticAgain, { action: 'auto', state: initialClassification.state, pressed: ['auto'] });
    if (captureRoot) await saveCapture('patched-v058-detail-classification-controls.png', '#detailContent [data-adult-classification-panel]');

    testStage = 'Patch 02 standalone catalogue UI';
    await win.webContents.executeJavaScript(`(() => {
      const dialog = document.querySelector('#detailDialog');
      if (dialog?.open) dialog.querySelector('.dialog-close')?.click();
    })()`);
    const standaloneCatalogUi = await win.webContents.executeJavaScript(`(() => {
      const rows = [
        { ...${JSON.stringify(items.reanime)}, title: '합성 자동 분류 예시', adultCatalogManual: false, score: 8.7 },
        { ...${JSON.stringify(items.miruro)}, title: '합성 직접 지정 예시', adultCatalogManual: true, score: 7.9 },
        { ...${JSON.stringify(items.ohli24)}, title: '합성 확인 대기 예시', adultCatalogManual: false, score: 7.2 }
      ];
      adultCatalog.items = new Map(rows.map(item => [String(item.provider) + ':' + String(item.id), item]));
      adultCatalog.started = true; adultCatalog.done = false; adultCatalog.loading = false; adultCatalog.error = false;
      adultCatalog.metadataUnavailable = false; adultCatalog.metadataRetrying = false;
      adultCatalog.metadataRetryTotal = 1; adultCatalog.metadataRetryCompleted = 0;
      adultCatalog.metadataRetryItems = new Map([['synthetic-retry', rows[0]]]);
      adultCatalog.metadataDiagnostics = []; adultCatalog.metadataRetryDiagnostics = [];
      document.querySelector('#adultCatalogSearch').value = '';
      document.querySelector('#adultCatalogSort').value = 'title';
      renderAdultCatalog(); switchView('adultCatalog');
      const actions = [...document.querySelectorAll('#adultCatalogMore,#adultCatalogMetadataRetry')]
        .filter(button => !button.classList.contains('hidden'));
      return { cards: document.querySelectorAll('#adultCatalogGrid .anime-card').length,
        manualItems: [...adultCatalog.items.values()].map(item => ({
          title: item.title, manual: Boolean(item.adultCatalogManual)
        })),
        manualBadges: [...document.querySelectorAll('#adultCatalogGrid .adult-catalog-manual-badge')]
          .map(badge => ({ text: badge.textContent.trim(), visible: badge.getBoundingClientRect().height > 0
            && getComputedStyle(badge).visibility === 'visible' })),
        retryVisible: !document.querySelector('#adultCatalogMetadataRetry').classList.contains('hidden'),
        state: document.querySelector('#adultCatalogStatus').dataset.state,
        filterHeight: parseFloat(getComputedStyle(document.querySelector('#adultCatalogSearch')).minHeight),
        actionHeights: actions.map(button => parseFloat(getComputedStyle(button).minHeight)),
        viewport: document.documentElement.clientWidth, page: document.documentElement.scrollWidth };
    })()`);
    assert.equal(standaloneCatalogUi.cards, 3);
    if (expectManualCatalogBadge) assert.deepEqual(standaloneCatalogUi.manualBadges, [{ text: '직접 지정', visible: true }],
      `a manually included work is visibly distinguished in the Adult Catalog card list: ${JSON.stringify(standaloneCatalogUi)}`);
    assert.equal(standaloneCatalogUi.retryVisible, true);
    const manualDecisionUi = await win.webContents.executeJavaScript(`(() => {
      const include = { provider: 'reanime', id: 'synthetic-manual-include', mal_id: 'reanime:synthetic-manual-include',
        title: '합성 직접 지정 작품', title_native: '手動指定作品', title_english: 'Synthetic Manual Include', year: 2024, type: 'TV' };
      const exclude = { provider: 'reanime', id: 'synthetic-manual-exclude', mal_id: 'reanime:synthetic-manual-exclude',
        title: '합성 직접 제외 작품', title_native: '手動除外作品', title_english: 'Synthetic Manual Exclude', year: 2023, type: 'OVA' };
      writeAdultCatalogOverride(store, include.mal_id, 'include', include);
      writeAdultCatalogOverride(store, exclude.mal_id, 'exclude', exclude);
      renderAdultCatalog();
      const manager = document.querySelector('#adultCatalogManualDecisions');
      manager.open = true;
      const rows = [...document.querySelectorAll('#adultCatalogManualDecisionList .adult-catalog-manual-row')];
      return { rows: rows.map(row => ({ key: row.dataset.workKey, text: row.textContent.trim(),
          state: row.querySelector('.adult-catalog-manual-state')?.textContent || '',
          restoreHeight: parseFloat(getComputedStyle(row.querySelector('.adult-catalog-manual-restore')).minHeight) })),
        count: document.querySelector('#adultCatalogManualDecisionCount')?.textContent || '',
        settingsKey: 'dinoAdultCatalogOverrides', viewport: document.documentElement.clientWidth,
        documentWidth: document.documentElement.scrollWidth,
        managerWidth: manager.getBoundingClientRect().width,
        filterWidth: document.querySelector('#adultCatalogView > .catalog-filter-fields')?.getBoundingClientRect().width || 0 };
    })()`);
    assert.equal(manualDecisionUi.rows.length, 2, 'the Adult Catalog manager lists both manual includes and exclusions');
    assert.deepEqual(manualDecisionUi.rows.map(row => row.state).sort(), ['직접 제외', '직접 지정']);
    assert.ok(manualDecisionUi.rows.every(row => row.restoreHeight >= 44),
      `manual decision restore actions retain accessible targets: ${JSON.stringify(manualDecisionUi)}`);
    assert.ok(manualDecisionUi.documentWidth <= manualDecisionUi.viewport,
      `manual decision manager has no document-level horizontal overflow: ${JSON.stringify(manualDecisionUi)}`);
    assert.ok(manualDecisionUi.filterWidth > 0 && Math.abs(manualDecisionUi.managerWidth - manualDecisionUi.filterWidth) <= 1,
      `manual decisions and catalog search controls share the same content width: ${JSON.stringify(manualDecisionUi)}`);
    if (captureRoot) await saveCapture('patched-v058-adult-catalog-manual-decisions-synthetic-fixture.png', '#adultCatalogManualDecisions');
    const exclusionRestored = await win.webContents.executeJavaScript(`(() => {
      const row = document.querySelector('#adultCatalogManualDecisionList [data-work-key="reanime:synthetic-manual-exclude"]');
      row?.querySelector('.adult-catalog-manual-restore')?.click();
      const stored = JSON.parse(localStorage.getItem('dinoAdultCatalogOverrides') || '{"version":1,"entries":[]}');
      return { remaining: stored.entries.map(entry => entry.workKey), count: document.querySelector('#adultCatalogManualDecisionCount')?.textContent || '',
        status: document.querySelector('#adultCatalogManualDecisionStatus')?.textContent || '' };
    })()`);
    assert.deepEqual(exclusionRestored.remaining, ['reanime:synthetic-manual-include'],
      'restoring one exclusion removes only its own saved decision');
    assert.ok(exclusionRestored.status.includes('자동 분류로 복원했습니다'));
    await win.webContents.executeJavaScript(`document.querySelector('#adultCatalogManualDecisionList [data-work-key="reanime:synthetic-manual-include"] .adult-catalog-manual-restore')?.click()`);
    assert.equal(await win.webContents.executeJavaScript(`JSON.parse(localStorage.getItem('dinoAdultCatalogOverrides') || '{"version":1,"entries":[]}').entries.length`), 0,
      'automatic restore clears only the last manual decision');
    const standaloneCatalogReentry = await win.webContents.executeJavaScript(`(() => {
      const priorLibrary = state.library;
      const item = adultCatalog.items.values().next().value;
      const workKey = adultCatalogIdentity(item)?.workKey || String(item?.mal_id ?? item?.id ?? '');
      const card = [...document.querySelectorAll('#adultCatalogGrid .adult-catalog-card')]
        .find(candidate => candidate.dataset.adultCatalogWorkKey === workKey);
      const beforeSaved = Boolean(card?.querySelector('.heart')?.classList.contains('saved'));
      switchView('search');
      state.library = [{ ...item }, ...priorLibrary.filter(entry => entry.mal_id !== item.mal_id)];
      switchView('adultCatalog');
      const refreshed = [...document.querySelectorAll('#adultCatalogGrid .adult-catalog-card')]
        .find(candidate => candidate.dataset.adultCatalogWorkKey === workKey);
      const afterSaved = Boolean(refreshed?.querySelector('.heart')?.classList.contains('saved'));
      state.library = priorLibrary;
      switchView('search');
      switchView('adultCatalog');
      return { available: Boolean(item && card), beforeSaved, afterSaved };
    })()`);
    assert.equal(standaloneCatalogReentry.available, true, 'the standalone catalog card is available for a return navigation');
    assert.equal(standaloneCatalogReentry.beforeSaved, false, 'the fixture starts without a saved library entry');
    assert.equal(standaloneCatalogReentry.afterSaved, true,
      'returning to the standalone catalog refreshes saved state after an off-screen library change');
    console.log(`ADULT_CATALOG_REENTRY_REFRESH=VERIFIED ${JSON.stringify(standaloneCatalogReentry)}`);
    if (captureRoot) {
      await saveCapture('patched-v058-adult-catalog-synthetic-fixture.png');
      const retryQueueVisible = await win.webContents.executeJavaScript(`(() => {
        const queue = document.querySelector('#adultCatalogRetryQueue');
        if (!queue || queue.classList.contains('hidden')) return false;
        queue.open = true;
        return true;
      })()`);
      if (retryQueueVisible) {
        await saveCapture('patched-v058-adult-catalog-retry-queue-synthetic-fixture.png');
        await win.webContents.executeJavaScript("document.querySelector('#adultCatalogRetryQueue').open = false");
      }
    }
    const focusWindowRequested = process.env.LILAC_FUNCTIONAL_SHOW_WINDOW === '1';
    if (focusWindowRequested) { win.show(); win.focus(); win.webContents.focus(); await new Promise(resolve => setTimeout(resolve, 100)); }
    const focusWindowAvailable = focusWindowRequested && win.isVisible() && win.isFocused();
    const standaloneCatalogFocus = await win.webContents.executeJavaScript(`(() => {
      const grid = document.querySelector('#adultCatalogGrid');
      const original = grid.querySelector('.anime-card');
      const workKey = original?.dataset.adultCatalogWorkKey || '';
      const action = original?.querySelector('.heart');
      if (!original || !workKey || !action) return { available: false };
      const priorLibrary = state.library;
      action.focus();
      const focusBefore = document.activeElement === action;
      const focusTargetBefore = { hasFocus: document.hasFocus(), tagName: action.tagName, tabIndex: action.tabIndex,
        disabled: action.disabled, connected: action.isConnected,
        activeTag: document.activeElement?.tagName || '', activeId: document.activeElement?.id || '',
        rect: (() => { const box = action.getBoundingClientRect(); return { width: box.width, height: box.height }; })(),
        display: getComputedStyle(action).display, visibility: getComputedStyle(action).visibility };
      const libraryItem = { ...adultCatalog.items.get(workKey) };
      state.library = [...state.library.filter(item => item.mal_id !== libraryItem.mal_id), libraryItem];
      adultCatalog.renderRevision++;
      renderAdultCatalog();
      const replacement = [...grid.children].find(card => card.dataset.adultCatalogWorkKey === workKey);
      const result = { available: true, replaced: replacement !== original,
        focusTransferred: document.activeElement === replacement?.querySelector('.heart'), workKey,
        focusBefore, focusTargetBefore,
        replacementWorkKey: replacement?.dataset.adultCatalogWorkKey || '',
        activeTag: document.activeElement?.tagName || '', activeClass: document.activeElement?.className || '',
        activeLabel: document.activeElement?.getAttribute('aria-label') || '' };
      state.library = priorLibrary;
      adultCatalog.renderRevision++;
      renderAdultCatalog();
      return result;
    })()`);
    assert.equal(standaloneCatalogFocus.available, true, 'the packaged catalogue card exposes a stable focus identity');
    assert.equal(standaloneCatalogFocus.replaced, true, 'a changed saved state refreshes the card');
    if (focusWindowAvailable) {
      assert.equal(standaloneCatalogFocus.focusBefore, true,
        `the visible Electron window accepts focus on the catalogue card action: ${JSON.stringify(standaloneCatalogFocus)}`);
      assert.equal(standaloneCatalogFocus.focusTransferred, true,
        `a library-state card replacement keeps keyboard focus on that work action: ${JSON.stringify(standaloneCatalogFocus)}`);
      console.log(`ADULT_CARD_FOCUS_TRANSFER=VERIFIED ${JSON.stringify(standaloneCatalogFocus)}`);
    } else console.log('ADULT_CARD_FOCUS_TRANSFER=NOT_TESTED; the isolated Electron window did not own native focus.');
    if (process.env.LILAC_FUNCTIONAL_EXPECT_PATCH_UI === '1') {
      assert.ok(standaloneCatalogUi.filterHeight >= 44);
      assert.ok(standaloneCatalogUi.actionHeights.every(height => height >= 44));
      if (process.env.LILAC_FUNCTIONAL_VIEWPORT === 'mobile') {
        assert.ok(standaloneCatalogUi.viewport <= 500);
        assert.ok(standaloneCatalogUi.page <= standaloneCatalogUi.viewport + 1);
      }
    }
    const standaloneSettingsLayouts = [];
    for (const [width, height, label] of [[430, 420, 'small'], [680, 420, 'compact'], [1200, 900, 'large']]) {
      win.setSize(width, height);
      await new Promise(resolve => setTimeout(resolve, 100));
      await win.webContents.executeJavaScript(`(() => {
        document.querySelector('[data-view="home"]')?.click();
        const nav = document.querySelector('#settingsView .settings-nav');
        if (nav) nav.scrollLeft = 0;
        window.showSettingsPane('dino');
        document.querySelector('[data-view="settings"]')?.click();
      })()`);
      await new Promise(resolve => setTimeout(resolve, 100));
      const layout = await win.webContents.executeJavaScript(`(() => {
        const nav = document.querySelector('#settingsView .settings-nav');
        const tab = document.querySelector('#dinoPatchSettingsTab');
        const pane = document.querySelector('#dinoPatchSettings');
        const navBounds = nav.getBoundingClientRect(), tabBounds = tab.getBoundingClientRect();
        const innerLeft = navBounds.left + nav.clientLeft, innerRight = innerLeft + nav.clientWidth;
        return { viewport: document.documentElement.clientWidth, documentWidth: document.documentElement.scrollWidth,
          navClientWidth: nav.clientWidth, navScrollWidth: nav.scrollWidth, navScrollLeft: nav.scrollLeft,
          selected: tab.getAttribute('aria-selected') === 'true', paneVisible: !pane.hidden,
          selectedTabVisible: tabBounds.left >= innerLeft - 1 && tabBounds.right <= innerRight + 1,
          paneRect: (() => { const rect = pane.getBoundingClientRect(); return { left: rect.left, top: rect.top, width: rect.width, height: rect.height }; })(),
          paneTextLength: pane.textContent.trim().length,
          paneDisplay: getComputedStyle(pane).display,
          paneVisibility: getComputedStyle(pane).visibility,
          paneOpacity: getComputedStyle(pane).opacity,
          navHeight: nav.getBoundingClientRect().height,
          shortestTabHeight: Math.min(...[...nav.querySelectorAll('button')].map(button => button.getBoundingClientRect().height)) };
      })()`);
      assert.equal(layout.selected, true, `${label} Patch 02 window keeps the DinoPatch tab selected`);
      assert.equal(layout.paneVisible, true, `${label} Patch 02 window displays the DinoPatch settings pane`);
      assert.ok(layout.selectedTabVisible,
        `${label} Patch 02 settings keeps the selected category visible: ${JSON.stringify(layout)}`);
      assert.ok(layout.documentWidth <= layout.viewport, `${label} Patch 02 settings has no document-level overflow`);
      if (expectSettings44pxTargets) assert.ok(layout.shortestTabHeight >= 43.5,
        `${label} Patch 02 settings rail keeps 44px tab targets (${layout.shortestTabHeight}px)`);
      if (width <= 680) {
        assert.ok(layout.navScrollWidth > layout.navClientWidth, `${label} Patch 02 categories stay reachable in the rail`);
      }
      if (captureRoot) await saveCapture(`dinopatch-settings-${label}-${width}x${height}.png`, '#dinoPatchSettings');
      standaloneSettingsLayouts.push({ label, ...layout });
    }
    console.log(`PATCH02_DINO_SETTINGS_LAYOUTS=${JSON.stringify(standaloneSettingsLayouts)}`);
    assert.deepEqual(blockedRequests, []);
    assert.deepEqual(rendererErrors, []);
    console.log('Patch 02 standalone smoke passed: detail classification controls, manual exclusion and return to automatic mode, 3 synthetic adult-catalog rows and retry affordance.');
    console.log(`Renderer errors: ${rendererErrors.length}; blocked external request attempts: ${blockedRequests.length}; Electron paths isolated under ${tempRoot}.`);
    if (captureRoot) console.log(`Functional GUI captures: ${captureRoot}`);
    win.destroy();
    app.quit();
    return;
  }

  testStage = 'integrated search autocomplete';
  const autocomplete = await win.webContents.executeJavaScript(`(() => {
    const item = ${JSON.stringify(items.reanime)};
    state.top = [item];
    rememberAnime(item);
    const input = document.querySelector('#pageSearch');
    input.value = '통합 검색';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    const option = document.querySelector('#dinoPageSearchSuggestions [role="option"]');
    return {
      role: input.getAttribute('role'),
      expanded: input.getAttribute('aria-expanded'),
      controls: input.getAttribute('aria-controls'),
      optionRole: option?.getAttribute('role') || '',
      optionText: option?.textContent.trim() || '',
      query: option?.dataset.searchQuery || '',
      minHeight: option ? parseFloat(getComputedStyle(option).minHeight) : 0
    };
  })()`);
  assert.equal(autocomplete.role, 'combobox');
  assert.equal(autocomplete.expanded, 'true');
  assert.equal(autocomplete.controls, 'dinoPageSearchSuggestions');
  assert.equal(autocomplete.optionRole, 'option');
  assert.equal(autocomplete.query, '통합 검색 테스트');
  assert.ok(autocomplete.optionText.includes('통합 검색 테스트'));
  assert.ok(autocomplete.minHeight >= 44, `search suggestion touch target is at least 44px (${autocomplete.minHeight}px)`);
  await win.webContents.executeJavaScript(`(() => {
    const input = document.querySelector('#pageSearch');
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }));
    if (!input.getAttribute('aria-activedescendant')) throw new Error('ArrowDown did not focus a search suggestion');
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
  })()`);
  const storedSuggestionSearches = await win.webContents.executeJavaScript("store.get('lilacDinoPatch.recentSearches')");
  assert.equal(storedSuggestionSearches[0], '통합 검색 테스트', 'keyboard-selected suggestions persist as local recent searches');

  testStage = 'integrated search race';
  const integratedProviderRequestStart = ipcCalls.length;

  await waitFor('delayed title-variant lookup start', () => titleVariantSearchStarted && !titleVariantsResolved)
    .catch(async error => {
      const searchState = await win.webContents.executeJavaScript(`({
        mode: state.contentSourceMode,
        source: state.source,
        input: document.querySelector('#pageSearch')?.value,
        status: document.querySelector('#searchStatus')?.textContent,
        cards: document.querySelectorAll('#searchGrid .anime-card').length
      })`).catch(rendererError => ({ error: String(rendererError) }));
      throw new Error(`${error.message}; renderer search: ${JSON.stringify(searchState)}; IPC: ${JSON.stringify(ipcCalls.map(call => call.channel))}`);
    });
  const pendingVariantSearch = await win.webContents.executeJavaScript(`({
    cards: document.querySelectorAll('#searchGrid .anime-card').length,
    status: document.querySelector('#searchStatus')?.textContent || ''
  })`);
  assert.equal(pendingVariantSearch.cards, 0, 'the integrated-search renderer waits for title variants before applying a partial result set');
  assert.ok(pendingVariantSearch.status.includes('검색 중'));
  const staleVariantSearchesBefore = ipcCalls.filter(call => call.channel === 'provider:catalog'
    && call.args[1] === 'stale-only variant must never reach providers').length;
  await win.webContents.executeJavaScript(`(() => {
    const input = document.querySelector('#pageSearch');
    input.value = '경합 확인 테스트';
    document.querySelector('#searchButton').click();
  })()`);
  await waitFor('superseded title-variant cancellation IPC', () =>
    searchCancelCalls.find(call => call.channel === 'titles:variants'));
  assert.ok(searchCancelCalls.some(call => call.channel === 'titles:variants'
    && /^dino-search-v1-/.test(call.requestId)),
  'starting a replacement query cancels the outstanding title-variant IPC request');
  const replacementSearch = await waitFor('replacement results without title variants', async () => {
    const state = await win.webContents.executeJavaScript(`({
      cards: document.querySelectorAll('#searchGrid .anime-card').length,
      status: document.querySelector('#searchStatus')?.textContent || ''
    })`);
    return state.cards === 1 && state.status.includes('경합 확인 테스트') ? state : null;
  }).catch(async error => {
    const searchState = await win.webContents.executeJavaScript(`({
      mode: state.contentSourceMode,
      source: state.source,
      status: document.querySelector('#searchStatus')?.textContent,
      cards: [...document.querySelectorAll('#searchGrid .anime-card')].map(card => card.textContent.trim())
    })`).catch(rendererError => ({ error: String(rendererError) }));
    throw new Error(`${error.message}; renderer search: ${JSON.stringify(searchState)}; recent IPC: ${JSON.stringify(ipcCalls.slice(-20))}`);
  });
  assert.ok(replacementSearch.status.includes('경합 확인 테스트'));
  await waitFor('stale title variants completion', () => titleVariantsResolved);
  await new Promise(resolve => setTimeout(resolve, 50));
  const afterStaleResponse = await win.webContents.executeJavaScript(`({
    cards: document.querySelectorAll('#searchGrid .anime-card').length,
    status: document.querySelector('#searchStatus')?.textContent || ''
  })`);
  assert.equal(afterStaleResponse.cards, 1,
    'only the Re:Anime exact Korean fixture is eligible until a trusted foreign-title fallback returns');
  assert.ok(afterStaleResponse.status.includes('경합 확인 테스트'), 'a late previous search cannot replace the current query');
  assert.equal(ipcCalls.filter(call => call.channel === 'provider:catalog'
    && call.args[1] === 'stale-only variant must never reach providers').length, staleVariantSearchesBefore,
    'the stale title variant is never sent to providers after the search was superseded');

  await win.webContents.executeJavaScript(`(() => {
    state.top = ${JSON.stringify([items.ohli24])};
    const input = document.querySelector('#pageSearch');
    input.value = '검색 전환 지연 테스트';
    document.querySelector('#searchButton').click();
  })()`);
  await waitFor('delayed provider search request', () => delayedProviderSearchStarted);
  await win.webContents.executeJavaScript("document.querySelector('#seeAllTop').click()");
  await waitFor('search navigation cancellation IPC', () =>
    searchCancelCalls.find(call => call.channel === 'provider:catalog'));
  assert.ok(searchCancelCalls.some(call => call.channel === 'provider:catalog'
    && /^dino-search-v1-/.test(call.requestId)),
  'leaving the search view cancels an in-flight provider catalog IPC request');
  const homeListBeforeLateSearch = await win.webContents.executeJavaScript(`({
    ids: [...document.querySelectorAll('#searchGrid .anime-card')].map(card => card.dataset.id),
    status: document.querySelector('#searchStatus')?.textContent || ''
  })`);
  assert.deepEqual(homeListBeforeLateSearch, {
    ids: [items.ohli24.mal_id], status: '인기 애니메이션 1개 · 인기순'
  });
  resolveDelayedProviderSearchResults({ data: [{
    ...items.reanime, mal_id: 'reanime:late-search-result', title: '늦게 도착한 검색 결과', title_english: 'Late Search Result'
  }] });
  await new Promise(resolve => setTimeout(resolve, 50));
  const homeListAfterLateSearch = await win.webContents.executeJavaScript(`({
    ids: [...document.querySelectorAll('#searchGrid .anime-card')].map(card => card.dataset.id),
    status: document.querySelector('#searchStatus')?.textContent || ''
  })`);
  assert.deepEqual(homeListAfterLateSearch, homeListBeforeLateSearch,
    'a late search result must not replace the home discovery list currently shown in the search view');

  await win.webContents.executeJavaScript(`(() => {
    const input = document.querySelector('#pageSearch');
    input.value = '제목 변형 검색';
    document.querySelector('#searchButton').click();
  })()`);
  const mergedVariantResults = await waitFor('merged variant results', async () => {
    const state = await win.webContents.executeJavaScript(`({
      cards: document.querySelectorAll('#searchGrid .anime-card').length,
      status: document.querySelector('#searchStatus')?.textContent || '',
      providers: [...document.querySelectorAll('#searchProviderFilters [data-provider]')].map(button => button.dataset.provider),
      groups: window.__dinoPatch03Bridge?.getSearchSnapshot?.()
        || (typeof currentSearchGroups !== 'undefined' ? currentSearchGroups : [])
    })`);
    const grouped = state.groups.find(group => group.sourceItems.length === 3
      && group.sourceItems.some(item => item.provider === 'reanime')
      && group.sourceItems.some(item => item.provider === 'miruro')
      && group.sourceItems.some(item => item.provider === 'animenosub'));
    return state.cards === 1 && state.status.includes('제목 변형 검색') && state.providers.length === 4 && grouped ? state : null;
  }).catch(async error => {
    const searchState = await win.webContents.executeJavaScript(`({
      query: document.querySelector('#pageSearch')?.value,
      status: document.querySelector('#searchStatus')?.textContent,
      cards: [...document.querySelectorAll('#searchGrid .anime-card')].map(card => ({ id: card.dataset.id, text: card.textContent.trim() })),
      providers: [...document.querySelectorAll('#searchProviderFilters [data-provider]')].map(button => ({ provider: button.dataset.provider, state: button.dataset.state, text: button.textContent })),
      groups: typeof currentSearchGroups !== 'undefined' ? currentSearchGroups.map(group => ({ key: group.groupKey, match: group.searchMatchKind, sources: group.sourceItems.map(item => ({ provider: item.provider, id: item.id, title: item.title, malId: item.malId, anilistId: item.anilistId })) })) : []
    })`).catch(rendererError => ({ error: String(rendererError) }));
    throw new Error(`${error.message}; renderer: ${JSON.stringify(searchState)}; recent IPC: ${JSON.stringify(ipcCalls.slice(-30))}`);
  });
  assert.equal(mergedVariantResults.groups.length, 1,
    'three approved suppliers for one identity remain a single grouped result');
  const integratedCatalogProviders = [...new Set(ipcCalls.slice(integratedProviderRequestStart)
    .filter(call => call.channel === 'provider:catalog').map(call => call.args[0]))].sort();
  assert.deepEqual(integratedCatalogProviders, ['animenosub', 'miruro', 'reanime'],
    'integrated queries and title variants only request the three approved providers');
  const groupedProviderUi = await win.webContents.executeJavaScript(`(() => {
    const group = window.__dinoPatch03Bridge?.getSearchSnapshot?.()
      ?.find(item => item.sourceItems.length === 3);
    if (!group) return { groupFound: false };
    const sourceIds = new Set(group.sourceItems.map(item => item.sourceId));
    const card = [...document.querySelectorAll('#searchGrid .anime-card')]
      .find(item => sourceIds.has(item.dataset.id));
    return {
      groupFound: true,
      cardFound: Boolean(card),
      labels: [...(card?.querySelectorAll('.integrated-card-source') || [])].map(item => item.textContent),
      accessibleName: card?.getAttribute('aria-label') || ''
    };
  })()`);
  assert.equal(groupedProviderUi.groupFound, true, 'the fixture contains one result linked across all three integrated providers');
  assert.equal(groupedProviderUi.cardFound, true, 'the grouped source identity maps to its rendered card');
  assert.deepEqual([...groupedProviderUi.labels].sort(), ['RE:Anime', 'Miruro', 'Animenosub'].sort(),
    'the card exposes every available integrated provider before opening details regardless of selected-source sort order');
  for (const provider of groupedProviderUi.labels) {
    assert.ok(groupedProviderUi.accessibleName.includes(provider), `${provider} is included in the card accessible name`);
  }
  if (process.env.LILAC_FUNCTIONAL_EXPECT_PATCH_UI === '1') {
    const searchUi = await win.webContents.executeJavaScript(`(() => {
      const chip = document.querySelector('#searchProviderFilters .search-provider-chip');
      const status = document.querySelector('#searchStatus');
      return {
        chipMinHeight: parseFloat(getComputedStyle(chip).minHeight),
        statusText: status.textContent,
        statusVisible: getComputedStyle(status).display !== 'none' && getComputedStyle(status).visibility !== 'hidden',
        statusBorderLeftWidth: parseFloat(getComputedStyle(status).borderLeftWidth),
        cards: document.querySelectorAll('#searchGrid .anime-card').length
      };
    })()`);
    assert.ok(searchUi.chipMinHeight >= 40, `supplier filter target is at least 40px (${searchUi.chipMinHeight}px)`);
    assert.ok(searchUi.statusText.includes('제목 변형 검색'), 'the current query remains visible in the search status');
    assert.ok(searchUi.statusVisible, 'the search status remains visible in the patched renderer');
    assert.equal(searchUi.statusBorderLeftWidth, 3);
    assert.equal(searchUi.cards, 1);
  }
  await saveCapture('patched-v058-integrated-search-grouped-results.png', '#searchGrid .anime-card');

  testStage = 'detail source picker: Miruro filter click';
  await win.webContents.executeJavaScript(`document.querySelector('#searchProviderFilters [data-provider="miruro"]').click()`);
  testStage = 'detail source picker: wait for provider-filtered result';
  const miruroView = await waitFor('Miruro provider filter', async () => win.webContents.executeJavaScript(`({
    cards: document.querySelectorAll('#searchGrid .anime-card').length,
    pressed: document.querySelector('#searchProviderFilters [data-provider="miruro"]')?.getAttribute('aria-pressed')
  })`));
  assert.deepEqual(miruroView, { cards: 1, pressed: 'true' });

  testStage = 'detail source picker: open selected result';
  const selectedResultId = await win.webContents.executeJavaScript("document.querySelector('#searchGrid .anime-card')?.dataset.id || ''");
  assert.ok(selectedResultId, 'the filtered integrated-search result has a stable detail identifier');
  await win.webContents.executeJavaScript(`(() => {
    const card = [...document.querySelectorAll('#searchGrid .anime-card')]
      .find(candidate => candidate.dataset.id === ${JSON.stringify(selectedResultId)});
    if (!card) throw new Error('the filtered integrated-search card disappeared before detail activation');
    card.click();
  })()`);
  testStage = 'detail source picker: wait for detail sources';
  await waitFor('detail source picker', () => win.webContents.executeJavaScript('Boolean(document.querySelector("#detailContent [data-provider-source]"))'))
    .catch(async error => {
      const detail = await win.webContents.executeJavaScript(`({
        open: document.querySelector('#detailDialog')?.open || false,
        content: document.querySelector('#detailContent')?.textContent?.trim() || '',
        sourceButtons: [...document.querySelectorAll('#detailContent [data-provider-source]')].map(button => ({id:button.dataset.providerSource,pressed:button.getAttribute('aria-pressed')})),
        panel: Boolean(document.querySelector('#detailContent [data-adult-classification-panel]')),
        bridge: window.__dinoPatch03Bridge?.getSearchSnapshot?.() || []
      })`).catch(rendererError => ({ snapshotError: String(rendererError) }));
      await saveCapture('official-v058-detail-failure.png');
      const detailCalls = ipcCalls.filter(call => call.channel === 'provider:detail');
      throw new Error(`${error.message}; detail=${JSON.stringify(detail)}; provider-detail-calls=${JSON.stringify(detailCalls)}; renderer-errors=${JSON.stringify(rendererErrors)}`);
    });
  const initialSelection = await win.webContents.executeJavaScript(`({
    count: document.querySelectorAll('#detailContent [data-provider-source]').length,
    selected: document.querySelector('#detailContent [data-provider-source][aria-pressed="true"]')?.dataset.providerSource || ''
  })`);
  assert.equal(initialSelection.count, 3);
  assert.equal(initialSelection.selected, items.miruro.mal_id, 'details initially follow the active Miruro result filter');
  await saveCapture('patched-v058-official-detail-provider-picker.png');
  const hasClassificationPanel = await win.webContents.executeJavaScript(
    'Boolean(document.querySelector("#detailContent [data-adult-classification-panel]"))'
  );
  assert.equal(supportsPatch02Metadata, expectPatch02,
    'Patch 02 retry metadata bridge matches the selected patch composition');
  if (expectPatch02) assert.equal(hasClassificationPanel, true,
    'Patch 02 composition retains its work detail classification panel');
  if (expectPatch02 && process.env.LILAC_FUNCTIONAL_EXPECT_PATCH_UI === '1') {
    const classificationUi = await win.webContents.executeJavaScript(`(() => {
      const panel = document.querySelector('#detailContent [data-adult-classification-panel]');
      const buttons = [...panel.querySelectorAll('[data-adult-classification-action]')];
      return {
        state: panel.dataset.classificationState,
        manualAction: panel.dataset.manualAction,
        buttonMinHeights: buttons.map(button => parseFloat(getComputedStyle(button).minHeight)),
        pressedCount: buttons.filter(button => button.getAttribute('aria-pressed') === 'true').length,
        panelFits: panel.scrollWidth <= panel.clientWidth,
        panelWidth: { client: panel.clientWidth, scroll: panel.scrollWidth },
        children: [...panel.children].map(child => ({
          className: child.className,
          client: child.clientWidth,
          scroll: child.scrollWidth,
          width: Math.round(child.getBoundingClientRect().width * 100) / 100,
          minWidth: getComputedStyle(child).minWidth,
          text: child.textContent.trim().slice(0, 100)
        }))
      };
    })()`);
    assert.ok(classificationUi.buttonMinHeights.length === 3 && classificationUi.buttonMinHeights.every(height => height >= 44),
      `classification controls have accessible targets (${classificationUi.buttonMinHeights.join(', ')}px)`);
    assert.equal(classificationUi.pressedCount, 1);
    assert.equal(classificationUi.panelFits, true,
      `classification panel fits the viewport: ${JSON.stringify(classificationUi)}`);
  }
  if (hasClassificationPanel) await saveCapture('patched-v058-detail-classification-controls.png', '#detailContent [data-adult-classification-panel]');

  await win.webContents.executeJavaScript(`document.querySelector('#detailContent [data-provider-source="${items.reanime.mal_id}"]').click()`);
  await waitFor('selected Re:Anime detail refresh', async () => {
    const selected = await win.webContents.executeJavaScript(`
      document.querySelector('#detailContent [data-provider-source="${items.reanime.mal_id}"]')?.getAttribute('aria-pressed') === 'true'
    `);
    const requestedDetail = ipcCalls.some(call => call.channel === 'provider:detail' && call.args[0]?.provider === 'reanime');
    return selected && requestedDetail ? true : null;
  });
  await waitFor('Re:Anime episode list', () => win.webContents.executeJavaScript('Boolean(document.querySelector("#detailContent .episode-btn"))'));
  await saveCapture('patched-v058-official-detail-reanime-episodes.png');
  await win.webContents.executeJavaScript('document.querySelector("#detailContent .episode-btn").click()');

  testStage = 'local MP4 and VTT playback';
  let lastPlaybackState = null;
  const firstPlayback = await waitFor('local MP4 and Korean track metadata', async () => {
    lastPlaybackState = await win.webContents.executeJavaScript(`(() => {
      const video = document.querySelector('#video'), track = video?.querySelector('track');
      return {
        readyState: video?.readyState, duration: video?.duration, currentSrc: video?.currentSrc,
        videoError: video?.error ? { code: video.error.code, message: video.error.message } : null,
        subtitleState: document.querySelector('#subtitleState')?.textContent || '',
        trackCount: video?.textTracks?.length || 0, trackReadyState: track?.readyState,
        language: track?.srclang, mode: track?.track?.mode
      };
    })()`);
    return lastPlaybackState.readyState >= 1 && lastPlaybackState.duration >= 11.9 && lastPlaybackState.trackReadyState === 2
      ? { duration: lastPlaybackState.duration, language: lastPlaybackState.language, mode: lastPlaybackState.mode }
      : null;
  }, 8000).catch(error => {
    const resolved = ipcCalls.filter(call => call.channel === 'provider:resolve').length;
    throw new Error(`${error.message}; media=${JSON.stringify(lastPlaybackState)}; providerResolve calls=${resolved}; blocked requests=${blockedRequests.length}; renderer errors=${rendererErrors.join(' | ')}`);
  });
  assert.equal(firstPlayback.language, 'ko');
  assert.equal(firstPlayback.mode, 'showing');
  await saveCapture('patched-v058-local-mp4-korean-vtt-player.png');

  await win.webContents.executeJavaScript(`(async () => {
    const video = document.querySelector('#video');
    video.pause();
    const seeked = new Promise(resolve => video.addEventListener('seeked', resolve, { once: true }));
    video.currentTime = 1.2;
    await Promise.race([seeked, new Promise(resolve => setTimeout(resolve, 1000))]);
  })()`);
  const firstCue = await waitFor('first active Korean subtitle cue', () => win.webContents.executeJavaScript(`(() => {
    const video = document.querySelector('#video');
    if (!video) return null;
    video.pause();
    if (video.currentTime < 0.5 || video.currentTime > 3.9) { video.currentTime = 1.2; return null; }
    const cue = video.textTracks?.[0]?.activeCues?.[0]?.text || '';
    return cue.includes('첫 문장') ? cue : null;
  })()`));
  assert.ok(firstCue.includes('첫 문장'));
  await saveCapture('patched-v058-local-mp4-korean-vtt-active-cue.png');

  await win.webContents.executeJavaScript(`(async () => {
    const video = document.querySelector('#video');
    const seeked = new Promise(resolve => video.addEventListener('seeked', resolve, { once: true }));
    video.currentTime = 3.25;
    await Promise.race([seeked, new Promise(resolve => setTimeout(resolve, 1000))]);
    video.dispatchEvent(new Event('timeupdate'));
    video.pause();
    video.dispatchEvent(new Event('pause'));
  })()`);
  const savedProgress = await win.webContents.executeJavaScript(`(() => {
    const history = JSON.parse(localStorage.getItem('history') || '[]');
    const item = history.find(entry => entry.episode?.provider === 'reanime');
    return item ? { progress: item.progress, number: item.episode.number } : null;
  })()`);
  assert.ok(savedProgress, 'playing an episode writes its watch history');
  assert.equal(savedProgress.number, 1);
  assert.ok(savedProgress.progress >= 24 && savedProgress.progress <= 29, `saved resume progress is near 27% (${savedProgress.progress}%)`);

  testStage = 'continue card resume and history persistence';
  const reloaded = new Promise(resolve => win.webContents.once('did-finish-load', resolve));
  win.webContents.reload();
  await reloaded;
  const expectedProgressText = `${savedProgress.progress}%`;
  const continueCard = await waitFor('continue card restored after page reload', () => win.webContents.executeJavaScript(`(() => {
    const card = document.querySelector('#continueRail .continue-card');
    return card?.textContent?.includes('EP.1') && card.textContent.includes(${JSON.stringify(expectedProgressText)}) ? card.textContent : null;
  })()`));
  assert.ok(continueCard.includes('EP.1'));
  const resolveCountBeforeContinue = ipcCalls.filter(call => call.channel === 'provider:resolve').length;
  await win.webContents.executeJavaScript('document.querySelector("#continueRail .continue-card").click()');
  const resumedPlayback = await waitFor('continued local MP4 restored near saved position', () => win.webContents.executeJavaScript(`(() => {
    const video = document.querySelector('#video'), track = video?.querySelector('track');
    const cue = video?.textTracks?.[0]?.activeCues?.[0]?.text || '';
    return video?.readyState >= 1 && video.duration >= 11.9 && video.currentTime >= 2.6
      && track?.track?.mode === 'showing' && cue.includes('한국어 합성 자막')
      ? { currentTime: video.currentTime, language: track.srclang, mode: track.track.mode, cue }
      : null;
  })()`), 8000);
  assert.ok(ipcCalls.filter(call => call.channel === 'provider:resolve').length > resolveCountBeforeContinue,
    'continue card resolves the saved episode again');
  assert.ok(resumedPlayback.currentTime <= 4, `resumed position is near 3.25s (${resumedPlayback.currentTime}s)`);
  assert.equal(resumedPlayback.language, 'ko');
  assert.equal(resumedPlayback.mode, 'showing');
  assert.ok(ipcCalls.some(call => call.channel === 'provider:detail' && call.args[0]?.provider === 'reanime'));
  assert.ok(ipcCalls.some(call => call.channel === 'provider:detail' && call.args[0]?.provider === 'miruro'));

  let detailResumedPlayback = null;
  if (supportsDetailResumeChoice) {
    testStage = 'packaged detail resume-choice UI';
    await win.webContents.executeJavaScript(`(async () => {
      const video = document.querySelector('#video');
      const seeked = new Promise(resolve => video.addEventListener('seeked', resolve, { once: true }));
      video.currentTime = 11.5;
      await Promise.race([seeked, new Promise(resolve => setTimeout(resolve, 1000))]);
      video.pause();
      const history = JSON.parse(localStorage.getItem('history') || '[]');
      const episode = history.find(entry => entry.episode?.provider === 'reanime' && Number(entry.episode?.number) === 1);
      if (!episode) throw new Error('The saved Re:Anime episode is missing before the detail resume check');
      episode.progress = 96;
      localStorage.setItem('history', JSON.stringify(history));
      const inMemoryEpisode = state.history.find(entry => entry.episode?.provider === 'reanime' && Number(entry.episode?.number) === 1);
      if (!inMemoryEpisode) throw new Error('The in-memory Re:Anime episode is missing before the detail resume check');
      inMemoryEpisode.progress = 96;
    })()`);
    const detailReloaded = new Promise(resolve => win.webContents.once('did-finish-load', resolve));
    win.webContents.reload();
    await detailReloaded;
    await win.webContents.executeJavaScript(`(() => {
      window.rememberAnime(${JSON.stringify(items.reanime)});
      window.openDetail(${JSON.stringify(items.reanime.mal_id)});
    })()`);
    const detailResumeChoice = await waitFor('detail screen resume choice at 96 percent', () => win.webContents.executeJavaScript(`(() => {
      const primary = document.querySelector('#detailContent .detail-play');
      const alternate = document.querySelector('#detailContent .detail-resume-choice');
      return primary && alternate && !alternate.classList.contains('hidden')
        ? { primary: primary.textContent.trim(), alternate: alternate.textContent.trim() }
        : null;
    })()`)).catch(async error => {
      const detailState = await win.webContents.executeJavaScript(`(() => ({
        open: document.querySelector('#detailDialog')?.open || false,
        content: document.querySelector('#detailContent')?.textContent?.trim() || '',
        play: document.querySelector('#detailContent .detail-play')?.textContent?.trim() || '',
        alternateClass: document.querySelector('#detailContent .detail-resume-choice')?.className || '',
        history: JSON.parse(localStorage.getItem('history') || '[]').map(item => ({ progress: item.progress, episode: item.episode, anime: item.anime })),
        liveHistory: state.history.map(item => ({ progress: item.progress, episode: item.episode, anime: item.anime })),
        known: knownAnime.get(${JSON.stringify(items.reanime.mal_id)}) || null,
        resumeProbe: typeof resumeEpisode === 'function' && typeof knownAnime.get(${JSON.stringify(items.reanime.mal_id)}) === 'object'
          ? resumeEpisode(knownAnime.get(${JSON.stringify(items.reanime.mal_id)}), [{ provider: 'reanime', id: 'ra-smoke-episode-1', animeId: 'ra-smoke', name: '1', number: 1, url: 'https://reanime.to/watch/ra-smoke?ep=1', playable: true }])
          : null
      }))()`).catch(rendererError => ({ snapshotError: String(rendererError) }));
      throw new Error(`${error.message}; detail resume state: ${JSON.stringify(detailState)}; provider detail calls: ${JSON.stringify(ipcCalls.filter(call => call.channel === 'provider:detail').slice(-4))}; renderer errors: ${JSON.stringify(rendererErrors)}`);
    });
    assert.match(detailResumeChoice.primary, /1화 처음부터/);
    assert.match(detailResumeChoice.alternate, /1화 이어보기/);
    await win.webContents.executeJavaScript(`(() => {
      const video = document.querySelector('#video');
      video.addEventListener('seeked', () => video.pause(), { once: true });
      document.querySelector('#detailContent .detail-resume-choice').click();
    })()`);
    detailResumedPlayback = await waitFor('detail resume choice restores saved position', () => win.webContents.executeJavaScript(`(() => {
      const video = document.querySelector('#video');
      if (video?.duration >= 11.9 && video.currentTime >= 11.3) {
        video.pause();
        return { currentTime: video.currentTime, duration: video.duration };
      }
      return null;
    })()`), 8000);
    assert.ok(detailResumedPlayback.currentTime < detailResumedPlayback.duration,
      'the explicit detail choice resumes before the episode ends');
  }

  if (supportsPlaybackDiagnostics) {
    testStage = 'privacy-filtered playback diagnostics';
    await win.webContents.executeJavaScript(`(() => {
      window.showPlayerFailure('합성 재생 실패', {
        stage: 'hls-playback', mediaType: 'hls', errorCategory: 'networkError',
        message: 'PRIVATE_DIAGNOSTIC_DETAIL_SHOULD_NOT_COPY',
        url: 'https://private.example.test/secret.m3u8?token=synthetic-secret'
      });
      for (let index = 0; index < 6; index++) {
        window.recordPlayerFailure({
          stage: 'hls-playback', mediaType: 'hls', errorCategory: 'networkError',
          message: 'PRIVATE_DIAGNOSTIC_DETAIL_SHOULD_NOT_COPY'
        });
      }
      document.querySelector('#copyPlayerDiagnostics').click();
    })()`);
    await waitFor('diagnostic copy confirmation', async () => {
      const status = await win.webContents.executeJavaScript('document.querySelector("#playerDiagnosticStatus")?.textContent || ""');
      return copiedDiagnostics && status.includes('오류 정보가 복사됐어요') ? true : null;
    });
    assert.match(copiedDiagnostics, /버전: 0\.5\.9/);
    assert.match(copiedDiagnostics, /운영체제: win32 x64/);
    assert.equal((copiedDiagnostics.match(/공급원=reanime/g) || []).length, 5,
      'the user-invoked report contains no more than the latest five failures');
    assert.doesNotMatch(copiedDiagnostics, /PRIVATE_DIAGNOSTIC_DETAIL_SHOULD_NOT_COPY|private\.example\.test|secret\.m3u8|synthetic-secret/i,
      'arbitrary error text and full media URLs are excluded from the copied report');
  }

  testStage = 'pagehide progress flush before window close';
  const closeTime = await win.webContents.executeJavaScript(`(async () => {
    const video = document.querySelector('#video');
    const seeked = new Promise(resolve => video.addEventListener('seeked', resolve, { once: true }));
    video.currentTime = 6.25;
    await Promise.race([seeked, new Promise(resolve => setTimeout(resolve, 1000))]);
    const windowCloseCurrentTime = video.currentTime;
    const continueRuntimeAvailable = typeof window.__dinoPatch03ContinueDetails?.bindSave === 'function';
    const continueSaveBound = video.dataset.dinoContinueSaveBound === 'true';
    if (${JSON.stringify(supportsLiveProgressFlush)} && (!continueRuntimeAvailable || !continueSaveBound)) {
      throw new Error('Patch 03 resume flush integration missing (runtime=' + continueRuntimeAvailable + ', bound=' + continueSaveBound + ')');
    }
    let liveSaveCalls = 0;
    const originalSaveHistorySoon = saveHistorySoon;
    saveHistorySoon = function (...args) { liveSaveCalls++; return originalSaveHistorySoon.apply(this, args); };
    if (${JSON.stringify(isPatchedOfficialProfile)}) {
      video.dispatchEvent(new Event('timeupdate'));
      video.pause();
      video.dispatchEvent(new Event('pause'));
    } else {
      const history = JSON.parse(localStorage.getItem('history') || '[]');
      const episode = history.find(entry => entry.episode?.provider === 'reanime' && Number(entry.episode?.number) === 1);
      if (!episode) throw new Error('The current Re:Anime episode is missing before the window-close check');
      episode.progress = 96;
      localStorage.setItem('history', JSON.stringify(history));
      const inMemoryEpisode = state.history.find(entry => entry.episode?.provider === 'reanime' && Number(entry.episode?.number) === 1);
      if (!inMemoryEpisode) throw new Error('The in-memory Re:Anime episode is missing before the window-close check');
      inMemoryEpisode.progress = 96;
      if (${JSON.stringify(supportsLiveProgressFlush)}) {
        video.currentTime = 5.75;
        window.dispatchEvent(new Event('pagehide'));
      }
    }
    return { currentTime: windowCloseCurrentTime, flushedTime: video.currentTime, duration: video.duration, flushedProgress: Math.round(video.currentTime / video.duration * 100), liveSaveCalls };
  })()`);
  assert.ok(Math.abs(closeTime.currentTime - 6.25) < 0.05,
    `the test seek resolves near 6.25 seconds (${closeTime.currentTime}s)`);
  assert.equal(closeTime.duration, 12);
  const windowClosed = new Promise(resolve => win.once('closed', resolve));
  win.close();
  await windowClosed;
  win = createWindow();
  await win.loadFile(htmlPath);
  await waitFor('application reload after window close', () => win.webContents.executeJavaScript(
    'Boolean(window.lilac && document.querySelector("#searchButton"))'
  ));
  const closeResumedProgress = await win.webContents.executeJavaScript(`(() => {
    const history = JSON.parse(localStorage.getItem('history') || '[]');
    return history.find(entry => entry.episode?.provider === 'reanime' && Number(entry.episode?.number) === 1)?.progress ?? null;
  })()`);
  if (isPatchedOfficialProfile) {
    assert.ok(closeResumedProgress >= 50 && closeResumedProgress <= 54,
      `the target persists the most recent timeupdate near 52% (${closeResumedProgress}%)`);
  } else if (supportsLiveProgressFlush) {
    assert.ok(closeTime.liveSaveCalls > 0,
      `the selected pagehide handler invokes the history persistence path (${closeTime.liveSaveCalls} calls)`);
    assert.equal(closeResumedProgress, closeTime.flushedProgress,
      'the selected Patch 03 pagehide handler flushes the changed live position before the Electron window closes');
  } else {
    console.log(`LIVE_PROGRESS_PAGEHIDE=NOT_TESTED; target ASAR has no detected live-position flush handler (stored value after close: ${closeResumedProgress}%).`);
  }
  const persistedProfileAfterFlow = await win.webContents.executeJavaScript(`({
    theme: localStorage.getItem('theme'),
    contentSource: localStorage.getItem('contentSource'),
    provider: localStorage.getItem('contentSourceProvider'),
    dinoSearchMode: localStorage.getItem('lilacDinoPatch.searchMode'),
    speed: localStorage.getItem('defaultSpeed'),
    subtitleSource: localStorage.getItem('subtitleSource'),
    subtitleSize: localStorage.getItem('subtitleSize'),
    subtitleSync: localStorage.getItem('subtitleSync'),
    library: JSON.parse(localStorage.getItem('library') || '[]'),
    seriesSubtitlePick: JSON.parse(localStorage.getItem('seriesSubtitlePick') || '{}')
  })`);
  assert.equal(persistedProfileAfterFlow.theme, 'light');
  assert.equal(persistedProfileAfterFlow.contentSource, usesSeparateDinoSearchMode ? 'miruro' : 'integrated');
  assert.equal(persistedProfileAfterFlow.provider, 'miruro');
  assert.equal(persistedProfileAfterFlow.dinoSearchMode, usesSeparateDinoSearchMode ? 'integrated' : null);
  assert.equal(persistedProfileAfterFlow.speed, '1.25');
  assert.equal(persistedProfileAfterFlow.subtitleSource, 'animenosub');
  assert.equal(persistedProfileAfterFlow.subtitleSize, '108');
  assert.equal(persistedProfileAfterFlow.subtitleSync, '125');
  assert.deepEqual(persistedProfileAfterFlow.library, syntheticLibrary);
  assert.deepEqual(persistedProfileAfterFlow.seriesSubtitlePick, syntheticSeriesSubtitlePick);

  if (expectPatch01) {
    testStage = 'Korean query with trusted overseas-only title variant';
    await win.webContents.executeJavaScript(`(() => {
      switchView('search');
      const input = document.querySelector('#pageSearch');
      input.value = '해외 단독 검색';
      document.querySelector('#searchButton').click();
    })()`);
    const overseasOnlyResults = await waitFor('trusted overseas-only variant result', async () => {
      const state = await win.webContents.executeJavaScript(`({
        cards: [...document.querySelectorAll('#searchGrid .anime-card')].map(card => ({ id: card.dataset.id, text: card.textContent.trim() })),
        status: document.querySelector('#searchStatus')?.textContent || '',
        providers: [...document.querySelectorAll('#searchProviderFilters [data-provider]')].map(button => ({ provider: button.dataset.provider, text: button.textContent }))
      })`);
      return state.cards.length === 1
        && state.cards[0].id === 'miruro:mi-overseas-variant'
        && state.cards[0].text.includes('English Variant')
        && state.status.includes('1개 작품')
        && state.providers.some(entry => entry.provider === 'miruro' && entry.text.includes('1'))
        ? state : null;
    }).catch(async error => {
      const state = await win.webContents.executeJavaScript(`({
        query: document.querySelector('#pageSearch')?.value,
        status: document.querySelector('#searchStatus')?.textContent,
        cards: [...document.querySelectorAll('#searchGrid .anime-card')].map(card => ({id:card.dataset.id,text:card.textContent.trim()})),
        providers: [...document.querySelectorAll('#searchProviderFilters [data-provider]')].map(button => ({provider:button.dataset.provider,text:button.textContent}))
      })`);
      throw new Error(`${error.message}; overseas variant renderer state: ${JSON.stringify(state)}; recent IPC: ${JSON.stringify(ipcCalls.slice(-20))}`);
    });
    assert.equal(overseasOnlyResults.cards[0].id, 'miruro:mi-overseas-variant',
      'the foreign-only provider result keeps its provider-qualified identity');
    assert.ok(ipcCalls.some(call => call.channel === 'provider:catalog'
      && call.args[0] === 'miruro' && call.args[1] === 'English Variant'),
    'the Korean query actually runs the trusted foreign title variant against the overseas provider');
    assert.ok(ipcCalls.some(call => call.channel === 'titles:variant-evidence'
      && call.args[0] === '해외 단독 검색'), 'the renderer requests trusted title identity evidence');
  }

  if (expectPatch02 && (captureRoot || process.env.LILAC_FUNCTIONAL_EXPECT_PATCH_UI === '1')) {
    await win.webContents.executeJavaScript(`(() => {
      const dialog = document.querySelector('#detailDialog');
      if (dialog?.open) dialog.querySelector('.dialog-close')?.click();
    })()`);
    const syntheticCatalogItems = [
      { ...items.reanime, title: '합성 자동 분류 예시', title_english: 'Synthetic automatic example', adultCatalogManual: false, score: 8.7 },
      { ...items.miruro, title: '합성 직접 지정 예시', title_english: 'Synthetic manual example', adultCatalogManual: true, score: 7.9 },
      { ...items.ohli24, title: '합성 확인 대기 예시', title_english: 'Synthetic review example', adultCatalogManual: false, score: 7.2 }
    ];
    const catalogUi = await win.webContents.executeJavaScript(`(() => {
      const rows = ${JSON.stringify(syntheticCatalogItems)};
      adultCatalog.items = new Map(rows.map(item => [String(item.provider) + ':' + String(item.id), item]));
      adultCatalog.started = true;
      adultCatalog.done = false;
      adultCatalog.loading = false;
      adultCatalog.error = false;
      adultCatalog.metadataUnavailable = false;
      adultCatalog.metadataRetrying = false;
      adultCatalog.metadataRetryTotal = 1;
      adultCatalog.metadataRetryCompleted = 0;
      adultCatalog.metadataRetryItems = new Map([['synthetic-retry', rows[0]]]);
      adultCatalog.metadataDiagnostics = [];
      adultCatalog.metadataRetryDiagnostics = [];
      document.querySelector('#adultCatalogSearch').value = '';
      document.querySelector('#adultCatalogSort').value = 'title';
      renderAdultCatalog();
      switchView('adultCatalog');
      return {
        cards: document.querySelectorAll('#adultCatalogGrid .anime-card').length,
        manualBadges: [...document.querySelectorAll('#adultCatalogGrid .adult-catalog-manual-badge')]
          .map(badge => ({ text: badge.textContent.trim(), visible: badge.getBoundingClientRect().height > 0
            && getComputedStyle(badge).visibility === 'visible' })),
        state: document.querySelector('#adultCatalogStatus').dataset.state,
        pending: document.querySelector('#adultCatalogMetadataRetry').classList.contains('hidden') === false,
        progressHidden: document.querySelector('#adultCatalogProgress')?.classList.contains('hidden') ?? true,
        viewportWidth: document.documentElement.clientWidth,
        pageWidth: document.documentElement.scrollWidth,
        filterHeight: parseFloat(getComputedStyle(document.querySelector('#adultCatalogSearch')).minHeight),
        actionHeights: [...document.querySelectorAll('#adultCatalogMore,#adultCatalogMetadataRetry')]
          .filter(button => !button.classList.contains('hidden'))
          .map(button => parseFloat(getComputedStyle(button).minHeight))
      };
    })()`);
    assert.equal(catalogUi.cards, 3, 'the isolated Patch 02 UI fixture renders all synthetic catalog items');
    if (expectManualCatalogBadge) assert.deepEqual(catalogUi.manualBadges, [{ text: '직접 지정', visible: true }],
      'a manually included work is visibly distinguished in the Adult Catalog card list');
    assert.equal(catalogUi.pending, true, 'the isolated Patch 02 UI shows the explicit metadata retry action');
    const catalogReentry = await win.webContents.executeJavaScript(`(() => {
      const priorLibrary = state.library;
      const item = adultCatalog.items.values().next().value;
      const card = [...document.querySelectorAll('#adultCatalogGrid .adult-catalog-card')]
        .find(candidate => candidate.dataset.adultCatalogWorkKey === (adultCatalogIdentity(item)?.workKey || String(item?.mal_id ?? item?.id ?? '')));
      const beforeSaved = Boolean(card?.querySelector('.heart')?.classList.contains('saved'));
      switchView('search');
      state.library = [{ ...item }, ...priorLibrary.filter(entry => entry.mal_id !== item.mal_id)];
      switchView('adultCatalog');
      const refreshed = [...document.querySelectorAll('#adultCatalogGrid .adult-catalog-card')]
        .find(candidate => candidate.dataset.adultCatalogWorkKey === (adultCatalogIdentity(item)?.workKey || String(item?.mal_id ?? item?.id ?? '')));
      const afterSaved = Boolean(refreshed?.querySelector('.heart')?.classList.contains('saved'));
      state.library = priorLibrary;
      switchView('search');
      switchView('adultCatalog');
      return { available: Boolean(item && card), beforeSaved, afterSaved };
    })()`);
    assert.equal(catalogReentry.available, true, 'the catalog card can be revisited through the packaged renderer');
    assert.equal(catalogReentry.beforeSaved, false, 'the fixture begins with an unsaved catalog item');
    assert.equal(catalogReentry.afterSaved, true,
      're-entering the initialized catalog refreshes saved state after the library changes off-screen');
    console.log(`ADULT_CATALOG_REENTRY_REFRESH=VERIFIED ${JSON.stringify(catalogReentry)}`);
    if (captureRoot) {
      await saveCapture('patched-v058-adult-catalog-synthetic-fixture.png');
      const retryQueueVisible = await win.webContents.executeJavaScript(`(() => {
        const queue = document.querySelector('#adultCatalogRetryQueue');
        if (!queue || queue.classList.contains('hidden')) return false;
        queue.open = true;
        return true;
      })()`);
      if (retryQueueVisible) {
        await saveCapture('patched-v058-adult-catalog-retry-queue-synthetic-fixture.png');
        await win.webContents.executeJavaScript("document.querySelector('#adultCatalogRetryQueue').open = false");
      }
    }
    const focusWindowRequested = process.env.LILAC_FUNCTIONAL_SHOW_WINDOW === '1';
    if (focusWindowRequested) { win.show(); win.focus(); win.webContents.focus(); await new Promise(resolve => setTimeout(resolve, 100)); }
    const focusWindowAvailable = focusWindowRequested && win.isVisible() && win.isFocused();
    const catalogFocus = await win.webContents.executeJavaScript(`(() => {
      const grid = document.querySelector('#adultCatalogGrid');
      const original = grid.querySelector('.anime-card');
      const workKey = original?.dataset.adultCatalogWorkKey || '';
      const action = original?.querySelector('.heart');
      if (!original || !workKey || !action) return { available: false };
      const priorLibrary = state.library;
      action.focus();
      const focusBefore = document.activeElement === action;
      const focusTargetBefore = { hasFocus: document.hasFocus(), tagName: action.tagName, tabIndex: action.tabIndex,
        disabled: action.disabled, connected: action.isConnected,
        activeTag: document.activeElement?.tagName || '', activeId: document.activeElement?.id || '',
        rect: (() => { const box = action.getBoundingClientRect(); return { width: box.width, height: box.height }; })(),
        display: getComputedStyle(action).display, visibility: getComputedStyle(action).visibility };
      const libraryItem = { ...adultCatalog.items.get(workKey) };
      state.library = [...state.library.filter(item => item.mal_id !== libraryItem.mal_id), libraryItem];
      adultCatalog.renderRevision++;
      renderAdultCatalog();
      const replacement = [...grid.children].find(card => card.dataset.adultCatalogWorkKey === workKey);
      const result = { available: true, replaced: replacement !== original,
        focusTransferred: document.activeElement === replacement?.querySelector('.heart'), workKey,
        focusBefore, focusTargetBefore,
        replacementWorkKey: replacement?.dataset.adultCatalogWorkKey || '',
        activeTag: document.activeElement?.tagName || '', activeClass: document.activeElement?.className || '',
        activeLabel: document.activeElement?.getAttribute('aria-label') || '' };
      state.library = priorLibrary;
      adultCatalog.renderRevision++;
      renderAdultCatalog();
      return result;
    })()`);
    assert.equal(catalogFocus.available, true, 'the packaged catalogue card exposes a stable focus identity');
    assert.equal(catalogFocus.replaced, true, 'a changed saved state refreshes the card');
    if (focusWindowAvailable) {
      assert.equal(catalogFocus.focusBefore, true,
        `the visible Electron window accepts focus on the catalogue card action: ${JSON.stringify(catalogFocus)}`);
      assert.equal(catalogFocus.focusTransferred, true,
        `a library-state card replacement keeps keyboard focus on that work action: ${JSON.stringify(catalogFocus)}`);
      console.log(`ADULT_CARD_FOCUS_TRANSFER=VERIFIED ${JSON.stringify(catalogFocus)}`);
    } else console.log('ADULT_CARD_FOCUS_TRANSFER=NOT_TESTED; the isolated Electron window did not own native focus.');
    if (process.env.LILAC_FUNCTIONAL_EXPECT_PATCH_UI === '1') {
      assert.equal(catalogUi.state, 'warning');
      assert.equal(catalogUi.progressHidden, true, 'an idle retry queue does not show a misleading active progress bar');
      assert.ok(catalogUi.filterHeight >= 44, 'the adult catalog filter has an accessible click target');
      assert.ok(catalogUi.actionHeights.every(height => height >= 44), 'visible adult catalog actions have accessible click targets');
      if (process.env.LILAC_FUNCTIONAL_VIEWPORT === 'mobile') {
        assert.ok(catalogUi.viewportWidth <= 500, `mobile viewport active (${catalogUi.viewportWidth}px)`);
        assert.ok(catalogUi.pageWidth <= catalogUi.viewportWidth + 1, `adult catalog has no horizontal overflow (${catalogUi.pageWidth}px)`);
      }
    }
    if (captureRoot) {
      const captureName = process.env.LILAC_FUNCTIONAL_VIEWPORT === 'mobile'
        ? 'patched-v058-adult-catalog-synthetic-fixture-mobile.png'
        : 'patched-v058-adult-catalog-filter-layout.png';
      await saveCapture(captureName, '#adultCatalogView .catalog-filter-fields');
    }
    else await new Promise(resolve => setTimeout(resolve, 350));
    const adultCatalogPaint = await win.webContents.executeJavaScript(`(() => {
      const view = document.querySelector('#adultCatalogView');
      const filter = view.querySelector('.catalog-filter-fields');
      const card = view.querySelector('.anime-card');
      const rect = node => {
        const box = node.getBoundingClientRect();
        return { x: Math.round(box.x), y: Math.round(box.y), width: Math.round(box.width), height: Math.round(box.height) };
      };
      return {
        activeView: document.querySelector('.view.active')?.id || '',
        viewClass: view.className,
        display: getComputedStyle(view).display,
        visibility: getComputedStyle(view).visibility,
        opacity: getComputedStyle(view).opacity,
        viewport: { width: document.documentElement.clientWidth, height: document.documentElement.clientHeight },
        viewRect: rect(view), filterRect: rect(filter), cardRect: card ? rect(card) : null,
        cards: view.querySelectorAll('.anime-card').length
      };
    })()`);
    if (captureRoot) fs.writeFileSync(path.join(captureRoot, 'adult-catalog-paint.json'), JSON.stringify(adultCatalogPaint, null, 2), { flag: 'wx' });
    if (process.env.LILAC_FUNCTIONAL_EXPECT_PATCH_UI === '1') {
      assert.equal(adultCatalogPaint.activeView, 'adultCatalogView');
      assert.equal(adultCatalogPaint.display, 'block');
      assert.equal(adultCatalogPaint.visibility, 'visible');
      if (captureRoot) assert.ok(Number(adultCatalogPaint.opacity) > .98);
      assert.ok(adultCatalogPaint.cardRect?.height > 0, 'the synthetic adult catalog card is painted');
    }
  }

  if (process.env.LILAC_FUNCTIONAL_MEASURE_UI === '1') {
    testStage = 'actual Electron renderer UI scaling measurements';
    const rendererMetric = () => {
      const metric = app.getAppMetrics().find(entry => entry.pid === win.webContents.getOSProcessId());
      return metric ? { type: metric.type, memory: metric.memory, cpu: metric.cpu } : null;
    };
    const rendererBefore = rendererMetric();
    const renderMetrics = await win.webContents.executeJavaScript(`(() => {
      const quantile = (values, q) => {
        const sorted = [...values].sort((a, b) => a - b);
        return sorted[Math.min(sorted.length - 1, Math.floor((sorted.length - 1) * q))] || 0;
      };
      const benchmark = (count, render, afterRender) => {
        for (let warmup = 0; warmup < 2; warmup++) { render(); afterRender(); }
        const samples = [];
        for (let run = 0; run < 9; run++) {
          const start = performance.now();
          render();
          afterRender();
          samples.push(performance.now() - start);
        }
        return {
          count,
          medianMs: Number(quantile(samples, .5).toFixed(3)),
          p95Ms: Number(quantile(samples, .95).toFixed(3)),
          samplesMs: samples.map(value => Number(value.toFixed(3)))
        };
      };
      const makeItem = (index, prefix) => ({
        provider: 'rean', id: prefix + index, mal_id: 'rean:' + prefix + index,
        title: '성능 측정 작품 ' + String(index + 1).padStart(4, '0'),
        title_korean: '성능 측정 작품 ' + String(index + 1).padStart(4, '0'),
        title_english: 'Renderer sample ' + String(index + 1).padStart(4, '0'),
        year: 2024, type: 'TV', score: 8.1, episodeCount: 12, latestEpisodeNumber: 0
      });
      const searchGrid = document.querySelector('#searchGrid');
      const search = [];
      const catalog = [];
      const retry = [];
      for (const count of [100, 500, 1000]) {
        const searchRows = Array.from({ length: count }, (_, index) => makeItem(index, 'search-'));
        search.push(benchmark(count,
          () => renderCards('#searchGrid', searchRows),
          () => void searchGrid.offsetHeight));

        const adultCatalogAvailable = typeof adultCatalog !== 'undefined'
          && typeof renderAdultCatalog === 'function' && typeof renderAdultCatalogRetryQueue === 'function';
        if (adultCatalogAvailable) {
        adultCatalog.items = new Map(Array.from({ length: count }, (_, index) => {
          const item = makeItem(index, 'catalog-');
          item.adultCatalogManual = index % 17 === 0;
          return [item.provider + ':' + item.id, item];
        }));
        // Replacing the benchmark dataset is a new catalog generation. Keep
        // the same invalidation contract used by setAdultCatalogCardItem so
        // the display-item cache cannot reuse the previous sample set.
        adultCatalog.renderRevision = (Number(adultCatalog.renderRevision) || 0) + 1;
        adultCatalog.displayPage = 0;
        adultCatalog.metadataRetryItems = new Map();
        adultCatalog.metadataRetrySelection = new Set();
        adultCatalog.started = true;
        adultCatalog.done = true;
        adultCatalog.loading = false;
        adultCatalog.error = false;
        adultCatalog.metadataUnavailable = false;
        document.querySelector('#adultCatalogSearch').value = '';
        document.querySelector('#adultCatalogSort').value = 'title';
        const catalogGrid = document.querySelector('#adultCatalogGrid');
        const catalogMetric = benchmark(count,
          () => renderAdultCatalog(),
          () => void catalogGrid.offsetHeight);
        catalogMetric.visibleCards = catalogGrid.children.length;
        catalogMetric.pageCount = adultCatalog.displayPageCount;
        catalogMetric.pageLabel = document.querySelector('#adultCatalogPageStatus').textContent;
        if (adultCatalog.displayPageCount > 1) {
          document.querySelector('#adultCatalogNext').click();
          catalogMetric.nextPageCards = catalogGrid.children.length;
          catalogMetric.nextPageLabel = document.querySelector('#adultCatalogPageStatus').textContent;
          document.querySelector('#adultCatalogPrevious').click();
        } else catalogMetric.nextPageCards = catalogGrid.children.length;
        catalogMetric.gridDomElements = catalogGrid.querySelectorAll('*').length;
        if (count === 1000) {
          adultCatalog.displayPage = adultCatalog.displayPageCount - 1;
          renderAdultCatalog();
          document.querySelector('#adultCatalogSearch').value = '성능 측정 작품 1000';
          renderAdultCatalog();
          catalogMetric.filterResetPage = adultCatalog.displayPage;
          catalogMetric.filterResultCards = catalogGrid.children.length;
          document.querySelector('#adultCatalogSearch').value = '';
          renderAdultCatalog();
        }
        catalog.push(catalogMetric);

        adultCatalog.items = new Map([["rean:catalog-small", makeItem(0, 'catalog-small-')]]);
        adultCatalog.metadataRetryItems = new Map(Array.from({ length: count }, (_, index) => {
          const item = makeItem(index, 'retry-');
          item.title = '재확인 대기 ' + String(index + 1).padStart(4, '0');
          item.title_korean = item.title;
          return ['retry:' + index, item];
        }));
        adultCatalog.metadataRetrySelection = new Set();
        adultCatalog.metadataRetryPage = 0;
        adultCatalog.metadataRetryFilter = '';
        const retryList = document.querySelector('#adultCatalogRetryQueueList');
        retry.push(benchmark(count,
          () => renderAdultCatalogRetryQueue(''),
          () => void retryList.offsetHeight));
        const filter = benchmark(count,
          () => renderAdultCatalogRetryQueue('재확인 대기'),
          () => void retryList.offsetHeight);
        retry[retry.length - 1].filterMedianMs = filter.medianMs;
        retry[retry.length - 1].filterP95Ms = filter.p95Ms;

        adultCatalog.metadataRetryFilter = '';
        adultCatalog.metadataRetryPage = 0;
        renderAdultCatalogRetryQueue('');
        const next = document.querySelector('#adultCatalogRetryNext');
        const pageSamples = [];
        for (let run = 0; run < 9; run++) {
          adultCatalog.metadataRetryPage = 0;
          renderAdultCatalogRetryQueue('');
          const start = performance.now();
          next.click();
          void retryList.offsetHeight;
          pageSamples.push(performance.now() - start);
        }
        retry[retry.length - 1].pageClickMedianMs = Number(quantile(pageSamples, .5).toFixed(3));
        retry[retry.length - 1].pageCount = adultCatalog.metadataRetryPageCount;
        retry[retry.length - 1].visibleRows = retryList.children.length;
        }
      }
      const results = {
        viewport: { width: document.documentElement.clientWidth, height: document.documentElement.clientHeight },
        search, catalog, retry,
        adultCatalogAvailable: typeof adultCatalog !== 'undefined',
        renderedCardLimit: typeof adultCatalog !== 'undefined' ? adultCatalog.displayPageSize : null,
        finalDomElementCount: document.getElementsByTagName('*').length,
        heapUsedBytes: performance.memory?.usedJSHeapSize ?? null,
        heapLimitBytes: performance.memory?.jsHeapSizeLimit ?? null
      };
      return results;
    })()`);
    const navigationMetrics = await win.webContents.executeJavaScript(`(async () => {
      const counts = { cycles: 30, listenerAddCalls: 0, listenerRemoveCalls: 0,
        mutationObserverCreated: 0, mutationObserverObserveCalls: 0,
        mutationObserverDisconnectCalls: 0, observedTargetsActive: 0 };
      const main = document.querySelector('main');
      const originalAdd = EventTarget.prototype.addEventListener;
      const originalRemove = EventTarget.prototype.removeEventListener;
      const NativeMutationObserver = window.MutationObserver;
      EventTarget.prototype.addEventListener = function(type, listener, options) {
        if (this === main && type === 'scroll') counts.listenerAddCalls++;
        return originalAdd.call(this, type, listener, options);
      };
      EventTarget.prototype.removeEventListener = function(type, listener, options) {
        if (this === main && type === 'scroll') counts.listenerRemoveCalls++;
        return originalRemove.call(this, type, listener, options);
      };
      window.MutationObserver = class extends NativeMutationObserver {
        constructor(callback) {
          super(callback);
          counts.mutationObserverCreated++;
          this.__dinoObservedTargets = new Set();
        }
        observe(target, options) {
          counts.mutationObserverObserveCalls++;
          if (!this.__dinoObservedTargets.has(target)) {
            this.__dinoObservedTargets.add(target);
            counts.observedTargetsActive++;
          }
          return super.observe(target, options);
        }
        disconnect() {
          counts.mutationObserverDisconnectCalls++;
          counts.observedTargetsActive -= this.__dinoObservedTargets.size;
          this.__dinoObservedTargets.clear();
          return super.disconnect();
        }
      };
      const search = document.querySelector('.nav[data-view="search"]');
      const catalog = document.querySelector('.nav[data-view="adultCatalog"]')
        || document.querySelector('.nav[data-view="home"]');
      const before = document.getElementsByTagName('*').length;
      const heapBefore = performance.memory?.usedJSHeapSize ?? null;
      let state = 'measured';
      let elapsedMs = 0;
      let measuredScrollCallCount = 0;
      let scrollCacheProbe = { state: 'not-run' };
      const searchClickSamples = [];
      const catalogClickSamples = [];
      const scrollCalls = [];
      const quantile = (values, q) => {
        const sorted = [...values].sort((a, b) => a - b);
        return sorted[Math.min(sorted.length - 1, Math.floor((sorted.length - 1) * q))] || 0;
      };
      const nativeMainScrollTo = main?.scrollTo?.bind(main);
      if (main && nativeMainScrollTo) main.scrollTo = (...args) => {
        const began = performance.now();
        const beforeTop = main.scrollTop;
        const result = nativeMainScrollTo(...args);
        scrollCalls.push({
          elapsedMs: performance.now() - began,
          behavior: typeof args[0] === 'object' ? args[0]?.behavior || 'auto' : 'coordinates',
          beforeTop,
          requestedTop: typeof args[0] === 'object' ? args[0]?.top ?? null : args[1] ?? null,
          afterTop: main.scrollTop
        });
        return result;
      };
      const start = performance.now();
      try {
        if (!search || !catalog) state = 'required navigation tabs unavailable';
        else {
          for (let warmup = 0; warmup < 3; warmup++) {
            search.click();
            catalog.click();
          }
          for (let cycle = 0; cycle < counts.cycles; cycle++) {
            let clickStart = performance.now();
            search.click();
            searchClickSamples.push(performance.now() - clickStart);
            clickStart = performance.now();
            catalog.click();
            catalogClickSamples.push(performance.now() - clickStart);
          }
          elapsedMs = performance.now() - start;
          await new Promise(resolve => requestAnimationFrame(resolve));
          measuredScrollCallCount = scrollCalls.length;
          const scrollRange = main ? Math.max(0, main.scrollHeight - main.clientHeight) : 0;
          if (main && scrollRange > 1 && Number.isFinite(main.__dinoMainScrollTop)) {
            const restoredTop = main.scrollTop;
            const requestedProbeTop = Math.min(48, scrollRange);
            main.scrollTop = requestedProbeTop;
            await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
            const trackedProbeTop = main.__dinoMainScrollTop;
            const firstProbeCall = scrollCalls.length;
            search.click();
            const resetCalls = scrollCalls.slice(firstProbeCall);
            scrollCacheProbe = {
              state: 'measured',
              requestedProbeTop,
              trackedProbeTop,
              resetCalls: resetCalls.length,
              resetBeforeTop: resetCalls[0]?.beforeTop ?? null,
              resetTargetTop: resetCalls[0]?.requestedTop ?? null,
              cachedAfterReset: main.__dinoMainScrollTop
            };
            main.scrollTop = restoredTop;
            main.__dinoMainScrollTop = restoredTop;
            await new Promise(resolve => requestAnimationFrame(resolve));
          } else {
            scrollCacheProbe = { state: 'main-view-not-scrollable' };
          }
        }
      } finally {
        EventTarget.prototype.addEventListener = originalAdd;
        EventTarget.prototype.removeEventListener = originalRemove;
        window.MutationObserver = NativeMutationObserver;
        if (main && nativeMainScrollTo) main.scrollTo = nativeMainScrollTo;
      }
      counts.state = state;
      counts.destinationView = catalog?.dataset.view || null;
      counts.elapsedMs = Number(elapsedMs.toFixed(3));
      counts.searchClickMedianMs = Number(quantile(searchClickSamples, .5).toFixed(3));
      counts.searchClickP95Ms = Number(quantile(searchClickSamples, .95).toFixed(3));
      counts.catalogClickMedianMs = Number(quantile(catalogClickSamples, .5).toFixed(3));
      counts.catalogClickP95Ms = Number(quantile(catalogClickSamples, .95).toFixed(3));
      counts.scrollCacheProbe = scrollCacheProbe;
      const measuredScrollCalls = scrollCalls.slice(0, measuredScrollCallCount);
      counts.mainScrollCalls = measuredScrollCalls.length;
      counts.mainScrollMedianMs = Number(quantile(measuredScrollCalls.map(call => call.elapsedMs), .5).toFixed(3));
      counts.mainScrollP95Ms = Number(quantile(measuredScrollCalls.map(call => call.elapsedMs), .95).toFixed(3));
      counts.mainScrollByBehavior = Object.fromEntries([...new Set(measuredScrollCalls.map(call => call.behavior))]
        .map(behavior => [behavior, measuredScrollCalls.filter(call => call.behavior === behavior).length]));
      counts.mainScrollTopBefore = [...new Set(measuredScrollCalls.map(call => Math.round(call.beforeTop)))];
      counts.mainScrollRequestedTop = [...new Set(measuredScrollCalls.map(call => call.requestedTop))];
      counts.mainScrollAlreadyAtTarget = measuredScrollCalls.filter(call => call.requestedTop != null
        && Math.abs(call.beforeTop - call.requestedTop) < 1).length;
      counts.mainScrollUnnecessarySmoothCalls = measuredScrollCalls.filter(call => call.behavior === 'smooth'
        && call.requestedTop != null && Math.abs(call.beforeTop - call.requestedTop) < 1).length;
      counts.domElementsBefore = before;
      counts.domElementsAfter = document.getElementsByTagName('*').length;
      counts.heapUsedBeforeBytes = heapBefore;
      counts.heapUsedAfterBytes = performance.memory?.usedJSHeapSize ?? null;
      return counts;
    })()`);
    const rendererAfter = rendererMetric();
    const cpuDeltaSeconds = rendererBefore?.cpu?.cumulativeCPUUsage != null
      && rendererAfter?.cpu?.cumulativeCPUUsage != null
      ? Number((rendererAfter.cpu.cumulativeCPUUsage - rendererBefore.cpu.cumulativeCPUUsage).toFixed(3)) : null;
    const result = { source: asarPath, rendererBefore, renderer: renderMetrics,
      navigation: navigationMetrics, rendererAfter, cpuDeltaSeconds };
    if (renderMetrics.adultCatalogAvailable) assert.ok(renderMetrics.catalog.every(entry => entry.visibleCards === Math.min(entry.count, renderMetrics.renderedCardLimit)),
      'classification list renderer only materializes the current 80-item page');
    const largeCatalog = renderMetrics.catalog.find(entry => entry.count === 1000);
    assert.equal(navigationMetrics.mainScrollUnnecessarySmoothCalls, 0,
      'tab navigation must not start a smooth scroll when the main view is already at the requested scroll position');
    assert.equal(navigationMetrics.scrollCacheProbe?.state, 'measured',
      'the scroll cache is tested from an actual non-zero main scroll position');
    assert.equal(navigationMetrics.scrollCacheProbe?.trackedProbeTop, navigationMetrics.scrollCacheProbe?.requestedProbeTop,
      'a user scroll event updates the cached position');
    assert.equal(navigationMetrics.scrollCacheProbe?.resetCalls, 1,
      'leaving a scrolled view requests exactly one scroll-to-top');
    assert.ok(navigationMetrics.scrollCacheProbe?.resetBeforeTop > 0,
      'the reset is requested while the main view is actually scrolled');
    assert.equal(navigationMetrics.scrollCacheProbe?.resetTargetTop, 0,
      'the navigation reset still targets the top of the view');
    assert.equal(navigationMetrics.scrollCacheProbe?.cachedAfterReset, 0,
      'the cached position is reset after the navigation scroll starts');
    assert.ok(navigationMetrics.listenerAddCalls <= 1,
      'tab navigation does not duplicate the passive main-scroll cache listener');
    assert.equal(navigationMetrics.listenerRemoveCalls, 0,
      'the single scroll cache listener remains attached to the persistent main element');
    if (renderMetrics.adultCatalogAvailable) {
      assert.equal(largeCatalog?.pageCount, 13, 'the full 1,000-item catalog remains reachable across 13 pages');
      assert.equal(largeCatalog?.nextPageCards, 80, 'next-page navigation renders the next catalog page');
      assert.equal(largeCatalog?.filterResetPage, 0, 'changing the title filter returns to the first page');
      assert.equal(largeCatalog?.filterResultCards, 1, 'the title filter still searches the full catalog');
    }
    if (captureRoot) {
      fs.writeFileSync(path.join(captureRoot, 'electron-renderer-scaling.json'), JSON.stringify(result, null, 2), { flag: 'wx' });
      if (supportsPatch02Metadata) {
      await win.webContents.executeJavaScript(`(() => {
        adultCatalog.items = new Map([['rean:ui-sample', { provider: 'rean', id: 'ui-sample', mal_id: 'rean:ui-sample', title: '합성 분류 화면 예시', title_korean: '합성 분류 화면 예시', title_english: 'Synthetic catalog screen sample', year: 2024, type: 'TV', score: 8.2 }]]);
        adultCatalog.metadataRetryItems = new Map(Array.from({ length: 1000 }, (_, index) => {
          const title = '재확인 대기 ' + String(index + 1).padStart(4, '0');
          return ['retry:' + index, { provider: 'rean', id: 'retry-' + index, mal_id: 'rean:retry-' + index, title, title_korean: title }];
        }));
        adultCatalog.metadataRetrySelection = new Set();
        adultCatalog.metadataRetryPage = 0;
        adultCatalog.metadataRetryFilter = '';
        document.querySelector('#adultCatalogSearch').value = '';
        document.querySelector('#adultCatalogSort').value = 'title';
        renderAdultCatalog();
        const queue = document.querySelector('#adultCatalogRetryQueue');
        queue.open = true;
        switchView('adultCatalog');
      })()`);
      await saveCapture('patched-v058-adult-catalog-retry-queue-1000.png', '#adultCatalogRetryQueue');
      }
    }
    console.log(`ELECTRON_RENDERER_SCALING=${JSON.stringify(result)}`);
  }

  testStage = 'narrow-window DinoPatch settings navigation';
  const settingsLayouts = [];
  for (const [width, height, label] of [[430, 420, 'small'], [680, 420, 'compact'], [1200, 900, 'large']]) {
    win.setSize(width, height);
    const resizedWidth = await waitFor(`${label} native window resize`, () => win.webContents.executeJavaScript(`(() => {
      const width = document.documentElement.clientWidth;
      return width >= ${width - 40} && width <= ${width + 2} ? width : null;
    })()`));
    assert.ok(resizedWidth >= width - 40 && resizedWidth <= width + 2,
      `${label} settings layout runs at the requested native window width (${resizedWidth}px)`);
    await win.webContents.executeJavaScript(`(() => {
      document.querySelector('[data-view="home"]')?.click();
      const nav = document.querySelector('#settingsView .settings-nav');
      if (nav) nav.scrollLeft = 0;
      window.showSettingsPane('dino');
      document.querySelector('[data-view="settings"]')?.click();
    })()`);
    await new Promise(resolve => setTimeout(resolve, 100));
    const layout = await waitFor(`DinoPatch pane and selected tab in ${label} settings layout`, () => win.webContents.executeJavaScript(`(() => {
      const nav = document.querySelector('#settingsView .settings-nav');
      const tab = document.querySelector('#dinoPatchSettingsTab');
      const pane = document.querySelector('#dinoPatchSettings');
      if (!nav || !tab || !pane || pane.hidden || tab.getAttribute('aria-selected') !== 'true') return null;
      const navBounds = nav.getBoundingClientRect(), tabBounds = tab.getBoundingClientRect();
      const innerLeft = navBounds.left + nav.clientLeft, innerRight = innerLeft + nav.clientWidth;
      return {
        viewport: { width: document.documentElement.clientWidth, height: document.documentElement.clientHeight },
        documentWidth: document.documentElement.scrollWidth,
        navHeight: nav.getBoundingClientRect().height,
        navClientWidth: nav.clientWidth,
        navScrollWidth: nav.scrollWidth,
        navScrollLeft: nav.scrollLeft,
        selectedTabVisible: tabBounds.left >= innerLeft - 1 && tabBounds.right <= innerRight + 1,
        paneTop: pane.getBoundingClientRect().top,
        paneRect: (() => { const rect = pane.getBoundingClientRect(); return { left: rect.left, top: rect.top, width: rect.width, height: rect.height }; })(),
        paneTextLength: pane.textContent.trim().length,
        paneDisplay: getComputedStyle(pane).display,
        paneVisibility: getComputedStyle(pane).visibility,
        paneOpacity: getComputedStyle(pane).opacity,
        longestTabWidth: Math.max(...[...nav.querySelectorAll('button')].map(button => button.getBoundingClientRect().width)),
        shortestTabHeight: Math.min(...[...nav.querySelectorAll('button')].map(button => button.getBoundingClientRect().height))
      };
    })()`));
    assert.ok(layout.documentWidth <= layout.viewport.width, `${label} settings has no document-level horizontal overflow`);
    assert.ok(layout.selectedTabVisible,
      `${label} settings keeps the selected category visible in its navigation rail: ${JSON.stringify(layout)}`);
    if (expectSettings44pxTargets) assert.ok(layout.shortestTabHeight >= 43.5,
      `${label} settings keeps every primary category hit target at least 44px tall (${layout.shortestTabHeight}px)`);
    if (width <= 680) {
      assert.ok(layout.navHeight <= 68, `${label} settings categories fit a compact horizontal rail (${layout.navHeight}px)`);
      assert.ok(layout.navScrollWidth > layout.navClientWidth, `${label} settings keeps overflowing categories reachable in the rail`);
      assert.ok(layout.longestTabWidth < 300, `${label} settings tab buttons stay compact (${layout.longestTabWidth}px)`);
      assert.ok(layout.paneTop < 240, `${label} selected settings content appears near the top (${layout.paneTop}px)`);
    }
    if (label === 'compact') assert.ok(layout.viewport.width >= 640 && layout.viewport.width <= 680, `renderer inner width accounts for the native window frame (${layout.viewport.width}px)`);
    if (captureRoot) await saveCapture(`dinopatch-settings-${label}-${width}x${height}.png`, '#dinoPatchSettings');
    settingsLayouts.push({ label, ...layout });
  }
  console.log(`DINO_SETTINGS_RESPONSIVE_LAYOUTS=${JSON.stringify(settingsLayouts)}`);

  assert.deepEqual(blockedRequests, [], `unexpected external request attempts were blocked: ${blockedRequests.join(', ')}`);
  assert.deepEqual(rendererErrors, [], `renderer console errors: ${rendererErrors.join('; ')}`);
  const searchCalls = ipcCalls.filter(call => ['provider:catalog', 'catalog:search-korean', 'linkkf:search'].includes(call.channel));
  assert.ok(searchCalls.length >= 8, `synthetic provider search calls recorded (${searchCalls.length})`);
  console.log(`Phase 1 smoke passed (${sourceProfile}): ${isPatchedOfficialProfile ? 'valid synthetic watch-history persistence' : (supportsExpiredProxyHistoryMigration ? 'expired proxy history migration' : 'valid synthetic history persistence')}, integrated search, source picker, local episode playback, active Korean VTT, saved progress and continue-watch resume, ${supportsDetailResumeChoice ? 'detail resume-choice UI' : 'detail resume-choice UI absent in this ASAR and not tested'}, ${supportsPlaybackDiagnostics ? 'privacy-filtered playback diagnostics' : 'playback diagnostics UI absent in this ASAR and not tested'}, ${isPatchedOfficialProfile ? 'watch-history timeupdate/pause persistence' : supportsLiveProgressFlush ? 'live progress flush on pagehide and persistence across Electron window restart' : 'live progress flush was not tested'}.`);
  console.log(`Synthetic search IPC calls: ${searchCalls.length}; provider resolve calls: ${ipcCalls.filter(call => call.channel === 'provider:resolve').length}; saved progress: ${savedProgress.progress}%; resumed at: ${resumedPlayback.currentTime.toFixed(2)}s.`);
  if (detailResumedPlayback) console.log(`Detail alternate resume position: ${detailResumedPlayback.currentTime.toFixed(2)}s / ${detailResumedPlayback.duration.toFixed(2)}s.`);
  console.log(`Window-restart resume position: ${closeResumedProgress}% (last test checkpoint was ${closeTime.flushedTime.toFixed(2)}s / ${closeTime.duration.toFixed(2)}s).`);
  console.log(`Renderer errors: ${rendererErrors.length}; blocked external request attempts: ${blockedRequests.length}; userData and synthetic media: isolated temp folder.`);
  console.log(`Input: ${officialSourceRoot ? `source root ${officialSourceRoot}` : `app.asar ${asarPath}`}. Synthetic settings, theme, favorite, subtitle preference and watch history survived the renderer and window restart.`);
  const actualElectronPaths = Object.fromEntries(['appData', 'userData', 'sessionData', 'temp', 'logs', 'crashDumps']
    .map(name => [name, app.getPath(name)]));
  const normalizePath = value => path.resolve(value).toLocaleLowerCase();
  for (const [name, actualPath] of Object.entries(actualElectronPaths)) {
    assert.equal(normalizePath(actualPath), normalizePath(runtimePaths[name]), `Electron ${name} path is isolated`);
  }
  const chromiumPaths = {
    userData: app.commandLine.getSwitchValue('user-data-dir'),
    cache: app.commandLine.getSwitchValue('disk-cache-dir'),
    crashDumps: app.commandLine.getSwitchValue('crash-dumps-dir')
  };
  for (const [name, actualPath] of Object.entries(chromiumPaths)) {
    assert.equal(normalizePath(actualPath), normalizePath(name === 'userData' ? runtimePaths.userData : runtimePaths[name]),
      `Chromium ${name} path is isolated`);
  }
  console.log(`Isolated Electron paths: ${JSON.stringify(actualElectronPaths)}; Chromium paths: ${JSON.stringify(chromiumPaths)}`);
  if (captureRoot) console.log(`Functional GUI captures: ${captureRoot}`);
  win.destroy();
  app.quit();
}).catch(fail);
