'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const vm = require('node:vm');
const { createStudioServer } = require('../studio-server.cjs');
const { StudioReadError } = require('../studio-errors.cjs');

async function runServer(provider, fn) {
  const server = createStudioServer(provider ? { getSnapshot: provider } : {});
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const port = server.address().port;
  const request = (url, options={}) => new Promise((resolve, reject) => {
    const req = http.request({host:'127.0.0.1',port,path:url,method:options.method||'GET',headers:options.headers||{}}, res => {
      const chunks=[];res.on('data',c=>chunks.push(c));res.on('end',()=>{const bytes=Buffer.concat(chunks);resolve({status:res.statusCode,headers:res.headers,body:bytes.toString('utf8'),bytes})});
    }); req.on('error',reject);req.end();
  });
  try { await fn(request, port); } finally { await new Promise(resolve => server.close(resolve)); }
}

test('serves the four explicitly listed Fann assets as PNG, and rejects other paths',async()=>{
  await runServer(null,async request=>{
    for(const name of ['studio-scene-control-empty-v1.png','ai-workspace-room-empty-v1.png','dispatch-room-v1.png','fann-walk.png','fann-steps.png']){
      const response=await request('/'+name);
      assert.equal(response.status,200,name);assert.equal(response.headers['content-type'],'image/png');
      assert.deepEqual(response.bytes.subarray(0,8),Buffer.from([137,80,78,71,13,10,26,10]));
      assert.equal((await request('/'+name,{method:'HEAD'})).status,200);
      assert.equal((await request('/'+name,{headers:{origin:'https://attacker.example'}})).status,403);
    }
    assert.equal((await request('/fann-not-allowlisted.png')).status,404);
  });
});

test('large static assets revalidate their actual contents while live data is never cached',async()=>{
 let calls=0;
 await runServer(()=>({version:1,status:'ok',works:[],serial:++calls}),async request=>{
  for(const url of ['/fann-3d.glb','/ai-workspace-room-empty-v1.png']){
   const first=await request(url);assert.equal(first.status,200);assert.equal(first.headers['cache-control'],'private, no-cache');assert.match(first.headers.etag,/^"[0-9a-f]{64}"$/);
   const cached=await request(url,{headers:{'if-none-match':first.headers.etag}});assert.equal(cached.status,304);assert.equal(cached.bytes.length,0);
   const weak=await request(url,{method:'HEAD',headers:{'if-none-match':'W/'+first.headers.etag}});assert.equal(weak.status,304);assert.equal(weak.bytes.length,0);
   const changed=await request(url,{headers:{'if-none-match':'"old-version"'}});assert.equal(changed.status,200);assert.deepEqual(changed.bytes,first.bytes);
  }
  const live1=await request('/api/studio/live'),live2=await request('/api/studio/live',{headers:{'if-none-match':'*'}});
  assert.equal(live1.headers['cache-control'],'private, no-store');assert.equal(live2.status,200);assert.equal(JSON.parse(live2.body).serial,2);
  assert.equal((await request('/live-mode.js')).headers['cache-control'],'private, no-store');
 });
});

test('serves the 3D character and its pinned local modules only to the local origin',async()=>{
  await runServer(null,async(request,port)=>{
    const model=await request('/fann-3d.glb');
    assert.equal(model.status,200);
    assert.equal(model.headers['content-type'],'model/gltf-binary');
    assert.equal(model.bytes.toString('ascii',0,4),'glTF');
    assert.equal(model.bytes.readUInt32LE(8),model.bytes.length);
    const metadata=JSON.parse(model.bytes.subarray(20,20+model.bytes.readUInt32LE(12)).toString('utf8').trim());
    assert.ok(metadata.skins?.length,'3D model must include a skin');
    assert.deepEqual(metadata.animations.map(animation=>animation.name).sort(),['Fann_Talk','Fann_Tech_Idle','Fann_Tech_Walk_InPlace']);
    for(const filename of ['three.module.js','three.core.js','GLTFLoader.js','BufferGeometryUtils.js','SkeletonUtils.js']){
      const url='/vendor/'+filename, response=await request(url);
      assert.equal(response.status,200,url);
      assert.match(response.headers['content-type'],/^text\/javascript/);
      assert.ok(response.bytes.length>100,url);
      assert.equal((await request(url,{headers:{origin:'https://attacker.example'}})).status,403);
    }
    for(const method of ['GET','HEAD']){
      const url='/fann-motion-controller.js',controller=await request(url,{method});
      assert.equal(controller.status,200,method+' '+url);
      assert.match(controller.headers['content-type'],/^text\/javascript(?:;|$)/);
      assert.equal(controller.headers['cache-control'],'private, no-store');
      if(method==='HEAD')assert.equal(controller.bytes.length,0);
      else assert.match(controller.body,/FannMotionController/);
      assert.equal((await request(url,{method,headers:{origin:'https://attacker.example'}})).status,403);
      assert.equal((await request(url,{method,headers:{'sec-fetch-site':'cross-site'}})).status,403);
      assert.equal((await request(url,{method,headers:{origin:`http://127.0.0.1:${port}`}})).status,200);
    }
    assert.equal((await request('/fann-3d.glb',{method:'HEAD'})).status,200);
    assert.equal((await request('/vendor/not-allowlisted.js')).status,404);
    assert.equal((await request('/vendor/%2e%2e/studio-server.cjs')).status,404);
  });
});

test('unconfigured live endpoint fails closed without exposing environment', async () => {
  process.env.STUDIO_READ_TOKEN='test-secret-never-return';
  try { await runServer(null, async request => {
    const r=await request('/api/studio/live');
    assert.equal(r.status,503);assert.equal(r.headers['cache-control'],'private, no-store');
    assert.ok(!r.body.includes('test-secret-never-return'));
    assert.equal((await request('/')).status,200);
  }); } finally { delete process.env.STUDIO_READ_TOKEN; }
});
test('rejects nonlocal host, cross-origin and mutations before provider call', async () => {
  let calls=0;
  await runServer(async()=>{calls++;return {version:1,status:'ok',works:[]}}, async(request,port)=>{
    assert.equal((await request('/api/studio/live',{headers:{host:'attacker.example'}})).status,403);
    assert.equal((await request('/api/studio/live',{headers:{origin:'https://attacker.example'}})).status,403);
    assert.equal((await request('/api/studio/live',{headers:{'sec-fetch-site':'cross-site'}})).status,403);
    assert.equal((await request('/api/studio/live',{method:'POST'})).status,405);
    assert.equal((await request('/%2e%2e/studio-server.cjs')).status,404);
    assert.equal(calls,0);
    assert.equal((await request('/api/studio/live',{headers:{origin:`http://127.0.0.1:${port}`}})).status,200);
    assert.equal(calls,1);
  });
});
test('a top-level entry navigation can open the local studio from an external link',async()=>{
  let calls=0;
  const navigation={'sec-fetch-site':'cross-site','sec-fetch-mode':'navigate','sec-fetch-dest':'document'};
  await runServer(async()=>{calls++;return {version:1,status:'ok',works:[]}},async(request,port)=>{
    for(const path of ['/','/index.html'])for(const method of ['GET','HEAD']){
      const r=await request(path,{method,headers:navigation});
      assert.equal(r.status,200,`${method} ${path}`);
      assert.match(r.headers['content-type'],/^text\/html/);
      if(method==='HEAD')assert.equal(r.bytes.length,0);
    }
    assert.equal(calls,0);
    for(const path of ['/api/studio/live','/live-mode.js','/data.json','/studio-scene.png']){
      assert.equal((await request(path,{headers:navigation})).status,403,path);
    }
    for(const headers of [
      {...navigation,host:'attacker.example'},
      {...navigation,origin:'https://attacker.example'},
      {...navigation,'sec-fetch-mode':'cors'},
      {...navigation,'sec-fetch-dest':'iframe'},
      {'sec-fetch-site':'cross-site'}
    ])assert.equal((await request('/',{headers})).status,403);
    assert.equal((await request('/',{method:'POST',headers:navigation})).status,403);
    assert.equal((await request('/index.html?next=/api/studio/live',{headers:navigation})).status,403);
    assert.equal((await request('/api/studio/live',{headers:{origin:`http://127.0.0.1:${port}`,'sec-fetch-site':'same-origin'}})).status,200);
    assert.equal(calls,1);
  });
});
test('provider failures and invalid payloads are generic errors', async()=>{
  await runServer(async()=>{throw new Error('secret provider diagnostic')},async request=>{
    const r=await request('/api/studio/live');assert.equal(r.status,503);assert.ok(!r.body.includes('secret'));
  });
  await runServer(async()=>({version:2,status:'ok',works:[]}),async request=>{
    assert.equal((await request('/api/studio/live')).status,503);
  });
});
test('exposes only allowlisted diagnostic codes, never raw provider errors', async()=>{
  for (const code of ['upstream_unauthorized','upstream_forbidden','upstream_rate_limited','upstream_http_error','upstream_timeout','upstream_network','invalid_schema','pagination_error','response_too_large']) {
    await runServer(async()=>{ throw new StudioReadError(code); },async request=>{
      const r=await request('/api/studio/live'); assert.equal(r.status,503);
      assert.deepEqual(JSON.parse(r.body),{status:'unavailable',code});
    });
  }
  await runServer(async()=>{const e=new Error('secret-data');e.code='upstream_unauthorized';throw e},async request=>{
    const r=await request('/api/studio/live');assert.deepEqual(JSON.parse(r.body),{status:'unavailable',code:'unavailable'});
  });
});
test('serves the sampling projection as a local JavaScript resource with HEAD support', async()=>{
  await runServer(null, async(request,port)=>{
    const script=await request('/sampling-state.js');
    assert.equal(script.status,200);
    assert.match(script.headers['content-type'],/^text\/javascript(?:;|$)/);
    assert.equal(script.headers['cache-control'],'private, no-store');
    assert.ok(script.bytes.length>100);
    assert.match(script.body,/StudioSamplingState/);
    const head=await request('/sampling-state.js',{method:'HEAD'});
    assert.equal(head.status,200);
    assert.equal(head.headers['content-type'],script.headers['content-type']);
    assert.equal(head.bytes.length,0);
    assert.equal((await request('/sampling-state.js',{headers:{origin:'https://attacker.example'}})).status,403);
    assert.equal((await request('/sampling-state.js',{headers:{'sec-fetch-site':'cross-site'}})).status,403);
    assert.equal((await request('/sampling-state.js',{headers:{origin:`http://127.0.0.1:${port}`}})).status,200);
  });
});

test('serves the trend, micro-monitor and assistant modules as local JavaScript resources',async()=>{
  await runServer(null,async(request,port)=>{
    for(const [filename,exportName]of [['sample-series.js','StudioSampleSeries'],['monitor-glyphs.js','StudioMonitorGlyphs'],['production-detail.js','StudioProductionDetail'],['work-attention.js','StudioWorkAttention'],['production-filters.js','StudioProductionFilters'],['workflow-filters.js','StudioWorkflowFilters'],['publication-state.js','StudioPublicationState'],['sampling-results.js','StudioSamplingResults'],['studio-coverage.js','StudioCoverage'],['feed-state.js','StudioFeedState'],['fann-travel-timing.js','StudioFannTravelTiming'],['studio-assistant.js','StudioAssistant'],['snapshot-changes.js','StudioSnapshotChanges']]){
      const url='/'+filename,script=await request(url);assert.equal(script.status,200,url);assert.match(script.headers['content-type'],/^text\/javascript(?:;|$)/);assert.equal(script.headers['cache-control'],'private, no-store');assert.ok(script.bytes.length>100);assert.ok(script.body.includes(exportName));
      const head=await request(url,{method:'HEAD'});assert.equal(head.status,200);assert.equal(head.bytes.length,0);assert.equal(head.headers['content-type'],script.headers['content-type']);
      assert.equal((await request(url,{headers:{origin:'https://attacker.example'}})).status,403);assert.equal((await request(url,{headers:{'sec-fetch-site':'cross-site'}})).status,403);assert.equal((await request(url,{headers:{origin:`http://127.0.0.1:${port}`}})).status,200);
    }
  });
});

test('served HTML loads source projections and display helpers in dependency order before live mode', async()=>{
  await runServer(null, async request=>{
    const page=await request('/');assert.equal(page.status,200);
    const scripts=[...page.body.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)];
    const external=scripts.map(m=>m[1].match(/\bsrc=["']([^"']+)["']/i)?.[1]).filter(Boolean);
    assert.deepEqual(external,['./pipeline-state.js','./sampling-state.js','./sample-series.js','./monitor-glyphs.js','./production-detail.js','./work-attention.js','./production-filters.js','./workflow-filters.js','./publication-state.js','./sampling-results.js','./studio-coverage.js','./feed-state.js','./studio-assistant.js','./snapshot-changes.js','./work-trace.js','./studio-navigation.js','./studio-search.js','./fann-travel-timing.js','./studio-model-settings.js','./studio-regions.js','./studio-region-render.js','/candidates/daza-g/daza-travel-timing.js','/candidates/daza-g/daza-workspace.js','/candidates/daza-g/daza-preview-boot.js','/candidates/daza-g/daza-supervision.js','/candidates/daza-g/daza-perf.js','./live-mode.js','/candidates/daza-g/daza-card-brief.js','/candidates/daza-g/daza-preview.js','/candidates/daza-g/daza-supervision-ui.js','./studio-dispatch.js','./studio-voice-call.js']);
    assert.match(page.body,/data-candidate="daza-g"/);
    assert.doesNotMatch(page.body,/src="\.\/fann-3d\.js"/);
    assert.equal(scripts.filter(m=>m[2].includes('root.StudioPipelineState')).length,0);
    assert.equal(scripts.filter(m=>m[2].includes('root.StudioSamplingState')).length,0);
    const projection=await request('/pipeline-state.js');assert.equal(projection.status,200);
    const sampling=await request('/sampling-state.js');assert.equal(sampling.status,200);
    const series=await request('/sample-series.js');assert.equal(series.status,200);
    const monitors=await request('/monitor-glyphs.js');assert.equal(monitors.status,200);
    const productionDetail=await request('/production-detail.js');assert.equal(productionDetail.status,200);
    const workAttention=await request('/work-attention.js');assert.equal(workAttention.status,200);
    const assistant=await request('/studio-assistant.js');assert.equal(assistant.status,200);
    const trace=await request('/work-trace.js');assert.equal(trace.status,200);assert.match(trace.body,/root.StudioWorkTrace/);
    const navigation=await request('/studio-navigation.js');assert.equal(navigation.status,200);assert.match(navigation.body,/root.StudioNavigation/);
    const search=await request('/studio-search.js');assert.equal(search.status,200);assert.match(search.body,/root.StudioSearch/);
    const live=await request('/live-mode.js');assert.equal(live.status,200);
    const browser={};for(const resource of [projection,sampling,series,monitors,productionDetail,workAttention,await request('/feed-state.js'),assistant])vm.runInNewContext(resource.body,browser);
    const now=new Date().toISOString();
    const view=browser.StudioPipelineState.project({observed_at:now},{id:'job',stages:{archive:{state:'done',updated_at:now}}});
    assert.equal(view.stages.archive.label,'已有入仓记录');
    assert.equal(view.stages.archive.visual,'done');
    assert.equal(typeof browser.StudioSamplingState.project,'function');
    assert.equal(typeof browser.StudioSamplingState.taskView,'function');
    const sampleView=browser.StudioSamplingState.project({state:'done'},{collection_tasks_status:'known',collection_tasks:[]});
    assert.equal(sampleView.label,'采样已完成');
    assert.equal(sampleView.known,true);
    assert.equal(sampleView.total,0);
    const task=browser.StudioSamplingState.taskView({id:'sample-1',state:'collected',target_hours:24});
    assert.equal(task.id,'sample-1');
    assert.equal(task.label,'已采样');
    assert.equal(task.window,'T+24h');
    assert.equal(typeof browser.StudioSampleSeries.project,'function');assert.equal(browser.StudioSampleSeries.project([]).length,0);
    for(const name of ['production','sampling','platforms','append','appendProduction','appendSampling','appendPlatforms'])assert.equal(typeof browser.StudioMonitorGlyphs[name],'function');
    assert.equal(browser.StudioMonitorGlyphs.production({stages:{production:{nodes:[]}}},{width:53,height:25}).empty,true);
    assert.equal(typeof browser.StudioAssistant.project,'function');assert.equal(typeof browser.StudioAssistant.answer,'function');assert.equal(typeof browser.StudioAssistant.reply,'function');
    assert.equal(typeof browser.StudioWorkAttention.project,'function');
    assert.match(browser.StudioAssistant.reply({version:1,status:'ok',observed_at:now,works:[],topics_status:'ok',topics_observed_at:now,topics:[],production_status:'ok',production_observed_at:now,production:[]},'你好'),/你好/);
  });
});

test('assistant keeps byok response and network failures instead of calling them model_unavailable', async () => {
  const now = new Date().toISOString();
  const snapshot = {version:1,status:'ok',observed_at:now,works:[],topics_status:'ok',topics_observed_at:now,topics:[],production_status:'ok',production_observed_at:now,production:[]};
  for (const code of ['byok_invalid_response', 'byok_network']) {
    const getSnapshot = async () => snapshot;
    getSnapshot.askAssistant = async () => { throw Object.assign(new Error(code), {code}); };
    const server = createStudioServer({getSnapshot});
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    try {
      const response = await fetch('http://127.0.0.1:' + server.address().port + '/api/studio/assistant', {method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({question:'现在整体进度怎么样，有什么需要我处理的？', history:[]})});
      const body = await response.json();
      assert.equal(response.status, 503);
      assert.equal(body.code, code);
      assert.equal(body.studio_snapshot.status, 'ok');
    } finally {
      await new Promise(resolve => server.close(resolve));
    }
  }
});
