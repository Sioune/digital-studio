(function(){
 'use strict';
 if(document.documentElement.dataset.candidate!=='daza-g')return;
 const model=globalThis.StudioDazaSupervision;
 const perfFactory=globalThis.StudioDazaPerf;
 if(!model)return;
 const perf=perfFactory?.createInstrument?perfFactory.createInstrument():null;
 globalThis.StudioDazaPerfInstrument=perf;
 const host=()=>globalThis.StudioDazaPreviewHost;

 const style=document.createElement('style');
 style.textContent=`
.daza-supervision{position:fixed;z-index:34;top:118px;right:14px;width:min(400px,calc(100vw - 28px));max-height:min(42vh,380px);overflow:auto;padding:10px 12px;border:1px solid #8fd8c866;border-radius:14px;background:#062027ee;color:#e7fff8;font:12px/1.45 "Microsoft YaHei",system-ui,sans-serif;box-shadow:0 10px 28px #0018}
.daza-supervision h2{margin:0 0 6px;font-size:13px}
.daza-supervision p{margin:4px 0}
.daza-supervision button,.daza-supervision a{color:#e7fff8}
.daza-supervision button{border:1px solid #6eaaa055;border-radius:999px;background:#12343b;padding:3px 8px;cursor:pointer}
.daza-supervision a{display:inline-block;margin-top:4px}
.daza-sources,.daza-scopes{display:flex;flex-wrap:wrap;gap:4px;margin:6px 0}
.daza-sources span,.daza-scopes strong{border:1px solid #6eaea455;border-radius:999px;padding:2px 7px;background:#0c2c33}
.daza-sources span[data-state="expired"],.daza-sources span[data-state="unavailable"]{border-color:#fb786d;color:#ffd0cb}
.daza-sources span[data-state="not_connected"],.daza-sources span[data-state="unknown"]{border-color:#f7ba60;color:#ffe7bf}
.daza-queue{display:flex;flex-direction:column;gap:6px;margin-top:6px}
.daza-queue article{border:1px solid #6eaea444;border-radius:10px;padding:6px 8px;background:#0b3038}
.daza-queue article[data-rank="1"]{border-color:#fb786d}
.daza-queue article[data-rank="2"]{border-color:#f7ba60}
.daza-queue article button{margin-right:6px}
.daza-duty{display:inline-block;margin-left:6px;padding:0 6px;border-radius:999px;background:#1c4a44;color:#d8fff4}
.daza-detail{margin-top:6px;padding:6px 8px;border-radius:10px;background:#0b3038}
.daza-perf{white-space:pre-wrap;margin:6px 0 0;color:#c9ebe4}
html[data-candidate="daza-g"] [data-work-id].daza-focus-work{outline:3px solid #ffb45a;outline-offset:2px}
`;
 document.head.append(style);

 const panel=document.createElement('section');
 panel.className='daza-supervision';
 panel.dataset.supervision='daza-g';
 panel.setAttribute('aria-label','打杂G 监督');
 document.body.append(panel);

 let latest=null,dispatchState=null,generation=0,timer=0,showAll=false,selectedId='';
 const readAt=()=>new Date().toISOString();

 function render(){
  const view=model.assess({mode:latest?.mode||'live',snapshot:latest?.snapshot||null,dispatch:dispatchState,readAt:latest?.readAt||null});
  panel.replaceChildren();
  const title=document.createElement('h2');
  title.textContent='监督';
  panel.append(title);
  const modeLine=document.createElement('p');
  modeLine.dataset.field='mode';
  modeLine.textContent=view.dataModeLabel;
  panel.append(modeLine);
  const sources=document.createElement('div');
  sources.className='daza-sources';
  const feedLabel={current:'已读取',expired:'已过期',unavailable:'不可用',not_connected:'未接入',unknown:'未知'};
  for(const [name,state] of [['选题',view.feeds.topics],['制作',view.feeds.production],['流程',view.feeds.pipeline]]){
   const chip=document.createElement('span');
   const reason=state?.reason||'unknown';
   chip.dataset.state=reason;
   chip.textContent=name+' '+(feedLabel[reason]||'未知');
   sources.append(chip);
  }
  for(const source of view.sources){
   const chip=document.createElement('span');
   chip.dataset.station=source.id;
   chip.dataset.state=source.state;
   chip.dataset.count=source.count==null?'':String(source.count);
   chip.textContent=source.name+' '+source.label+(source.state==='current'&&source.count!=null?' · 调度任务 '+source.count:'');
   sources.append(chip);
  }
  panel.append(sources);
  const scopes=document.createElement('div');
  scopes.className='daza-scopes';
  const list=document.createElement('strong');
  list.dataset.field='list';
  list.dataset.known=String(view.scopes.list.known);
  list.dataset.count=view.scopes.list.known?String(view.scopes.list.count):'';
  list.textContent='制作列表 '+model.countLabel(view.scopes.list);
  list.title=view.scopes.list.definition;
  const current=document.createElement('strong');
  current.dataset.field='current';
  current.dataset.known=String(view.scopes.current.known);
  current.dataset.count=view.scopes.current.known?String(view.scopes.current.count):'';
  current.textContent='当前制作 '+model.countLabel(view.scopes.current);
  current.title=view.scopes.current.definition;
  scopes.append(list,current);
  panel.append(scopes);
  const definition=document.createElement('p');
  definition.dataset.field='definition';
  definition.textContent=view.scopes.current.definition;
  panel.append(definition);
  const headline=document.createElement('p');
  headline.dataset.field='headline';
  headline.textContent=view.headline;
  panel.append(headline);
  const facing=document.createElement('p');
  facing.dataset.field='facing';
  facing.textContent=view.attention?'人物朝向 '+view.attention.station+' · 值班标记 '+view.attention.role:'人物待机。没有需要过去处理的事项。';
  panel.append(facing);
  const dwell=document.createElement('p');
  dwell.textContent=view.dwellNote;
  panel.append(dwell);
  const queue=document.createElement('div');
  queue.className='daza-queue';
  const rows=showAll?view.items:view.previewItems;
  if(!rows.length){
   const empty=document.createElement('p');
   empty.dataset.field='empty';
   empty.textContent=view.emptyLabel||'当前无待处理';
   queue.append(empty);
  }
  for(const item of rows){
   const card=document.createElement('article');
   card.dataset.itemId=item.id;
   card.dataset.rank=String(item.rank);
   const open=document.createElement('button');
   open.type='button';
   open.textContent=item.title;
   if(typeof item.workId==='string'&&item.workId&&['topics','production','archive','publish','analysis'].includes(item.stationId)){
    open.dataset.workId=item.workId;
    open.dataset.stage=item.stationId;
   }
   open.addEventListener('click',()=>focusItem(item,view));
   card.append(open);
   const duty=document.createElement('span');
   duty.className='daza-duty';
   duty.textContent=item.role;
   card.append(duty);
   const body=document.createElement('p');
   body.textContent=item.station+' · '+item.statusLabel+' · '+item.owner+'处理 · 证据 '+(item.evidenceAt||'未知')+' · 读取 '+(item.readAt||'未知')+' · '+item.dwellLabel+(item.escalation==='longer'?' · 停留较久':'');
   card.append(body);
   queue.append(card);
  }
  panel.append(queue);
  if(view.total>view.previewItems.length){
   const more=document.createElement('button');
   more.type='button';
   more.textContent=showAll?'只看前几条':'其余 '+(view.total-view.previewItems.length)+' 条';
   more.addEventListener('click',()=>{showAll=!showAll;render();});
   panel.append(more);
  }
  if(selectedId){
   const item=view.items.find(row=>row.id===selectedId);
   if(item){
    const detail=document.createElement('div');
    detail.className='daza-detail';
    detail.dataset.field='detail';
    const copy=document.createElement('p');
    copy.textContent=item.title+' · '+item.station+' · '+item.statusLabel+'。工作区画面仍在，这里只是同一条的文字。';
    detail.append(copy);
    if(item.href){const link=document.createElement('a');link.href=item.href;link.target='_blank';link.rel='noopener noreferrer';link.textContent='原站入口';detail.append(link);}
    else{const missing=document.createElement('p');missing.textContent='本次来源没有原站入口。';detail.append(missing);}
    panel.append(detail);
   }
  }
  const tools=document.createElement('p');
  const perfButton=document.createElement('button');
  perfButton.type='button';
  perfButton.dataset.field='perf';
  perfButton.textContent='性能记录';
  perfButton.addEventListener('click',()=>{
   const report=perf?.report?.()||{macMiniMeasured:false,label:'本页仪器读数。不是 M4 Mac mini 实机验收，也不是真实业务测量。'};
   const pre=panel.querySelector('.daza-perf')||document.createElement('pre');
   pre.className='daza-perf';
   pre.dataset.macMini='false';
   pre.textContent=report.label+'\n'+JSON.stringify(report);
   panel.append(pre);
  });
  tools.append(perfButton);
  panel.append(tools);
  applyAttention(view);
  highlight(view.attention?.workId||'');
 }
 function focusItem(item){
  selectedId=item.id;
  const api=host();
  if(item.stationId&&['topics','production','archive','publish','analysis'].includes(item.stationId)){
   api?.openStage?.(item.stationId);
   api?.applyStage?.(item.stationId);
  }else api?.openWorkspace?.();
  render();
 }
 function highlight(workId){
  document.documentElement.dataset.dazaFocus=workId||'';
  for(const node of document.querySelectorAll('.daza-focus-work'))node.classList.remove('daza-focus-work');
  if(!workId)return;
  const station=document.documentElement.dataset.dazaAttentionStation||'';
  if(!['topics','production','archive','publish','analysis'].includes(station))return;
  if(host()?.revealWork?.(station,workId)!==true)return;
  for(const node of document.querySelectorAll('[data-work-id]')){
   if(node.dataset.workId===workId&&node.dataset.stage===station)node.classList.add('daza-focus-work');
  }
 }
 function applyAttention(view){
  const root=document.documentElement;
  const next=view.attention?.stationId||'';
  if(next){root.dataset.dazaAttentionStation=next;root.dataset.dazaAttentionItem=view.attention.itemId||'';}
  else{delete root.dataset.dazaAttentionStation;delete root.dataset.dazaAttentionItem;}
  const room=host()?.room;
  if(!room)return;
  if(next)room.dataset.dazaAttentionStation=next;
  else delete room.dataset.dazaAttentionStation;
 }
 async function readDispatch(requestGeneration){
  try{
   const response=await fetch('/api/studio/dispatch/status',{method:'GET',credentials:'same-origin',cache:'no-store',headers:{Accept:'application/json'}});
   let body=null;try{body=await response.json();}catch{}
   if(!model.shouldApply(requestGeneration,generation))return;
   dispatchState={httpStatus:response.status,...(body&&typeof body==='object'?body:{})};
  }catch{
   if(!model.shouldApply(requestGeneration,generation))return;
   dispatchState={httpStatus:0,status:'unavailable',code:'upstream_network'};
  }
  render();
 }
 function schedule(){
  clearTimeout(timer);
  const plan=model.pollPlan(document.hidden);
  perf?.setVisibility(document.hidden);
  const room=host()?.room;
  if(room)room.dataset.dazaAnimate=plan.animate?'running':'paused';
  const requestGeneration=++generation;
  timer=setTimeout(schedule,plan.intervalMs);
  if(!document.hidden)readDispatch(requestGeneration);
 }
 function supervisionItem(workId,stationId){
  if(!latest||!workId)return null;
  const view=model.assess({mode:latest.mode,snapshot:latest.snapshot,dispatch:dispatchState,readAt:latest.readAt});
  return view.items.find(row=>row.workId===workId&&row.stationId===stationId)||null;
 }
 document.addEventListener('click',event=>{
  const node=event.target instanceof Element?event.target.closest('[data-work-id]'):null;
  if(!node)return;
  const stationId=node.dataset.stage||'',workId=node.dataset.workId||'';
  const stations=['topics','production','archive','publish','analysis'];
  const api=host();
  if(!workId||!stations.includes(stationId)){
   if(node.closest('.daza-supervision')&&stationId&&!stations.includes(stationId))api?.say?.('这条没有选题、制作、归仓、发布或分析工位，所以不过去，也不编一个地点。');
   return;
  }
  const described=api?.describeWork?.(workId,stationId)||null;
  const item=supervisionItem(workId,stationId);
  if(!described&&!item){api?.say?.('这条没有可核对的工位记录，所以不过去，也不编一个状态。');return;}
  const current=described?.feed==='current';
  const brief=globalThis.StudioDazaCardBrief?.compose({
   stationId,
   title:described?.title||item?.title||'',
   status:current?(described.status||item?.statusLabel||''):described?'':(item?.statusLabel||''),
   reason:current?(described.reason||''):'',
   feed:described?.feed||(item?'current':'unknown'),
   rankLabel:item?.statusLabel||'',
  });
  if(brief)api?.presentWork?.(brief.stationId,brief.text);
 },true);
 document.addEventListener('daza-live-snapshot',event=>{
  latest={mode:event.detail?.mode==='demo'?'demo':'live',snapshot:event.detail?.snapshot||null,readAt:readAt()};
  render();
 });
 document.addEventListener('visibilitychange',()=>{generation++;perf?.setVisibility(document.hidden);schedule();});
 new MutationObserver(()=>highlight(document.documentElement.dataset.dazaFocus||'')).observe(document.body,{childList:true,subtree:true});
 render();
 schedule();
})();
