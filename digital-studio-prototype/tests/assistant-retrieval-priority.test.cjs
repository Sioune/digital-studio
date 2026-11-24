'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {buildContext,normalizeInput,createAssistantService}=require('../studio-assistant-service.cjs');
const {requestBody}=require('../studio-assistant-remote.cjs');
function fixture(){
 const stamp=new Date().toISOString();
 const topics=Array.from({length:70},(_,i)=>({id:'topic-'+i,title:'候选选题 '+i,topic_status:'pending',production_jobs_status:'known',production_jobs:[],updated_at:stamp,collected_at:stamp,stage_urls:{topics:'https://topicv.replit.app/?topic=topic-'+i}}));
 const production=Array.from({length:70},(_,i)=>({id:'job-'+i,title:'视频作品 '+i,updated_at:stamp,production_workspace:{sections:['completed'],label:'交付完成，待发布',updated_at:stamp},stages:{production:{state:'done',active:false,updated_at:stamp}},stage_urls:{production:'https://topicv.replit.app/production?job=job-'+i}}));
 return {version:1,status:'ok',observed_at:stamp,works:[],topics_status:'ok',topics_observed_at:stamp,topics,production_status:'ok',production_observed_at:stamp,production};
}
function history(kind,count){
 return [{role:'assistant',content:'此前查询的任务身份：\n'+Array.from({length:count},(_,i)=>(i+1)+'. '+(kind==='topic'?'topic:topic-':'work:job-')+i).join('\n')}];
}
function focus(data,kind,extra={}){
 return {surface:'focus',stage:kind==='topic'?'topics':'production',scope:'all',query:'',displayed_keys:Array.from({length:64},(_,i)=>(kind==='topic'?'topic:topic-':'work:job-')+i),...extra};
}
test('explicitly named topics and works survive saturated old conversation references and are offered to the real adapter',()=>{
 for(const kind of ['topic','work']){
  const data=fixture(),target=kind==='topic'?data.topics[69]:data.production[69];target.title='量子猫工具评测最终版';
  const {context}=buildContext(data,{question:'量子猫工具评测最终版现在做到哪里？',history:history(kind,kind==='topic'?24:40)});
  assert.ok(context.records.some(r=>r.id===target.id),'the newly named task must not be crowded out by old records');
  const body=requestBody({question:'量子猫工具评测最终版现在做到哪里？',history:[],context});
  assert.ok(body.facts.references.some(r=>r.task_id===target.id));
  assert.ok(context.records.filter(r=>r.kind==='topic').length<=24);assert.ok(context.records.filter(r=>r.kind==='work').length<=40);
 }
});
test('an explicit screen ordinal outranks old conversation references even beyond candidate limits',()=>{
 const data=fixture();
 for(const kind of ['topic','work']){
  const key=(kind==='topic'?'topic:topic-':'work:job-')+'59';
  const {context}=buildContext(data,{question:'屏上第60条进度怎么样？',history:history(kind,kind==='topic'?24:40),screen:focus(data,kind)});
  assert.ok(context.records.some(r=>r.key===key));
  assert.equal(context.screen.displayed_records[59].detail_included,true);
 }
});
test('selected work details cannot be displaced by a full set of old task references',()=>{
 const data=fixture(),screen=focus(data,'work',{surface:'detail',selected_key:'work:job-69',displayed_keys:['work:job-69']});
 const {context}=buildContext(data,{question:'这条为什么卡住了？',history:history('work',40),screen});
 assert.ok(context.records.some(r=>r.key==='work:job-69'));assert.equal(context.screen.displayed_records[0].detail_included,true);
});
test('follow-up priority follows the latest reply order rather than snapshot identity order',()=>{
 const data=fixture();
 const old=history('topic',24),normalized=normalizeInput({question:'第一条呢？',history:[...old,{role:'user',content:'另外那组呢？'},{role:'assistant',content:'刚查询了另外两条。',refs:[{key:'topic:topic-69',title:data.topics[69].title},{key:'topic:topic-68',title:data.topics[68].title}]}]});
 const {context}=buildContext(data,{question:normalized.question,history:normalized.history});
 assert.ok(context.records.some(r=>r.key==='topic:topic-69'));assert.ok(context.records.some(r=>r.key==='topic:topic-68'));
 assert.ok(context.records.findIndex(r=>r.key==='topic:topic-69')<context.records.findIndex(r=>r.key==='topic:topic-68'));
});

test('a long prior answer preserves all eight displayed identities inside the bounded conversation message',()=>{
 const refs=Array.from({length:8},(_,i)=>({key:'topic:'+('long-identity-'+i+'-').padEnd(160,'x'),title:'很长的作品标题'.repeat(30)}));
 const input=normalizeInput({question:'第八条呢？',history:[{role:'assistant',content:'这是此前回答的说明。'.repeat(300),refs}]});
 assert.ok(input.history[0].content.length<=3000);
 for(const ref of refs)assert.ok(input.history[0].content.includes(ref.key));
});
test('full identities do not collide with an id prefix, and an explicitly different title is preferred over detail context',()=>{
 const data=fixture();data.production[69].title='指定的海豚科研作品';
 const {context}=buildContext(data,{question:'work:job-69 指定的海豚科研作品现在如何？',history:history('work',40),screen:focus(data,'work',{surface:'detail',selected_key:'work:job-1',displayed_keys:['work:job-1']})});
 assert.equal(context.records[0].key,'work:job-69');
 const only=buildContext(data,{question:'work:job-69 的进度？'}).context;
 assert.equal(only.records[0].key,'work:job-69');
});
test('the queried task resolves through the service into a usable source destination after a long conversation',async()=>{
 const data=fixture(),target=data.production[69];target.title='量子猫工具评测最终版';
 const ask=createAssistantService({getSnapshot:()=>data,complete:async input=>{
  assert.ok(input.context.records.some(r=>r.id===target.id));
  return {answer:'量子猫工具评测最终版的制作已完成。',refs:[{key:'work:'+target.id,stage:'production'}]};
 }});
 const result=await ask({question:'量子猫工具评测最终版做好了吗？',history:history('work',40)});
 assert.equal(result.links[0].url,target.stage_urls.production);assert.equal(result.refs[0].id,target.id);
});

test('model facts explain available task cards without exposing raw URLs or inventing a missing article source',()=>{
 const data=fixture();data.topics[69].title='有真实任务入口的选题';
 let context=buildContext(data,{question:'有真实任务入口的选题的原站入口在哪里？'}).context;
 const fact=context.records.find(r=>r.key==='topic:topic-69').facts.topics;
 assert.equal(fact.source_navigation.available,true);assert.ok(fact.source_navigation.entry_labels.length>0);
 assert.match(context.display_rules.task_navigation,/任务卡片/);assert.match(context.display_rules.task_navigation,/新闻.*原文/);assert.match(context.display_rules.language,/字段名/);
 assert.ok(!JSON.stringify(context).includes('https://'));
 delete data.topics[69].stage_urls.topics;
 context=buildContext(data,{question:'有真实任务入口的选题的原站入口在哪里？'}).context;
 assert.equal(context.records.find(r=>r.key==='topic:topic-69').facts.topics.source_navigation.available,false);
});

test('byte-budget truncation removes background candidates before the explicitly queried subject',()=>{
 const data=fixture();data.production[69].title='高优先级的鲸鱼作品';
 data.works=data.production.map(w=>({...w,stages:{publish:{state:'partial',active:true,updated_at:data.observed_at}},publish:{platforms:Array.from({length:32},(_,i)=>({name:['douyin','bilibili','kuaishou','wechat_channels'][i%4],reported_status:'published',status:'published',evidence_level:'executor_reported',updated_at:data.observed_at}))}}));
 const {context}=buildContext(data,{question:'高优先级的鲸鱼作品发布了吗？',history:history('work',40)});
 assert.ok(context.retrieval.provided_records<64,'fixture must exercise the final byte limit');assert.ok(Buffer.byteLength(JSON.stringify(context))<=175000);
 assert.equal(context.records[0].key,'work:job-69');assert.equal(context.records[0].facts.publish.publication.records.length,32);
});

test('a fresh recent-topic question takes priority over a previous production conversation',()=>{
 const data=fixture();data.topics.forEach((t,i)=>{t.collected_at=new Date(Date.now()-i*1000).toISOString()});
 const {context}=buildContext(data,{question:'给我最近的两个选题，并提供可以打开的任务入口。',history:history('work',40),screen:{surface:'panorama'}});
 assert.equal(context.records[0].key,'topic:topic-0');assert.equal(context.records[1].key,'topic:topic-1');
 assert.equal(context.query_focus.kind,'topic_list');assert.equal(context.query_focus.source,'topics');assert.equal(context.query_focus.ordered_keys[0],'topic:topic-0');
 assert.match(context.display_rules.topic_list,/不能用制作记录更新时间/);
 const followup=buildContext(data,{question:'第一条选题最近开始制作了吗？',history:history('work',2)}).context;
 assert.equal(followup.query_focus,undefined,'an ordinal follow-up must retain its previous subject');
});
