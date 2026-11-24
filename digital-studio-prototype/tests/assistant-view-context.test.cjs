'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {createAssistantService,buildContext,normalizeInput}=require('../studio-assistant-service.cjs'),{requestBody}=require('../studio-assistant-remote.cjs');
function fixture(){
 const now=new Date().toISOString(),job=(id,title,section)=>({id,title,updated_at:now,stages:{production:{state:'waiting',active:section==='in_progress',updated_at:now}},production_workspace:{section,sections:[section],label:section==='in_progress'?'成片包装待本人审核':'交付完成，待发布',updated_at:now},stage_urls:{production:'https://topicv.replit.app/production?job='+id}});
 return {version:1,status:'ok',observed_at:now,works:[],topics_status:'ok',topics_observed_at:now,topics:[],production_status:'ok',production_observed_at:now,production:[job('current','当前任务','in_progress'),job('history','Meta 完成作品','completed')]};
}
const screen=(data,extra={})=>({surface:'focus',stage:'production',scope:'completed',query:'Meta',observed_at:data.production_observed_at,displayed_keys:['work:history'],...extra});

test('question facts include the freshly resolved screen scope and keep its total separate from global current production',async()=>{
 const data=fixture();let seen;const ask=createAssistantService({getSnapshot:()=>data,complete:async input=>{seen=input;return {answer:'这里是 Meta 完成作品。',refs:[{key:'work:history',stage:'production'}]};}});
 const answer=await ask({question:'这里这条做到哪里了？',screen:screen(data)});
 assert.equal(seen.stage,'production');assert.equal(seen.context.screen.scope,'completed');assert.equal(seen.context.screen.matched_count,1);assert.equal(seen.context.counts.production.current,1);assert.deepEqual(seen.context.screen.displayed_records.map(r=>r.key),['work:history']);assert.match(answer.view_context.label,/制作.*完成记录.*Meta/);assert.equal(answer.cards[0].id,'history');
 const remote=requestBody(seen);assert.match(remote.facts.context.current_screen,/完成记录.*Meta/);
});

test('a displayed record that has moved out of the selected scope retains identity with its fresh state',()=>{
 const data=fixture();data.production[1].production_workspace={...data.production[0].production_workspace};
 const {context}=buildContext(data,{question:'屏上第一条现在怎么了？',screen:screen(data)});assert.equal(context.screen.matched_count,0);assert.equal(context.screen.displayed_records[0].still_in_results,false);assert.equal(context.screen.displayed_records[0].available,true);assert.equal(context.records.find(r=>r.id==='history').facts.production.active,true);
});

test('unavailable screen sources remain unknown even when a different source has the same work identity',()=>{
 const data=fixture();data.works=[{id:'history',title:'Meta 完成作品',stages:{archive:{state:'done',active:false,updated_at:data.observed_at}}}];data.production_status='unavailable';
 const {context}=buildContext(data,{question:'这里都完成了吗？',screen:screen(data)});assert.equal(context.screen.available,false);assert.equal(context.screen.matched_count,null);assert.equal(context.screen.displayed_records[0].available,false);assert.equal(context.screen.displayed_records[0].still_in_results,null);
});

test('screen identity order comes from the displayed keys, never from duplicate titles or client supplied counts and facts',()=>{
 const data=fixture();data.production.push({...data.production[1],id:'other'});
 const normalized=normalizeInput({question:'屏上第一条是什么？',stage:'publish',screen:screen(data,{displayed_keys:['work:other','work:history','work:other','work:unknown'],matched_count:999,title:'客户端标题',query:'Meta'})});
 assert.equal(normalized.stage,'production');assert.equal(normalized.screen.matched_count,undefined);
 const {context}=buildContext(data,{question:normalized.question,screen:normalized.screen});assert.equal(context.screen.matched_count,2);assert.deepEqual(context.screen.displayed_records.map(r=>r.key),['work:other','work:history','work:unknown']);assert.equal(context.screen.displayed_records[2].available,false);assert.ok(!JSON.stringify(context).includes('客户端标题'));
});

test('a referenced on-screen ordinal beyond the first 24 topics is included in bounded model facts',()=>{
 const data=fixture();data.topics=Array.from({length:60},(_,i)=>({id:'topic-'+i,title:'历史选题 '+i,updated_at:data.observed_at,topic_status:'pending',production_jobs_status:'known',production_jobs:[],collected_at:new Date(Date.now()-i*60000).toISOString()}));
 const {context}=buildContext(data,{question:'屏上第30条做到哪一步？',screen:{surface:'focus',stage:'topics',query:'历史选题',displayed_keys:data.topics.map(r=>'topic:'+r.id)}});
 assert.equal(context.screen.matched_count,60);assert.ok(context.records.some(r=>r.key==='topic:topic-29'));assert.ok(context.records.length<=64);assert.ok(Buffer.byteLength(JSON.stringify(context))<180000);
});

test('a malformed or absent screen feed cannot turn its unknown scope into an internal error or zero',async()=>{
 const ask=createAssistantService({getSnapshot:()=>null,complete:async()=>{throw Error('model should not run')}});await assert.rejects(ask({question:'这里有什么任务？',screen:{surface:'focus',stage:'production'}}),e=>e.code==='source_unavailable');
 const data=fixture();data.production={unexpected:'object'};const {context}=buildContext(data,{question:'这里有几条？',screen:screen(data)});assert.equal(context.screen.available,false);assert.equal(context.screen.matched_count,null);
});
