const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '../electron/main.cjs'), 'utf8');
const helperStart = source.indexOf('function linkkfDnsFailure(');
const start = source.indexOf('async function linkkfFetch(', helperStart);
const end = source.indexOf('\nfunction linkkfImage(', start);
assert.ok(helperStart >= 0 && start > helperStart && end > start, 'Linkkf DNS and fetch helpers are present');
const helpers = `${source.slice(helperStart, start)}${source.slice(start, end)}`;

for (const code of ['ENOTFOUND', 'EAI_AGAIN']) {
  test(`Linkkf ${code} is classified immediately for the catalog fallback`, async () => {
    let requests = 0;
    const context = vm.createContext({
      AbortController,
      setTimeout,
      clearTimeout,
      LINKKF_UA: 'test-agent',
      LINKKF_WEB: 'https://linkkf.test',
      fetch: async () => {
        requests++;
        throw new TypeError('fetch failed', { cause: Object.assign(new Error('DNS lookup failed'), { code }) });
      }
    });
    vm.runInContext(`${helpers}\nthis.lookup=linkkfFetch;`, context);
    await assert.rejects(context.lookup('https://linkkf.test/tags', 1000), error => {
      assert.equal(error.code, 'LINKKF_DNS');
      assert.match(error.message, /링크애니/);
      return true;
    });
    assert.equal(requests, 1, 'DNS failure should not repeat an impossible request');
  });

  test(`Linkkf nested ${code} is classified without an extra network attempt`, async () => {
    let requests = 0;
    const nested = Object.assign(new Error('resolver failed'), { code });
    const aggregate = new AggregateError([nested], 'connection attempts failed');
    const context = vm.createContext({
      AbortController, AggregateError, setTimeout, clearTimeout,
      LINKKF_UA: 'test-agent', LINKKF_WEB: 'https://linkkf.test',
      fetch: async () => { requests++; throw new TypeError('fetch failed', { cause: aggregate }); }
    });
    vm.runInContext(`${helpers}\nthis.lookup=linkkfFetch;`, context);
    await assert.rejects(context.lookup('https://linkkf.test/tags', 1000), error => error.code === 'LINKKF_DNS');
    assert.equal(requests, 1, 'nested DNS failures must not consume the HTTP retry budget');
  });
}

test('Linkkf HTTP errors retain their status and classification after the official retry budget', async () => {
  let requests = 0;
  const context = vm.createContext({
    AbortController,
    setTimeout: (callback, delay) => { if (delay < 1000) queueMicrotask(callback); return 1; },
    clearTimeout: () => {},
    LINKKF_UA: 'test-agent',
    LINKKF_WEB: 'https://linkkf.test',
    fetch: async () => { requests++; return { ok: false, status: 503 }; }
  });
  vm.runInContext(`${helpers}\nthis.lookup=linkkfFetch;`, context);
  await assert.rejects(context.lookup('https://linkkf.test/tags', 1000), error => {
    assert.equal(error.code, 'LINKKF_HTTP');
    assert.equal(error.status, 503);
    assert.match(error.message, /HTTP 503/);
    return true;
  });
  assert.equal(requests, 3, 'the helper keeps its existing bounded three-attempt HTTP policy');
});
