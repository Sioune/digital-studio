'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {requestBody,mapResponse}=require('../studio-assistant-remote.cjs');
const {buildContext}=require('../studio-assistant-service.cjs');
function source(){
 const now=new Date().toISOString();return {version:1,status:'ok',observed_at:now,works:[{id:'w',title:'已入仓作品',stages:{archive:{state:'done',active:false,updated_at:now}}}],production_status:'ok',production_observed_at:now,production:[],topics_status:'ok',topics_observed_at:now,topics:[{id:'t',title:'待选题',topic_status:'pending',production_jobs_status:'known',production_jobs:[],stages:{}}]};
}
test('the remote contract preserves source types, unknown activity and exactly one facts snapshot',()=>{
 const {context}=buildContext(source()),body=requestBody({question:'最近入仓有哪些？',history:[],stage:'archive',context});
 assert.equal(body.facts.observed_at,context.generated_at);assert.equal(body.facts.source_times.pipeline,context.source_times.pipeline.observed_at);
 assert.ok(body.facts.references.some(r=>r.source==='warehouse'&&r.stage==='archive'&&r.task_id==='w'&&r.current===false));
 assert.ok(body.facts.references.some(r=>r.source==='topic'&&r.task_id==='t'));assert.ok(!JSON.stringify(body).includes('Bearer'));
});
test('only exact source references map back to local task identities',()=>{
 const {context}=buildContext(source()),body=requestBody({question:'最近入仓有哪些？',history:[],context});
 const ref=body.facts.references.find(r=>r.source==='warehouse');const mapped=mapResponse({schema:'studio-fann-answer-v1',answer:'这条已入仓。',references:[ref]},body);
 assert.deepEqual(mapped.refs,[{key:'work:w',stage:'archive'}]);
 assert.throws(()=>mapResponse({schema:'studio-fann-answer-v1',answer:'错误',references:[{...ref,task_id:'invented'}]},body),e=>e.code==='invalid_model_reference');
});
test('large topic pools keep complete totals and retrieve an older named topic alongside recent candidates',()=>{
 const data=source();data.topics=Array.from({length:400},(_,i)=>({...data.topics[0],id:'t-'+i,title:i===399?'NebulaTool 深度实测':'一般选题 '+i,collected_at:new Date(Date.now()-i*60000).toISOString()}));
 const {context}=buildContext(data,{question:'NebulaTool 这个选题做到哪里了？'});
 assert.equal(context.counts.topics.total,400);assert.equal(context.retrieval.total_records,401);assert.ok(context.records.length<=64);assert.ok(context.records.some(r=>r.id==='t-399'));
 const body=requestBody({question:'NebulaTool 这个选题做到哪里了？',history:[],context});assert.ok(body.facts.references.length<=250);assert.ok(Buffer.byteLength(JSON.stringify(context))<180000);
});

test('bulk updates on an old topic do not displace the recently collected topic candidates',()=>{
 const data=source();data.topics=Array.from({length:30},(_,i)=>({...data.topics[0],id:'topic-'+i,title:'来源标题 '+i,collected_at:new Date(Date.now()-i*60000).toISOString()}));
 data.topics[29].stages={topics:{state:'waiting',updated_at:new Date().toISOString()}};
 const {context}=buildContext(data,{question:'最近有哪些选题？'});assert.equal(context.counts.topics.total,30);assert.ok(context.records.some(r=>r.id==='topic-0'));assert.ok(!context.records.some(r=>r.id==='topic-29'));
});
