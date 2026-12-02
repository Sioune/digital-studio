'use strict';
require('./helpers/auto-panorama.cjs');
const listenBrowser=require('./helpers/listen-browser.cjs');

// Delayed, failed and superseded local reads exercise the actual rendered UI.
// No live credentials, upstream tasks or production writes are used.
const {test,before,after}=require('node:test');
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const {createStudioServer}=require('../studio-server.cjs');
let browser,server,base,provider;
const now=()=>new Date().toISOString();
function snapshot(label='口播稿已批准',title='同一来源任务'){
 const at=now();const work={id:'job-stable',title,updated_at:at,stages:{production:{state:'awaiting_owner',active:true,updated_at:at}},production_workspace:{section:'in_progress',sections:['in_progress'],label,updated_at:at},stage_urls:{production:'https://topicv.replit.app/production?job=job-stable'}};
 return {version:1,status:'ok',observed_at:at,works:[work],topics_status:'ok',topics_observed_at:at,topics:[],production_status:'ok',production_observed_at:at,production:[work]};
}
function deferred(){let resolve;const promise=new Promise(r=>{resolve=r});return {promise,resolve}}
before(async()=>{server=createStudioServer({getSnapshot:()=>provider()});await listenBrowser(server);base='http://127.0.0.1:'+server.address().port;browser=await chromium.launch({headless:true})});
after(async()=>{await browser?.close();if(server)await new Promise(r=>server.close(r))});
async function ready(page){await page.waitForFunction(()=>document.querySelector('.app')?.dataset.sync==='ready'&&document.querySelector('#demo-summary')?.textContent.includes('当前制作'))}
async function pageFor(t,getSnapshot,setup){provider=getSnapshot;const page=await browser.newPage({viewport:{width:1440,height:920}});t.after(()=>page.close());if(setup)await setup(page);await page.goto(base);await ready(page);await page.locator('.app').evaluate(el=>el.classList.add('paused'));return page}
async function openZone(page){await page.locator('.screen-hit[data-stage="production"]').click();await ready(page)}
const card=page=>page.locator('.zone-items[data-stage="production"] [data-work-id="job-stable"]');

test('entering the AI workspace closes a previously opened panorama station panel',async t=>{
 const page=await pageFor(t,()=>snapshot());
 await page.locator('.hit[data-id="input"]').click();
 assert.equal(await page.locator('#detail').getAttribute('aria-hidden'),'false');
 const panel=await page.locator('#detail').boundingBox(),entry=await page.getByRole('button',{name:'进入怎么用好 AI 工作区'}).first().boundingBox();
 assert.ok(panel.x+panel.width<=entry.x||panel.y+panel.height<=entry.y||entry.y+entry.height<=panel.y,'station panel must not cover the workspace entry');
 await page.getByRole('button',{name:'进入怎么用好 AI 工作区'}).first().click();
 assert.equal(await page.locator('#detail').getAttribute('aria-hidden'),'true');
 assert.equal(await page.locator('#detail').evaluate(el=>el.classList.contains('open')),false);
 await page.locator('#sb-close').click();
 assert.equal(await page.locator('#detail').getAttribute('aria-hidden'),'true');
});

test('a delayed visit keeps the previous screen visible, explicitly pending, then swaps to the latest result',async t=>{
 let pending=null;const page=await pageFor(t,()=>pending?.promise||snapshot());
 pending=deferred();await page.locator('.screen-hit[data-stage="production"]').click();
 await page.locator('.studio-board[data-sync="refreshing"]').waitFor();
 assert.equal(await card(page).count(),1);assert.match(await card(page).innerText(),/口播稿已批准/);
 assert.equal(await page.locator('.studio-board').getAttribute('aria-busy'),'true');
 assert.match(await page.locator('.studio-sync-notice').innerText(),/同步中.*保留上次画面.*北京时间/);
 assert.match(await page.locator('#demo-summary').innerText(),/正在读取.*保留上次画面/);
 assert.equal(await card(page).getAttribute('href'),'https://topicv.replit.app/production?job=job-stable');
 assert.equal(await page.locator('.zone-items[data-stage="topics"] .zone-empty').count(),1,'the empty topic feed shows an empty state');
 for(const id of ['archive','publish','analysis'])assert.equal(await page.locator(`.zone-items[data-stage="${id}"] [data-work-id="job-stable"]`).count(),1,'a work with no stage fact remains visible as unknown');
 pending.resolve(snapshot('成片包装待本人审核','读取后更新的任务'));pending=null;await ready(page);
 assert.match(await card(page).innerText(),/读取后更新的任务/);assert.match(await card(page).innerText(),/成片包装待本人审核/);
 assert.equal(await page.locator('.studio-sync-notice').isHidden(),true);assert.equal(await page.locator('.studio-board').getAttribute('aria-busy'),'false');
});

test('successful refresh preserves a focused source link by stable identity when its stage label changes',async t=>{
 let result=snapshot();const page=await pageFor(t,()=>result);await openZone(page);await card(page).focus();
 result=snapshot('换声成片待本人审核');await page.evaluate(()=>window.dispatchEvent(new Event('focus')));await ready(page);
 assert.equal(await page.evaluate(()=>document.activeElement?.dataset.workId),'job-stable');
 assert.match(await page.evaluate(()=>document.activeElement?.getAttribute('aria-label')),/换声成片待本人审核/);
 assert.equal(await page.evaluate(()=>document.activeElement?.tagName),'A');
 await page.locator('.zone-plaque[data-stage="production"]').click();await ready(page);
 await page.locator('.focus-grid [data-work-id="job-stable"]').focus();result=snapshot('成片包装待本人审核');
 await page.evaluate(()=>window.dispatchEvent(new Event('focus')));await ready(page);
 assert.equal(await page.evaluate(()=>document.activeElement?.dataset.workId),'job-stable');
 assert.match(await page.evaluate(()=>document.activeElement?.getAttribute('aria-label')),/成片包装待本人审核/);
});

test('a failed read clears retained imagery and success states rather than keeping old progress',async t=>{
 // Keep this source failed until the explicit retry; an incidental focus
 // read must not silently repair the scenario before the assertions.
 let pending=null,result=snapshot();const page=await pageFor(t,()=>pending?.promise||result);await openZone(page);
 pending=deferred();await page.evaluate(()=>window.dispatchEvent(new Event('focus')));await page.locator('.studio-board[data-sync="refreshing"]').waitFor();assert.equal(await card(page).count(),1);
 result={version:2,status:'ok',works:[]};pending.resolve(result);pending=null;
 await page.waitForFunction(()=>document.querySelector('#demo-summary')?.textContent.includes('连接不可用'));
 assert.equal(await page.locator('.zone-monitor.unknown').count(),5);assert.equal(await page.locator('.picture-item').count(),0);
 assert.equal(await page.locator('#screen-production .mini-content [data-work-id]').count(),0);
 assert.match(await page.locator('.studio-sync-notice').innerText(),/无法读取最新数据/);
 assert.equal(await page.getByRole('button',{name:'重试',exact:true}).isVisible(),true);
 assert.equal(await page.locator('.fann-mini').getAttribute('data-stage'),'neutral');
 result=snapshot();await page.getByRole('button',{name:'重试',exact:true}).click();await ready(page);
 assert.equal(await page.locator('.studio-sync-notice').isHidden(),true);
 assert.equal(await card(page).count(),1);
});

test('a later visit supersedes the pending response without blanking or overwriting the new snapshot',async t=>{
 let calls=0;const old=deferred();const page=await pageFor(t,()=>{calls++;return calls===1?snapshot():calls===2?old.promise:snapshot('成片包装待本人审核','最新访问结果')});
 await page.getByRole('button',{name:'刷新数据',exact:true}).click();await page.waitForFunction(()=>document.querySelector('.app')?.dataset.sync==='refreshing');
 await page.locator('.screen-hit[data-stage="production"]').click();await ready(page);assert.ok(calls>=3);assert.match(await card(page).innerText(),/最新访问结果/);
 old.resolve(snapshot('口播稿已批准','过时的在途结果'));
 await page.waitForFunction(()=>document.querySelector('.studio-board')?.dataset.sync==='ready');
 assert.match(await card(page).innerText(),/最新访问结果/);assert.doesNotMatch(await page.locator('.studio-board').innerText(),/过时的在途结果/);
});

test('expiry removes the previous picture even when its replacement is still pending',async t=>{
 let result=snapshot(),pending=null;
 const fixed=Date.now(),old=new Date(fixed-299000).toISOString();result.observed_at=old;result.production_observed_at=old;result.topics_observed_at=old;
 const page=await pageFor(t,()=>pending?.promise||result,async p=>{await p.clock.install({time:new Date(fixed-60000)});await p.clock.pauseAt(new Date(fixed))});pending=deferred();await page.locator('.screen-hit[data-stage="production"]').click();
 await page.locator('.studio-board[data-sync="refreshing"]').waitFor();assert.equal(await card(page).count(),1);
 await page.clock.runFor(1200);
 await page.waitForFunction(()=>document.querySelectorAll('.zone-monitor .picture-item').length===0,{},{timeout:6000});
 assert.match(await page.locator('.studio-sync-notice').innerText(),/正在读取最新工作/);assert.doesNotMatch(await page.locator('.studio-sync-notice').innerText(),/保留上次画面/);
 pending.resolve(snapshot());pending=null;await ready(page);assert.equal(await card(page).count(),1);
});

test('an independent production feed expires on its own clock while the aggregate remains current',async t=>{
 const fixed=Date.now(),data=snapshot();data.production_observed_at=new Date(fixed-299000).toISOString();let pending=null;
 const page=await pageFor(t,()=>pending?.promise||data,async p=>{await p.clock.install({time:new Date(fixed-60000)});await p.clock.pauseAt(new Date(fixed))});
 pending=deferred();await page.locator('.screen-hit[data-stage="production"]').click();
 await page.locator('.studio-board[data-sync="refreshing"]').waitFor();assert.equal(await card(page).count(),1);
 await page.clock.runFor(1200);
 await page.waitForFunction(()=>document.querySelector('.zone-items[data-stage="production"]')?.textContent.includes('制作数据暂不可用'));
 assert.equal(await card(page).count(),0);
 assert.match(await page.locator('#demo-summary').innerText(),/制作数据暂不可用/);
 assert.doesNotMatch(await page.locator('#demo-summary').innerText(),/数据已过期，请刷新/);
 pending.resolve(snapshot());pending=null;await ready(page);assert.equal(await card(page).count(),1);
});

test('an independent topic feed expires without clearing a fresh production feed',async t=>{
 const fixed=Date.now(),data=snapshot();data.topics_observed_at=new Date(fixed-299000).toISOString();
 data.topics=[{id:'topic-stable',title:'选题来源记录',topic_status:'pending',production_jobs_status:'known',production_jobs:[]}];let pending=null;
 const page=await pageFor(t,()=>pending?.promise||data,async p=>{await p.clock.install({time:new Date(fixed-60000)});await p.clock.pauseAt(new Date(fixed))});
 pending=deferred();await page.locator('.screen-hit[data-stage="topics"]').click();
 await page.locator('.studio-board[data-sync="refreshing"]').waitFor();
 assert.equal(await page.locator('.zone-items[data-stage="topics"] [data-work-id="topic-stable"]').count(),1);
 await page.clock.runFor(1200);
 await page.waitForFunction(()=>document.querySelector('.zone-items[data-stage="topics"]')?.textContent.includes('选题数据暂不可用'));
 assert.equal(await page.locator('.zone-items[data-stage="topics"] [data-work-id="topic-stable"]').count(),0);
 assert.equal(await card(page).count(),1);
 pending.resolve(snapshot());pending=null;await ready(page);
});

test('changing to demo while a read is pending removes the live synchronization marker',async t=>{
 let pending=null;const page=await pageFor(t,()=>pending?.promise||snapshot());await openZone(page);
 pending=deferred();await page.evaluate(()=>window.dispatchEvent(new Event('focus')));await page.locator('.studio-board[data-sync="refreshing"]').waitFor();
 await page.locator('#sb-close').click();await page.getByRole('combobox',{name:'数据模式'}).selectOption('demo');
 assert.equal(await page.locator('.app').getAttribute('data-sync'),'ready');assert.equal(await page.locator('.studio-sync-notice').isHidden(),true);
 assert.match(await page.locator('#demo-summary').innerText(),/模拟演示/);pending.resolve(snapshot());pending=null;
});
