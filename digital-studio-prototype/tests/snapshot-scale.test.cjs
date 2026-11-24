'use strict';

// Rich, paginated source fixtures exercise the real reader and local HTTP
// response. No live source request, credential or production write is used.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const http=require('node:http');
const {readPipeline}=require('../pipeline-reader.cjs');
const {createReplitReader}=require('../replit-read.cjs');
const {createStudioServer}=require('../studio-server.cjs');
const {StudioReadError}=require('../studio-errors.cjs');
const observed='2026-11-11T06:00:00.000Z',prior='2026-11-11T05:00:00.000Z';
const now=()=>Date.parse(observed),digest='a'.repeat(64);
function work(index){
 const id='job-scale-'+index;
 return {work_id:id,identity:{job_id:id},title:'带完整节点与交付记录的来源任务 '+index,updated_at:observed,
  stages:[{stage:'production',state:'done',active:false,updated_at:prior,revision:2,nodes:['source','script','cover','video','promotion','delivery'].map(node=>({node,label:node,state:'done',raw_status:'approved',artifact_version:2,artifact_hash:digest,reason:'保留已有来源节点事实和版次信息'.repeat(8),updated_at:prior,basis:'production_milestones'}))},
   {stage:'owner_review',state:'done',active:false,updated_at:prior,video_review:{stage:'voice_review',projection_state:'projected',owner_decision:'approve',decided_at:prior,artifact_sha256:digest},package_review:{state:'approved',owner_decision:'approve',decided_at:prior,package_hash:digest,missing_kinds:[]}},
   {stage:'warehouse',state:'done',active:false,updated_at:prior}],
  version_status:{current_package:{package_hash:digest,review_state:'approved',archived:true,archived_warehouse_item_id:'wh-'+index,archived_warehouse_revision:2}},
  deliverables:['video_final','cover_3x4','cover_4x3','promotion'].map((kind,n)=>({artifact_id:'asset-'+index+'-'+n,kind,state:'verified',bound_revision:2,sha256:digest,byte_size:102400,created_at:prior,verified_at:prior,evidence_level:'source_recorded'})),
  executor:{state:'released',lease:{active:false,phase:'package_ready',phase_at:prior},recent_events:Array.from({length:6},(_,n)=>({phase:'phase-'+n,status:'done',next_node:'原有来源事件记录'.repeat(12),occurred_at:prior,received_at:prior,evidence_level:'executor_reported'}))}};
}
const page=(works,next_cursor=null)=>({schema:'replit-studio-read-v1',pipeline_schema:'replit-studio-pipeline-v1',source_system:'topic-video',read_only:true,observed_at:observed,works,next_cursor});
async function requestSnapshot(getSnapshot){
 const server=createStudioServer({getSnapshot});await new Promise(r=>server.listen(0,'127.0.0.1',r));
 try{return await new Promise((resolve,reject)=>{const req=http.get({hostname:'127.0.0.1',port:server.address().port,path:'/api/studio/live'},res=>{const chunks=[];res.on('data',c=>chunks.push(c));res.on('end',()=>resolve({status:res.statusCode,body:Buffer.concat(chunks),headers:res.headers}))});req.on('error',reject)})}
 finally{await new Promise(r=>server.close(r))}
}

test('more than ten bounded pipeline pages are read completely and the aggregate larger than 1 MiB is served over local HTTP',async()=>{
 const works=Array.from({length:280},(_,i)=>work(i)),requests=[];
 const reader=createReplitReader({token:'sr_test_not_a_real_credential',now,getPage:async(raw)=>{
  const url=new URL(raw);if(url.pathname!=='/api/v1/studio-read/pipeline')throw new StudioReadError('upstream_not_found');
  const limit=Number(url.searchParams.get('limit')),start=Number(url.searchParams.get('cursor')||0);
  assert.equal(limit,25,'rich pipeline entries use smaller transport pages');
  const response=page(works.slice(start,start+limit),start+limit<works.length?String(start+limit):null);
  const bytes=Buffer.byteLength(JSON.stringify(response));assert.ok(bytes<1024*1024,'each upstream page stays below the unchanged network budget');
  requests.push({start,count:response.works.length,bytes});return response;
 }});
 const response=await requestSnapshot(reader);assert.equal(response.status,200);assert.ok(response.body.length>1024*1024);
 const output=JSON.parse(response.body);assert.equal(requests.length,12);assert.equal(output.works.length,works.length);
 assert.deepEqual(output.works.map(x=>x.id),works.map(x=>x.work_id));
 assert.equal(output.works[279].production_detail.deliverables.items.length,4);
 assert.equal(output.works[279].production_detail.execution.events.length,6);
 assert.equal(output.works[279].production_detail.packaging.version_relation,'current_package');
 assert.equal(output.topics_status,'unavailable');assert.equal(output.production_status,'unavailable');
 assert.equal(response.headers['cache-control'],'private, no-store');
 assert.ok(!response.body.includes(Buffer.from('sr_test_not_a_real_credential')));
});

test('page overlap still selects the latest source revision and refuses equal-time conflicts',async()=>{
 const older={...work(1),updated_at:prior,title:'较早来源记录'},newer={...work(1),title:'较新来源记录'};
 for(const pair of [[older,newer],[newer,older]]){
  let n=0;const output=await readPipeline({token:'test',now,mapPlatform:p=>p,getPage:async()=>++n===1?page([pair[0]],'next'):page([pair[1],work(2)])});
  assert.equal(output.works.length,2);assert.equal(output.works[0].title,'较新来源记录');
 }
 let n=0;await assert.rejects(readPipeline({token:'test',now,mapPlatform:p=>p,getPage:async()=>++n===1?page([newer],'next'):page([{...newer,title:'冲突来源记录'}])}),{code:'pagination_error'});
});

test('pagination loops and a stream with no terminal page never return a truncated successful snapshot',async()=>{
 await assert.rejects(readPipeline({token:'test',now,mapPlatform:p=>p,getPage:async()=>page([work(1)],'same')}),{code:'pagination_error'});
 let calls=0;await assert.rejects(readPipeline({token:'test',now,mapPlatform:p=>p,getPage:async()=>page([work(calls)],'page-'+(++calls))}),{code:'pagination_error'});
 assert.equal(calls,100);
});

test('a genuinely oversized local aggregate fails explicitly without a partial success payload',async()=>{
 const output={version:1,status:'ok',observed_at:observed,works:Array.from({length:1800},(_,i)=>({id:'job-'+i,title:'任务 '+i,source_notes:'来源记录'.repeat(1000)}))};
 const response=await requestSnapshot(async()=>output);assert.equal(response.status,503);
 assert.deepEqual(JSON.parse(response.body),{status:'unavailable',code:'response_too_large'});
 assert.ok(response.body.length<1000,'no task subset or oversized source content leaks into the failure payload');
});
