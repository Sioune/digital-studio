'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const Publication=require('../dist/publication-state.js');
const {buildContext,createAssistantService}=require('../studio-assistant-service.cjs');
const {requestBody}=require('../studio-assistant-remote.cjs');
const now=()=>new Date().toISOString();
const receipt=(name,status='published')=>({name,status:'unknown',conflict:true,reported_status:status,evidence_level:'executor_reported',updated_at:now(),private_note:'not-for-model'});
function snapshot(){const stamp=now();return {version:1,status:'ok',observed_at:stamp,works:[{id:'one',title:'分平台发布测试作品',stages:{publish:{state:'partial',active:true,updated_at:stamp}},stage_urls:{publish:'https://topicv.replit.app/publishing?job_id=one'},publish:{entry:{url:'https://topicv.replit.app/publishing?job_id=one',work_id:'one',identity_type:'job_id',identity_value:'one'},recorded_target_platforms:['douyin','bilibili','kuaishou','wechat_channels'],platforms:[receipt('douyin'),receipt('bilibili','failed'),{name:'kuaishou',status:'waiting',reported_status:'queued',updated_at:stamp},{name:'wechat_channels',status:'submitted',reported_status:'submitted',updated_at:stamp}]}}]}}

test('platform facts preserve published receipts, failure, waiting and processing as distinct evidence',()=>{
 const p=Publication.project(snapshot().works[0].publish);assert.deepEqual(p.records.map(r=>r.state),['published','failed','waiting','processing']);
 assert.equal(p.summary.reported_published,1);assert.equal(p.summary.verified_public,0);assert.equal(p.summary.failed_or_blocked,1);assert.equal(p.summary.waiting_or_review,1);assert.equal(p.summary.processing,1);assert.equal(p.summary.all_targets_reported_published,false);
 assert.equal(p.records[0].label,'已发布（执行器回执）');assert.equal(p.records[0].published_at,null);assert.ok(!JSON.stringify(p).includes('not-for-model'));
});
test('unknown targets, absent details and explicit empty records never become all-platform success',()=>{
 for(const pub of [undefined,{}, {platforms:[]},{platforms:[receipt('douyin')]}]){const p=Publication.project(pub);assert.equal(p.summary.all_targets_reported_published,null);assert.equal(p.summary.all_targets_verified_public,null)}
 assert.equal(Publication.project({}).summary.record_count,null);assert.equal(Publication.project({platforms:[]}).summary.record_count,0);
 const p=Publication.project({recorded_target_platforms:['douyin'],platforms:[]});assert.equal(p.summary.all_targets_reported_published,false);assert.deepEqual(p.summary.missing_targets,['douyin']);assert.equal(p.groups[0].count,0);assert.equal(p.groups[0].visual,'unknown');
});
test('missing targets and same-platform duplicate receipts remain visible rather than choosing one result',()=>{
 const p=Publication.project({recorded_target_platforms:['douyin','bilibili'],platforms:[receipt('douyin'),receipt('douyin','failed')]});assert.equal(p.summary.platform_count,1);assert.equal(p.summary.record_count,2);assert.equal(p.summary.all_targets_reported_published,false);assert.deepEqual(p.summary.ambiguous_targets,['douyin']);assert.deepEqual(p.summary.missing_targets,['bilibili']);assert.equal(p.groups[0].visual,'blocked');assert.match(p.groups[0].label,/2 条记录.*已发布.*失败/);assert.match(p.groups[1].label,/未提供/);
});
test('publicly verified state requires corresponding official URL and does not reuse a record update as publication time',()=>{
 const p={name:'bilibili',status:'published',reported_status:'published',evidence_level:'platform_verified',official_evidence_verified:true,external_post_id:'BV_test',platform_url:'https://www.bilibili.com/video/BV_test',published_at:now(),updated_at:now()};
 assert.equal(Publication.record(p).official_evidence_verified,true);assert.equal(Publication.project({recorded_target_platforms:['bilibili'],platforms:[p]}).summary.all_targets_verified_public,true);
 for(const change of [{platform_url:'https://bilibili.com.evil.invalid/video/x'},{platform_url:'https://user:pass@bilibili.com/video/x'},{published_at:null},{external_post_id:null},{conflict:true},{status:'blocked',reported_status:'blocked'}]){const r=Publication.record({...p,...change});assert.equal(r.official_evidence_verified,false);assert.equal(r.published_at,null)}
});
test('the model receives per-platform facts and a valid source link, then refreshes changed platform states on follow-up',async()=>{
 const data=snapshot();let seen;const ask=createAssistantService({getSnapshot:()=>data,complete:async input=>{seen=input;return {answer:'哔哩哔哩发布失败，抖音已有执行器回执；快手等待中，视频号处理中。',refs:[{key:'work:one',stage:'publish'}]}}});
 const a=await ask({question:'这条各个平台怎么样？',screen:{surface:'focus',stage:'publish',displayed_keys:['work:one']}});const p=seen.context.records[0].facts.publish.publication;
 assert.equal(p.records.length,4);assert.equal(p.summary.failed_or_blocked,1);assert.equal(p.records[1].platform,'bilibili');assert.match(seen.context.display_rules.publication,/历史失败/);assert.equal(a.links[0].url,data.works[0].stage_urls.publish);assert.ok(!JSON.stringify(seen.context).includes('https://'));assert.ok(!JSON.stringify(seen.context).includes('not-for-model'));
 data.works[0].publish.platforms[1]=receipt('bilibili');await ask({question:'现在呢？'});assert.equal(seen.context.records[0].facts.publish.publication.summary.failed_or_blocked,0);
});
test('known platform records remain citable despite an unknown aggregate stage, and stale source details disappear',()=>{
 const s=snapshot();s.works[0].stages.publish={state:'unknown',active:null,updated_at:s.observed_at};let context=buildContext(s).context;
 assert.equal(requestBody({question:'各平台呢',history:[],context}).facts.references.filter(r=>r.stage==='publish').length,1);
 s.observed_at=new Date(Date.now()-360000).toISOString();s.production_status='ok';s.production_observed_at=now();s.production=[{id:'other',title:'独立来源任务',stages:{production:{state:'waiting',active:true,updated_at:now()}},production_workspace:{sections:['in_progress'],label:'等待',updated_at:now()}}];
 context=buildContext(s).context;assert.ok(context.records.every(r=>!r.facts.publish));assert.ok(!JSON.stringify(context).includes('分平台发布测试作品'));
});
test('bounded detailed records disclose truncation while complete platform summaries retain all records',()=>{
 const s=snapshot();s.works[0].publish.platforms=Array.from({length:45},()=>receipt('douyin'));const p=buildContext(s).context.records[0].facts.publish.publication;
 assert.equal(p.records_provided,32);assert.equal(p.records_truncated,true);assert.equal(p.summary.record_count,45);assert.equal(p.platforms[0].record_count,45);assert.equal(p.summary.all_targets_reported_published,false);
});
test('a sole explicitly named screen result still provides its source card when the model omits citations',async()=>{
 const s=snapshot(),ask=createAssistantService({getSnapshot:()=>s,complete:async()=>({answer:'分平台发布测试作品：抖音有执行器回执，哔哩哔哩失败。',refs:[]})});
 const a=await ask({question:'这里这条各平台呢？',screen:{surface:'focus',stage:'publish'}});assert.equal(a.cards.length,1);assert.equal(a.cards[0].id,'one');assert.equal(a.links[0].url,s.works[0].stage_urls.publish);
 const b=await createAssistantService({getSnapshot:()=>s,complete:async()=>({answer:'当前工作区没有需要本人审核的制作任务。',refs:[]})})({question:'整个工作区有哪些制作待办？',screen:{surface:'focus',stage:'publish'}});assert.equal(b.cards.length,0);
 s.works.push({...s.works[0],id:'two'});const c=await ask({question:'这里各平台呢？',screen:{surface:'focus',stage:'publish'}});assert.equal(c.cards.length,0,'multiple results and duplicate titles do not produce guessed references');
});
