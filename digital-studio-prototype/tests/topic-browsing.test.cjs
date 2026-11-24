'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),Assistant=require('../dist/studio-assistant.js'),Filters=require('../dist/workflow-filters.js'),{buildContext}=require('../studio-assistant-service.cjs');
const stamp='2026-11-13T01:00:00Z',later='2026-11-13T01:01:00Z',now=Date.parse(later);
function topic(id,status='pending',jobs=[],known='known'){return {id,title:'选题 '+id,topic_status:status,updated_at:stamp,production_jobs_status:known,production_jobs:jobs.map(j=>({topic_id:id,...j})),stage_urls:{topics:'https://topicv.replit.app/?topic='+id}}}
function snapshot(topics,production=[]){return {version:1,status:'ok',observed_at:stamp,works:[],topics_status:'ok',topics_observed_at:stamp,topics,production_status:'ok',production_observed_at:later,production}}
const tags=w=>Object.fromEntries(Filters.definitions('topics').map(t=>[t.key,Filters.matches('topics',Assistant.topicMembership(w),t.key)]));
test('pending source labels do not place already linked topics into the untouched candidate queue',()=>{
 const plain=tags(topic('plain')),linked=tags(topic('linked','pending',[{job_id:'job',workspace_section:'completed'}]));
 assert.equal(plain.unlinked,true);assert.equal(linked.unlinked,false);assert.equal(linked.linked,true);assert.equal(linked.in_production,false);assert.equal(linked.unknown,false);
 assert.equal(tags(topic('flag-only','produced')).unknown,true,'a produced flag without a linked job remains a missing association');assert.equal(tags(topic('rejected','rejected')).rejected,true);
});
test('partial associations and missing job membership remain uncertain while confirmed current jobs are usable lower bounds',()=>{
 const unknown=Assistant.topicMembership(topic('empty','pending',[],'unknown'));assert.equal(unknown.current_job_count,null);assert.equal(unknown.unlinked_pending,false);
 const partial=topic('partial','pending',[{job_id:'one',workspace_section:'in_progress'},{job_id:'two',workspace_section:null}],'unknown'),fact=Assistant.topicMembership(partial);
 assert.equal(fact.current_job_count,1);assert.equal(fact.current_jobs_known,false);assert.equal(tags(partial).linked,true);assert.equal(tags(partial).in_production,true);assert.equal(tags(partial).unknown,true);
 const missing=tags(topic('membership','pending',[{job_id:'job',workspace_section:null}]));assert.equal(missing.linked,true);assert.equal(missing.in_production,false);assert.equal(missing.unknown,true);
 assert.equal(Assistant.topicMembership({id:'absent',topic_status:'pending',production_jobs_status:'known'}).linkage_known,false);
});
test('fresh workbench membership updates a linked topic only for its exact job and never overrides a newer topic read',()=>{
 const t=topic('one','pending',[{job_id:'job-one',workspace_section:'in_progress'}]),p={id:'job-one',title:'制作任务',production_workspace:{section:'completed',sections:['completed'],label:'交付完成',updated_at:later}};
 let s=snapshot([t],[p]),f=Assistant.project(s,{now}).topics[0].facts.topics;assert.equal(f.current_job_count,0);assert.equal(f.current_jobs_known,true);
 s.production_observed_at=new Date(Date.parse(stamp)-1000).toISOString();f=Assistant.project(s,{now}).topics[0].facts.topics;assert.equal(f.current_job_count,1);
 s=snapshot([t],[{...p,id:'different'}]);f=Assistant.project(s,{now}).topics[0].facts.topics;assert.equal(f.current_job_count,1);
});
test('topic screen counts topics rather than linked job count, and Fann receives the same full filtered set',()=>{
 const t=topic('two','pending',[{job_id:'job-a',workspace_section:'in_progress'},{job_id:'job-b',workspace_section:'in_progress'}]),s=snapshot([topic('new'),t,topic('old','pending',[{job_id:'job-c',workspace_section:'completed'}])]);
 const c=buildContext(s,{now,question:'这里是否都还没做过？',screen:{surface:'focus',stage:'topics',status_filter:'linked',displayed_keys:['topic:two','topic:old']}}).context;
 assert.equal(c.screen.matched_count,2);assert.match(c.screen.label,/有制作关联/);assert.equal(c.records.find(r=>r.id==='two').facts.topics.current_job_count,2);assert.match(c.display_rules.topic_browsing,/不是本人待审核/);
 const current=buildContext(s,{now,screen:{surface:'focus',stage:'topics',status_filter:'in_production'}}).context;assert.equal(current.screen.matched_count,1);assert.equal(current.counts.production.awaiting_owner,0);
 s.topics_status='unavailable';const unavailable=buildContext(s,{now,screen:{surface:'focus',stage:'topics',status_filter:'unlinked'}}).context;assert.equal(unavailable.screen.matched_count,null);
});

test('completed linked jobs do not regain old preview-pending text when the detailed workbench happens to arrive later',()=>{
 const t=topic('done','pending',[{job_id:'job-done',workspace_section:'completed',label:'交付完成，待发布'}]),p={id:'job-done',title:'已完成制作',production_workspace:{section:'completed',sections:['completed'],label:'交付完成，待发布',updated_at:stamp,progress:{preview:{state:'approved_pending',label:'预览已通过，待接续'}}}};
 const s=snapshot([t],[p]);let f=Assistant.project(s,{now}).topics[0].facts.topics;assert.equal(f.label,'待处理 · 交付完成，待发布');s.production_observed_at=new Date(Date.parse(stamp)-1000).toISOString();f=Assistant.project(s,{now}).topics[0].facts.topics;assert.equal(f.label,'待处理 · 交付完成，待发布');
});
