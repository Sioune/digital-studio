'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {project,taskView}=require('../dist/sampling-state.js');
const now='2026-11-11T04:00:00Z';
const task=(id,state,extra={})=>({id,state,target_hours:24,platform:'bilibili',is_current_work:true,is_due:false,due_at:now,...extra});
test('sampling is labelled as collection rather than an analysis conclusion',()=>{
 const view=project({state:'done'},{status:'unknown',collection_tasks_status:'unknown'});
 assert.equal(view.label,'采样已完成');assert.equal(view.known,false);assert.equal(view.total,null);assert.equal(view.collected,null);assert.equal(view.history_count,null);
});
test('only source-confirmed current and due tasks become due, never clock inference',()=>{
 const view=project({state:'waiting'},{collection_tasks_status:'known',collection_tasks:[task('future','pending'),task('due','pending',{is_due:true}),task('old','pending',{is_current_work:false,is_due:true}),task('uncertain','pending',{is_current_work:null,is_due:true})]});
 assert.equal(view.total,4);assert.equal(view.due,1);assert.equal(view.pending,2);assert.equal(view.current.length,2);assert.equal(view.tasks[0].label,'等待采样');assert.equal(view.tasks[1].label,'已到采样时间');assert.equal(view.tasks[2].label,'等待采样');
});
test('real horizon groups preserve collected, failed, missing and unknown rather than fabricated percentage',()=>{
 const view=project({state:'partial'},{collection_tasks_status:'known',collection_tasks:[task('a','collected',{target_hours:1}),task('b','collected',{target_hours:1}),task('c','failed'),task('d','missed'),task('e','pending',{target_hours:48}),task('f','unknown',{target_hours:null})],historical_samples:{count:5}});
 assert.equal(view.label,'采样部分完成');assert.equal(view.collected,2);assert.equal(view.failed,2);assert.equal(view.history_count,5);assert.deepEqual(view.windows.map(w=>[w.label,w.visual]),[['T+1h','done'],['T+24h','blocked'],['T+48h','waiting'],['未注明时点','unknown']]);assert.equal(Object.hasOwn(view,'percentage'),false);
});
test('an explicitly empty task set is distinct from missing task data',()=>{
 const empty=project({state:'not_applicable'},{collection_tasks_status:'known',collection_tasks:[]});
 assert.equal(empty.known,true);assert.equal(empty.total,0);assert.equal(empty.next_due_at,null);
 const missing=project({state:'unknown'},{collection_tasks_status:'unknown',collection_tasks:[]});assert.equal(missing.total,null);
});
test('only explicit fresh source facts can establish that publication sampling does not apply',()=>{
 const raw={status:'unknown',source_state:'not_applicable',source_reason:'nothing_published_yet',collection_tasks_status:'known',collection_tasks:[]};
 assert.equal(project({state:'unknown'},raw).state,'unknown');
 assert.equal(project({state:'unknown'},raw,{fresh:true}).label,'来源显示暂无已发布记录，暂无适用采样');
 assert.equal(project({state:'unknown'},{...raw,source_reason:null},{fresh:true}).state,'unknown');
});
test('task view retains real dates and unknown values without inventing zeros',()=>{
 const view=taskView(task('x','future_status',{attempts:null,target_hours:null,updated_at:'invalid',observed_at:now,metrics_count:3}));
 assert.equal(view.state,'unknown');assert.equal(view.attempts,null);assert.equal(view.updated_at,null);assert.equal(view.observed_at,now);assert.equal(view.metrics_count,3);assert.equal(view.window,'未注明时点');
});

test('historical and unclassified sampling failures do not appear as current red alerts',()=>{
 const view=project({state:'partial'},{collection_tasks_status:'known',collection_tasks:[
  task('current','failed',{target_hours:1}),
  task('history','missed',{target_hours:24,is_current_work:false}),
  task('uncertain','failed',{target_hours:48,is_current_work:null})
 ]});
 assert.equal(view.failed,3);assert.equal(view.current_failed,1);assert.equal(view.historical_failed,1);assert.equal(view.failure_current_unknown,1);assert.equal(view.current_unknown,1);
 assert.deepEqual(view.windows.map(w=>[w.visual,w.current_failed,w.historical_failed,w.failure_current_unknown]),[['blocked',1,0,0],['unknown',0,1,0],['unknown',0,0,1]]);
 const oldRunning=project({state:'waiting'},{collection_tasks_status:'known',collection_tasks:[task('old-running','in_progress',{is_current_work:false}),task('old-failure','failed',{is_current_work:false})]});
 assert.equal(oldRunning.windows[0].visual,'unknown');assert.equal(oldRunning.current_failed,0);
});

test('current activity and due flags retain independent unknown counts',()=>{
 const view=project({state:'waiting'},{collection_tasks_status:'known',collection_tasks:[
  task('pending-unknown','pending',{is_current_work:null,is_due:true}),
  task('failed-unknown','failed',{is_current_work:null,is_due:null,target_hours:48}),
  task('current-due-unknown','pending',{is_due:null}),
  task('running-due-unknown','in_progress',{is_due:null}),
  task('historical-due-unknown','pending',{is_current_work:false,is_due:null})
 ]});
 assert.equal(view.current_unknown,2);assert.equal(view.due_unknown,1);assert.equal(view.pending,2);assert.equal(view.due,0);assert.equal(view.failure_current_unknown,1);
 const uncertain=project({state:'waiting'},{collection_tasks_status:'known',collection_tasks:[task('u','pending',{is_current_work:null})]});
 assert.equal(uncertain.windows[0].visual,'unknown');assert.equal(uncertain.current_unknown,1);
});

test('missing sampling task data keeps all new classification counts unknown',()=>{
 const missing=project({state:'unknown'},{collection_tasks_status:'unknown',collection_tasks:[]});
 const empty=project({state:'not_applicable'},{collection_tasks_status:'known',collection_tasks:[]});
 for(const key of ['current_failed','historical_failed','failure_current_unknown','current_unknown','due_unknown']){
  assert.equal(missing[key],null);assert.equal(empty[key],0);
 }
});
