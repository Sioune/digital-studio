(function(){
 'use strict';
 if(document.documentElement.dataset.candidate!=='daza-g')return;
 const workspace=globalThis.StudioDazaWorkspace;
 const stages=['topics','production','archive','publish','analysis'];
 let patrol=false,index=2,timer=0,greetCount=0,previewSerial=0,userHold=false;

 const style=document.createElement('style');
 style.textContent=`
.daza-preview-badge{position:fixed;z-index:40;top:12px;left:50%;transform:translateX(-50%);display:flex;align-items:center;gap:10px;max-width:calc(100vw - 28px);padding:6px 8px 6px 12px;border:1px solid #8fd8c866;border-radius:999px;background:#062027e6;color:#e7fff8;font:12px/1.3 "Microsoft YaHei",system-ui,sans-serif;box-shadow:0 8px 24px #0018}
.daza-preview-badge a{color:#d8fff4;text-decoration:none;border:1px solid #7ec9bc88;border-radius:999px;padding:4px 8px;white-space:nowrap}
.daza-preview-badge a:focus-visible,.daza-preview-bar button:focus-visible{outline:2px solid #e7fff6;outline-offset:2px}
.daza-preview-bar{position:fixed;z-index:40;left:14px;bottom:14px;display:flex;flex-wrap:wrap;gap:6px;width:min(460px,calc(100vw - 28px));padding:8px;border:1px solid #6eaea455;border-radius:12px;background:#071c22e0;box-shadow:0 10px 28px #0016;color:#d7f3ec;font:12px/1.2 "Microsoft YaHei",system-ui,sans-serif}
.daza-preview-bar button{border:1px solid #6eaaa055;border-radius:999px;background:#12343b;color:#e7fff8;padding:5px 9px;cursor:pointer}
.daza-preview-bar button[aria-pressed="true"]{background:#1c6d66;border-color:#b6fff0}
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
 badge.innerHTML='<strong>独立候选预览（未替换正式 Fann）</strong><a href="/">返回正式工作室</a>';
 document.body.append(badge);

 const bar=document.createElement('div');
 bar.className='daza-preview-bar';
 bar.setAttribute('role','toolbar');
 bar.setAttribute('aria-label','打杂G 候选预览');
 const actions=[
  ['idle','待机','站在工作区内'],
  ['walk','工作区行走','只在怎么用好 AI 工作区里走'],
  ['talk','转身对话','停下，转向使用者，打开工作室问答'],
  ['greet','问候','挥手后回到待机'],
  ['mouth','嘴部','这个人没有 jawOpen，不伪造口型'],
  ['closeup','近景','查看面部、头发和领口'],
  ['full','全身','查看全身和脚底'],
  ['bounds','工作区边界','显示允许活动的范围'],
  ['breathe','呼吸','手动预览待机呼吸，转向使用者以便查看，不是工作状态'],
  ['welcome','欢迎','手动重放一次招手，转向使用者以便查看，不是工作状态'],
  ['explain','讲解','手动预览讲解手势，转向使用者以便查看，不是工作状态'],
  ['think','思考','手动预览思考，转向使用者以便查看，不会发起查询'],
  ['nod','点头','手动预览一次确认，转向使用者以便查看，不是工作状态'],
  ['settle','恢复待机','结束手动预览，回到真实对话状态'],
 ];
 for(const [id,text,title] of actions){
  if(id==='breathe'){
   const marker=document.createElement('div');
   marker.className='daza-gesture-label';
   marker.textContent='手动动作预览 · 不代表真实查询或调度';
   bar.append(marker);
  }
  const button=document.createElement('button');
  button.type='button';button.dataset.dazaAction=id;button.textContent=text;button.title=title;
  bar.append(button);
 }
 const note=document.createElement('div');
 note.className='daza-preview-note';
 note.textContent='待机呼吸。打开问答会招手一次。思考只在问题真正等待回应时出现。';
 bar.append(note);
 document.body.append(bar);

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
 const gestureNames=['breathe','welcome','explain','think','nod'];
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
 function idle(){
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
  clearCamera();
  host().openChat?.({preventDefault(){},stopPropagation(){},currentTarget:actor});
 }
 function greet(){previewGesture('welcome');const actor=room();if(!actor)return;greetCount+=1;actor.dataset.dazaGreet=String(greetCount);}
 function mouth(){
  const actor=room();if(!actor)return;
  const on=actor.dataset.dazaMouth!=='preview';
  if(on)actor.dataset.dazaMouth='preview';else delete actor.dataset.dazaMouth;
  setPressed('mouth',on);
  note.textContent='Female_Adult_01 没有 jawOpen。不张嘴，也不做音素口型。招手、思考、讲解用她自己的片段。没有点头和指向片段。';
 }
 function closeup(){
  const actor=room();if(!actor)return;
  patrol=false;stopPatrolTimer();freeze();
  actor.dataset.dazaCamera='closeup';actor.dataset.dazaFacing='user';
  setPressed('closeup',true);setPressed('full',false);setPressed('walk',false);setPressed('idle',false);
 }
 function fullBody(){
  const actor=room();if(!actor)return;
  patrol=false;stopPatrolTimer();freeze();
  delete actor.dataset.dazaCamera;actor.dataset.dazaFacing='user';
  setPressed('closeup',false);setPressed('full',true);setPressed('walk',false);setPressed('idle',false);
 }
 function bounds(){
  const on=document.body.dataset.dazaBounds!=='on';
  if(on)document.body.dataset.dazaBounds='on';else delete document.body.dataset.dazaBounds;
  ensureOverlays();setPressed('bounds',on);
 }
 function gestureNote(){
  const actor=room();if(!actor)return;
  const pose=actor.dataset.dazaGesture||'breathe',source=actor.dataset.dazaGestureSource||'live';
  const names={breathe:'待机',welcome:'招手',explain:'讲解',think:'思考',attend:'停在工位',start:'行走',walk:'行走',turn:'转身',settle:'收步',plant:'停稳',listen:'倾听',idle:'待机',greet:'招手'};
  if(actor.dataset.dazaPreview==='nod')note.textContent='手动预览：这个人没有点头片段，保持待机。这不是正在进行的查询。';
  else if(source==='preview')note.textContent=pose==='breathe'&&actor.dataset.dazaPreview==='welcome'?'手动预览：招手已收回。这不是正在进行的查询，也不表示调度或模型状态。':'手动预览：'+(names[pose]||pose)+'。这不是正在进行的查询，也不表示调度或模型状态。';
  else if(pose==='think')note.textContent='真实等待回应：播放她的思考片段。只在这次问答尚未返回时保持，不代表业务任务。';
  else if(pose==='explain')note.textContent='真实回答：播放她的讲解片段。来自这次问答的返回，不是手动预览。没有点头片段。';
  else if(pose==='attend')note.textContent='真实待办：已经走到该工位并待机。这个人没有指向片段，所以不摆手。';
  else if(pose==='welcome')note.textContent='真实对话：播放她的招手片段一次。随后回到待机。';
  else if(pose==='walk'||pose==='start'||pose==='turn'||pose==='settle'||pose==='plant')note.textContent='工作区行走。播放她的走路片段。人物仍只在指定工作区内移动。';
  else note.textContent='待机，播放她的待机片段。打开问答会招手一次。思考只在问题真正等待回应时出现。';
 }
 const handlers={idle,walk,talk,greet,mouth,closeup,full:fullBody,bounds,breathe:()=>previewGesture('breathe'),welcome:()=>greet(),explain:()=>previewGesture('explain'),think:()=>previewGesture('think'),nod:()=>previewGesture('nod'),settle:()=>idle()};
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
  new MutationObserver(()=>{if(actor.dataset.dazaGesture||actor.dataset.dazaGestureSource)gestureNote()}).observe(actor,{attributes:true,attributeFilter:['data-daza-gesture','data-daza-gesture-source']});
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
