'use strict';
const enterPanorama=require('./helpers/enter-panorama.cjs');
const listenBrowser=require('./helpers/listen-browser.cjs');
const {test,before,after}=require('node:test'),assert=require('node:assert/strict'),{chromium}=require('playwright'),{createStudioServer}=require('../studio-server.cjs');
let data,seen,server,browser,base,reads,refs;
function fixture(){const stamp=new Date().toISOString(),work=id=>({id,title:'同名的视频作品',updated_at:stamp,production_workspace:{sections:['completed'],section:'completed',label:'交付完成',updated_at:stamp},stages:{production:{state:'done',active:false,updated_at:stamp}},stage_urls:{production:'https://topicv.replit.app/production?job='+id}});return {version:1,status:'ok',observed_at:stamp,works:[],topics_status:'ok',topics_observed_at:stamp,topics:[],production_status:'ok',production_observed_at:stamp,production:[work('one'),work('two')]}}
before(async()=>{const provider=()=>{reads++;return data};provider.askAssistant=async input=>{seen=input;return {answer:'找到这条制作记录。',refs}};server=createStudioServer({getSnapshot:provider});await listenBrowser(server);base='http://127.0.0.1:'+server.address().port;browser=await chromium.launch()});
after(async()=>{await browser.close();await new Promise(r=>server.close(r))});
async function ready(p){await p.waitForFunction(()=>document.querySelector('.app')?.dataset.sync==='ready');await enterPanorama(p)}
async function page(t){data=fixture();refs=[{key:'work:two',stage:'production'}];reads=0;seen=null;const p=await browser.newPage({viewport:{width:1500,height:1000}});t.after(()=>p.close());await p.route('**/fann-3d.js',r=>r.abort());await p.goto(base);await ready(p);return p}
async function ask(p,q='帮我查这条作品'){await p.getByLabel('输入工作或进度问题').fill(q);await p.locator('.fann-chat-form button').click();await p.waitForFunction(()=>document.querySelector('.fann-chat-form')?.getAttribute('aria-busy')==='false')}
async function chat(p){if(!await p.locator('.fann-chat').isVisible()){if(await p.locator('.focus-ask').count())await p.locator('.focus-ask').click();else await p.locator('.fann-mini').click()}}
const locate=p=>p.locator('.fann-locate').last();
const ids=p=>p.locator('.focus-grid .picture-item').evaluateAll(rows=>rows.map(r=>r.dataset.workId));

test('a panorama answer locates the exact same-title work in a graphical screen and refreshes its progress',async t=>{
 const p=await page(t);await chat(p);await ask(p);const source=p.locator('.fann-work-link');assert.equal(await source.getAttribute('href'),data.production[1].stage_urls.production);assert.equal(await source.locator('button').count(),0,'local controls must not be nested inside a source hyperlink');
 const before=reads;data.production[1].title='重新读取后的真实名称';await locate(p).click();await ready(p);assert.ok(reads>before);assert.deepEqual(await ids(p),['two']);assert.equal(await p.locator('.fann-chat').isVisible(),false);assert.match(await p.locator('.focus-location').innerText(),/重新读取后的真实名称/);assert.equal(await p.locator('.focus-grid .picture-item.is-located').count(),1);assert.equal(await p.locator('.sb-detail').count(),0);
 await chat(p);await ask(p,'这条现在呢？');assert.equal(seen.context.screen.selected_key,'work:two');assert.equal(seen.context.screen.matched_count,1);assert.match(await p.locator('.fann-chat-context').innerText(),/已定位/);await p.getByRole('button',{name:'关闭 Fann 对话'}).click();await p.getByRole('button',{name:'查看此屏全部作品'}).click();await ready(p);assert.deepEqual((await ids(p)).sort(),['one','two']);
});
test('returning from a located work restores the prior search, production scope and status filter',async t=>{
 const p=await page(t);await p.locator('.screen-hit[data-stage=production]').click();await ready(p);await p.locator('.zone-plaque[data-stage=production]').click();await ready(p);await p.locator('[data-production-scope=all]').click();await p.locator('[data-status-filter=done]').click();await p.getByRole('searchbox',{name:'查找当前工作屏作品'}).fill('同名');await chat(p);await ask(p);await locate(p).click();await ready(p);assert.deepEqual(await ids(p),['two']);await p.getByRole('button',{name:'返回原浏览范围'}).click();await ready(p);assert.equal(await p.getByRole('searchbox',{name:'查找当前工作屏作品'}).inputValue(),'同名');assert.equal(await p.locator('[data-production-scope=all]').getAttribute('aria-pressed'),'true');assert.equal(await p.locator('[data-status-filter=done]').getAttribute('aria-pressed'),'true');assert.equal((await ids(p)).length,2);
});
test('a removed or unavailable located record never falls back to another work with the same title',async t=>{
 const p=await page(t);await chat(p);await ask(p);data.production.pop();await locate(p).click();await ready(p);assert.deepEqual(await ids(p),[]);assert.match(await p.locator('.focus-location').innerText(),/未返回这条作品/);
 data.production_status='unavailable';await p.getByRole('button',{name:'刷新当前工作屏'}).click();await ready(p);assert.deepEqual(await ids(p),[]);assert.match(await p.locator('.focus-location').innerText(),/暂不可用/);data=fixture();await p.getByRole('button',{name:'刷新当前工作屏'}).click();await ready(p);assert.deepEqual(await ids(p),['two']);
});
test('editing a search clears identity location, and mobile local controls remain within the viewport',async t=>{
 const p=await page(t);await chat(p);await ask(p);await p.setViewportSize({width:390,height:844});const b=await locate(p).boundingBox();assert.ok(b.x>=0&&b.x+b.width<=390);await locate(p).click();await ready(p);assert.equal(await p.locator('.focus-screen').evaluate(e=>e.scrollWidth>e.clientWidth),false);await p.getByRole('searchbox',{name:'查找当前工作屏作品'}).fill('同名');assert.equal(await p.locator('.focus-location').isVisible(),false);assert.equal((await ids(p)).length,2);
});
test('a live answer cannot locate its old identity after switching to demonstration data',async t=>{
 const p=await page(t);await chat(p);await ask(p);await p.locator('#studio-mode').selectOption('demo');assert.equal(await locate(p).isDisabled(),true);assert.equal(await p.locator('.studio-board').evaluate(e=>e.classList.contains('open')),false);
});

test('one work cited in two stages offers separate graphic screen actions and preserves the original stage on return',async t=>{
 const p=await page(t),stamp=new Date().toISOString();data.works=[{id:'two',title:'同名的视频作品',stages:{publish:{state:'waiting',active:true,updated_at:stamp}},stage_urls:{publish:'https://topicv.replit.app/publishing?job=two'}}];refs=[{key:'work:two',stage:'production'},{key:'work:two',stage:'publish'}];
 await p.locator('.screen-hit[data-stage=production]').click();await ready(p);await p.locator('.zone-plaque[data-stage=production]').click();await ready(p);await chat(p);await ask(p);assert.equal(await p.locator('.fann-locate').count(),2);
 await p.locator('.fann-locate[data-stage=publish]').click();await ready(p);assert.equal(await p.locator('.focus-screen').getAttribute('data-stage'),'publish');assert.deepEqual(await ids(p),['two']);await p.getByRole('button',{name:'返回原浏览范围'}).click();await ready(p);assert.equal(await p.locator('.focus-screen').getAttribute('data-stage'),'production');
});
