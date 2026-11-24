(function(root,factory){if(typeof module==='object'&&module.exports)module.exports=factory();else root.StudioProductionDetail=factory()})(typeof globalThis!=='undefined'?globalThis:this,function(){
 'use strict';
 const labels={cover_3x4:'竖版封面',cover_4x3:'横版封面',promotion:'宣发材料',first_comment:'平台首评',first_comments:'平台首评',platform_first_comments:'分平台首评',video_final:'正式成片',video_draft:'预览片',voice_audio:'口播音频'};
 const nodeLabels={source:'来源核验',script:'口播稿',cover:'封面',video:'视频',promotion:'宣发',delivery:'交付'};
 const nodeStates={not_started:'未记录',unknown:'未知',waiting:'等待',in_progress:'进行中',awaiting_owner:'待本人审核',rework:'返工',blocked:'阻塞',failed:'失败',paused:'暂停',partial:'部分完成',done:'已记录',cancelled:'已取消',not_applicable:'不适用'};
 const phaseLabels={research:'来源调研',script_shotlist:'稿件与分镜',edit_compose:'视频剪辑合成',voice_swap:'换声制作',covers_promo:'封面与宣发',package_ready:'包装产物准备'};
 const eventLabels={started:'已开始',progress:'处理中',done:'已完成',blocked:'受阻',failed:'失败'};
 const previewStages={normal_review:'普通版预览',voice_review:'换声版预览'};
 const validDate=x=>typeof x==='string'&&Number.isFinite(Date.parse(x));
 const text=x=>typeof x==='string'&&x.trim()?x:null;
 const revision=x=>Number.isSafeInteger(x)&&x>=0?x:null;
 const format=x=>validDate(x)?new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(new Date(x))+' 北京时间':'未记录';
 const badge=(key,name,shortName,label,shortLabel,visual,mark,note)=>({key,name,short_name:shortName,label,short_label:shortLabel,visual,mark,note});
 function project(work,{now=Date.now(),maxAgeMs=300000,sourceAvailable=true}={}){
  const d=work?.production_detail,observed=validDate(d?.observed_at)?Date.parse(d.observed_at):NaN;
  let availability='ok';
  if(sourceAvailable===false)availability='unavailable';
  else if(!d||d.kind!=='production_facts'||typeof work?.id!=='string'||d.work_id!==work.id||!Number.isFinite(observed))availability='unknown';
  else if(observed>now+60000||now-observed>maxAgeMs)availability='expired';
  else if(validDate(work.production_workspace?.updated_at)&&Date.parse(work.production_workspace.updated_at)>observed)availability='needs_refresh';
  const result={fresh:availability==='ok',availability,observed_at:validDate(d?.observed_at)?d.observed_at:null,workspace_updated_at:validDate(work?.production_workspace?.updated_at)?work.production_workspace.updated_at:null,revision:revision(d?.revision),badges:[],missing_known:false,missing:[],preview:null,draft:null,formal:null,packaging:null,nodes:null,execution:null};
  if(!result.fresh){const label=availability==='needs_refresh'?'待刷新':'未知',note=availability==='needs_refresh'?'工作台在节点读取后有更新；节点待刷新。':availability==='expired'?'节点来源已过期；等待新的读取。':availability==='unavailable'?'节点来源当前不可用。':'尚未取得这条任务的节点记录。';result.badges=[badge('preview','预览决定','预',label,label,'unknown',availability==='needs_refresh'?'↻':'?',note),badge('formal','成片产物','片',label,label,'unknown',availability==='needs_refresh'?'↻':'?',note),badge('packaging','包装终审','包',label,label,'unknown',availability==='needs_refresh'?'↻':'?',note)];return result}

  if(d.nodes_status==='known'&&Array.isArray(d.nodes)){
   const seen=new Set();
   result.nodes=d.nodes.filter(n=>n&&Object.hasOwn(nodeLabels,n.node)&&Object.hasOwn(nodeStates,n.state)&&!seen.has(n.node)&&seen.add(n.node)).map(n=>({
    node:n.node,label:nodeLabels[n.node],state:n.state,raw_status:text(n.raw_status),
    status_label:n.state==='done'&&n.raw_status==='approved'?'已批准':nodeStates[n.state],updated_at:validDate(n.updated_at)?n.updated_at:null
   }));
  }
  const execution=d.execution;
  if(execution?.status==='known'&&Array.isArray(execution.events)){
   const event=execution.events.filter(e=>e&&validDate(e.received_at||e.occurred_at)&&Date.parse(e.received_at||e.occurred_at)<=observed+60000).sort((a,b)=>Date.parse(b.received_at||b.occurred_at)-Date.parse(a.received_at||a.occurred_at))[0];
   if(event)result.execution={phase:text(event.phase),phase_label:Object.hasOwn(phaseLabels,event.phase)?phaseLabels[event.phase]:'阶段待识别',status:text(event.status),status_label:Object.hasOwn(eventLabels,event.status)?eventLabels[event.status]:'状态待识别',active:typeof execution.active==='boolean'?execution.active:null,at:event.received_at||event.occurred_at};
  }
  const p=d.preview||{},knownPreview=p.status==='known',decision=text(p.owner_decision),decisionDate=validDate(p.decided_at)?p.decided_at:null;
  const previewProjected=p.stage==='voice_review'&&p.projection_state==='projected'&&Boolean(decisionDate)&&Date.parse(decisionDate)<=observed+60000;
  let previewBadge=badge('preview','预览决定','预','未知','未知','unknown','?','本人预览决定尚未取得。');
  if(knownPreview&&decision==='approve')previewBadge=previewProjected?badge('preview','预览决定','预','本人通过','通过','done','✓','本人对预览的通过决定；不代表正式成片或包装终审通过。'):badge('preview','预览决定','预','已记录预览通过','通过记录','unknown','✓','已有本人预览通过记录；阶段、投影或时间尚不足以确认当前预览关系。');
  else if(knownPreview&&['reject','rework'].includes(decision))previewBadge=previewProjected?badge('preview','预览决定','预','本人退回','退回','blocked','↺','本人对预览的退回决定。'):badge('preview','预览决定','预','已记录预览退回','退回记录','unknown','↺','已有预览退回记录；当前预览关系尚待核对。');
  else if(knownPreview&&['pending','awaiting_owner'].includes(decision))previewBadge=badge('preview','预览决定','预','待本人决定','待本人','review','•','来源明确记录预览仍待本人决定。');
  else if(knownPreview&&decision===null)previewBadge=badge('preview','预览决定','预','决定未记录','未记录','unknown','○','来源对象存在，尚未记录本人预览决定。');
  result.preview={status:knownPreview?'known':'unknown',stage:text(p.stage),stage_label:Object.hasOwn(previewStages,p.stage)?previewStages[p.stage]:null,projection_state:text(p.projection_state),owner_decision:decision,decided_at:decisionDate};

  const items=d.deliverables?.status==='known'&&Array.isArray(d.deliverables.items)?d.deliverables.items:null,finals=(items||[]).filter(x=>x?.kind==='video_final'),verified=finals.filter(x=>x.state==='verified'),matching=verified.filter(x=>result.revision!==null&&revision(x.bound_revision)===result.revision),unbound=verified.filter(x=>revision(x.bound_revision)===null);
  const drafts=(items||[]).filter(x=>x?.kind==='video_draft'&&x.state==='verified');
  if(drafts.length){const current=drafts.some(x=>result.revision!==null&&revision(x.bound_revision)===result.revision),unboundDraft=drafts.some(x=>revision(x.bound_revision)===null)||result.revision===null;
   result.draft=current?badge('draft','预览片记录','样','本版有预览片','本版有样','done','▣','已记录与当前生产版次对应的预览片；不代表正式成片或本人审核通过。'):unboundDraft?badge('draft','预览片记录','样','有预览片记录·版本待核','有样·版待核','unknown','▣','已记录预览片；未标明对应版次，不能认定属于当前版本。'):badge('draft','预览片记录','样','旧版预览片记录','旧版有样','unknown','▣','预览片属于其他生产版次，当前版本尚待核对。');
   const digest=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x)?x:null,reviewHash=digest(p.artifact_sha256);
   result.draft.same_preview_file=Boolean(knownPreview&&['approve','reject','rework'].includes(decision)&&decisionDate&&Date.parse(decisionDate)<=observed+60000&&reviewHash&&drafts.some(x=>digest(x.sha256)===reviewHash));
   if(result.draft.same_preview_file)result.draft.note+=' 预览审核记录与一条预览片记录指向同一文件；不据此推断当前版次。';}
  let formalBadge=badge('formal','成片产物','片','未知','未知','unknown','?','来源未提供完整正式成片产物记录。');
  if(matching.length)formalBadge=badge('formal','成片产物','片','本版已提供','本版有片','done','▣','来源已有与当前生产版次匹配的正式成片产物；不代表本人审阅批准。');
  else if(unbound.length||verified.length&&result.revision===null)formalBadge=badge('formal','成片产物','片','有成片记录','有片·版待核','unknown','▣','来源已有正式成片记录；版本未注明，不能认作当前版本已提供。');
  else if(verified.length)formalBadge=badge('formal','成片产物','片','旧版成片记录','旧版有片','unknown','▣','正式成片属于其它生产版次，当前版是否已有产物尚待核对。');
  else if(items&&finals.length===0)formalBadge=badge('formal','成片产物','片','未提供成片','未提供','neutral','○','本次已知产物集合中尚无 video_final；预览片和口播音频不作正式成片。');
  else if(finals.length)formalBadge=badge('formal','成片产物','片','成片记录待核','记录待核','unknown','?','来源有正式成片条目，但尚无 verified 产物存在记录。');
  result.formal={status:items?'known':'unknown',matching_count:matching.length,verified_count:verified.length,unbound_count:unbound.length,items:finals.map(x=>({kind:x.kind,state:text(x.state)||'unknown',bound_revision:revision(x.bound_revision),verified_at:validDate(x.verified_at)?x.verified_at:null}))};

  const pack=d.packaging||{},knownPack=pack.status==='known',relation=['current_package','different_package'].includes(pack.version_relation)?pack.version_relation:'unknown';
  result.missing_known=knownPack&&pack.missing_kinds_status==='known'&&Array.isArray(pack.missing_kinds);
  result.missing=result.missing_known?[...new Set(pack.missing_kinds.filter(x=>typeof x==='string'&&x))].map(kind=>({kind,label:labels[kind]||kind})):[];
  let packagingBadge=badge('packaging','包装终审','包','未知','未知','unknown','?','包装终审记录尚未取得。');
  const approved=pack.state==='approved',rejected=['rejected','failed','rework','blocked'].includes(pack.state)||['reject','rework'].includes(pack.owner_decision);
  if(knownPack&&relation==='different_package')packagingBadge=badge('packaging','包装终审','包',approved?'旧包装已通过':'旧包装记录',approved?'旧包通过':'旧包记录','unknown','◷','此终审对应其它包装哈希，不能作为当前包装的审阅结论。');
  else if(knownPack&&relation==='unknown'&&approved)packagingBadge=badge('packaging','包装终审','包','通过记录·版本待核','通过·版待核','unknown','✓','包装与当前包的哈希关系未知；保留通过记录，等待当前版本关联。');
  else if(knownPack&&approved)packagingBadge=badge('packaging','包装终审','包',pack.owner_decision==='approve'?'本人通过':'终审已通过','通过','done','✓','来源终审已通过，且包装哈希与当前包匹配。');
  else if(knownPack&&rejected)packagingBadge=badge('packaging','包装终审','包','需要返工','返工','blocked','↺','来源包装终审记录需要返工。'+(relation==='unknown'?'包装版本关系尚未关联。':''));
  else if(knownPack&&result.missing_known&&result.missing.length)packagingBadge=badge('packaging','包装终审','包','缺 '+result.missing.length+' 项','缺 '+result.missing.length,'review','!','来源明确列出的当前节点包装缺项。'+(relation==='unknown'?'包装版本关系尚未关联；尚未形成当前包通过结论。':''));
  else if(knownPack&&['awaiting_owner','pending','in_review'].includes(pack.state))packagingBadge=badge('packaging','包装终审','包','待本人终审','待本人','review','•','来源记录仍待本人终审。'+(relation==='unknown'?'包装版本关系尚未关联。':''));
  else if(knownPack&&relation==='unknown')packagingBadge=badge('packaging','包装终审','包','包装版本待核','版本待核','unknown','?','包装与当前包的哈希关系未知；等待当前版本关联。');
  else if(knownPack)packagingBadge=badge('packaging','包装终审','包','终审状态待核','状态待核','unknown','?','已取得包装记录，当前终审结论尚未明确。');
  result.packaging={status:knownPack?'known':'unknown',state:text(pack.state)||'unknown',owner_decision:text(pack.owner_decision),decided_at:validDate(pack.decided_at)?pack.decided_at:null,version_relation:relation,reason:text(pack.reason)};
  result.badges=[previewBadge,formalBadge,packagingBadge];return result;
 }
 const popupDocuments=new WeakSet();
 function installPopupPositioning(doc){
  if(popupDocuments.has(doc)||!doc.defaultView)return;popupDocuments.add(doc);const win=doc.defaultView;let active=null,leaveTimer=null;
  const hostFor=target=>{const host=target?.closest?.('.picture-item,a,button');return host&&!host.closest('.zone-monitor')&&host.querySelector('.production-detail-popup')?host:null};
  function clear(){if(leaveTimer){win.clearTimeout(leaveTimer);leaveTimer=null}if(!active)return;for(const key of ['position','display','left','right','top','bottom','width','maxWidth','minWidth','maxHeight','overflow'])active.popup.style[key]='';active=null}
  function place(){
   if(!active)return;if(!active.host.isConnected){clear();return}
   const {popup,host}=active,margin=12,gap=8,width=doc.documentElement.clientWidth,height=doc.documentElement.clientHeight;
   popup.style.display='block';const measured=popup.getBoundingClientRect();
   Object.assign(popup.style,{position:'fixed',left:'0px',right:'auto',top:'0px',bottom:'auto',width:Math.min(measured.width||280,Math.max(1,width-margin*2))+'px',maxWidth:Math.max(1,width-margin*2)+'px',minWidth:Math.min(230,Math.max(1,width-margin*2))+'px',maxHeight:Math.max(1,height-margin*2)+'px',overflow:'auto'});
   const bounds=popup.getBoundingClientRect(),anchor=host.getBoundingClientRect(),left=Math.max(margin,Math.min(anchor.left,width-bounds.width-margin));
   let top=anchor.top-bounds.height-gap;if(top<margin)top=anchor.bottom+gap;top=Math.max(margin,Math.min(top,height-bounds.height-margin));
   popup.style.left=left+'px';popup.style.top=top+'px';
  }
  function show(host){if(!host)return;if(active?.host!==host){clear();active={host,popup:host.querySelector('.production-detail-popup')}}place()}
  doc.addEventListener('pointerover',event=>{const host=hostFor(event.target);if(host){if(leaveTimer){win.clearTimeout(leaveTimer);leaveTimer=null}if(active?.host!==host)show(host)}},true);
  doc.addEventListener('pointerout',event=>{if(active&&!active.host.contains(event.relatedTarget)&&!active.host.matches(':focus-visible')){if(leaveTimer)win.clearTimeout(leaveTimer);leaveTimer=win.setTimeout(()=>{leaveTimer=null;if(active&&!active.host.matches(':hover,:focus-visible'))clear()},250)}},true);
  doc.addEventListener('focusin',event=>{const host=hostFor(event.target);if(host)show(host);else clear()},true);
  doc.addEventListener('focusout',event=>{if(active&&!active.host.contains(event.relatedTarget)&&!active.host.matches(':hover'))clear()},true);
  win.addEventListener('resize',place,{passive:true});doc.addEventListener('scroll',place,{capture:true,passive:true});
 }
 let serial=0;
 function render(work,options={}){
  const doc=options.document||(typeof document!=='undefined'?document:null);if(!doc)throw new TypeError('A document is required to render production detail');
  installPopupPositioning(doc);const view=project(work,options),el=(tag,cls,value)=>{const node=doc.createElement(tag);if(cls)node.className=cls;if(value!==undefined)node.textContent=value;return node},root=el('span','production-detail');root.dataset.density=options.density==='full'?'full':'compact';root.dataset.availability=view.availability;root.setAttribute('role','group');root.setAttribute('aria-label','独立制作记录');
  const strip=el('span','production-detail-badges');if(view.draft)root.dataset.hasDraft='true';for(const fact of view.badges){const cell=el('span','production-detail-badge '+fact.visual);const draft=fact.key==='preview'?view.draft:null;cell.dataset.fact=fact.key;cell.title=fact.name+'：'+fact.label+'。'+fact.note+(draft?' '+draft.name+'：'+draft.label+'。'+draft.note:'');cell.setAttribute('aria-label',cell.title);cell.append(el('i','production-detail-mark',fact.mark),el('span','production-detail-short-name',draft?'预·样':fact.short_name),el('span','production-detail-name',draft?'预览决定·有样':fact.name),el('strong','production-detail-value',fact.label));strip.append(cell)}root.append(strip);
  const popup=el('span','production-detail-popup');popup.id='production-detail-'+(++serial);popup.setAttribute('role','tooltip');root.setAttribute('aria-describedby',popup.id);
  popup.addEventListener('click',event=>{event.preventDefault();event.stopPropagation()});
  if(options.sourceAvailable!==false){const progress=work?.production_workspace?.progress;for(const [key,name] of [['owner_review','本人审核'],['execution','制作进度'],['clone','自动换声'],['preview','预览审核']]){const p=progress?.[key];if(!p||['unknown','not_applicable','historical'].includes(p.state)||!text(p.label)||(['execution','clone'].includes(key)&&p.binding_state!=='current'))continue;const line=el('span','production-detail-line');line.append(el('b','',name),el('span','',p.label));popup.append(line);if(key==='clone'&&text(p.waiting_label))popup.append(el('span','production-detail-time',p.waiting_label));if(key==='clone'&&text(p.retry_label))popup.append(el('span','production-detail-time',p.retry_label))}}
  if(!view.fresh)popup.append(el('span','production-detail-note',view.badges[0].note));
  else{
   if(view.execution){const e=view.execution,receipt=el('span','production-receipt');receipt.append(el('b','','最近执行回执'),el('strong','',e.phase_label+' · '+e.status_label),el('small','',format(e.at)),el('small','',e.active===true?'执行器当前有活动':e.active===false?'历史回执 · 当前执行器无活动':'当前活动状态未知'));popup.append(receipt)}
   for(const fact of [...view.badges,...view.draft?[view.draft]:[]]){const line=el('span','production-detail-line');line.append(el('b','',fact.name),el('span','',fact.label));popup.append(line)}
   if(view.preview?.stage_label){const line=el('span','production-detail-line');line.append(el('b','','预览阶段'),el('span','',view.preview.stage_label));popup.append(line)}
   popup.append(el('span','production-detail-note','预览本人决定、正式成片存在记录、包装终审分别成立。'));
   const missing=el('span','production-detail-missing');missing.append(el('b','','包装缺项'));
   if(!view.missing_known)missing.append(el('span','production-detail-unknown','缺项明细未知'));
   else if(!view.missing.length)missing.append(el('span','production-detail-empty','来源明确无缺项'));
   else for(const item of view.missing){const slot=el('span','production-detail-slot');slot.dataset.kind=item.kind;slot.title=item.kind;slot.append(el('i','','○'),el('span','',item.label));missing.append(slot)}popup.append(missing);
   if(view.packaging?.version_relation==='different_package')popup.append(el('span','production-detail-note warning','上述包装审阅属于其它包，不能替代当前版本。'));
   else if(view.packaging?.version_relation==='unknown')popup.append(el('span','production-detail-note','包装与当前版本关系未知。'));
   popup.append(el('span','production-detail-time','预览决定：'+format(view.preview?.decided_at)),el('span','production-detail-time','包装决定：'+format(view.packaging?.decided_at)),el('span','production-detail-time',view.revision===null?'生产版次：未注明':'生产版次：r'+view.revision));
   if(view.formal?.unbound_count)popup.append(el('span','production-detail-time','正式成片：存在记录，版本未注明'));
  }
  popup.append(el('span','production-detail-time','节点读取：'+format(view.observed_at)));if(view.workspace_updated_at)popup.append(el('span','production-detail-time','工作台更新：'+format(view.workspace_updated_at)));root.append(popup);return root;
 }
 const css=`
.production-detail{position:relative;display:block;min-width:0;color:#c6d9ce;font-family:inherit}.production-detail-badges{display:flex;align-items:center;gap:4px}.production-detail-badge{display:inline-flex;align-items:center;gap:3px;min-width:0;line-height:1.1;color:#91aaa5}.production-detail-badge.done{color:#a0d9b6}.production-detail-badge.review{color:#e4c080}.production-detail-badge.blocked{color:#e8a291}.production-detail-badge.neutral{color:#b4c9bd}.production-detail-mark{display:grid;place-items:center;flex:none;width:12px;height:12px;font-size:8px;font-style:normal;line-height:1;border:1px solid currentColor;border-radius:50%;background:#062d30dd}.production-detail-short-name{font-size:8px}.production-detail-name,.production-detail-value{display:none}.production-detail-popup{display:none;position:absolute;z-index:8;bottom:calc(100% + 8px);left:0;width:max-content;max-width:min(340px,80vw);min-width:230px;padding:14px;background:#082b30fa;border:1px solid #729c8777;box-shadow:0 10px 24px #00171c99;border-radius:6px;text-align:left;pointer-events:none;font-size:11px;line-height:1.6;color:#b8cfc1}.production-detail:hover .production-detail-popup,.production-detail:focus-within .production-detail-popup,.picture-item:hover .production-detail-popup,.picture-item:focus-visible .production-detail-popup{display:block}.production-detail-line{display:flex;justify-content:space-between;gap:15px;margin:2px 0}.production-detail-line b{font-weight:500;color:#88aa97}.production-detail-note{display:block;margin:7px 0;color:#91b5a3;font-size:10px}.production-detail-note.warning{color:#d1b885}.production-detail-missing{display:flex;flex-wrap:wrap;gap:5px;margin:10px 0}.production-detail-missing>b{width:100%;font-size:10px;font-weight:500;color:#9bbcaa}.production-detail-slot{display:flex;align-items:center;gap:5px;padding:3px 6px;background:#263d2e;color:#dbc38d;font-size:10px}.production-detail-slot i{font-style:normal}.production-detail-unknown,.production-detail-empty{font-size:10px;color:#99b4a4}.production-detail-time{display:block;margin-top:3px;color:#7f9f8e;font-size:9px}.production-detail[data-density=full] .production-detail-badges,.focus-screen .production-detail-badges{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px}.production-detail[data-density=full] .production-detail-badge,.focus-screen .production-detail-badge{display:grid;grid-template-columns:21px minmax(0,1fr);gap:3px 6px}.production-detail[data-density=full] .production-detail-short-name,.focus-screen .production-detail-short-name{display:none}.production-detail[data-density=full] .production-detail-name,.focus-screen .production-detail-name{display:block;font-size:10px;font-weight:400;line-height:1.2;color:#9ab4a5}.production-detail[data-density=full] .production-detail-value,.focus-screen .production-detail-value{display:block;grid-column:2;font-size:12px;font-weight:500;line-height:1.35}.production-detail[data-density=full] .production-detail-mark,.focus-screen .production-detail-mark{grid-row:1/3;width:18px;height:18px;font-size:11px}.production-detail[data-density=full] .production-detail-popup,.focus-screen .production-detail-popup{bottom:calc(100% + 12px)}
 .production-receipt{display:grid;gap:3px;margin:0 0 10px;padding:9px 10px;border-left:2px solid #85d9b5;background:#14443faa}.production-receipt b{font-size:10px;font-weight:500;color:#a5cbbc}.production-receipt strong{font-size:13px;font-weight:600;color:#e0f6e9}.production-receipt small{font-size:10px;color:#b4d2c1;line-height:1.4}.production-detail-popup{pointer-events:auto;overscroll-behavior:contain}
`;
 return {project,render,css};
});
