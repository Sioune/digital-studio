'use strict';
require('./helpers/auto-panorama.cjs');
const listenBrowser=require('./helpers/listen-browser.cjs');
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const {createStudioServer}=require('../studio-server.cjs');

test('resuming after a deadline-expired pause cannot leave Fann stuck walking forever',async()=>{
 const server=createStudioServer({getSnapshot:()=>{const now=new Date().toISOString();return {version:1,status:'ok',observed_at:now,works:[{id:'active-publish',title:'当前发布异常',stages:{publish:{state:'blocked',active:true,updated_at:now}},publish:{platforms:[]},analysis:{records:[]}}]}}});
 await listenBrowser(server);const browser=await chromium.launch({headless:true});
 try{
  const page=await browser.newPage({viewport:{width:1500,height:1000}});await page.goto('http://127.0.0.1:'+server.address().port);
  await page.waitForFunction(()=>document.querySelector('.fann-mini')?.dataset.stage==='publish');await page.locator('.screen-hit[data-stage="production"]').click();await page.waitForFunction(()=>document.querySelector('.fann-room')?.dataset.motion==='walk');
  // A busy main thread can pass the 2.2 s CSS movement deadline before the
  // timer callback is dispatched. Pause cancels that queued timer, leaving a
  // genuine zero-remaining movement that resume must explicitly settle.
  const paused=await page.evaluate(()=>{const started=performance.now();while(performance.now()-started<2500){}document.querySelector('#sb-cycle').click();return {motion:document.querySelector('.fann-room').dataset.motion,paused:document.querySelector('.studio-board').classList.contains('zone-paused')}});
  assert.equal(paused.paused,true);assert.equal(paused.motion,'walk');
  await page.locator('#sb-cycle').click();await page.waitForFunction(()=>document.querySelector('.fann-room')?.dataset.motion==='idle');assert.equal(await page.locator('.fann-room').getAttribute('data-stage'),'production');
 }finally{await browser.close();await new Promise(resolve=>server.close(resolve))}
});
