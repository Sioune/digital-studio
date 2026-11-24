(function(root,factory){if(typeof module==='object'&&module.exports)module.exports=factory();else root.StudioProductionFilters=factory()})(typeof globalThis!=='undefined'?globalThis:this,function(){
 'use strict';
 const definitions=Object.freeze([{key:'all',label:'全部状态'},{key:'owner',label:'待本人'},{key:'rework',label:'返工'},{key:'blocked',label:'异常'},{key:'running',label:'进行中'},{key:'waiting',label:'等待'},{key:'done',label:'已完成'},{key:'unknown',label:'未知/历史'}].map(Object.freeze));
 const has=key=>definitions.some(d=>d.key===key),label=key=>definitions.find(d=>d.key===key)?.label||definitions[0].label;
 // These are independent factual tags. A current rejected package can also
 // require rework; the counters are not parts of a mutually exclusive total.
 function matches(fact,key='all'){
  if(key==='all'||!has(key))return true;if(!fact)return false;
  const current=(fact.activity!==undefined?fact.activity:fact.active)===true;
  if(key==='done')return fact.state==='done';
  if(key==='unknown')return fact.visual==='unknown';
  if(!current)return false;
  if(key==='owner')return fact.state==='awaiting_owner';
  if(key==='rework')return fact.state==='rework';
  if(key==='blocked')return fact.visual==='blocked';
  if(key==='running')return fact.visual==='running';
  return fact.visual==='review'&&!['awaiting_owner','rework'].includes(fact.state);
 }
 function counts(facts){return Object.fromEntries(definitions.map(d=>[d.key,facts.filter(f=>matches(f,d.key)).length]))}
 return {definitions,has,label,matches,counts};
});
