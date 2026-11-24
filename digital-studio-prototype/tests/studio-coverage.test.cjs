'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const Coverage=require('../dist/studio-coverage.js'),{buildContext,createAssistantService}=require('../studio-assistant-service.cjs');
test('coverage reports the actual connected workspace while independent panorama station counts remain unknown',()=>{
 const c=Coverage.project();assert.equal(c.workspace,'怎么用好AI');assert.equal(c.independent_station_sources.length,4);assert.equal(c.global_task_count,null);assert.ok(c.independent_station_sources.every(s=>s.connected===false&&s.task_count===null));assert.deepEqual(c.independent_station_sources.map(s=>s.id),['input','dispatch','create','review']);
});
test('whole-studio questions receive an explicit coverage boundary rather than promoting one workspace into global totals',async()=>{
 const stamp=new Date().toISOString(),s={version:1,status:'ok',observed_at:stamp,works:[],topics_status:'ok',topics_observed_at:stamp,topics:[],production_status:'ok',production_observed_at:stamp,production:[{id:'one',title:'已接入的AI制作任务',stages:{production:{state:'waiting',active:true,updated_at:stamp}},production_workspace:{sections:['in_progress'],updated_at:stamp,label:'成片包装待本人审核'}}]};let seen;
 const ask=createAssistantService({getSnapshot:()=>s,complete:async input=>{seen=input;return {answer:'目前只能查询怎么用好AI工作区，独立中央调度尚未接入。',refs:[]}}});await ask({question:'整个工作室和中央调度现在有几条任务？'});assert.equal(seen.context.counts.production.current,1);assert.equal(seen.context.coverage.global_task_count,null);assert.match(seen.context.display_rules.coverage,/不能报整个工作室总数/);
 s.production_status='unavailable';const c=buildContext(s).context;assert.equal(c.counts.production.current,null);assert.equal(c.coverage.independent_station_sources.find(x=>x.id==='dispatch').task_count,null);
});
