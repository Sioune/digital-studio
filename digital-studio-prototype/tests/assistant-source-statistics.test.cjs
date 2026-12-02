'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {createAssistantService,buildContext}=require('../studio-assistant-service.cjs'),Stats=require('../assistant-source-statistics.cjs');
function fixture(n=95){
 const stamp=new Date().toISOString();
 return {version:1,status:'ok',observed_at:stamp,topics_status:'ok',topics_observed_at:stamp,topics:Array.from({length:150},(_,i)=>({id:'t-'+i,title:'选题 '+i,collected_at:stamp,topic_status:'pending',production_jobs_status:'known',production_jobs:[]})),production_status:'ok',production_observed_at:stamp,
 production:Array.from({length:n},(_,i)=>({id:'j-'+i,title:'作品 '+i,production_workspace:{sections:[i<3?'in_progress':i<90?'completed':'published'],label:i<3?'成片包装待本人审核':'交付完成，待发布',updated_at:stamp},stages:{production:{state:i<3?'waiting':'done',active:i<3,updated_at:stamp}}})),
 works:Array.from({length:n},(_,i)=>({id:'j-'+i,title:'作品 '+i,stages:{archive:{state:'done',active:false,updated_at:new Date(Date.parse(stamp)-i*1000).toISOString()},publish:{state:i<10?'done':i<15?'awaiting_owner':'in_progress',active:i>=10,updated_at:stamp},analysis:{state:i<2?'waiting':'done',active:i<2,updated_at:stamp}},analysis:{kind:'publication_sampling',collection_tasks_status:'known',collection_tasks:Array.from({length:i<2?3:1},(_,j)=>({id:'s-'+i+'-'+j,state:i<2?'pending':'collected',is_current_work:i<2,is_due:false,platform:'bilibili',target_hours:24}))}}))};
}
function service(data){let models=0,reads=0;return {ask:createAssistantService({getSnapshot:()=>{reads++;return data},complete:async()=>{models++;return {answer:'模型分析',refs:[]}}}),calls:()=>({models,reads})}}
test('exact global statistics use complete sources beyond candidate limits, with one fresh read and no model',async()=>{
 const data=fixture(),s=service(data);assert.ok(buildContext(data).context.records.length<95);
 for(const [q,stage,count]of [['选题有多少条？','topics',150],['现在有多少个在制作？','production',3],['已完成制作记录有多少条？','production',87],['全部制作记录有多少条？','production',95],['已入仓的作品有多少部？','archive',95],['已发布的作品有多少部？','publish',10],['待采样的作品有多少部？','analysis',2]]){
  const a=await s.ask({question:q});assert.equal(a.answer_origin,'source_statistics',q);assert.equal(a.model_invoked,false);assert.equal(a.statistics.stage,stage);assert.equal(a.statistics.count,count,q);assert.deepEqual(a.refs,[]);assert.deepEqual(a.cards,[]);assert.match(a.text,/仅覆盖已接入/);
 }
 assert.deepEqual(s.calls(),{models:0,reads:7});
 const a=await s.ask({question:'已发布的作品有多少部？'});assert.match(a.text,/站内发布完成/);assert.match(a.text,/不等同于平台公开/);
});
test('a screened result retains search, status, selection and full counts even with identities truncated for the model',async()=>{
 const data=fixture(),s=service(data),screen={surface:'focus',stage:'publish',scope:'all',query:'作品',status_filter:'running',selected_keys:Array.from({length:90},(_,i)=>'work:j-'+i),selection_kind:'batch',displayed_keys:['work:j-15']};
 const a=await s.ask({question:'这里有多少部作品？',screen});assert.equal(a.statistics.scope,'screen');assert.equal(a.statistics.count,75);assert.equal(a.statistics.selected_count,90);assert.equal(a.statistics.source_count,90);assert.equal(a.view_context.selected_keys.length,64);assert.equal(a.statistics.missing_count,0);
 const b=await s.ask({question:'全工作区发布有多少部作品？',screen});assert.equal(b.statistics.count,95);assert.equal(b.statistics.scope,'global');assert.equal(s.calls().models,0);
});
test('current and completed screen statistics respect workbench sections and exclude published-only records',async()=>{
 const s=service(fixture());for(const [scope,count]of [['current',3],['completed',87],['all',95]]){const a=await s.ask({question:'这里有几条？',screen:{surface:'focus',stage:'production',scope,status_filter:'all',query:'作品'}});assert.equal(a.statistics.count,count);assert.equal(a.statistics.production_scope,scope)}
});
test('batch statistics keep exact membership after a single-item follow-up and do not expand to the global source',async()=>{
 const data=fixture(),s=service(data),list=await s.ask({question:'列出已入仓的20部作品'}),input={work_browse:list.work_browse,history:[{role:'assistant',content:'单条详情',refs:[list.refs[0]]}]};
 const a=await s.ask({...input,question:'这一批发布各状态有多少部？'});assert.equal(a.statistics.scope,'query');assert.equal(a.statistics.count,20);assert.equal(a.statistics.selected_count,20);assert.equal(a.statistics.status_counts.done,10);assert.match(a.text,/状态标记可能重叠/);assert.equal(a.query_context.selected_count,20);
 for(const [q,count,scope]of [['这一批当前制作有多少部？',3,'current'],['全部匹配当前制作有多少部？',3,'current'],['这一批已完成制作有多少部？',17,'completed'],['这一批全部制作有多少部？',20,'all']]){const b=await s.ask({...input,question:q});assert.equal(b.statistics.count,count,q);assert.equal(b.statistics.production_scope,scope)}
 assert.equal(s.calls().models,0);
});
test('all-matching statistics use the full original filter rather than the displayed batch',async()=>{
 const s=service(fixture()),list=await s.ask({question:'列出已入仓的20部作品'}),a=await s.ask({question:'全部匹配发布有多少部？',work_browse:list.work_browse});assert.equal(a.statistics.count,95);assert.equal(a.query_context.kind,'listing');assert.equal(a.query_context.identities_truncated,true);assert.equal(s.calls().models,0);
});
test('missing batch members are disclosed and counted only where a fresh record exists',async()=>{
 const data=fixture(),s=service(data),list=await s.ask({question:'列出已入仓的20部作品'});data.works=data.works.filter(w=>w.id!=='j-0');const a=await s.ask({question:'这一批发布有多少部？',work_browse:list.work_browse});assert.equal(a.statistics.count,19);assert.equal(a.statistics.missing_count,1);assert.equal(a.statistics.selected_count,20);assert.match(a.text,/1 部本次未返回/);assert.doesNotMatch(a.text,/已删除/);
});
test('independent unavailable or stale sources yield unknown with no borrowed timestamp, while available empty sources yield zero',async()=>{
 for(const source of ['production','topics','pipeline'])for(const stale of [false,true]){
  const data=fixture();data[source+'_status']=stale?'ok':'unavailable';data[source+'_observed_at']=stale?new Date(Date.now()-360000).toISOString():data.observed_at;
  const q={production:'当前制作有多少条？',topics:'选题有多少条？',pipeline:'发布有多少部？'}[source],s=service(data),a=await s.ask({question:q});assert.equal(a.statistics.available,false);assert.equal(a.statistics.count,null);assert.equal(a.statistics.source_observed_at,null);assert.match(a.text,/数量未知/);assert.equal(s.calls().models,0);
 }
 const data=fixture(0);data.topics=[];const s=service(data);for(const q of ['选题有多少条？','当前制作有多少条？','入仓有多少部？']){const a=await s.ask({question:q});assert.equal(a.statistics.available,true);assert.equal(a.statistics.count,0)}
});
test('a failed batch source preserves identity count without substituting other source facts',async()=>{
 const data=fixture(),s=service(data),list=await s.ask({question:'列出已入仓的20部作品'});data.pipeline_status='unavailable';const a=await s.ask({question:'这一批发布有多少部？',work_browse:list.work_browse});assert.equal(a.statistics.available,false);assert.equal(a.statistics.count,null);assert.equal(a.statistics.selected_count,20);assert.match(a.text,/已保留这组 20 个身份/);
 const b=await s.ask({question:'这一批当前制作有多少部？',work_browse:list.work_browse});assert.equal(b.statistics.count,3);
});
test('partial selection is explicit and cannot be presented as a complete association count',async()=>{
 const a=await service(fixture()).ask({question:'这里有多少部？',screen:{surface:'focus',stage:'archive',selected_keys:['work:j-0'],selection_kind:'batch',selection_truncated:true}});assert.equal(a.statistics.count,1);assert.match(a.text,/仅保留部分选中身份/);
});
test('conservative parsing leaves explanation, named, temporal, platform, task and ambiguous queries for the model',async()=>{
 const context=buildContext(fixture()).context;
 for(const q of ['为什么有这么多制作任务？','选题有多少条，制作有多少部？','今天发布有多少部？','公开核验的发布有多少部？','采样任务有多少个？','有多少个平台发布成功？','“作品 1”有多少制作任务？','海豚有多少条？','这里有多少任务？','这一批有多少条？','第3条有多少平台发布？','选题未制作的有多少条？'])assert.equal(Stats.plan(q,context),null,q);
 const s=service(fixture());await s.ask({question:'为什么有这么多制作任务？'});assert.equal(s.calls().models,1);
});
test('every statistic is recomputed on access, and completed records do not stay in the current count',async()=>{
 const data=fixture(),s=service(data);assert.equal((await s.ask({question:'现在有多少在制作？'})).statistics.count,3);data.production[0].production_workspace={sections:['completed'],label:'交付完成，待发布',updated_at:data.observed_at};data.production[0].stages.production={state:'done',active:false,updated_at:data.observed_at};assert.equal((await s.ask({question:'现在有多少在制作？'})).statistics.count,2);assert.equal((await s.ask({question:'已完成制作有多少条？'})).statistics.count,88);assert.equal(s.calls().models,0);assert.equal(s.calls().reads,3);
});
test('a failed reread can answer statistics from the already loaded snapshot without calling a model',async()=>{
 const data=fixture();let reads=0,models=0;
 const getSnapshot=()=>{reads++;throw new Error('upstream down');};
 getSnapshot.remembered=()=>data;
 const ask=createAssistantService({getSnapshot,complete:async()=>{models++;return {answer:'模型分析',refs:[]};}});
 const answered=await ask({question:'现在有多少个在制作？',displayed_read:true});
 assert.equal(answered.answer_origin,'source_statistics');
 assert.equal(answered.model_invoked,false);
 assert.equal(answered.statistics.count,3);
 assert.equal(answered.statistics.available,true);
 assert.equal(models,0);
 assert.equal(reads,1);
 await assert.rejects(ask({question:'现在有多少个在制作？'}),error=>error.code==='source_unavailable');
 const fresh=fixture(1);
 const prefer=()=>fresh;prefer.remembered=()=>data;
 const preferAsk=createAssistantService({getSnapshot:prefer,complete:async()=>({answer:'模型分析',refs:[]})});
 const preferred=await preferAsk({question:'现在有多少个在制作？',displayed_read:true});
 assert.equal(preferred.statistics.count,1);
});
test('a remembered snapshot that is no longer usable stays an honest failure and does not invent a count',async()=>{
 const data=fixture(),old=new Date(Date.now()-360000).toISOString();
 data.observed_at=old;data.topics_observed_at=old;data.production_observed_at=old;
 const getSnapshot=()=>{throw new Error('upstream down');};
 getSnapshot.remembered=()=>data;
 const ask=createAssistantService({getSnapshot,complete:async()=>{throw new Error('model should not run');}});
 await assert.rejects(ask({question:'现在有多少个在制作？',displayed_read:true}),error=>error.code==='source_unavailable');
 const missing=()=>{throw new Error('upstream down');};
 const missingAsk=createAssistantService({getSnapshot:missing,complete:async()=>{throw new Error('model should not run');}});
 await assert.rejects(missingAsk({question:'现在有多少个在制作？',displayed_read:true}),error=>error.code==='source_unavailable');
});
test('an open question uses the loaded snapshot and keeps the unconfigured BYOK error',async()=>{
 const data=fixture();
 const getSnapshot=()=>{throw new Error('upstream down');};
 getSnapshot.remembered=()=>data;
 const ask=createAssistantService({getSnapshot,complete:async()=>{const error=new Error('byok_not_configured');error.code='byok_not_configured';throw error;}});
 await assert.rejects(ask({question:'为什么这条还在？',displayed_read:true}),error=>error.code==='byok_not_configured');
});
