'use strict';

// Sampling is a publication follow-up operation, not an analytical conclusion.
// Preserve source task facts and count only records with explicit identities.
const dateOk=x=>typeof x==='string'&&Number.isFinite(Date.parse(x));
const idOk=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{1,160}$/.test(x);
const integer=x=>Number.isSafeInteger(x)&&x>=0?x:null;
const flag=x=>typeof x==='boolean'?x:null;
const short=x=>typeof x==='string'?x.slice(0,300):null;
const taskStates=new Set(['pending','in_progress','collected','failed','missed','cancelled']);

function uniqueIndex(rows,key){
 const index=new Map();
 for(const row of rows){const id=row?.[key];if(!idOk(id))continue;if(index.has(id))index.set(id,null);else index.set(id,row);}
 return index;
}
function taskSummary(tasks){
 const result={total:tasks.length,pending:0,in_progress:0,collected:0,failed:0,missed:0,cancelled:0,unknown:0,current:0,current_unknown:0,due:0,due_unknown:0,next_due_at:null,windows:[]};
 const windows=new Map(),next=[];
 for(const task of tasks){
  result[task.state]++;
  if(task.is_current_work===true)result.current++;
  else if(task.is_current_work===null)result.current_unknown++;
  if(task.is_current_work===true&&task.state==='pending'&&task.is_due===true)result.due++;
  if(task.is_current_work===true&&task.state==='pending'&&task.is_due===null)result.due_unknown++;
  if(task.is_current_work===true&&['pending','in_progress'].includes(task.state)&&dateOk(task.due_at))next.push(task.due_at);
  if(task.target_hours===null)continue;
  if(!windows.has(task.target_hours))windows.set(task.target_hours,{target_hours:task.target_hours,total:0,collected:0,failed:0,missed:0,current:0,due:0,unknown:0});
  const window=windows.get(task.target_hours);window.total++;
  if(['collected','failed','missed','unknown'].includes(task.state))window[task.state]++;
  if(task.is_current_work===true)window.current++;
  if(task.is_current_work===true&&task.state==='pending'&&task.is_due===true)window.due++;
 }
 if(next.length)result.next_due_at=next.sort((a,b)=>Date.parse(a)-Date.parse(b))[0];
 result.windows=[...windows.values()].sort((a,b)=>a.target_hours-b.target_hours);
 return result;
}
function samplingDetails(stages,samplingStage,platforms){
 const entries=stages.filter(s=>s?.stage==='sampling');
 const source=entries.length===1?entries[0]:null;
 const history=source?.historical_samples;
 const result={kind:'publication_sampling',status:samplingStage.state,updated_at:samplingStage.updated_at,
  reason:samplingStage.reason||null,next_step:samplingStage.next_step||null,
  // A fresh snapshot can explicitly report no applicable sampling plan without
  // a stage event timestamp. Retain these unique source facts independently of
  // normalized stage selection; do not synthesize an event or pick duplicates.
  source_state:typeof source?.state==='string'?source.state:null,
  source_reason:typeof source?.reason==='string'?source.reason:null,
  source_updated_at:typeof source?.updated_at==='string'?source.updated_at:null,
  collection_tasks_status:'unknown',collection_tasks:[],collection_summary:null,
  historical_samples:{count:integer(history?.count),is_current_work:flag(history?.is_current_work)}};
 if(!source||!Array.isArray(source.collection_tasks))return result;
 const rawTasks=source.collection_tasks,seen=new Set();
 for(const t of rawTasks){if(!t||!idOk(t.collection_task_id)||seen.has(t.collection_task_id))return result;seen.add(t.collection_task_id);}
 const platformIndex=uniqueIndex(platforms,'task_id');
 const sampleIndex=uniqueIndex(platforms.flatMap(p=>Array.isArray(p?.samples?.collection)?p.samples.collection.map(s=>({...s,publication_task_id:p.task_id})):[]),'collection_task_id');
 const tasks=rawTasks.map(t=>{
  const publicationId=idOk(t.publication_task_id)?t.publication_task_id:null;
  const platform=publicationId?platformIndex.get(publicationId):null;
  const candidate=sampleIndex.get(t.collection_task_id);
  const sample=candidate&&(publicationId===null||candidate.publication_task_id===publicationId)?candidate:null;
  let metrics=null;
  if(sample?.metrics&&typeof sample.metrics==='object'&&!Array.isArray(sample.metrics)){
   metrics=Object.fromEntries(Object.entries(sample.metrics).filter(([k,v])=>/^[A-Za-z0-9_]{1,64}$/.test(k)&&typeof v==='number'&&Number.isFinite(v)).slice(0,32));
  }
  return {id:t.collection_task_id,publication_task_id:publicationId,platform:typeof platform?.platform==='string'?platform.platform.slice(0,64):null,
   target_hours:typeof t.target_hours==='number'&&Number.isFinite(t.target_hours)&&t.target_hours>=0?t.target_hours:null,
   state:taskStates.has(t.state)?t.state:'unknown',reported_state:short(t.state),
   due_at:dateOk(t.due_at)?t.due_at:null,observed_at:dateOk(t.observed_at)?t.observed_at:null,updated_at:dateOk(t.updated_at)?t.updated_at:null,
   is_current_work:flag(t.is_current_work),is_due:flag(t.is_due),attempts:integer(t.attempts),
   sample_id:idOk(sample?.sample_id)?sample.sample_id:null,metrics,metrics_count:metrics?Object.keys(metrics).length:null};
 });
 result.collection_tasks_status='known';result.collection_tasks=tasks;result.collection_summary=taskSummary(tasks);
 return result;
}
module.exports={samplingDetails};
