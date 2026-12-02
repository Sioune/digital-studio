'use strict';
const enterPanorama=require('./helpers/enter-panorama.cjs');
const listenBrowser=require('./helpers/listen-browser.cjs');
const {test,before,after}=require('node:test'),assert=require('node:assert/strict'),{chromium}=require('playwright'),{createStudioServer}=require('../studio-server.cjs');
let browser,server,base,data,complete;
function fixture(){const now=new Date().toISOString(),work=(id,title,section)=>({id,title,updated_at:now,stages:{production:{state:'waiting',active:section==='in_progress',updated_at:now}},production_workspace:{section,sections:[section],label:section==='in_progress'?'成片包装待本人审核':'交付完成，待发布',updated_at:now},stage_urls:{production:'https://topicv.replit.app/production?job='+id}});return {version:1,status:'ok',observed_at:now,works:[],topics_status:'ok',topics_observed_at:now,topics:[],production_status:'ok',production_observed_at:now,production:[work('current','当前制作作品','in_progress'),work('history','Meta 完成作品','completed')]};}
before(async()=>{const provider=()=>data;provider.askAssistant=input=>complete(input);server=createStudioServer({getSnapshot:provider});await listenBrowser(server);base='http://127.0.0.1:'+server.address().port;browser=await chromium.launch({headless:true});});
after(async()=>{await browser?.close();if(server)await new Promise(r=>server.close(r));});
async function ready(page){await page.waitForFunction(()=>document.querySelector('.app')?.dataset.sync==='ready');await enterPanorama(page);}
async function pageFor(t,{focus=true}={}){data=fixture();const page=await browser.newPage({viewport:{width:1500,height:1000}});t.after(()=>page.close());await page.route('**/fann-3d.js',r=>r.abort());await page.goto(base);await ready(page);await page.locator('.app').evaluate(e=>e.classList.add('paused'));if(focus){await page.locator('.screen-hit[data-stage="production"]').click();await ready(page);await page.locator('.zone-plaque[data-stage="production"]').click();await ready(page);await page.locator('[data-production-scope="completed"]').click();await page.getByRole('searchbox',{name:'查找当前工作屏作品'}).fill('Meta');}return page;}
async function ask(page,question){await page.getByLabel('输入工作或进度问题').fill(question);await page.locator('.fann-chat-form button').click();await page.waitForFunction(()=>document.querySelector('.fann-chat-form')?.getAttribute('aria-busy')==='false');}
const entry=page=>page.getByRole('button',{name:'询问 Fann 当前工作屏'});

test('an enlarged screen opens Fann and resolves a pronoun to its current completed-work search',async t=>{
 const page=await pageFor(t);assert.equal(await entry(page).count(),1,'the graphical screen needs a visible question entry');let seen;complete=async input=>{seen=input;return {answer:'这里是 Meta 完成作品，制作已完成。',refs:[{key:'work:history',stage:'production'}]};};
 await entry(page).click();assert.match(await page.locator('.fann-chat-context').innerText(),/制作.*完成记录.*Meta/);await ask(page,'这里这条现在做到哪里了？');assert.equal(seen.context.screen.matched_count,1);assert.equal(seen.context.screen.scope,'completed');assert.deepEqual(seen.context.screen.displayed_keys,['work:history']);
 const bubble=page.locator('.fann-bubble').last();assert.match(await bubble.locator('.fann-answer-scope').innerText(),/完成记录.*Meta/);assert.equal(await bubble.locator('a').getAttribute('href'),'https://topicv.replit.app/production?job=history');
 await page.getByRole('button',{name:'关闭 Fann 对话'}).click();assert.equal(await entry(page).evaluate(e=>e===document.activeElement),true,'a redraw cannot lose the screen question entry focus');assert.equal(await page.getByRole('searchbox',{name:'查找当前工作屏作品'}).inputValue(),'Meta');
});

test('panorama questions do not inherit the stage where Fann happens to be standing',async t=>{
 const page=await pageFor(t,{focus:false});let seen;complete=async input=>{seen=input;return {answer:'本次已接入的工作区有一条当前制作。',refs:[]};};await page.locator('.fann-mini > rect').click();await ask(page,'这里有多少个任务？');assert.equal(seen.stage,null);assert.equal(seen.context.screen.surface,'panorama');assert.match(await page.locator('.fann-chat-context').innerText(),/工作室全景/);
});

test('question context stays with the submitted view even if the user changes screen scope before the model returns',async t=>{
 const page=await pageFor(t);assert.equal(await entry(page).count(),1);let finish,started;const start=new Promise(r=>started=r);complete=async()=>{started();return new Promise(r=>finish=r)};await entry(page).click();await page.getByLabel('输入工作或进度问题').fill('这里这条完成了吗？');await page.locator('.fann-chat-form button').click();await start;
 await page.locator('[data-production-scope="current"]').click();assert.match(await page.locator('.fann-chat-context').innerText(),/当前制作/);finish({answer:'提问时查看的 Meta 作品已经制作完成。',refs:[{key:'work:history',stage:'production'}]});await page.waitForFunction(()=>document.querySelector('.fann-chat-form')?.getAttribute('aria-busy')==='false');assert.match(await page.locator('.fann-bubble').last().locator('.fann-answer-scope').innerText(),/完成记录.*Meta/);assert.equal(await page.locator('[data-production-scope="current"]').getAttribute('aria-pressed'),'true');
});

test('mobile screen question entry and dialogue stay inside the viewport and Escape returns to the same screen',async t=>{
 const page=await pageFor(t);assert.equal(await entry(page).count(),1);await page.setViewportSize({width:390,height:844});assert.equal(await page.locator('.focus-screen').evaluate(e=>e.scrollWidth>e.clientWidth),false);await entry(page).click();const rect=await page.locator('.fann-chat').boundingBox();assert.ok(rect.x>=0&&rect.y>=0&&rect.x+rect.width<=390&&rect.y+rect.height<=844);await page.keyboard.press('Escape');assert.equal(await page.locator('.fann-chat').isVisible(),false);assert.equal(await page.locator('.focus-screen').isVisible(),true);assert.equal(await entry(page).evaluate(e=>e===document.activeElement),true);
});

test('a topic search carries topic identity and source navigation instead of treating it as a production work',async t=>{
 const page=await pageFor(t,{focus:false}),now=new Date().toISOString();data.topics=[{id:'topic-only',title:'独立选题 Aurora',updated_at:now,topic_status:'pending',production_jobs_status:'known',production_jobs:[],stage_urls:{topics:'https://topicv.replit.app/?topic=topic-only'}}];let seen;complete=async input=>{seen=input;return {answer:'这个选题还没有关联制作任务。',refs:[{key:'topic:topic-only',stage:'topics'}]};};
 await page.locator('.screen-hit[data-stage="topics"]').click();await ready(page);await page.locator('.zone-plaque[data-stage="topics"]').click();await ready(page);await page.getByRole('searchbox',{name:'查找当前工作屏作品'}).fill('Aurora');await entry(page).click();await ask(page,'这条开始制作了吗？');assert.equal(seen.stage,'topics');assert.equal(seen.context.screen.matched_count,1);assert.deepEqual(seen.context.screen.displayed_keys,['topic:topic-only']);assert.equal(await page.locator('.fann-bubble').last().locator('a').getAttribute('href'),'https://topicv.replit.app/?topic=topic-only');
});

test('a fallback work detail can ask about its selected identity and composing Escape does not close the conversation',async t=>{
 const page=await pageFor(t);delete data.production[0].stage_urls;await page.getByRole('button',{name:'刷新当前工作屏'}).click();await ready(page);await page.locator('[data-production-scope="current"]').click();await page.getByRole('searchbox',{name:'查找当前工作屏作品'}).fill('');await page.locator('.focus-grid [data-work-id="current"]').click();let seen;complete=async input=>{seen=input;return {answer:'这条等待包装审核。',refs:[{key:'work:current',stage:'production'}]};};
 await page.getByRole('button',{name:'询问 Fann 这条工作'}).click();await ask(page,'这条接下来要做什么？');assert.equal(seen.context.screen.surface,'detail');assert.equal(seen.context.screen.selected_key,'work:current');assert.equal(seen.context.screen.matched_count,1);
 await page.getByLabel('输入工作或进度问题').evaluate(e=>e.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',isComposing:true,bubbles:true})));assert.equal(await page.locator('.fann-chat').isVisible(),true);await page.keyboard.press('Escape');assert.equal(await page.locator('.fann-chat').isVisible(),false);assert.equal(await page.getByRole('button',{name:'询问 Fann 这条工作'}).evaluate(e=>e===document.activeElement),true);
});
