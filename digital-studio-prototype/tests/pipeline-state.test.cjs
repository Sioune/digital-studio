'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {project, movement, executorWorking} = require('../dist/pipeline-state.js');
const now = Date.parse('2026-11-06T12:00:00Z');
const read = {observed_at:'2026-11-06T12:00:00Z'};
const old = '2026-11-04T00:00:00Z';
const example = {id:'job-1', stages:{production:{state:'awaiting_owner',updated_at:old}},current:{stage:'production',active_stages:['production'],updated_at:old}};
test('executor working requires a fresh, current and explicitly active production fact',()=>{
 const work={id:'running',production_workspace:{section:'in_progress',sections:['in_progress'],execution_condition:'running',updated_at:read.observed_at},stages:{production:{state:'in_progress',active:true,updated_at:read.observed_at}}};
 assert.equal(executorWorking(read,work,now),true);
 assert.equal(executorWorking({observed_at:old},work,now),false);
 assert.equal(executorWorking(read,{...work,production_workspace:{...work.production_workspace,execution_condition:'waiting_executor'}},now),false);
 assert.equal(executorWorking(read,{...work,stages:{production:{...work.stages.production,active:false}}},now),false);
 assert.equal(executorWorking(read,{...work,production_workspace:{...work.production_workspace,sections:['completed']}},now),false);
});
test('fresh source retains an old but still current owner-review state',()=>{
  const view=project(read,example,now);
  assert.equal(view.stages.production.label,'待本人');
  assert.equal(view.current.stage,'production');
  assert.equal(movement(view.current,null).action,'place');
});
test('a completed archive is shown as an existing record without asserting the current version',()=>{
 for(const marker of [undefined,'unknown']){
   const stage={state:'done',updated_at:old,version_match:marker};
   const view=project(read,{id:'one',stages:{archive:stage}},now);
   assert.equal(view.stages.archive.state,'done');
   assert.equal(view.stages.archive.label,'已有入仓记录');
   assert.equal(view.stages.archive.visual,'done');
 }
});
test('explicitly verified archive version can be presented as complete',()=>{
 const view=project(read,{id:'one',stages:{archive:{state:'done',updated_at:old,version_match:'verified'}}},now);
 assert.equal(view.stages.archive.label,'已入仓');assert.equal(view.stages.archive.visual,'done');
});
test('stale source hides task state and robot regardless of historical stage',()=>{
  const view=project({observed_at:old},example,now);
  assert.equal(view.fresh,false); assert.equal(view.stages.production.state,'unknown'); assert.equal(view.current,null);
});
test('parallel, absent and inconsistent current projections cannot place robot',()=>{
  for (const current of [null,{stage:'production',active_stages:['production','publish'],updated_at:old},{stage:'production',active_stages:['publish'],updated_at:old}])
    assert.equal(project(read,{...example,current},now).current,null);
});
test('unknown, paused and cancelled remain distinct and do not invent completion',()=>{
  const states={topics:{state:'paused',updated_at:old},production:{state:'cancelled',updated_at:old},archive:{state:'fabricated',updated_at:old}};
  const view=project(read,{id:'one',stages:states},now);
  assert.equal(view.stages.topics.label,'已暂停'); assert.equal(view.stages.production.label,'已取消'); assert.equal(view.stages.archive.label,'未知');
});
test('robot moves only on a newer explicit stage event, never on old or conflicting events',()=>{
  const prior={work_id:'one',stage:'topics',updated_at:'2026-11-05T10:00:00Z'};
  assert.equal(movement({...prior,stage:'production'},prior).action,'hide');
  assert.equal(movement({...prior,stage:'production',updated_at:'2026-11-05T11:00:00Z'},prior).action,'move');
  assert.equal(movement({...prior,stage:'production',updated_at:'2026-11-05T09:00:00Z'},prior).action,'hide');
  assert.equal(movement(prior,prior).action,'hold');
});
