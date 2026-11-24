(function(root,factory){if(typeof module==='object'&&module.exports)module.exports=factory(require('./production-filters.js'));else root.StudioWorkflowFilters=factory(root.StudioProductionFilters)})(typeof globalThis!=='undefined'?globalThis:this,function(Production){
 'use strict';
 const common=[['all','全部状态'],['blocked','当前异常'],['review','待处理'],['running','进行中'],['done','完成记录'],['unknown','未知/历史']];
 const sampling=[['all','全部状态'],['blocked','当前失败'],['due','已到期'],['pending','待采样'],['done','完成记录'],['historical','历史缺失'],['unknown','待核对'],['no_plan','暂无适用采样']];
 const topics=[['all','全部选题'],['unlinked','未关联待选'],['in_production','制作中'],['linked','有制作关联'],['rejected','已拒绝'],['unknown','关联待核']];
 const freeze=items=>Object.freeze(items.map(([key,label])=>Object.freeze({key,label})));
 const definitionsByStage={topics:freeze(topics),archive:freeze(common),publish:freeze(common),analysis:freeze(sampling)};
 const definitions=stage=>stage==='production'?Production.definitions:definitionsByStage[stage]||[];
 const has=(stage,key)=>definitions(stage).some(d=>d.key===key);
 const label=(stage,key)=>definitions(stage).find(d=>d.key===key)?.label||'全部状态';
 function matches(stage,fact,key='all'){
  if(stage==='production')return Production.matches(fact,key);
  if(!has(stage,key)||key==='all')return true;if(!fact)return false;
  if(stage==='topics'){
   if(key==='unlinked')return fact.unlinked_pending===true;
   if(key==='in_production')return fact.current_job_count>0;
   if(key==='linked')return fact.job_count>0;
   if(key==='rejected')return fact.topic_status==='rejected';
   return fact.linkage_known!==true||!['pending','produced','rejected'].includes(fact.topic_status)||fact.job_count>0&&fact.current_job_count===null||fact.topic_status==='produced'&&!fact.job_count;
  }
  const active=(fact.activity!==undefined?fact.activity:fact.active)===true,sampling=fact.sampling;
  if(stage==='analysis'){
   if(key==='no_plan')return fact.state==='not_applicable';
   if(key==='historical')return sampling?.known===true&&sampling.historical_failed>0;
   if(key==='due')return sampling?.known===true&&sampling.due>0;
   if(key==='pending')return sampling?.known===true&&sampling.pending>0;
   if(key==='blocked'&&sampling?.known===true)return sampling.current_failed>0;
   if(key==='unknown')return fact.state!=='not_applicable'&&(fact.visual==='unknown'||sampling?.known===false||sampling?.current_unknown>0||sampling?.due_unknown>0);
  }
  if(key==='done')return fact.state==='done';
  if(key==='unknown')return fact.visual==='unknown';
  return active&&fact.visual===({blocked:'blocked',review:'review',running:'running'})[key];
 }
 const counts=(stage,facts)=>Object.fromEntries(definitions(stage).map(d=>[d.key,facts.filter(f=>matches(stage,f,d.key)).length]));
 return {definitions,has,label,matches,counts};
});
