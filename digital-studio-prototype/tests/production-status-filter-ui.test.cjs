'use strict';
const enterPanorama=require('./helpers/enter-panorama.cjs');
const listenBrowser=require('./helpers/listen-browser.cjs');
const {test,before,after}=require('node:test'),assert=require('node:assert/strict'),{chromium}=require('playwright'),{createStudioServer}=require('../studio-server.cjs');
let server,browser,base,data,complete;
function job(id,label,review='not_applicable',section='in_progress'){
 const now=new Date().toISOString();return {id,title:'状态筛选作品 '+id,updated_at:now,stages:{production:{state:'waiting',active:section==='in_progress',updated_at:now}},stage_urls:{production:'https://topicv.replit.app/production?job='+id},production_workspace:{section,sections:[section],label,updated_at:now,progress:{owner_review:{state:review}}}};
}
function fixture(){
 const now=new Date().toISOString(),dual=job('dual','成片包装待本人审核','awaiting_owner_review');dual.production_detail={kind:'production_facts',work_id:'dual',observed_at:dual.production_workspace.updated_at,revision:1,packaging:{status:'known',state:'rejected',owner_decision:'reject',version_relation:'current_package',missing_kinds_status:'known',missing_kinds:[]}};
 return {version:1,status:'ok',observed_at:now,works:[],topics_status:'ok',topics_observed_at:now,topics:[],production_status:'ok',production_observed_at:now,production:[job('owner','成片包装待本人审核','awaiting_owner_review'),job('rework','包装已打回，待重交','revision_requested'),job('blocked','制作失败'),job('running','正在制作'),job('waiting','等待执行器'),job('unknown','新站未映射的标签'),dual,job('done','交付完成','not_applicable','completed'),job('published','已发布','not_applicable','published')]};
}
before(async()=>{const provider=()=>data;provider.askAssistant=(input,options)=>complete(input,options);server=createStudioServer({getSnapshot:provider});await listenBrowser(server);base='http://127.0.0.1:'+server.address().port;browser=await chromium.launch();});
after(async()=>{await browser?.close();if(server)await new Promise(r=>server.close(r));});
async function ready(p){await p.waitForFunction(()=>document.querySelector('.app')?.dataset.sync==='ready');await enterPanorama(p);}
async function pageFor(t){data=fixture();complete=async()=>({answer:'已按当前状态筛选查询。',refs:[]});const p=await browser.newPage({viewport:{width:1500,height:1000}});t.after(()=>p.close());await p.route('**/fann-3d.js',r=>r.abort());await p.goto(base);await ready(p);await p.locator('.app').evaluate(e=>e.classList.add('paused'));await p.locator('.screen-hit[data-stage="production"]').click();await ready(p);await p.locator('.zone-plaque[data-stage="production"]').click();await ready(p);return p;}
const tag=(p,key)=>p.locator('.focus-status-filters [data-status-filter="'+key+'"]');
const ids=p=>p.locator('.focus-grid .picture-item').evaluateAll(nodes=>nodes.map(n=>n.dataset.workId).sort());

test('state markers isolate real owner, rework and error facts, preserve overlaps and retain exact work links',async t=>{
 const p=await pageFor(t);assert.equal(await tag(p,'owner').count(),1);assert.match(await tag(p,'all').innerText(),/全部状态\s*7/);assert.match(await tag(p,'owner').innerText(),/待本人\s*2/);
 await tag(p,'owner').click();assert.deepEqual(await ids(p),['dual','owner']);assert.equal(await p.locator('.focus-grid [data-work-id="owner"]').getAttribute('href'),'https://topicv.replit.app/production?job=owner');
 await tag(p,'blocked').click();assert.deepEqual(await ids(p),['blocked','dual']);assert.equal(await tag(p,'blocked').getAttribute('aria-pressed'),'true');
 await tag(p,'rework').click();assert.deepEqual(await ids(p),['rework']);
 await p.locator('[data-production-scope="all"]').click();assert.equal(await tag(p,'all').getAttribute('aria-pressed'),'true');await tag(p,'done').click();assert.deepEqual(await ids(p),['done','published']);assert.match(await p.locator('.focus-grid [data-work-id=published]').getAttribute('class'),/\bdone\b/);
});

test('counts and searching cover the full scope beyond the loaded gallery page',async t=>{
 const p=await pageFor(t);data.production.push(...Array.from({length:60},(_,i)=>job('more-'+i,'成片待本人审核','awaiting_owner_review')));data.production.at(-1).title='后页目标作品';await p.getByRole('button',{name:'刷新当前工作屏'}).click();await ready(p);assert.match(await tag(p,'owner').innerText(),/待本人\s*62/);await tag(p,'owner').click();assert.equal((await ids(p)).length,24);await p.locator('.focus-load').click();assert.equal((await ids(p)).length,48);
 await p.getByRole('searchbox',{name:'查找当前工作屏作品'}).fill('后页目标');assert.deepEqual(await ids(p),['more-59']);assert.match(await tag(p,'owner').innerText(),/待本人\s*1/);assert.equal(await tag(p,'owner').getAttribute('aria-pressed'),'true');
});

test('a selected marker and focus survive refresh, and a source failure reports unknown counters without stale cards',async t=>{
 const p=await pageFor(t);await tag(p,'owner').click();await tag(p,'owner').focus();for(const w of data.production.filter(w=>['owner','dual'].includes(w.id))){w.production_workspace.label='等待执行器';w.production_workspace.progress.owner_review.state='not_applicable'}await p.evaluate(()=>window.dispatchEvent(new Event('focus')));await ready(p);assert.equal(await tag(p,'owner').getAttribute('aria-pressed'),'true');assert.match(await tag(p,'owner').innerText(),/待本人\s*0/);assert.equal(await tag(p,'owner').evaluate(e=>e===document.activeElement),true);assert.deepEqual(await ids(p),[]);assert.match(await p.locator('.focus-grid').innerText(),/没有“待本人”任务/);
 data.production_status='unavailable';await p.getByRole('button',{name:'刷新当前工作屏'}).click();await ready(p);assert.match(await tag(p,'owner').innerText(),/—/);assert.equal(await tag(p,'owner').isDisabled(),true);assert.equal(await tag(p,'all').isDisabled(),true);assert.equal(await p.locator('.focus-match').innerText(),'');assert.deepEqual(await ids(p),[]);
 data=fixture();await p.getByRole('button',{name:'刷新当前工作屏'}).click();await ready(p);assert.deepEqual(await ids(p),['dual','owner']);assert.equal(await tag(p,'owner').getAttribute('aria-pressed'),'true');
});

test('Fann receives the chosen marker and recomputes the exact matching set from the fresh source',async t=>{
 const p=await pageFor(t);let seen;complete=async input=>{seen=input;return {answer:'当前异常有两条。',refs:[{key:'work:blocked',stage:'production'},{key:'work:dual',stage:'production'}]}};await tag(p,'blocked').click();await p.getByRole('button',{name:'询问 Fann 当前工作屏'}).click();await p.getByLabel('输入工作或进度问题').fill('这里有哪些问题？');await p.locator('.fann-chat-form button').click();await p.waitForFunction(()=>document.querySelector('.fann-chat-form')?.getAttribute('aria-busy')==='false');assert.equal(seen.context.screen.status_filter,'blocked');assert.equal(seen.context.screen.matched_count,2);assert.deepEqual(seen.context.screen.matched_record_keys.sort(),['work:blocked','work:dual']);assert.match(await p.locator('.fann-chat-context').innerText(),/异常/);assert.match(await p.locator('.fann-bubble').last().locator('.fann-answer-scope').innerText(),/异常/);
});

test('mobile markers scroll within their own strip and a clear action preserves the scope and title search',async t=>{
 const p=await pageFor(t);await p.setViewportSize({width:390,height:844});assert.equal(await p.locator('.focus-screen').evaluate(e=>e.scrollWidth>e.clientWidth),false);await tag(p,'owner').click();await p.getByRole('searchbox',{name:'查找当前工作屏作品'}).fill('waiting');assert.deepEqual(await ids(p),[]);await p.getByRole('button',{name:'清除状态筛选'}).click();assert.deepEqual(await ids(p),['waiting']);assert.equal(await p.getByRole('searchbox',{name:'查找当前工作屏作品'}).inputValue(),'waiting');assert.equal(await p.locator('[data-production-scope="current"]').getAttribute('aria-pressed'),'true');
});

test('an active action filter keeps tracking an empty current queue instead of silently switching to completed history',async t=>{
 const p=await pageFor(t);data.production=data.production.filter(w=>w.id==='owner');await p.getByRole('button',{name:'刷新当前工作屏'}).click();await ready(p);await tag(p,'owner').click();const job=data.production[0];job.production_workspace.section='completed';job.production_workspace.sections=['completed'];job.production_workspace.label='交付完成';job.production_workspace.progress.owner_review.state='not_applicable';await p.getByRole('button',{name:'刷新当前工作屏'}).click();await ready(p);assert.equal(await p.locator('[data-production-scope="current"]').getAttribute('aria-pressed'),'true');assert.deepEqual(await ids(p),[]);assert.match(await tag(p,'owner').innerText(),/待本人\s*0/);
 await p.getByRole('button',{name:'清除状态筛选'}).click();assert.deepEqual(await ids(p),['owner']);assert.equal(await p.locator('[data-production-scope="completed"]').getAttribute('aria-pressed'),'true');assert.equal(await p.locator('.focus-status-filters').isVisible(),false,'completed history does not repeat identical all/done counters');
});
