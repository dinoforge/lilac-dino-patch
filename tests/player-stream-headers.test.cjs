const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { test } = require('node:test');
const { createPlayerStreamHeaders, mediaOriginsFromEvidence } = require('../electron/player-stream-headers.cjs');

const mainSource = fs.readFileSync(path.join(__dirname, '../electron/main.cjs'), 'utf8');
const appSource = fs.readFileSync(path.join(__dirname, '../src/app.js'), 'utf8');

test('starting a newer provider resolve clears previous state and ignores late results', () => {
  const headers = createPlayerStreamHeaders();
  const older = headers.begin();
  headers.complete(older, 'miruro', { url: 'https://old-cdn.example/master.m3u8', headers: { Referer: 'https://old.example/' } });
  assert.ok(headers.hasFallback('https://old-cdn.example/master.m3u8'));

  const current = headers.begin();
  assert.equal(headers.hasFallback('https://old-cdn.example/master.m3u8'), false);
  assert.equal(headers.forRequest('https://old-cdn.example/master.m3u8', true), null);
  assert.equal(headers.complete(older, 'miruro', { url: 'https://old-cdn.example/master.m3u8', headers: { Cookie: 'old=1' } }), false);
  assert.equal(headers.forRequest('https://old-cdn.example/master.m3u8', true), null);

  assert.equal(headers.complete(current, 'reanime', { url: 'https://current-cdn.example/master.m3u8', referer: 'https://reanime.to/' }), true);
  assert.deepEqual(headers.forRequest('https://current-cdn.example/master.m3u8'), { Referer: 'https://reanime.to/' });
  assert.equal(headers.forRequest('https://other-cdn.example/master.m3u8', true), null);
});

test('selected provider headers stay inside the stream manifest origins and credentials stay same-origin', () => {
  const headers = createPlayerStreamHeaders(), requestId = headers.begin();
  headers.complete(requestId, 'miruro', {
    url: 'https://edge-a.example/master.m3u8',
    mediaOrigins: ['https://edge-a.example', 'https://edge-b.example'],
    headers: { Referer: 'https://www.miruro.to/watch/1', Origin: 'https://www.miruro.to', Cookie: 'session=1', Authorization: 'Bearer private', 'Sec-Fetch-Site': 'cross-site' }
  });
  assert.deepEqual(headers.forRequest('https://edge-a.example/segment.m4s'), {
    Referer: 'https://www.miruro.to/watch/1', Origin: 'https://www.miruro.to', Cookie: 'session=1', Authorization: 'Bearer private'
  });
  assert.deepEqual(headers.forRequest('https://edge-b.example/audio.m4s', true), {
    Referer: 'https://www.miruro.to/watch/1', Origin: 'https://www.miruro.to'
  });
  assert.equal(headers.forRequest('https://unlisted.example/segment.m4s', true), null);
  assert.equal(headers.hasFallback('https://unlisted.example/segment.m4s'), false);
  assert.equal(headers.hasFallback('https://edge-b.example/segment.m4s'), true);
});

test('HLS origin evidence includes referenced playlists, segments, keys and redirects but rejects unsafe schemes', () => {
  const origins = mediaOriginsFromEvidence({
    playlists: [
      { baseUrl: 'https://master.example/live/master.m3u8', text: '#EXT-X-MEDIA:TYPE=AUDIO,URI="https://audio.example/audio.m3u8"\nvariant/720.m3u8' },
      { baseUrl: 'https://media.example/v/720.m3u8', text: '#EXT-X-KEY:METHOD=AES-128,URI="../keys/key.bin"\nsegment-1.m4s\nhttp://legacy.example/segment-2.ts\ndata:video/mp4;base64,AAAA' }
    ],
    observedUrls: ['https://redirect.example/segment-1.m4s', 'http://127.0.0.1:8765/stream.m3u8', 'file:///tmp/stream.m3u8']
  });
  assert.deepEqual(origins, [
    'http://legacy.example',
    'https://audio.example',
    'https://master.example',
    'https://media.example',
    'https://redirect.example'
  ]);
});

test('local proxy URLs are not assigned remote credentials and resolver discovery has no session side effect', () => {
  const headers = createPlayerStreamHeaders(), requestId = headers.begin();
  headers.complete(requestId, 'reanime', {
    url: 'http://127.0.0.1:8765/__flix/abc', headers: { Cookie: 'remote=1' }, referer: 'https://flixcloud.cc/e/abc'
  });
  assert.equal(headers.forRequest('http://127.0.0.1:8765/__flix/abc', true), null);

  const start = mainSource.indexOf('async function resolveStreamPage('), end = mainSource.indexOf('\nfunction simpleTitle(', start);
  assert.ok(start >= 0 && end > start);
  assert.doesNotMatch(mainSource.slice(start, end), /playerStreamHeaders|resolvedStreamHeaders/);
});

test('resolver page probe keeps escaped media URL regex valid after template interpolation', () => {
  const start = mainSource.indexOf('async function resolveStreamPage(');
  const end = mainSource.indexOf('\nfunction simpleTitle(', start);
  const resolver = mainSource.slice(start, end);
  const call = resolver.indexOf('frame.executeJavaScript(`(()=>{document.querySelectorAll');
  assert.ok(call >= 0, 'Missing resolver page probe');
  const templateStart = resolver.indexOf('`', call) + 1;
  const templateEnd = resolver.indexOf('`,true)', templateStart);
  assert.ok(templateStart > 0 && templateEnd > templateStart, 'Missing resolver probe template');
  const body = resolver.slice(templateStart, templateEnd);
  const generatedScript = Function(`return \`${body}\``)();
  assert.doesNotThrow(() => new vm.Script(generatedScript));
});

test('main-player headers are restricted to media requests from the current player and allowed origins', () => {
  const linkStart = mainSource.indexOf("ipcMain.handle('linkkf:resolve'");
  const providerStart = mainSource.indexOf("ipcMain.handle('provider:resolve'");
  const subtitleStart = mainSource.indexOf("ipcMain.handle('provider:subtitle-tracks'", providerStart);
  assert.ok(linkStart >= 0 && providerStart > linkStart && subtitleStart > providerStart);
  const linkHandler = mainSource.slice(linkStart, providerStart);
  const providerHandler = mainSource.slice(providerStart, subtitleStart);
  assert.match(linkHandler, /playerStreamHeaders\.begin\(\)/);
  assert.match(linkHandler, /playerStreamHeaders\.complete\(requestId,'linkkf',stream\)/);
  assert.match(providerHandler, /playerStreamHeaders\.begin\(\)/);
  assert.match(providerHandler, /playerStreamHeaders\.complete\(requestId,episode\?\.provider,stream\)/);
  assert.match(mainSource, /playerStreamHeaders\.hasFallback\(details\.url\)/);
  assert.match(mainSource, /playerStreamHeaders\.forRequest\(details\.url,true\)/);
  assert.match(mainSource, /const isPlayerMedia=\['xhr','media'\]\.includes\(details\.resourceType\).*details\.webContentsId===mainWindow\?\.webContents\?\.id/);
  assert.match(mainSource, /ipcMain\.handle\('stream:use',\s*\(\s*event,\s*episode,\s*stream\s*\)\s*=>\s*\{\s*if\s*\(event\.sender!==mainWindow\?\.webContents\)return false/);
  assert.match(mainSource, /mediaOriginsFromEvidence\(\{playlists:\[\{text:master,baseUrl:url\},\{text:media,baseUrl:base\}\],observedUrls\}\)/);
  const resolverStart = mainSource.indexOf('async function resolveStreamPage('), resolverEnd = mainSource.indexOf('\nfunction simpleTitle(', resolverStart);
  assert.ok(resolverStart >= 0 && resolverEnd > resolverStart);
  assert.match(mainSource.slice(resolverStart, resolverEnd), /mediaOrigins:mediaOriginsFromEvidence\(\{observedUrls:\[\.\.\.streams\.keys\(\),stream\]\}\)/);
  const playerStart = appSource.indexOf('async function resolveIntoPlayer('), playerEnd = appSource.indexOf('\nfunction startAutomaticVideoServerFallback(', playerStart);
  assert.ok(playerStart >= 0 && playerEnd > playerStart);
  const playerFlow = appSource.slice(playerStart, playerEnd), selectedStream = playerFlow.indexOf('const stream='), activatedStream = playerFlow.indexOf('useEpisodeStream(context.episode,stream.downloaded?null:stream)'), startedPlayback = playerFlow.indexOf('play(stream.url');
  assert.ok(selectedStream >= 0 && selectedStream < activatedStream && activatedStream < startedPlayback, 'only the selected stream may set player headers before playback starts');
});
