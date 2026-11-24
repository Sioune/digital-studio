'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {samplingDetails}=require('../sampling-reader.cjs');
const {readPipeline}=require('../pipeline-reader.cjs');
const now='2026-11-11T04:00:00Z',past='2026-11-10T04:00:00Z',future='2026-11-12T04:00:00Z';
const task=(id,extra={})=>({collection_task_id:id,publication_task_id:'pt_1',target_hours:24,state:'pending',due_at:future,observed_at:null,updated_at:now,is_current_work:true,is_due:false,attempts:0,...extra});
function details(raw,extra={},normalized={state:'waiting',updated_at:now,reason:'collection_scheduled',next_step:'等待下一次采集'}){
 return samplingDetails([{stage:'sampling',collection_tasks:raw,...extra}],normalized,extra.platforms||[]);
}

test('completed sampling preserves source history and actual metrics without claiming an analysis conclusion',()=>{
 const result=details([task('c_1',{state:'collected',observed_at:past,is_current_work:false})],{historical_samples:{count:8,is_current_work:false},platforms:[{task_id:'pt_1',platform:'bilibili',samples:{collection:[{collection_task_id:'c_1',sample_id:'ds_1',metrics:{plays:0,likes:2,completion_rate:null,bad:'unknown'}}]}}]},{state:'done',updated_at:now,reason:'all_collections_collected'});
 assert.equal(result.kind,'publication_sampling');assert.equal(result.status,'done');assert.equal(result.collection_summary.current,0);
 assert.equal(result.collection_summary.collected,1);assert.equal(result.historical_samples.count,8);
 assert.equal(result.collection_tasks[0].platform,'bilibili');assert.deepEqual(result.collection_tasks[0].metrics,{plays:0,likes:2});assert.equal(result.collection_tasks[0].metrics_count,2);
 assert.equal(Object.hasOwn(result,'conclusion'),false);
});

test('scheduled and overdue work follows explicit current and due flags, not wall-clock guesses',()=>{
 const result=details([
  task('old',{state:'collected',observed_at:past,is_current_work:false,is_due:true}),
  task('future',{target_hours:48}),
  task('past',{target_hours:48,due_at:past,is_due:null})
 ]);
 assert.equal(result.collection_summary.total,3);assert.equal(result.collection_summary.current,2);
 assert.equal(result.collection_summary.due,0);assert.equal(result.collection_summary.due_unknown,1);
 assert.equal(result.collection_summary.next_due_at,past);assert.equal(result.collection_summary.collected,1);
 assert.deepEqual(result.collection_summary.windows.map(w=>[w.target_hours,w.total,w.collected,w.current]),[[24,1,1,0],[48,2,0,2]]);
});

test('historical failed samples are retained without turning into current failed work',()=>{
 const result=details([task('failed',{state:'failed',is_current_work:false,is_due:false,attempts:5})],{}, {state:'partial',updated_at:now,reason:'some_collections_failed_or_missed'});
 assert.equal(result.status,'partial');assert.equal(result.collection_summary.failed,1);assert.equal(result.collection_summary.current,0);
 assert.equal(result.collection_summary.next_due_at,null);assert.equal(result.collection_tasks[0].attempts,5);
});

test('due counters do not include already completed, failed or running tasks',()=>{
 const result=details([task('done',{state:'collected',is_due:true}),task('failed',{state:'failed',is_due:null}),task('running',{state:'in_progress',is_due:true}),task('pending',{is_due:true})]);
 assert.equal(result.collection_summary.due,1);assert.equal(result.collection_summary.due_unknown,0);assert.equal(result.collection_summary.windows[0].due,1);
});

test('an explicit not-applicable sampling source retains its facts without inventing a timestamp',async()=>{
 const raw={stage:'sampling',state:'not_applicable',active:false,updated_at:null,reason:'nothing_published_yet',collection_tasks:[],historical_samples:{count:0,is_current_work:false}};
 const fixture={schema:'replit-studio-read-v1',pipeline_schema:'replit-studio-pipeline-v1',source_system:'topic-video',read_only:true,observed_at:now,next_cursor:null,works:[{work_id:'job_not_published',title:'未发布',updated_at:now,stages:[raw]}]};
 const output=(await readPipeline({token:'test',getPage:async()=>fixture,now:()=>Date.parse(now),mapPlatform:p=>({name:p.platform})})).works[0];
 assert.equal(output.analysis.source_state,'not_applicable');assert.equal(output.analysis.source_reason,'nothing_published_yet');assert.equal(output.analysis.source_updated_at,null);
 assert.equal(output.stages.analysis.state,'unknown');assert.equal(output.stages.analysis.updated_at,null);assert.equal(output.analysis.status,'unknown');assert.equal(output.analysis.collection_summary.total,0);
 const duplicate=samplingDetails([raw,{...raw,state:'done',updated_at:past}],{state:'done',updated_at:past},[]);
 assert.equal(duplicate.source_state,null);assert.equal(duplicate.source_reason,null);assert.equal(duplicate.source_updated_at,null);
 const absent=details([]);assert.equal(absent.source_state,null);assert.equal(absent.source_reason,null);assert.equal(absent.source_updated_at,null);
 const timestamped=details([],{state:'waiting',reason:'collection_scheduled',updated_at:past});assert.equal(timestamped.source_state,'waiting');assert.equal(timestamped.source_reason,'collection_scheduled');assert.equal(timestamped.source_updated_at,past);
});

test('missing or ambiguous task sets remain unknown while explicit empty sets stay empty',()=>{
 for(const raw of [undefined,[task('same'),task('same')],[{state:'pending'}]]){
  const result=details(raw);assert.equal(result.collection_tasks_status,'unknown');assert.equal(result.collection_summary,null);assert.equal(result.historical_samples.count,null);
 }
 const empty=details([],{historical_samples:{count:0,is_current_work:false}});
 assert.equal(empty.collection_tasks_status,'known');assert.equal(empty.collection_summary.total,0);assert.equal(empty.historical_samples.count,0);
 const ambiguous=samplingDetails([{stage:'sampling',collection_tasks:[]},{stage:'sampling',collection_tasks:[]}],{state:'unknown',updated_at:null},[]);
 assert.equal(ambiguous.collection_tasks_status,'unknown');assert.equal(ambiguous.collection_summary,null);
});

test('unknown task states and identity conflicts do not invent state, platform or metrics',()=>{
 const result=details([task('unknown',{state:'future_state',is_current_work:undefined,is_due:undefined,attempts:-1,target_hours:null})],{platforms:[{task_id:'pt_1',platform:'douyin',samples:{collection:[]}},{task_id:'pt_1',platform:'bilibili',samples:{collection:[{collection_task_id:'unknown',metrics:{plays:9}}]}}]});
 assert.equal(result.collection_tasks[0].state,'unknown');assert.equal(result.collection_tasks[0].platform,null);
 assert.equal(result.collection_summary.unknown,1);assert.equal(result.collection_summary.current_unknown,1);assert.equal(result.collection_tasks[0].attempts,null);
 const mismatch=details([task('c_2')],{platforms:[{task_id:'other',platform:'douyin',samples:{collection:[{collection_task_id:'c_2',metrics:{plays:123}}]}}]});
 assert.equal(mismatch.collection_tasks[0].metrics,null);assert.equal(mismatch.collection_tasks[0].metrics_count,null);
});

test('pipeline analysis status agrees with the source stage and retains old sample records',async()=>{
 const raw={stage:'sampling',state:'done',active:false,updated_at:now,reason:'all_collections_collected',collection_tasks:[task('c_3',{state:'collected',is_current_work:false})],historical_samples:{count:1,is_current_work:false}};
 const platform={task_id:'pt_1',platform:'bilibili',samples:{collection:[{collection_task_id:'c_3',observed_at:past,target_hours:24,metrics:{plays:20}}]}};
 const fixture={schema:'replit-studio-read-v1',pipeline_schema:'replit-studio-pipeline-v1',source_system:'topic-video',read_only:true,observed_at:now,next_cursor:null,works:[{work_id:'job_test',title:'采样示例',updated_at:now,stages:[raw,{stage:'publication',state:'done',active:false,updated_at:now,platforms:[platform]}]}]};
 const output=(await readPipeline({token:'test',getPage:async()=>fixture,now:()=>Date.parse(now),mapPlatform:p=>({name:p.platform})})).works[0];
 assert.equal(output.analysis.status,output.stages.analysis.state);assert.equal(output.analysis.status,'done');assert.equal(output.analysis.records.length,1);assert.equal(output.analysis.collection_summary.collected,1);
 assert.equal(output.analysis.collection_tasks[0].metrics.plays,20);
});
