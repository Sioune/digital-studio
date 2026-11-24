(function(root,factory){
 if(typeof module==='object'&&module.exports)module.exports=factory();
 else root.StudioFeedState=factory();
})(typeof globalThis!=='undefined'?globalThis:this,function(){
 'use strict';
 const date=v=>typeof v==='string'&&Number.isFinite(Date.parse(v));
 function get(snapshot,kind,{now=Date.now()}={}){
  if(!['pipeline','topics','production'].includes(kind))return {known:false,observed_at:null};
  const explicit=kind!=='pipeline'||Object.hasOwn(snapshot||{},'pipeline_status');
  const stamp=kind==='pipeline'&&!explicit?snapshot?.observed_at:snapshot?.[kind+'_observed_at'];
  const rows=kind==='pipeline'?snapshot?.works:snapshot?.[kind],time=date(stamp)?Date.parse(stamp):NaN;
  return {known:snapshot?.status==='ok'&&(!explicit||snapshot[kind+'_status']==='ok')&&Array.isArray(rows)&&Number.isFinite(time)&&time<=now+60000&&now-time<=300000,observed_at:date(stamp)?stamp:null};
 }
 function any(snapshot,options){return ['pipeline','topics','production'].some(k=>get(snapshot,k,options).known)}
 return {get,any};
});
