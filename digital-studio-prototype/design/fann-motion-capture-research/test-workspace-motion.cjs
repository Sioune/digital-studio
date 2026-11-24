'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {chromium}=require('playwright');
const {createStudioServer}=require('../../studio-server.cjs');

(async()=>{
 const base=path.resolve(__dirname,'../..');
 const bytes=fs.readFileSync(path.join(__dirname,'Fann-turn-clips-research.glb'));
 const renderer=fs.readFileSync(path.join(__dirname,'layered-turn-renderer.js'));
 let target='production';
 const server=createStudioServer({getSnapshot:()=>{const now=new Date().toISOString(),ids=['topics','production','archive','publish','analysis'];return {version:1,status:'ok',observed_at:now,works:[{id:'qa',title:'模拟任务',updated_at:now,stages:Object.fromEntries(ids.map(id=>[id,{state:id===target?'blocked':'unknown',active:id===target,updated_at:now}])),publish:{target_platforms:[],platforms:[]},analysis:{records:[]}}]}}});
 const original=server.listeners('request')[0];server.removeListener('request',original);
 server.on('request',(req,res)=>{
  if(req.url==='/fann-3d.glb'){res.writeHead(200,{'Content-Type':'model/gltf-binary','Content-Length':bytes.length,'Cache-Control':'no-store'});res.end(bytes);return}
  if(req.url==='/fann-3d.js'){res.writeHead(200,{'Content-Type':'text/javascript; charset=utf-8','Content-Length':renderer.length,'Cache-Control':'no-store'});res.end(renderer);return}
  original(req,res);
 });
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const browser=await chromium.launch({headless:true,args:['--enable-webgl','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
 try{
  const page=await browser.newPage({viewport:{width:1200,height:800}}),events=[];
  page.on('pageerror',e=>events.push('pageerror: '+e.message));
  page.on('requestfinished',r=>{if(r.url().endsWith('/fann-3d.glb'))events.push('model-request-finished')});
  await page.route('**/*',r=>r.request().resourceType()==='image'?r.abort():r.continue());
  await page.goto(`http://127.0.0.1:${server.address().port}/#motionqa=1`,{waitUntil:'domcontentloaded',timeout:90000});
  await page.evaluate(()=>{const hit=document.querySelector('[data-id=workflow]');hit.focus();hit.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true}))});
  try{await page.waitForFunction(()=>document.querySelector('.fann-room')?.dataset.renderer==='3d'||window.fannMotionQAError,null,{timeout:90000})}catch{}
  const state=await page.evaluate(()=>({load:window.fannMotionQALoad||null,error:window.fannMotionQAError||null,frames:window.fannMotionQA?.length??null,room:{...document.querySelector('.fann-room')?.dataset}}));
  console.log(JSON.stringify({state,events}));
  assert.equal(state.error,null);assert.equal(state.room.renderer,'3d','workspace must actually render the model');
  await page.waitForFunction(()=>window.fannMotionQA?.length>=5,null,{timeout:30000});
  await page.waitForFunction(()=>document.querySelector('.fann-room')?.dataset.stage==='production',null,{timeout:30000});
  target='publish';await page.evaluate(()=>{window.fannMotionQA.length=0;[...document.querySelectorAll('button')].find(b=>b.textContent==='刷新数据').click()});
  await page.waitForFunction(()=>document.querySelector('.fann-room')?.dataset.stage==='publish',null,{timeout:30000});
  await page.waitForTimeout(12000);
  const samples=await page.evaluate(()=>window.fannMotionQA);
  const result={count:samples.length,modes:[...new Set(samples.map(s=>s.mode))],turnSamples:samples.filter(s=>s.turnWeight>.03).length,bounds:samples.filter(s=>s.extent).length,first:samples[0],last:samples.at(-1)};
  fs.writeFileSync(path.join(__dirname,'workspace-motion-samples-light.json'),JSON.stringify({type:'simulated-data-isolated-browser',result,samples},null,2));
  console.log(JSON.stringify(result));
  assert.ok(samples.length>=5,'need usable samples');assert.ok(result.turnSamples>0,'turn overlay must actually run');
  const stepping=samples.filter(s=>s.walkWeight>.5);
  assert.ok(stepping.length>=2,'walking blend must be visible');
  assert.ok(Math.max(...stepping.map(s=>s.phase))-Math.min(...stepping.map(s=>s.phase))>.1,'walking phase must advance');
  assert.ok(Math.abs(samples.at(-1).host.left-samples[0].host.left)>30,'actor must travel between screens');
 }finally{await browser.close();await new Promise(r=>server.close(r));}
})().catch(e=>{console.error(e);process.exitCode=1});
