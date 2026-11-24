'use strict';
const {chromium}=require('playwright'),{createPreviewServer}=require('../fann-footplant-20261111/preview-server.cjs'),assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path');
(async()=>{const server=createPreviewServer();await new Promise(r=>server.listen(0,'127.0.0.1',r));const browser=await chromium.launch({headless:true,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
 try{const page=await browser.newPage({viewport:{width:1300,height:850}}),errors=[];page.on('pageerror',e=>errors.push(e.message));await page.goto(`http://127.0.0.1:${server.address().port}/turn-clips`);await page.locator('button[data-clip=left]').waitFor({state:'visible'});await page.waitForFunction(()=>!document.querySelector('button[data-clip=left]').disabled,{timeout:25000});
 const state=()=>page.locator('#stage').evaluate(e=>({x:+e.dataset.hipX,z:+e.dataset.hipZ,heading:+e.dataset.heading,transition:e.dataset.transition,clip:e.dataset.clip}));
 const delta=(a,b)=>({position:Math.hypot(a.x-b.x,a.z-b.z),heading:Math.abs(Math.atan2(Math.sin(a.heading-b.heading),Math.cos(a.heading-b.heading)))});
 const results=[];
 for(const direction of ['left','right']){
  await page.locator('button[data-clip=reset]').click();await page.waitForFunction(()=>document.querySelector('#stage').dataset.clip==='idle'&&document.querySelector('#stage').dataset.transition==='idle');
  await page.locator(`button[data-clip=${direction}]`).click();await page.waitForFunction(()=>/播放完成|实验边界/.test(document.querySelector('#status').textContent),{timeout:12000});const end=await state();
  await page.locator('button[data-clip=idle]').click();await page.waitForFunction(()=>document.querySelector('#stage').dataset.transition==='active'&&document.querySelector('#stage').dataset.clip==='idle',{timeout:8000});await page.waitForFunction(()=>document.querySelector('#stage').dataset.transition==='idle',{timeout:8000});const settled=await state();const d=delta(end,settled);results.push({direction,end,settled,...d});assert.ok(d.position<.025,`${direction}: hip position changed ${d.position}`);assert.ok(d.heading<.04,`${direction}: heading changed ${d.heading}`);
 }
 await page.locator('button[data-clip=left]').click();await page.waitForFunction(()=>document.querySelector('#stage').dataset.boundary==='reached',{timeout:12000});const boundary=await state();assert.ok(Math.abs(boundary.x)<=1.85001&&Math.abs(boundary.z)<=1.85001,'experimental hip anchor bounds');
 assert.deepEqual(errors,[]);const report={tested_at:new Date().toISOString(),scope:'research preview, horizontal hip anchor and heading only; experimental bounds are not real workspace boundaries; no foot contact verification',results,boundary,errors};await fs.writeFile(path.join(__dirname,'turn-preview-runtime-verification.json'),JSON.stringify(report,null,2));console.log(JSON.stringify(report,null,2));
 }finally{await browser.close();await new Promise(r=>server.close(r));}
})().catch(e=>{console.error(e.stack);process.exitCode=1});
