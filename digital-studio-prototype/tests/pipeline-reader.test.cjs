'use strict';
const {test}=require('node:test');const assert=require('node:assert/strict');
const {createReplitReader}=require('../replit-read.cjs');const {StudioReadError}=require('../studio-errors.cjs');
const time='2026-11-06T10:00:00Z',old='2026-11-03T10:00:00Z',now=()=>Date.parse(time);
const stage=(stage,state,active=false)=>({stage,state,active,updated_at:old,reason:'示例'});
const data=works=>({schema:'replit-studio-read-v1',pipeline_schema:'replit-studio-pipeline-v1',source_system:'topic-video',read_only:true,observed_at:time,works,next_cursor:null});
const work={work_id:'job-1',title:'示例',updated_at:time,stages:[stage('selection','done'),stage('production','awaiting_owner',true),stage('warehouse','not_started')],current:{phase:'production',parallel:false,active_stages:[{stage:'production',state:'awaiting_owner'}]},publication:{platforms:[]}};
test('pipeline maps genuine pre-publication work and retains old current event',async()=>{
 const reader=createReplitReader({token:'sr_abcdefghijklmnop',now,getPage:async url=>{assert.equal(new URL(url).pathname,'/api/v1/studio-read/pipeline');return data([work])}});
 const result=await reader();const w=result.works[0];assert.equal(w.stages.production.state,'awaiting_owner');assert.equal(w.current_stage,'production');assert.equal(w.current_stage_updated_at,old);assert.deepEqual(w.publish.target_platforms,[]);
});
test('production retains real node facts even when owner review is the active stage',async()=>{
 const nodes=[{node:'script',label:'口播稿',state:'done',raw_status:'approved',reason:'node_approved',updated_at:old},{node:'video',label:'视频',state:'awaiting_owner',raw_status:'ready',updated_at:time},{node:'cover',label:'封面',state:'not_started',updated_at:null}];
 const fixture={...work,stages:[{...stage('production','done',false),nodes},{...stage('owner_review','awaiting_owner',true),next_step:{label:'等待本人审核：普通版视频审核'}}]};
 const reader=createReplitReader({token:'sr_abcdefghijklmnop',now,getPage:async()=>data([fixture])});const output=(await reader()).works[0];
 assert.equal(output.stages.production.state,'awaiting_owner');assert.equal(output.stages.production.review_next_step,'等待本人审核：普通版视频审核');assert.deepEqual(output.stages.production.nodes.map(x=>[x.node,x.label,x.state,x.raw_status]),[['script','口播稿','done','approved'],['video','视频','awaiting_owner','ready'],['cover','封面','not_started',null]]);assert.equal(output.stages.production.nodes[2].updated_at,null);
});
test('ambiguous or invalid source production nodes are not invented',async()=>{
 const fixture={...work,stages:[{...stage('production','in_progress',true),nodes:[{node:'script',label:'口播稿',state:'unexpected'},{node:'video',label:'视频',state:'done'},{node:'video',label:'重复',state:'done'}]}]};
 const reader=createReplitReader({token:'sr_abcdefghijklmnop',now,getPage:async()=>data([fixture])});const nodes=(await reader()).works[0].stages.production.nodes;
 assert.equal(nodes.length,1);assert.equal(nodes[0].node,'video');
});
test('activity reflects source branches without treating old completion as current work',async()=>{
 const fixture={...work,stages:[stage('collection','done',false),stage('selection','done',false),stage('production','done',false),{...stage('owner_review','awaiting_owner',true),updated_at:null}]};
 const reader=createReplitReader({token:'sr_abcdefghijklmnop',now,getPage:async()=>data([fixture])});
 const output=(await reader()).works[0];
 assert.equal(output.updated_at,time);
 assert.equal(output.stages.topics.active,false);
 assert.equal(output.stages.production.active,true);
 assert.equal(output.stages.production.state,'unknown');
 assert.equal(output.stages.production.updated_at,null);
 assert.equal(output.stages.archive.active,null);
});
test('missing active flag is unknown rather than inactive',async()=>{
 const fixture={...work,stages:[{stage:'production',state:'done',updated_at:old}]};
 const reader=createReplitReader({token:'sr_abcdefghijklmnop',now,getPage:async()=>data([fixture])});
 assert.equal((await reader()).works[0].stages.production.active,null);
});
test('an archived artifact is not asserted to match the current production version',async()=>{
 const fixture={...work,stages:[stage('production','awaiting_owner',true),{...stage('warehouse','done'),source:['warehouse_items','warehouse_files']}]};
 const reader=createReplitReader({token:'sr_abcdefghijklmnop',now,getPage:async()=>data([fixture])});
 const archive=(await reader()).works[0].stages.archive;
 assert.equal(archive.state,'done');assert.equal(archive.version_match,'unknown');
 assert.equal(archive.updated_at,old);assert.deepEqual(archive.source,['warehouse_items','warehouse_files']);
});
test('only a current package explicitly archived can verify the current archive version',async()=>{
 const variants=[
  [{version_relation:'current_package',current_package_archived:true},'verified'],
  [{version_relation:'historical_package',current_package_archived:true},'unknown'],
  [{version_relation:'unverified',current_package_archived:true},'unknown'],
  [{version_relation:'source_revision',current_package_archived:true},'unknown'],
  [{version_relation:'current_package',current_package_archived:false},'unknown'],
  [{version_relation:'current_package',current_package_archived:null},'unknown'],
  [{version_relation:'current_package',current_package_archived:'true'},'unknown'],
  [{current_package_archived:true},'unknown'],
 ];
 for(const [fields,expected] of variants){
  const fixture={...work,stages:[{...stage('warehouse','done'),...fields}]};
  const reader=createReplitReader({token:'sr_abcdefghijklmnop',now,getPage:async()=>data([fixture])});
  assert.equal((await reader()).works[0].stages.archive.version_match,expected,JSON.stringify(fields));
 }
 const duplicate={...work,stages:[{...stage('warehouse','done'),version_relation:'current_package',current_package_archived:true},stage('warehouse','done')]};
 const reader=createReplitReader({token:'sr_abcdefghijklmnop',now,getPage:async()=>data([duplicate])});
 assert.equal((await reader()).works[0].stages.archive.version_match,'unknown');
 const pending={...work,stages:[{...stage('warehouse','waiting'),version_relation:'current_package',current_package_archived:true}]};
 const pendingReader=createReplitReader({token:'sr_abcdefghijklmnop',now,getPage:async()=>data([pending])});
 assert.equal((await pendingReader()).works[0].stages.archive.version_match,undefined);
});
test('pipeline stage publication carries platform states and samples; object next step retains label',async()=>{
 const publication={...stage('publication','partial',true),platforms:[{platform:'bilibili',status:'in_review',updated_at:time,samples:{collection:[{target_hours:24,observed_at:old,metrics:{plays:42,likes:null}}],followup:[]}}]};
 const fixture={...work,stages:[stage('collection','done'),stage('selection','done'),{...stage('production','awaiting_owner',true),next_step:{code:'owner_review',label:'等待本人审阅',basis:'node'}},stage('owner_review','awaiting_owner',true),stage('warehouse','not_started'),publication,stage('sampling','partial')]};
 const reader=createReplitReader({token:'sr_abcdefghijklmnop',now,getPage:async()=>data([fixture])});const output=(await reader()).works[0];
 assert.equal(output.stages.production.next_step,'等待本人审阅');assert.equal(output.publish.platforms[0].name,'bilibili');assert.equal(output.publish.platforms[0].status,'review');assert.equal(output.analysis.records.length,1);assert.match(output.analysis.records[0].detail,/plays: 42/);assert.doesNotMatch(output.analysis.records[0].detail,/likes/);assert.deepEqual(output.publish.target_platforms,[]);
});
test('confirmed pipeline shape handles null stage dates, parallel branches and recorded task targets conservatively',async()=>{
 const step={code:'wait',label:'等待任务',basis:'task'};
 const pipelineStage=(id,state,active,updated,extra={})=>({stage:id,label:id,state,active,reason:null,started_at:null,updated_at:updated,blocked_reason:null,next_step:step,source:[],...extra});
 const fixture={work_id:'job-2',title:'示例',updated_at:time,identity:{job_id:'job-2'},target_platforms:{known:true,basis:'created_tasks',platforms:['bilibili'],active_platforms:['bilibili'],cancelled_platforms:[],release_package_id:'rpk',version:1,frozen_at:old},current:{phase:'publication',phase_label:'发布',active_stages:[{stage:'publication',state:'in_progress',next_step:step,blocked_reason:null},{stage:'sampling',state:'waiting',next_step:step,blocked_reason:null}],parallel:true,basis:'source',note:null},stages:[pipelineStage('collection','unknown',false,null),pipelineStage('selection','unknown',false,null),pipelineStage('production','done',false,old),pipelineStage('owner_review','done',false,old),pipelineStage('warehouse','done',false,old),pipelineStage('publication','in_progress',true,old,{platforms:[{platform:'bilibili',status:'submitted',updated_at:old,in_current_target_set:true,evidence_note:null,samples:{collection:[],followup:[]}}]}),pipelineStage('sampling','waiting',true,old)]};
 const reader=createReplitReader({token:'sr_abcdefghijklmnop',now,getPage:async()=>data([fixture])});const output=(await reader()).works[0];
 assert.equal(output.stages.topics.state,'unknown');assert.equal(output.current_stage,undefined);assert.equal(output.publish.platforms[0].status,'submitted');assert.deepEqual(output.publish.target_platforms,[]);assert.deepEqual(output.publish.recorded_target_platforms,['bilibili']);
});
test('parallel or unrelated phase does not infer a current robot location',async()=>{
 for(const current of [{...work.current,parallel:true},{phase:'unknown',parallel:false,active_stages:work.current.active_stages},{...work.current,active_stages:[...work.current.active_stages,{stage:'sampling'}]}]){
  const reader=createReplitReader({token:'sr_abcdefghijklmnop',now,getPage:async()=>data([{...work,current}])});assert.equal((await reader()).works[0].current_stage,undefined);
 }
});
test('fallback to legacy only for a missing pipeline route; unauthorized or malformed never falls back',async()=>{
 for(const error of [new StudioReadError('upstream_not_found'),new StudioReadError('upstream_unauthorized'),null]){
  const calls=[];const reader=createReplitReader({token:'sr_abcdefghijklmnop',now,getPage:async url=>{const path=new URL(url).pathname;calls.push(path);if(path==='/api/v1/studio-read/pipeline'){if(error)throw error;return {...data([]),pipeline_schema:'wrong'};}if(path!=='/api/v1/studio-read/works')throw new StudioReadError('upstream_not_found');return {schema:'replit-studio-read-v1',source_system:'topic-video',read_only:true,observed_at:time,works:[],next_cursor:null}}});
  if(error?.code==='upstream_not_found'){assert.deepEqual((await reader()).works,[]);assert.equal(calls.filter(path=>path==='/api/v1/studio-read/works').length,1);}else{await assert.rejects(reader());assert.equal(calls.includes('/api/v1/studio-read/works'),false);}
  assert.equal(calls.filter(path=>path==='/api/v1/studio-read/pipeline').length,1);
 }
});
