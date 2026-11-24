'use strict';
const {chromium}=require('playwright');const fs=require('node:fs/promises');const path=require('node:path');
(async()=>{const dir=path.join(__dirname,'recordings');await fs.mkdir(dir,{recursive:true});const browser=await chromium.launch({headless:true,args:['--use-gl=angle','--use-angle=swiftshader']});try{
 const results={};for(const [name,url] of [['current','http://127.0.0.1:18810/'],['candidate','http://127.0.0.1:18813/#arms=0&ground=0&expressive=1']]){
  const c=await browser.newContext({viewport:{width:1500,height:1000},recordVideo:{dir,size:{width:1500,height:1000}}});const page=await c.newPage(),created=Date.now();await page.goto(url);await page.locator('.screen-hit[data-stage="production"]').click();await page.waitForFunction(()=>document.querySelector('.fann-room')?.dataset.renderer==='3d',null,{timeout:45000});await page.locator('.fann-room').click();await page.waitForFunction(()=>document.querySelector('.fann-room')?.dataset.fann3dState==='listen',null,{timeout:20000});
  const rect=await page.locator('.fann-room .fann-3d-canvas').boundingBox(),start=(Date.now()-created)/1000;await page.waitForTimeout(8000);const video=page.video();await c.close();results[name]={file:await video.path(),start,rect};
 }await fs.writeFile(path.join(dir,'recording-metadata.json'),JSON.stringify(results,null,2));console.log(JSON.stringify(results));
 }finally{await browser.close()}})().catch(e=>{console.error(e.message);process.exitCode=1});
