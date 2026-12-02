'use strict';
const enterPanorama=require('./helpers/enter-panorama.cjs');
const {test,before,after}=require('node:test'),assert=require('node:assert/strict'),{chromium}=require('playwright');
const {createStudioServer}=require('../studio-server.cjs'),listen=require('./helpers/listen-browser.cjs');
let browser,server,base,data;
function job(id,index=0,label='正在制作'){
 const at=new Date(Date.now()-index*10000).toISOString();
 return {id,title:'浏览连续性测试 '+id,updated_at:at,production_workspace:{section:'in_progress',sections:['in_progress'],label,updated_at:at},stages:{production:{state:'in_progress',active:true,updated_at:at}},stage_urls:{production:'https://topicv.replit.app/production?job='+id}};
}
function fixture(){const at=new Date().toISOString();return {version:1,status:'ok',observed_at:at,works:[],topics_status:'ok',topics_observed_at:at,topics:[],production_status:'ok',production_observed_at:at,production:Array.from({length:5},(_,i)=>job('browse-'+i,i))}}
before(async()=>{server=createStudioServer({getSnapshot:()=>data});await listen(server);base='http://127.0.0.1:'+server.address().port;browser=await chromium.launch()});
after(async()=>{await browser?.close();if(server)await new Promise(r=>server.close(r))});
const room=p=>p.locator('.zone-items[data-stage=production]');
const roomIds=p=>room(p).locator('[data-work-id]').evaluateAll(ns=>ns.map(n=>n.dataset.workId));
const miniIds=p=>p.locator('#screen-production .mini-content [data-work-id]').evaluateAll(ns=>ns.map(n=>n.dataset.workId));
async function ready(p){await p.waitForFunction(()=>document.querySelector('.app')?.dataset.sync==='ready');await enterPanorama(p)}
async function pageFor(t){data=fixture();const p=await browser.newPage({viewport:{width:1500,height:1000}});t.after(()=>p.close());await p.route('**/fann-3d.js',r=>r.abort());await p.goto(base);await ready(p);await p.locator('.app').evaluate(n=>n.classList.add('paused'));await p.locator('.screen-hit[data-stage=production]').click();await ready(p);return p}
async function step(p,direction=1){const monitor=room(p).locator('..');await monitor.focus();await p.keyboard.press(direction>0?'ArrowDown':'ArrowUp')}
async function refresh(p){await p.getByRole('button',{name:'刷新数据',exact:true}).evaluate(b=>b.click());await ready(p)}

test('odd-size screen queues end without repeating the first work beside the last',async t=>{
 const p=await pageFor(t);assert.deepEqual(await roomIds(p),['browse-0','browse-1']);await step(p);assert.deepEqual(await roomIds(p),['browse-2','browse-3']);await step(p);assert.deepEqual(await roomIds(p),['browse-4']);assert.deepEqual(await miniIds(p),['browse-4']);await step(p);assert.deepEqual(await roomIds(p),['browse-0','browse-1']);await step(p,-1);assert.deepEqual(await roomIds(p),['browse-4']);
});

test('freshly inserted earlier records do not replace the works being read',async t=>{
 const p=await pageFor(t);await step(p);assert.deepEqual(await roomIds(p),['browse-2','browse-3']);data.production.unshift(job('newest',-1));await refresh(p);assert.deepEqual(await roomIds(p),['browse-2','browse-3']);assert.deepEqual(await miniIds(p),await roomIds(p));
});

test('a new urgent work is pinned while the prior rotating work retains its place',async t=>{
 const p=await pageFor(t);await step(p);data.production.unshift(job('urgent',-1,'视频制作失败'));await refresh(p);assert.deepEqual(await roomIds(p),['urgent','browse-2']);assert.deepEqual(await miniIds(p),await roomIds(p));await step(p);assert.deepEqual(await roomIds(p),['urgent','browse-3']);
});

test('a removed anchor falls back to the other visible identity and source failure removes the queue',async t=>{
 const p=await pageFor(t);await step(p);data.production=data.production.filter(w=>w.id!=='browse-2');await refresh(p);assert.deepEqual(await roomIds(p),['browse-3','browse-4']);data.production_status='unavailable';await refresh(p);assert.deepEqual(await roomIds(p),[]);assert.deepEqual(await miniIds(p),[]);data=fixture();await refresh(p);assert.deepEqual(await roomIds(p),['browse-0','browse-1']);
});

test('panorama wheel and arrow keys browse the same queue without opening a room or rereading the source',async t=>{
 const p=await pageFor(t);await p.locator('#sb-close').click();await ready(p);let reads=0;p.on('request',r=>{if(r.url().endsWith('/api/studio/live'))reads++});const hit=p.locator('.screen-hit[data-stage=production]');await hit.hover();await p.mouse.wheel(0,120);await p.waitForTimeout(80);assert.deepEqual(await miniIds(p),['browse-2','browse-3']);assert.equal(await p.locator('.studio-board.open').count(),0);
 await hit.focus();await p.keyboard.press('ArrowDown');assert.deepEqual(await miniIds(p),['browse-4']);await p.keyboard.press('ArrowUp');assert.deepEqual(await miniIds(p),['browse-2','browse-3']);assert.equal(reads,0);await p.keyboard.press('Enter');await ready(p);assert.deepEqual(await roomIds(p),['browse-2','browse-3']);
});

test('browser zoom and horizontal scrolling are not consumed as room or panorama paging',async t=>{
 const p=await pageFor(t);for(const surface of ['room','panorama']){if(surface==='panorama'){await p.locator('#sb-close').click();await ready(p)}const target=surface==='room'?room(p).locator('..'):p.locator('.screen-hit[data-stage=production]'),before=await miniIds(p);
  for(const init of [{deltaY:120,ctrlKey:true},{deltaY:120,metaKey:true},{deltaY:20,deltaX:120},{deltaY:120,shiftKey:true}]){const consumed=await target.evaluate((n,init)=>{const e=new WheelEvent('wheel',{bubbles:true,cancelable:true,...init});n.dispatchEvent(e);return e.defaultPrevented},init);assert.equal(consumed,false,JSON.stringify({surface,...init}));assert.deepEqual(await miniIds(p),before)}
 }
});

test('tiny trackpad deltas accumulate, reversing direction clears residue and native wheel units still page',async t=>{
 const p=await pageFor(t);const target=room(p).locator('..');await target.evaluate(n=>{for(let i=0;i<3;i++)n.dispatchEvent(new WheelEvent('wheel',{deltaY:10,bubbles:true,cancelable:true}));n.dispatchEvent(new WheelEvent('wheel',{deltaY:-20,bubbles:true,cancelable:true}))});assert.deepEqual(await roomIds(p),['browse-0','browse-1']);await target.dispatchEvent('wheel',{deltaY:-20,bubbles:true,cancelable:true});assert.deepEqual(await roomIds(p),['browse-4']);await target.dispatchEvent('wheel',{deltaY:3,deltaMode:1,bubbles:true,cancelable:true});assert.deepEqual(await roomIds(p),['browse-0','browse-1']);
});

test('a multi-touch pinch and a cancelled touch gesture never page the monitor',async t=>{
 const p=await pageFor(t),monitor=room(p).locator('..');const result=await monitor.evaluate(n=>{function touch(type,touches,changedTouches=[]){const e=new Event(type,{bubbles:true,cancelable:true});Object.defineProperties(e,{touches:{value:touches},changedTouches:{value:changedTouches}});n.dispatchEvent(e);return e.defaultPrevented}const pinch=touch('touchstart',[{clientY:100},{clientY:200}]);const moved=touch('touchmove',[{clientY:30},{clientY:270}]);touch('touchend',[],[{clientY:30},{clientY:270}]);return {pinch,moved}});assert.deepEqual(result,{pinch:false,moved:false});assert.deepEqual(await roomIds(p),['browse-0','browse-1']);
 await monitor.evaluate(n=>{for(const [type,touches,changedTouches]of [['touchstart',[{clientY:150}],[]],['touchcancel',[],[]],['touchend',[],[{clientY:40}]]]){const e=new Event(type,{bubbles:true,cancelable:true});Object.defineProperties(e,{touches:{value:touches},changedTouches:{value:changedTouches}});n.dispatchEvent(e)}});assert.deepEqual(await roomIds(p),['browse-0','browse-1']);
});

test('single-touch browsing suppresses only its accidental click and leaves keyboard activation usable',async t=>{
 const p=await pageFor(t),monitor=room(p).locator('..');await monitor.evaluate(n=>{for(const [type,touches,changedTouches]of [['touchstart',[{clientY:150}],[]],['touchmove',[{clientY:40}],[]],['touchend',[],[{clientY:40}]]]){const e=new Event(type,{bubbles:true,cancelable:true});Object.defineProperties(e,{touches:{value:touches},changedTouches:{value:changedTouches}});n.dispatchEvent(e)}n.dispatchEvent(new MouseEvent('click',{bubbles:true,cancelable:true,detail:1}))});assert.deepEqual(await roomIds(p),['browse-2','browse-3']);assert.equal(await p.locator('.focus-screen').count(),0);await monitor.focus();await p.keyboard.press('Enter');await p.locator('.focus-screen').waitFor();
});
