'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {buildContext}=require('../studio-assistant-service.cjs'),{requestBody}=require('../studio-assistant-remote.cjs'),Filters=require('../dist/workflow-filters.js');
function fixture(n=95){
 const stamp=new Date().toISOString(),production=Array.from({length:n},(_,i)=>({id:'job-'+i,title:'作品 '+i,updated_at:stamp,production_workspace:{sections:[i<3?'in_progress':'completed'],label:i<3?'成片包装待本人审核':'交付完成，待发布',updated_at:stamp},stages:{production:{state:i<3?'waiting':'done',active:i<3,updated_at:stamp}}}));
 const works=production.map((w,i)=>({...w,stages:{archive:{state:'done',active:false,updated_at:stamp},publish:{state:i<10?'done':i<15?'awaiting_owner':'in_progress',active:i>=10,updated_at:stamp},analysis:{state:i<2?'waiting':'done',active:i<2,updated_at:stamp}},analysis:{kind:'publication_sampling',collection_tasks_status:'known',collection_tasks:Array.from({length:i<2?3:1},(_,j)=>({id:'sample-'+i+'-'+j,state:i<2?'pending':'collected',is_current_work:i<2,is_due:false,platform:'bilibili',target_hours:24}))}}));
 const topics=Array.from({length:150},(_,i)=>({id:'topic-'+i,title:'选题 '+i,updated_at:stamp,collected_at:stamp,topic_status:'pending',production_jobs_status:'known',production_jobs:[]}));
 return {version:1,status:'ok',observed_at:stamp,works,production_status:'ok',production_observed_at:stamp,production,topics_status:'ok',topics_observed_at:stamp,topics};
}
test('five complete source counts survive retrieval caps and use the exact work-screen status definitions',()=>{
 const data=fixture(),{view,context}=buildContext(data,{question:'工作进度总览'});
 assert.equal(context.retrieval.total_records,245);assert.ok(context.records.length<245);
 for(const stage of ['topics','production','archive','publish','analysis']){
  const group=context.counts.stages[stage],facts=view.rows.flatMap(r=>r.facts[stage]?[r.facts[stage]]:[]);
  assert.equal(group.available,true);assert.equal(group.scope,'complete_source');assert.deepEqual(group.status_counts,Filters.counts(stage,facts));
  assert.equal(group.status_counts.all,stage==='topics'?150:95);assert.equal(group.unit,stage==='topics'?'topic':'work');assert.ok(group.observed_at);
 }
 assert.equal(context.counts.stages.archive.status_counts.done,95);assert.equal(context.counts.production.current,3);
 assert.match(context.display_rules.complete_counts,/不能从records候选推算总量/);
 const body=requestBody({question:'进度总览',history:[],context});assert.deepEqual(body.facts.context.counts.stages,context.counts.stages);
});
test('byte-budget trimming retains complete totals and the newly named work',()=>{
 const data=fixture();data.production[94].title='指定作品海豚最终版';
 for(const w of data.works)w.publish={platforms:Array.from({length:32},(_,i)=>({name:['douyin','bilibili','kuaishou','wechat_channels'][i%4],reported_status:'published',status:'published',evidence_level:'executor_reported',updated_at:data.observed_at}))};
 const {context}=buildContext(data,{question:'指定作品海豚最终版发布到哪了？'});
 assert.ok(context.records.length<40,'must exercise the byte budget as well as retrieval caps');assert.ok(Buffer.byteLength(JSON.stringify(context))<=175000);
 assert.equal(context.records[0].id,'job-94');assert.equal(context.counts.stages.archive.status_counts.done,95);assert.equal(context.counts.stages.topics.status_counts.all,150);
});
test('each unavailable or expired source has null counts while independent sources keep their own complete counts and times',()=>{
 for(const source of ['topics','production','pipeline'])for(const stale of [false,true]){
  const data=fixture(),stamp=stale?new Date(Date.now()-360000).toISOString():data.observed_at;
  data[source+'_status']=stale?'ok':'unavailable';data[source+'_observed_at']=stamp;
  const {context}=buildContext(data);
  for(const [stage,group]of Object.entries(context.counts.stages)){
   const expectedSource=stage==='topics'?'topics':stage==='production'?'production':'pipeline';
   assert.equal(group.available,expectedSource!==source);assert.equal(group.observed_at,stamp===data.observed_at?data.observed_at:expectedSource===source?stamp:data.observed_at);
   if(expectedSource===source)assert.ok(Object.values(group.status_counts).every(v=>v===null));else assert.equal(group.status_counts.all,stage==='topics'?150:95);
  }
  if(source==='pipeline')assert.equal(context.counts.publication_evidence.all_targets_verified_public,null);
 }
});
test('a narrow screen count and a global summary retain distinct scopes',()=>{
 const data=fixture(),{context}=buildContext(data,{screen:{surface:'focus',stage:'publish',selected_key:'work:job-12',displayed_keys:['work:job-12']}});
 assert.equal(context.screen.matched_count,1);assert.equal(context.screen.status_counts.review,1);assert.equal(context.counts.stages.publish.status_counts.review,5);assert.equal(context.counts.stages.publish.status_counts.all,95);
 assert.match(context.display_rules.complete_counts,/screen.matched_count/);
});
test('sampling work counts differ from sampling task counts and preserve missing task detail',()=>{
 const data=fixture(),{context}=buildContext(data);
 assert.equal(context.counts.stages.analysis.status_counts.pending,2);assert.equal(context.counts.sampling.pending,6);
 assert.equal(context.counts.stages.analysis.unit,'work');assert.equal(context.counts.sampling.unit,'sampling_task');
 data.works[2].analysis.collection_tasks_status='unknown';delete data.works[2].analysis.collection_tasks;
 const next=buildContext(data).context;assert.equal(next.counts.sampling.unknown_work_count,1);assert.equal(next.counts.sampling.pending,6);assert.match(next.display_rules.count_units,/只是已知任务/);
});
test('station completion, target-wide receipts and independently verified public evidence are counted separately by work',()=>{
 const data=fixture(3);data.works[0].publish={target_platforms:['douyin','bilibili'],platforms:['douyin','bilibili'].map(name=>({name,reported_status:'published',status:'published',evidence_level:'executor_reported'}))};
 data.works[1].publish={target_platforms:['douyin'],platforms:[{name:'douyin',reported_status:'published',status:'published',evidence_level:'platform_verified',official_evidence_verified:true,published_at:data.observed_at,external_post_id:'verified-one',platform_url:'https://www.douyin.com/video/verified-one'}]};
 data.works[2].publish={platforms:[{name:'douyin',reported_status:'published',status:'published',evidence_level:'executor_reported'}]};
 const {context}=buildContext(data),p=context.counts.publication_evidence;
 assert.equal(context.counts.stages.publish.status_counts.done,3);assert.equal(p.all_targets_reported_published,2);assert.equal(p.all_targets_verified_public,1);assert.equal(p.target_set_unknown,1);assert.equal(p.unit,'work');
 assert.match(context.display_rules.publication_counts,/0不证明实际上没有作品公开/);
});
test('an available genuinely empty source reports zero rather than unknown',()=>{
 const data=fixture(0);data.topics=[];const {context}=buildContext(data);
 for(const group of Object.values(context.counts.stages)){assert.equal(group.available,true);assert.ok(Object.values(group.status_counts).every(n=>n===0));}
});
