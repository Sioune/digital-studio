'use strict';
const enterPanorama=require('./helpers/enter-panorama.cjs');
const listenBrowser=require('./helpers/listen-browser.cjs');
const {test,before,after}=require('node:test'),assert=require('node:assert/strict');
const {chromium}=require('playwright'),{createStudioServer}=require('../studio-server.cjs');
let server,browser,base,data,complete,reads;
function snapshot(label='口播稿已批准'){
 const now=new Date().toISOString(),work={id:'job-one',title:'AI 新工具实测',updated_at:now,stages:{production:{state:'waiting',active:true,updated_at:now}},stage_urls:{production:'https://topicv.replit.app/production?job=job-one'}};
 return {version:1,status:'ok',observed_at:now,works:[work],topics_status:'ok',topics_observed_at:now,topics:[],production_status:'ok',production_observed_at:now,production:[{...work,production_workspace:{section:'in_progress',sections:['in_progress'],label,updated_at:now}}]};
}
before(async()=>{
 const provider=()=>{reads++;if(data instanceof Error)throw data;return data;};provider.askAssistant=input=>complete(input);
 server=createStudioServer({getSnapshot:provider});await listenBrowser(server);base='http://127.0.0.1:'+server.address().port;browser=await chromium.launch({headless:true});
});
after(async()=>{await browser?.close();if(server)await new Promise(r=>server.close(r));});
async function pageFor(t){data=snapshot();reads=0;const page=await browser.newPage({viewport:{width:1500,height:1000}});t.after(()=>page.close());await page.route('**/fann-3d.js',r=>r.abort());await page.goto(base);await page.waitForFunction(()=>document.querySelector('.app')?.dataset.sync==='ready');await enterPanorama(page);await page.locator('.fann-mini').click();return page;}
async function ask(page,q){await page.getByLabel('输入工作或进度问题').fill(q);await page.locator('.fann-chat-form button').click();}
async function settled(page){await page.waitForFunction(()=>document.querySelector('.fann-chat-form')?.getAttribute('aria-busy')==='false');}

test('a natural-language question uses the model service and its source card, then a follow-up receives the displayed task order',async t=>{
 const seen=[];complete=async input=>{seen.push(input);return {answer:seen.length===1?'目前有一条制作任务。':'第一条现在等你审核换声成片。',refs:[{key:'work:job-one',stage:'production'}]};};
 const page=await pageFor(t);const initial=reads;await ask(page,'当前制作任务需要我怎么处理？');await settled(page);
 const bubble=page.locator('.fann-bubble').last();assert.match(await bubble.innerText(),/目前有一条制作任务/);assert.equal(await bubble.locator('a').getAttribute('href'),'https://topicv.replit.app/production?job=job-one');assert.equal(reads,initial+1);
 data=snapshot('换声成片待本人审核');await ask(page,'第一条做到哪里了？');await settled(page);
 assert.match(seen[1].history[1].content,/1\. work:job-one 《AI 新工具实测》/);assert.equal(seen[1].context.counts.production.awaiting_owner,1);assert.match(await page.locator('.fann-bubble').last().innerText(),/换声成片待本人审核/);
});
test('capability questions return immediately even if task data is temporarily unavailable',async t=>{
 complete=async()=>{throw Error('not expected');};const page=await pageFor(t),initial=reads;data=Error('offline');await ask(page,'你能做什么？');await settled(page);assert.equal(reads,initial);assert.match(await page.locator('.fann-bubble').last().innerText(),/我是 Fann/);assert.doesNotMatch(await page.locator('.fann-bubble').last().innerText(),/没有找到名称/);
});

test('basic counts work without a model key, display their own source time and never claim a model call',async t=>{
 let modelCalls=0;complete=async()=>{modelCalls++;throw Object.assign(Error('no key'),{code:'byok_not_configured'})};const page=await pageFor(t);data.production_observed_at=new Date(Date.now()-120000).toISOString();const expected=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(new Date(data.production_observed_at));
 const before=reads;await ask(page,'现在有多少在制作？');await settled(page);const bubble=page.locator('.fann-bubble').last();assert.match(await bubble.innerText(),/当前制作：1 部/);assert.match(await bubble.locator('.fann-answer-time').innerText(),new RegExp(expected));assert.match(await bubble.locator('.fann-answer-method').innerText(),/本次未调用模型/);assert.equal(modelCalls,0);assert.equal(reads,before+1);
 await ask(page,'为什么制作任务卡住了？');await settled(page);assert.equal(modelCalls,1);assert.match(await page.locator('.fann-bubble').last().innerText(),/API Key|模型/);
});

test('an unavailable requested source shows unknown and no timestamp borrowed from another healthy source',async t=>{
 let modelCalls=0;complete=async()=>{modelCalls++;throw Error('unexpected model')};const page=await pageFor(t);data.production_status='unavailable';await ask(page,'当前制作有多少条？');await settled(page);const bubble=page.locator('.fann-bubble').last();assert.match(await bubble.innerText(),/数量未知/);assert.equal(await bubble.locator('.fann-answer-time').count(),0);assert.match(await bubble.locator('.fann-answer-method').innerText(),/本次未调用模型/);assert.equal(modelCalls,0);
});
test('a background refresh cannot replace an unfinished model answer and closing the dialog cannot steal focus',async t=>{
 let release;complete=()=>new Promise(r=>release=r);const page=await pageFor(t);await ask(page,'为什么制作屏幕都是完成的？');await page.waitForFunction(()=>document.querySelector('.fann-chat-form')?.getAttribute('aria-busy')==='true');
 await page.getByRole('button',{name:'刷新数据',exact:true}).evaluate(e=>e.click());await page.waitForFunction(()=>document.querySelector('.app')?.dataset.sync==='ready');
 assert.equal(await page.locator('.fann-chat-form').getAttribute('aria-busy'),'true');assert.match(await page.locator('.fann-bubble').last().innerText(),/正在读取本次查询/);
 await page.getByRole('button',{name:'关闭 Fann 对话'}).click();await page.getByRole('button',{name:'暂停动画'}).focus();release({answer:'这是完成记录；当前任务以本次工作台读取为准。',refs:[]});await settled(page);
 assert.equal(await page.locator('.fann-chat').isVisible(),false);assert.equal(await page.getByRole('button',{name:'暂停动画'}).evaluate(e=>document.activeElement===e),true);
});

test('stopping a pending answer permits a new question and a late answer cannot overwrite it',async t=>{
 let release,calls=0;complete=async()=>{calls++;if(calls===1)return new Promise(r=>release=r);return {answer:'这是新问题的回答。',refs:[]};};
 const page=await pageFor(t);await ask(page,'哪些需要我处理？');await page.waitForFunction(()=>document.querySelector('.fann-chat-form')?.getAttribute('aria-busy')==='true');
 await page.getByRole('button',{name:'停止本次问答'}).click();assert.match(await page.locator('.fann-bubble').last().innerText(),/已停止本次查询/);
 await ask(page,'工作进度总览');await settled(page);release({answer:'这是被停止的旧回答。',refs:[]});
 await page.waitForTimeout(100);assert.match(await page.locator('.fann-bubble').last().innerText(),/这是新问题的回答/);assert.doesNotMatch(await page.locator('.fann-chat-messages').innerText(),/被停止的旧回答/);
});
