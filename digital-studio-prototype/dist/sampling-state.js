(function(root,factory){
 if(typeof module==='object'&&module.exports)module.exports=factory();
 else root.StudioSamplingState=factory();
})(typeof globalThis!=='undefined'?globalThis:this,function(){
 'use strict';
 const labels={done:'采样已完成',partial:'采样部分完成',waiting:'等待采样',in_progress:'采样进行中',failed:'采样失败',blocked:'采样阻塞',paused:'采样已暂停',cancelled:'采样已取消',not_started:'采样未开始',not_applicable:'暂无适用采样',unknown:'采样状态未知'};
 const taskLabels={pending:'等待采样',in_progress:'正在采样',collected:'已采样',failed:'采样失败',missed:'采样缺失',cancelled:'已取消',unknown:'状态未知'};
 const date=x=>typeof x==='string'&&Number.isFinite(Date.parse(x));
 const count=x=>Number.isSafeInteger(x)&&x>=0?x:null;
 function taskView(task){
  const state=Object.hasOwn(taskLabels,task?.state)?task.state:'unknown';
  let label=taskLabels[state],visual=({collected:'done',failed:'blocked',missed:'blocked',in_progress:'running',pending:'waiting',cancelled:'unknown',unknown:'unknown'})[state];
  if(state==='pending'&&task?.is_current_work===true&&task.is_due===true){label='已到采样时间';visual='review'}
  const hours=typeof task?.target_hours==='number'&&Number.isFinite(task.target_hours)&&task.target_hours>=0?task.target_hours:null;
  return {id:typeof task?.id==='string'?task.id:null,state,label,visual,target_hours:hours,window:hours===null?'未注明时点':`T+${hours}h`,platform:typeof task?.platform==='string'?task.platform:null,is_current_work:typeof task?.is_current_work==='boolean'?task.is_current_work:null,is_due:typeof task?.is_due==='boolean'?task.is_due:null,due_at:date(task?.due_at)?task.due_at:null,observed_at:date(task?.observed_at)?task.observed_at:null,updated_at:date(task?.updated_at)?task.updated_at:null,attempts:count(task?.attempts),metrics_count:count(task?.metrics_count)};
 }
 function project(stage,analysis,{fresh=false}={}){
  let state=Object.hasOwn(labels,stage?.state)?stage.state:Object.hasOwn(labels,analysis?.status)?analysis.status:'unknown';
  const noPublication=fresh&&analysis?.source_state==='not_applicable'&&analysis.source_reason==='nothing_published_yet';
  if(noPublication)state='not_applicable';
  const label=noPublication?'来源显示暂无已发布记录，暂无适用采样':labels[state];
  const known=analysis?.collection_tasks_status==='known'&&Array.isArray(analysis.collection_tasks);
  const tasks=known?analysis.collection_tasks.map(taskView):[];
  const current=tasks.filter(t=>t.is_current_work===true);
  const historyCount=count(analysis?.historical_samples?.count);
  if(!known)return {state,label,known:false,tasks:[],current:[],windows:[],total:null,collected:null,due:null,failed:null,current_failed:null,historical_failed:null,failure_current_unknown:null,current_unknown:null,due_unknown:null,pending:null,next_due_at:null,history_count:historyCount};
  const groups=new Map();
  for(const t of tasks){const key=t.target_hours===null?'unknown':String(t.target_hours);if(!groups.has(key))groups.set(key,{target_hours:t.target_hours,label:t.window,tasks:[]});groups.get(key).tasks.push(t)}
  const windows=[...groups.values()].sort((a,b)=>(a.target_hours??Infinity)-(b.target_hours??Infinity)).map(g=>{
   const collected=g.tasks.filter(t=>t.state==='collected').length,failures=g.tasks.filter(t=>['failed','missed'].includes(t.state)),failed=failures.length,due=g.tasks.filter(t=>t.is_current_work===true&&t.state==='pending'&&t.is_due===true).length;
   const current_failed=failures.filter(t=>t.is_current_work===true).length,historical_failed=failures.filter(t=>t.is_current_work===false).length,failure_current_unknown=failures.filter(t=>t.is_current_work===null).length;
   const running=g.tasks.some(t=>t.is_current_work===true&&t.state==='in_progress'),unknown=g.tasks.some(t=>t.state==='unknown'||t.is_current_work===null&&['pending','in_progress'].includes(t.state));
   return {target_hours:g.target_hours,label:g.label,total:g.tasks.length,collected,failed,current_failed,historical_failed,failure_current_unknown,due,visual:current_failed?'blocked':due?'review':running?'running':collected===g.tasks.length?'done':unknown||historical_failed||failure_current_unknown?'unknown':'waiting'};
  });
  const pending=current.filter(t=>['pending','in_progress'].includes(t.state));
  const next=pending.map(t=>t.due_at).filter(Boolean).sort((a,b)=>Date.parse(a)-Date.parse(b))[0]||null;
  const failures=tasks.filter(t=>['failed','missed'].includes(t.state));
  return {state,label,known:true,tasks,current,windows,total:tasks.length,collected:tasks.filter(t=>t.state==='collected').length,due:current.filter(t=>t.state==='pending'&&t.is_due===true).length,failed:failures.length,current_failed:failures.filter(t=>t.is_current_work===true).length,historical_failed:failures.filter(t=>t.is_current_work===false).length,failure_current_unknown:failures.filter(t=>t.is_current_work===null).length,current_unknown:tasks.filter(t=>t.is_current_work===null).length,due_unknown:current.filter(t=>t.state==='pending'&&t.is_due===null).length,pending:pending.length,next_due_at:next,history_count:historyCount};
 }
 return {project,taskView};
});
