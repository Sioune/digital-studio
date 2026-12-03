(function(){
 'use strict';
 if(document.documentElement.dataset.candidate!=='daza-g')return;
 const workspace=globalThis.StudioDazaWorkspace;
 const stages=['topics','production','archive','publish','analysis'];
 let patrol=false,index=2,timer=0,briefTimer=0,greetCount=0,previewSerial=0,userHold=false;

 const style=document.createElement('style');
 style.textContent=`
.daza-preview-badge{position:fixed;z-index:40;top:12px;left:50%;transform:translateX(-50%);display:flex;align-items:center;gap:10px;max-width:calc(100vw - 28px);padding:6px 8px 6px 12px;border:1px solid #8fd8c866;border-radius:999px;background:#062027e6;color:#e7fff8;font:12px/1.3 "Microsoft YaHei",system-ui,sans-serif;box-shadow:0 8px 24px #0018}
.daza-preview-badge a{color:#d8fff4;text-decoration:none;border:1px solid #7ec9bc88;border-radius:999px;padding:4px 8px;white-space:nowrap}
.daza-preview-badge a:focus-visible,.daza-preview-bar button:focus-visible{outline:2px solid #e7fff6;outline-offset:2px}
body[data-daza-chat-open] .daza-preview-bar{left:auto;right:14px;width:min(460px,calc(100vw - 500px))}body[data-daza-chat-expanded] .daza-preview-bar{display:none}@media(max-width:1000px){body[data-daza-chat-open] .daza-preview-bar{display:none}}
.daza-preview-bar{position:fixed;z-index:40;left:14px;bottom:14px;display:flex;flex-wrap:wrap;gap:6px;width:min(560px,calc(100vw - 28px));padding:8px;border:1px solid #6eaea455;border-radius:12px;background:#071c22e0;box-shadow:0 10px 28px #0016;color:#d7f3ec;font:12px/1.2 "Microsoft YaHei",system-ui,sans-serif}
.daza-preview-bar button{border:1px solid #6eaaa055;border-radius:999px;background:#12343b;color:#e7fff8;padding:5px 9px;cursor:pointer}
.daza-preview-bar button[aria-pressed="true"]{background:#1c6d66;border-color:#b6fff0}
.daza-preview-bar button[data-daza-availability="missing"]{opacity:.72;border-style:dashed;background:#2a211c;color:#e7cbb6;cursor:not-allowed}
.daza-preview-bar button[data-daza-availability="missing"][data-daza-shown="true"]{opacity:1;background:#5a392c;border-color:#ffc7a4;color:#fff4ea}
.daza-preview-note{flex:1 0 100%;color:#9ec4bb;font-size:11px}
.daza-gesture-label{flex:1 0 100%;color:#e7d7b0;font-size:11px;letter-spacing:.04em}
.daza-bounds-overlay{display:none;position:absolute;z-index:2;pointer-events:none;border:3px dashed #e7fff8;background:rgba(80,255,220,.14);box-shadow:inset 0 0 0 1px #04221faa,0 0 0 1px #04221f88;color:#f4fffc;font:600 13px/1 "Microsoft YaHei",system-ui,sans-serif;padding:8px 10px;text-shadow:0 1px 2px #021016}
body[data-daza-bounds="on"] .daza-bounds-overlay{display:block}
.daza-panorama-bounds{display:none;fill:#39d8c214;stroke:#8dffe4;stroke-width:3;stroke-dasharray:8 6;pointer-events:none}
body[data-daza-bounds="on"] .daza-panorama-bounds{display:inline}
html[data-candidate="daza-g"] .studio-board .fann-room{height:36%;bottom:2%}
html[data-candidate="daza-g"] .studio-board .fann-room[data-daza-camera="closeup"]{height:72%;bottom:6%;z-index:6}
html[data-candidate="daza-g"] .fann-avatar-photo,
html[data-candidate="daza-g"] .fann-avatar-large .fann-avatar-photo{background-image:url('/candidates/daza-g/daza-avatar.png');background-size:cover;background-position:center 14%;filter:none;animation:none}
html[data-candidate="daza-g"] .fann-avatar:before{background:none}
html[data-candidate="daza-g"] .fann-avatar:after{display:none}
`;
 document.head.append(style);

 const badge=document.createElement('div');
 badge.className='daza-preview-badge';
 const badgeLabel=document.createElement('strong');
 badgeLabel.textContent='工作室入口 · Female_Adult_01';
 badge.append(badgeLabel);
 document.body.append(badge);

 const bar=document.createElement('div');
 bar.className='daza-preview-bar';
 bar.setAttribute('role','toolbar');
 bar.setAttribute('aria-label','打杂G 动作与机位');
 const actions=[
  ['idle','待机','站在工作区内'],
  ['walk','工作区行走','只在怎么用好 AI 工作区里走'],
  ['talk','转身对话','停下，转向使用者，打开工作室问答'],
  ['greet','问候','挥手后回到待机'],
  ['mouth','嘴部','无此动作：没有口型'],
  ['closeup','近景','拉近机位，人物转向使用者。这是机位，不是身体动作'],
  ['full','全身','全身机位，人物转向使用者。这是机位，不是身体动作'],
  ['bounds','工作区边界','显示允许活动的范围'],
  ['breathe','呼吸','无此动作：没有单独的呼吸片段'],
  ['welcome','欢迎','手动重放招手，转向使用者以便看清，不是工作状态'],
  ['explain','讲解','手动预览讲解手势，转向使用者并保持播放，不是工作状态'],
  ['think','思考','手动预览思考，转向使用者以便看清，不会发起查询'],
  ['nod','点头','无此动作：没有点头片段'],
  ['point','指认','手动预览指向，转向使用者并保持播放，不是工作状态'],
  ['sorry','抱歉','手动预览摊手，转向使用者并保持播放，不是工作状态'],
  ['ack','收到','手动预览短确认，转向使用者并保持播放，不是工作状态'],
  ['ready','完成','手动预览完成手势，转向使用者并保持播放，不是工作状态'],
  ['settle','恢复待机','结束手动预览，回到真实对话状态'],
 ];
 const missing={
  mouth:'无此动作：Female_Adult_01 没有口型。不张嘴，也不做音素。',
  nod:'无此动作：没有可播放的点头片段。听受和摇头素材几乎不动头，转头是侧倾，不会扭脖子假装点头。',
  breathe:'无此动作：官方呼吸片段几乎只动面部，身体转动不到一度。不会另外起伏胸腔。站着时播放的就是待机。',
 };
 for(const [id,text,title] of actions){
  if(id==='breathe'){
   const marker=document.createElement('div');
   marker.className='daza-gesture-label';
   marker.textContent='手动动作预览 · 不代表真实查询或调度';
   bar.append(marker);
  }
  const button=document.createElement('button');
  button.type='button';button.dataset.dazaAction=id;button.textContent=text;button.title=title;
  if(missing[id]){button.dataset.dazaAvailability='missing';button.setAttribute('aria-disabled','true');}
  else if(id==='closeup'||id==='full'||id==='bounds')button.dataset.dazaAvailability='camera';
  else button.dataset.dazaAvailability='clip';
  bar.append(button);
 }
 const note=document.createElement('div');
 note.className='daza-preview-note';
 note.textContent='待机，播放 Idle。问候、欢迎、思考、讲解、指认、抱歉、收到、完成和行走会播出对应片段。点头、嘴部和呼吸没有可播放片段，点了会说明原因。';
 bar.append(note);
 document.body.append(bar);
 // The Fann panel is docked bottom-left on this entry. Keep the preview
 // controls clear of it so neither set of buttons covers the other.
 const fannChat=document.querySelector('.fann-chat');
 if(fannChat){
  const syncChatDock=()=>{document.body.toggleAttribute('data-daza-chat-open',!fannChat.hidden);document.body.toggleAttribute('data-daza-chat-expanded',fannChat.dataset.expanded==='true')};
  new MutationObserver(syncChatDock).observe(fannChat,{attributes:true,attributeFilter:['hidden','data-expanded']});
  syncChatDock();
 }

 function host(){return globalThis.StudioDazaPreviewHost}
 function room(){return host()?.room}
 function stopPatrolTimer(){clearTimeout(timer);timer=0}
 function setPressed(id,on){const button=bar.querySelector('[data-daza-action="'+id+'"]');if(button)button.setAttribute('aria-pressed',String(on));}

 function ensureOverlays(){
  const floor=workspace?.ROOM_FLOOR,panorama=workspace?.PANORAMA;
  const viewport=document.querySelector('.studio-board .zone-viewport');
  if(viewport&&floor&&!viewport.querySelector('.daza-bounds-overlay')){
   const overlay=document.createElement('div');
   overlay.className='daza-bounds-overlay';
   overlay.dataset.workspace='ai-workspace';
   overlay.style.left=(floor.minX*100)+'%';
   overlay.style.width=((floor.maxX-floor.minX)*100)+'%';
   overlay.style.top=(floor.minY*100)+'%';
   overlay.style.height=((floor.maxY-floor.minY)*100)+'%';
   overlay.textContent='工作区边界';
   viewport.append(overlay);
  }
  const svg=document.querySelector('.scene-overlay');
  if(svg&&panorama&&!svg.querySelector('.daza-panorama-bounds')){
   const rect=document.createElementNS('http://www.w3.org/2000/svg','rect');
   rect.setAttribute('class','daza-panorama-bounds');
   rect.setAttribute('x',String(panorama.minX));
   rect.setAttribute('y',String(panorama.minY));
   rect.setAttribute('width',String(panorama.maxX-panorama.minX));
   rect.setAttribute('height',String(panorama.maxY-panorama.minY));
   svg.append(rect);
  }
 }

 function clearCamera(){
  const actor=room();if(!actor)return;
  delete actor.dataset.dazaCamera;
  delete actor.dataset.dazaFacing;
  setPressed('closeup',false);setPressed('full',false);
 }
 function freeze(){
  const actor=room();if(!actor)return;
  const parent=actor.parentElement,actorRect=actor.getBoundingClientRect(),parentRect=parent?.getBoundingClientRect();
  if(parentRect?.width){
   const percent=(actorRect.left+actorRect.width/2-parentRect.left)/parentRect.width*100;
   const clamped=workspace?.clampRoomPercent?workspace.clampRoomPercent(percent,{width:parentRect.width,height:parentRect.height}):percent;
   actor.style.transition='none';actor.style.left=clamped+'%';actor.getBoundingClientRect();actor.style.removeProperty('transition');
  }
  host().suspendAuto=true;host().stop?.();
 }
 const gestureNames=['breathe','welcome','explain','think','nod','point','sorry','ack','ready'];
 function clearPreview(actor){
  if(!actor)return;
  delete actor.dataset.dazaPreview;delete actor.dataset.dazaPreviewSerial;
  for(const id of gestureNames)setPressed(id,false);
 }
 function followAttention(){
  const station=document.documentElement.dataset.dazaAttentionStation||'';
  const actor=room();if(!actor)return;
  if(!station){delete actor.dataset.dazaAttentionApplied;return;}
  if(userHold||actor.dataset.dazaPreview||actor.dataset.conversation==='open'||!stages.includes(station))return;
  if(actor.dataset.dazaAttentionApplied===station)return;
  patrol=false;stopPatrolTimer();
  actor.dataset.dazaAttentionApplied=station;
  host().suspendAuto=true;
  if(!document.querySelector('.studio-board')?.classList.contains('open'))host().openWorkspace();
  host().applyStage(station);
 }
 function cancelBriefHold(){
  clearTimeout(briefTimer);briefTimer=0;
  const actor=room();if(actor)delete actor.dataset.dazaBrief;
 }
 function presentWork(stationId,text){
  const actor=room();
  if(!actor||!stages.includes(stationId)||typeof text!=='string'||!text.trim())return false;
  clearMissing();
  cancelBriefHold();
  userHold=true;patrol=false;stopPatrolTimer();clearCamera();
  delete actor.dataset.dazaMouth;setPressed('mouth',false);
  clearPreview(actor);
  host().suspendAuto=true;
  if(!document.querySelector('.studio-board')?.classList.contains('open'))host().openWorkspace();
  host().openStage?.(stationId);
  host().applyStage(stationId);
  const serial=Number(actor.dataset.dazaBriefSerial||0)+1;
  actor.dataset.dazaBrief=text.trim();
  actor.dataset.dazaBriefSerial=String(serial);
  actor.dataset.dazaFacing='user';
  note.textContent=text.trim();
  const duration=parseFloat(getComputedStyle(actor).getPropertyValue('--fann-room-duration'))||0;
  const already=actor.dataset.stage===stationId&&actor.dataset.motion!=='walk'&&actor.dataset.motion!=='turn';
  briefTimer=setTimeout(()=>{
   briefTimer=0;
   const current=room();if(current!==actor)return;
   userHold=false;
   delete actor.dataset.dazaFacing;
   delete actor.dataset.dazaBrief;
   followAttention();
  },(already?0:duration)+4200);
  return true;
 }
 function idle(){
  clearMissing();
  cancelBriefHold();
  userHold=false;patrol=false;stopPatrolTimer();clearCamera();
  const actor=room();if(!actor)return;
  delete actor.dataset.dazaMouth;setPressed('mouth',false);
  clearPreview(actor);
  freeze();
  setPressed('walk',false);setPressed('idle',true);
  followAttention();
 }
 function previewGesture(name){
  const actor=room();if(!actor)return;
  clearMissing();
  cancelBriefHold();
  userHold=true;patrol=false;stopPatrolTimer();
  delete actor.dataset.dazaMouth;setPressed('mouth',false);
  freeze();
  actor.dataset.dazaFacing='user';
  setPressed('walk',false);setPressed('idle',false);
  previewSerial+=1;
  actor.dataset.dazaPreview=name;
  actor.dataset.dazaPreviewSerial=String(previewSerial);
  for(const id of gestureNames)setPressed(id,id===name);
 }
 function arm(delay){
  stopPatrolTimer();
  timer=setTimeout(()=>{
   timer=0;
   const actor=room();
   if(!patrol||!actor||actor.dataset.conversation==='open')return;
   if(actor.dataset.motion==='walk'||actor.dataset.motion==='turn'){arm(320);return}
   stepPatrol();
  },delay);
 }
 function stepPatrol(){
  const actor=room();if(!patrol||!actor||actor.dataset.conversation==='open')return;
  index=(index+1)%stages.length;
  host().suspendAuto=true;
  host().applyStage(stages[index]);
  const duration=parseFloat(getComputedStyle(actor).getPropertyValue('--fann-room-duration'))||1800;
  arm(Math.max(900,duration+240));
 }
 function walk(){
  const actor=room();if(!actor)return;
  clearMissing();
  cancelBriefHold();
  userHold=true;
  clearCamera();delete actor.dataset.dazaMouth;setPressed('mouth',false);
  clearPreview(actor);
  patrol=true;setPressed('idle',false);setPressed('walk',true);
  if(!document.querySelector('.studio-board')?.classList.contains('open'))host().openWorkspace();
  ensureOverlays();
  stepPatrol();
 }
 function talk(){
  const actor=room();if(!actor)return;
  clearMissing();
  cancelBriefHold();
  clearCamera();
  host().openChat?.({preventDefault(){},stopPropagation(){},currentTarget:actor});
 }
 function greet(){previewGesture('welcome');const actor=room();if(!actor)return;greetCount+=1;actor.dataset.dazaGreet=String(greetCount);}
 function clearMissing(){for(const button of bar.querySelectorAll('[data-daza-shown]'))delete button.dataset.dazaShown;}
 function showMissing(id){
  clearMissing();
  const button=bar.querySelector('[data-daza-action="'+id+'"]');
  if(button)button.dataset.dazaShown='true';
  note.textContent=missing[id]||'无此动作。';
 }
 function closeup(){
  const actor=room();if(!actor)return;
  clearMissing();
  patrol=false;stopPatrolTimer();freeze();
  actor.dataset.dazaCamera='closeup';actor.dataset.dazaFacing='user';
  setPressed('closeup',true);setPressed('full',false);setPressed('walk',false);setPressed('idle',false);
  note.textContent='近景机位：拉近看她的正面。这是机位，不是一段身体动作。';
 }
 function fullBody(){
  const actor=room();if(!actor)return;
  clearMissing();
  patrol=false;stopPatrolTimer();freeze();
  delete actor.dataset.dazaCamera;actor.dataset.dazaFacing='user';
  setPressed('closeup',false);setPressed('full',true);setPressed('walk',false);setPressed('idle',false);
  note.textContent='全身机位：人物转向使用者。这是机位，不是一段身体动作。';
 }
 function bounds(){
  clearMissing();
  const on=document.body.dataset.dazaBounds!=='on';
  if(on)document.body.dataset.dazaBounds='on';else delete document.body.dataset.dazaBounds;
  ensureOverlays();setPressed('bounds',on);
  note.textContent=on?'工作区边界已显示。这不是身体动作。':'工作区边界已隐藏。';
 }
 function gestureNote(){
  const actor=room();if(!actor)return;
  const shown=bar.querySelector('[data-daza-availability="missing"][data-daza-shown="true"]');
  if(shown&&missing[shown.dataset.dazaAction]){note.textContent=missing[shown.dataset.dazaAction];return;}
  const pose=actor.dataset.dazaGesture||'breathe',source=actor.dataset.dazaGestureSource||'live';
  const names={breathe:'待机',welcome:'招手',explain:'讲解',think:'思考',point:'指认',sorry:'抱歉',ack:'收到',ready:'完成',attend:'停在工位',start:'行走',walk:'行走',turn:'转身',settle:'收步',plant:'停稳',listen:'倾听',idle:'待机',greet:'招手'};
  const voice=(pose==='explain'||pose==='ack')?(actor.dataset.dazaSpeech==='server'?' 同时用 Fann 的神经语音读出这段回答，不做口型。':actor.dataset.dazaSpeech==='browser'?' 同时用浏览器语音读出这段回答，不做口型。':actor.dataset.dazaSpeech==='unconfigured'?' 没有可用语音，动作照常播放。':''):'';
  if(actor.dataset.dazaPreview==='nod')note.textContent=missing.nod;
  else if(source==='preview'&&pose==='explain')note.textContent='手动预览：正在播放讲解片段。人物转向使用者。这不是一次真实问答。';
  else if(source==='preview'&&pose==='think')note.textContent='手动预览：正在播放思考片段。人物转向使用者。不会发起查询。';
  else if(source==='preview'&&pose==='welcome')note.textContent='手动预览：正在播放招手片段。人物转向使用者。';
  else if(source==='preview'&&pose==='point')note.textContent='手动预览：正在播放指认片段。人物转向使用者。这不是一次真实问答，也不会调度。';
  else if(source==='preview'&&pose==='sorry')note.textContent='手动预览：正在播放抱歉片段。人物转向使用者。这不是一次真实问答。';
  else if(source==='preview'&&pose==='ack')note.textContent='手动预览：正在播放短确认。人物转向使用者。这不是一次真实问答。';
  else if(source==='preview'&&pose==='ready')note.textContent='手动预览：正在播放完成片段。人物转向使用者。这不是一次真实问答。';
  else if(source==='preview')note.textContent=pose==='breathe'&&actor.dataset.dazaPreview==='welcome'?'手动预览：招手已收回。这不是正在进行的查询，也不表示调度或模型状态。':'手动预览：'+(names[pose]||pose)+'。这不是正在进行的查询，也不表示调度或模型状态。';
  else if(pose==='think')note.textContent='这次提问还在查询，播放思考片段。这不表示已经调用了模型。';
  else if(pose==='ack'&&actor.dataset.dazaAnswerKind==='statistics')note.textContent='直接统计已经返回，播放一段短确认。本次没有调用模型。'+voice;
  else if(pose==='point'&&actor.dataset.dazaBrief&&!actor.dataset.dazaAnswerKind)note.textContent=actor.dataset.dazaBrief+(actor.dataset.dazaSpeech==='browser'?' 同时用浏览器语音读出这段说明，不做口型。':actor.dataset.dazaSpeech==='unconfigured'?' 浏览器没有可用语音，指认动作照常播放。':'');
  else if(pose==='explain')note.textContent='回答已经返回，播放讲解片段。'+voice;
  else if(pose==='ready')note.textContent='讲解之后播放一段完成手势。这不是另一次查询。';
  else if(pose==='sorry')note.textContent='这次没有得到可用回答，播放抱歉片段。不会把它当成讲解。';
  else if((pose==='walk'||pose==='start')&&actor.dataset.dazaBrief)note.textContent='走向这条工作，只在移动时播放走路片段。'+actor.dataset.dazaBrief;
  else if(pose==='attend')note.textContent='真实待办：已经走到该工位并待机。点开一条工作才会播放指认。';
  else if(pose==='welcome')note.textContent='真实对话：播放她的招手片段一次。随后回到待机。';
  else if(pose==='walk'||pose==='start'||pose==='settle'||pose==='plant')note.textContent='工作区行走。播放她的走路片段。人物仍只在指定工作区内移动。';
  else if(actor.dataset.dazaCamera==='closeup')note.textContent='近景机位：拉近看她的正面。这是机位，不是一段身体动作。';
  else if(bar.querySelector('[data-daza-action="full"]')?.getAttribute('aria-pressed')==='true')note.textContent='全身机位：人物转向使用者。这是机位，不是一段身体动作。';
  else if(pose==='turn')note.textContent='她正在转向。行走时播放走路片段，问答时转向使用者。';
  else note.textContent='待机，播放她的待机片段。打开问答会招手一次。查询持续一会儿才播放思考；即时统计不假装模型在想。';
 }
 const handlers={idle,walk,talk,greet,mouth:()=>showMissing('mouth'),closeup,full:fullBody,bounds,breathe:()=>showMissing('breathe'),welcome:()=>greet(),explain:()=>previewGesture('explain'),think:()=>previewGesture('think'),nod:()=>showMissing('nod'),point:()=>previewGesture('point'),sorry:()=>previewGesture('sorry'),ack:()=>previewGesture('ack'),ready:()=>previewGesture('ready'),settle:()=>idle()};
 bar.addEventListener('click',event=>{
  const button=event.target.closest('button[data-daza-action]');
  if(!button)return;
  event.preventDefault();event.stopPropagation();
  handlers[button.dataset.dazaAction]?.();
 });

 function watchConversation(){
  const actor=room();if(!actor)return;
  new MutationObserver(()=>{
   if(actor.dataset.conversation==='open'){stopPatrolTimer();return}
   if(patrol)arm(420);
  }).observe(actor,{attributes:true,attributeFilter:['data-conversation']});
  new MutationObserver(()=>{if(actor.dataset.dazaGesture||actor.dataset.dazaGestureSource||actor.dataset.dazaSpeech||actor.dataset.dazaAnswerKind||actor.dataset.dazaCamera)gestureNote()}).observe(actor,{attributes:true,attributeFilter:['data-daza-gesture','data-daza-gesture-source','data-daza-speech','data-daza-answer-kind','data-daza-camera']});
  new MutationObserver(followAttention).observe(document.documentElement,{attributes:true,attributeFilter:['data-daza-attention-station']});
  actor.addEventListener('transitionend',event=>{
   if(event.propertyName==='left'&&patrol&&actor.dataset.conversation!=='open')arm(180);
  });
 }

 const AVATAR="url('/candidates/daza-g/daza-avatar.png')";
 function useDazaPortrait(node){
  if(!(node instanceof Element)||!node.closest('.fann-chat'))return;
  const photos=node.matches('.fann-avatar-photo')?[node]:[...node.querySelectorAll('.fann-avatar-photo')];
  for(const photo of photos){
   const image=photo.style.backgroundImage||'';
   if(/fann-walk|fann-steps/.test(image))photo.style.backgroundImage=AVATAR;
  }
  const images=node.matches('img')?[node]:[...node.querySelectorAll('img')];
  for(const image of images){
   const src=image.getAttribute('src')||'';
   if(/fann-walk|fann-steps/.test(src))image.src='/candidates/daza-g/daza-avatar.png';
  }
 }
 function watchPortraits(){
  const chat=document.querySelector('.fann-chat');
  if(!chat)return;
  useDazaPortrait(chat);
  new MutationObserver(records=>{
   for(const record of records){
    if(record.target instanceof Element)useDazaPortrait(record.target);
    for(const node of record.addedNodes)useDazaPortrait(node);
   }
  }).observe(chat,{subtree:true,childList:true,attributes:true,attributeFilter:['src','style']});
 }

 function boot(){
  const api=host();
  if(!api?.openWorkspace||!api.room){setTimeout(boot,40);return}
  api.presentWork=presentWork;
  api.say=text=>{if(typeof text==='string'&&text.trim())note.textContent=text.trim();};
  api.suspendAuto=true;
  ensureOverlays();
  watchPortraits();
  watchConversation();
  // The studio restores the panorama on pageshow after this script opens the
  // workspace. Hold it open once, then leave later navigation alone.
  let hold=true;
  const keepOpen=()=>{if(hold&&!document.querySelector('.studio-board')?.classList.contains('open'))api.openWorkspace();};
  const release=()=>{keepOpen();hold=false;};
  keepOpen();
  window.addEventListener('pageshow',()=>setTimeout(release,0));
  if(document.readyState==='complete')setTimeout(release,0);
  const wait=()=>{
   keepOpen();
   if(api.room.isConnected&&api.room.dataset.renderer==='3d'){ensureOverlays();idle();}
   else setTimeout(wait,80);
  };
  wait();
 }
 boot();
})();
