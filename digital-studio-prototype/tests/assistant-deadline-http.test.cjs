'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),{createStudioServer}=require('../studio-server.cjs'),{createAssistantService}=require('../studio-assistant-service.cjs');
function data(){const now=new Date().toISOString();return {version:1,status:'ok',observed_at:now,works:[],topics_status:'ok',topics_observed_at:now,topics:[],production_status:'ok',production_observed_at:now,production:[]};}
async function fixture(t,options){const traces=[],server=createStudioServer({answerQuestion:createAssistantService(options),onAssistantTrace:x=>traces.push(x)});await new Promise(r=>server.listen(0,'127.0.0.1',r));t.after(()=>new Promise(r=>server.close(r)));return {url:'http://127.0.0.1:'+server.address().port+'/api/studio/assistant',traces};}
const request=(url,signal)=>fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({question:'哪些任务要处理？'}),signal});

test('HTTP distinguishes a source timeout from a model timeout and returns a trace-correlated request id',{timeout:4000},async t=>{
 const a=await fixture(t,{getSnapshot:()=>new Promise(()=>{}),timeouts:{sourceMs:25,totalMs:100}}),res=await request(a.url),body=await res.json();assert.equal(res.status,504);assert.equal(body.code,'source_timeout');assert.equal(body.studio_snapshot,undefined);assert.equal(a.traces[0].request_id,body.request_id);assert.equal(a.traces[0].phase,'source');
 const b=await fixture(t,{getSnapshot:()=>data(),complete:()=>new Promise(()=>{}),timeouts:{modelMs:25,totalMs:100}}),reply=await request(b.url),failure=await reply.json();assert.equal(reply.status,504);assert.equal(failure.code,'model_timeout');assert.equal(failure.studio_snapshot.version,1);assert.equal(b.traces[0].request_id,failure.request_id);assert.equal(b.traces[0].phase,'model');
});

test('HTTP client cancellation aborts the provider and emits one terminal trace',{timeout:4000},async t=>{
 let started,aborted;const start=new Promise(r=>started=r),stop=new Promise(r=>aborted=r),ctrl=new AbortController();const {url,traces}=await fixture(t,{getSnapshot:()=>data(),complete:(_,options)=>{options.signal.addEventListener('abort',aborted,{once:true});started();return new Promise(()=>{})}});
 const pending=request(url,ctrl.signal);await start;ctrl.abort();await assert.rejects(pending);await stop;for(let n=0;n<50&&!traces.length;n++)await new Promise(r=>setTimeout(r,10));assert.equal(traces.length,1);assert.equal(traces[0].outcome,'question_cancelled');
});
