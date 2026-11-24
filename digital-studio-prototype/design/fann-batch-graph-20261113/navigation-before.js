(function(root,factory){if(typeof module==='object'&&module.exports)module.exports=factory(require('./workflow-filters.js'));else root.StudioNavigation=factory(root.StudioWorkflowFilters)})(typeof globalThis!=='undefined'?globalThis:this,function(Filters){
 'use strict';
 const namespace='studio_view_v1',stages=['topics','production','archive','publish','analysis'],surfaces=['panorama','room','screen','detail','platforms','list'];
 const id=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{1,160}$/.test(v)?v:null,key=v=>typeof v==='string'&&/^(work|topic):[A-Za-z0-9_-]{1,160}$/.test(v)?v:null;
 const text=v=>typeof v==='string'?v.slice(0,200):'',number=(v,fallback=0)=>Number.isFinite(v)?Math.max(0,Math.min(1e8,v)):fallback;
 const scope=v=>['auto','current','completed','all'].includes(v)?v:'auto';
 function selection(value){if(!value||!Array.isArray(value.keys))return null;const origin=key(value.traceOrigin),stage=stages.includes(value.stage)?value.stage:null;return {kind:value.kind==='related'?'related':'changes',keys:origin?[]:[...new Set(value.keys.filter(v=>key(v)))],...(origin&&stage?{traceOrigin:origin,stage}:{})}}
 function previous(value){if(!value||!stages.includes(value.stage))return null;return {stage:value.stage,scope:scope(value.scope),status:Filters.has(value.stage,value.status)?value.status:'all',query:text(value.query),limit:Math.max(24,Math.min(20000,number(value.limit,24))),changeSelection:selection(value.changeSelection),scrollTop:number(value.scrollTop),focusedKey:key(value.focusedKey)}}
 function detailReturn(value){return value&&stages.includes(value.stage)?{stage:value.stage,fromFocus:value.fromFocus===true,workId:id(value.workId),scrollTop:number(value.scrollTop),boardScroll:number(value.boardScroll),frameScroll:number(value.frameScroll)}:null}
 function normalize(value){
  if(!value||value.version!==1||!surfaces.includes(value.surface))return null;const stage=stages.includes(value.stage)?value.stage:'topics',surface=value.surface;
  if(['detail','platforms'].includes(surface)&&!id(value.selected_id))return null;
  const focus=value.focus&&typeof value.focus==='object'?{type:text(value.focus.type),id:id(value.focus.id),stage:stages.includes(value.focus.stage)?value.focus.stage:null,key:key(value.focus.key),value:text(value.focus.value)}:null;
  return {version:1,surface,stage,selected_id:['detail','platforms'].includes(surface)?value.selected_id:null,scope:scope(value.scope),status:Filters.has(stage,value.status)?value.status:'all',query:text(value.query),limit:Math.max(24,Math.min(20000,number(value.limit,24))),located_key:key(value.located_key),selection:selection(value.selection),locate_return:previous(value.locate_return),detail_return:detailReturn(value.detail_return),detail_from_focus:value.detail_from_focus===true,list_query:text(value.list_query),list_filter:['all','running','review','blocked','done','unknown'].includes(value.list_filter)?value.list_filter:'all',list_limit:Math.max(30,Math.min(20000,number(value.list_limit,30))),viewport:{focus:number(value.viewport?.focus),board:number(value.viewport?.board),frame:number(value.viewport?.frame),page:number(value.viewport?.page)},focus,anchors:Object.fromEntries(stages.map(s=>[s,(Array.isArray(value.anchors?.[s])?value.anchors[s]:[]).map(id).filter(Boolean).slice(0,2)]))};
 }
 function routeKey(value){const n=normalize(value);if(!n)return null;if(['panorama','room'].includes(n.surface))return n.surface;return JSON.stringify([n.surface,n.stage,n.selected_id,n.selection?.traceOrigin||n.located_key,n.selection?.traceOrigin?null:n.selection?.keys||null])}
 function read(state){return normalize(state?.[namespace])}
 function write(history,value,push=false){const next=normalize(value);if(!next)return false;try{history[push?'pushState':'replaceState']({...((history.state&&typeof history.state==='object')?history.state:{}),[namespace]:next},'');return true}catch{return false}}
 return {normalize,routeKey,read,write};
});
