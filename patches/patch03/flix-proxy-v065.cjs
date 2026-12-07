const http=require('http');
const crypto=require('crypto');

const sessions=new Map();
let server=null,sessionPruneTimer=null;

function kind(url){const p=new URL(url).pathname.toLowerCase();if(p.endsWith('.m3u8'))return'm3u8';if(p.endsWith('.png')||p.endsWith('.webp'))return'segment';return'other'}
function encode(value){return Buffer.from(value).toString('base64url')}
function proxyUrl(port,id,url){return `http://127.0.0.1:${port}/__flix/${id}/${encode(url)}`}
// Keep a small history so late requests from refreshed playlists can still
// trigger lookahead, without retaining every segment URL seen in a live session.
const MAX_ORDER_SNAPSHOTS=3;
function sameOrderList(left,right){return left.length===right.length&&left.every((url,index)=>url===right[index])}
function rememberOrder(data,list){
  const previous=Array.isArray(data.orderSnapshots)?data.orderSnapshots:[];
  if(previous.length&&sameOrderList(previous[0],list))return;
  const snapshots=[list,...previous].slice(0,MAX_ORDER_SNAPSHOTS),order=new Map();
  snapshots.forEach((segments,snapshotIndex)=>segments.forEach((url,index)=>{
    if(snapshotIndex===0||!order.has(url))order.set(url,{list:segments,index});
  }));
  data.orderSnapshots=snapshots;
  data.order=order;
}
// Media playlists also note each segment's place, so the segments after the one asked for can be fetched ahead.
function rewrite(text,base,id,port){const data=sessions.get(id),list=[];let aes128=false;const lines=text.split(/\r?\n/).map(line=>{const t=line.trim();if(!t)return line;if(t.startsWith('#')){if(t.startsWith('#EXT-X-KEY:'))aes128=/(?:^|,)METHOD=AES-128(?:,|$)/.test(t.slice(11));return line.replace(/URI="([^"]+)"/gi,(_,u)=>`URI="${proxyUrl(port,id,new URL(u,base).href)}"`)}const url=new URL(t,base).href;list.push(url);if(data){data.encrypted ||= new Set();if(aes128)data.encrypted.add(url);else data.encrypted.delete(url)}return proxyUrl(port,id,url)});if(data)rememberOrder(data,list);return lines.join('\n')}
function decodeManifest(body,pk,url,id,port){let text=body.toString('latin1').trim();if(!text.startsWith('#EXTM3U')){const encrypted=Buffer.from(text,'base64'),key=Buffer.from(pk.trim(),'base64');if(!key.length)throw new Error('FlixCloud 키가 비어 있습니다.');const plain=Buffer.alloc(encrypted.length);for(let i=0;i<encrypted.length;i++)plain[i]=encrypted[i]^key[i%key.length];text=plain.toString('utf8').trim();if(!text.startsWith('#EXTM3U'))throw new Error('FlixCloud 재생목록 복호화에 실패했습니다.')}return Buffer.from(rewrite(text,url,id,port))}
function decodeSegment(body){let payload;if(body.length>=12&&body.subarray(0,4).toString()==='RIFF'&&body.subarray(8,12).toString()==='WEBP')payload=Buffer.from(body.subarray(12));else if(body.length>=8&&body.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])))payload=Buffer.from(body.subarray(8));else return body;if(!payload.length||payload[0]===71)return payload;const key=Buffer.from([157,42,241,71,179,142,92,112,166,25,228,59,216,98,15,197]);for(let i=0;i<payload.length;i++)payload[i]^=key[i%key.length];return payload}
// A decoded media segment must be MPEG-TS (0x47 sync every 188 bytes) or fragmented MP4.
function isMedia(body){if(body[0]===0x47&&(body.length<=188||body[188]===0x47))return true;const box=body.subarray(4,8).toString('latin1');return ['ftyp','styp','moof','sidx','emsg'].includes(box)}
// Some FlixCloud streams have pairs of video frames a tick (1/90000 s) apart. When they are the last two of a segment,
// hls.js makes the last frame a tick long and Chrome takes the next segment's first frame for a jump in time: it drops
// it and everything after it up to a keyframe. A segment with no keyframe (그랑블루 9화, 2:48) is dropped whole, and
// hls.js, asking for the missing part again, ends up loading a keyframe-less segment on its own, which never plays
// (the 2:36 loop, then "Found no media"). The decode times (DTS; the PTS of a frame with no DTS of its own) of such
// last frames are spread over the usual frame interval, in place; a DTS never goes past its frame's PTS. Pairs inside
// a segment are left alone: hls.js gives each frame the time to the next, and spreading them only shortened the frame
// before a segment's end instead.
function evenVideoDts(body){
  const ts=(o)=>(body[o]&0x0e)*536870912+body[o+1]*4194304+(body[o+2]&0xfe)*16384+body[o+3]*128+(body[o+4]>>1);
  const frames=[];
  for(let o=0;o+188<=body.length;o+=188){
    if(body[o]!==0x47||!(body[o+1]&0x40))continue;
    let p=o+4;if(body[o+3]&0x20)p+=1+body[o+4];
    if(p+19>o+188||body[p]||body[p+1]||body[p+2]!==1||(body[p+3]&0xf0)!==0xe0||!(body[p+7]&0x80))continue;
    const own=(body[p+7]&0xc0)===0xc0;
    frames.push({at:own?p+14:p+9,pts:own?ts(p+9):Infinity,dts:ts(own?p+14:p+9)});
  }
  const deltas=frames.slice(1).map((frame,i)=>frame.dts-frames[i].dts).filter(delta=>delta>90&&delta<90000).sort((a,b)=>a-b);
  if(!deltas.length)return body;
  // "The same time" includes a tick or so apart (seen: 1/90000 s).
  const step=deltas[deltas.length>>1],same=(a,b)=>b-a>=0&&b-a<step/4;
  let first=frames.length-1;while(first>0&&same(frames[first-1].dts,frames[first].dts))first--;
  const base=frames[first].dts,gap=step/(frames.length-first);
  // A frame with no DTS of its own gets a new PTS too, which must not pass the next frame on screen.
  const shown=frames.map(frame=>frame.pts===Infinity?frame.dts:frame.pts);
  for(let k=first+1;k<frames.length;k++){
    const dts=Math.round(base+gap*(k-first)),before=Math.min(...shown.filter(time=>time>frames[k].dts));
    if(dts>frames[k].pts||(frames[k].pts===Infinity&&dts>=before))continue;
    const at=frames[k].at;
    body[at]=(body[at]&0xf0)|((Math.floor(dts/1073741824)&7)<<1)|1;body[at+1]=Math.floor(dts/4194304)&0xff;body[at+2]=((Math.floor(dts/32768)&0x7f)<<1)|1;body[at+3]=Math.floor(dts/128)&0xff;body[at+4]=((dts&0x7f)<<1)|1;
  }
  return body;
}
// Some CDNs wrap segments in other fake image headers; find where the TS stream starts.
function findTs(body){const limit=Math.min(body.length-376,4096);for(let i=1;i<limit;i++)if(body[i]===0x47&&body[i+188]===0x47&&body[i+376]===0x47)return body.subarray(i);return null}
// The CDN behind FlixCloud is reached through a far-away edge that gives each file a few hundred KB/s and now and
// then stalls a request for a minute. It answers ranges, so a segment is fetched as several ranges at once, a range
// that is slow to arrive is asked for again alongside, and several segments ahead of playback are on the way at once.
// The first range is small (PROBE): it only has to tell the segment's size before the rest can be split up (a whole
// first MB took ~3 s alone before anything else went out); the rest goes in half-MB ranges, six at a time.
const PROBE=256*1024,PART=512*1024,PARTS=6,AHEAD=5,KEEP=16,HEDGE_MS=8000,STALL_MS=3000;
const ahead=new Map();
// One range, asked for up to three times; the first good answer is used and the rest are stopped. Another ask goes
// out when one fails, when one has had nothing for STALL_MS (the stalls last a minute; a slow ask that is still
// receiving is left alone, which a fixed wait could not tell apart, so it had to be long), or after HEDGE_MS in all.
function abortReason(signal){return signal?.reason instanceof Error?signal.reason:Object.assign(new Error('선행 요청이 취소되었습니다.'),{name:'AbortError'})}
function fetchHedged(target,headers,start,end,stallMs=STALL_MS,hedgeMs=HEDGE_MS,signal){return new Promise((resolve,reject)=>{
  const controllers=[],quiet=new Set();let pending=0,timer=null,settled=false,lastError=null;
  const cleanup=()=>{clearTimeout(timer);quiet.forEach(clearTimeout);signal?.removeEventListener('abort',onAbort)};
  const finish=(error,result)=>{if(settled)return;settled=true;cleanup();controllers.forEach(controller=>controller.abort());error?reject(error):resolve(result)};
  const onAbort=()=>finish(abortReason(signal));
  const launch=()=>{
    if(settled)return;if(signal?.aborted){onAbort();return}
    if(controllers.length>=3){if(!pending)finish(lastError);return}
    const controller=new AbortController();controllers.push(controller);pending++;
    clearTimeout(timer);timer=setTimeout(launch,hedgeMs);
    let silence=null,stalled=false;const heard=()=>{clearTimeout(silence);quiet.delete(silence);if(stalled)return;silence=setTimeout(()=>{stalled=true;launch()},stallMs);quiet.add(silence)};
    heard();
    fetch(target,{headers:{...headers,range:'bytes='+start+'-'+end},signal:controller.signal}).then(async response=>{
      heard();const chunks=[],reader=response.body.getReader();
      for(;;){const {done,value}=await reader.read();if(done)break;chunks.push(Buffer.from(value));heard()}
      clearTimeout(silence);const body=Buffer.concat(chunks);
      if(start>0?response.status!==206||body.length!==end-start+1:!response.ok)throw new Error('영상 조각을 받지 못했습니다 ('+response.status+').');
      finish(null,{response,body});
    }).catch(error=>{clearTimeout(silence);pending--;lastError=error;if(!pending)launch()});
  };
  signal?.addEventListener('abort',onAbort,{once:true});if(signal?.aborted)onAbort();else launch();
})}
async function fetchRanges(target,headers,signal){
  const {response:first,body:head}=await fetchHedged(target,headers,0,PROBE-1,STALL_MS,HEDGE_MS,signal),total=Number(first.headers.get('content-range')?.split('/')[1]);
  if(first.status!==206||!(total>head.length))return {upstream:first,raw:head};
  const ranges=[];for(let start=head.length;start<total;start+=PART)ranges.push([start,Math.min(start+PART,total)-1]);
  const parts=new Array(ranges.length);let next=0;
  await Promise.all(Array.from({length:Math.min(PARTS,ranges.length)},async()=>{while(next<ranges.length){if(signal?.aborted)throw abortReason(signal);const i=next++;parts[i]=(await fetchHedged(target,headers,...ranges[i],STALL_MS,HEDGE_MS,signal)).body}}));
  return {upstream:first,raw:Buffer.concat([head,...parts])};
}
// A segment already on the way (fetched ahead, or asked for twice by player and download, or held for the next
// episode) is not fetched again.
const primed=new Map(),inFlight=new Map(),primedSessions=new Set();
function createSegmentTask(target,headers){const existing=inFlight.get(target);if(existing&&!existing.controller.signal.aborted)return existing;const controller=new AbortController(),task={target,controller,prefetch:true,promise:null};task.promise=fetchRanges(target,headers,controller.signal);inFlight.set(target,task);task.promise.finally(()=>{if(inFlight.get(target)===task)inFlight.delete(target)}).catch(()=>{});task.promise.catch(()=>{});return task}
function cancelSegmentTask(task,reason){if(task?.prefetch&&!task.controller.signal.aborted){if(inFlight.get(task.target)===task)inFlight.delete(task.target);task.controller.abort(new Error(reason))}}
async function fetchSegment(target,headers){let task=ahead.get(target)||primed.get(target)||inFlight.get(target);if(!task){task=createSegmentTask(target,headers);ahead.set(target,task)}task.prefetch=false;try{return await task.promise}finally{if(ahead.get(target)===task)ahead.delete(target);if(primed.get(target)===task)primed.delete(target)}}
// Its playlists too: read once ahead with x-lilac-hold (kept, as for a check that the stream still answers), then
// handed to the player's first ask. A held playlist is used only while its address's token (6 h on FlixCloud) lasts.
const heldLists=new Map();
// Keep inactive playback sessions bounded across a long app lifetime. Active
// requests, upcoming prefetch and sessions touched during player startup are retained.
const MAX_SESSIONS=64;
const SESSION_RECENT_GRACE_MS=30*1000;
function scheduleSessionPrune(){
  if(sessionPruneTimer||sessions.size<=MAX_SESSIONS)return;
  sessionPruneTimer=setTimeout(()=>{sessionPruneTimer=null;pruneSessions()},SESSION_RECENT_GRACE_MS);
  sessionPruneTimer.unref?.();
}
function pruneSessions(protectedId=null,now=Date.now()){
  if(sessions.size<=MAX_SESSIONS){if(sessionPruneTimer){clearTimeout(sessionPruneTimer);sessionPruneTimer=null}return 0}
  const oldest=[...sessions.entries()]
    .filter(([id,data])=>id!==protectedId&&!primedSessions.has(id)&&!(data.active>0)&&!(data.pendingRequests>0)&&now-(data.lastUsedAt||0)>=SESSION_RECENT_GRACE_MS)
    .sort((left,right)=>(left[1].lastUsedAt||0)-(right[1].lastUsedAt||0));
  let removed=0;
  for(const [id] of oldest){
    if(sessions.size<=MAX_SESSIONS)break;
    sessions.delete(id);
    for(const [target,held] of heldLists)if(held.session===id)heldLists.delete(target);
    removed++;
  }
  if(sessions.size>MAX_SESSIONS)scheduleSessionPrune();
  else if(sessionPruneTimer){clearTimeout(sessionPruneTimer);sessionPruneTimer=null}
  return removed;
}
function tokenLive(target){try{const token=new URL(target).searchParams.get('token');if(!token)return true;const exp=JSON.parse(Buffer.from(token.split('.')[1],'base64url').toString()).exp;return !exp||exp*1000>Date.now()}catch{return true}}
function requestHeaders(data){const headers={};for(const [k,v] of Object.entries(data?.headers||{}))if(['user-agent','referer','origin','cookie','accept','accept-language'].includes(k.toLowerCase())&&v)headers[k]=v;return headers}
function primeFlix(urls=[]){
  const kept=new Set(),wanted=new Map();
  for(const url of urls){let parts;try{parts=new URL(url).pathname.split('/').filter(Boolean)}catch{continue}const data=sessions.get(parts[1]);if(parts[0]!=='__flix'||parts.length<3||!data)continue;kept.add(parts[1]);const target=Buffer.from(parts.slice(2).join('/'),'base64url').toString();if(kind(target)==='segment')wanted.set(target,data)}
  const next=new Map();
  for(const [target,data] of wanted){const task=ahead.get(target)||primed.get(target)||inFlight.get(target)||createSegmentTask(target,requestHeaders(data));next.set(target,task)}
  for(const [target,task] of primed)if(!next.has(target))cancelSegmentTask(task,'다음 회차 선행 요청이 교체되었습니다.');
  primed.clear();for(const [target,task] of next)primed.set(target,task);
  primedSessions.clear();for(const id of kept)primedSessions.add(id);
  for(const [target,held] of heldLists)if(!kept.has(held.session))heldLists.delete(target);
  return primed.size;
}
// While one segment plays, the next ones are already on the way.
function fetchAhead(data,target,headers){const place=data.order.get(target);if(!place)return;
  for(const url of place.list.slice(place.index+1,place.index+1+AHEAD)){if(ahead.has(url)||primed.has(url)||inFlight.has(url))continue;ahead.set(url,createSegmentTask(url,headers))}
  while(ahead.size>KEEP){const oldest=ahead.entries().next().value;if(!oldest)break;const [url,task]=oldest;ahead.delete(url);cancelSegmentTask(task,'선행 요청 보관 한도를 넘었습니다.')}}
async function handle(req,res){try{const parts=new URL(req.url,'http://127.0.0.1').pathname.split('/').filter(Boolean);if(parts.length<3||parts[0]!=='__flix'){res.writeHead(404).end();return}const data=sessions.get(parts[1]);if(!data){res.writeHead(410).end();return}if(parts[2]==='master.m3u8'&&data.videoUrl&&data.audioUrl){const port=server.address().port,video=proxyUrl(port,parts[1],data.videoUrl),audio=proxyUrl(port,parts[1],data.audioUrl);const body=Buffer.from(`#EXTM3U\n#EXT-X-VERSION:7\n#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="audio",NAME="Default",DEFAULT=YES,AUTOSELECT=YES,URI="${audio}"\n#EXT-X-STREAM-INF:BANDWIDTH=5000000,AUDIO="audio"\n${video}\n`);res.writeHead(200,{'content-type':'application/vnd.apple.mpegurl','content-length':body.length,'access-control-allow-origin':'*','cache-control':'no-store'});res.end(body);return}const target=Buffer.from(parts.slice(2).join('/'),'base64url').toString();const headers=requestHeaders(data);const type=kind(target);let upstream,raw,body;
  // The player asks for one video and one audio segment at a time; more at once is a download, which asks for the
  // following segments itself. FFmpeg (Lavf) reading the same stream for 자막 싱크 or Whisper is not counted as the
  // player and fetches ahead only while the player asks for nothing: it read the whole episode at full speed beside
  // it, and at 1.25x the player ran out of buffer. The seek bar preview (?lilac-preview, player.js) asks for one
  // segment where the pointer rests: also not the player, and nothing is fetched ahead of it.
  const preview=new URL(req.url,'http://127.0.0.1').searchParams.has('lilac-preview'),background=preview||/^Lavf\//.test(req.headers['user-agent']||'');
  if(type==='segment'&&background){if(!preview&&!data.active)fetchAhead(data,target,headers)}
  else if(type==='segment'){data.active=(data.active||0)+1;res.on('close',()=>data.active--);if(data.active<=2)fetchAhead(data,target,headers)}
  // Media segments are validated after decoding; a CDN occasionally answers with something else,
  // so refetch twice and otherwise fail the request (hls.js retries loads, but a parse error is fatal).
  for(let attempt=0;attempt<3;attempt++){
    if(type==='segment')({upstream,raw}=await (attempt?fetchRanges(target,headers):fetchSegment(target,headers)));
    else{const hold=Boolean(req.headers['x-lilac-hold']),held=!attempt&&type==='m3u8'?heldLists.get(target):null;if(held&&tokenLive(target))({upstream,raw}=held);else{upstream=await fetch(target,{headers});raw=Buffer.from(await upstream.arrayBuffer())}if(type==='m3u8'){if(hold&&upstream.ok)heldLists.set(target,{session:parts[1],upstream,raw});else heldLists.delete(target)}}
    if(!upstream.ok){res.writeHead(upstream.status,{'content-type':upstream.headers.get('content-type')||'text/plain'});res.end(raw);return}
    if(type==='m3u8'){body=decodeManifest(raw,data.pk,target,parts[1],server.address().port);break}
    // AES-128 ciphertext is decrypted by HLS using the rewritten EXT-X-KEY URI.
    // It has no media signature until then, and must pass through byte for byte.
    if(data.encrypted?.has(target)){body=raw;break}
    body=decodeSegment(raw);if(isMedia(body))break;
    const ts=findTs(body)||findTs(raw);if(ts){body=ts;break}
    if(type!=='segment'&&!/\.(ts|m4s|mp4|webp|png|jpe?g|gif|ico|js|css|html?)$/i.test(new URL(target).pathname)){body=raw;break}
    body=null;
  }
  if(!body)throw new Error('영상 조각 데이터가 올바르지 않습니다.');if(type==='segment'&&body[0]===0x47&&!data.encrypted?.has(target))body=evenVideoDts(body);res.writeHead(200,{'content-type':type==='m3u8'?'application/vnd.apple.mpegurl':type==='segment'?'video/mp4':upstream.headers.get('content-type')||'application/octet-stream','content-length':body.length,'access-control-allow-origin':'*','cache-control':'no-store','accept-ranges':'none'});res.end(req.method==='HEAD'?undefined:body)}catch(error){const body=Buffer.from(`FLIX_DECODE_FAILED: ${error.message}`);res.writeHead(502,{'content-type':'text/plain; charset=utf-8','content-length':body.length});res.end(body)}}
// Whether a proxied stream's segments can be read: its first segment's first bytes, fetched before the stream is used.
// AES-128 segments are ciphertext, so media signature checks apply only to clear segments.
// The playlists are read with x-lilac-hold, so the player's first ask takes them from here.
// false only when the bytes are there and are not media; a failed check (network) leaves the stream to the player.
async function flixReadable(url){
  const get=async address=>{const response=await fetch(address,{headers:{'x-lilac-hold':'1'}});if(!response.ok)throw new Error(`HTTP ${response.status}`);return response.text()};
  const firstEntry=text=>text.split(/\r?\n/).map(line=>line.trim()).find(line=>line&&!line.startsWith('#'));
  let base=url,text=await get(url);
  if(!/#EXTINF/i.test(text)){const variant=firstEntry(text);if(!variant)return true;base=new URL(variant,url).href;text=await get(base)}
  const entry=firstEntry(text);if(!entry)return true;
  const parts=new URL(entry,base).pathname.split('/').filter(Boolean),data=sessions.get(parts[1]);if(parts[0]!=='__flix'||!data)return true;
  const target=Buffer.from(parts.slice(2).join('/'),'base64url').toString();if(kind(target)!=='segment')return true;
  if(data.encrypted?.has(target))return true;
  const {body}=await fetchHedged(target,requestHeaders(data),0,4095),decoded=decodeSegment(Buffer.from(body));
  return isMedia(decoded)||Boolean(findTs(decoded)||findTs(body));
}
function trackSessionRequest(data,res){
  data.pendingRequests=(data.pendingRequests||0)+1;data.lastUsedAt=Date.now();
  let released=false;
  const release=()=>{if(released)return;released=true;data.pendingRequests=Math.max(0,(data.pendingRequests||0)-1);data.lastUsedAt=Date.now();pruneSessions()};
  res.once('finish',release);res.once('close',release);
}
function handleWithSessionLease(req,res){
  let parts;
  try{parts=new URL(req.url,'http://127.0.0.1').pathname.split('/').filter(Boolean)}catch{return handle(req,res)}
  const data=parts[0]==='__flix'?sessions.get(parts[1]):null;
  if(data)trackSessionRequest(data,res);
  return handle(req,res);
}
async function ensureServer(){if(server?.listening)return;server=http.createServer(handleWithSessionLease);await new Promise((resolve,reject)=>server.once('error',reject).listen(0,'127.0.0.1',resolve))}
function createSession(data){const id=crypto.randomUUID().replaceAll('-','');sessions.set(id,{...data,order:new Map(),lastUsedAt:Date.now(),active:0,pendingRequests:0});pruneSessions(id);return id}
async function createFlixProxyUrl(url,pk,headers={}){await ensureServer();const id=createSession({pk,headers});return proxyUrl(server.address().port,id,url)}
async function createFlixAvProxyUrl(videoUrl,audioUrl,pk,headers={}){await ensureServer();const id=createSession({pk,headers,videoUrl,audioUrl});return `http://127.0.0.1:${server.address().port}/__flix/${id}/master.m3u8`}
function closeFlixProxy(){for(const task of inFlight.values())task.controller.abort(new Error('Flix 프록시가 종료되었습니다.'));if(sessionPruneTimer){clearTimeout(sessionPruneTimer);sessionPruneTimer=null}sessions.clear();ahead.clear();primed.clear();primedSessions.clear();heldLists.clear();server?.close();server=null}

module.exports={createFlixProxyUrl,createFlixAvProxyUrl,closeFlixProxy,fetchHedged,primeFlix,flixReadable,evenVideoDts};
