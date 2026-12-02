'use strict';
require('./helpers/auto-panorama.cjs');
const listenBrowser=require('./helpers/listen-browser.cjs');
const {test,before,after}=require('node:test');
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const {createStudioServer}=require('../studio-server.cjs');
let browser,server,base,provider;
const stamp=()=>new Date().toISOString();
function job(id,section='completed',extra={}){
 const now=stamp();return {id,title:'来源作品 '+id,updated_at:now,stages:{production:{state:'in_progress',active:true,updated_at:now},archive:{state:'done',active:false,updated_at:now}},production_workspace:{section,sections:[section],label:section==='in_progress'?'视频制作中':'交付完成，待发布',updated_at:now},...extra};
}
function snapshot(production,extra={}){const now=stamp();return {version:1,status:'ok',observed_at:now,works:[],topics_status:'ok',topics_observed_at:now,topics:[],production_status:'ok',production_observed_at:now,production_total:production.length,production,...extra}}
before(async()=>{server=createStudioServer({getSnapshot:()=>provider()});await listenBrowser(server);base='http://127.0.0.1:'+server.address().port;browser=await chromium.launch({headless:true})});
after(async()=>{await browser?.close();if(server)await new Promise(resolve=>server.close(resolve))});
async function idle(page){await page.waitForFunction(()=>{const s=document.querySelector('#demo-summary')?.textContent||'';return s.includes('作品')&&!s.includes('正在读取')&&!s.includes('正在连接')})}
async function pageFor(t,getSnapshot,setup){provider=getSnapshot;const page=await browser.newPage({viewport:{width:1500,height:1000}});t.after(()=>page.close());if(setup)await setup(page);await page.goto(base);await idle(page);await page.locator('.app').evaluate(e=>e.classList.add('paused'));return page}
async function openZone(page){await page.locator('.screen-hit[data-stage="production"]').click();await page.locator('.studio-board.open .zone-viewport').waitFor();await idle(page)}
async function openFocus(page){await page.locator('.zone-plaque[data-stage="production"]').click();await page.locator('.focus-screen[data-stage="production"] .focus-grid').waitFor();await idle(page)}
const roomIds=page=>page.locator('.zone-items[data-stage="production"] [data-work-id]').evaluateAll(rows=>rows.map(n=>n.dataset.workId));

test('a source-confirmed empty current queue automatically shows newest completed results and exact source links',async t=>{
 const old=job('old'),latest=job('latest'),now=Date.now();old.production_workspace.updated_at=new Date(now-60000).toISOString();latest.production_workspace.updated_at=new Date(now-1000).toISOString();
 const url='https://topicv.replit.app/production?job=latest',cover='/api/studio/cover/latest/cover_4x3/'+'d'.repeat(64);latest.stage_urls={production:url};latest.cover_url=cover;
 const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=','base64'),data=snapshot([old,latest]);
 const page=await pageFor(t,()=>data,p=>p.route('**/api/studio/cover/**',route=>route.fulfill({status:200,contentType:'image/png',body:png})));assert.match(await page.locator('#demo-summary').textContent(),/当前制作 0 条.*完成记录 2 条/);
 await openZone(page);assert.deepEqual(await roomIds(page),['latest','old']);const card=page.locator('.zone-items[data-stage="production"] [data-work-id="latest"]');assert.equal(await card.getAttribute('href'),url);assert.equal(await card.locator('img').getAttribute('src'),cover);assert.equal(await card.locator('.picture-status.done').count(),1);assert.match(await card.getAttribute('aria-label'),/交付完成，待发布/);assert.doesNotMatch(await card.getAttribute('aria-label'),/历史：/);
 await openFocus(page);assert.match(await page.locator('.focus-sub').innerText(),/完成记录 2 条/);assert.equal(await page.locator('[data-production-scope="current"] .scope-count').innerText(),'0');assert.equal(await page.locator('[data-production-scope="completed"] .scope-count').innerText(),'2');assert.equal(await page.locator('.focus-grid .picture-status.done').count(),2);
});

test('any source current job keeps completed records out of the current production screen and counts',async t=>{
 const active=job('active','in_progress'),done=job('done'),data=snapshot([done,active]);
 const page=await pageFor(t,()=>data);assert.match(await page.locator('#demo-summary').textContent(),/当前制作 1 条/);await openZone(page);assert.deepEqual(await roomIds(page),['active']);await openFocus(page);assert.equal(await page.locator('.focus-grid [data-work-id="done"]').count(),0);assert.equal(await page.locator('.focus-grid [data-work-id="active"]').count(),1);assert.doesNotMatch(await page.locator('.focus-sub').innerText(),/完成记录/);
});

test('failed unknown and expired source feeds never masquerade as an empty current queue with completed results',async t=>{
 for(const status of ['unavailable','unknown','expired']){
  const completed=job('stale-'+status),data=snapshot([completed],{production_status:status==='expired'?'ok':status,production_observed_at:status==='expired'?new Date(Date.now()-360000).toISOString():stamp(),works:[completed]});
  const page=await pageFor(t,()=>data);assert.match(await page.locator('#demo-summary').textContent(),/制作数据暂不可用/);assert.doesNotMatch(await page.locator('#demo-summary').textContent(),/当前制作 0|完成记录/);await openZone(page);assert.deepEqual(await roomIds(page),[]);assert.match(await page.locator('.zone-items[data-stage="production"]').innerText(),/制作数据暂不可用/);await page.close();
 }
});

test('completed source results stay out of Fann automatic production focus and remain available in read-only detail',async t=>{
 const done=job('done'),data=snapshot([done],{works:[done]});const page=await pageFor(t,()=>data);
 assert.equal(await page.locator('.fann-mini').getAttribute('data-stage'),'neutral');await openZone(page);const card=page.locator('.zone-items[data-stage="production"] [data-work-id="done"]');await card.click();assert.match(await page.locator('.sb-detail').innerText(),/作品标识：done/);assert.match(await page.locator('.sb-detail').innerText(),/交付完成，待发布/);
 await page.locator('#sb-close').click();await idle(page);assert.equal(await page.locator('.fann-mini').getAttribute('data-stage'),'neutral');
});

test('re-entering the screen picks up a source transition from current work to completed results',async t=>{
 let current=true,calls=0;const page=await pageFor(t,()=>{calls++;return snapshot([job('transition',current?'in_progress':'completed')])});await openZone(page);await openFocus(page);assert.equal(await page.locator('.focus-grid .picture-status.running').count(),1);
 await page.getByRole('button',{name:'返回工作区',exact:true}).click();await idle(page);current=false;const before=calls;await openFocus(page);assert.ok(calls>before);assert.match(await page.locator('.focus-sub').innerText(),/完成记录 1 条/);assert.equal(await page.locator('[data-production-scope="current"] .scope-count').innerText(),'0');assert.equal(await page.locator('[data-production-scope="completed"] .scope-count').innerText(),'1');assert.equal(await page.locator('.focus-grid .picture-status.done').count(),1);assert.equal(await page.locator('.focus-grid .picture-status.running').count(),0);assert.match(await page.locator('#demo-summary').textContent(),/当前制作 0 条/);
});
