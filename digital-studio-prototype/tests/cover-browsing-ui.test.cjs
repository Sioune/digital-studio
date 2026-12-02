'use strict';
const enterPanorama=require('./helpers/enter-panorama.cjs');
const listenBrowser=require('./helpers/listen-browser.cjs');
const {test,before,after}=require('node:test'),assert=require('node:assert/strict');
const {chromium}=require('playwright'),{createStudioServer}=require('../studio-server.cjs');
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=','base64');
let browser,server,base,data,requests,completed;
function fixture(){
 const now=new Date().toISOString();
 return {version:1,status:'ok',observed_at:now,topics_status:'ok',topics_observed_at:now,topics:[],production_status:'ok',production_observed_at:now,production:[],works:Array.from({length:4},(_,i)=>({id:'cover-'+i,title:'真实来源卡片 '+i,updated_at:new Date(Date.now()-i*1000).toISOString(),cover_url:'/api/studio/cover/cover-'+i+'/cover_4x3/'+String(i+1).repeat(64),stages:{archive:{state:'done',active:false,updated_at:now}},stage_urls:{archive:'https://topicv.replit.app/warehouse?item=item-'+i},publish:{platforms:[]},analysis:{records:[]}}))};
}
before(async()=>{
 server=createStudioServer({getSnapshot:()=>data,getCover:async(id,kind,digest)=>{
  const key=id+':'+digest,requestLog=requests,done=completed;requestLog.push(key);await new Promise(r=>setTimeout(r,180));done.add(key);return {body:png,contentType:'image/png'};
 }});await listenBrowser(server);base='http://127.0.0.1:'+server.address().port;
 browser=await chromium.launch({headless:true});
});
after(async()=>{await browser?.close();if(server)await new Promise(r=>server.close(r));});
async function waitFor(predicate){const end=Date.now()+10000;while(!predicate()){assert.ok(Date.now()<end,'timed out waiting for a thumbnail request');await new Promise(r=>setTimeout(r,50));}}
async function pageFor(t,{open=true}={}){
 data=fixture();requests=[];completed=new Set();const page=await browser.newPage({viewport:{width:1500,height:1000}});t.after(()=>page.close());
 await page.route('**/fann-3d.js',r=>r.abort());await page.goto(base);await page.waitForFunction(()=>document.querySelector('.app')?.dataset.sync==='ready');await enterPanorama(page);
 await page.locator('.app').evaluate(e=>e.classList.add('paused'));
 if(!open)return page;
 await page.locator('.screen-hit[data-stage="archive"]').click();await page.waitForFunction(()=>document.querySelector('.app')?.dataset.sync==='ready');
 await page.waitForFunction(()=>[...document.querySelectorAll('.zone-items[data-stage="archive"] img')].length===2&&[...document.querySelectorAll('.zone-items[data-stage="archive"] img')].every(img=>img.naturalWidth));return page;
}
const card=page=>page.locator('.zone-items[data-stage="archive"] [data-work-id="cover-0"]');
async function refresh(page){await page.getByRole('button',{name:'返回工作室 ×'}).click();await page.waitForFunction(()=>document.querySelector('.app')?.dataset.sync==='ready');await page.locator('.screen-hit[data-stage="archive"]').click();await page.waitForFunction(()=>document.querySelector('.app')?.dataset.sync==='ready');}

test('fresh task metadata redraws immediately while the same decoded cover node survives refresh and focus browsing',async t=>{
 const page=await pageFor(t);await card(page).locator('img').evaluate(img=>{globalThis.originalCover=img});
 const before=requests.filter(k=>k.startsWith('cover-0:')).length;data.works[0].title='这次刷新后的真实名称';
 await refresh(page);assert.match(await card(page).innerText(),/这次刷新后的真实名称/);
 assert.equal(await card(page).locator('img').evaluate(img=>img===globalThis.originalCover&&img.naturalWidth>0),true);
 assert.equal(requests.filter(k=>k.startsWith('cover-0:')).length,before,'refresh does not refetch the same cover');
 await page.locator('.zone-plaque[data-stage="archive"]').click();await page.locator('.focus-grid img').first().waitFor();
 assert.equal(await card(page).locator('img').evaluate(img=>img===globalThis.originalCover&&img.naturalWidth>0),true,'enlarging cannot steal the room thumbnail');
 await page.locator('.focus-close').click();assert.equal(await card(page).locator('img').evaluate(img=>img===globalThis.originalCover&&img.naturalWidth>0),true);
});

test('the next carousel page is loaded before switching and returning preserves the previous image',async t=>{
 const page=await pageFor(t);await card(page).locator('img').evaluate(img=>{globalThis.originalCover=img});
 await waitFor(()=>completed.has('cover-2:'+String(3).repeat(64))&&completed.has('cover-3:'+String(4).repeat(64)));
 const monitor=page.locator('.zone-items[data-stage="archive"]').locator('..');await monitor.focus();await page.keyboard.press('ArrowDown');
 const next=await page.locator('.zone-items[data-stage="archive"]').evaluate(e=>[...e.querySelectorAll('.picture-item')].map(n=>({id:n.dataset.workId,ready:n.querySelector('img')?.complete&&n.querySelector('img')?.naturalWidth>0})));
 assert.deepEqual(next.map(x=>x.id),['cover-2','cover-3']);assert.ok(next.every(x=>x.ready),'new page is already decoded instead of blank');
 await page.keyboard.press('ArrowUp');assert.equal(await card(page).locator('img').evaluate(img=>img===globalThis.originalCover&&img.naturalWidth>0),true);
});

test('a new cover version loads a new image while keeping the source task link',async t=>{
 const page=await pageFor(t);await card(page).locator('img').evaluate(img=>{globalThis.originalCover=img});
 const sha='f'.repeat(64);data.works[0].cover_url='/api/studio/cover/cover-0/cover_4x3/'+sha;await refresh(page);
 await page.waitForFunction(s=>document.querySelector('.zone-items[data-stage="archive"] [data-work-id="cover-0"] img')?.src.endsWith(s)&&document.querySelector('.zone-items[data-stage="archive"] [data-work-id="cover-0"] img')?.naturalWidth>0,sha);
 assert.equal(await card(page).locator('img').evaluate(img=>img!==globalThis.originalCover),true);
 assert.equal(await card(page).getAttribute('href'),'https://topicv.replit.app/warehouse?item=item-0');assert.ok(requests.some(k=>k==='cover-0:'+sha));
});

test('panorama warms the next covers and retains its own image nodes when the same source is refreshed',async t=>{
 const page=await pageFor(t,{open:false});
 await page.locator('#screen-archive [data-work-id="cover-0"] image').evaluate(img=>{globalThis.originalMiniCover=img});
 await waitFor(()=>completed.has('cover-2:'+String(3).repeat(64))&&completed.has('cover-3:'+String(4).repeat(64)));
 await page.getByRole('button',{name:'刷新数据',exact:true}).click();await page.waitForFunction(()=>document.querySelector('.app')?.dataset.sync==='ready');
 assert.equal(await page.locator('#screen-archive [data-work-id="cover-0"] image').evaluate(img=>img===globalThis.originalMiniCover),true);
 assert.equal(await page.locator('.studio-board').evaluate(e=>e.classList.contains('open')),false);
});
