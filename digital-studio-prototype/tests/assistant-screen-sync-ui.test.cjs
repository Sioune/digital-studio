'use strict';
const enterPanorama=require('./helpers/enter-panorama.cjs');
const listenBrowser=require('./helpers/listen-browser.cjs');
const {test,before,after}=require('node:test'),assert=require('node:assert/strict');
const {chromium}=require('playwright'),{createStudioServer}=require('../studio-server.cjs');
let server,browser,base,data,complete,reads;
function snapshot(label='口播稿已批准',title='同一条制作任务'){
 const now=new Date().toISOString(),work={id:'job-sync',title,updated_at:now,stages:{production:{state:'waiting',active:true,updated_at:now}},stage_urls:{production:'https://topicv.replit.app/production?job=job-sync'},production_workspace:{section:'in_progress',sections:['in_progress'],label,updated_at:now}};
 return {version:1,status:'ok',observed_at:now,works:[work],topics_status:'ok',topics_observed_at:now,topics:[],production_status:'ok',production_observed_at:now,production:[work]};
}
function deferred(){let resolve;const promise=new Promise(r=>resolve=r);return {promise,resolve};}
before(async()=>{
 const provider=()=>{reads++;if(data instanceof Error)throw data;return data;};provider.askAssistant=input=>complete(input);
 server=createStudioServer({getSnapshot:provider});await listenBrowser(server);base='http://127.0.0.1:'+server.address().port;browser=await chromium.launch({headless:true});
});
after(async()=>{await browser?.close();if(server)await new Promise(r=>server.close(r));});
async function ready(page){await page.waitForFunction(()=>document.querySelector('.app')?.dataset.sync==='ready');await enterPanorama(page);}
async function pageFor(t,setup){
 data=snapshot();reads=0;complete=async()=>({answer:'这条正在等你审核。',refs:[{key:'work:job-sync',stage:'production'}]});
 const page=await browser.newPage({viewport:{width:1500,height:1000}});t.after(()=>page.close());await page.route('**/fann-3d.js',r=>r.abort());if(setup)await setup(page);
 await page.goto(base);await ready(page);await page.locator('.app').evaluate(e=>e.classList.add('paused'));await page.locator('.screen-hit[data-stage="production"]').click();await ready(page);await page.locator('.fann-room').click();return page;
}
async function ask(page){await page.getByLabel('输入工作或进度问题').fill('这条做到哪里了？');await page.locator('.fann-chat-form button').click();await page.waitForFunction(()=>document.querySelector('.fann-chat-form')?.getAttribute('aria-busy')==='false');}
const monitor=page=>page.locator('.zone-items[data-stage="production"] [data-work-id="job-sync"]');

test('the same question read updates its answer, room monitor and panorama together without an extra source read',async t=>{
 const page=await pageFor(t),before=reads;data=snapshot('成片包装待本人审核','本次最新制作任务');await ask(page);
 assert.match(await page.locator('.fann-bubble').last().innerText(),/成片包装待本人审核/);
 assert.match(await monitor(page).innerText(),/成片包装待本人审核/);
 assert.match(await monitor(page).getAttribute('aria-label'),/本次最新制作任务/);
 assert.match(await page.locator('#screen-production .mini-content').textContent(),/本次最新/);
 assert.equal(reads,before+1,'answer and screen share one source read');
});

for(const fails of [false,true])test(`an older pending screen read cannot ${fails?'clear':'overwrite'} a newer question snapshot`,async t=>{
 let hold=false;const pending=deferred(),done=deferred();
 const page=await pageFor(t,async p=>p.route('**/api/studio/live',async route=>{
  if(!hold)return route.continue();hold=false;await pending.promise;
  await route.fulfill({status:fails?503:200,json:fails?{code:'unavailable'}:snapshot('口播稿已批准','旧的在途任务')});done.resolve();
 }));
 hold=true;await page.evaluate(()=>window.dispatchEvent(new Event('focus')));await page.locator('.studio-board[data-sync="refreshing"]').waitFor();
 data=snapshot('成片包装待本人审核','问答同步的新任务');await ask(page);
 assert.match(await monitor(page).getAttribute('aria-label'),/问答同步的新任务/);
 pending.resolve();await done.promise;await page.waitForLoadState('networkidle');
 assert.match(await monitor(page).innerText(),/成片包装待本人审核/);
 assert.match(await monitor(page).getAttribute('aria-label'),/问答同步的新任务/);
 assert.equal(await page.locator('.studio-sync-notice').isHidden(),true);
});

test('a delayed model answer cannot roll back a newer explicitly requested screen read',async t=>{
 const page=await pageFor(t,async p=>{await p.clock.install();});
 const answer=deferred(),started=deferred();complete=async()=>{started.resolve();return answer.promise};
 data=snapshot('换声成片待本人审核','提问当时的任务');
 await page.getByLabel('输入工作或进度问题').fill('这条做到哪里了？');await page.locator('.fann-chat-form button').click();await started.promise;
 data=snapshot('成片包装待本人审核','后台后来更新的任务');await page.getByRole('button',{name:'刷新数据',exact:true}).evaluate(e=>e.click());
 await page.waitForFunction(()=>document.querySelector('.zone-items[data-stage="production"]')?.textContent.includes('成片包装待本人审核'));
 answer.resolve({answer:'提问时任务在等待换声审核。',refs:[{key:'work:job-sync',stage:'production'}]});
 await page.waitForFunction(()=>document.querySelector('.fann-chat-form')?.getAttribute('aria-busy')==='false');
 assert.match(await monitor(page).getAttribute('aria-label'),/后台后来更新的任务/);
 assert.match(await monitor(page).innerText(),/成片包装待本人审核/);
});

test('a current source failure in a question clears stale success from the screens',async t=>{
 const page=await pageFor(t);data=new Error('source failed');await ask(page);
 assert.match(await page.locator('.fann-bubble').last().innerText(),/未能取得最新数据/);
 assert.equal(await monitor(page).count(),0);assert.match(await page.locator('.studio-sync-notice').innerText(),/无法读取最新数据/);
});
