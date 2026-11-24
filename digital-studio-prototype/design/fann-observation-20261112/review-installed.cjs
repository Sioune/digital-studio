'use strict';
const {chromium}=require('playwright'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({headless:true,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
 try{
  const page=await browser.newPage({viewport:{width:1500,height:1000}}),errors=[];page.on('pageerror',e=>errors.push(e.message));
  const hashes={};
  for(const name of ['fann-3d.js','fann-motion-controller.js']){
   const response=await page.request.get('http://127.0.0.1:18810/'+name);assert.equal(response.status(),200);
   hashes[name]=crypto.createHash('sha256').update(await response.body()).digest('hex');
   assert.equal(hashes[name],crypto.createHash('sha256').update(fs.readFileSync(path.resolve(__dirname,'../../dist',name))).digest('hex'));
  }
  await page.goto('http://127.0.0.1:18810/',{waitUntil:'domcontentloaded'});await page.locator('.screen-hit[data-stage="topics"]').click();
  await page.waitForFunction(()=>document.querySelector('.fann-room')?.dataset.renderer==='3d'&&document.querySelector('.fann-room')?.dataset.fann3dState==='idle',null,{timeout:45000});
  await page.waitForTimeout(2200);await page.screenshot({path:path.join(__dirname,'review/formal-idle.png')});
  await page.locator('.fann-room').click();await page.locator('.fann-chat').waitFor({state:'visible'});
  await page.waitForFunction(()=>document.querySelector('.fann-room')?.dataset.fann3dState==='listen',null,{timeout:12000});
  await page.screenshot({path:path.join(__dirname,'review/formal-listen.png')});assert.deepEqual(errors,[]);
  const report={verified_at:new Date().toISOString(),base:'http://127.0.0.1:18810/',hashes,renderer:await page.locator('.fann-room').getAttribute('data-renderer'),dialogueVisible:await page.locator('.fann-chat').isVisible(),errors};
  fs.writeFileSync(path.join(__dirname,'review/formal-report.json'),JSON.stringify(report,null,2));console.log(JSON.stringify(report));
 }finally{await browser.close()}
})().catch(e=>{console.error(e.stack);process.exitCode=1});
