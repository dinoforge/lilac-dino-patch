'use strict';

const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const asar = require('@electron/asar');

const OFFICIAL_ASAR_SHA256 = '5C48586F0DC7A2F00A099315D8915813590DA25533B0E6861B32A6E139A89786';
const DEFAULT_OFFICIAL_ASAR = path.resolve(
  __dirname,
  '..',
  'validation-evidence',
  'lilacanime-v0.5.67-official-source',
  'app.asar'
);
const OFFICIAL_ASAR = process.env.DINO_PATCH03_OFFICIAL_ASAR || DEFAULT_OFFICIAL_ASAR;

async function sha256File(filePath) {
  const hash = crypto.createHash('sha256');
  for await (const chunk of fs.createReadStream(filePath)) hash.update(chunk);
  return hash.digest('hex').toUpperCase();
}

function buildFakeDom(size) {
  let listQueryCalls = 0;
  let listCandidateVisits = 0;
  let descendantQueryCalls = 0;
  let descendantCandidateVisits = 0;
  const list = {
    nodeType: 1,
    matches: () => false,
    querySelectorAll() {
      listQueryCalls += 1;
      const result = cards.flatMap(card => [card, ...card.children]);
      listCandidateVisits += result.length;
      return result;
    }
  };

  function element(className, parentElement) {
    const attributes = new Set();
    return {
      nodeType: 1,
      className,
      parentElement,
      children: [],
      tabIndex: -1,
      matches(selector) {
        return selector.includes(`.${className}`);
      },
      hasAttribute(name) {
        return attributes.has(name);
      },
      setAttribute(name) {
        attributes.add(name);
      },
      querySelectorAll() {
        descendantQueryCalls += 1;
        descendantCandidateVisits += this.children.length;
        return this.children;
      }
    };
  }

  const cards = Array.from({ length: size }, () => {
    const card = element('anime-card', list);
    card.children.push(element('episode-row', card));
    return card;
  });
  return {
    list,
    cards,
    stats: () => ({
      listQueryCalls,
      listCandidateVisits,
      descendantQueryCalls,
      descendantCandidateVisits
    })
  };
}

function runObserver(helperSource, observerSource, size) {
  const dom = buildFakeDom(size);
  const holder = {};
  class CapturedMutationObserver {
    constructor(callback) {
      this.callback = callback;
      holder.observer = this;
    }
    observe() {
      return this;
    }
  }
  const document = { body: dom.list };
  new Function('document', 'MutationObserver', `${helperSource}\n${observerSource}`)(
    document,
    CapturedMutationObserver
  );
  assert.ok(holder.observer, 'observer source should register exactly as the official runtime does');
  holder.observer.callback([{ addedNodes: dom.cards }]);
  return { ...dom.stats(), cards: dom.cards };
}

test('official v0.5.67 remote-focus observer batch rescan is reproducible and bounded by new subtrees', {
  skip: !fs.existsSync(OFFICIAL_ASAR) ? `official ASAR not available: ${OFFICIAL_ASAR}` : false
}, async t => {
  assert.equal(await sha256File(OFFICIAL_ASAR), OFFICIAL_ASAR_SHA256, 'official source archive must match its provenance SHA-256');
  const source = asar.extractFile(OFFICIAL_ASAR, 'src/player.js').toString('utf8').replace(/\r\n/g, '\n');
  const helperStart = source.indexOf('function makeRemoteFocusable(root = document) {');
  assert.notEqual(helperStart, -1, 'official focus helper should exist');
  const helperEnd = source.indexOf('\n}', helperStart);
  assert.notEqual(helperEnd, -1, 'official focus helper should close normally');
  const originalHelper = source.slice(helperStart, helperEnd + 2);
  const observerLines = source.split('\n').map(line => line.trim()).filter(line =>
    line.startsWith('new MutationObserver(records => {')
      && line.includes('makeRemoteFocusable(node.parentElement || node)')
  );
  assert.equal(observerLines.length, 1, 'the reviewed parent-rescan observer anchor must be unique');
  assert.match(originalHelper, /root\.querySelectorAll\('\.anime-card, \.continue-card/);

  const fixedHelper = [
    'function makeRemoteFocusable(root = document) {',
    "  const selector = '.anime-card, .continue-card, .history-card, .download-card, .episode-row, .schedule-card, article[data-id]';",
    '  const mark = el => {',
    "    if (el.hasAttribute('data-remote-card')) return;",
    "    el.setAttribute('data-remote-card', ''); if (!el.hasAttribute('tabindex')) el.tabIndex = 0;",
    '  };',
    '  if (root.nodeType === 1 && root.matches(selector)) mark(root);',
    '  root.querySelectorAll(selector).forEach(mark);',
    '}'
  ].join('\n');
  const fixedObserver = [
    'new MutationObserver(records => {',
    '  for (const record of records) for (const node of record.addedNodes) if (node.nodeType === 1) makeRemoteFocusable(node);',
    '}).observe(document.body, { childList: true, subtree: true });'
  ].join('\n');

  for (const size of [100, 500, 1000]) {
    const before = runObserver(originalHelper, observerLines[0], size);
    const after = runObserver(fixedHelper, fixedObserver, size);
    assert.equal(before.listQueryCalls, size);
    assert.equal(before.listCandidateVisits, size * size * 2, 'the original callback rescans every card and episode for every added card');
    assert.equal(after.listQueryCalls, 0, 'the fixed callback must not rescan the shared parent list');
    assert.equal(after.listCandidateVisits, 0);
    assert.equal(after.descendantCandidateVisits, size, 'the fixed callback visits only each new card subtree');
    assert.ok(after.cards.every(card => card.tabIndex === 0 && card.hasAttribute('data-remote-card')));
    assert.ok(after.cards.every(card => card.children[0].tabIndex === 0 && card.children[0].hasAttribute('data-remote-card')));
    t.diagnostic(`${size} cards: official parent candidates ${before.listCandidateVisits}; scoped fix list candidates ${after.listCandidateVisits}, new subtree candidates ${after.descendantCandidateVisits}`);
  }
});
