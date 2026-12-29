const HEADER_NAMES = new Set(['referer', 'origin', 'user-agent', 'cookie', 'authorization']);

function allowedHeaders(source) {
  const headers = {};
  for (const [name, value] of Object.entries(source || {})) {
    if (HEADER_NAMES.has(name.toLowerCase()) && value != null && String(value)) headers[name] = String(value);
  }
  return headers;
}

function isLoopback(hostname) {
  const host = String(hostname || '').toLowerCase().replace(/^\[|\]$/g, '');
  return host === 'localhost' || host === '::1' || /^127(?:\.\d{1,3}){3}$/.test(host);
}

function requestOrigin(value, base) {
  try {
    const url = base ? new URL(String(value), base) : new URL(String(value));
    if (!['http:', 'https:'].includes(url.protocol) || !url.hostname || url.username || url.password || isLoopback(url.hostname)) return '';
    return url.origin;
  } catch { return ''; }
}

function mediaOriginsFromEvidence({ playlists = [], observedUrls = [] } = {}) {
  const origins = new Set();
  const add = (value, base) => {
    const origin = requestOrigin(value, base);
    if (origin) origins.add(origin);
  };
  for (const url of observedUrls) add(url);
  for (const playlist of playlists) {
    const base = String(playlist?.baseUrl || '');
    if (!base) continue;
    add(base);
    for (const line of String(playlist?.text || '').split(/\r?\n/)) {
      const value = line.trim();
      if (!value) continue;
      if (!value.startsWith('#')) add(value, base);
      for (const match of value.matchAll(/\bURI\s*=\s*(?:"([^"]+)"|'([^']+)')/gi)) add(match[1] || match[2], base);
    }
  }
  return [...origins].sort();
}

function createPlayerStreamHeaders() {
  let generation = 0, fallback = null, fallbackOrigin = '';
  const fallbackOrigins = new Set(), byOrigin = new Map();

  function begin() {
    generation++;
    fallback = null;
    fallbackOrigin = '';
    fallbackOrigins.clear();
    byOrigin.clear();
    return generation;
  }

  function complete(requestId, provider, stream) {
    if (requestId !== generation || !stream || typeof stream !== 'object') return false;

    let url;
    try { url = new URL(String(stream.url || '')); } catch { return true; }
    if (!['http:', 'https:'].includes(url.protocol) || !url.hostname || url.username || url.password || isLoopback(url.hostname)) return true;

    const headers = allowedHeaders(stream.headers);
    if (stream.referer && !Object.keys(headers).some(name => name.toLowerCase() === 'referer')) headers.Referer = String(stream.referer);
    if (Object.keys(headers).length) byOrigin.set(url.origin, headers);
    if (['miruro', 'ohli24'].includes(provider) && Object.keys(headers).length) {
      fallback = headers;
      fallbackOrigin = url.origin;
      fallbackOrigins.add(url.origin);
      for (const value of Array.isArray(stream.mediaOrigins) ? stream.mediaOrigins.slice(0, 128) : []) {
        const origin = requestOrigin(value);
        if (origin) fallbackOrigins.add(origin);
      }
    }
    return true;
  }

  function forRequest(target, useFallback = false) {
    const origin = requestOrigin(target);
    if (!origin) return null;
    const direct = byOrigin.get(origin);
    if (direct) return direct;
    if (!useFallback || !fallback || !fallbackOrigins.has(origin)) return null;
    if (origin === fallbackOrigin) return fallback;
    return Object.fromEntries(Object.entries(fallback).filter(([name]) => !['cookie', 'authorization'].includes(name.toLowerCase())));
  }

  function hasFallback(target) {
    const origin = requestOrigin(target);
    return Boolean(fallback && origin && fallbackOrigins.has(origin));
  }

  return { begin, complete, forRequest, hasFallback, mediaOriginsFromEvidence };
}

module.exports = { createPlayerStreamHeaders, mediaOriginsFromEvidence };
