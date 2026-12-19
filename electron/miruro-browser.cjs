const PARTITION = 'persist:lilac-miruro';
const ORIGINS = new Set(['https://www.miruro.to', 'https://www.miruro.tv', 'https://www.miruro.cx', 'https://www.miruro.bz']);

// A session.fetch request does not have the document context of Miruro's own
// requests. Keep a document in the same session and fetch from that origin.
function createMiruroBrowser({ BrowserWindow }) {
  const pages = new Map(), windows = new Set();
  let requestSequence = 0;
  const abortError = () => { const error = new Error('검색 요청이 취소되었습니다.'); error.name = 'AbortError'; return error; };
  const throwIfAborted = signal => { if (signal?.aborted) throw abortError(); };
  async function page(origin) {
    if (pages.has(origin)) return pages.get(origin);
    const win = new BrowserWindow({ show: false, webPreferences: {
      partition: PARTITION, contextIsolation: true, nodeIntegration: false,
      sandbox: true, backgroundThrottling: false
    } });
    // Keep the WebContents reference while the window is alive. Reading
    // win.webContents from a late close/error callback can throw after destroy.
    const contents = win.webContents;
    windows.add(win);
    win.once('closed', () => windows.delete(win));
    contents.setWindowOpenHandler(() => ({ action: 'deny' }));
    contents.on('will-navigate', (event, address) => {
      if (new URL(address).origin !== origin) event.preventDefault();
    });
    const ready = new Promise((resolve, reject) => {
      const timer = setTimeout(() => fail(new Error('Miruro 페이지 연결 시간이 초과되었습니다.')), 25000);
      const cleanup = () => {
        clearTimeout(timer);
        if (!contents.isDestroyed?.()) {
          contents.removeListener('dom-ready', done);
          contents.removeListener('did-fail-load', failed);
        }
        if (!win.isDestroyed()) win.removeListener('closed', closed);
      };
      const fail = error => { cleanup(); reject(error); };
      const done = () => { cleanup(); resolve(contents); };
      const failed = (_, code, description, address, main) => { if (main && code !== -3) fail(new Error(`Miruro 페이지 연결 실패: ${description}`)); };
      const closed = () => fail(new Error('Miruro 요청 창이 닫혔습니다.'));
      contents.once('dom-ready', done);
      contents.on('did-fail-load', failed);
      win.once('closed', closed);
      win.loadURL(`${origin}/`).catch(fail);
    });
    pages.set(origin, ready);
    win.once('closed', () => { if (pages.get(origin) === ready) pages.delete(origin); });
    try { return await ready; }
    catch (error) { if (pages.get(origin) === ready) pages.delete(origin); if (!win.isDestroyed()) win.destroy(); throw error; }
  }
  async function request(address, { signal } = {}) {
    throwIfAborted(signal);
    const url = new URL(address);
    if (!ORIGINS.has(url.origin) || !url.pathname.startsWith('/api/v1/')) throw new Error('허용되지 않은 Miruro API 주소입니다.');
    const contents = await page(url.origin);
    throwIfAborted(signal);
    const requestId = `miruro-${++requestSequence}`;
    const script = `(async()=>{
      if(location.origin!==${JSON.stringify(url.origin)})throw new Error('Miruro 페이지 주소가 변경되었습니다.');
      const key='__dinoMiruroRequestControllersV1';
      const controllers=window[key]||(window[key]=new Map());
      const controller=new AbortController();controllers.set(${JSON.stringify(requestId)},controller);
      try{
        const r=await fetch(${JSON.stringify(url.href)},{credentials:'include',signal:AbortSignal.any([controller.signal,AbortSignal.timeout(15000)])});
        const bytes=new Uint8Array(await r.arrayBuffer());let text='';
        for(let i=0;i<bytes.length;i+=32768)text+=String.fromCharCode(...bytes.subarray(i,i+32768));
        return {status:r.status,headers:Array.from(r.headers.entries()),body:btoa(text)};
      }finally{controllers.delete(${JSON.stringify(requestId)})}
    })()`;
    let timer;
    const timeoutController = new AbortController();
    const requestSignal = signal ? AbortSignal.any([signal, timeoutController.signal]) : timeoutController.signal;
    const abortRemote = () => {
      if (contents.isDestroyed?.()) return;
      contents.mainFrame.executeJavaScript(`window.__dinoMiruroRequestControllersV1?.get(${JSON.stringify(requestId)})?.abort()`)
        .catch(() => {});
    };
    requestSignal.addEventListener('abort', abortRemote, { once: true });
    try {
      const result = await Promise.race([
        contents.mainFrame.executeJavaScript(script, true),
        new Promise((_, reject) => { timer = setTimeout(() => { timeoutController.abort(); reject(new Error('Miruro API 응답 시간이 초과되었습니다.')); }, 20000); })
      ]);
      throwIfAborted(signal);
      return { response: { status: result.status, ok: result.status >= 200 && result.status < 300, headers: new Headers(result.headers) }, body: Buffer.from(result.body, 'base64') };
    } catch (error) {
      if (signal?.aborted) throw abortError();
      throw error;
    } finally { clearTimeout(timer); requestSignal.removeEventListener('abort', abortRemote); }
  }
  request.close = () => { pages.clear(); for (const win of windows) if (!win.isDestroyed()) win.destroy(); windows.clear(); };
  return request;
}

module.exports = { createMiruroBrowser };
