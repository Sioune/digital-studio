(function(root,factory){if(typeof module==='object'&&module.exports)module.exports=factory();else root.ProductionCardCandidate=factory()})(typeof globalThis!=='undefined'?globalThis:this,function(){
 'use strict';
 const previewStates={approved:['done','本人通过','✓'],awaiting_owner:['review','待本人','•'],rejected:['blocked','本人退回','↺'],none:['neutral','尚无预览','○'],unknown:['unknown','未知','?']};
 const formalStates={present:['done','已有产物','▣'],missing:['neutral','尚无产物','○'],unknown:['unknown','未知','?']};
 function project(input){
  const preview=input.preview?.known===true&&Object.hasOwn(previewStates,input.preview.decision)?input.preview.decision:'unknown';
  const formal=input.formal?.known===true&&Object.hasOwn(formalStates,input.formal.state)?input.formal.state:'unknown';
  const packagingKnown=input.packaging?.known===true,missing=packagingKnown&&Array.isArray(input.packaging.missing)?input.packaging.missing.filter(x=>x&&typeof x.label==='string'&&x.label):[];
  let pack=['unknown','未知','?'];
  if(packagingKnown&&input.packaging.review==='awaiting_owner')pack=['review','待本人','•'];
  else if(packagingKnown&&input.packaging.review==='rejected')pack=['blocked','需返工','↺'];
  else if(packagingKnown&&input.packaging.completeness==='incomplete'&&missing.length)pack=['review','缺 '+missing.length,'!'];
  else if(packagingKnown&&input.packaging.completeness==='complete')pack=['done',input.packaging.review==='approved'?'已通过':'已齐全','✓'];
  const target=typeof input.task_url==='string'?input.task_url:null;
  return {...input,target,missing,previewState:preview,formalState:formal,packagingKnown,
   facts:[{id:'preview',name:'预览',value:previewStates[preview][1],visual:previewStates[preview][0],mark:previewStates[preview][2]},
    {id:'formal',name:'成片',value:formalStates[formal][1],visual:formalStates[formal][0],mark:formalStates[formal][2]},
    {id:'packaging',name:'包装',value:pack[1],visual:pack[0],mark:pack[2]}]};
 }
 function render(input,doc=document){
  const view=project(input),el=(tag,cls,text)=>{const n=doc.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=text;return n},card=el('article','pc-card');card.dataset.workId=view.id;
  const hero=el(view.target?'a':'div','pc-hero');if(view.target){hero.href=view.target;hero.target='_blank';hero.rel='noopener noreferrer';hero.setAttribute('aria-label','打开原站制作任务：'+view.title)}
  const unknownArt=()=>{hero.classList.add('pc-no-image');const art=el('div','pc-empty-art');art.innerHTML='<svg viewBox="0 0 100 100" aria-hidden="true"><path d="M27 16H60L76 32V84H27Z M60 16V33H76 M39 47H63 M39 58H58"/><circle cx="62" cy="76" r="15"/><text x="62" y="82" text-anchor="middle">?</text></svg>';art.append(el('span','','尚无可用画面'));hero.prepend(art)};
  if(view.image){const image=el('img','pc-image');image.src=view.image;image.alt='';image.onerror=()=>{image.remove();unknownArt()};hero.append(image)}else unknownArt();
  const top=el('div','pc-top');top.append(el('span','pc-main-badge',view.workspace_badge||'工作台状态未知'),el('span','pc-open-mark','↗'));hero.append(top);
  const name=el('div','pc-name');name.append(el('small','','怎么用好 AI'),el('h2','',view.title));hero.append(name);card.append(hero);
  const lower=el('div','pc-lower'),facts=el('div','pc-facts');
  for(const fact of view.facts){const cell=el('div','pc-fact '+fact.visual);cell.dataset.fact=fact.id;cell.append(el('i','pc-fact-icon',fact.mark),el('small','',fact.name),el('strong','',fact.value));facts.append(cell)}lower.append(facts);
  const details=el('details','pc-details'),summary=el('summary','');summary.append(el('span','',view.packagingKnown&&view.missing.length?'包装缺项':'节点记录'),el('span','pc-detail-mark','＋'));details.append(summary);
  const body=el('div','pc-detail-body');
  if(view.packagingKnown&&view.missing.length){const grid=el('div','pc-missing-list');for(const item of view.missing){const entry=el('span','pc-missing-item');entry.append(el('i','','○'),el('span','',item.label));grid.append(entry)}body.append(grid)}
  else body.append(el('p','',view.packagingKnown?(view.packaging.completeness==='complete'?'包装已齐全；本人审阅状态见包装标记。':'本次来源没有提供明确缺项。'):'尚未取得当前版本的包装细项记录。'));
  const previewNote=view.previewState==='approved'?'预览本人通过，仅说明当前预览决定。':view.previewState==='unknown'?'当前预览本人决定尚未取得。':null;
  if(previewNote)body.append(el('p','pc-evidence-note',previewNote));
  if(view.formalState==='present')body.append(el('p','pc-evidence-note','正式成片已有产物；审阅结果按来源单独展示。'));
  if(view.preview?.version_label)body.append(el('small','pc-version',view.preview.version_label));
  if(view.packaging?.updated_label)body.append(el('small','pc-version','包装记录 '+view.packaging.updated_label));
  details.append(body);lower.append(details);card.append(lower);
  // Native details keeps keyboard/touch disclosure; a precise pointer also
  // previews the same facts without a separate navigation surface.
  summary.addEventListener('click',event=>{event.preventDefault();details.dataset.pinned=details.dataset.pinned==='true'?'false':'true';details.open=details.dataset.pinned==='true'});
  card.addEventListener('pointerenter',()=>{if(doc.defaultView?.matchMedia('(hover: hover)').matches)details.open=true});
  card.addEventListener('pointerleave',()=>{if(details.dataset.pinned!=='true')details.open=false});
  return card;
 }
 return {project,render};
});
