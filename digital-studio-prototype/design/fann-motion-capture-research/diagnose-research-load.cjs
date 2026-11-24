'use strict';
const {chromium}=require('playwright'),fs=require('node:fs'),path=require('node:path');
(async()=>{
 const browser=await chromium.launch({headless:true,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
 try{
  const page=await browser.newPage({viewport:{width:1280,height:800}}),events=[];
  page.on('pageerror',e=>events.push('pageerror: '+e.message));
  page.on('console',m=>{if(m.type()==='error')events.push('console: '+m.text())});
  page.on('response',r=>{if(r.status()>=400||r.url().includes('fann-3d'))events.push('response: '+r.status()+' '+new URL(r.url()).pathname)});
  page.on('requestfailed',r=>events.push('requestfailed: '+new URL(r.url()).pathname+' '+r.failure()?.errorText));
  page.on('requestfinished',r=>{if(r.url().includes('fann-3d.glb'))events.push('model download finished')});
  if(process.env.FANN_QA_BLOCK_COVERS==='1')await page.route('**/api/studio/cover/**',route=>route.abort());
  if(process.env.FANN_QA_ISOLATE==='1')await page.route('**/*',route=>{
   const request=route.request(),url=new URL(request.url());
   if(request.resourceType()==='image'||url.pathname==='/api/studio/live')return route.abort();
   return route.continue();
  });
  if(process.env.FANN_QA_LOCAL_MODEL==='1')await page.route('**/fann-3d.glb',route=>route.fulfill({status:200,contentType:'model/gltf-binary',body:fs.readFileSync(path.join(__dirname,'Fann-turn-clips-research.glb'))}));
  await page.goto('http://127.0.0.1:18773/#motionqa=1',{waitUntil:'domcontentloaded',timeout:90000});
  const moduleResult=await page.evaluate(async()=>{try{const mod=await import('/fann-3d.js');return {ok:true,exports:Object.keys(mod)}}catch(error){return {ok:false,error:String(error?.stack||error)}}});
  console.log('module:',JSON.stringify(moduleResult));
  await page.locator('[data-id=workflow]').first().focus();await page.keyboard.press('Enter');
  try{await page.waitForFunction(()=>window.fannMotionQAError||document.querySelector('.fann-room')?.dataset.renderer==='3d',{timeout:60000})}catch{}
  console.log(JSON.stringify(await page.evaluate(()=>({load:window.fannMotionQALoad||null,error:window.fannMotionQAError||null,frames:window.fannMotionQA?.length??null,room:{...document.querySelector('.fann-room')?.dataset},canvas:document.querySelectorAll('.fann-3d-canvas').length})),null,2));
  console.log(JSON.stringify(events,null,2));
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
