'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),Results=require('../dist/sampling-results.js');
const {buildContext,createAssistantService}=require('../studio-assistant-service.cjs');
const at=n=>new Date(Date.now()-(72-n)*3600000).toISOString();
const task=(id,platform,pub,hours,metrics,extra={})=>({id,sample_id:'sample-'+id,platform,publication_task_id:pub,target_hours:hours,state:'collected',observed_at:at(hours),is_current_work:false,is_due:false,metrics,...extra});
const analysis=tasks=>({kind:'publication_sampling',status:'partial',collection_tasks_status:'known',collection_tasks:tasks});
function fixture(){const stamp=new Date().toISOString();return {version:1,status:'ok',observed_at:stamp,works:[{id:'one',title:'采样指标测试作品',stages:{analysis:{state:'partial',active:true,updated_at:stamp}},analysis:analysis([task('d24','douyin','pub-d',24,{plays:0,likes:1,completion_rate:0.04}),task('d48','douyin','pub-d',48,{plays:529,likes:8,completion_rate:1.65}),task('b24','bilibili','pub-b',24,{plays:127}),task('b48','bilibili','pub-b',48,null,{state:'pending',is_current_work:true,is_due:true})]),analysis_links:[{platform:'douyin',publication_task_id:'pub-d',url:'https://topicv.replit.app/data/legacy?video_id=data-d'},{platform:'bilibili',publication_task_id:'pub-b',url:'https://topicv.replit.app/data/legacy?video_id=data-b'}]}]}}
test('same-platform metric snapshots retain zero, actual dates, raw units and differences between observed points',()=>{
 const p=Results.project(fixture().works[0].analysis),d=p.groups.find(g=>g.platform==='douyin');assert.equal(d.primary.value,529);assert.equal(d.primary.previous_value,0);assert.equal(d.primary.delta,529);assert.equal(d.primary.target_hours,48);assert.ok(d.primary.previous_observed_at);assert.equal(d.metrics.find(m=>m.metric==='completion_rate').unit,'unspecified');assert.equal(d.metrics.find(m=>m.metric==='completion_rate').value,1.65);
 const b=p.groups.find(g=>g.platform==='bilibili');assert.equal(b.primary.value,127);assert.equal(b.primary.point_count,1);assert.equal(b.primary.previous_value,null);assert.equal(b.summary.due,1);assert.equal(b.summary.collected,1);
});
test('different publication tasks on the same platform never combine into a trend',()=>{
 const p=Results.project(analysis([task('a','douyin','one',24,{plays:1}),task('b','douyin','two',48,{plays:999})]));assert.equal(p.groups.length,2);assert.ok(p.groups.every(g=>g.primary.delta===null&&g.primary.point_count===1));
 const unbound=Results.project(analysis([task('a','douyin','same',24,{plays:1}),task('b','bilibili','same',48,{plays:999})]));assert.equal(unbound.groups.length,0);assert.equal(unbound.unbound_tasks,2);
});
test('unknown, uncollected, unbound and missing observations do not become zero or fabricated results',()=>{
 assert.equal(Results.project({collection_tasks_status:'unknown'}).known,false);
 for(const extra of [{state:'pending'},{state:'failed'},{sample_id:null},{observed_at:null},{metrics:null},{metrics:{plays:'0'}}]){const p=Results.project(analysis([task('a','douyin','one',24,{plays:1},extra)]));assert.equal(p.groups[0].primary,null)}
 const zero=Results.project(analysis([task('a','douyin','one',24,{plays:0})]));assert.equal(zero.groups[0].primary.value,0);
});
test('conflicting task or sample identities and same-time conflicting values are preserved as uncertainty',()=>{
 const a=task('a','douyin','one',24,{plays:1}),b={...a,metrics:{plays:7}};assert.equal(Results.project(analysis([a,b])).known,false);
 const sampleConflict=Results.project(analysis([a,task('b','douyin','one',48,{plays:7},{sample_id:a.sample_id})]));assert.equal(sampleConflict.groups[0].primary,null);
 const sameTime=Results.project(analysis([a,task('b','douyin','one',48,{plays:7},{observed_at:a.observed_at})]));assert.equal(sameTime.groups[0].primary,null);
});
test('history failures remain distinct from current missing and due work and metrics retain independent sample times',()=>{
 const p=Results.project(analysis([task('a','douyin','one',24,{plays:5,likes:2}),task('b','douyin','one',48,{plays:4}),task('old','douyin','one',1,null,{state:'failed'}),task('current','douyin','one',72,null,{state:'missed',is_current_work:true})]));const g=p.groups[0];assert.equal(g.primary.delta,-1);assert.equal(g.summary.historical_failed,1);assert.equal(g.summary.current_failed,1);assert.equal(g.metrics.find(m=>m.metric==='likes').target_hours,24);
});
test('Fann receives actual task and metric facts with accurate source links, then updates them on a fresh question',async()=>{
 const s=fixture();let seen;const ask=createAssistantService({getSnapshot:()=>s,complete:async input=>{seen=input;return {answer:'采样指标测试作品：抖音最近计划采样播放529，哔哩哔哩48小时任务已到采样时间。',refs:[{key:'work:one',stage:'analysis'}]}}});
 const a=await ask({question:'这条各平台采样值和缺项如何？',screen:{surface:'detail',stage:'analysis',selected_key:'work:one'}});const r=seen.context.records[0].facts.analysis.sampling_results;assert.equal(r.groups.length,2);assert.equal(r.groups[0].metrics[0].value,529);assert.equal(r.groups[1].summary.due,1);assert.equal(a.links.length,2);assert.match(seen.context.display_rules.sampling,/单位未知/);
 assert.match(r.groups[0].metrics[0].observed_at,/\+08:00$/);assert.equal(Date.parse(r.groups[0].metrics[0].observed_at),Date.parse(s.works[0].analysis.collection_tasks[1].observed_at));assert.match(seen.context.display_rules.sampling,/北京时间/);
 s.works[0].analysis.collection_tasks[1].metrics.plays=600;await ask({question:'现在呢？'});assert.equal(seen.context.records[0].facts.analysis.sampling_results.groups[0].metrics[0].value,600);
 const stale={...s,observed_at:new Date(Date.now()-360000).toISOString()};assert.equal(buildContext(stale).context.records.length,0);
});
