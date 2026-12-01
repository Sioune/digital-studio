'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {buildContext,createAssistantService}=require('../studio-assistant-service.cjs');
function snapshot(label='口播稿已批准'){
 const now=new Date().toISOString(),base={id:'job-one',title:'AI 新工具实测',updated_at:now,stage_urls:{production:'https://topicv.replit.app/production?job=job-one'},stages:{production:{state:'waiting',active:true,updated_at:now}}};
 return {version:1,status:'ok',observed_at:now,works:[base],topics_status:'ok',topics_observed_at:now,topics:[],production_status:'ok',production_observed_at:now,production:[{...base,production_workspace:{section:'in_progress',sections:['in_progress'],label,updated_at:now}}]};
}
test('one question uses one fresh snapshot and resolves model references to source-owned task cards',async()=>{
 let calls=0,seen;
 const ask=createAssistantService({getSnapshot:async()=>{calls++;return snapshot('换声成片待本人审核');},complete:async input=>{seen=input;return {answer:'当前有一条制作任务，正在等你审核换声成片。',refs:[{key:'work:job-one',stage:'production'}]};}});
 const result=await ask({question:'当前制作任务需要我怎么处理？'});
 assert.equal(calls,1);assert.equal(seen.context.counts.production.current,1);assert.equal(seen.context.counts.production.awaiting_owner,1);
 assert.equal(seen.context.display_state.production.mode,'current_tasks_only');assert.equal(seen.context.display_state.production.completed_history_in_rotation,0);
 assert.match(result.cards[0].detail,/换声成片待本人审核/);assert.equal(result.links[0].url,'https://topicv.replit.app/production?job=job-one');assert.equal(result.kind,'conversation');
 assert.ok(!JSON.stringify(seen.context).includes('https://'),'model selects task references rather than inventing source URLs');
});
test('follow-up history carries the exact order of previously displayed references',async()=>{
 let seen;const ask=createAssistantService({getSnapshot:async()=>snapshot(),complete:async input=>{seen=input;return {answer:'第一条是 AI 新工具实测。',refs:[{key:'work:job-one',stage:'production'}]};}});
 await ask({question:'第一条做到哪了？',history:[{role:'user',content:'哪些在制作？'},{role:'assistant',content:'有一条制作任务。',refs:[{key:'work:job-one',title:'AI 新工具实测'}]}]});
 assert.match(seen.history[1].content,/1\. work:job-one 《AI 新工具实测》/);assert.equal(seen.question,'第一条做到哪了？');
});
test('unavailable sources stay explicit and cannot fabricate a zero or current production fact',()=>{
 const data=snapshot();data.production_status='unavailable';const {context}=buildContext(data);
 assert.equal(context.counts.production.available,false);assert.ok(context.records.every(r=>!r.facts.production));
 assert.equal(context.counts.production.current,null,'an unavailable count is unknown, not zero');
 const unknown=snapshot();unknown.production_status='ok';unknown.production[0].production_workspace.label='新站尚未映射的阶段';
 const count=buildContext(unknown).context.counts.production;assert.equal(count.current,1);assert.equal(count.executing,0);
});
test('unknown model task references and unsupported stages never generate a navigation link',async()=>{
 for(const ref of [{key:'work:not-real',stage:'production'},{key:'work:job-one',stage:'delete'},{key:'work:job-one',stage:'topics'}]){
  const ask=createAssistantService({getSnapshot:async()=>snapshot(),complete:async()=>({answer:'结果',refs:[ref]})});
  await assert.rejects(ask({question:'这条呢？'}),e=>e.code==='invalid_reference');
 }
});
test('source and model failures are distinct and do not reuse a past answer',async()=>{
 let online=true;const ask=createAssistantService({getSnapshot:async()=>{if(!online)throw Error('offline');return snapshot();},complete:async()=>({answer:'本次任务',refs:[]})});
 await ask({question:'总览'});online=false;await assert.rejects(ask({question:'现在呢？'}),e=>e.code==='source_unavailable');
 const unavailable=createAssistantService({getSnapshot:async()=>snapshot(),complete:async()=>{throw Error('provider failed');}});
 await assert.rejects(unavailable({question:'总览'}),e=>e.code==='model_unavailable');
 for(const code of ['byok_invalid_response','byok_network']){
  const ask=createAssistantService({getSnapshot:async()=>snapshot(),complete:async()=>{throw Object.assign(new Error(code),{code});}});
  await assert.rejects(ask({question:'现在整体进度怎么样，有什么需要我处理的？'}),e=>e.code===code&&e.studio_snapshot?.status==='ok');
 }
});

test('multiple stage citations for one work occupy one numbered task in follow-up history',async()=>{
 const data=snapshot();data.works[0].stages.archive={state:'done',active:false,updated_at:data.observed_at};data.works[0].stage_urls.archive='https://topicv.replit.app/warehouse?item=archive-one';
 const second={...data.production[0],id:'job-two',title:'第二条作品',stage_urls:{production:'https://topicv.replit.app/production?job=job-two'}};data.production.push(second);
 const ask=createAssistantService({getSnapshot:async()=>data,complete:async()=>({answer:'两条任务。',refs:[{key:'work:job-one',stage:'production'},{key:'work:job-one',stage:'archive'},{key:'work:job-two',stage:'production'}]})});
 const result=await ask({question:'有哪些任务？'});assert.deepEqual(result.cards.map(c=>c.key),['work:job-one','work:job-two']);assert.deepEqual(result.refs.map(c=>c.key),['work:job-one','work:job-two']);assert.equal(result.links.filter(l=>l.row_key==='work:job-one').length,2);
});
