'use strict';
const enterPanorama=require('./helpers/enter-panorama.cjs');
const listenBrowser=require('./helpers/listen-browser.cjs');
const {test,before,after}=require('node:test'),assert=require('node:assert/strict');
const {chromium}=require('playwright'),{createStudioServer}=require('../studio-server.cjs');
let browser,server,base,data;
const stamp=()=>new Date().toISOString();
function job(id,sections,label){const now=stamp();return {id,title:'制作作品 '+id,updated_at:now,stage_urls:{production:'https://topicv.replit.app/production?job='+id},stages:{production:{state:'waiting',active:sections.includes('in_progress'),updated_at:now}},production_workspace:{section:sections[0],sections,label,updated_at:now}};}
function fixture(){const now=stamp();return {version:1,status:'ok',observed_at:now,works:[],topics_status:'ok',topics_observed_at:now,topics:[],production_status:'ok',production_observed_at:now,production:[job('current',['in_progress'],'成片包装待本人审核'),job('completed',['completed'],'交付完成，待发布'),job('published',['completed','published'],'已发布'),job('cancelled',['cancelled'],'已取消')]};}
before(async()=>{server=createStudioServer({getSnapshot:()=>data});await listenBrowser(server);base='http://127.0.0.1:'+server.address().port;browser=await chromium.launch({headless:true});});
after(async()=>{await browser?.close();if(server)await new Promise(r=>server.close(r));});
async function ready(page){await page.waitForFunction(()=>document.querySelector('.app')?.dataset.sync==='ready');await enterPanorama(page);}
async function pageFor(t){data=fixture();const page=await browser.newPage({viewport:{width:1440,height:950}});t.after(()=>page.close());await page.route('**/fann-3d.js',r=>r.abort());await page.goto(base);await ready(page);await page.locator('.app').evaluate(e=>e.classList.add('paused'));await page.locator('.screen-hit[data-stage="production"]').click();await ready(page);await page.locator('.zone-plaque[data-stage="production"]').click();await ready(page);return page;}
const scope=(p,s)=>p.locator('.focus-production-scope [data-production-scope="'+s+'"]');
const visible=p=>p.locator('.focus-grid .picture-item').evaluateAll(cards=>cards.map(c=>c.dataset.workId));

test('production focus exposes source current, completed and all records while room stays current',async t=>{
 const page=await pageFor(t);assert.deepEqual(await visible(page),['current']);assert.match(await scope(page,'current').innerText(),/当前制作\s*1/);assert.match(await scope(page,'completed').innerText(),/完成记录\s*2/);assert.match(await scope(page,'all').innerText(),/全部记录\s*4/);
 await scope(page,'completed').click();assert.deepEqual((await visible(page)).sort(),['completed','published']);assert.equal(await scope(page,'completed').getAttribute('aria-pressed'),'true');assert.equal(await page.locator('.focus-grid [data-work-id="completed"]').getAttribute('href'),'https://topicv.replit.app/production?job=completed');
 assert.deepEqual(await page.locator('.zone-items[data-stage="production"] .picture-item').evaluateAll(c=>c.map(n=>n.dataset.workId)),['current']);
 await scope(page,'all').click();assert.equal((await visible(page)).length,4);assert.match(await page.locator('.focus-sub').innerText(),/全部记录/);
});

test('a named completed work can be found from current scope and opened graphically',async t=>{
 const page=await pageFor(t),search=page.getByRole('searchbox',{name:'查找当前工作屏作品'});await search.fill('completed');assert.equal((await visible(page)).length,0);
 await page.getByRole('button',{name:'在完成记录中查看 1 条匹配作品'}).click();assert.deepEqual(await visible(page),['completed']);assert.equal(await search.inputValue(),'completed');assert.equal(await scope(page,'completed').getAttribute('aria-pressed'),'true');
});

test('a chosen history scope and search persist across fresh reads and counters update',async t=>{
 const page=await pageFor(t);await scope(page,'completed').click();await page.getByRole('searchbox',{name:'查找当前工作屏作品'}).fill('completed');await scope(page,'completed').focus();data.production.push(job('completed-new',['completed'],'交付完成，待发布'));
 await page.evaluate(()=>window.dispatchEvent(new Event('focus')));await ready(page);assert.equal(await scope(page,'completed').getAttribute('aria-pressed'),'true');assert.match(await scope(page,'completed').innerText(),/完成记录\s*3/);assert.equal(await scope(page,'completed').evaluate(e=>e===document.activeElement),true);assert.equal(await page.getByRole('searchbox',{name:'查找当前工作屏作品'}).inputValue(),'completed');assert.equal((await visible(page)).length,2);
});

test('source failure clears all history scopes and reports unavailable counts without reusing old records',async t=>{
 const page=await pageFor(t);await scope(page,'completed').click();data.production_status='unavailable';await page.getByRole('button',{name:'刷新当前工作屏'}).click();await ready(page);
 assert.equal((await visible(page)).length,0);assert.match(await page.locator('.focus-grid').innerText(),/制作数据暂不可用/);assert.match(await scope(page,'completed').innerText(),/—/);assert.equal(await scope(page,'all').isDisabled(),true);
 data=fixture();await page.getByRole('button',{name:'刷新当前工作屏'}).click();await ready(page);assert.equal(await scope(page,'completed').getAttribute('aria-pressed'),'true');assert.equal((await visible(page)).length,2);
});

test('no current production automatically shows completed history, while an explicitly selected empty current scope stays explicit',async t=>{
 const page=await pageFor(t);data.production=data.production.filter(w=>!w.production_workspace.sections.includes('in_progress'));await page.getByRole('button',{name:'刷新当前工作屏'}).click();await ready(page);assert.equal(await scope(page,'completed').getAttribute('aria-pressed'),'true');assert.equal((await visible(page)).length,2);
 await scope(page,'current').click();assert.deepEqual(await visible(page),[]);assert.match(await page.locator('.focus-grid').innerText(),/当前没有制作任务/);await page.getByRole('button',{name:'刷新当前工作屏'}).click();await ready(page);assert.equal(await scope(page,'current').getAttribute('aria-pressed'),'true');assert.deepEqual(await visible(page),[]);
});


test('completed record headings do not carry stale pending progress from earlier production',async t=>{
 const page=await pageFor(t);data.production.find(w=>w.id==='completed').production_workspace.progress={preview:{state:'approved_pending',label:'预览已通过，待接续'}};
 await page.getByRole('button',{name:'刷新当前工作屏'}).click();await ready(page);await scope(page,'completed').click();
 const card=page.locator('.focus-grid [data-work-id="completed"]');assert.equal(await card.locator('.picture-substage').innerText(),'交付完成，待发布');assert.doesNotMatch(await card.getAttribute('aria-label'),/待接续/);
});
