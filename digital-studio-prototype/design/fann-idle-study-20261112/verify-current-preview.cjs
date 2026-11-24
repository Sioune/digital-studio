'use strict';
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({headless:true,args:['--use-gl=angle','--use-angle=swiftshader']});
 try{
  const page=await browser.newPage({viewport:{width:1500,height:1000}}),errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto('http://127.0.0.1:18813/#idleqa=1&arms=0&ground=0&expressive=1');
  await page.locator('.screen-hit[data-stage="production"]').click();
  await page.waitForFunction(()=>{const e=document.querySelector('.fann-room');return e?.dataset.renderer==='3d'&&e.dataset.idleQa&&JSON.parse(e.dataset.idleQa).mode==='idle'},null,{timeout:45000});
  await page.waitForTimeout(2200);
  const a=await page.locator('.fann-room').evaluate(e=>JSON.parse(e.dataset.idleQa));
  await page.waitForTimeout(1700);
  const b=await page.locator('.fann-room').evaluate(e=>JSON.parse(e.dataset.idleQa));
  assert.ok(b.time>a.time);assert.ok(a.head&&b.head&&a.spine&&b.spine);assert.notDeepEqual(a.head,b.head);
  await page.locator('#sb-cycle').click();await page.waitForTimeout(300);
  const paused=await page.locator('.fann-room').evaluate(e=>JSON.parse(e.dataset.idleQa));await page.waitForTimeout(900);
  const still=await page.locator('.fann-room').evaluate(e=>JSON.parse(e.dataset.idleQa));assert.equal(still.time,paused.time);assert.deepEqual(still.head,paused.head);
  await page.locator('#sb-cycle').click();await page.locator('.zone-plaque[data-stage="analysis"]').click();
  await page.waitForFunction(()=>document.querySelector('.fann-room')?.dataset.fann3dState==='walk',null,{timeout:20000});
  await page.locator('.focus-close').click();await page.locator('.fann-room').click();await page.locator('.fann-chat').waitFor({state:'visible'});
  await page.waitForFunction(()=>['gesture','listen'].includes(document.querySelector('.fann-room')?.dataset.fann3dState),null,{timeout:12000});
  const samples=await page.locator('.fann-room').evaluate(e=>JSON.parse(e.dataset.idleHistory||'[]'));
  const modes=[...new Set(samples.map(x=>x.mode))];assert.ok(modes.includes('walk'));assert.ok(modes.includes('idle'));assert.ok(modes.some(x=>['gesture','listen'].includes(x)));assert.ok(samples.every(x=>Number.isFinite(x.strength)&&x.strength>=0&&x.strength<=1));
  assert.deepEqual(errors,[]);console.log(JSON.stringify({renderer:'3d',idleChanged:true,pauseStable:true,walkObserved:true,dialogueVisible:true,modes}));
 }finally{await browser.close()}
})().catch(e=>{console.error(e.message);process.exitCode=1});
