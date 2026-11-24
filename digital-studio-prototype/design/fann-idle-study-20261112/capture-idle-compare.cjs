'use strict';
// Read-only local rendering comparison; stores only the Fann canvas frames.
const {chromium}=require('playwright');const fs=require('node:fs/promises');const path=require('node:path');
(async()=>{const root=path.join(__dirname,'compare-frames');await fs.mkdir(path.join(root,'current'),{recursive:true});await fs.mkdir(path.join(root,'candidate'),{recursive:true});const browser=await chromium.launch({headless:true,args:['--use-gl=angle','--use-angle=swiftshader']});try{
 const context=await browser.newContext({viewport:{width:1500,height:1000}});const left=await context.newPage(),right=await context.newPage();
 await Promise.all([left.goto('http://127.0.0.1:18810/'),right.goto('http://127.0.0.1:18813/#arms=0&ground=0&expressive=1')]);
 for(const p of [left,right]){await p.locator('.screen-hit[data-stage="production"]').click();await p.waitForFunction(()=>document.querySelector('.fann-room')?.dataset.renderer==='3d',null,{timeout:45000});await p.locator('.fann-room').click();await p.waitForFunction(()=>document.querySelector('.fann-room')?.dataset.fann3dState==='listen',null,{timeout:20000})}
 const l=left.locator('.fann-room .fann-3d-canvas'),r=right.locator('.fann-room .fann-3d-canvas');
 const times=[];for(let i=0;i<24;i++){const start=Date.now(),n=String(i).padStart(3,'0');await Promise.all([l.screenshot({path:path.join(root,'current',n+'.png')}),r.screenshot({path:path.join(root,'candidate',n+'.png')})]);times.push(Date.now()-start);await new Promise(resolve=>setTimeout(resolve,200));}
 console.log(JSON.stringify({frames:times.length,minCaptureMs:Math.min(...times),maxCaptureMs:Math.max(...times),note:'frame durations are sampled approximations'}));
 }finally{await browser.close()}})().catch(e=>{console.error(e.message);process.exitCode=1});
