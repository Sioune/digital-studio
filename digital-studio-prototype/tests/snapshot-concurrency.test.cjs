'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),{createHash}=require('node:crypto');
const {createReplitReader}=require('../replit-read.cjs');
const {StudioReadError}=require('../studio-errors.cjs');
const observed='2026-11-11T06:00:00.000Z',earlier='2026-11-11T05:59:59.000Z',expiry='2026-11-11T06:05:00.000Z',now=()=>Date.parse(observed),token='sr_not_a_real_credential_123';
function deferred(){let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b});return {promise,resolve,reject}}
const pipeline=(works=[],at=observed)=>({schema:'replit-studio-read-v1',pipeline_schema:'replit-studio-pipeline-v1',source_system:'topic-video',read_only:true,observed_at:at,works,next_cursor:null});
function current(resource,items=[],at=observed){return {schema:'replit-studio-current-state-v1',source_system:'topic-video',read_only:true,resource,observed_at:at,snapshot_id:'snapshot-'+resource,snapshot_expires_at:expiry,total:items.length,items,has_more:false,end_of_snapshot:true,next_cursor:null}}
const sourceWork=()=>({work_id:'job_one',identity:{job_id:'job_one'},title:'工作流标题',updated_at:earlier,stages:[{stage:'production',state:'waiting',active:true,updated_at:earlier,revision:2},{stage:'owner_review',state:'done',active:false,updated_at:earlier,video_review:{stage:'voice_review',projection_state:'projected',owner_decision:'approve',decided_at:earlier}}]});
const production=()=>({job_id:'job_one',topic_id:'topic_one',workspace_section:'in_progress',workspace_sections:['in_progress'],workspace_badge:'口播稿已批准',status:'approved',status_label:'已批准',updated_at:earlier,status_updated_at:earlier,topic:{topic_id:'topic_one',title:'工作台当前标题'},production_url:'/production?job=job_one'});
const topic=()=>({topic_id:'topic_one',title:'独立选题',status:'pending',source_status:'pending',visibility_state:'visible',updated_at:earlier,status_updated_at:earlier,production_jobs:[],topic_url:'/?topic=topic_one'});
const resource=raw=>new URL(raw).pathname.split('/').at(-1);

test('all independent feeds start before the pipeline completes and normalization waits for all of them',async()=>{
 const gates={pipeline:deferred(),topics:deferred(),production:deferred()},started=[];
 const read=createReplitReader({token,now,getPage:async raw=>{const key=resource(raw);started.push(key);return gates[key].promise}});
 let done=false;const pending=read().then(value=>{done=true;return value});
 assert.deepEqual(started,['pipeline','topics','production']);
 gates.production.resolve(current('production',[production()]));gates.topics.resolve(current('topics',[topic()],earlier));
 await Promise.resolve();assert.equal(done,false,'no partial result while pipeline identity/details remain unresolved');
 gates.pipeline.resolve(pipeline([sourceWork()]));const result=await pending;
 assert.equal(result.observed_at,earlier);assert.equal(result.production[0].id,'job_one');assert.equal(result.production[0].title,'工作台当前标题');assert.equal(result.production[0].production_detail.preview.owner_decision,'approve');assert.equal(result.production[0].stage_urls.production,'https://topicv.replit.app/production?job=job_one');assert.equal(result.topics.length,1);
});

test('an optional failure is unavailable for this read and does not reuse an earlier successful feed',async()=>{
 let round=0;const read=createReplitReader({token,now,getPage:async raw=>{const key=resource(raw);if(key==='pipeline')return pipeline([sourceWork()]);if(key==='production')return current(key,[production()]);if(round)throw new StudioReadError('upstream_timeout');return current(key,[topic()])}});
 assert.equal((await read()).topics_status,'ok');round++;const result=await read();
 assert.equal(result.topics_status,'unavailable');assert.equal(result.topics,undefined);assert.equal(result.production_status,'ok');assert.equal(result.production[0].production_detail.revision,2);
});

test('a failed pipeline remains explicitly unknown while independent fresh feeds remain usable',async()=>{
 const read=createReplitReader({token,now,getPage:async raw=>{const key=resource(raw);if(key==='pipeline')throw new StudioReadError('upstream_network');return current(key,key==='topics'?[topic()]:[production()])}});
 const result=await read();assert.equal(result.pipeline_status,'unavailable');assert.equal(result.pipeline_observed_at,null);assert.equal(result.pipeline_error,'upstream_network');assert.deepEqual(result.works,[]);assert.equal(result.topics_status,'ok');assert.equal(result.production_status,'ok');assert.equal(result.production[0].production_detail,undefined);assert.equal(result.production[0].stage_urls.production,'https://topicv.replit.app/production?job=job_one');assert.equal(result.observed_at,observed);
});

test('the existing legacy fallback completes independently of pending optional reads without mixing them in',async()=>{
 const topics=deferred(),prod=deferred();const read=createReplitReader({token,now,getPage:async raw=>{const key=resource(raw);if(key==='pipeline')throw new StudioReadError('upstream_not_found');if(key==='topics')return topics.promise;if(key==='production')return prod.promise;if(key==='works')return {schema:'replit-studio-read-v1',read_only:true,source_system:'topic-video',observed_at:observed,works:[{warehouse_item_id:'legacy_one',title:'旧接口记录',updated_at:earlier,platforms:[]}],next_cursor:null};throw Error(key)}});
 const result=await read();assert.equal(result.works[0].id,'legacy_one');assert.equal(result.topics_status,'unavailable');assert.equal(result.production,undefined);
 // Optional rejections already have observers even after the fallback returned.
 topics.reject(new StudioReadError('upstream_not_found'));prod.reject(new StudioReadError('upstream_not_found'));await Promise.resolve();await Promise.resolve();
});

function image(width){const bytes=Buffer.alloc(40);Buffer.from([137,80,78,71,13,10,26,10]).copy(bytes);bytes.write('IHDR',12);bytes.writeUInt32BE(width,16);bytes.writeUInt32BE(240,20);return {bytes,sha:createHash('sha256').update(bytes).digest('hex')}}
function withCover(art){const work=sourceWork();work.covers={cover_4x3:{kind:'cover_4x3',sha256:art.sha,content_type:'image/png',byte_size:art.bytes.length,url:'/api/v1/studio-read/pipeline/job_one/covers/cover_4x3?sha256='+art.sha,binding:{work_id:'job_one'}}};return work}
test('a slower earlier read cannot replace the cover identity of a newer completed visit',async()=>{
 const oldGate=deferred(),old=image(320),latest=image(640);let pipelineCalls=0;
 const read=createReplitReader({token,now,coverCache:{get:(_key,fetcher)=>fetcher()},getCover:async(_path,_token,meta)=>({body:meta.sha256===latest.sha?latest.bytes:old.bytes,contentType:'image/png',sourceSha:meta.sha256}),getPage:async raw=>{const key=resource(raw);if(key==='pipeline')return ++pipelineCalls===1?oldGate.promise:pipeline([withCover(latest)]);return current(key)}});
 const earlierVisit=read(),newerVisit=read();await newerVisit;oldGate.resolve(pipeline([withCover(old)]));await earlierVisit;
 const result=await read.getCover('job_one','cover_4x3',latest.sha);assert.deepEqual(result.body,latest.bytes);
 await assert.rejects(read.getCover('job_one','cover_4x3',old.sha),{code:'invalid_schema'});
});

test('cancelling a later read prevents its eventual source result from changing the remembered cover',async()=>{
 const gate=deferred(),old=image(320),changed=image(640),ctrl=new AbortController();let rounds=0,seen=[];
 const read=createReplitReader({token,now,coverCache:{get:(_key,fetcher)=>fetcher()},getCover:async(_path,_token,meta)=>({body:meta.sha256===old.sha?old.bytes:changed.bytes,contentType:'image/png',sourceSha:meta.sha256}),getPage:async(raw,_token,options)=>{const key=resource(raw);if(options.signal)seen.push(options.signal);if(key==='pipeline')return ++rounds===1?pipeline([withCover(old)]):gate.promise;return current(key)}});
 await read();seen=[];const pending=read({signal:ctrl.signal});ctrl.abort();gate.resolve(pipeline([withCover(changed)]));await assert.rejects(pending);assert.equal(seen.length,3);assert.ok(seen.every(s=>s.aborted));assert.equal(new Set(seen).size,3);assert.deepEqual((await read.getCover('job_one','cover_4x3',old.sha)).body,old.bytes);await assert.rejects(read.getCover('job_one','cover_4x3',changed.sha),{code:'invalid_schema'});
});
