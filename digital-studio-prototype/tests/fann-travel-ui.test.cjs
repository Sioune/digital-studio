'use strict';
const enterPanorama=require('./helpers/enter-panorama.cjs');
const listenBrowser=require('./helpers/listen-browser.cjs');
// Exercise official live-mode timing/hold wiring; mesh-level gait comparison
// lives in the independent footplant candidate with actual WebGL measurement.
const {test,before,after}=require('node:test'),assert=require('node:assert/strict'),{chromium}=require('playwright');
const {createStudioServer}=require('../studio-server.cjs');
let browser,server,base;
const snapshot=()=>{const at=new Date().toISOString();return {version:1,status:'ok',observed_at:at,works:[],topics_status:'ok',topics_observed_at:at,topics:[],production_status:'ok',production_observed_at:at,production:[]}};
before(async()=>{server=createStudioServer({getSnapshot:snapshot});await listenBrowser(server);base='http://127.0.0.1:'+server.address().port;browser=await chromium.launch({headless:true})});
after(async()=>{await browser?.close();if(server)await new Promise(r=>server.close(r))});
async function pageFor(t,stage){const page=await browser.newPage({viewport:{width:1500,height:1000}});t.after(()=>page.close());await page.route('**/fann-3d.js',r=>r.abort());await page.goto(base);await page.waitForFunction(()=>document.querySelector('.app')?.dataset.sync==='ready');await enterPanorama(page);await page.locator('.screen-hit[data-stage="'+stage+'"]').click();return page}
async function idle(page){await page.waitForFunction(()=>document.querySelector('.fann-room')?.dataset.motion==='idle')}
async function timing(page){return page.evaluate(()=>{const room=document.querySelector('.fann-room'),mini=document.querySelector('.fann-mini');return {room:parseFloat(room.style.getPropertyValue('--fann-room-duration')),mini:parseFloat(mini.style.transitionDuration),motion:room.dataset.motion,stage:room.dataset.stage,left:parseFloat(room.style.left)}})}
async function initialTiming(page,stage){let ready,held;const received=new Promise(r=>{ready=r});await page.route('**/api/studio/live',route=>{held=route;ready()});await page.locator('.zone-plaque[data-stage="'+stage+'"]').click();await received;const result=await timing(page);await held.fulfill({status:200,contentType:'application/json',body:JSON.stringify(snapshot())});await page.unroute('**/api/studio/live');return result}

test('official neighboring and cross-room trips use measured route duration and synchronize the panorama timing',async t=>{
 const near=await pageFor(t,'archive');await idle(near);const a=await initialTiming(near,'production');assert.equal(a.motion,'walk');assert.equal(a.room,a.mini);assert.ok(a.room<2200);assert.equal(a.stage,'production');
 const far=await pageFor(t,'topics');await idle(far);const b=await initialTiming(far,'analysis');assert.equal(b.room,b.mini);assert.ok(b.room>a.room*3.8);assert.ok(b.room>2200);assert.equal(b.left,78);
 const calibration=await far.evaluate(()=>({stride:window.StudioFannTravelTiming.calibration.measured_model_forward_stride,body:window.StudioFannTravelTiming.calibration.body_to_host.front}));assert.ok(calibration.stride>.57&&calibration.stride<.59);assert.ok(calibration.body>.99&&calibration.body<1.01);
});

test('official pause synchronously holds a moving CSS actor before the next browser frame and resume completes the same trip',async t=>{
 const page=await pageFor(t,'topics');await page.waitForFunction(()=>document.querySelector('.fann-room')?.dataset.motion==='walk');
 const held=await page.evaluate(()=>{const room=document.querySelector('.fann-room'),before=room.getBoundingClientRect().left;document.querySelector('#sb-cycle').click();return {before,after:room.getBoundingClientRect().left,pending:room.getAnimations({subtree:true}).some(a=>a.pending),paused:document.querySelector('.studio-board').classList.contains('zone-paused')}});
 assert.equal(held.paused,true);assert.equal(held.pending,false);assert.ok(Math.abs(held.after-held.before)<=.5);
 await page.waitForTimeout(350);const after=await page.locator('.fann-room').evaluate(n=>n.getBoundingClientRect().left);assert.ok(Math.abs(after-held.after)<=.5);
 await page.getByRole('button',{name:'播放任务轮播',exact:true}).click();await idle(page);const target=await timing(page);assert.equal(target.stage,'topics');assert.equal(target.left,22);
});
