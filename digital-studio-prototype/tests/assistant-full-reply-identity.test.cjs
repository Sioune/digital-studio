'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),{normalizeInput,buildContext,createAssistantService}=require('../studio-assistant-service.cjs'),{requestBody}=require('../studio-assistant-remote.cjs');
function fixture(){const stamp=new Date().toISOString(),topics=Array.from({length:80},(_,i)=>({id:'topic-'+i,title:'选题 '+i,collected_at:new Date(Date.now()-i*60000).toISOString(),topic_status:'pending',production_jobs_status:'known',production_jobs:[]}));return {version:1,status:'ok',observed_at:stamp,works:[],topics_status:'ok',topics_observed_at:stamp,topics,production_status:'ok',production_observed_at:stamp,production:[]};}
const order=Array.from({length:20},(_,i)=>79-i),refs=data=>order.map(i=>({key:'topic:'+data.topics[i].id,title:data.topics[i].title,stage:'topics'}));
const input=(data,extra={})=>normalizeInput({question:'刚才第十七条选题现在关联制作了吗？',history:[{role:'user',content:'列出一批选题'},{role:'assistant',content:'完整的长列表。'.repeat(700),refs:refs(data)}],...extra});
test('all twenty displayed identities reach model facts without changing the remote history limits',()=>{
 const data=fixture(),normalized=input(data),{context}=buildContext(data,normalized);
 assert.equal(normalized.previous_refs.length,20);assert.ok(normalized.history.every(m=>m.content.length<=3000));assert.ok(normalized.history.reduce((n,m)=>n+m.content.length,0)<=12000);
 assert.deepEqual(context.previous_reply.ordered_records.map(r=>r.key),refs(data).map(r=>r.key));assert.equal(context.previous_reply.ordered_records[16].position,17);assert.equal(context.records[0].key,refs(data)[16].key);
 const remote=requestBody({...normalized,context});assert.deepEqual(remote.facts.context.previous_reply,context.previous_reply);assert.ok(remote.history.every(m=>m.content.length<=3000));
});
test('the explicit ordinal survives byte trimming of large workflow facts',()=>{
 const data=fixture(),stamp=data.observed_at;data.works=Array.from({length:60},(_,i)=>({id:'job-'+i,title:'长发布记录 '+i,stages:{publish:{state:'partial',active:true,updated_at:stamp}},publish:{platforms:Array.from({length:32},(_,j)=>({name:['douyin','bilibili','kuaishou','wechat_channels'][j%4],status:'published',reported_status:'published',evidence_level:'executor_reported',updated_at:stamp}))}}));
 const normalized=input(data),{context}=buildContext(data,normalized);assert.ok(context.retrieval.provided_records<64);assert.ok(Buffer.byteLength(JSON.stringify(context))<=175000);assert.equal(context.records[0].key,refs(data)[16].key);assert.equal(context.previous_reply.ordered_records.length,20);
});
test('renaming and removal retain the original identity and position rather than matching a duplicate title',()=>{
 const data=fixture(),normalized=input(data),target=order[16];data.topics[0].title=data.topics[target].title;data.topics[target].title='来源已修改后的标题';
 let context=buildContext(data,normalized).context;assert.equal(context.records[0].id,'topic-'+target);assert.equal(context.records[0].title,'来源已修改后的标题');assert.equal(context.previous_reply.ordered_records[16].displayed_title,'选题 '+target);
 data.topics=data.topics.filter(t=>t.id!=='topic-'+target);context=buildContext(data,normalized).context;assert.equal(context.previous_reply.ordered_records[16].position,17);assert.equal(context.previous_reply.ordered_records[16].available,false);assert.ok(!context.records.some(r=>r.id==='topic-'+target));
});
test('unavailable cited stage does not become available merely because another source still has the same work',()=>{
 const data=fixture();data.works=[{id:'one',title:'同一作品',stages:{archive:{state:'done',active:false,updated_at:data.observed_at}}}];data.production_status='unavailable';
 const normalized=normalizeInput({question:'第一条呢？',history:[{role:'assistant',content:'前一轮',refs:[{key:'work:one',title:'同一作品',stage:'production'}]}]}),context=buildContext(data,normalized).context;
 assert.equal(context.previous_reply.ordered_records[0].available,false);assert.equal(context.records.find(r=>r.id==='one').facts.production,undefined);
});
test('explicit on-screen ordinals use the screen order and latest reply metadata is reset when no cards were shown',()=>{
 const data=fixture(),normalized=input(data,{question:'屏上第17条选题呢？',screen:{surface:'focus',stage:'topics',displayed_keys:data.topics.slice(0,20).map(t=>'topic:'+t.id)}}),context=buildContext(data,normalized).context;
 assert.equal(context.records[0].key,'topic:topic-16');assert.equal(context.previous_reply.ordered_records[16].key,refs(data)[16].key);
 const reset=normalizeInput({question:'第一条呢？',history:[{role:'assistant',content:'旧结果',refs:refs(data)},{role:'assistant',content:'这次没有匹配的作品。',refs:[]}]});assert.deepEqual(reset.previous_refs,[]);assert.equal(buildContext(data,reset).context.previous_reply,undefined);
});
test('malformed entries cannot shift later ordinals or inject facts and no more than twenty references are retained',()=>{
 const data=fixture(),values=refs(data);values[3]={key:'file:bad',title:'不可用'};values.push({key:'topic:extra',title:'超限'});
 const normalized=normalizeInput({question:'第五条呢？',history:[{role:'assistant',content:'原列表',refs:values}]});assert.equal(normalized.previous_refs.length,19);assert.equal(normalized.previous_refs[3].position,5);assert.equal(normalized.previous_refs[3].key,values[4].key);assert.ok(!JSON.stringify(normalized.previous_refs).includes('file:bad'));assert.ok(!JSON.stringify(normalized.previous_refs).includes('topic:extra'));
});
test('service freshly reads the seventeenth identity and resolves its own source card',async()=>{
 const data=fixture(),target=order[16];data.topics[target].stage_urls={topics:'https://topicv.replit.app/?topic=topic-'+target};let reads=0,seen;
 const ask=createAssistantService({getSnapshot:()=>{reads++;return data},complete:async value=>{seen=value;return {answer:'这一条还未关联制作。',refs:[{key:'topic:topic-'+target,stage:'topics'}]}}});
 const answer=await ask({question:'刚才第十七条选题关联制作了吗？',history:[{role:'assistant',content:'上轮的二十条。',refs:refs(data)}]});assert.equal(reads,1);assert.equal(seen.context.records[0].key,'topic:topic-'+target);assert.equal(seen.context.previous_reply.ordered_records.length,20);assert.equal(answer.cards[0].id,'topic-'+target);assert.equal(answer.links[0].url,data.topics[target].stage_urls.topics);
});
