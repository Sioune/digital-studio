'use strict';

// Loopback-only development server for normalized, read-only studio snapshots.
const http = require('node:http');
const fs = require('node:fs/promises');
const path = require('node:path');
const { createHash,randomUUID } = require('node:crypto');
const { StudioReadError, SAFE_CODES } = require('./studio-errors.cjs');
const {createAssistantService}=require('./studio-assistant-service.cjs');

const ASSETS = new Map([
  ['/', ['index.html', 'text/html; charset=utf-8']],
  ['/index.html', ['index.html', 'text/html; charset=utf-8']],
  ['/live-mode.js', ['live-mode.js', 'text/javascript; charset=utf-8']],
  ['/pipeline-state.js', ['pipeline-state.js', 'text/javascript; charset=utf-8']],
  ['/sampling-state.js', ['sampling-state.js', 'text/javascript; charset=utf-8']],
  ['/sample-series.js', ['sample-series.js', 'text/javascript; charset=utf-8']],
  ['/monitor-glyphs.js', ['monitor-glyphs.js', 'text/javascript; charset=utf-8']],
  ['/studio-assistant.js', ['studio-assistant.js', 'text/javascript; charset=utf-8']],
  ['/snapshot-changes.js', ['snapshot-changes.js', 'text/javascript; charset=utf-8']],
  ['/work-trace.js', ['work-trace.js', 'text/javascript; charset=utf-8']],
  ['/studio-navigation.js', ['studio-navigation.js', 'text/javascript; charset=utf-8']],
  ['/studio-search.js', ['studio-search.js', 'text/javascript; charset=utf-8']],
  ['/production-detail.js', ['production-detail.js', 'text/javascript; charset=utf-8']],
  ['/work-attention.js', ['work-attention.js', 'text/javascript; charset=utf-8']],
  ['/production-filters.js', ['production-filters.js', 'text/javascript; charset=utf-8']],
  ['/workflow-filters.js', ['workflow-filters.js', 'text/javascript; charset=utf-8']],
  ['/publication-state.js', ['publication-state.js', 'text/javascript; charset=utf-8']],
  ['/sampling-results.js', ['sampling-results.js', 'text/javascript; charset=utf-8']],
  ['/studio-coverage.js', ['studio-coverage.js', 'text/javascript; charset=utf-8']],
  ['/feed-state.js', ['feed-state.js', 'text/javascript; charset=utf-8']],
  ['/data.json', ['data.json', 'application/json; charset=utf-8']],
  ['/studio-scene.png', ['studio-scene.png', 'image/png']],
  ['/studio-scene-control.png', ['studio-scene-control.png', 'image/png']],
  ['/studio-scene-control-empty-v1.png', ['studio-scene-control-empty-v1.png', 'image/png']],
  ['/studio-scene-layered.png', ['studio-scene-layered.png', 'image/png']],
  ['/ai-workspace-room-v2.png', ['ai-workspace-room-v2.png', 'image/png']],
  ['/ai-workspace-room-empty-v1.png', ['ai-workspace-room-empty-v1.png', 'image/png']],
  ['/fann-walk.png', ['fann-walk.png', 'image/png']],
  ['/fann-steps.png', ['fann-steps.png', 'image/png']],
  ['/fann-3d.js', ['fann-3d.js', 'text/javascript; charset=utf-8']],
  ['/fann-motion-controller.js', ['fann-motion-controller.js', 'text/javascript; charset=utf-8']],
  ['/fann-travel-timing.js', ['fann-travel-timing.js', 'text/javascript; charset=utf-8']],
  ['/fann-3d.glb', ['fann-3d.glb', 'model/gltf-binary']],
  ['/vendor/three.module.js', ['vendor/three.module.js', 'text/javascript; charset=utf-8']],
  ['/vendor/three.core.js', ['vendor/three.core.js', 'text/javascript; charset=utf-8']],
  ['/vendor/GLTFLoader.js', ['vendor/GLTFLoader.js', 'text/javascript; charset=utf-8']],
  ['/vendor/BufferGeometryUtils.js', ['vendor/BufferGeometryUtils.js', 'text/javascript; charset=utf-8']],
  ['/vendor/SkeletonUtils.js', ['vendor/SkeletonUtils.js', 'text/javascript; charset=utf-8']],
]);
const DIST = path.join(__dirname, 'dist');
// The local snapshot combines many bounded upstream pages and independent
// topic/production feeds. Its budget must exceed a single upstream page.
const MAX_RESPONSE = 16 * 1024 * 1024;

function createStudioServer({ getSnapshot, getCover = getSnapshot?.getCover, answerQuestion,onAssistantTrace,onSnapshotTrace,liveTimeoutMs=35000 } = {}) {
  const ask=answerQuestion||createAssistantService({getSnapshot,complete:getSnapshot?.askAssistant});
  const server = http.createServer(async (req, res) => {
    const headers = {'Cache-Control':'private, no-store', 'X-Content-Type-Options':'nosniff', 'Referrer-Policy':'no-referrer'};
    function send(status, body, type='application/json; charset=utf-8') {
      res.writeHead(status, {...headers, 'Content-Type':type});
      res.end(req.method === 'HEAD' ? undefined : body);
    }
    const address = server.address();
    const host = address && typeof address === 'object' ? `127.0.0.1:${address.port}` : '';
    const raw = req.url || '/';
    // A link from another app/site is a normal way to open this local page.
    // Limit that exception to the entry document; APIs and assets still
    // reject cross-site reads, and Host/Origin checks always apply.
    const entryNavigation = (req.method === 'GET' || req.method === 'HEAD') &&
      (raw === '/' || raw === '/index.html') &&
      req.headers['sec-fetch-mode'] === 'navigate' && req.headers['sec-fetch-dest'] === 'document';
    if (req.headers.host !== host || (req.headers.origin && req.headers.origin !== `http://${host}`) || (req.headers['sec-fetch-site'] === 'cross-site' && !entryNavigation)) {
      return send(403, '{"status":"forbidden"}');
    }
    if(raw==='/api/studio/assistant'){
      if(req.method!=='POST')return send(405,'{"status":"method_not_allowed"}');
      if(!/^application\/json(?:;|$)/i.test(req.headers['content-type']||''))return send(415,'{"status":"invalid_content_type"}');
      const controller=new AbortController(),requestId=randomUUID();
      const disconnected=()=>{if(!res.writableEnded)controller.abort()};res.once('close',disconnected);
      try{
        const chunks=[];let length=0;
        for await(const chunk of req){length+=chunk.length;if(length>4*1024*1024)return send(413,'{"status":"question_too_large"}');chunks.push(chunk);}
        let input;try{input=JSON.parse(Buffer.concat(chunks).toString('utf8'));}catch{return send(400,'{"status":"invalid_question"}');}
        const result=await ask(input,{signal:controller.signal,onTrace:record=>onAssistantTrace?.({request_id:requestId,...record})});if(!res.destroyed)return send(200,JSON.stringify({...result,request_id:requestId}));
      }catch(error){
        const code=['invalid_question','invalid_answer','invalid_reference','source_unavailable','model_unavailable','source_timeout','model_timeout','question_cancelled'].includes(error?.code)?error.code:'assistant_unavailable';
        if(!res.destroyed)return send(code==='invalid_question'?400:code.endsWith('_timeout')?504:503,JSON.stringify({status:'unavailable',code,request_id:requestId,...(error?.studio_snapshot?{studio_snapshot:error.studio_snapshot,view_context:error.view_context}:{})}));
      }finally{res.off('close',disconnected)}
      return;
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') return send(405, '{"status":"method_not_allowed"}');
    const cover=raw.match(/^\/api\/studio\/cover\/([A-Za-z0-9_-]{1,160})\/(cover_3x4|cover_4x3)\/([a-f0-9]{64})$/);
    if(cover){
      if(typeof getCover!=='function')return send(503,'{"status":"unavailable"}');
      try{const value=await getCover(cover[1],cover[2],cover[3]);if(!value||!Buffer.isBuffer(value.body)||!['image/png','image/jpeg','image/webp'].includes(value.contentType))throw new Error('unavailable');headers['Cache-Control']='private, max-age=604800, immutable';return send(200,value.body,value.contentType)}catch{return send(404,'{"status":"unavailable"}')}
    }
    if (raw === '/api/studio/live') {
      if (typeof getSnapshot !== 'function') return send(503, JSON.stringify({status:'unavailable',code:'not_configured'}));
      const controller=new AbortController(),requestId=randomUUID(),started=Date.now();let timer,outcome='ok',rejectStopped;
      headers['X-Studio-Read-Id']=requestId;
      const stopped=new Promise((_,reject)=>{rejectStopped=reject});
      const aborted=()=>rejectStopped(controller.signal.reason);
      controller.signal.addEventListener('abort',aborted,{once:true});
      const disconnected=()=>{if(!res.writableEnded)controller.abort(Object.assign(new Error('read_cancelled'),{code:'read_cancelled'}))};
      res.once('close',disconnected);
      timer=setTimeout(()=>controller.abort(new StudioReadError('upstream_timeout')),liveTimeoutMs);timer.unref();
      try {
        if(res.destroyed)disconnected();
        const value = await Promise.race([
          Promise.resolve().then(()=>{controller.signal.throwIfAborted();return getSnapshot({signal:controller.signal})}),
          stopped,
        ]);
        const body = JSON.stringify(value);
        if (!value || value.version !== 1 || value.status !== 'ok' || !Array.isArray(value.works)) throw new StudioReadError('invalid_schema');
        if (Buffer.byteLength(body) > MAX_RESPONSE) throw new StudioReadError('response_too_large');
        if(!res.destroyed)return send(200, body);
      } catch (error) {
        outcome=controller.signal.reason?.code==='read_cancelled'?'read_cancelled':error instanceof StudioReadError?error.code:'unavailable';
        const code=error instanceof StudioReadError && SAFE_CODES.has(error.code)?error.code:'unavailable';
        if(!res.destroyed)return send(503, JSON.stringify({status:'unavailable',code}));
      } finally {
        clearTimeout(timer);res.off('close',disconnected);controller.signal.removeEventListener('abort',aborted);
        // Complete or failed reads may still have optional/fallback IO alive.
        // Close only this read's children; other visits/questions are separate.
        if(!controller.signal.aborted)controller.abort(Object.assign(new Error('read_finished'),{code:'read_finished'}));
        try{onSnapshotTrace?.({request_id:requestId,outcome,elapsed_ms:Date.now()-started})}catch{}
      }
    }
    const asset = ASSETS.get(raw);
    if (!asset) return send(404, '{"status":"not_found"}');
    try {
      const body = await fs.readFile(path.join(DIST, asset[0]));
      // Large, static art and model assets may be retained by the browser, but
      // must be revalidated on every use. Hash the actual bytes so an edit or
      // replacement is picked up even if size and file timestamp are reused.
      // The entry document, scripts and all live data keep their no-store policy.
      if (asset[1] === 'image/png' || asset[1] === 'model/gltf-binary') {
        const etag = '"' + createHash('sha256').update(body).digest('hex') + '"';
        const cacheHeaders = {...headers, 'Cache-Control':'private, no-cache', ETag:etag, 'Content-Type':asset[1]};
        const validators = (req.headers['if-none-match'] || '').split(',').map(x => x.trim());
        if (validators.includes(etag) || validators.includes('W/'+etag) || validators.includes('*')) {
          res.writeHead(304, cacheHeaders); return res.end();
        }
        res.writeHead(200, {...cacheHeaders, 'Content-Length':body.length});
        return res.end(req.method === 'HEAD' ? undefined : body);
      }
      return send(200, body, asset[1]);
    }
    catch { return send(404, '{"status":"not_found"}'); }
  });
  return server;
}

if (require.main === module) {
  const port = Number(process.env.STUDIO_PORT || 8765);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Invalid STUDIO_PORT');
  const { createReplitReader } = require('./replit-read.cjs');
  const reader = createReplitReader({ token: process.env.STUDIO_READ_TOKEN });
  delete process.env.STUDIO_READ_TOKEN;
  createStudioServer({getSnapshot:reader}).listen(port, '127.0.0.1', () => console.log(`Studio listening on http://127.0.0.1:${port}`));
}
module.exports = { createStudioServer };
