'use strict';

// Synthetic renderer check for the Adult Catalog title hierarchy and responsive queue.
// Run with: node node_modules/electron/cli.js tests/adult-catalog-title-ui.electron.cjs
const { app, BrowserWindow } = require('electron');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const assert = require('node:assert/strict');
const { pathToFileURL } = require('node:url');

const root = path.resolve(__dirname, '..');
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'lilac-adult-title-ui-'));
app.setPath('userData', path.join(temp, 'profile'));
app.disableHardwareAcceleration();

function sourceFunction(source, name, next) {
  const start = source.indexOf(`function ${name}(`);
  const end = source.indexOf(`\nfunction ${next}(`, start);
  assert.ok(start >= 0 && end > start, `missing ${name}`);
  return source.slice(start, end);
}

function fail(error) {
  console.error(error.stack || error);
  app.exit(1);
}

process.on('uncaughtException', fail);
process.on('unhandledRejection', fail);

app.whenReady().then(async () => {
  const appSource = fs.readFileSync(path.join(root, 'src/app.js'), 'utf8');
  const html = fs.readFileSync(path.join(root, 'src/index.html'), 'utf8')
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '')
    .replace('<head>', `<head><base href="${pathToFileURL(path.join(root, 'src') + path.sep).href}">`);
  const file = path.join(temp, 'adult-catalog.html');
  fs.writeFileSync(file, html);
  const win = new BrowserWindow({ show: false, width: 760, height: 900, webPreferences: { offscreen: true } });
  await win.loadFile(file);

  const rendererCheck = `
    function titleOf(item) { return item.title_korean || item.title || ''; }
    ${sourceFunction(appSource, 'adultCatalogTitleDetails', 'updateAdultCatalogCardTitleDetails')}
    ${sourceFunction(appSource, 'updateAdultCatalogCardTitleDetails', 'renderAdultCatalogCards')}
    const view = document.querySelector('#adultCatalogView');
    view.classList.add('active');
    const grid = document.querySelector('#adultCatalogGrid');
    const card = document.createElement('article');
    card.className = 'anime-card adult-catalog-card';
    card.tabIndex = 0;
    card.setAttribute('role', 'button');
    card.innerHTML = '<div class="poster"></div><h3>장송의 프리렌</h3><small class="anime-card-native" data-original-title-for="work">Sousou no Frieren</small><p>2023 · TV</p>';
    grid.append(card);
    const item = { title_korean: '장송의 프리렌', title: 'Sousou no Frieren', title_native: '葬送のフリーレン', title_japanese: '葬送のフリーレン', title_original: 'Sousou no Frieren', title_english: 'Frieren: Beyond Journey’s End', romaji: 'Sousou no Frieren' };
    updateAdultCatalogCardTitleDetails(card, item);
    const queueSection = document.querySelector('#adultCatalogRetryQueue');
    queueSection.classList.remove('hidden'); queueSection.open = true;
    const includeDecision = document.querySelector('#adultCatalogRetryIncludeSelected');
    const excludeDecision = document.querySelector('#adultCatalogRetryExcludeSelected');
    const queue = document.querySelector('#adultCatalogRetryQueueList');
    const label = document.createElement('label');
    label.className = 'adult-catalog-retry-item';
    const checkbox = document.createElement('input'); checkbox.type = 'checkbox';
    checkbox.setAttribute('aria-label', '장송의 프리렌, 원어 葬送のフリーレン 재확인 선택');
    const copy = document.createElement('span'); copy.className = 'adult-catalog-retry-copy';
    const primary = document.createElement('span'); primary.className = 'adult-catalog-retry-title'; primary.textContent = '장송의 프리렌';
    const secondary = document.createElement('small'); secondary.className = 'adult-catalog-retry-title-details'; secondary.textContent = '원어 · 葬送のフリーレン  /  영어 · Frieren: Beyond Journey’s End';
    copy.append(primary, secondary); label.append(checkbox, copy); queue.append(label);
    ({ title: card.querySelector('.adult-catalog-title-details').textContent,
       aria: card.getAttribute('aria-label'), fallbackHidden: card.querySelector('.anime-card-native').hidden,
       fallbackBindingRemoved: !card.querySelector('.anime-card-native').hasAttribute('data-original-title-for'),
       keyboardFocusable: card.tabIndex === 0,
       includeDecision: includeDecision.textContent.trim(),
       includeDisabled: includeDecision.disabled,
       includeHeight: includeDecision.getBoundingClientRect().height,
       excludeDecision: excludeDecision.textContent.trim(),
       excludeDisabled: excludeDecision.disabled,
       excludeHeight: excludeDecision.getBoundingClientRect().height,
       queueTitle: secondary.textContent,
       queueCheckboxLabel: checkbox.getAttribute('aria-label') })
  `;

  const desktop = await win.webContents.executeJavaScript(rendererCheck);
  assert.match(desktop.title, /원어 · 葬送のフリーレン/);
  assert.match(desktop.title, /영어 · Frieren: Beyond Journey’s End/);
  assert.match(desktop.aria, /葬送のフリーレン/);
  assert.equal(desktop.fallbackHidden, true);
  assert.equal(desktop.fallbackBindingRemoved, true);
  assert.equal(desktop.keyboardFocusable, true);
  assert.equal(desktop.includeDecision, '선택 항목 야애니로 직접 지정');
  assert.equal(desktop.excludeDecision, '선택 항목 일반 작품으로 직접 제외');
  assert.equal(desktop.includeDisabled, true, 'bulk actions stay disabled without selected works');
  assert.equal(desktop.excludeDisabled, true, 'bulk actions stay disabled without selected works');
  assert.ok(desktop.includeHeight >= 44, 'direct inclusion meets the touch target size');
  assert.ok(desktop.excludeHeight >= 44, 'direct exclusion meets the touch target size');
  assert.match(desktop.queueTitle, /Frieren: Beyond Journey’s End/);
  assert.match(desktop.queueCheckboxLabel, /재확인 선택/);

  if (process.env.DINO_ADULT_CATALOG_SCREENSHOT) {
    fs.mkdirSync(path.dirname(process.env.DINO_ADULT_CATALOG_SCREENSHOT), { recursive: true });
    fs.writeFileSync(process.env.DINO_ADULT_CATALOG_SCREENSHOT, (await win.webContents.capturePage()).toPNG());
    win.setSize(390, 850);
    await new Promise(resolve => setTimeout(resolve, 80));
    const mobile = await win.webContents.executeJavaScript(`(() => { const include=document.querySelector('#adultCatalogRetryIncludeSelected'),exclude=document.querySelector('#adultCatalogRetryExcludeSelected'),toolbar=document.querySelector('.adult-catalog-retry-toolbar'); return { width: innerWidth, scrollWidth: document.documentElement.scrollWidth, columns: getComputedStyle(document.querySelector('#adultCatalogRetryQueueList')).gridTemplateColumns, includeWidth: include.getBoundingClientRect().width, excludeWidth: exclude.getBoundingClientRect().width, toolbarWidth: toolbar.clientWidth, includeHeight: include.getBoundingClientRect().height, excludeHeight: exclude.getBoundingClientRect().height }; })()`);
    assert.equal(mobile.scrollWidth <= mobile.width, true, 'narrow synthetic screen must not gain horizontal overflow');
    assert.equal(mobile.columns.trim().split(/\s+/).length, 1, 'retry queue collapses to one column on narrow screens');
    assert.ok(mobile.includeWidth >= mobile.toolbarWidth * 0.9, 'direct inclusion uses the narrow layout width');
    assert.ok(mobile.excludeWidth >= mobile.toolbarWidth * 0.9, 'direct exclusion uses the narrow layout width');
    assert.ok(mobile.includeHeight >= 44 && mobile.excludeHeight >= 44, 'both bulk actions retain touch targets on narrow screens');
    fs.writeFileSync(process.env.DINO_ADULT_CATALOG_SCREENSHOT.replace(/\.png$/i, '-narrow.png'), (await win.webContents.capturePage()).toPNG());
    console.log('synthetic renderer desktop + narrow UI passed', JSON.stringify({ desktop, mobile, screenshots: process.env.DINO_ADULT_CATALOG_SCREENSHOT }));
  } else {
    console.log('synthetic renderer title and keyboard context passed', JSON.stringify(desktop));
  }
  win.destroy();
  app.quit();
}).catch(fail);
