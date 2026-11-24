'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),{buildContext,createAssistantService,normalizeInput}=require('../studio-assistant-service.cjs'),A=require('../dist/studio-assistant.js'),F=require('../dist/workflow-filters.js'),L=require('../assistant-list-context.cjs');
function fixture(){const stamp=new Date().toISOString();return {version:1,status:'ok',observed_at:stamp,topics_status:'ok',topics_observed_at:stamp,topics:Array.from({length:80},(_,i)=>({id:'t-'+i,title:'选题 '+i,collected_at:new Date(Date.now()-i*10000).toISOString(),topic_status:'pending',production_jobs_status:'known',production_jobs:[]})),production_status:'ok',production_observed_at:stamp,production:Array.from({length:70},(_,i)=>({id:'j-'+i,title:'作品 '+i,production_workspace:{sections:[i<5?'in_progress':'completed'],label:i<5?'成片包装待本人审核':'交付完成，待发布',updated_at:stamp},stages:{production:{state:i<5?'waiting':'done',active:i<5,updated_at:stamp}}})),works:Array.from({length:70},(_,i)=>({id:'j-'+i,title:'作品 '+i,stages:{archive:{state:'done',active:false,updated_at:stamp},publish:{state:['done','waiting','in_progress','failed'][i%4],active:[false,true,true,false][i%4],updated_at:stamp},analysis:{state:'unknown',active:false,updated_at:stamp}}}))};}
const service=data=>createAssistantService({getSnapshot:()=>data,complete:async()=>({answer:'本次按批次统计。',refs:[]})});
test('batch metadata validates exact positions and never guesses a batch from accumulated seen identities',()=>{
 assert.equal(L.normalizeBatch(undefined,['work:a'],'work'),null);assert.deepEqual(L.normalizeBatch(['work:a'],['work:a'],'work'),['work:a']);
 for(const input of [['work:a','work:a'],['work:other'],['topic:a'],Array.from({length:21},()=> 'work:a')])assert.equal(L.normalizeBatch(input,['work:a'],'work'),null);
});
test('a twenty-work batch survives a single-item reply and its complete stage counts differ from global counts',async()=>{
 const data=fixture(),first=await service(data)({question:'列出已入仓的20部作品'}),keys=first.refs.map(r=>r.key),selected=new Set(keys),previous=normalizeInput({question:'这一批作品的发布情况如何？',history:[{role:'assistant',content:'只看了第十七条。',refs:[first.refs[16]]}],work_browse:first.work_browse}),{context}=buildContext(data,previous),scope=context.query_scope;
 assert.deepEqual(first.work_browse.batch_keys,keys);assert.equal(scope.kind,'batch');assert.equal(scope.selected_count,20);assert.equal(scope.stages.archive.found_count,20);assert.equal(context.counts.stages.archive.status_counts.all,70);assert.equal(context.previous_reply.ordered_records.length,1);
 const facts=A.project(data).works.filter(r=>selected.has(r.key)).map(r=>r.facts.publish);assert.deepEqual(scope.stages.publish.status_counts,F.counts('publish',facts));assert.equal(scope.stages.publish.complete,true);assert.equal(scope.details_provided,20);
});
test('a later batch is twenty identities, not accumulated forty, while all matching records remain seventy',async()=>{
 const data=fixture(),ask=service(data),first=await ask({question:'列出已入仓的20部作品'}),next=await ask({question:'下一批',work_browse:first.work_browse});assert.equal(next.work_browse.seen_keys.length,40);assert.deepEqual(next.work_browse.batch_keys,next.refs.map(r=>r.key));
 const batch=buildContext(data,{question:'这一批有多少？',work_browse:next.work_browse}).context.query_scope,all=buildContext(data,{question:'所有匹配有多少？',work_browse:next.work_browse}).context.query_scope;
 assert.equal(batch.selected_count,20);assert.deepEqual(batch.ordered_records.map(r=>r.key),next.refs.map(r=>r.key));assert.equal(all.kind,'listing');assert.equal(all.selected_count,70);assert.equal(all.stages.archive.status_counts.all,70);assert.equal(all.identities_truncated,true);assert.ok(all.ordered_records.every(r=>r.position===null));
});
test('a member moving outside the original filter stays in the batch with its current facts',async()=>{
 const data=fixture(),first=await service(data)({question:'列出已入仓的20部作品'}),target=first.refs[0].id;data.works.find(w=>w.id===target).stages.archive={state:'waiting',active:true,updated_at:data.observed_at};
 const scope=buildContext(data,{question:'这一批入仓状态如何？',work_browse:first.work_browse}).context.query_scope;assert.equal(scope.selected_count,20);assert.equal(scope.in_original_filter_count,19);assert.equal(scope.outside_original_filter_count,1);assert.equal(scope.stages.archive.status_counts.done,19);assert.equal(scope.stages.archive.status_counts.review,1);assert.equal(scope.original_scope.matched_count,69);
});
test('renaming, same-title substitutions and missing records do not change batch membership or fill missing facts',async()=>{
 const data=fixture(),first=await service(data)({question:'列出已入仓的20部作品'}),key=first.refs[0].key,id=first.refs[0].id;data.works=data.works.filter(r=>r.id!==id);data.works.at(-1).title=first.refs[0].title;
 const scope=buildContext(data,{question:'这组入仓状态是否齐全？',work_browse:first.work_browse}).context.query_scope;assert.equal(scope.selected_count,20);assert.equal(scope.stages.archive.found_count,19);assert.equal(scope.stages.archive.missing_count,1);assert.equal(scope.stages.archive.complete,false);assert.equal(scope.ordered_records[0].key,key);assert.equal(scope.ordered_records[0].present_at_origin,false);assert.equal(scope.stages.production.found_count,20);
});
test('source failure leaves its counts unknown while the same selected work identities remain queryable in an independent source',async()=>{
 const data=fixture(),first=await service(data)({question:'列出已入仓的20部作品'});data.pipeline_status='unavailable';data.pipeline_observed_at=data.observed_at;
 const scope=buildContext(data,{question:'这批现在制作到哪里了？',work_browse:first.work_browse}).context.query_scope;assert.equal(scope.identity_known,true);assert.equal(scope.stages.archive.available,false);assert.equal(scope.stages.archive.status_counts,null);assert.equal(scope.stages.production.available,true);assert.equal(scope.stages.production.found_count,20);assert.equal(scope.in_original_filter_count,null);
});
test('topic batches count topic states and retain members that become linked, without inventing work-level membership',async()=>{
 const data=fixture(),first=await service(data)({question:'列出未关联制作的20条选题'}),target=first.refs[0].id;data.topics.find(t=>t.id===target).production_jobs=[{topic_id:target,job_id:'j-0',workspace_section:'in_progress'}];
 const scope=buildContext(data,{question:'这批选题还有多少未关联？',topic_browse:first.topic_browse}).context.query_scope;assert.equal(scope.selected_count,20);assert.equal(scope.stages.topics.unit,'topic');assert.equal(scope.stages.topics.status_counts.unlinked,19);assert.equal(scope.stages.topics.status_counts.linked,1);assert.equal(scope.outside_original_filter_count,1);assert.equal(scope.stages.archive,undefined);
});
test('screen references override batch references and legacy unknown batch membership never becomes a guessed zero',async()=>{
 const data=fixture(),first=await service(data)({question:'列出已入仓的20部作品'}),screen={surface:'focus',stage:'production',scope:'current',displayed_keys:['work:j-0']};
 const current=buildContext(data,{question:'屏上这批有几条？',work_browse:first.work_browse,screen}).context;assert.equal(current.query_scope,undefined);assert.equal(current.screen.matched_count,5);
 const selectedScreen=buildContext(data,{question:'这组有几条？',screen:{...screen,selected_keys:['work:j-0','work:j-1']}}).context;assert.equal(selectedScreen.query_scope,undefined);assert.equal(selectedScreen.screen.matched_count,2);
 const legacy={...first.work_browse};delete legacy.batch_keys;const unknown=buildContext(data,{question:'这一批有多少？',work_browse:legacy,screen}).context.query_scope;assert.equal(unknown.identity_known,false);assert.equal(unknown.selected_count,null);assert.equal(unknown.stages.archive.status_counts,null);assert.equal(unknown.stages.archive.missing_count,null);
});
test('an explicit batch ordinal outranks the last single reply and survives detail-budget trimming',async()=>{
 const data=fixture(),first=await service(data)({question:'列出已入仓的20部作品'}),target=first.refs[16].key;for(const row of data.works)row.publish={platforms:Array.from({length:32},(_,i)=>({name:['douyin','bilibili','kuaishou','wechat_channels'][i%4],status:'published',reported_status:'published',evidence_level:'executor_reported',updated_at:data.observed_at}))};
 const normalized=normalizeInput({question:'这一批的第十七条发布情况？',work_browse:first.work_browse,history:[{role:'assistant',content:'上一条只查看了另一个任务。',refs:[first.refs[0]]}]}),context=buildContext(data,normalized).context;
 assert.equal(context.records[0].key,target);assert.equal(context.query_scope.selected_count,20);assert.equal(context.query_scope.stages.publish.status_counts.all,20);assert.ok(Buffer.byteLength(JSON.stringify(context))<=175000);assert.equal(context.query_scope.ordered_records[16].detail_included,true);assert.ok(context.records.length<context.retrieval.total_records);
});
