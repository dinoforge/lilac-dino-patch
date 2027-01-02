'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

if (!process.versions.electron) {
  assert.ok(process.env.DINO_ADULT_MANUAL_TEMP_ROOT, 'isolated Electron temp root is required');
  const electronCli = path.join(__dirname, '..', 'node_modules', 'electron', 'cli.js');
  const child = spawnSync(process.execPath, [electronCli, __filename], {
    cwd: path.join(__dirname, '..'),
    env: { ...process.env, DINO_ADULT_MANUAL_PREFLIGHT: 'pass' },
    stdio: 'inherit',
    timeout: 120000,
  });
  if (child.error) throw child.error;
  process.exit(child.status ?? 1);
}

assert.equal(process.env.DINO_ADULT_MANUAL_PREFLIGHT, 'pass', 'Node launcher must start the isolated Electron check');
const { app, BrowserWindow } = require('electron');
const tempRoot = path.resolve(process.env.DINO_ADULT_MANUAL_TEMP_ROOT || '');
assert.ok(process.env.DINO_ADULT_MANUAL_TEMP_ROOT, 'isolated Electron temp root is required');
for (const name of ['appData', 'userData', 'sessionData', 'temp', 'logs', 'crashDumps', 'cache']) {
  fs.mkdirSync(path.join(tempRoot, name), { recursive: true });
}
app.setPath('appData', path.join(tempRoot, 'appData'));
app.setPath('userData', path.join(tempRoot, 'userData'));
app.setPath('sessionData', path.join(tempRoot, 'sessionData'));
app.setPath('temp', path.join(tempRoot, 'temp'));
app.setPath('logs', path.join(tempRoot, 'logs'));
app.setPath('crashDumps', path.join(tempRoot, 'crashDumps'));
app.commandLine.appendSwitch('user-data-dir', path.join(tempRoot, 'userData'));
app.commandLine.appendSwitch('disk-cache-dir', path.join(tempRoot, 'cache'));
app.commandLine.appendSwitch('crash-dumps-dir', path.join(tempRoot, 'crashDumps'));
app.disableHardwareAcceleration();

function sourceFunction(source, name, next) {
  const start = source.indexOf(`function ${name}(`);
  const end = source.indexOf(`\nfunction ${next}(`, start);
  assert.ok(start >= 0 && end > start, `missing ${name}`);
  return source.slice(start, end);
}

async function run() {
  const root = path.join(__dirname, '..');
  const appSource = fs.readFileSync(path.join(root, 'src', 'app.js'), 'utf8');
  const manualBindings = [
    "$('#adultCatalogManualSearch').oninput=renderAdultCatalogManualDecisions;",
    "$('#adultCatalogManualActionFilter').onchange=renderAdultCatalogManualDecisions;",
    "$('#adultCatalogManualSort').onchange=renderAdultCatalogManualDecisions;",
    "$('#adultCatalogManualSelectPage').onclick=()=>toggleAdultCatalogManualDecisionScopeSelection('page');",
    "$('#adultCatalogManualSelectResults').onclick=()=>toggleAdultCatalogManualDecisionScopeSelection('results');",
    "$('#adultCatalogManualSelectAll').onclick=toggleAdultCatalogManualDecisionSelection;",
    "$('#adultCatalogManualPrevious').onclick=()=>{adultCatalogManualDecisionPage=Math.max(0,adultCatalogManualDecisionPage-1);renderAdultCatalogManualDecisions()};",
    "$('#adultCatalogManualNext').onclick=()=>{adultCatalogManualDecisionPage++;renderAdultCatalogManualDecisions()};"
  ].map(binding=>{
    assert.ok(appSource.includes(binding),`missing direct-management binding: ${binding}`);
    return binding;
  }).join('\n');
  const html = fs.readFileSync(path.join(root, 'src', 'index.html'), 'utf8')
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '')
    .replace('<head>', `<head><base href="file://${path.join(root, 'src').replaceAll('\\', '/')}/">`);
  const file = path.join(tempRoot, 'adult-catalog-manual.html');
  fs.writeFileSync(file, html);
  await app.whenReady();
  const window = new BrowserWindow({
    show: false,
    width: 760,
    height: 900,
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true },
  });
  await window.loadFile(file);
  const rendererCheck = `
    const view=document.querySelector('#adultCatalogView');view.classList.add('active');
    const panel=document.querySelector('#adultCatalogManualDecisions');panel.open=true;
    const adultCatalogProviderLabels={reanime:'RE:Anime',miruro:'Miruro'};
    const entries=new Map(Array.from({length:181},(_,index)=>{
      const id=String(index).padStart(3,'0'),provider=index%2?'miruro':'reanime',workKey=provider+':'+id;
      return [workKey,{workKey,action:index%2?'exclude':'include',item:{provider,id,title:'작품 '+id,year:2026,type:'TV'}}];
    }));
    const adultCatalog={manualDecisionSelection:new Set(['reanime:000'])};
    const store={},$=selector=>document.querySelector(selector);
    const normalizeSearchText=value=>String(value||'').normalize('NFKC').toLowerCase().replace(/\\s+/g,' ').trim();
    const adultCatalogRetryItemTitle=item=>item?.title||'제목 정보 없음';
    const adultCatalogTitleDetails=()=>[];
    const readAdultCatalogOverrides=()=>entries;
    const adultCatalogManualDecisionPageSize=80;
    let adultCatalogManualDecisionPage=0,adultCatalogManualDecisionFilterKey='';
    ${sourceFunction(appSource,'toggleAdultCatalogManualDecisionScopeSelection','filterAdultCatalogManualDecisionEntries')}
    ${sourceFunction(appSource,'filterAdultCatalogManualDecisionEntries','updateAdultCatalogManualDecisionControls')}
    ${sourceFunction(appSource,'updateAdultCatalogManualDecisionControls','renderAdultCatalogManualDecisions')}
    ${sourceFunction(appSource,'renderAdultCatalogManualDecisions','toggleAdultCatalogManualDecisionSelection')}
    ${sourceFunction(appSource,'toggleAdultCatalogManualDecisionSelection','clearAdultCatalogManualDecisionSelection')}
    ${manualBindings}
    `;
  const boundRendererCheck = rendererCheck;
  const metrics = await window.webContents.executeJavaScript(`(() => {
    ${boundRendererCheck}
    renderAdultCatalogManualDecisions();
    const list=document.querySelector('#adultCatalogManualDecisionList');
    const initial={rows:list.children.length,visible:document.querySelector('#adultCatalogManualVisibleCount').textContent,
      pagingHidden:document.querySelector('#adultCatalogManualPaging').hidden,nextDisabled:document.querySelector('#adultCatalogManualNext').disabled,
      searchHeight:document.querySelector('#adultCatalogManualSearch').getBoundingClientRect().height,
      pageSelect:document.querySelector('#adultCatalogManualSelectPage').disabled,
      resultSelect:document.querySelector('#adultCatalogManualSelectResults').disabled};
    document.querySelector('#adultCatalogManualSelectPage').click();
    const pageSelection={count:document.querySelector('#adultCatalogManualSelectionCount').textContent,
      pressed:document.querySelector('#adultCatalogManualSelectPage').getAttribute('aria-pressed'),
      selectedOutsidePage:adultCatalog.manualDecisionSelection.has('reanime:000')};
    document.querySelector('#adultCatalogManualNext').click();
    const secondPage={rows:list.children.length,page:document.querySelector('#adultCatalogManualPageStatus').textContent,
      visible:document.querySelector('#adultCatalogManualVisibleCount').textContent,
      selection:document.querySelector('#adultCatalogManualSelectionCount').textContent};
    const search=document.querySelector('#adultCatalogManualSearch');search.value='작품 180';search.dispatchEvent(new Event('input',{bubbles:true}));
    const filtered={rows:list.children.length,title:list.querySelector('.adult-catalog-manual-title')?.textContent,
      visible:document.querySelector('#adultCatalogManualVisibleCount').textContent,
      selection:document.querySelector('#adultCatalogManualSelectionCount').textContent,
      pagingHidden:document.querySelector('#adultCatalogManualPaging').hidden};
    document.querySelector('#adultCatalogManualSelectResults').click();
    const resultsSelected={count:document.querySelector('#adultCatalogManualSelectionCount').textContent,
      pressed:document.querySelector('#adultCatalogManualSelectResults').getAttribute('aria-pressed'),
      selected:adultCatalog.manualDecisionSelection.has('reanime:180')};
    document.querySelector('#adultCatalogManualSelectResults').click();
    const resultsDeselected={count:document.querySelector('#adultCatalogManualSelectionCount').textContent,
      outsideSelectionPreserved:adultCatalog.manualDecisionSelection.has('reanime:000'),
      selected:adultCatalog.manualDecisionSelection.has('reanime:180')};
    document.querySelector('#adultCatalogManualActionFilter').value='exclude';document.querySelector('#adultCatalogManualActionFilter').dispatchEvent(new Event('change',{bubbles:true}));
    const noMatches={rows:list.children.length,emptyHidden:document.querySelector('#adultCatalogManualEmpty').hidden,
      message:document.querySelector('#adultCatalogManualEmpty').textContent};
    search.value='';document.querySelector('#adultCatalogManualActionFilter').value='all';document.querySelector('#adultCatalogManualActionFilter').dispatchEvent(new Event('change',{bubbles:true}));document.querySelector('#adultCatalogManualSort').value='title-desc';document.querySelector('#adultCatalogManualSort').dispatchEvent(new Event('change',{bubbles:true}));
    const reverse={first:list.querySelector('.adult-catalog-manual-title')?.textContent,rows:list.children.length};
    return {initial,pageSelection,secondPage,filtered,resultsSelected,resultsDeselected,noMatches,reverse,width:innerWidth,documentWidth:document.documentElement.scrollWidth};
  })()`);
  assert.equal(metrics.initial.rows, 80, 'only one saved-decision page is rendered at once');
  assert.match(metrics.initial.visible, /1–80 \/ 181개 표시/);
  assert.equal(metrics.initial.pagingHidden, false);
  assert.equal(metrics.initial.nextDisabled, false);
  assert.ok(metrics.initial.searchHeight >= 44);
  assert.equal(metrics.initial.pageSelect, false);
  assert.equal(metrics.initial.resultSelect, false);
  assert.deepEqual(JSON.parse(JSON.stringify(metrics.pageSelection)), {
    count: '80개 선택', pressed: 'true', selectedOutsidePage: true
  });
  assert.equal(metrics.secondPage.rows, 80);
  assert.match(metrics.secondPage.page, /2 \/ 3페이지/);
  assert.equal(metrics.secondPage.selection, '80개 선택');
  assert.deepEqual(JSON.parse(JSON.stringify(metrics.filtered)), {
    rows: 1, title: '작품 180', visible: '1–1 / 1개 표시',
    selection: '80개 선택 · 현재 검색 결과 0개', pagingHidden: true
  });
  assert.deepEqual(JSON.parse(JSON.stringify(metrics.resultsSelected)), {
    count: '81개 선택 · 현재 검색 결과 1개', pressed: 'true', selected: true
  });
  assert.deepEqual(JSON.parse(JSON.stringify(metrics.resultsDeselected)), {
    count: '80개 선택 · 현재 검색 결과 0개', outsideSelectionPreserved: true, selected: false
  });
  assert.equal(metrics.noMatches.rows, 0);
  assert.equal(metrics.noMatches.emptyHidden, false);
  assert.match(metrics.noMatches.message, /검색과 상태 필터/);
  assert.equal(metrics.reverse.first, '작품 180');
  assert.equal(metrics.reverse.rows, 80);

  window.setSize(390, 840);
  await new Promise(resolve => setTimeout(resolve, 50));
  const mobile = await window.webContents.executeJavaScript(`(() => ({width:innerWidth,scrollWidth:document.documentElement.scrollWidth,
    search:document.querySelector('#adultCatalogManualSearch').getBoundingClientRect().width,
    state:document.querySelector('#adultCatalogManualActionFilter').getBoundingClientRect().width,
    sort:document.querySelector('#adultCatalogManualSort').getBoundingClientRect().width,
    toolbar:document.querySelector('.adult-catalog-manual-toolbar').getBoundingClientRect().height,
    pageButton:document.querySelector('#adultCatalogManualSelectPage').getBoundingClientRect().height}))()`);
  assert.ok(mobile.scrollWidth <= mobile.width, 'manual filters fit the narrow window without horizontal scrolling');
  assert.ok(mobile.search > 200 && mobile.state > 100 && mobile.sort > 100);
  assert.ok(mobile.toolbar >= 44 && mobile.pageButton >= 44, 'selection controls remain touch-sized when the toolbar wraps');
  console.log('ADULT_MANUAL_UI_ELECTRON=' + JSON.stringify({ ...metrics, mobile }));
  window.destroy();
  app.exit(0);
}

run().catch(error => {
  console.error(error?.stack || error);
  app.exit(1);
});
