'use strict';
const fs=require('node:fs/promises'),os=require('node:os'),nodePath=require('node:path');
const {test}=require('node:test');const assert=require('node:assert/strict');const http=require('node:http');const {createHash}=require('node:crypto');
const {safeCover,safeEntryLinks,safeAnalysisLinks,verifyImage}=require('../studio-media.cjs');const {createReplitReader}=require('../replit-read.cjs');const {createStudioServer}=require('../studio-server.cjs');
const {createCoverCache}=require('../cover-cache.cjs');
const now='2026-11-06T10:00:00Z',id='job_123',topic='topic_123',wh='wh_123';
const png=Buffer.alloc(40);Buffer.from([137,80,78,71,13,10,26,10]).copy(png);png.write('IHDR',12);png.writeUInt32BE(320,16);png.writeUInt32BE(240,20);const sha=createHash('sha256').update(png).digest('hex');
const item=()=>({work_id:id,title:'测试',updated_at:now,identity:{job_id:id,topic_id:topic,publication_task_ids:['pt_1']},stages:[{stage:'production',state:'in_progress',updated_at:now,revision:2}],warehouse_items:[{warehouse_item_id:wh,is_current_package_version:true}],covers:{cover_4x3:{kind:'cover_4x3',content_type:'image/png',byte_size:png.length,sha256:sha,url:`/api/v1/studio-read/pipeline/${id}/covers/cover_4x3?sha256=${sha}`,binding:{work_id:id,job_id:id,revision:2,warehouse_item_id:null,match:'current_revision_verified'},integrity:{algorithm:'sha256',checked_on_read:true}}},entry_links:{topic:{url:`/?topic=${topic}`,target:{topic_id:topic}},production:{url:`/production?job=${id}`,target:{job_id:id}},warehouse:{url:`/warehouse?item=${wh}`,target:{warehouse_item_id:wh,is_current_package_version:true}},publication:{url:null},analytics:{url:'/data/legacy?video_id=vid_1',entries:[{url:'/data/legacy?video_id=vid_1',publication_task_id:'pt_1'}]}}});
const data=w=>({schema:'replit-studio-read-v1',pipeline_schema:'replit-studio-pipeline-v1',source_system:'topic-video',read_only:true,observed_at:now,works:[w],next_cursor:null});
const analysisItem=()=>({
 work_id:id,identity:{job_id:id,publication_task_ids:['pt_douyin','pt_bilibili']},
 stages:[{stage:'publication',platforms:[{platform:'douyin',task_id:'pt_douyin'},{platform:'bilibili',task_id:'pt_bilibili'}]}],
 entry_links:{analytics:{stage:'analytics',url:null,reason:'one_data_record_per_platform_see_entries',entries:[
  {platform:'douyin',publication_task_id:'pt_douyin',url:'/data/legacy?video_id=data_douyin'},
  {platform:'bilibili',publication_task_id:'pt_bilibili',url:'/data/legacy?video_id=data_bilibili'}
 ]}}
});

test('multi-platform analysis preserves each source-provided data page without picking a default',()=>{
 const w=analysisItem();
 assert.deepEqual(safeAnalysisLinks(w),[
  {platform:'douyin',publication_task_id:'pt_douyin',url:'https://topicv.replit.app/data/legacy?video_id=data_douyin'},
  {platform:'bilibili',publication_task_id:'pt_bilibili',url:'https://topicv.replit.app/data/legacy?video_id=data_bilibili'}
 ]);
 assert.equal(safeEntryLinks(w).analysis,undefined);
});

test('single analysis entry can retain the existing direct-link interface',()=>{
 const w=analysisItem();w.entry_links.analytics.entries.pop();w.entry_links.analytics.url=w.entry_links.analytics.entries[0].url;
 assert.equal(safeAnalysisLinks(w).length,1);
 assert.equal(safeAnalysisLinks(w)[0].url,safeEntryLinks(w).analysis);
});

test('analysis links require both work identity membership and a unique current platform task',()=>{
 for(const mutate of [
  w=>w.identity.publication_task_ids=['pt_bilibili'],
  w=>w.identity.publication_task_ids='pt_douyin',
  w=>w.stages[0].platforms[0].task_id='pt_other',
  w=>w.stages[0].platforms[0].platform='kuaishou',
  w=>w.stages[0].platforms.push({...w.stages[0].platforms[0]}),
  w=>w.stages.push(structuredClone(w.stages[0])),
  w=>w.stages[0].platforms=null,
  w=>w.stages=[]
 ]){
  const w=analysisItem();mutate(w);
  assert.equal(safeAnalysisLinks(w).some(link=>link.publication_task_id==='pt_douyin'),false);
 }
});

test('analysis links keep valid other platforms when one entry points outside the exact data-page contract',()=>{
 for(const url of [
  '//evil.example/data/legacy?video_id=data_douyin',
  'https://topicv.replit.app/data/legacy?video_id=data_douyin',
  '/publishing?video_id=data_douyin',
  '/data/legacy?task_id=pt_douyin',
  '/data/legacy?video_id=data_douyin&token=secret',
  '/data/legacy?video_id=data_douyin&video_id=other',
  '/data/legacy?video_id=data_douyin#other',
  '/data/legacy?video_id=invalid%2Fid',
  null
 ]){
  const w=analysisItem();w.entry_links.analytics.entries[0].url=url;
  assert.deepEqual(safeAnalysisLinks(w).map(link=>link.platform),['bilibili']);
 }
});

test('ambiguous data-page targets never select the first entry for a platform task',()=>{
 const w=analysisItem(),entry=w.entry_links.analytics.entries[0];
 w.entry_links.analytics.entries.push({...entry});
 assert.equal(safeAnalysisLinks(w).length,2);
 w.entry_links.analytics.entries.push({...entry,url:'/data/legacy?video_id=another_data_record'});
 w.entry_links.analytics.entries.push({...entry});
 assert.deepEqual(safeAnalysisLinks(w).map(link=>link.platform),['bilibili']);
});

test('analysis helper accepts missing source data without inventing a page',()=>{
 for(const w of [null,{},item(),{entry_links:{analytics:{url:'/data/legacy?video_id=guessed'}}}])assert.deepEqual(safeAnalysisLinks(w),[]);
});
test('source-supplied cover and entry links preserve exact identity and safe local proxy',()=>{let w=item(),m=safeCover(w),links=safeEntryLinks(w);assert.equal(m.sha256,sha);assert.equal(m.local_path,`/api/studio/cover/${id}/cover_4x3/${sha}`);assert.equal(links.production,`https://topicv.replit.app/production?job=${id}`);assert.equal(links.topics,`https://topicv.replit.app/?topic=${topic}`);assert.equal(links.archive,`https://topicv.replit.app/warehouse?item=${wh}`);assert.equal(links.analysis,'https://topicv.replit.app/data/legacy?video_id=vid_1');assert.equal(links.publish,undefined);assert.equal(verifyImage(png,'image/png',m),true)});
test('reject bad origins, task IDs, unrelated versions, extraneous params and invalid bytes',()=>{for(const mutate of [w=>w.covers.cover_4x3.binding.work_id='other',w=>w.covers.cover_4x3.url='https://evil.example/image',w=>w.covers.cover_4x3.url+='&token=secret',w=>w.covers.cover_4x3.sha256='not-a-hash',w=>w.covers.cover_4x3.byte_size=100000000,w=>w.covers.cover_4x3.content_type='image/svg+xml']){const w=item();mutate(w);assert.equal(safeCover(w),null)}for(const mutate of [w=>w.entry_links.production.url='//evil.example/production?job=job_123',w=>w.entry_links.production.url='/production?job=other',w=>w.entry_links.production.url='/production?job=job_123&token=secret',w=>w.entry_links.production.target.job_id='other']){const w=item();mutate(w);assert.equal(safeEntryLinks(w).production,undefined)}let meta=safeCover(item());assert.equal(verifyImage(Buffer.alloc(png.length),'image/png',meta),false);assert.equal(verifyImage(png,'image/jpeg',meta),false)});
test('source is authoritative for warehouse cover version and local work identity remains required',()=>{const w=item();w.work_id=wh;w.identity={current_warehouse_item_id:wh};w.warehouse_items=[{warehouse_item_id:wh,is_current:true,purged_at:null,superseded_by:null}];w.covers.cover_4x3={...w.covers.cover_4x3,url:`/api/v1/studio-read/pipeline/${wh}/covers/cover_4x3?sha256=${sha}`,binding:{work_id:wh,job_id:null,warehouse_item_id:wh,match:'warehouse_source_revision'}};assert.ok(safeCover(w));w.warehouse_items[0].superseded_by='other';assert.ok(safeCover(w))});
test('source-provided cover does not get blocked by a second local version review',()=>{const w=item();w.identity.current_warehouse_item_id=wh;w.stages=[{stage:'production',state:'unknown',active:false,updated_at:now,revision:null}];w.warehouse_items=[{warehouse_item_id:wh,is_current:true,purged_at:null,superseded_by:null}];w.covers.cover_4x3.binding={work_id:id,job_id:id,revision:null,warehouse_item_id:wh,match:'warehouse_source_revision'};w.entry_links.warehouse.target.is_current_package_version=false;assert.ok(safeCover(w));assert.equal(safeEntryLinks(w).archive,`https://topicv.replit.app/warehouse?item=${wh}`);w.stages[0].active=true;assert.ok(safeCover(w));assert.equal(safeEntryLinks(w).archive,`https://topicv.replit.app/warehouse?item=${wh}`);w.stages[0].active=false;w.stages[0].revision=2;assert.ok(safeCover(w))});
test('proxy is constrained to a recently observed source-bound cover and verifies returned image',async()=>{let observed=Date.parse(now),seen=[];const reader=createReplitReader({token:'sr_abcdefghijklmnop',now:()=>observed,getPage:async()=>data(item()),getCover:async(path,token,meta)=>{seen.push({path,meta});return {body:png,contentType:'image/png',sourceSha:sha}}});await assert.rejects(reader.getCover(id,'cover_4x3',sha));let snapshot=await reader();assert.equal(snapshot.works[0].cover_url,`/api/studio/cover/${id}/cover_4x3/${sha}`);assert.ok(!JSON.stringify(snapshot).includes('/api/v1/studio-read/pipeline'));assert.equal((await reader.getCover(id,'cover_4x3',sha)).body.length,png.length);await assert.rejects(reader.getCover(id,'cover_4x3','0'.repeat(64)));observed+=300001;await assert.rejects(reader.getCover(id,'cover_4x3',sha));assert.equal(seen.length,1)});
test('cached image is unusable when source version changes or work disappears',async()=>{let w=item(),calls=0;const cache=createCoverCache({transform:async image=>image});const reader=createReplitReader({token:'sr_abcdefghijklmnop',now:()=>Date.parse(now),coverCache:cache,getPage:async()=>({...data(w),works:w?[w]:[]}),getCover:async(path,token,meta)=>{calls++;return {body:png,contentType:'image/png',sourceSha:meta.sha256}}});await reader();await reader.getCover(id,'cover_4x3',sha);await reader.getCover(id,'cover_4x3',sha);assert.equal(calls,1);let next='1'.repeat(64);w=item();w.covers.cover_4x3.sha256=next;w.covers.cover_4x3.url=`/api/v1/studio-read/pipeline/${id}/covers/cover_4x3?sha256=${next}`;await reader();await assert.rejects(reader.getCover(id,'cover_4x3',sha));await reader.getCover(id,'cover_4x3',next);assert.equal(calls,2);w=null;await reader();await assert.rejects(reader.getCover(id,'cover_4x3',next))});
test('work removed during an in-flight image request cannot return a cached display copy',async()=>{let w=item(),release;const gate=new Promise(r=>release=r);const reader=createReplitReader({token:'sr_abcdefghijklmnop',now:()=>Date.parse(now),coverCache:createCoverCache({transform:async image=>image}),getPage:async()=>({...data(w),works:w?[w]:[]}),getCover:async()=>{await gate;return {body:png,contentType:'image/png',sourceSha:sha}}});await reader();const pending=reader.getCover(id,'cover_4x3',sha);w=null;await reader();release();await assert.rejects(pending)});
test('loopback image route rejects cross-origin and mutations and returns only bounded image',async()=>{const getSnapshot=async()=>({version:1,status:'ok',works:[]});let calls=0;getSnapshot.getCover=async()=>{calls++;return {body:png,contentType:'image/png'}};const server=createStudioServer({getSnapshot});await new Promise(r=>server.listen(0,'127.0.0.1',r));const port=server.address().port,path=`/api/studio/cover/${id}/cover_4x3/${sha}`;const request=(p,opt={})=>new Promise((resolve,reject)=>{let req=http.request({host:'127.0.0.1',port,path:p,method:opt.method||'GET',headers:opt.headers||{}},res=>{let b=[];res.on('data',c=>b.push(c));res.on('end',()=>resolve({status:res.statusCode,headers:res.headers,body:Buffer.concat(b)}))});req.on('error',reject);req.end()});try{assert.equal((await request(path,{headers:{origin:'https://evil.example'}})).status,403);assert.equal((await request(path,{method:'POST'})).status,405);assert.equal((await request(path+'?x=1')).status,404);let r=await request(path);assert.equal(r.status,200);assert.equal(r.headers['content-type'],'image/png');assert.equal(r.headers['cache-control'],'private, max-age=604800, immutable');assert.deepEqual(r.body,png);assert.equal(calls,1)}finally{await new Promise(r=>server.close(r))}});


test('persistent thumbnails survive a reader restart while removed works and changed versions still follow the fresh source',async t=>{
 const directory=await fs.mkdtemp(nodePath.join(os.tmpdir(),'studio-media-disk-'));t.after(async()=>{for(const name of await fs.readdir(directory))await fs.unlink(nodePath.join(directory,name));await fs.rmdir(directory)});
 let w=item(),loads=0;const make=()=>createReplitReader({token:'sr_abcdefghijklmnop',now:()=>Date.parse(now),coverCache:createCoverCache({diskDir:directory,transform:async image=>image}),getPage:async()=>({...data(w),works:w?[w]:[]}),getCover:async()=>{loads++;return {body:png,contentType:'image/png',sourceSha:w.covers.cover_4x3.sha256}}});
 const one=make();await one();await one.getCover(id,'cover_4x3',sha);assert.equal(loads,1);
 const two=make();await two();assert.deepEqual((await two.getCover(id,'cover_4x3',sha)).body,png);assert.equal(loads,1);
 const next='e'.repeat(64);w=item();w.covers.cover_4x3.sha256=next;w.covers.cover_4x3.url='/api/v1/studio-read/pipeline/'+id+'/covers/cover_4x3?sha256='+next;await two();await assert.rejects(two.getCover(id,'cover_4x3',sha));await two.getCover(id,'cover_4x3',next);assert.equal(loads,2);
 w=null;await two();await assert.rejects(two.getCover(id,'cover_4x3',next));
});
