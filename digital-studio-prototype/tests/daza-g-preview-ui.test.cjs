'use strict';
const {test,before,after}=require('node:test');
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const {createStudioServer}=require('../studio-server.cjs');

let browser;
before(async()=>{
 browser=await chromium.launch({args:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist','--disable-gpu-sandbox']});
});
after(async()=>{await browser?.close();});

const NOW=()=>new Date().toISOString();
function liveSnapshot(){
 const at=NOW();
 return {version:1,status:'ok',observed_at:at,works:[],topics_status:'ok',topics_observed_at:at,topics:[],production_status:'ok',production_observed_at:at,production:[]};
}
function dispatchSnapshot(){
 return {
  version:1,status:'ok',source:'project-ledger',observed_at:'2026-11-17T03:59:30.000Z',revision:128,
  counts:{projects:1,tasks:1,open:1,blocked:0,waiting:0,confirm:0},
  totals:{projects:1,tasks:1,open:1},
  projects:[{id:'prj_1',title:'选题网站 V3',status:'in_progress',task_total:1,task_open:1}],
  tasks:[{id:'tsk_1',project_id:'prj_1',title:'补齐发布回执读回',status:'in_progress',updated_at:'2026-11-17T03:50:00.000Z'}],
  fetched_at:'2026-11-17T04:00:00.000Z',
 };
}

test('the daza-g preview walks inside one workspace and opens the real studio Q&A',{timeout:120000},async t=>{
 const server=createStudioServer({
  getSnapshot:()=>liveSnapshot(),
  getDispatch:Object.assign(async()=>dispatchSnapshot(),{status:async()=>({status:'ready',observed_at:'2026-11-17T03:59:30.000Z'})}),
 });
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 t.after(async()=>{await new Promise(resolve=>server.close(resolve));});
 const port=server.address().port;
 const page=await browser.newPage({viewport:{width:1440,height:900}});
 t.after(()=>page.close());
 const errors=[],models=[];
 page.on('pageerror',error=>errors.push(error.message));
 page.on('console',message=>{if(message.type()==='error')errors.push(message.text());});
 page.on('request',request=>{const path=new URL(request.url()).pathname;if(path.endsWith('.glb')||path.endsWith('/fann-3d.js')||path.endsWith('/daza-3d.js'))models.push(path);});
 await page.goto('http://127.0.0.1:'+port+'/preview/daza-g');
 await page.waitForFunction(()=>document.querySelector('.fann-room')?.dataset.renderer==='3d',null,{timeout:45000});
 assert.match(await page.locator('.daza-preview-badge').innerText(),/工作室入口 · Female_Adult_01/);
 assert.equal(await page.locator('.daza-preview-badge a').count(),0);
 assert.deepEqual(models.filter(path=>path.endsWith('.glb')),['/candidates/daza-g/daza-g.glb']);
 assert.equal(models.includes('/fann-3d.js'),false);
 assert.equal(await page.locator('.fann-room').getAttribute('data-daza-model'),'daza-g');
 assert.match(await page.locator('.fann-room').getAttribute('data-daza-bones')||'',/Bip01_Head\/Bip01_Spine2/);
 const opaque=await page.evaluate(()=>{
  const canvas=document.querySelector('.fann-room .fann-3d-canvas');
  const gl=canvas.getContext('webgl2')||canvas.getContext('webgl');
  const size=16,pixels=new Uint8Array(size*size*4);
  gl.readPixels(Math.floor(canvas.width/2-size/2),Math.floor(canvas.height/2-size/2),size,size,gl.RGBA,gl.UNSIGNED_BYTE,pixels);
  let count=0;for(let i=3;i<pixels.length;i+=4)if(pixels[i]>16)count++;
  return {count,width:canvas.width,height:canvas.height};
 });
 assert.ok(opaque.width>32&&opaque.height>32,'WebGL canvas should have a real size');
 assert.ok(opaque.count>8,'character canvas should not be blank');
 await page.locator('[data-daza-action="walk"]').click();
 await page.waitForFunction(()=>document.querySelector('.fann-room')?.dataset.motion==='walk'||document.querySelector('.fann-room')?.dataset.motion==='turn',null,{timeout:8000});
 const samples=await page.evaluate(async()=>{
  const room=document.querySelector('.fann-room');
  const parent=room.parentElement;
  const points=[];
  const started=performance.now();
  while(performance.now()-started<2200){
   const box=room.getBoundingClientRect();
   const floor=StudioDazaWorkspace.roomFloorRect(parent.getBoundingClientRect());
   points.push({inside:StudioDazaWorkspace.containsRect(floor,box,1.5),left:box.left,right:box.right,top:box.top,bottom:box.bottom,floor});
   await new Promise(resolve=>setTimeout(resolve,180));
  }
  return points;
 });
 assert.ok(samples.length>=4);
 assert.equal(samples.every(sample=>sample.inside),true,'every sampled pose stays inside the assigned workspace');
 const before=await page.locator('.fann-room').evaluate(node=>node.style.left);
 await page.locator('.fann-room').click({position:{x:40,y:36}});
 await page.waitForFunction(()=>document.querySelector('.fann-room')?.dataset.conversation==='open'&&document.querySelector('.fann-chat')?.hidden===false);
 await page.waitForFunction(()=>{
  const yaw=Number(document.querySelector('.fann-room')?.dataset.dazaYaw);
  return Number.isFinite(yaw)&&Math.abs(yaw)<0.5;
 },null,{timeout:6000});
 assert.notEqual(await page.locator('.fann-room').getAttribute('data-fann3d-state'),'walk');
 await page.locator('.fann-chat-close').click();
 await page.waitForFunction(()=>document.querySelector('.fann-room')?.dataset.conversation!=='open'&&document.querySelector('.fann-chat')?.hidden===true);
 await page.waitForFunction(expected=>{
  const room=document.querySelector('.fann-room');
  return room?.dataset.motion==='walk'||room?.dataset.motion==='turn'||room?.style.left!==expected;
 },before,{timeout:8000});
 const live=await page.evaluate(async()=>{const response=await fetch('/api/studio/live');return {status:response.status,body:await response.json()};});
 assert.equal(live.status,200);
 assert.equal(live.body.status,'ok');
 assert.ok(Array.isArray(live.body.works));
 const dispatch=await page.evaluate(async()=>{const response=await fetch('/api/studio/dispatch');return {status:response.status,body:await response.json()}});
 assert.equal(dispatch.status,200);
 assert.equal(dispatch.body.tasks.length,1);
 const assistant=await page.evaluate(async()=>{
  const response=await fetch('/api/studio/assistant',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({question:'现在有多少个在制作？'})});
  return {status:response.status,body:await response.json()};
 });
 assert.equal(assistant.status,200);
 assert.match(assistant.body.text,/当前制作/);
 const motionButton=page.locator('#motion');
 assert.equal(await motionButton.count(),1);
 await page.locator('[data-daza-action="idle"]').click();
 await page.locator('[data-daza-action="think"]').click();
 await page.waitForFunction(()=>document.querySelector('.fann-room')?.dataset.dazaGesture==='think'&&document.querySelector('.fann-room')?.dataset.dazaGestureSource==='preview');
 assert.notEqual(await page.locator('.fann-chat').getAttribute('data-presence'),'querying');
 const parked=await page.locator('.fann-room').evaluate(node=>node.style.left);
 await page.waitForTimeout(700);
 assert.equal(await page.locator('.fann-room').evaluate(node=>node.style.left),parked);
 await page.locator('[data-daza-action="settle"]').click();
 await page.waitForFunction(()=>document.querySelector('.fann-room')?.dataset.dazaGestureSource!=='preview');
 assert.deepEqual(errors,[]);
});

test('the supervision console shows scope, failures, and the station the character is bound to',{timeout:120000},async t=>{
 const at=NOW();
 const owner={
  id:'owner-1',title:'成片待本人审核',updated_at:at,
  stage_urls:{production:'https://topicv.replit.app/production?job=owner-1'},
  stages:{production:{state:'waiting',active:true,updated_at:at}},
  production_workspace:{section:'in_progress',sections:['in_progress'],label:'成片待本人审核',updated_at:at,progress:{owner_review:{state:'awaiting_owner_review'}}},
 };
 const done={...owner,id:'done-1',title:'已经交付',production_workspace:{section:'completed',sections:['completed'],label:'交付完成',updated_at:at,progress:{}}};
 let current={version:1,status:'ok',observed_at:at,works:[],topics_status:'ok',topics_observed_at:at,topics:[],production_status:'ok',production_observed_at:at,production:[owner,done]};
 const server=createStudioServer({getSnapshot:()=>current});
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 t.after(async()=>{await new Promise(resolve=>server.close(resolve));});
 const page=await browser.newPage({viewport:{width:1440,height:900}});
 t.after(()=>page.close());
 const errors=[];
 page.on('pageerror',error=>errors.push(error.message));
 page.on('console',message=>{if(message.type()==='error'&&!/status of 503/.test(message.text()))errors.push(message.text());});
 await page.goto('http://127.0.0.1:'+server.address().port+'/preview/daza-g');
 await page.waitForFunction(()=>document.querySelector('.fann-room')?.dataset.renderer==='3d',null,{timeout:45000});
 const panel=page.locator('[data-supervision="daza-g"]');
 await page.waitForFunction(()=>document.querySelector('[data-field="current"]')?.dataset.count==='1');
 assert.match(await panel.locator('[data-field="list"]').innerText(),/制作列表 2/);
 assert.match(await panel.locator('[data-field="current"]').innerText(),/当前制作 1/);
 assert.match(await panel.locator('[data-field="definition"]').innerText(),/不表示执行器正在运行/);
 assert.match(await panel.locator('[data-field="headline"]').innerText(),/待处理 1 条/);
 assert.match(await panel.innerText(),/成片待本人审核/);
 assert.match(await panel.innerText(),/站主处理/);
 assert.match(await panel.innerText(),/内容生产 未接入/);
 assert.match(await panel.innerText(),/中央调度 未接入/);
 assert.equal(await panel.locator('[data-station="create"]').getAttribute('data-count'),'');
 await page.waitForFunction(()=>document.documentElement.dataset.dazaAttentionStation==='production');
 assert.notEqual(await page.locator('.fann-room').getAttribute('data-daza-gesture'),'think');
 await panel.getByRole('button',{name:'成片待本人审核'}).click();
 await page.waitForFunction(()=>document.querySelector('[data-work-id="owner-1"]')?.classList.contains('daza-focus-work'));
 await page.waitForFunction(()=>/成片待本人审核/.test(document.querySelector('.fann-room')?.dataset.dazaBrief||''));
 const spokenBrief=await page.locator('.fann-room').getAttribute('data-daza-brief');
 assert.match(spokenBrief,/状态：成片待本人审核/);
 assert.match(spokenBrief,/没有单独的原因说明/);
 assert.doesNotMatch(spokenBrief,/建议|截止|推荐|为什么/);
 await page.waitForFunction(()=>{
  const room=document.querySelector('.fann-room');
  return room?.dataset.dazaClip==='Point'||room?.dataset.dazaClip==='Walk'||room?.dataset.dazaGesture==='point';
 },null,{timeout:8000});
 assert.match(await panel.locator('[data-field="detail"]').innerText(),/原站入口|工作区画面仍在/);
 const plan=await page.evaluate(()=>StudioDazaSupervision.pollPlan(document.hidden));
 assert.equal(plan.animate,true);
 assert.equal(plan.intervalMs,30000);
 const hiddenPlan=await page.evaluate(()=>StudioDazaSupervision.pollPlan(true));
 assert.equal(hiddenPlan.animate,false);
 assert.equal(hiddenPlan.intervalMs,120000);
 await panel.locator('[data-field="perf"]').click();
 assert.match(await panel.locator('.daza-perf').innerText(),/不是 M4 Mac mini 实机验收/);
 assert.equal(await panel.locator('.daza-perf').getAttribute('data-mac-mini'),'false');
 current={...current,production_status:'unavailable',production_observed_at:null,production:[]};
 await page.locator('button',{hasText:'刷新数据'}).evaluate(node=>node.click());
 await page.waitForFunction(()=>document.querySelector('[data-field="current"]')?.dataset.known==='false');
 const failed=await panel.locator('[data-field="current"]').innerText();
 assert.match(failed,/不可用/);
 assert.doesNotMatch(failed,/当前制作 0/);
 assert.equal(await panel.locator('[data-field="current"]').getAttribute('data-count'),'');
 await page.locator('#studio-mode').selectOption('demo');
 await page.waitForFunction(()=>document.querySelector('[data-field="mode"]')?.textContent.includes('模拟演示'));
 assert.match(await panel.locator('[data-field="mode"]').innerText(),/非真实数据/);
 assert.equal(await panel.locator('[data-field="current"]').getAttribute('data-count'),'');
 assert.equal(await page.locator('.fann-room').getAttribute('data-daza-attention-station'),null);
 const canLose=await page.evaluate(()=>{
  const canvas=document.querySelector('.fann-room .fann-3d-canvas');
  const gl=canvas.getContext('webgl2')||canvas.getContext('webgl');
  const ext=gl.getExtension('WEBGL_lose_context');
  if(!ext)return false;
  globalThis.__dazaLose=ext;
  ext.loseContext();
  return true;
 });
 if(canLose){
  await page.waitForFunction(()=>document.querySelector('.fann-room')?.dataset.dazaWebgl==='lost');
  await page.evaluate(()=>globalThis.__dazaLose.restoreContext());
  await page.waitForFunction(()=>document.querySelector('.fann-room')?.dataset.dazaWebgl==='restored');
 }
 assert.deepEqual(errors,[]);
});

test('cloud UI, not the Mac and not real business data: a focused work off page 1 is shown and outlined',{timeout:120000},async t=>{
 const at=NOW();
 const stamp=minutes=>new Date(Date.parse(at)-minutes*60*1000).toISOString();
 const job=(id,title,label,minutes)=>({
  id,title,updated_at:stamp(minutes),
  stages:{production:{state:'waiting',active:true,updated_at:stamp(minutes)}},
  production_workspace:{section:'in_progress',sections:['in_progress'],label,updated_at:stamp(minutes),progress:{}},
 });
 const target=job('later-page','后页打回','换声成片已打回',40);
 const current={
  version:1,status:'ok',observed_at:at,works:[],
  topics_status:'ok',topics_observed_at:at,topics:[],
  production_status:'ok',production_observed_at:at,
  production:[job('page-a','页首甲','正在制作',1),job('page-b','页首乙','正在制作',2),job('page-c','同页丙','正在制作',3),target],
 };
 const server=createStudioServer({getSnapshot:()=>current});
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 t.after(async()=>{await new Promise(resolve=>server.close(resolve));});
 const page=await browser.newPage({viewport:{width:1440,height:900}});
 t.after(()=>page.close());
 const errors=[];
 page.on('pageerror',error=>errors.push(error.message));
 page.on('console',message=>{if(message.type()==='error'&&!/status of 503/.test(message.text()))errors.push(message.text());});
 await page.goto('http://127.0.0.1:'+server.address().port+'/preview/daza-g');
 assert.match(await page.locator('.daza-preview-badge').innerText(),/工作室入口 · Female_Adult_01/);
 const monitor=page.locator('.zone-items[data-stage="production"]');
 await page.waitForFunction(()=>document.querySelector('.zone-items[data-stage="production"] [data-work-id="later-page"]')?.classList.contains('daza-focus-work'),null,{timeout:45000});
 assert.equal(await monitor.locator('[data-work-id="page-a"]').count(),0);
 assert.equal(await monitor.locator('[data-work-id="page-b"]').count(),0);
 assert.equal(await monitor.locator('[data-work-id="page-c"]').count(),1);
 assert.equal(await monitor.locator('[data-work-id="page-c"]').evaluate(node=>node.classList.contains('daza-focus-work')),false);
 const focused=await page.locator('.daza-focus-work').evaluateAll(nodes=>nodes.map(node=>({id:node.dataset.workId,stage:node.dataset.stage})));
 assert.ok(focused.length>=1);
 assert.equal(focused.every(node=>node.id==='later-page'&&node.stage==='production'),true);
 await page.locator('[data-supervision="daza-g"]').getByRole('button',{name:'后页打回'}).click();
 await page.waitForFunction(()=>document.querySelector('.zone-items[data-stage="production"] [data-work-id="later-page"]')?.classList.contains('daza-focus-work'));
 assert.equal(await page.locator('.zone-items[data-stage="production"] [data-work-id="missing-work"]').count(),0);
 assert.deepEqual(errors,[]);
});

test('cloud UI, not the Mac and not real business data: preview buttons play her clips or say they are missing, and Q&A thinks only while a query lasts',{timeout:120000},async t=>{
 const server=createStudioServer({getSnapshot:()=>liveSnapshot()});
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 t.after(async()=>{await new Promise(resolve=>server.close(resolve));});
 const page=await browser.newPage({viewport:{width:1440,height:900}});
 t.after(()=>page.close());
 const errors=[];
 page.on('pageerror',error=>errors.push(error.message));
 page.on('console',message=>{if(message.type()==='error'&&!/status of 503|speech/i.test(message.text()))errors.push(message.text());});
 await page.addInitScript(()=>{
  const spoken=[];
  function Utterance(text){this.text=text;}
  const synth={speak(utter){spoken.push(String(utter?.text||''));},cancel(){},getVoices(){return [{lang:'zh-CN',name:'测试'}];},Utterance};
  try{Object.defineProperty(window,'speechSynthesis',{configurable:true,get(){return synth;}});}catch{}
  window.SpeechSynthesisUtterance=Utterance;
  window.__dazaSpoken=spoken;
 });
 await page.goto('http://127.0.0.1:'+server.address().port+'/preview/daza-g');
 await page.waitForFunction(()=>document.querySelector('.fann-room')?.dataset.renderer==='3d',null,{timeout:45000});
 for(const id of ['nod','mouth','breathe']){
  const button=page.locator('[data-daza-action="'+id+'"]');
  assert.equal(await button.getAttribute('data-daza-availability'),'missing');
  assert.equal(await button.getAttribute('aria-disabled'),'true');
  await button.click({force:true});
  assert.match(await page.locator('.daza-preview-note').innerText(),/无此动作/);
  assert.equal(await page.locator('.fann-room').getAttribute('data-daza-preview'),null);
 }
 assert.equal(await page.locator('.fann-room').getAttribute('data-daza-jaw'),'missing');
 await page.locator('[data-daza-action="think"]').click();
 await page.waitForFunction(()=>{
  const room=document.querySelector('.fann-room');
  const yaw=Number(room?.dataset.dazaYaw);
  return room?.dataset.dazaGesture==='think'&&room.dataset.dazaGestureSource==='preview'&&room.dataset.dazaClip==='Think'&&Number.isFinite(yaw)&&Math.abs(yaw)<0.8;
 },null,{timeout:6000});
 assert.match(await page.locator('.daza-preview-note').innerText(),/思考/);
 assert.notEqual(await page.locator('.fann-chat').getAttribute('data-presence'),'querying');
 await page.locator('[data-daza-action="explain"]').click();
 await page.waitForFunction(()=>{
  const room=document.querySelector('.fann-room');
  return room?.dataset.dazaGesture==='explain'&&room.dataset.dazaClip==='Talk';
 });
 assert.match(await page.locator('.daza-preview-note').innerText(),/讲解/);
 await page.locator('[data-daza-action="welcome"]').click();
 await page.waitForFunction(()=>{
  const room=document.querySelector('.fann-room');
  return room?.dataset.dazaGesture==='welcome'&&room.dataset.dazaClip==='Wave';
 });
 for(const [id,pose,clip] of [['point','point','Point'],['sorry','sorry','Shrug'],['ack','ack','Ack'],['ready','ready','Ready']]){
  const button=page.locator('[data-daza-action="'+id+'"]');
  assert.equal(await button.getAttribute('data-daza-availability'),'clip');
  assert.equal(await button.getAttribute('aria-disabled'),null);
  await button.click();
  await page.waitForFunction(expected=>{
   const room=document.querySelector('.fann-room');
   return room?.dataset.dazaGesture===expected.pose&&room.dataset.dazaClip===expected.clip&&room.dataset.dazaGestureSource==='preview';
  },{pose,clip},{timeout:6000});
  assert.match(await page.locator('.daza-preview-note').innerText(),/手动预览/);
  assert.notEqual(await page.locator('.fann-chat').getAttribute('data-presence'),'querying');
 }
 await page.locator('[data-daza-action="idle"]').click();
 await page.locator('[data-daza-action="closeup"]').click();
 await page.waitForFunction(()=>document.querySelector('.fann-room')?.dataset.dazaCamera==='closeup'&&/机位/.test(document.querySelector('.daza-preview-note')?.textContent||''));
 await page.locator('[data-daza-action="full"]').click();
 await page.waitForFunction(()=>!document.querySelector('.fann-room')?.dataset.dazaCamera&&/全身机位/.test(document.querySelector('.daza-preview-note')?.textContent||''));
 await page.locator('[data-daza-action="idle"]').click();
 await page.locator('[data-daza-action="walk"]').click();
 await page.waitForFunction(()=>document.querySelector('.fann-room')?.dataset.dazaClip==='Walk',null,{timeout:8000});
 await page.locator('[data-daza-action="idle"]').click();
 await page.locator('[data-daza-action="talk"]').click();
 await page.waitForFunction(()=>document.querySelector('.fann-room')?.dataset.conversation==='open');
 await page.evaluate(()=>{
  const chat=document.querySelector('.fann-chat');
  chat.dataset.presence='querying';
  const bubble=document.createElement('div');
  bubble.className='fann-bubble';
  bubble.textContent='正在读取本次查询的最新进度，并整理回答…';
  document.querySelector('.fann-chat-messages').append(bubble);
 });
 await page.waitForTimeout(180);
 assert.notEqual(await page.locator('.fann-room').getAttribute('data-daza-gesture'),'think');
 await page.waitForFunction(()=>document.querySelector('.fann-room')?.dataset.dazaGesture==='think'&&document.querySelector('.fann-room')?.dataset.dazaClip==='Think',null,{timeout:3000});
 assert.match(await page.locator('.daza-preview-note').innerText(),/不表示已经调用了模型/);
 await page.evaluate(()=>{
  const chat=document.querySelector('.fann-chat');
  const bubble=[...document.querySelectorAll('.fann-chat-messages .fann-bubble:not(.user)')].at(-1);
  bubble.textContent='当前制作 2 条。任务数据直接统计 · 本次未调用模型';
  chat.dataset.presence='idle';
 });
 await page.waitForFunction(()=>/没有调用模型/.test(document.querySelector('.daza-preview-note')?.textContent||'')&&document.querySelector('.fann-room')?.dataset.dazaGesture==='ack'&&document.querySelector('.fann-room')?.dataset.dazaClip==='Ack');
 const spoken=await page.evaluate(()=>window.__dazaSpoken||[]);
 const speechState=await page.locator('.fann-room').getAttribute('data-daza-speech');
 assert.match(speechState||'',/browser|unconfigured/);
 if(spoken.length){
  assert.match(spoken.join('\n'),/当前制作/);
  assert.doesNotMatch(spoken.join('\n'),/未调用模型/);
 }
 await page.evaluate(()=>{
  document.querySelector('.fann-chat').dataset.presence='querying';
  [...document.querySelectorAll('.fann-chat-messages .fann-bubble:not(.user)')].at(-1).textContent='正在读取本次查询的最新进度，并整理回答…';
 });
 await page.waitForTimeout(140);
 await page.evaluate(()=>{
  const chat=document.querySelector('.fann-chat');
  [...chat.querySelectorAll('.fann-bubble:not(.user)')].at(-1).textContent='尚未加载 BYOK 新版后台，本次没有发送模型问题。请先启动新版工作室，再刷新页面。';
  chat.dataset.presence='idle';
 });
 await page.waitForFunction(()=>{
  const room=document.querySelector('.fann-room');
  return room?.dataset.dazaAnswerKind==='unavailable'&&room.dataset.dazaGesture!=='explain'&&room.dataset.dazaGesture!=='think';
 },null,{timeout:3000});
 assert.notEqual(await page.locator('.fann-room').getAttribute('data-daza-gesture'),'think');
 const after=await page.evaluate(()=>window.__dazaSpoken||[]);
 assert.equal(after.some(line=>/尚未加载 BYOK|BYOK 模型尚不可用/.test(line)),false);
 assert.equal(await page.locator('.fann-room').getAttribute('data-daza-jaw'),'missing');
 assert.deepEqual(errors,[]);
});

test('cloud UI, not the Mac and not real business data: a statistics question uses the loaded snapshot when the reread fails',{timeout:120000},async t=>{
 const at=NOW();
 const data={version:1,status:'ok',observed_at:at,works:[],topics_status:'ok',topics_observed_at:at,topics:[],production_status:'ok',production_observed_at:at,production:[{id:'job-1',title:'一条正在制作',updated_at:at,production_workspace:{section:'in_progress',sections:['in_progress'],label:'正在制作',updated_at:at,progress:{}},stages:{production:{state:'in_progress',active:true,updated_at:at}}}]};
 let fail=false,hold=true,models=0;
 const getSnapshot=()=>{if(fail)throw new Error('upstream down');return data;};
 getSnapshot.remembered=()=>hold?data:null;
 getSnapshot.askAssistant=async()=>{models++;const error=new Error('byok_not_configured');error.code='byok_not_configured';throw error;};
 const server=createStudioServer({getSnapshot});
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 t.after(async()=>{await new Promise(resolve=>server.close(resolve));});
 const page=await browser.newPage({viewport:{width:1440,height:900}});
 t.after(()=>page.close());
 const errors=[],posts=[];
 page.on('pageerror',error=>errors.push(error.message));
 page.on('console',message=>{if(message.type()==='error'&&!/status of 503/.test(message.text()))errors.push(message.text());});
 page.on('request',request=>{if(request.method()==='POST'&&request.url().includes('/api/studio/assistant'))posts.push(request.postDataJSON());});
 await page.goto('http://127.0.0.1:'+server.address().port+'/');
 await page.waitForFunction(()=>document.documentElement.dataset.candidate==='daza-g'&&document.querySelector('[data-supervision="daza-g"]')&&document.querySelector('.fann-room')?.dataset.renderer==='3d'&&document.querySelector('.fann-room')?.dataset.dazaModel==='daza-g'&&document.querySelector('[data-field="current"]')?.dataset.count==='1',null,{timeout:45000});
 fail=true;
 await page.locator('.fann-room').click({position:{x:40,y:36}});
 await page.waitForFunction(()=>document.querySelector('.fann-chat')?.hidden===false);
 await page.evaluate(()=>{
  const room=document.querySelector('.fann-room');
  window.__dazaGestures=[];
  new MutationObserver(()=>window.__dazaGestures.push(room.dataset.dazaGesture||'')).observe(room,{attributes:true,attributeFilter:['data-daza-gesture','data-daza-answer-kind']});
 });
 await page.locator('.fann-chat-form input').fill('现在有多少个在制作？');
 await page.locator('.fann-chat-form button').click();
 await page.waitForFunction(()=>/本次未调用模型/.test(document.querySelector('.fann-chat-messages')?.innerText||'')&&/当前制作：1/.test(document.querySelector('.fann-chat-messages')?.innerText||''),null,{timeout:15000});
 assert.equal(posts.at(-1)?.displayed_read,true);
 assert.equal(models,0);
 assert.doesNotMatch(await page.locator('.fann-chat-messages').innerText(),/本次未能取得最新数据/);
 await page.waitForFunction(()=>{
  const room=document.querySelector('.fann-room');
  const seen=window.__dazaGestures||[];
  return room?.dataset.dazaAnswerKind==='statistics'&&(room.dataset.dazaGesture==='ack'||seen.includes('ack'));
 },null,{timeout:4000});
 hold=false;
 await page.locator('.fann-chat-form input').fill('现在有多少个在制作？');
 await page.locator('.fann-chat-form button').click();
 await page.waitForFunction(()=>/本次未能取得最新数据/.test(document.querySelector('.fann-chat-messages')?.innerText||''),null,{timeout:15000});
 await page.waitForFunction(()=>{
  const room=document.querySelector('.fann-room');
  return room?.dataset.dazaAnswerKind==='unavailable'&&room.dataset.dazaGesture!=='explain'&&room.dataset.dazaClip!=='Talk';
 },null,{timeout:4000});
 hold=true;
 await page.locator('.fann-chat-form input').fill('为什么这条还在？');
 await page.locator('.fann-chat-form button').click();
 await page.waitForFunction(()=>/请先填写 API Key 并保存配置/.test(document.querySelector('.fann-chat-messages')?.innerText||''),null,{timeout:15000});
 assert.equal(models,1);
 const bubbles=await page.locator('.fann-chat-messages').innerText();
 assert.match(bubbles,/请先填写 API Key 并保存配置/);
 assert.equal((bubbles.match(/本次未能取得最新数据/g)||[]).length,1);
 assert.deepEqual(errors,[]);
});
