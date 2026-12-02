(function(root,factory){
 if(typeof module==='object'&&module.exports)module.exports=factory();
 else root.StudioDazaSupervision=factory();
})(typeof globalThis!=='undefined'?globalThis:this,function(){
 'use strict';
 const FRESH_MS=300000,FUTURE_MS=60000;
 const WORKSPACE_STATIONS=[
  {id:'topics',name:'选题抓取'},
  {id:'production',name:'选题制作'},
  {id:'archive',name:'视频归仓'},
  {id:'publish',name:'平台发布'},
  {id:'analysis',name:'数据分析'},
 ];
 const PANORAMA_STATIONS=[
  {id:'input',name:'选题与需求'},
  {id:'dispatch',name:'中央调度'},
  {id:'create',name:'内容生产'},
  {id:'review',name:'质量校验'},
 ];
 const REASON={current:'已读取',expired:'已过期',unavailable:'不可用',not_connected:'未接入',unknown:'未知'};
 const LIST_DEFINITION='制作列表：本次读取到的全部制作记录，包含完成和历史。';
 const CURRENT_DEFINITION='当前制作：只统计工作台分区含 in_progress（production.activity 为 true）的作品。包含等待审核或接续，不表示执行器正在运行。问「现在有多少个在制作」时用这个数。';
 const DWELL_NOTE='升级只表示这条比同屏其它待办停留更久，不是截止日期。业务没有约定小时阈值。';

 function finiteTime(value){const time=typeof value==='string'?Date.parse(value):NaN;return Number.isFinite(time)?time:NaN;}
 function fresh(value,now){const time=finiteTime(value);return Number.isFinite(time)&&time<=now+FUTURE_MS&&now-time<=FRESH_MS;}
 function text(value){return typeof value==='string'?value.trim():'';}
 function sections(work){
  const ws=work?.production_workspace;
  if(Array.isArray(ws?.sections))return ws.sections.filter(item=>typeof item==='string');
  return typeof ws?.section==='string'?[ws.section]:[];
 }
 function href(value){
  if(typeof value!=='string')return null;
  try{const url=new URL(value);return url.protocol==='https:'||url.protocol==='http:'?url.href:null;}catch{return null;}
 }
 function reasonLabel(reason){return REASON[reason]||'未知';}
 function dwellText(ms){
  if(!Number.isFinite(ms)||ms<0)return '停留时长未知';
  const minutes=Math.floor(ms/60000);
  if(minutes<1)return '刚进入当前状态';
  if(minutes<60)return '已停留 '+minutes+' 分钟';
  return '已停留 '+Math.floor(minutes/60)+' 小时';
 }
 function feed(snapshot,kind,now){
  if(!snapshot||snapshot.status!=='ok')return {known:false,reason:'unavailable',observedAt:null,count:null};
  if(!['pipeline','topics','production'].includes(kind))return {known:false,reason:'unknown',observedAt:null,count:null};
  const explicit=kind!=='pipeline'||Object.hasOwn(snapshot,'pipeline_status');
  const stamp=kind==='pipeline'&&!explicit?snapshot.observed_at:snapshot[kind+'_observed_at'];
  const rows=kind==='pipeline'?snapshot.works:snapshot[kind];
  const time=finiteTime(stamp);
  const observedAt=Number.isFinite(time)?stamp:null;
  if(explicit&&snapshot[kind+'_status']==='unavailable')return {known:false,reason:'unavailable',observedAt,count:null};
  if(explicit&&snapshot[kind+'_status']==null)return {known:false,reason:'not_connected',observedAt,count:null};
  const statusOk=!explicit||snapshot[kind+'_status']==='ok';
  if(!statusOk||!Array.isArray(rows))return {known:false,reason:'unavailable',observedAt,count:null};
  if(!fresh(stamp,now))return {known:false,reason:Number.isFinite(time)?'expired':'unavailable',observedAt,count:null};
  return {known:true,reason:'current',observedAt,count:rows.length};
 }
 function scopeValue(state){
  if(!state.known)return {known:false,count:null,label:reasonLabel(state.reason),reason:state.reason};
  return {known:true,count:state.count,label:String(state.count),reason:'current'};
 }
 function scopes(snapshot,now){
  const state=feed(snapshot,'production',now);
  const list={...scopeValue(state),definition:LIST_DEFINITION};
  if(!state.known)return {list,current:{known:false,count:null,label:list.label,reason:state.reason,definition:CURRENT_DEFINITION}};
  const current=snapshot.production.filter(work=>sections(work).includes('in_progress')).length;
  return {list,current:{known:true,count:current,label:String(current),reason:'current',definition:CURRENT_DEFINITION}};
 }
 function sourceItem(kind,name,state,readAt){
  const rank=state.reason==='not_connected'?6:5;
  return {
   id:'source:'+kind,rank,kind:state.reason==='not_connected'?'not_connected':'source',title:name+'数据'+reasonLabel(state.reason),
   station:name,stationId:kind==='production'?'production':kind==='topics'?'topics':null,
   statusLabel:reasonLabel(state.reason),evidenceAt:state.observedAt,readAt:readAt||null,
   owner:state.reason==='not_connected'?'站主':'开发',role:state.reason==='not_connected'?'运营':'开发',
   href:null,dwellMs:null,dwellLabel:'停留时长未知',escalation:'none',workId:null,count:null,
  };
 }
 function itemBase(fields){
  const dwellMs=Number.isFinite(fields.dwellMs)?fields.dwellMs:null;
  return {href:null,workId:null,count:null,dwellMs,dwellLabel:dwellText(dwellMs),escalation:'none',...fields,dwellMs,dwellLabel:dwellText(dwellMs)};
 }
 function classifyProduction(work,now,readAt){
  if(!work||typeof work.id!=='string'||!work.id||!sections(work).includes('in_progress'))return null;
  const ws=work.production_workspace||{};
  const label=text(ws.label)||text(ws.status_label)||'状态未知';
  const review=ws.progress?.owner_review?.state;
  const execution=ws.progress?.execution?.state;
  const preview=ws.progress?.preview?.state;
  const evidenceAt=finiteTime(ws.updated_at)?ws.updated_at:finiteTime(work.updated_at)?work.updated_at:null;
  const dwellMs=evidenceAt==null?null:Math.max(0,now-Date.parse(evidenceAt));
  const due=text(ws.due_at)||text(work.due_at)||text(ws.progress?.execution?.due_at);
  const duePast=Boolean(due)&&finiteTime(due)<=now;
  const blocked=/失败|阻塞|异常|退回|打回/.test(label)||['blocked','failed'].includes(execution);
  let rank=null,kind='waiting',status=label,owner='制作',role='制作';
  if(blocked){rank=1;kind='blocked';status=label==='状态未知'?'已阻塞':label;owner='站主';role='运营';}
  else if(review==='awaiting_owner_review'||/待本人/.test(label)){rank=2;kind='owner';status='待本人确认';owner='站主';role='运营';}
  else if(review==='revision_requested'){rank=2;kind='rework';status='待返工';owner='制作';role='制作';}
  else if(duePast){rank=3;kind='due';status='已到点';owner='站主';role='运营';}
  else if(preview==='approved_pending'||/等待/.test(label)||execution==='waiting'){
   rank=4;kind='waiting';status=label;
   const waitingExecutor=/执行器|领取/.test(label)||execution==='waiting';
   owner=waitingExecutor?'执行（等待领取，不是正在执行）':'制作';
   role=waitingExecutor?'执行':'制作';
  }
  if(rank==null)return null;
  return itemBase({
   id:'production:'+work.id,rank,kind,title:text(work.title)||work.id,station:'选题制作',stationId:'production',
   statusLabel:status,evidenceAt,readAt,owner,role,href:href(work.stage_urls?.production),dwellMs,workId:work.id,
  });
 }
 function classifyPipeline(work,now,readAt){
  if(!work||typeof work.id!=='string'||!work.id)return [];
  const out=[];
  for(const stage of ['archive','publish','analysis']){
   const raw=work.stages?.[stage];
   if(raw?.active!==true)continue;
   const station=WORKSPACE_STATIONS.find(item=>item.id===stage);
   const evidenceAt=finiteTime(raw.updated_at)?raw.updated_at:finiteTime(work.updated_at)?work.updated_at:null;
   const dwellMs=evidenceAt==null?null:Math.max(0,now-Date.parse(evidenceAt));
   const due=text(raw.due_at)||text(work.analysis?.due_at);
   let rank=null,kind='waiting',status=text(raw.reason)||raw.state||'未知',owner='制作',role='制作';
   if(['blocked','failed'].includes(raw.state)){rank=1;kind='blocked';status=raw.state==='failed'?'失败':'已阻塞';owner='站主';role='运营';}
   else if(raw.state==='awaiting_owner'){rank=2;kind='owner';status='待本人确认';owner='站主';role='运营';}
   else if(due&&finiteTime(due)<=now){rank=3;kind='due';status='已到点';owner='站主';role='运营';}
   else if(raw.state==='waiting'){rank=4;kind='waiting';status='等待接续';owner='制作';role='制作';}
   if(rank==null)continue;
   out.push(itemBase({
    id:'pipeline:'+stage+':'+work.id,rank,kind,title:text(work.title)||work.id,station:station.name,stationId:stage,
    statusLabel:status,evidenceAt,readAt,owner,role,href:href(work.stage_urls?.[stage]),dwellMs,workId:work.id,
   }));
  }
  return out;
 }
 function markDwell(items){
  const timed=items.filter(item=>Number.isFinite(item.dwellMs)&&item.rank<=4).map(item=>item.dwellMs).sort((a,b)=>a-b);
  const mid=timed.length>=2?timed[Math.floor((timed.length-1)/2)]:null;
  for(const item of items){
   item.escalation=mid!=null&&Number.isFinite(item.dwellMs)&&item.dwellMs>mid&&item.dwellMs>=2*Math.max(timed[0],1)?'longer':'none';
  }
  return items;
 }
 function dispatchHealth(dispatch,now){
  if(!dispatch)return {state:'pending',count:null,label:'正在读取',observedAt:null};
  const code=dispatch.code||dispatch.body?.code;
  const status=dispatch.status||dispatch.body?.status;
  if(code==='not_configured')return {state:'not_connected',count:null,label:'未接入',observedAt:null};
  if(dispatch.httpStatus===401||dispatch.httpStatus===403||code==='upstream_unauthorized'||code==='upstream_forbidden')return {state:'unavailable',count:null,label:'不可用',observedAt:null};
  if(dispatch.httpStatus===408||code==='upstream_timeout'||code==='timeout')return {state:'unavailable',count:null,label:'超时',observedAt:null};
  if(status==='unavailable'||dispatch.httpStatus>=400)return {state:'unavailable',count:null,label:'不可用',observedAt:null};
  if(status==='unread')return {state:'unknown',count:null,label:'尚未读到',observedAt:null};
  if(status==='ok'){
   const observedAt=dispatch.observed_at||dispatch.body?.observed_at||null;
   if(!fresh(observedAt,now))return {state:'expired',count:null,label:'已过期',observedAt};
   const tasks=dispatch.counts?.tasks??dispatch.body?.counts?.tasks;
   return {state:'current',count:Number.isFinite(tasks)?tasks:null,label:'已接入',observedAt};
  }
  return {state:'unknown',count:null,label:'未知',observedAt:null};
 }
 function panoramaSources(dispatchState){
  return PANORAMA_STATIONS.map(station=>{
   if(station.id!=='dispatch')return {id:station.id,name:station.name,state:'not_connected',count:null,label:'未接入'};
   return {id:station.id,name:station.name,state:dispatchState.state,count:dispatchState.state==='current'?dispatchState.count:null,label:dispatchState.label};
  });
 }
 function dispatchItem(dispatchState,readAt){
  if(dispatchState.state==='current'||dispatchState.state==='pending')return null;
  const rank=dispatchState.state==='not_connected'?6:5;
  return itemBase({
   id:'source:dispatch',rank,kind:dispatchState.state==='not_connected'?'not_connected':'source',title:'中央调度'+dispatchState.label,
   station:'中央调度',stationId:'dispatch',statusLabel:dispatchState.label,evidenceAt:dispatchState.observedAt,readAt,
   owner:'站主',role:'运营',href:null,dwellMs:null,workId:null,count:null,
  });
 }
 function attentionFor(items,mode){
  if(mode==='demo')return null;
  const hit=items.find(item=>item.rank<=2&&WORKSPACE_STATIONS.some(station=>station.id===item.stationId));
  if(!hit)return null;
  return {stationId:hit.stationId,station:hit.station,itemId:hit.id,workId:hit.workId,role:hit.role};
 }
 function blankScopes(label,reason){
  return {
   list:{known:false,count:null,label,reason,definition:LIST_DEFINITION},
   current:{known:false,count:null,label,reason,definition:CURRENT_DEFINITION},
  };
 }
 function assess(input={},now){
  const clock=Number.isFinite(now)?now:Date.parse(input.now||'')||Date.now();
  const mode=input.mode==='demo'?'demo':'live';
  const readAt=input.readAt||null;
  if(mode==='demo'){
   return {
    mode,dataModeLabel:'模拟演示 · 非真实数据',headline:'模拟演示 · 非真实数据',emptyLabel:'模拟演示 · 非真实数据',
    items:[],previewItems:[],total:0,scopes:blankScopes('模拟演示','demo'),
    sources:panoramaSources({state:'not_connected',count:null,label:'未接入'}),
    feeds:{topics:null,production:null,pipeline:null},attention:null,dwellNote:DWELL_NOTE,
   };
  }
  const snapshot=input.snapshot&&typeof input.snapshot==='object'?input.snapshot:null;
  const topics=feed(snapshot,'topics',clock),production=feed(snapshot,'production',clock),pipeline=feed(snapshot,'pipeline',clock);
  const dispatchState=dispatchHealth(input.dispatch,clock);
  const items=[];
  if(!topics.known)items.push(sourceItem('topics','选题',topics,readAt));
  if(!production.known)items.push(sourceItem('production','制作',production,readAt));
  if(!pipeline.known)items.push(sourceItem('pipeline','归仓/发布/分析',pipeline,readAt));
  const dispatchRow=dispatchItem(dispatchState,readAt);if(dispatchRow)items.push(dispatchRow);
  if(production.known)for(const work of snapshot.production){const row=classifyProduction(work,clock,production.observedAt);if(row)items.push(row);}
  if(pipeline.known)for(const work of snapshot.works||[])items.push(...classifyPipeline(work,clock,pipeline.observedAt));
  markDwell(items);
  items.sort((a,b)=>a.rank-b.rank||(b.dwellMs||0)-(a.dwellMs||0)||String(a.id).localeCompare(String(b.id)));
  const workCount=items.filter(item=>item.rank<=4).length;
  return {
   mode,dataModeLabel:'真实只读',headline:workCount?'待处理 '+workCount+' 条':'当前无待处理',
   emptyLabel:'当前无待处理',items,previewItems:items.slice(0,4),total:items.length,
   scopes:scopes(snapshot,clock),sources:panoramaSources(dispatchState),
   feeds:{topics,production,pipeline},attention:attentionFor(items,mode),dwellNote:DWELL_NOTE,
  };
 }
 function productionCountForQuestion(question,view){
  if(typeof question!=='string'||!view?.scopes)return null;
  if(/制作列表|全部制作记录|制作记录一共/.test(question))return view.scopes.list;
  if(/现在有多少|多少个在制作|当前制作|正在制作/.test(question))return view.scopes.current;
  return null;
 }
 function pollPlan(hidden){return hidden?{intervalMs:120000,animate:false}:{intervalMs:30000,animate:true};}
 function shouldApply(requestGeneration,currentGeneration){return requestGeneration===currentGeneration;}
 function countLabel(scope){return scope?.known?String(scope.count):scope?.label||'未知';}
 return {
  assess,feed,scopes,dispatchHealth,productionCountForQuestion,pollPlan,shouldApply,countLabel,dwellText,
  LIST_DEFINITION,CURRENT_DEFINITION,DWELL_NOTE,PANORAMA_STATIONS,WORKSPACE_STATIONS,
 };
});
