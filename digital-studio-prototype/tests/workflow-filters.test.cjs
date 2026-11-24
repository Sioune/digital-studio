'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),Filters=require('../dist/workflow-filters.js');
const {buildContext,normalizeInput}=require('../studio-assistant-service.cjs');
test('workflow status tags distinguish current errors from historical warnings and retain overlapping completion evidence',()=>{
 const facts=[{state:'done',visual:'done',activity:false},{state:'failed',visual:'unknown',activity:false},{state:'waiting',visual:'review',activity:true},{state:'done',visual:'blocked',activity:true},{state:'in_progress',visual:'running',activity:true}];
 assert.deepEqual(Filters.counts('publish',facts),{all:5,blocked:1,review:1,running:1,done:2,unknown:1});
 assert.equal(Filters.matches('archive',{state:'failed',visual:'blocked',activity:false},'blocked'),false);
});
test('sampling tags use explicit task facts and distinguish due, future, historical failure and unknown activity',()=>{
 const known={known:true,current_failed:0,due:0,pending:0,historical_failed:0,current_unknown:0,due_unknown:0};
 const f=sampling=>({state:'partial',visual:'unknown',activity:false,sampling:{...known,...sampling}});
 assert.equal(Filters.matches('analysis',f({due:1,pending:1}),'due'),true);assert.equal(Filters.matches('analysis',f({pending:1}),'due'),false);
 assert.equal(Filters.matches('analysis',f({historical_failed:1}),'blocked'),false);assert.equal(Filters.matches('analysis',f({historical_failed:1}),'historical'),true);
 assert.equal(Filters.matches('analysis',f({current_failed:1}),'blocked'),true);assert.equal(Filters.matches('analysis',f({due_unknown:1}),'unknown'),true);
 assert.equal(Filters.matches('analysis',{state:'not_applicable',visual:'unknown'},'unknown'),false);assert.equal(Filters.matches('analysis',{state:'not_applicable',visual:'unknown'},'no_plan'),true);
});
function fixture(){const stamp=new Date().toISOString(),work=(id,state,active)=>({id,title:'发布工作 '+id,updated_at:stamp,stages:{publish:{state,active,updated_at:stamp},archive:{state:'done',active:false,updated_at:stamp}}});return {version:1,status:'ok',observed_at:stamp,works:[work('bad','partial',true),work('history','failed',false),work('review','awaiting_owner',true),work('done','done',false)]}}
test('Fann retains and recomputes a workflow screen status filter using the latest source',()=>{
 const s=fixture();s.works[0].publish={platforms:[{name:'douyin',reported_status:'failed'}]};
 const input=normalizeInput({question:'这里哪些有问题？',screen:{surface:'focus',stage:'publish',status_filter:'blocked',displayed_keys:['work:bad']}});
 assert.equal(input.screen.status_filter,'blocked');let c=buildContext(s,{question:input.question,screen:input.screen}).context;
 assert.equal(c.screen.matched_count,1);assert.deepEqual(c.screen.matched_record_keys,['work:bad']);assert.match(c.screen.label,/当前异常/);
 s.works[0].stages.publish.active=false;c=buildContext(s,{screen:input.screen}).context;assert.equal(c.screen.matched_count,0);assert.equal(c.screen.displayed_records[0].still_in_results,false);
 s.pipeline_status='unavailable';s.pipeline_observed_at=null;c=buildContext(s,{screen:input.screen}).context;assert.equal(c.screen.matched_count,null);assert.equal(c.screen.available,false);
});
test('unsupported tags and detail surfaces do not smuggle a filter from another screen',()=>{
 assert.equal(normalizeInput({question:'这里呢？',screen:{surface:'focus',stage:'archive',status_filter:'due'}}).screen.status_filter,'all');
 assert.equal(normalizeInput({question:'这里呢？',screen:{surface:'detail',stage:'publish',status_filter:'blocked'}}).screen.status_filter,'all');
});
