'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),Pages=require('../assistant-topic-pages.cjs'),{createAssistantService}=require('../studio-assistant-service.cjs');
function fixture(){const stamp=new Date().toISOString();return {version:1,status:'ok',observed_at:stamp,works:[],production_status:'ok',production_observed_at:stamp,production:[],topics_status:'ok',topics_observed_at:stamp,topics:Array.from({length:100},(_,i)=>({id:'t-'+i,title:(i<60?'OpenAI':'其它')+' 选题 '+i,collected_at:new Date(Date.now()-i*10000).toISOString(),topic_status:i===99?'rejected':'pending',production_jobs_status:'known',production_jobs:i%3===0?[{topic_id:'t-'+i,job_id:'job-'+i,workspace_section:i%2===0?'in_progress':'completed'}]:[]}))};}
const service=data=>createAssistantService({getSnapshot:()=>data,complete:async()=>{throw Error('simple query must not need the model')}});
test('keyword syntax, status expressions and query literals resolve without swallowing analytic questions',()=>{
 for(const q of ['查找“OpenAI”的选题','找OpenAI的选题','最近关于OpenAI的选题有哪些？','搜索包含OpenAI的选题'])assert.equal(Pages.request(q,null).query,'OpenAI');
 assert.equal(Pages.request('查找“OpenAI”的未关联制作选题，列出20条',null).status_filter,'unlinked');assert.equal(Pages.request('哪些选题还没关联制作？',null).status_filter,'unlinked');assert.equal(Pages.request('查找未关联制作的OpenAI选题',null).query,'OpenAI');assert.equal(Pages.request('找如何用好AI的选题',null).query,'如何用好AI');assert.equal(Pages.request('有哪些制作中的选题',null).status_filter,'in_production');assert.equal(Pages.request('查找“第20条法则”的选题',null).limit,8);
 for(const q of ['为什么OpenAI相关选题很少？','比较“OpenAI”与“Meta”的选题','查找已关联和未关联制作的选题','这里的OpenAI选题是否都已完成？'])assert.equal(Pages.request(q,null),null);
});
test('the complete keyword-and-status match set is paged beyond candidate limits and keeps its full-library count separate',async()=>{
 const data=fixture(),ask=service(data),first=await ask({question:'查找“OpenAI”的未关联制作选题，列出20条'});assert.equal(first.topic_page.total,40);assert.equal(first.topic_page.library_total,100);assert.equal(first.topic_page.scope,'filtered_topics');assert.equal(first.cards.length,20);assert.equal(first.topic_page.remaining,20);
 const next=await ask({question:'下一批20条，不要重复',topic_browse:first.topic_browse});assert.equal(next.topic_page.total,40);assert.equal(next.topic_page.remaining,0);assert.equal(next.topic_page.has_more,false);const all=[...first.refs,...next.refs].map(r=>r.key);assert.equal(new Set(all).size,40);assert.ok(all.every(k=>Number(k.split('-').at(-1))<60&&Number(k.split('-').at(-1))%3!==0));assert.equal(next.topic_browse.query,'OpenAI');assert.equal(next.topic_browse.status_filter,'unlinked');
});
test('all topic status filters use the existing work-screen semantics',async()=>{
 const ask=service(fixture());for(const [q,status,count]of [['有哪些未关联制作的选题','unlinked',66],['有哪些已关联制作的选题','linked',34],['有哪些制作中的选题','in_production',17],['有哪些已拒绝的选题','rejected',1],['有哪些关联待核的选题','unknown',0]]){const a=await ask({question:q});assert.equal(a.topic_page.status_filter,status);assert.equal(a.topic_page.total,count)}
});
test('new matches and changes are recomputed under the same saved keyword and status',async()=>{
 const data=fixture(),ask=service(data),first=await ask({question:'查找“OpenAI”的未关联制作选题，列出20条'});data.topics[61].title='OpenAI 新匹配';data.topics[61].collected_at=new Date(Date.now()+1000).toISOString();data.topics[59].production_jobs=[{topic_id:'t-59',job_id:'new-job',workspace_section:'completed'}];
 const next=await ask({question:'下一批选题',topic_browse:first.topic_browse});assert.equal(next.refs[0].key,'topic:t-61');assert.equal(next.topic_page.total,40);assert.ok(next.refs.every(r=>r.key!=='topic:t-59'));assert.ok(next.refs.every(r=>!first.refs.some(old=>old.key===r.key)));
});
test('NFKC and case normalization match the same literal keyword; changing the search resets visited identities',async()=>{
 const ask=service(fixture()),first=await ask({question:'查找“ＯＰＥＮＡＩ”的选题'});assert.equal(first.topic_page.query,'OPENAI');assert.equal(first.topic_page.total,60);
 const lower=await ask({question:'查找“openai”的选题',topic_browse:first.topic_browse});assert.deepEqual(lower.refs.map(r=>r.key),first.refs.map(r=>r.key));assert.equal(lower.topic_browse.seen_keys.length,8);
 const changed=await ask({question:'查找“其它”的选题',topic_browse:first.topic_browse});assert.equal(changed.topic_page.total,40);assert.equal(changed.topic_browse.query,'其它');assert.ok(changed.refs.every(r=>!first.refs.some(old=>old.key===r.key)));
});
test('no matches and unavailable sources are distinct, and failed continuation preserves the entire search scope',async()=>{
 const data=fixture(),ask=service(data),none=await ask({question:'查找“并不存在”的选题'});assert.equal(none.topic_page.total,0);assert.equal(none.topic_page.library_total,100);assert.match(none.text,/没有匹配结果/);assert.doesNotMatch(none.text,/选题库暂无记录/);
 const first=await ask({question:'查找“OpenAI”的未关联制作选题'});data.topics_status='unavailable';const failed=await ask({question:'下一批选题',topic_browse:first.topic_browse});assert.equal(failed.topic_page.total,null);assert.equal(failed.topic_page.library_total,null);assert.equal(failed.topic_page.available,false);assert.deepEqual(failed.topic_browse,first.topic_browse);
});
