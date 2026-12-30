'use strict';

const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const test = require('node:test');

const runtimePath = path.join(__dirname, '..', 'patches', 'patch03', 'modules', 'history-grouping.js');
const stylePath = path.join(__dirname, '..', 'patches', 'patch03', 'modules', 'history-grouping.css');
const runtimeSource = fs.readFileSync(runtimePath, 'utf8');
const styleSource = fs.readFileSync(stylePath, 'utf8');
const { applyCandidate, RUNTIME_DESTINATION, STYLE_DESTINATION } = require('../patches/patch03/modules/history-grouping.candidate.cjs');
const weeklySortDir = path.join(__dirname, '..', 'patches', 'patch03', 'modules');
const weeklySortSource = fs.readFileSync(path.join(weeklySortDir, 'weekly-schedule-sort.js'), 'utf8');
const weeklySortStyle = fs.readFileSync(path.join(weeklySortDir, 'weekly-schedule-sort.css'), 'utf8');
const { applyCandidate: applyWeeklySort, SCRIPT_DESTINATION, STYLE_DESTINATION: WEEKLY_SORT_STYLE_DESTINATION } = require('../patches/patch03/modules/weekly-schedule-sort.candidate.cjs');
const relatedWorksSource = fs.readFileSync(path.join(weeklySortDir, 'related-works.js'), 'utf8');
const relatedWorksStyle = fs.readFileSync(path.join(weeklySortDir, 'related-works.css'), 'utf8');
const { applyCandidate: applyRelatedWorks, RUNTIME_DESTINATION: RELATED_WORKS_RUNTIME, STYLE_DESTINATION: RELATED_WORKS_STYLE } = require('../patches/patch03/modules/related-works.candidate.cjs');
const OFFICIAL_ASAR_SHA256 = '5C48586F0DC7A2F00A099315D8915813590DA25533B0E6861B32A6E139A89786';
const OFFICIAL_V0568_ASAR_SHA256 = '863C005D760F3EFBB7FFF48DCEA493D62844D360063CA0EA9AFE20D197E975A2';

function hostFiles(lineEnding = '\r\n') {
  return new Map([
    ['src/app.js', `function renderHistory(){const list=$('#historyList');list.replaceChildren(...state.history.map(h=>{return h;}));updateHistorySelectionBar();$('#historyCount').textContent=${lineEnding}`],
    ['src/index.html', `<div><button id="selectHistory" class="text-btn">선택</button><button id="clearHistory" class="text-btn">전체 삭제</button></div>${lineEnding}<script src="app.js"></script>`],
  ]);
}

test('history grouping transforms the pinned official host and keeps CRLF and unrelated files intact', t => {
  const archivePath = path.join(__dirname, '..', 'validation-evidence', 'lilacanime-v0.5.67-official-source', 'app.asar');
  if (!fs.existsSync(archivePath)) {
    t.skip('The fixed-hash official source archive is not present in this checkout.');
    return;
  }
  const bytes = fs.readFileSync(archivePath);
  assert.equal(crypto.createHash('sha256').update(bytes).digest('hex').toUpperCase(), OFFICIAL_ASAR_SHA256);
  const asar = require('@electron/asar');
  const packageJson = JSON.parse(asar.extractFile(archivePath, 'package.json').toString('utf8'));
  assert.equal(packageJson.version, '0.5.67');
  const source = new Map([
    ['src/app.js', asar.extractFile(archivePath, 'src/app.js').toString('utf8')],
    ['src/index.html', asar.extractFile(archivePath, 'src/index.html').toString('utf8')],
    ['src/styles.css', asar.extractFile(archivePath, 'src/styles.css').toString('utf8')],
  ]);
  const originalApp = source.get('src/app.js');
  const originalHtml = source.get('src/index.html');
  const output = applyCandidate(source, runtimeSource, styleSource);
  const app = output.get('src/app.js');
  const html = output.get('src/index.html');
  assert.equal(source.get('src/app.js'), originalApp);
  assert.equal(source.get('src/index.html'), originalHtml);
  assert.match(app, /window\.__dinoPatch03HistoryGroups\?\.render\(list,state\.history,historySelection\.active\)/);
  assert.doesNotThrow(() => new vm.Script(app));
  assert.ok(html.indexOf('dino-patch03-history-groups.css') < html.indexOf('<script src="app.js"></script>'));
  assert.ok(html.indexOf('dino-patch03-history-groups.js') < html.indexOf('<script src="app.js"></script>'));
  assert.match(html, /id="dinoHistoryGroupToggle"/);
  assert.equal(output.get(RUNTIME_DESTINATION), runtimeSource);
  assert.equal(output.get(STYLE_DESTINATION), styleSource);
  for (const file of ['src/app.js', 'src/index.html']) {
    const transformed = output.get(file);
    assert.equal(transformed.replace(/\r\n/g, '').includes('\n'), false);
  }
});

test('history grouping rejects missing, duplicate, or already-connected anchors and resource collisions', () => {
  const good = hostFiles('\n');
  assert.doesNotThrow(() => applyCandidate(good, runtimeSource, styleSource));
  const missing = hostFiles('\n');
  missing.set('src/app.js', 'const noHistory = true;');
  assert.throws(() => applyCandidate(missing, runtimeSource, styleSource), /supported host anchor/);
  const duplicate = hostFiles('\n');
  duplicate.set('src/index.html', '<button id="selectHistory" class="text-btn">선택</button><button id="selectHistory" class="text-btn">선택</button><script src="app.js"></script>');
  assert.throws(() => applyCandidate(duplicate, runtimeSource, styleSource), /supported host anchor/);
  const connected = hostFiles('\n');
  connected.set('src/app.js', `${connected.get('src/app.js')}\ndinoPatch03HistoryGroups.render(`);
  assert.throws(() => applyCandidate(connected, runtimeSource, styleSource), /already connected/);
  const collision = hostFiles('\n');
  collision.set(RUNTIME_DESTINATION, 'existing');
  assert.throws(() => applyCandidate(collision, runtimeSource, styleSource), /resource destination already exists/);
});

test('six Patch 03 validation candidates compose against a pinned official host without mutating source files', t => {
  const configuredArchivePath = process.env.DINO_PATCH03_OFFICIAL_ASAR;
  const archivePath = configuredArchivePath || path.join(__dirname, '..', 'validation-evidence', 'lilacanime-v0.5.67-official-source', 'app.asar');
  if (!fs.existsSync(archivePath)) {
    t.skip('Set DINO_PATCH03_OFFICIAL_ASAR to a fixed-hash official app.asar or provide the pinned v0.5.67 validation archive.');
    return;
  }
  const bytes = fs.readFileSync(archivePath);
  const expectedSha256 = configuredArchivePath ? OFFICIAL_V0568_ASAR_SHA256 : OFFICIAL_ASAR_SHA256;
  const expectedVersion = configuredArchivePath ? '0.5.68' : '0.5.67';
  assert.equal(crypto.createHash('sha256').update(bytes).digest('hex').toUpperCase(), expectedSha256);
  const asar = require('@electron/asar');
  const packageJson = JSON.parse(asar.extractFile(archivePath, 'package.json').toString('utf8'));
  assert.equal(packageJson.version, expectedVersion);
  const source = new Map([
    ['src/app.js', asar.extractFile(archivePath, 'src/app.js').toString('utf8')],
    ['src/weekly-schedule.js', asar.extractFile(archivePath, 'src/weekly-schedule.js').toString('utf8')],
    ['src/index.html', asar.extractFile(archivePath, 'src/index.html').toString('utf8')],
    ['electron/catalog-browser.cjs', asar.extractFile(archivePath, 'electron/catalog-browser.cjs').toString('utf8')],
  ]);
  if (expectedVersion === '0.5.68') {
    const html = source.get('src/index.html');
    const app = source.get('src/app.js');
    const schedule = source.get('src/weekly-schedule.js');
    const player = asar.extractFile(archivePath, 'src/player.js').toString('utf8');
    assert.match(html, /id="historyList"/, 'the official history view remains the host for grouped records');
    assert.doesNotMatch(html + app, /dinoHistoryGroupToggle|history-work-group/, 'history grouping is not already provided by the official host');
    assert.match(html, /id="scheduleSection"/, 'the official weekly schedule remains available');
    assert.doesNotMatch(html + schedule, /scheduleSort|schedule-sort/, 'the candidate can add schedule sorting without duplicating an official sort control');
    assert.match(html, /id="psSeekSeconds"/, 'official configurable player seek controls stay intact');
    assert.match(player, /seekPlayer/, 'official keyboard seek behavior stays intact');
    assert.match(html, /id="subtitleTracks"/, 'official subtitle track controls stay intact');
    assert.match(app, /function renderRelated\(/, 'the related-works candidate extends the existing official entry point');
  }
  const originals = new Map(source);
  const genreHelper = fs.readFileSync(path.join(__dirname, '..', 'patches', 'patch03', 'modules', 'korean-genre-labels.js'), 'utf8');
  const tagHelper = fs.readFileSync(path.join(__dirname, '..', 'patches', 'patch03', 'modules', 'korean-catalog-tags.js'), 'utf8');
  const dragHelper = fs.readFileSync(path.join(__dirname, '..', 'patches', 'patch03', 'modules', 'home-rail-drag.js'), 'utf8');
  const { applyCandidate: applyGenre } = require('../patches/patch03/modules/korean-genre-labels.candidate.cjs');
  const { applyCandidate: applyTags } = require('../patches/patch03/modules/korean-catalog-tags.candidate.cjs');
  const { applyCandidate: applyDrag } = require('../patches/patch03/modules/home-rail-drag.candidate.cjs');

  let output = applyGenre(source, genreHelper);
  output = applyTags(output, tagHelper);
  output = applyDrag(output, dragHelper);
  output = applyCandidate(output, runtimeSource, styleSource);
  output = applyWeeklySort(output, weeklySortSource, weeklySortStyle);
  output = applyRelatedWorks(output, relatedWorksSource, relatedWorksStyle);

  for (const [name, original] of originals) assert.equal(source.get(name), original, `${name} input stays immutable`);
  for (const file of [
    'src/dino-patch03-korean-genre.js',
    'electron/dino-patch03-korean-tags.cjs',
    'src/dino-patch03-home-rail-drag.js',
    RUNTIME_DESTINATION,
    STYLE_DESTINATION,
    SCRIPT_DESTINATION,
    WEEKLY_SORT_STYLE_DESTINATION,
    RELATED_WORKS_RUNTIME,
    RELATED_WORKS_STYLE,
  ]) assert.ok(output.has(file), `composed archive includes ${file}`);
  for (const file of output.keys()) {
    if (/\.(?:c?js)$/.test(file) && !originals.has(file)) {
      assert.doesNotThrow(() => new vm.Script(output.get(file), { filename: file }), `${file} must parse`);
    }
  }
  const app = output.get('src/app.js');
  const html = output.get('src/index.html');
  assert.doesNotThrow(() => new vm.Script(app));
  assert.ok(html.indexOf('dino-patch03-korean-genre.js') < html.indexOf('<script src="app.js"></script>'));
  assert.ok(html.indexOf('dino-patch03-home-rail-drag.js') < html.indexOf('<script src="app.js"></script>'));
  assert.ok(html.indexOf('dino-patch03-history-groups.js') < html.indexOf('<script src="app.js"></script>'));
  assert.ok(html.indexOf(SCRIPT_DESTINATION.slice(4)) < html.indexOf('weekly-schedule.js'));
  assert.ok(html.indexOf(RELATED_WORKS_RUNTIME.slice(4)) < html.indexOf('<script src="app.js"></script>'));
  assert.ok(html.indexOf(RELATED_WORKS_STYLE.slice(4)) < html.indexOf('<script src="app.js"></script>'));
  assert.doesNotThrow(() => new vm.Script(output.get('src/weekly-schedule.js'), { filename: 'src/weekly-schedule.js' }));
  assert.doesNotThrow(() => new vm.Script(output.get('electron/catalog-browser.cjs'), { filename: 'electron/catalog-browser.cjs' }));
  for (const name of ['src/app.js', 'src/index.html', 'src/weekly-schedule.js', 'electron/catalog-browser.cjs']) {
    const text = output.get(name);
    assert.equal(text.replace(/\r\n/g, '').includes('\n'), false, `${name} keeps its original line endings`);
  }
});

class FakeElement {
  constructor(tagName = 'div') {
    this.tagName = tagName;
    this.children = [];
    this.attributes = new Map();
    this.listeners = new Map();
    this.hidden = false;
    this.textContent = '';
  }
  append(...children) { this.children.push(...children); }
  replaceChildren(...children) { this.children = [...children]; }
  addEventListener(type, callback) {
    const listeners = this.listeners.get(type) || [];
    listeners.push(callback);
    this.listeners.set(type, listeners);
  }
  setAttribute(name, value) { this.attributes.set(name, String(value)); }
  click() {
    for (const callback of this.listeners.get('click') || []) callback({ stopPropagation() {} });
  }
}

function loadHistoryHelper(enabled = true) {
  const toggle = new FakeElement('button');
  const storage = new Map([['dinoPatch03.historyGroupByWork', String(enabled)]]);
  const context = vm.createContext({
    document: {
      getElementById(id) { return id === 'dinoHistoryGroupToggle' ? toggle : null; },
      createElement(tagName) { return new FakeElement(tagName); },
    },
    localStorage: {
      getItem(key) { return storage.get(key) ?? null; },
      setItem(key, value) { storage.set(key, String(value)); },
    },
  });
  vm.runInContext(runtimeSource, context, { filename: runtimePath });
  return { context, toggle, storage };
}

test('group identity requires provider plus stable work id and does not merge seasons or ambiguous titles', () => {
  const { context } = loadHistoryHelper();
  const entries = [
    { key: 'f-s2-2', anime: { provider: 'reanime', mal_id: '154587' }, episode: { number: 2 } },
    { key: 'other', anime: { provider: 'miruro', mal_id: '154587' }, episode: { number: 1 } },
    { key: 'f-s2-1', anime: { provider: 'reanime', mal_id: '154587' }, episode: { number: 1 } },
    { key: 'f-s3-1', anime: { provider: 'reanime', mal_id: '168371' }, episode: { number: 1 } },
    { key: 'unknown-a', name: 'Same title' },
    { key: 'unknown-b', name: 'Same title' },
    { key: 'reused-id-winter-2024', anime: { provider: 'reanime', id: 'series-shared', season: 'WINTER', year: 2024, type: 'TV' } },
    { key: 'reused-id-winter-2025', anime: { provider: 'reanime', id: 'series-shared', season: 'WINTER', year: 2025, type: 'TV' } },
    { key: 'reused-id-movie', anime: { provider: 'reanime', id: 'series-shared', season: 'WINTER', year: 2024, type: 'MOVIE' } },
    { key: 'reused-id-summer', anime: { provider: 'reanime', id: 'series-shared', season: 'SUMMER', year: 2024, type: 'TV' } },
  ];
  const groups = context.__dinoPatch03HistoryGroups.groupHistoryRecords(entries);
  assert.equal(groups.length, 9);
  assert.equal(groups[0].items.length, 2);
  assert.deepEqual(Array.from(groups[0].indexes), [0, 2]);
  assert.equal(groups[1].items.length, 1, 'same numeric id under another provider stays separate');
  assert.equal(groups[2].items.length, 1, 'a different season id stays separate');
  assert.equal(groups[3].key, null, 'missing stable ids are not merged by title');
  assert.equal(groups[4].key, null, 'same-name works without ids remain separate');
  assert.equal(groups[5].items.length, 1, 'same provider id has its first season/year/format identity');
  assert.equal(groups[6].items.length, 1, 'same provider id in different years remains separate');
  assert.equal(groups[7].items.length, 1, 'same provider id in different formats remains separate');
  assert.equal(groups[8].items.length, 1, 'same provider id in different seasons remains separate');
});

test('only a trusted AniList or MAL work key joins the same work across providers', () => {
  const { context } = loadHistoryHelper();
  const entries = [
    { key: 'reanime', workIdentityKey: 'anilist:154587', anime: { provider: 'reanime', id: 're-1', season: 'FALL', seasonYear: 2023, type: 'TV' } },
    { key: 'miruro', workIdentityKey: 'anilist:154587', anime: { provider: 'miruro', id: 'mi-9', season: 'FALL', seasonYear: 2023, type: 'TV' } },
    { key: 'other-year', workIdentityKey: 'anilist:154587', anime: { provider: 'animenosub', id: 'an-4', season: 'FALL', seasonYear: 2024, type: 'TV' } },
    { key: 'different-work', workIdentityKey: 'mal:52991', anime: { provider: 'animenosub', id: 'an-5', season: 'FALL', seasonYear: 2023, type: 'TV' } },
    { key: 'invalid-external', workIdentityKey: 'anilist:0154587', anime: { provider: 'reanime', id: 'local-7', season: 'FALL', seasonYear: 2023, type: 'TV' } },
    { key: 'invalid-external-peer', workIdentityKey: 'arbitrary:154587', anime: { provider: 'reanime', id: 'local-7', season: 'FALL', seasonYear: 2023, type: 'TV' } },
    { key: 'same-title-without-id', name: 'Frieren' },
  ];

  const groups = context.__dinoPatch03HistoryGroups.groupHistoryRecords(entries);
  assert.equal(groups.length, 5);
  assert.deepEqual(Array.from(groups[0].items, item => item.key), ['reanime', 'miruro']);
  assert.equal(groups[1].items[0].key, 'other-year', 'season/year metadata still separates installments');
  assert.equal(groups[2].items[0].key, 'different-work', 'a different verified external ID stays separate');
  assert.deepEqual(Array.from(groups[3].items, item => item.key), ['invalid-external', 'invalid-external-peer'], 'invalid external keys fall back to the exact local provider ID');
  assert.equal(groups[4].key, null, 'title alone never links a work');
});

test('verified AniList and MAL IDs join provider records without a custom work key, while qualifiers stay distinct', () => {
  const { context } = loadHistoryHelper();
  const entries = [
    { key: 'reanime', anime: { provider: 'reanime', id: 're-1', anilistId: 154587, season: 'FALL', seasonYear: 2023, type: 'TV' } },
    { key: 'miruro', anime: { provider: 'miruro', id: 'mi-8', anilistId: '154587', season: 'FALL', seasonYear: 2023, type: 'TV' } },
    { key: 'animenosub-mal', anime: { provider: 'animenosub', id: 'an-4', malId: 52991, season: 'FALL', seasonYear: 2023, type: 'TV' } },
    { key: 'linkani-mal', anime: { provider: 'linkani', id: 'la-2', malId: '52991', season: 'FALL', seasonYear: 2023, type: 'TV' } },
    { key: 'other-season', anime: { provider: 'reanime', id: 're-2', anilistId: 154587, season: 'SPRING', seasonYear: 2024, type: 'TV' } },
    { key: 'bad-id', anime: { provider: 'reanime', id: 're-3', anilistId: '0154587' } },
    { key: 'same-title', name: 'Frieren' },
  ];

  const groups = context.__dinoPatch03HistoryGroups.groupHistoryRecords(entries);
  assert.equal(groups.length, 5);
  assert.deepEqual(Array.from(groups[0].items, item => item.key), ['reanime', 'miruro']);
  assert.deepEqual(Array.from(groups[1].items, item => item.key), ['animenosub-mal', 'linkani-mal']);
  assert.equal(groups[2].items[0].key, 'other-season', 'season and year still prevent a false merge');
  assert.equal(groups[3].items[0].key, 'bad-id', 'malformed external IDs fall back to provider-scoped identity');
  assert.equal(groups[4].key, null, 'title-only records remain separate');
});

test('a saved external work key that conflicts with the record ID falls back to provider-scoped identity', () => {
  const { context } = loadHistoryHelper();
  const entries = [
    { key: 'conflicting-key', workIdentityKey: 'anilist:154587', anime: { provider: 'reanime', id: 're-1', anilistId: 164110, season: 'FALL', seasonYear: 2023, type: 'TV' } },
    { key: 'key-peer', workIdentityKey: 'anilist:154587', anime: { provider: 'miruro', id: 'mi-9', anilistId: 154587, season: 'FALL', seasonYear: 2023, type: 'TV' } },
    { key: 'direct-id-peer', workIdentityKey: 'anilist:164110', anime: { provider: 'animenosub', id: 'an-4', anilistId: 164110, season: 'FALL', seasonYear: 2023, type: 'TV' } },
  ];

  const groups = context.__dinoPatch03HistoryGroups.groupHistoryRecords(entries);
  assert.equal(groups.length, 3, 'conflicting metadata is not merged across providers');
  assert.equal(groups[0].items[0].key, 'conflicting-key', 'the conflicting record remains separate instead of trusting either cross-provider link');
  assert.equal(groups[0].key.startsWith('provider\u0000reanime\u0000re-1'), true);
  assert.deepEqual(Array.from(groups, group => group.items[0].key).sort(), ['conflicting-key', 'direct-id-peer', 'key-peer']);
});

test('a conflicting saved MAL key also stays provider-scoped', () => {
  const { context } = loadHistoryHelper();
  const entries = [
    { key: 'conflicting-mal-key', workIdentityKey: 'mal:52991', anime: { provider: 'linkani', id: 'la-1', malId: 62000, season: 'SPRING', seasonYear: 2024, type: 'TV' } },
    { key: 'mal-key-peer', workIdentityKey: 'mal:52991', anime: { provider: 'miruro', id: 'mi-2', malId: 52991, season: 'SPRING', seasonYear: 2024, type: 'TV' } },
    { key: 'direct-mal-peer', workIdentityKey: 'mal:62000', anime: { provider: 'animenosub', id: 'an-3', malId: 62000, season: 'SPRING', seasonYear: 2024, type: 'TV' } },
  ];

  const groups = context.__dinoPatch03HistoryGroups.groupHistoryRecords(entries);
  assert.equal(groups.length, 3, 'MAL ID conflicts are not joined through a stale saved key');
  assert.equal(groups[0].key.startsWith('provider\u0000linkani\u0000la-1'), true);
  assert.deepEqual(Array.from(groups, group => group.items[0].key).sort(), ['conflicting-mal-key', 'direct-mal-peer', 'mal-key-peer']);
});

test('conflicting AniList-to-MAL and MAL-to-AniList relationships suppress only ambiguous cross-provider groups', () => {
  const { context } = loadHistoryHelper();
  const entries = [
    { key: 'anilist-shared-mal-900', workIdentityKey: 'anilist:100', anime: { provider: 'reanime', id: 're-1', anilistId: 100, malId: 900, season: 'FALL', seasonYear: 2023, type: 'TV' } },
    { key: 'anilist-shared-mal-901', workIdentityKey: 'anilist:100', anime: { provider: 'miruro', id: 'mi-2', anilistId: 100, malId: 901, season: 'FALL', seasonYear: 2023, type: 'TV' } },
    { key: 'mal-shared-anilist-101', workIdentityKey: 'anilist:101', anime: { provider: 'animenosub', id: 'an-3', anilistId: 101, malId: 900, season: 'FALL', seasonYear: 2023, type: 'TV' } },
    { key: 'ani-only', workIdentityKey: 'anilist:100', anime: { provider: 'linkani', id: 'la-4', anilistId: 100, season: 'FALL', seasonYear: 2023, type: 'TV' } },
    { key: 'consistent-a', workIdentityKey: 'anilist:102', anime: { provider: 'reanime', id: 're-5', anilistId: 102, malId: 902, season: 'SPRING', seasonYear: 2024, type: 'TV' } },
    { key: 'consistent-b', workIdentityKey: 'mal:902', anime: { provider: 'miruro', id: 'mi-6', anilistId: 102, malId: 902, season: 'SPRING', seasonYear: 2024, type: 'TV' } },
  ];

  const groups = context.__dinoPatch03HistoryGroups.groupHistoryRecords(entries);
  assert.equal(groups.length, 5, 'ambiguous ID relationships stay provider-scoped while a consistent pair still groups');
  assert.deepEqual(Array.from(groups.slice(0, 4), group => group.items[0].key), [
    'anilist-shared-mal-900', 'anilist-shared-mal-901', 'mal-shared-anilist-101', 'ani-only'
  ]);
  assert.deepEqual(Array.from(groups[4].items, item => item.key), ['consistent-a', 'consistent-b']);
});

test('group history puts each work latest record first and orders groups by latest update without mutating storage', () => {
  const { context } = loadHistoryHelper();
  const entries = [
    { key: 'work-a-old', updated: 10, anime: { provider: 'reanime', id: 'a' }, episode: { number: 1 } },
    { key: 'work-b-latest', updated: 50, anime: { provider: 'reanime', id: 'b' }, episode: { number: 5 } },
    { key: 'work-a-latest', updated: 40, anime: { provider: 'reanime', id: 'a' }, episode: { number: 4 } },
    { key: 'work-b-old', updated: 20, anime: { provider: 'reanime', id: 'b' }, episode: { number: 2 } },
  ];
  const before = JSON.stringify(entries);
  const groups = context.__dinoPatch03HistoryGroups.groupHistoryRecords(entries);
  assert.deepEqual(Array.from(groups, group => group.items[0].key), ['work-b-latest', 'work-a-latest']);
  assert.deepEqual(Array.from(groups[1].indexes), [2, 0]);
  assert.deepEqual(Array.from(groups[0].items, item => item.episode.number), [5, 2]);
  assert.equal(JSON.stringify(entries), before, 'group sorting does not mutate saved records');
});

test('group mode preserves every episode card, opens prior records, and is disabled during bulk selection', () => {
  const { context, toggle } = loadHistoryHelper();
  const entries = [
    { key: 'latest', anime: { provider: 'reanime', mal_id: '154587' }, episode: { number: 3 } },
    { key: 'other', anime: { provider: 'miruro', mal_id: '168371' }, episode: { number: 1 } },
    { key: 'older', anime: { provider: 'reanime', mal_id: '154587' }, episode: { number: 2 } },
  ];
  const list = new FakeElement('div');
  const rows = entries.map((_, index) => Object.assign(new FakeElement('article'), { historyIndex: index }));
  list.replaceChildren(...rows);
  const render = context.__dinoPatch03HistoryGroups.render;
  render(list, entries, false);
  assert.equal(list.children.length, 2);
  const grouped = list.children[0];
  assert.equal(grouped.className, 'history-work-group');
  const details = grouped.children[1];
  assert.equal(details.children.length, 1);
  assert.equal(details.children[0], rows[2]);
  const expand = grouped.children[0].children[1];
  assert.equal(expand.attributes.get('aria-expanded'), 'false');
  expand.click();
  assert.equal(details.hidden, false);
  assert.equal(expand.attributes.get('aria-expanded'), 'true');
  assert.equal(rows.length, entries.length, 'the renderer keeps the original record nodes');

  const withoutWork = [entries[1]];
  const singleList = new FakeElement('div');
  singleList.replaceChildren(Object.assign(new FakeElement('article'), { historyIndex: 0 }));
  render(singleList, withoutWork, false);
  const restoredList = new FakeElement('div');
  restoredList.replaceChildren(...entries.map((_, index) => Object.assign(new FakeElement('article'), { historyIndex: index })));
  render(restoredList, entries, false);
  assert.equal(restoredList.children[0].children[0].children[1].attributes.get('aria-expanded'), 'false',
    'open-group state for removed history is discarded instead of accumulating or reopening later');

  const selectionList = new FakeElement('div');
  selectionList.replaceChildren(...entries.map((_, index) => Object.assign(new FakeElement('article'), { historyIndex: index })));
  render(selectionList, entries, true);
  assert.equal(selectionList.children.length, entries.length);
  assert.equal(toggle.disabled, true);
  assert.equal(toggle.attributes.get('aria-pressed'), 'true');
});
