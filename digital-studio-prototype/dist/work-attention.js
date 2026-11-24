(function(root,factory){
 if(typeof module==='object'&&module.exports)module.exports=factory(require('./production-detail.js'));
 else root.StudioWorkAttention=factory(root.StudioProductionDetail);
})(typeof globalThis!=='undefined'?globalThis:this,function(ProductionDetail){
 'use strict';
 const valid=x=>typeof x==='string'&&Number.isFinite(Date.parse(x));
 function project(work,stage,{activity,observed_at,now=Date.now(),detail,sourceAvailable=true}={}){
  const observed=valid(observed_at)?Date.parse(observed_at):NaN;
  if(activity!==true||sourceAvailable===false||!Number.isFinite(observed)||observed>now+60000||now-observed>300000)return null;
  if(stage==='publish'){
   const failures=(Array.isArray(work?.publish?.platforms)?work.publish.platforms:[]).filter(p=>['failed','blocked'].includes(p?.reported_status)||['failed','blocked'].includes(p?.status));
   const platforms=[...new Set(failures.map(p=>p.name).filter(x=>typeof x==='string'&&x))];
   return failures.length?{visual:'blocked',reason:'current_platform_failure',platforms}:null;
  }
  if(stage==='production'){
   const facts=detail||(ProductionDetail?ProductionDetail.project(work,{now,sourceAvailable}):null);if(!facts?.fresh)return null;
   const preview=facts.preview,previewBadge=facts.badges.find(b=>b.key==='preview');
   if(preview?.status==='known'&&preview.stage==='voice_review'&&preview.projection_state==='projected'&&previewBadge?.visual==='blocked'&&valid(preview.decided_at)&&Date.parse(preview.decided_at)<=Date.parse(facts.observed_at)+60000)return {visual:'blocked',reason:'current_preview_rejected'};
   if(facts.packaging?.version_relation==='current_package'&&facts.badges.some(b=>b.key==='packaging'&&b.visual==='blocked'))return {visual:'blocked',reason:'current_packaging_rejected'};
  }
  return null;
 }
 return {project};
});
