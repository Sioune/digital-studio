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
  ['/studio-voice-call.js', ['studio-voice-call.js', 'text/javascript; charset=utf-8']],
  ['/studio-model-settings.js', ['studio-model-settings.js', 'text/javascript; charset=utf-8']],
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
  ['/studio-dispatch.js', ['studio-dispatch.js', 'text/javascript; charset=utf-8']],
  ['/studio-regions.js', ['studio-regions.js', 'text/javascript; charset=utf-8']],
  ['/studio-region-render.js', ['studio-region-render.js', 'text/javascript; charset=utf-8']],
  ['/feed-state.js', ['feed-state.js', 'text/javascript; charset=utf-8']],
  ['/data.json', ['data.json', 'application/json; charset=utf-8']],
  ['/studio-scene.png', ['studio-scene.png', 'image/png']],
  ['/studio-scene-control.png', ['studio-scene-control.png', 'image/png']],
  ['/studio-scene-control-empty-v1.png', ['studio-scene-control-empty-v1.png', 'image/png']],
  ['/studio-scene-layered.png', ['studio-scene-layered.png', 'image/png']],
  ['/ai-workspace-room-v2.png', ['ai-workspace-room-v2.png', 'image/png']],
  ['/ai-workspace-room-empty-v1.png', ['ai-workspace-room-empty-v1.png', 'image/png']],
  ['/dispatch-room-v1.png', ['dispatch-room-v1.png', 'image/png']],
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
  ['/candidates/daza-g/daza-g.glb', ['candidates/daza-g/daza-g.glb', 'model/gltf-binary']],
  ['/candidates/daza-g/daza-avatar.png', ['candidates/daza-g/daza-avatar.png', 'image/png']],
  ['/candidates/daza-g/daza-3d.js', ['candidates/daza-g/daza-3d.js', 'text/javascript; charset=utf-8']],
  ['/candidates/daza-g/daza-motion-controller.js', ['candidates/daza-g/daza-motion-controller.js', 'text/javascript; charset=utf-8']],
  ['/candidates/daza-g/daza-travel-timing.js', ['candidates/daza-g/daza-travel-timing.js', 'text/javascript; charset=utf-8']],
  ['/candidates/daza-g/daza-workspace.js', ['candidates/daza-g/daza-workspace.js', 'text/javascript; charset=utf-8']],
  ['/candidates/daza-g/daza-preview-boot.js', ['candidates/daza-g/daza-preview-boot.js', 'text/javascript; charset=utf-8']],
  ['/candidates/daza-g/daza-preview.js', ['candidates/daza-g/daza-preview.js', 'text/javascript; charset=utf-8']],
  ['/candidates/daza-g/daza-supervision.js', ['candidates/daza-g/daza-supervision.js', 'text/javascript; charset=utf-8']],
  ['/candidates/daza-g/daza-card-brief.js', ['candidates/daza-g/daza-card-brief.js', 'text/javascript; charset=utf-8']],
  ['/candidates/daza-g/daza-supervision-ui.js', ['candidates/daza-g/daza-supervision-ui.js', 'text/javascript; charset=utf-8']],
  ['/candidates/daza-g/daza-perf.js', ['candidates/daza-g/daza-perf.js', 'text/javascript; charset=utf-8']],
]);
const DEFAULT_DIST = path.join(__dirname, 'dist');
const DAZA_ENTRY_PATHS = new Set(['/', '/index.html', '/preview/daza-g', '/preview/daza-g/']);
const DAZA_ENTRY_SCRIPTS = '<script src="/candidates/daza-g/daza-travel-timing.js"></script><script src="/candidates/daza-g/daza-workspace.js"></script><script src="/candidates/daza-g/daza-preview-boot.js"></script><script src="/candidates/daza-g/daza-supervision.js"></script><script src="/candidates/daza-g/daza-perf.js"></script><script src="./live-mode.js"></script><script src="/candidates/daza-g/daza-card-brief.js"></script><script src="/candidates/daza-g/daza-preview.js"></script><script src="/candidates/daza-g/daza-supervision-ui.js"></script>';

function renderDazaEntry(html, { tts = '' } = {}) {
  if (!html.includes('<html lang="zh-CN">') || !html.includes('<script src="./live-mode.js"></script>')) return null;
  const voice = typeof tts === 'string' && /^[A-Za-z0-9_.-]{1,80}$/.test(tts) ? tts : '';
  return html
    .replace('<html lang="zh-CN">', '<html lang="zh-CN" data-candidate="daza-g">')
    .replace('<head>', '<head><base href="/">' + (voice ? `<meta name="studio-tts" content="${voice}">` : ''))
    .replace('<script src="./live-mode.js"></script>', DAZA_ENTRY_SCRIPTS);
}
// The local snapshot combines many bounded upstream pages and independent
// topic/production feeds. Its budget must exceed a single upstream page.
const MAX_RESPONSE = 16 * 1024 * 1024;

function normalizeAllowedOrigins(entries) {
  if (!entries) return [];
  const list = Array.isArray(entries) ? entries : String(entries).split(',');
  const out = [];
  for (const raw of list) {
    const trimmed = String(raw || '').trim();
    if (!trimmed) continue;
    let url;
    try { url = new URL(trimmed); } catch { throw new Error('Invalid allowed origin: ' + trimmed); }
    if ((url.protocol !== 'https:' && url.protocol !== 'http:') || url.username || url.password || url.search || url.hash || url.pathname !== '/') {
      throw new Error('Invalid allowed origin: ' + trimmed);
    }
    out.push({ origin: url.origin, host: url.host.toLowerCase(), hostname: url.hostname.toLowerCase() });
  }
  return out;
}

function originAllowed(req, localHost, extraOrigins) {
  const reqHost = typeof req.headers.host === 'string' ? req.headers.host.toLowerCase() : '';
  const reqOrigin = req.headers.origin;
  if (!reqHost) return false;
  if (localHost && reqHost === localHost) {
    return !reqOrigin || reqOrigin === `http://${localHost}`;
  }
  if (!extraOrigins.length) return false;
  const matched = extraOrigins.filter(x => x.host === reqHost || x.hostname === reqHost);
  if (!matched.length) return false;
  return !reqOrigin || matched.some(x => x.origin === reqOrigin);
}

function createStudioServer({ getSnapshot, getCover = getSnapshot?.getCover, getDispatch, answerQuestion,onAssistantTrace,onSnapshotTrace,onDispatchTrace,liveTimeoutMs=35000,dispatchTimeoutMs=20000,assistantSettings=require('./assistant-byok-config.cjs').store, ttsSettings=require('./volc-tts-config.cjs').createTtsConfigStore(), tts=null, volcVoice=null, voiceBridge=null, distRoot, candidateOverlay, codeRoot, omitHistoricalSnapshot=false, allowedOrigins } = {}) {
  const voiceTts = tts || require('./studio-tts.cjs').createTts({ configProvider: () => ttsSettings.dialogSecret() });
  const ttsAvailable = async () => {
    try {
      if (typeof voiceTts?.synthesize !== 'function' || tts.available === false) return false;
      return typeof tts.available !== 'function' ? true : Boolean(await voiceTts.available());
    } catch { return false; }
  };
  const extraOrigins = normalizeAllowedOrigins(allowedOrigins);
  const staticRoot = path.resolve(distRoot || DEFAULT_DIST);
  const overlayRoot = candidateOverlay ? path.resolve(candidateOverlay) : '';
  const codeRootPath = codeRoot ? path.resolve(codeRoot) : '';
  async function readStatic(relative) {
    if (omitHistoricalSnapshot && relative === 'data.json') throw Object.assign(new Error('not_found'), {code:'ENOENT'});
    const files = [];
    if (overlayRoot && relative.startsWith('candidates/daza-g/')) {
      const name = path.basename(relative);
      if (name !== relative.slice('candidates/daza-g/'.length)) throw Object.assign(new Error('not_found'), {code:'ENOENT'});
      files.push(path.join(overlayRoot, name));
    }
    if (codeRootPath) files.push(path.join(codeRootPath, relative));
    files.push(path.join(staticRoot, relative));
    let missing;
    for (const file of files) {
      try { return await fs.readFile(file); }
      catch (error) { if (error.code !== 'ENOENT') throw error; missing = error; }
    }
    throw missing;
  }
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
      DAZA_ENTRY_PATHS.has(raw) &&
      req.headers['sec-fetch-mode'] === 'navigate' && req.headers['sec-fetch-dest'] === 'document';
    if (!originAllowed(req, host, extraOrigins) || (req.headers['sec-fetch-site'] === 'cross-site' && !entryNavigation)) {
      return send(403, '{"status":"forbidden"}');
    }
    if(raw==='/api/studio/assistant/provider/test'){
      if(req.method!=='POST')return send(405,'{"status":"method_not_allowed"}');
      if(!/^application\/json(?:;|$)/i.test(req.headers['content-type']||''))return send(415,'{"status":"invalid_content_type"}');
      const controller=new AbortController(),disconnected=()=>{if(!res.writableEnded)controller.abort()};res.once('close',disconnected);
      try{let size=0;for await(const chunk of req){size+=chunk.length;if(size>1024)return send(413,'{"code":"configuration_too_large"}')}
        const result=await require('./studio-assistant-byok.cjs').requestByokAssistant({question:'连接测试：请仅回答连接成功，refs 返回空数组。',history:[],context:{records:[]},connection_test:true},{signal:controller.signal,timeoutMs:20000,configStore:assistantSettings});return send(200,JSON.stringify({ok:true,model_info:result.model_info,usage:result.usage}));
      }catch(error){const code=['byok_not_configured','byok_auth_invalid','byok_quota_exhausted','byok_rate_limited','byok_model_not_found','byok_key_unavailable','byok_invalid_endpoint','byok_invalid_response','byok_network','byok_config_unavailable'].includes(error?.code)?error.code:error?.code==='byok_timeout'?'model_timeout':'model_unavailable';if(!res.destroyed)return send(503,JSON.stringify({code}))}finally{res.off('close',disconnected)}
    }
    if(raw==='/api/studio/assistant/provider'){
      if(req.method==='GET'){
        try{return send(200,JSON.stringify(await assistantSettings.status()))}catch{return send(503,'{"code":"byok_config_unavailable"}')}
      }
      if(req.method!=='POST')return send(405,'{"status":"method_not_allowed"}');
      if(!/^application\/json(?:;|$)/i.test(req.headers['content-type']||''))return send(415,'{"status":"invalid_content_type"}');
      try{const chunks=[];let size=0;for await(const chunk of req){size+=chunk.length;if(size>32768)return send(413,'{"code":"configuration_too_large"}');chunks.push(chunk)}let input;try{input=JSON.parse(Buffer.concat(chunks).toString('utf8'))}catch{return send(400,'{"code":"byok_invalid_configuration"}')}
        const result=await assistantSettings.save(input);return send(200,JSON.stringify(result));
      }catch(error){const code=['byok_invalid_endpoint','byok_invalid_model','byok_invalid_key'].includes(error?.code)?error.code:'byok_config_unavailable';return send(400,JSON.stringify({code}))}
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
        const code=['invalid_question','invalid_answer','invalid_reference','source_unavailable','model_unavailable','source_timeout','model_timeout','question_cancelled','byok_not_configured','byok_auth_invalid','byok_quota_exhausted','byok_rate_limited','byok_model_not_found','byok_key_unavailable','byok_invalid_endpoint','byok_invalid_response','byok_network','byok_config_unavailable'].includes(error?.code)?error.code:'assistant_unavailable';
        if(!res.destroyed)return send(code==='invalid_question'?400:code.endsWith('_timeout')?504:503,JSON.stringify({status:'unavailable',code,request_id:requestId,...(error?.studio_snapshot?{studio_snapshot:error.studio_snapshot,view_context:error.view_context}:{})}));
      }finally{res.off('close',disconnected)}
      return;
    }
    if(raw==='/api/studio/tts/config'){
      if(req.method==='GET'){
        try{return send(200,JSON.stringify(await ttsSettings.status()))}catch{return send(503,'{"code":"tts_config_unavailable"}')}
      }
      if(req.method!=='POST')return send(405,'{"status":"method_not_allowed"}');
      if(!/^application\/json(?:;|$)/i.test(req.headers['content-type']||''))return send(415,'{"status":"invalid_content_type"}');
      try{
        const chunks=[];let size=0;
        for await(const chunk of req){size+=chunk.length;if(size>16384)return send(413,'{"code":"tts_config_too_large"}');chunks.push(chunk);}
        let input;try{input=JSON.parse(Buffer.concat(chunks).toString('utf8'))}catch{return send(400,'{"code":"tts_invalid_configuration"}')}
        return send(200,JSON.stringify(await ttsSettings.save(input)));
      }catch(error){
        const code=['tts_invalid_app_id','tts_invalid_resource_id','tts_invalid_voice','tts_invalid_model','tts_invalid_token','tts_read_incomplete','tts_dialog_incomplete','tts_config_incomplete','tts_config_unavailable'].includes(error?.code)?error.code:'tts_config_unavailable';
        return send(400,JSON.stringify({code}));
      }
    }
    if(raw==='/api/studio/tts/test'){
      if(req.method!=='POST')return send(405,'{"status":"method_not_allowed"}');
      if(!/^application\/json(?:;|$)/i.test(req.headers['content-type']||''))return send(415,'{"status":"invalid_content_type"}');
      const controller=new AbortController(),disconnected=()=>{if(!res.writableEnded)controller.abort()};res.once('close',disconnected);
      try{
        const status=await ttsSettings.status();
        if(status.dialog_configured!==true)return send(400,'{"code":"tts_not_configured"}');
        const audio=await voiceTts.synthesize('你好，我是 Fann。这是火山语音的朗读测试。');
        if(!audio)return send(503,'{"code":"tts_unavailable"}');
        return send(200,JSON.stringify({ok:true,provider:'volc',voice:voiceTts.voice,bytes:audio.length,content_type:voiceTts.contentType}));
      }catch(error){
        const code=error?.code==='tts_auth_failed'?'tts_auth_failed':error?.code==='tts_timeout'?'tts_timeout':'tts_unavailable';
        if(!res.destroyed)return send(code==='tts_timeout'?504:503,JSON.stringify({code}));
      }finally{res.off('close',disconnected)}
      return;
    }
    if(raw==='/api/studio/tts'){
      if(req.method!=='POST')return send(405,'{"status":"method_not_allowed"}');
      if(!/^application\/json(?:;|$)/i.test(req.headers['content-type']||''))return send(415,'{"status":"invalid_content_type"}');
      if(!(await ttsAvailable()))return send(503,'{"status":"unavailable","code":"tts_unavailable"}');
      try{
        const chunks=[];let length=0;
        for await(const chunk of req){length+=chunk.length;if(length>16384)return send(413,'{"status":"text_too_large"}');chunks.push(chunk);}
        let input;try{input=JSON.parse(Buffer.concat(chunks).toString('utf8'))}catch{return send(400,'{"status":"invalid_text"}')}
        const audio=await voiceTts.synthesize(input?.text);
        if(!audio||!Buffer.isBuffer(audio))return send(400,'{"status":"empty_text"}');
        res.writeHead(200,{...headers,'Content-Type':voiceTts.contentType||'audio/wav','Content-Length':audio.length});
        return res.end(audio);
      }catch(error){
        const code=error?.code==='tts_timeout'?'tts_timeout':'tts_unavailable';
        if(!res.destroyed)return send(code==='tts_timeout'?504:503,JSON.stringify({status:'unavailable',code}));
      }
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') return send(405, '{"status":"method_not_allowed"}');
    if (raw === '/api/health') {
      return send(200, JSON.stringify({ status: 'ok', sources: { live: typeof getSnapshot === 'function', dispatch: typeof getDispatch === 'function' } }));
    }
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
    // 中央调度：项目簿的独立只读来源。与选题三源完全分开取数、分开失败，
    // 一个来源坏掉不能影响另一个；status 只读上次结果，不触发新的上游读取。
    if (raw === '/api/studio/dispatch' || raw === '/api/studio/dispatch/status') {
      if (typeof getDispatch !== 'function') return send(503, JSON.stringify({status:'unavailable',code:'not_configured'}));
      if (raw === '/api/studio/dispatch/status') {
        try { return send(200, JSON.stringify(await getDispatch.status())); }
        catch { return send(503, JSON.stringify({status:'unavailable',code:'unavailable'})); }
      }
      const controller=new AbortController(),requestId=randomUUID(),started=Date.now();let timer,outcome='ok',rejectStopped;
      headers['X-Studio-Read-Id']=requestId;
      const stopped=new Promise((_,reject)=>{rejectStopped=reject});
      const aborted=()=>rejectStopped(controller.signal.reason);
      controller.signal.addEventListener('abort',aborted,{once:true});
      const disconnected=()=>{if(!res.writableEnded)controller.abort(Object.assign(new Error('read_cancelled'),{code:'read_cancelled'}))};
      res.once('close',disconnected);
      timer=setTimeout(()=>controller.abort(new StudioReadError('upstream_timeout')),dispatchTimeoutMs);timer.unref();
      try {
        if(res.destroyed)disconnected();
        const value=await Promise.race([Promise.resolve().then(()=>{controller.signal.throwIfAborted();return getDispatch({signal:controller.signal})}),stopped]);
        const body=JSON.stringify(value);
        if(!value||value.version!==1||value.status!=='ok'||!Array.isArray(value.tasks)||!Array.isArray(value.projects))throw new StudioReadError('invalid_schema');
        if(Buffer.byteLength(body)>MAX_RESPONSE)throw new StudioReadError('response_too_large');
        if(!res.destroyed)return send(200,body);
      } catch (error) {
        outcome=controller.signal.reason?.code==='read_cancelled'?'read_cancelled':error instanceof StudioReadError?error.code:'unavailable';
        const code=error instanceof StudioReadError&&SAFE_CODES.has(error.code)?error.code:'unavailable';
        if(!res.destroyed)return send(503,JSON.stringify({status:'unavailable',code}));
      } finally {
        clearTimeout(timer);res.off('close',disconnected);controller.signal.removeEventListener('abort',aborted);
        if(!controller.signal.aborted)controller.abort(Object.assign(new Error('read_finished'),{code:'read_finished'}));
        try{onDispatchTrace?.({request_id:requestId,outcome,elapsed_ms:Date.now()-started})}catch{}
      }
    }
    // `/` is the Female_Adult_01 studio. `/preview/daza-g` is the same document.
    // dist/index.html stays the template and is rewritten only in this response.
    if((req.method==='GET'||req.method==='HEAD')&&DAZA_ENTRY_PATHS.has(raw)){
      try{
        const body=renderDazaEntry((await readStatic('index.html')).toString('utf8'),{tts:(await ttsAvailable())?voiceTts.voice:''});
        if(!body)return send(500,'{"status":"preview_template_mismatch"}');
        return send(200,body,'text/html; charset=utf-8');
      }catch{return send(404,'{"status":"not_found"}')}
    }
    const asset = ASSETS.get(raw);
    if (!asset) return send(404, '{"status":"not_found"}');
    try {
      const body = await readStatic(asset[0]);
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
  server.on('upgrade', (req, socket, head) => {
    let pathname = '';
    try { pathname = new URL(req.url || '/', 'http://127.0.0.1').pathname; } catch {}
    if (pathname !== '/api/studio/voice') { socket.destroy(); return; }
    const address = server.address();
    const host = address && typeof address === 'object' ? `127.0.0.1:${address.port}` : '';
    if (!originAllowed(req, host, extraOrigins)) { socket.destroy(); return; }
    (async () => {
      let secret = null;
      try { secret = await ttsSettings.dialogSecret(); } catch {}
      if (!secret || !secret.api_key) {
        socket.write('HTTP/1.1 403 Forbidden\r\nContent-Length: 0\r\n\r\n');
        socket.destroy();
        return;
      }
      let bridge = null;
      let client = null;
      client = require('./studio-ws.cjs').attach(req, socket, head, {
        onMessage: (text) => {
          let message = null;
          try { message = JSON.parse(text); } catch { return; }
          if (!message || typeof message.type !== 'string') return;
          if (message.type === 'audio' && (typeof message.data !== 'string' || message.data.length > 16384)) return;
          bridge?.send({ type: message.type, data: message.data });
        },
        onClose: () => { try { bridge?.close(); } catch {} },
      });
      if (!client) return;
      // The realtime model only knows the studio if we hand it the data.
      const voiceTools = require('./studio-voice-tools.cjs');
      let instructions = '';
      let callSnapshot = null;
      try {
        callSnapshot = await getSnapshot();
        const context = require('./studio-voice-context.cjs');
        instructions = context.voiceInstructions('', context.buildVoiceContext(callSnapshot));
      } catch {}
      // The model may ask for details beyond the summary; run the tool against
      // the same snapshot the call started with and hand the text back.
      const handleToolCalls = async (event) => {
        const calls = voiceTools.collectCalls(event);
        if (!calls.length) return;
        const items = [];
        for (const call of calls) {
          let snapshot = callSnapshot;
          if (!snapshot) {
            try { snapshot = callSnapshot = await getSnapshot(); } catch {}
          }
          items.push({ call_id: call.callId, output: voiceTools.runTool(call.name, call.args, snapshot, { now: Date.now() }) });
        }
        bridge?.send({ type: 'tool_result', items });
      };
      bridge = (voiceBridge || require('./volc-voice.cjs').createVoiceBridge({ python: process.env.STUDIO_TTS_PYTHON || 'python3' })).start({
        config: { ...secret, instructions, tools: process.env.STUDIO_VOICE_TOOLS === '1' ? voiceTools.TOOLS : undefined },
        onEvent: (event) => {
          client?.sendText(JSON.stringify(event));
          if (event && event.type === 'response.function_call_arguments.done') {
            handleToolCalls(event).catch(() => {});
          }
        },
        onExit: () => { try { client?.sendClose(1000, 'bridge_closed'); } catch {} },
      });
      if (!bridge) { try { client.sendClose(1011, 'bridge_unavailable'); } catch {} }
    })().catch(() => { try { socket.destroy(); } catch {} });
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
module.exports = { createStudioServer, staticAssets: ASSETS, DEFAULT_DIST, renderDazaEntry, DAZA_ENTRY_PATHS };
