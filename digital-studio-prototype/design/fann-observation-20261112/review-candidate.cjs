'use strict';
const {chromium}=require('playwright'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({headless:true,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
 const output=path.join(__dirname,'review');fs.mkdirSync(output,{recursive:true});
 const context=await browser.newContext({viewport:{width:1500,height:1000},recordVideo:{dir:output,size:{width:1500,height:1000}}});
 const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
 let renderer=fs.readFileSync(path.join(__dirname,'candidate-renderer.js'),'utf8');
 renderer=renderer.replace('lastView={...view,observation};',`lastView={...view,observation};globalThis.fannObservationSamples??=[];globalThis.fannObservationSamples.push({mode:view.mode,time:view.idleTime,observation,paused:ambientPaused,x:sample?.x});if(globalThis.fannObservationSamples.length>3000)globalThis.fannObservationSamples.shift();`);
 await page.route('**/fann-3d.js',r=>r.fulfill({contentType:'text/javascript',body:renderer}));
 await page.route('**/fann-motion-controller.js',r=>r.fulfill({contentType:'text/javascript',body:fs.readFileSync(path.join(__dirname,'candidate-controller.cjs'))}));
 try{
  await page.goto('http://127.0.0.1:18810/',{waitUntil:'domcontentloaded'});
  await page.locator('.screen-hit[data-stage="topics"]').click();
  await page.waitForFunction(()=>document.querySelector('.fann-room')?.dataset.renderer==='3d'&&globalThis.fannObservationSamples?.at(-1)?.mode==='idle',null,{timeout:45000});
  await page.waitForTimeout(1500);await page.screenshot({path:path.join(output,'idle-a.png')});
  await page.waitForTimeout(3500);await page.screenshot({path:path.join(output,'idle-b.png')});
  const before=await page.evaluate(()=>globalThis.fannObservationSamples.at(-1));
  await page.locator('#sb-cycle').click();await page.waitForTimeout(250);
  const frozen=await page.evaluate(()=>globalThis.fannObservationSamples.at(-1));await page.waitForTimeout(800);
  const still=await page.evaluate(()=>globalThis.fannObservationSamples.at(-1));assert.deepEqual(still.observation,frozen.observation);assert.equal(still.time,frozen.time);
  await page.locator('#sb-cycle').click();
  await page.locator('.zone-plaque[data-stage="analysis"]').click();await page.locator('.focus-close').click();
  await page.waitForFunction(()=>document.querySelector('.fann-room')?.dataset.fann3dState==='walk',null,{timeout:20000});
  await page.waitForTimeout(500);await page.screenshot({path:path.join(output,'walking.png')});
  await page.locator('.fann-room').click();await page.locator('.fann-chat').waitFor({state:'visible'});
  await page.waitForFunction(()=>globalThis.fannObservationSamples?.at(-1)?.mode==='listen',null,{timeout:15000});
  await page.waitForTimeout(1500);await page.screenshot({path:path.join(output,'listening.png')});
  const report=await page.evaluate(()=>{
   const samples=globalThis.fannObservationSamples;
   return {renderer:document.querySelector('.fann-room').dataset.renderer,modes:[...new Set(samples.map(s=>s.mode))],frames:samples.length,idleSamples:samples.filter(s=>s.mode==='idle').length,walkSamples:samples.filter(s=>s.mode==='walk').length,listenSamples:samples.filter(s=>s.mode==='listen').length,finite:samples.every(s=>Object.values(s.observation).every(Number.isFinite)),body:document.querySelector('#demo-summary')?.textContent};
  });
  assert.ok(before.observation.headYaw!==0);assert.ok(report.walkSamples>0&&report.listenSamples>0&&report.finite);assert.deepEqual(errors,[]);
  fs.writeFileSync(path.join(output,'report.json'),JSON.stringify({...report,pauseStable:true,errors},null,2));console.log(JSON.stringify({...report,pauseStable:true,errors}));
 }finally{
  const video=page.video();await context.close();const file=await video.path();fs.copyFileSync(file,path.join(output,'Fann-observation-preview.webm'));await browser.close();
 }
})().catch(e=>{console.error(e.stack);process.exitCode=1});
