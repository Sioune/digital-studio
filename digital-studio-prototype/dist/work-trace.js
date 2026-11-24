(function(root,factory){if(typeof module==='object'&&module.exports)module.exports=factory(require('./studio-assistant.js'));else root.StudioWorkTrace=factory(root.StudioAssistant)})(typeof globalThis!=='undefined'?globalThis:this,function(Assistant){
 'use strict';
 const stages=['topics','production','archive','publish','analysis'],names={topics:'选题',production:'制作',archive:'归仓',publish:'发布',analysis:'分析'};
 function fromView(view){
  const rows=new Map(view.rows.map(r=>[r.key,r])),reverse=new Map();
  for(const topic of view.topics)for(const id of topic.facts.topics.job_ids||[]){if(!reverse.has(id))reverse.set(id,[]);reverse.get(id).push(topic.key)}
  function trace(key){
   const origin=rows.get(key);if(!origin)return [];
   const jobs=origin.kind==='topic'?origin.facts.topics.job_ids||[]:[origin.id];
   return stages.map(stage=>{
    const feed=view.feeds[stage==='topics'?'topics':stage==='production'?'production':'pipeline'];
    const targets=[...new Set(stage==='topics'?(origin.kind==='topic'?[key]:reverse.get(origin.id)||[]):jobs.map(id=>'work:'+id))];
    const facts=targets.map(k=>rows.get(k)?.facts[stage]).filter(Boolean),missing=targets.length-facts.length;
    const associationIncomplete=origin.kind==='topic'&&stage!=='topics'&&origin.facts.topics.linkage_known!==true;
    let visual='unknown',label=!feed.known?'数据暂不可用':!targets.length?'暂无可确认关联':missing?'本次未返回 '+missing+' 条关联记录':'';
    if(feed.known&&targets.length){
     if(facts.some(f=>f.visual==='blocked'))visual='blocked';else if(facts.some(f=>f.visual==='review'))visual='review';else if(facts.some(f=>f.visual==='running'))visual='running';else if(!missing&&!associationIncomplete&&facts.every(f=>f.visual==='done'))visual='done';
     const labels=[...new Set(facts.map(f=>f.label).filter(Boolean))];label=[...labels,label,associationIncomplete?'关联信息未齐，仅显示已知关联':''].filter(Boolean).join('；');
    }
    const symbol=feed.known&&!missing&&facts.length&&stage==='topics'&&facts.every(f=>f.job_count>0)?'↔':feed.known&&!missing&&facts.length&&facts.every(f=>['not_applicable','cancelled'].includes(f.state))?'—':null;
    return {stage,name:names[stage],targets,matched_count:facts.length,available:feed.known,enabled:feed.known&&targets.length>0,visual,symbol,label,observed_at:feed.observed_at,association_complete:!associationIncomplete};
   });
  }
  return {trace};
 }
 function create(snapshot,options){return fromView(Assistant.project(snapshot,options))}
 return {create,fromView};
});
