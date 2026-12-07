'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');

const DEFAULT_MAX_BYTES = 128 * 1024 * 1024;
const DEFAULT_MAX_ENTRY_BYTES = 16 * 1024 * 1024;
const DEFAULT_TTL_MS = 5 * 60 * 1000;
const MAX_TTL_MS = 24 * 60 * 60 * 1000;
const SENSITIVE_QUERY_KEY = /^(?:token|access_token|auth|authorization|sig|signature|expires?|expiry|policy|key-pair-id|jwt|session|hdnts|x-amz-.+|x-goog-.+)$/i;
const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);

function headerValue(headers, name) {
  for (const [key, value] of Object.entries(headers || {})) {
    if (key.toLowerCase() === name.toLowerCase()) return String(value || '');
  }
  return '';
}

function hasByteRange(rangeStart, rangeEnd) {
  const start = Number(rangeStart);
  const end = Number(rangeEnd);
  return (Number.isFinite(start) && start > 0) || (Number.isFinite(end) && end > 0) ||
    (Number.isFinite(start) && Number.isFinite(end) && end > start);
}

function cacheKey(url, namespace = '', allowLoopbackHttp = false) {
  let parsed;
  try { parsed = new URL(String(url)); } catch { return null; }
  if (parsed.username || parsed.password) return null;
  const isLoopback = LOOPBACK_HOSTS.has(parsed.hostname.toLowerCase());
  if (parsed.protocol !== 'https:' && !(allowLoopbackHttp && parsed.protocol === 'http:' && isLoopback)) return null;
  if (parsed.protocol === 'https:' && isLoopback) return null;
  if ([...parsed.searchParams.keys()].some(key => SENSITIVE_QUERY_KEY.test(key))) return null;
  if (typeof namespace !== 'string' || namespace.length < 1 || namespace.length > 512) return null;
  return crypto.createHash('sha256').update(namespace, 'utf8').update('\0').update(parsed.href, 'utf8').digest('hex');
}

function cachePolicy(record, maxEntryBytes, defaultTtlMs, allowLoopbackHttp) {
  const key = cacheKey(record.url, record.namespace, allowLoopbackHttp);
  if (!key || Number(record.status) !== 200 || hasByteRange(record.rangeStart, record.rangeEnd) ||
      String(record.contentRange || '').trim() || String(record.vary || '').trim() ||
      String(record.setCookie || '').trim() || !Number.isSafeInteger(record.size) ||
      record.size <= 0 || record.size > maxEntryBytes) return null;

  const headers = record.requestHeaders || {};
  if (headerValue(headers, 'authorization') || headerValue(headers, 'cookie') || headerValue(headers, 'range')) return null;

  const directives = new Map(String(record.cacheControl || '').split(',').map(part => {
    const [name, ...rest] = part.trim().split('=');
    return [name.toLowerCase(), rest.join('=').trim().replace(/^"|"$/g, '')];
  }).filter(([name]) => name));
  if (directives.has('no-store') || directives.has('no-cache') || directives.has('private') || !directives.has('public')) return null;

  const maxAgeText = directives.get('max-age');
  const maxAge = maxAgeText == null ? null : Number(maxAgeText);
  if (maxAge != null && (!Number.isFinite(maxAge) || maxAge <= 0)) return null;
  const ttlMs = Math.min(maxAge == null ? defaultTtlMs : maxAge * 1000, MAX_TTL_MS);
  return ttlMs > 0 ? { key, ttlMs } : null;
}

class HlsSegmentDiskCache {
  constructor({ root, maxBytes = DEFAULT_MAX_BYTES, maxEntryBytes = DEFAULT_MAX_ENTRY_BYTES,
    defaultTtlMs = DEFAULT_TTL_MS, allowLoopbackHttp = false, now = Date.now } = {}) {
    if (typeof root !== 'string' || !root.trim()) throw new TypeError('cache root is required');
    this.root = path.resolve(root);
    this.maxBytes = Math.max(1, Number(maxBytes) || DEFAULT_MAX_BYTES);
    this.maxEntryBytes = Math.max(1, Math.min(Number(maxEntryBytes) || DEFAULT_MAX_ENTRY_BYTES, this.maxBytes));
    this.defaultTtlMs = Math.max(1000, Math.min(Number(defaultTtlMs) || DEFAULT_TTL_MS, MAX_TTL_MS));
    this.allowLoopbackHttp = Boolean(allowLoopbackHttp);
    this.now = now;
    this.readyPromise = null;
    this.writeChain = Promise.resolve();
    this.entries = new Map();
    this.totalBytes = 0;
  }

  paths(key) {
    return { data: path.join(this.root, `${key}.seg`), meta: path.join(this.root, `${key}.json`) };
  }

  async initialize() {
    if (!this.readyPromise) this.readyPromise = (async () => {
      await fs.mkdir(this.root, { recursive: true });
      for (const name of await fs.readdir(this.root)) {
        if (/^[a-f0-9]{64}\.seg\.part-[\w-]+$/i.test(name) || /^[a-f0-9]{64}\.json\.part-[\w-]+$/i.test(name)) {
          await fs.rm(path.join(this.root, name), { force: true }).catch(() => {});
        }
      }
      await this.loadIndex();
    })();
    return this.readyPromise;
  }

  async loadIndex() {
    const names = await fs.readdir(this.root);
    const metadataKeys = new Set();
    for (const name of names) {
      if (!/^[a-f0-9]{64}\.json$/i.test(name)) continue;
      const key = name.slice(0, -5);
      metadataKeys.add(key);
      const { data, meta } = this.paths(key);
      try {
        const [record, dataStat, metaStat] = await Promise.all([
          fs.readFile(meta, 'utf8').then(JSON.parse), fs.lstat(data), fs.lstat(meta),
        ]);
        if (dataStat.isSymbolicLink() || metaStat.isSymbolicLink() || !dataStat.isFile() || !metaStat.isFile() ||
            record?.version !== 1 || record.key !== key || !Number.isSafeInteger(record.size) ||
            record.size <= 0 || record.size > this.maxEntryBytes || dataStat.size !== record.size ||
            !Number.isFinite(record.expiresAt) || record.expiresAt <= this.now()) {
          await this.removeKey(key);
          continue;
        }
        this.entries.set(key, { size: dataStat.size, expiresAt: record.expiresAt, lastUsedAt: Number(record.lastUsedAt) || 0, createdAt: Number(record.createdAt) || 0 });
        this.totalBytes += dataStat.size;
      } catch {
        await this.removeKey(key).catch(() => {});
      }
    }
    for (const name of names) {
      if (!/^[a-f0-9]{64}\.seg$/i.test(name)) continue;
      const key = name.slice(0, -4);
      if (!metadataKeys.has(key)) await fs.rm(path.join(this.root, name), { force: true }).catch(() => {});
    }
    await this.evict();
  }

  async atomicWrite(file, bytes) {
    const temp = `${file}.part-${process.pid}-${crypto.randomBytes(6).toString('hex')}`;
    try {
      await fs.writeFile(temp, bytes, { flag: 'wx' });
      await fs.rename(temp, file);
    } finally {
      await fs.rm(temp, { force: true }).catch(() => {});
    }
  }

  async get(url, options = {}) {
    const key = cacheKey(url, options.namespace, this.allowLoopbackHttp);
    if (!key || hasByteRange(options.rangeStart, options.rangeEnd) ||
        headerValue(options.requestHeaders, 'authorization') || headerValue(options.requestHeaders, 'cookie') ||
        headerValue(options.requestHeaders, 'range')) return null;
    await this.initialize();
    const entry = this.entries.get(key);
    if (!entry) return null;
    if (entry.expiresAt <= this.now()) { await this.removeKey(key); return null; }
    const { data, meta } = this.paths(key);
    try {
      const [recordText, dataStat] = await Promise.all([fs.readFile(meta, 'utf8'), fs.lstat(data)]);
      const record = JSON.parse(recordText);
      if (dataStat.isSymbolicLink() || !dataStat.isFile() || record?.version !== 1 || record.key !== key ||
          record.size !== dataStat.size || record.size !== entry.size || record.expiresAt <= this.now()) {
        await this.removeKey(key);
        return null;
      }
      const bytes = await fs.readFile(data);
      if (crypto.createHash('sha256').update(bytes).digest('hex') !== record.sha256) {
        await this.removeKey(key);
        return null;
      }
      entry.lastUsedAt = this.now();
      // A view avoids another renderer-process copy before Electron structured-clones the IPC result.
      return new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    } catch {
      await this.removeKey(key).catch(() => {});
      return null;
    }
  }

  async put(record = {}) {
    const bytes = record.data instanceof Uint8Array ? Buffer.from(record.data.buffer, record.data.byteOffset, record.data.byteLength)
      : Buffer.isBuffer(record.data) ? record.data
      : record.data instanceof ArrayBuffer ? Buffer.from(record.data) : null;
    if (!bytes) return false;
    const policy = cachePolicy({ ...record, size: bytes.byteLength }, this.maxEntryBytes, this.defaultTtlMs, this.allowLoopbackHttp);
    if (!policy) return false;
    await this.initialize();
    const task = async () => {
      const { data, meta } = this.paths(policy.key);
      const now = this.now();
      const metadata = {
        version: 1, key: policy.key, size: bytes.byteLength,
        sha256: crypto.createHash('sha256').update(bytes).digest('hex'),
        createdAt: now, lastUsedAt: now, expiresAt: now + policy.ttlMs,
      };
      try {
        await this.atomicWrite(data, bytes);
        await this.atomicWrite(meta, Buffer.from(JSON.stringify(metadata), 'utf8'));
        const previous = this.entries.get(policy.key);
        if (previous) this.totalBytes -= previous.size;
        this.entries.set(policy.key, { size: bytes.byteLength, expiresAt: metadata.expiresAt, lastUsedAt: now, createdAt: now });
        this.totalBytes += bytes.byteLength;
        await this.evict();
        return true;
      } catch {
        await this.removeKey(policy.key).catch(() => {});
        return false;
      }
    };
    const pending = this.writeChain.then(task, task);
    this.writeChain = pending.then(() => undefined, () => undefined);
    return pending;
  }

  async removeKey(key) {
    const previous = this.entries.get(key);
    if (previous) { this.entries.delete(key); this.totalBytes = Math.max(0, this.totalBytes - previous.size); }
    const { data, meta } = this.paths(key);
    await Promise.all([fs.rm(data, { force: true }), fs.rm(meta, { force: true })]);
  }

  async evict() {
    const now = this.now();
    for (const [key, entry] of this.entries) if (entry.expiresAt <= now) await this.removeKey(key);
    if (this.totalBytes <= this.maxBytes) return;
    const oldestFirst = [...this.entries.entries()].sort((a, b) => a[1].lastUsedAt - b[1].lastUsedAt || a[1].createdAt - b[1].createdAt);
    for (const [key] of oldestFirst) {
      if (this.totalBytes <= this.maxBytes) break;
      await this.removeKey(key);
    }
  }

  async usage() {
    await this.initialize();
    return { entries: this.entries.size, bytes: this.totalBytes, maxBytes: this.maxBytes };
  }
}

module.exports = { HlsSegmentDiskCache, cacheKey, hasByteRange };
