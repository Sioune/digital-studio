'use strict';
require('./helpers/auto-panorama.cjs');
const listenBrowser=require('./helpers/listen-browser.cjs');
const {test,before,after}=require('node:test');
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const {createStudioServer}=require('../studio-server.cjs');
let browser,server,base,provider;
const ids=['topics','production','archive','publish','analysis'];
function snapshot(label='口播稿已批准'){
 const now=new Date().toISOString();
 const w={id:'job-meta',title:'Meta Muse 最新制作任务',updated_at:now,stages:Object.fromEntries(ids.map(id=>[id,{state:id==='production'?'waiting':'unknown',active:id==='production',updated_at:now}])),publish:{platforms:[]},analysis:{status:'unknown',records:[]}};
 return {version:1,status:'ok',observed_at:now,works:[w],topics_status:'ok',topics_observed_at:now,topics:[],production_status:'ok',production_observed_at:now,production:[{...w,production_workspace:{section:'in_progress',sections:['in_progress'],label,updated_at:now},stage_urls:{production:'https://topicv.replit.app/production?job=job-meta'}}]};
}
before(async()=>{server=createStudioServer({getSnapshot:()=>provider()});await listenBrowser(server);base='http://127.0.0.1:'+server.address().port;browser=await chromium.launch({headless:true})});
after(async()=>{await browser?.close();if(server)await new Promise(resolve=>server.close(resolve))});
async function pageFor(t,get){provider=get;const page=await browser.newPage({viewport:{width:1500,height:1000}});t.after(()=>page.close());await page.goto(base);await page.waitForFunction(()=>document.querySelector('#demo-summary')?.textContent.includes('当前制作 1 条'));await page.locator('.fann-mini').click();return page}
async function ask(page,q){await page.getByLabel('输入工作或进度问题').fill(q);await page.locator('.fann-chat-form button').click()}

test('recent topics shortcut reads a fresh snapshot and exposes the matching source link',async t=>{
 let calls=0;const page=await pageFor(t,()=>{calls++;const d=snapshot();d.topics=Array.from({length:8},(_,i)=>({id:i?'t-older-'+i:'t-recent',title:i?'较早选题 '+i:calls>1?'新采集选题':'旧选题',updated_at:d.observed_at,collected_at:new Date(Date.parse(d.observed_at)-i*1000).toISOString(),topic_status:'pending',production_jobs_status:'known',production_jobs:[],stages:{topics:{state:'waiting',active:true,updated_at:d.observed_at}},stage_urls:{topics:i?'https://topicv.replit.app/?topic=t-older-'+i:'https://topicv.replit.app/?topic=t-recent'}}));return d});
 const before=calls;await page.getByRole('button',{name:'最近有哪些选题？'}).click();await page.waitForFunction(()=>document.querySelector('.fann-chat-messages')?.textContent.includes('近期未关联待选题'));
 assert.ok(calls>before);const answer=page.locator('.fann-bubble').last(),text=await answer.innerText(),first=answer.locator('.fann-work-link').first();assert.match(text,/新采集选题/);assert.equal((text.match(/新采集选题/g)||[]).length,1);assert.match(text,/采集.*原文发布/);assert.equal(await first.getAttribute('href'),'https://topicv.replit.app/?topic=t-recent');
 const position=await first.evaluate(e=>{const a=e.getBoundingClientRect(),b=e.closest('.fann-chat-messages').getBoundingClientRect();return {top:a.top-b.top,bottom:b.bottom-a.bottom}});assert.ok(position.top>=-1&&position.bottom>=0,'newest topic is visible immediately');
});

test('current production answers place the stage and source link in a single task card',async t=>{
 const page=await pageFor(t,()=>snapshot());await ask(page,'哪些视频正在制作');
 await page.waitForFunction(()=>document.querySelector('.fann-chat-messages')?.textContent.includes('制作工作台当前任务'));
 const answer=page.locator('.fann-bubble').last(),text=await answer.innerText(),card=answer.locator('.fann-work-link');
 assert.equal(await card.count(),1);assert.equal((text.match(/Meta Muse 最新制作任务/g)||[]).length,1);assert.match(await card.innerText(),/口播稿已批准/);assert.match(text,/列入制作不等于执行器正在运行/);assert.equal(await card.getAttribute('href'),'https://topicv.replit.app/production?job=job-meta');
});

test('Fann task cards reuse the landscape cover and fall back cleanly on failure',async t=>{
 const cover='/api/studio/cover/job-meta/cover_4x3/'+'a'.repeat(64),data=snapshot();data.production[0].cover_url=cover;
 const page=await pageFor(t,()=>data);let fail=false;await page.route('**/api/studio/cover/**',r=>fail?r.fulfill({status:404,body:''}):r.fulfill({status:200,headers:{'Cache-Control':'no-store'},contentType:'image/png',body:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=','base64')}));
 await ask(page,'哪些视频正在制作');await page.locator('.fann-bubble').last().locator('img').waitFor();assert.equal(await page.locator('.fann-bubble').last().locator('img').getAttribute('src'),cover);
 fail=true;await ask(page,'哪些视频正在制作');await page.waitForFunction(()=>document.querySelectorAll('.fann-bubble.user').length===2);const card=page.locator('.fann-bubble').last().locator('.fann-production-card');await card.waitFor();await page.waitForFunction(()=>{const cards=document.querySelectorAll('.fann-production-card');return cards.length===2&&!cards[1].querySelector('img')});assert.match(await card.innerText(),/Meta Muse/);assert.equal(await card.getAttribute('href'),'https://topicv.replit.app/production?job=job-meta');
});

test('a named result groups its landscape cover and multiple source entries together',async t=>{
 const data=snapshot(),cover='/api/studio/cover/job-meta/cover_4x3/'+'b'.repeat(64),w=data.works[0];w.cover_url=cover;w.stage_urls={archive:'https://topicv.replit.app/warehouse?item=wh1'};w.stages.archive={state:'done',active:false,updated_at:data.observed_at};
 const page=await pageFor(t,()=>data);await page.route('**/api/studio/cover/**',r=>r.fulfill({status:200,contentType:'image/png',body:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=','base64')}));
 await ask(page,'Meta进度');await page.waitForFunction(()=>document.querySelector('.fann-match-card'));
 const card=page.locator('.fann-match-card').last();assert.equal(await card.locator('img').getAttribute('src'),cover);assert.equal(await card.locator('a').count(),2);assert.equal((await card.innerText()).match(/Meta Muse 最新制作任务/g).length,1);assert.match(await card.innerText(),/口播稿已批准/);assert.equal(await card.evaluate(e=>!!(e.querySelector('.fann-card-destinations').compareDocumentPosition(e.querySelector('small'))&Node.DOCUMENT_POSITION_FOLLOWING)),true);
});

test('each Fann question reads current production and keeps exact matching source entry',async t=>{
 let calls=0,release,pending;const page=await pageFor(t,()=>{calls++;return pending||snapshot()});
 pending=new Promise(resolve=>{release=resolve});const before=calls;await ask(page,'Meta进度');await page.waitForFunction(()=>document.querySelector('.fann-chat-form')?.getAttribute('aria-busy')==='true');
 assert.match(await page.locator('.fann-bubble').last().innerText(),/正在读取本次查询/);assert.equal(await page.locator('.fann-chat-form button').isDisabled(),true);
 await page.locator('.fann-chat-form').evaluate(e=>e.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true})));assert.equal(calls,before+1,'duplicate submit while pending cannot dispatch another read');
 release(snapshot('换声成片待本人审核'));pending=null;await page.waitForFunction(()=>document.querySelector('.fann-chat-messages')?.textContent.includes('换声成片待本人审核'));
 const answer=page.locator('.fann-bubble').last();assert.doesNotMatch(await answer.innerText(),/口播稿已批准/);assert.equal(await answer.locator('.fann-work-link').getAttribute('href'),'https://topicv.replit.app/production?job=job-meta');assert.equal(await page.locator('.fann-chat-form button').isDisabled(),false);
});

test('a failed question read never answers from the previous successful snapshot',async t=>{
 let online=true;const page=await pageFor(t,()=>{if(!online)throw Error('offline');return snapshot()});online=false;await ask(page,'Meta进度');await page.waitForFunction(()=>document.querySelector('.fann-chat-messages')?.textContent.includes('本次未能取得最新数据'));
 const answer=page.locator('.fann-bubble').last();assert.doesNotMatch(await answer.innerText(),/口播稿已批准|Meta Muse/);assert.equal(await answer.locator('a').count(),0);assert.equal(await page.locator('.fann-chat-form button').isDisabled(),false);
});

test('a completed read cannot reopen the closed Fann dialogue or steal focus',async t=>{
 let release,pending;const page=await pageFor(t,()=>pending||snapshot());pending=new Promise(resolve=>{release=resolve});await ask(page,'Meta进度');await page.getByRole('button',{name:'关闭 Fann 对话'}).click();await page.getByRole('button',{name:'暂停动画'}).focus();release(snapshot('换声成片待本人审核'));pending=null;
 await page.waitForFunction(()=>document.querySelector('.fann-chat-messages')?.textContent.includes('换声成片待本人审核'));assert.equal(await page.locator('.fann-chat').isVisible(),false);assert.equal(await page.getByRole('button',{name:'暂停动画'}).evaluate(e=>document.activeElement===e),true);
});

test('separate platform series show source values while legacy text alone cannot invent a curve',async t=>{
 const data=snapshot(),w=data.works[0];w.stages.analysis={state:'done',active:false,updated_at:data.observed_at};w.analysis.sample_series=['douyin','bilibili'].map((platform,i)=>({platform,publication_task_id:'pub-'+platform,metric:'plays',kind:'collection',points:[{time:'2026-11-01T00:00:00Z',value:0},{time:'2026-11-02T00:00:00Z',value:i?18:136}]}));
 const other={...w,id:'text-only',title:'只有旧文字记录',analysis:{records:[{title:'douyin 采样',detail:'plays: 9',time:'2026-11-01T00:00:00Z'},{title:'douyin 跟进',detail:'plays: 20',time:'2026-11-02T00:00:00Z'}]}};data.works.push(other);
 const page=await pageFor(t,()=>data);await page.getByRole('button',{name:'关闭 Fann 对话'}).click();await page.locator('.screen-hit[data-stage="analysis"]').click();await page.locator('.zone-plaque[data-stage="analysis"]').click();await page.locator('.focus-grid .sample-chart').waitFor();
 const card=page.locator('.focus-grid [data-work-id="job-meta"]');assert.equal(await card.locator('.sample-series').count(),2);assert.match(await card.locator('[data-platform="douyin"] .sample-series-label').innerText(),/136/);assert.match(await card.locator('[data-platform="bilibili"] .sample-series-label').innerText(),/18/);assert.equal(await page.locator('.focus-grid [data-work-id="text-only"] .sample-chart').count(),0);
});
