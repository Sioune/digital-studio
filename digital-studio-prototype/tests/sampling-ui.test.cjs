'use strict';
require('./helpers/auto-panorama.cjs');
const listenBrowser=require('./helpers/listen-browser.cjs');

// Verify the local UI with explicit synthetic source facts. These tests never
// call the live source or change actual collection/publication work.
const {test,before,after}=require('node:test');
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const {createStudioServer}=require('../studio-server.cjs');

let browser,server,base,provider;
const ids=['topics','production','archive','publish','analysis'];
const stamp=()=>new Date().toISOString();
function task(id,state,extra={}){
 return {id,state,target_hours:24,platform:'bilibili',publication_task_id:'pub-bili',is_current_work:true,is_due:false,due_at:stamp(),...extra};
}
function work(id,title,extra={}){
 const now=stamp();
 return {id,title,updated_at:now,stages:Object.fromEntries(ids.map(k=>[k,{state:k==='analysis'?'partial':'unknown',active:k==='analysis'?true:null,updated_at:now}])),
  publish:{updated_at:now,target_platforms:[],platforms:[]},
  analysis:{kind:'publication_sampling',status:'partial',updated_at:now,records:[],collection_tasks_status:'known',collection_tasks:[]},...extra};
}
function snapshot(works){return {version:1,status:'ok',observed_at:stamp(),works}}
before(async()=>{
 server=createStudioServer({getSnapshot:()=>provider()});
 await listenBrowser(server);
 base='http://127.0.0.1:'+server.address().port;
 browser=await chromium.launch({headless:true});
});
after(async()=>{await browser?.close();if(server)await new Promise(resolve=>server.close(resolve))});
async function pageFor(t,getSnapshot){
 provider=getSnapshot;const page=await browser.newPage({viewport:{width:1500,height:1000}});t.after(()=>page.close());
 await page.goto(base);await idle(page);return page;
}
async function idle(page){await page.waitForFunction(()=>{const text=document.querySelector('#demo-summary')?.textContent||'';return text.includes('本次读取')&&!text.includes('正在读取')&&!text.includes('正在连接')})}
async function openZone(page){await page.locator('.screen-hit[data-stage="analysis"]').click();await page.locator('.studio-board.open .zone-viewport').waitFor();await idle(page)}
async function openAnalysis(page){await page.locator('.zone-plaque[data-stage="analysis"]').click();await page.locator('.focus-screen[data-stage="analysis"] .focus-grid').waitFor();await idle(page)}
const card=(page,id)=>page.locator('.focus-grid [data-work-id="'+id+'"]');
async function expectNewRead(page,calls,before){await page.waitForFunction(()=>document.querySelector('#demo-summary')?.textContent.includes('本次读取'));assert.ok(calls()>before,'returning to the view must obtain a new snapshot')}

test('sampling cards show actual horizons and collected totals with only source-confirmed due work',async t=>{
 const w=work('sampling','真实采样任务'),past=new Date(Date.now()-86400000).toISOString();
 w.analysis.collection_tasks=[task('one-a','collected',{target_hours:1}),task('one-b','collected',{target_hours:1}),task('due','pending',{is_due:true}),task('old-due','pending',{is_current_work:false,is_due:true}),task('past-not-due','pending',{target_hours:48,due_at:past,is_due:false})];
 const page=await pageFor(t,()=>snapshot([w]));await openZone(page);await openAnalysis(page);
 const c=card(page,'sampling'),chips=c.locator('.sampling-window');
 assert.equal(await chips.count(),3);
 const first=chips.filter({hasText:'T+1h'}),due=chips.filter({hasText:'T+24h'}),future=chips.filter({hasText:'T+48h'});
 assert.match(await first.innerText(),/2\/2/);assert.match(await first.getAttribute('class'),/\bdone\b/);
 assert.match(await due.innerText(),/0\/2/);assert.match(await due.getAttribute('title'),/已到期 1/);assert.match(await due.getAttribute('class'),/\breview\b/);
 assert.match(await future.innerText(),/0\/1/);assert.doesNotMatch(await future.getAttribute('class'),/\breview\b/);assert.doesNotMatch(await future.getAttribute('title'),/已到期/);
 assert.match(await c.locator('.sampling-caption').innerText(),/已到采样时间 1 项/);
 assert.match(await page.locator('.sampling-overview').innerText(),/2\s*已采样/);assert.match(await page.locator('.sampling-overview').innerText(),/2\s*当前待采/);
 assert.match(await c.getAttribute('aria-label'),/采样部分完成/);assert.doesNotMatch(await c.innerText(),/\d+%|分析已完成|分析结论/);
});

test('missing collection tasks and an explicitly empty unpublished plan remain distinct',async t=>{
 const unknown=work('unknown','采样任务未知'),empty=work('empty','尚未发布的作品');
 unknown.analysis.collection_tasks_status='unknown';
 empty.analysis={...empty.analysis,source_state:'not_applicable',source_reason:'nothing_published_yet',collection_tasks_status:'known',collection_tasks:[]};
 const page=await pageFor(t,()=>snapshot([unknown,empty]));await openZone(page);await openAnalysis(page);
 const a=card(page,'unknown'),b=card(page,'empty');
 assert.equal(await a.locator('.sampling-window.unknown').innerText(),'任务未知');assert.match(await a.locator('.sampling-caption').innerText(),/任务详情未知/);assert.doesNotMatch(await a.innerText(),/0\/0|已采样 0/);
 assert.equal(await b.locator('.sampling-window').count(),0);assert.match(await b.getAttribute('aria-label'),/来源显示暂无已发布记录，暂无适用采样/);assert.doesNotMatch(await b.innerText(),/任务未知|数据未连接/);
 assert.equal(await b.locator('.sampling-caption').innerText(),'来源显示暂无已发布记录，暂无适用采样');assert.equal(await b.locator('.picture-status').innerText(),'—');
 assert.match(await page.locator('.sampling-overview').innerText(),/1\s*作品尚无计划/);assert.match(await page.locator('.sampling-overview').innerText(),/1 项作品的任务详情未知/);
});

test('multiple source platform links open a chooser with exact destinations and task-specific counts',async t=>{
 let calls=0;
 const w=work('multi','多平台采样作品');
 const links=[{platform:'bilibili',publication_task_id:'pub-bili',url:'https://topicv.replit.app/data/legacy?video_id=video-bili'},{platform:'douyin',publication_task_id:'pub-douyin',url:'https://topicv.replit.app/data/legacy?video_id=video-douyin'}];
 w.analysis_links=[...links,{platform:'douyin',publication_task_id:'unsafe',url:'https://other.example/data/legacy?video_id=wrong'}];
 w.analysis.collection_tasks=[task('b-collected','collected'),task('b-pending','pending'),task('d-pending','pending',{platform:'douyin',publication_task_id:'pub-douyin'})];
 const page=await pageFor(t,()=>{calls++;return snapshot([w])});await openZone(page);await openAnalysis(page);
 const c=card(page,'multi');assert.equal(await c.evaluate(e=>e.tagName),'BUTTON');assert.match(await c.getAttribute('aria-label'),/选择平台数据页/);await c.click();
 await page.waitForFunction(()=>document.querySelectorAll('.analysis-destinations .analysis-destination').length===2);
 const destinations=page.locator('.analysis-destinations .analysis-destination');assert.equal(await destinations.count(),2);
 for(const link of links){const a=page.locator('.analysis-destination[data-publication-task-id="'+link.publication_task_id+'"]');assert.equal(await a.getAttribute('href'),link.url);assert.equal(await a.getAttribute('target'),'_blank');assert.match(await a.innerText(),link.platform==='bilibili'?/已采样 1\/2/:/已采样 0\/1/)}
 assert.equal(await page.locator('.sb-detail').count(),0);
 const before=calls;await page.getByRole('button',{name:'返回分析屏',exact:true}).click();await page.locator('.focus-screen[data-stage="analysis"] .focus-grid').waitFor();await expectNewRead(page,()=>calls,before);
});

test('one source platform link navigates directly to its exact source data page',async t=>{
 const w=work('single','单平台采样作品'),url='https://topicv.replit.app/data/legacy?video_id=video-single';
 w.analysis_links=[{platform:'bilibili',publication_task_id:'pub-bili',url}];
 const page=await pageFor(t,()=>snapshot([w]));await page.context().route(url,route=>route.fulfill({status:200,contentType:'text/html',body:'<!doctype html><title>Local source destination test</title>'}));
 await openZone(page);await openAnalysis(page);const c=card(page,'single');assert.equal(await c.evaluate(e=>e.tagName),'A');assert.equal(await c.getAttribute('href'),url);
 const [popup]=await Promise.all([page.waitForEvent('popup'),c.click()]);t.after(()=>popup.close());await popup.waitForURL(url);assert.equal(popup.url(),url);assert.equal(await page.locator('.analysis-destinations').count(),0);
});

test('returning from a screen, room, and window focus always fetches the newly available source state',async t=>{
 let calls=0,revision=0;
 const page=await pageFor(t,()=>{calls++;return snapshot([work('sync','真实进度版本 '+revision)])});await openZone(page);await openAnalysis(page);
 revision=1;let before=calls;await page.getByRole('button',{name:'返回工作区',exact:true}).click();await expectNewRead(page,()=>calls,before);await page.waitForFunction(()=>document.querySelector('.zone-items[data-stage="analysis"]')?.textContent.includes('真实进度版本 1'));
 revision=2;before=calls;await page.locator('#sb-close').click();await expectNewRead(page,()=>calls,before);assert.equal(await page.locator('.studio-board.open').count(),0);await page.waitForFunction(()=>document.querySelector('#screen-analysis')?.textContent.includes('真实进度版本 2'));
 revision=3;before=calls;await page.evaluate(()=>window.dispatchEvent(new Event('focus')));await expectNewRead(page,()=>calls,before);await page.waitForFunction(()=>document.querySelector('#screen-analysis')?.textContent.includes('真实进度版本 3'));
 await openZone(page);await openAnalysis(page);revision=4;before=calls;await page.keyboard.press('Escape');await expectNewRead(page,()=>calls,before);await page.waitForFunction(()=>document.querySelector('.zone-items[data-stage="analysis"]')?.textContent.includes('真实进度版本 4'));
});
