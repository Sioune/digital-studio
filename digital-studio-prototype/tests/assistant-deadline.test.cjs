'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),{createAssistantService}=require('../studio-assistant-service.cjs');
function data(){const at=new Date().toISOString();return {version:1,status:'ok',observed_at:at,works:[],topics_status:'ok',topics_observed_at:at,topics:[],production_status:'ok',production_observed_at:at,production:[]};}
function deferred(){let resolve;const promise=new Promise(r=>resolve=r);return {promise,resolve};}

test('a source deadline aborts its read, returns a phase-specific error, and never submits a model request',{timeout:2000},async()=>{
 let options,calls=0,trace;const gate=deferred(),ask=createAssistantService({getSnapshot:o=>{options=o;return gate.promise},complete:async()=>{calls++;return {answer:'不应调用',refs:[]}},timeouts:{sourceMs:25,totalMs:100}});
 await assert.rejects(ask({question:'现在多少任务？'},{onTrace:t=>trace=t}),e=>e.code==='source_timeout');assert.equal(options.signal.aborted,true);assert.equal(calls,0);assert.equal(trace.phase,'source');assert.equal(trace.outcome,'source_timeout');gate.resolve(data());await new Promise(r=>setImmediate(r));assert.equal(calls,0);
});

test('the total question deadline includes both reading and answering, retaining fresh screen facts on a model timeout',{timeout:2000},async()=>{
 let options,trace;const source=deferred(),started=deferred(),ask=createAssistantService({getSnapshot:()=>source.promise,complete:async(_,o)=>{options=o;started.resolve();return new Promise(()=>{})},timeouts:{sourceMs:150,modelMs:200,totalMs:70}});
 const pending=ask({question:'这里有哪些待审核任务？'},{onTrace:t=>trace=t});await new Promise(r=>setTimeout(r,20));source.resolve(data());await started.promise;
 await assert.rejects(pending,e=>e.code==='model_timeout'&&e.studio_snapshot?.version===1);assert.equal(options.signal.aborted,true);assert.equal(trace.outcome,'model_timeout');assert.equal(trace.phase,'model');assert.ok(trace.elapsed_ms<190,'phase timers cannot add up beyond the overall question deadline');
});

test('cancelling before or during a question stops local waiting and propagates to the provider',{timeout:2000},async()=>{
 let calls=0;const stopped=new AbortController();stopped.abort();const noRun=createAssistantService({getSnapshot:()=>{calls++;return data()}});await assert.rejects(noRun({question:'查任务'},{signal:stopped.signal}),e=>e.code==='question_cancelled');assert.equal(calls,0);
 const started=deferred(),ctrl=new AbortController();let signal;const ask=createAssistantService({getSnapshot:()=>data(),complete:async(_,options)=>{signal=options.signal;started.resolve();return new Promise(()=>{})}});const pending=ask({question:'当前有什么任务？'},{signal:ctrl.signal});await started.promise;ctrl.abort();await assert.rejects(pending,e=>e.code==='question_cancelled');assert.equal(signal.aborted,true);
});

test('completion timings contain no question text and a model failure still exposes only the normalized fresh snapshot',{timeout:2000},async()=>{
 let trace;const source=data(),ask=createAssistantService({getSnapshot:()=>source,complete:async()=>{throw Error('provider private error')} });await assert.rejects(ask({question:'这个私人问题不应写入计时记录'},{onTrace:t=>trace=t}),e=>e.code==='model_unavailable'&&e.studio_snapshot===source);assert.equal(trace.outcome,'model_unavailable');assert.ok(trace.source_ms>=0);assert.ok(trace.model_ms>=0);assert.ok(!JSON.stringify(trace).includes('私人'));
});
