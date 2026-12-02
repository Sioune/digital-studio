'use strict';
const enterPanorama=require('./helpers/enter-panorama.cjs');
const {test,before,after}=require('node:test'),assert=require('node:assert/strict'),{chromium}=require('playwright'),{createStudioServer}=require('../studio-server.cjs');
const listenBrowser=require('./helpers/listen-browser.cjs');
let data,browser,server,base,seen;
function work(id,publishState='unknown',active=false){const stamp=new Date().toISOString();return {id,title:'流程作品 '+id,updated_at:stamp,stages:{archive:{state:'done',active:false,updated_at:stamp},publish:{state:publishState,active,updated_at:stamp},analysis:{state:'partial',active:false,updated_at:stamp}},stage_urls:{archive:'https://topicv.replit.app/warehouse?item='+id,publish:'https://topicv.replit.app/publishing?job='+id}}}
function fixture(){
 const stamp=new Date().toISOString(),bad=work('bad','done',true),review=work('review','awaiting_owner',true),history=work('history','failed',false),done=work('done','done'),due=work('due'),future=work('future'),unknown=work('unknown'),noPlan=work('no-plan');
 bad.publish={platforms:[{name:'douyin',reported_status:'failed'}]};
 function sampling(w,task,state='partial'){w.stages.analysis.state=state;w.analysis={kind:'publication_sampling',collection_tasks_status:'known',collection_tasks:[{id:'sample-'+w.id,state:'pending',is_current_work:true,is_due:false,target_hours:24,...task}]}}
 sampling(bad,{state:'missed'});sampling(history,{state:'missed',is_current_work:false});sampling(done,{state:'collected',is_current_work:false},'done');sampling(due,{is_due:true});sampling(future,{});sampling(unknown,{is_current_work:null,is_due:null});sampling(noPlan,{},'not_applicable');noPlan.analysis.source_state='not_applicable';noPlan.analysis.source_reason='nothing_published_yet';noPlan.analysis.collection_tasks=[];
 return {version:1,status:'ok',observed_at:stamp,pipeline_status:'ok',pipeline_observed_at:stamp,works:[bad,review,history,done,due,future,unknown,noPlan],topics_status:'ok',topics_observed_at:stamp,topics:[],production_status:'ok',production_observed_at:stamp,production:[]};
}
before(async()=>{const provider=()=>data;provider.askAssistant=async input=>{seen=input;return {answer:'已按当前工作屏范围查询。',refs:[]}};server=createStudioServer({getSnapshot:provider});await listenBrowser(server);base='http://127.0.0.1:'+server.address().port;browser=await chromium.launch()});
after(async()=>{await browser.close();await new Promise(r=>server.close(r))});
async function ready(p){await p.waitForFunction(()=>document.querySelector('.app')?.dataset.sync==='ready');await enterPanorama(p)}
async function page(t,stage){data=fixture();seen=null;const p=await browser.newPage({viewport:{width:1500,height:1000}});t.after(()=>p.close());await p.route('**/fann-3d.js',r=>r.abort());await p.goto(base);await ready(p);await p.locator('.screen-hit[data-stage='+stage+']').click();await ready(p);await p.locator('.zone-plaque[data-stage='+stage+']').click();await ready(p);return p}
const tag=(p,key)=>p.locator('.focus-status-filters [data-status-filter='+key+']');
const ids=p=>p.locator('.focus-grid .picture-item').evaluateAll(nodes=>nodes.map(n=>n.dataset.workId).sort());
async function ask(p){await p.getByRole('button',{name:'询问 Fann 当前工作屏'}).click();await p.getByLabel('输入工作或进度问题').fill('这里哪些需要处理？');await p.locator('.fann-chat-form button').click();await p.waitForFunction(()=>document.querySelector('.fann-chat-form')?.getAttribute('aria-busy')==='false')}

test('publication error cards are found by their current platform failures without promoting historical failures',async t=>{
 const p=await page(t,'publish');await tag(p,'blocked').click();assert.deepEqual(await ids(p),['bad']);assert.equal(await p.locator('.focus-grid [data-work-id=bad]').getAttribute('href'),'https://topicv.replit.app/publishing?job=bad');assert.match(await p.locator('.focus-grid [data-work-id=bad]').getAttribute('class'),/\bblocked\b/);
 await ask(p);assert.equal(seen.context.screen.status_filter,'blocked');assert.equal(seen.context.screen.matched_count,1);assert.deepEqual(seen.context.screen.matched_record_keys,['work:bad']);assert.match(await p.locator('.fann-chat-context').innerText(),/当前异常/);
 await p.getByRole('button',{name:'关闭 Fann 对话'}).click();await tag(p,'unknown').click();assert.ok((await ids(p)).includes('history'));
 await tag(p,'done').click();assert.deepEqual(await ids(p),['bad','done'],'aggregate completion and current failure remain distinct overlapping facts');
});
test('analysis filters use task-level current and due facts despite a historical aggregate stage, and separate historical missing work',async t=>{
 const p=await page(t,'analysis');await tag(p,'blocked').click();assert.deepEqual(await ids(p),['bad']);assert.match(await p.locator('.focus-grid [data-work-id=bad]').getAttribute('class'),/\bblocked\b/);
 await tag(p,'due').click();assert.deepEqual(await ids(p),['due']);assert.match(await p.locator('.focus-grid [data-work-id=due]').getAttribute('class'),/\breview\b/);await ask(p);assert.equal(seen.context.screen.matched_count,1);assert.deepEqual(seen.context.screen.matched_record_keys,['work:due']);assert.match(seen.context.screen.label,/已到期/);
 await p.getByRole('button',{name:'关闭 Fann 对话'}).click();await tag(p,'pending').click();assert.deepEqual(await ids(p),['due','future']);await tag(p,'historical').click();assert.deepEqual(await ids(p),['history']);await tag(p,'no_plan').click();assert.deepEqual(await ids(p),['no-plan']);
});

test('a small filtered set uses readable large covers and platform results on desktop and one column on mobile',async t=>{
 const p=await page(t,'publish');await tag(p,'done').click();assert.deepEqual(await ids(p),['bad','done']);assert.equal(await p.locator('.focus-grid').getAttribute('data-density'),'few');
 const cards=p.locator('.focus-grid .picture-item');assert.ok((await cards.first().boundingBox()).width>480);
 const title=cards.first().locator('.picture-name'),rail=cards.first().locator('.publication-platform-rail');assert.ok((await title.boundingBox()).y+(await title.boundingBox()).height<=(await rail.boundingBox()).y,'title and platform results do not overlap');
 await p.setViewportSize({width:390,height:844});assert.ok((await cards.first().boundingBox()).width>320);const one=await cards.first().boundingBox(),two=await cards.nth(1).boundingBox();assert.ok(two.y>=one.y+one.height);assert.equal(await p.locator('.focus-screen').evaluate(e=>e.scrollWidth>e.clientWidth),false);
});
test('workflow filters count the full searched set beyond loaded cards and preserve search and filter after refresh',async t=>{
 const p=await page(t,'publish');data.works.push(...Array.from({length:60},(_,i)=>work('extra-'+i,'awaiting_owner',true)));data.works.at(-1).title='后页的待处理作品';await p.getByRole('button',{name:'刷新当前工作屏'}).click();await ready(p);
 assert.match(await tag(p,'review').innerText(),/61/);await tag(p,'review').click();assert.equal((await ids(p)).length,24);await p.locator('.focus-load').click();assert.equal((await ids(p)).length,48);
 await p.getByRole('searchbox',{name:'查找当前工作屏作品'}).fill('后页');assert.deepEqual(await ids(p),['extra-59']);assert.match(await tag(p,'review').innerText(),/1/);await p.getByRole('button',{name:'刷新当前工作屏'}).click();await ready(p);assert.equal(await tag(p,'review').getAttribute('aria-pressed'),'true');assert.deepEqual(await ids(p),['extra-59']);
});
test('a failed workflow source shows unknown counts and clears cards, then restores the selected status after recovery',async t=>{
 const p=await page(t,'publish');await tag(p,'review').click();await tag(p,'review').focus();data.works.find(w=>w.id==='review').stages.publish.state='done';await p.evaluate(()=>window.dispatchEvent(new Event('focus')));await ready(p);assert.equal(await tag(p,'review').getAttribute('aria-pressed'),'true');assert.equal(await tag(p,'review').evaluate(e=>e===document.activeElement),true);assert.deepEqual(await ids(p),[]);
 data.pipeline_status='unavailable';data.pipeline_observed_at=null;await p.getByRole('button',{name:'刷新当前工作屏'}).click();await ready(p);assert.match(await tag(p,'all').innerText(),/—/);assert.equal(await tag(p,'review').isDisabled(),true);assert.match(await p.locator('.focus-grid').innerText(),/发布数据暂不可用/);
 data=fixture();await p.getByRole('button',{name:'刷新当前工作屏'}).click();await ready(p);assert.deepEqual(await ids(p),['review']);assert.equal(await tag(p,'review').getAttribute('aria-pressed'),'true');
});
test('archive and mobile workflow screens keep compact status controls without horizontal page overflow',async t=>{
 const p=await page(t,'archive');assert.match(await tag(p,'done').innerText(),/8/);await tag(p,'done').click();assert.equal((await ids(p)).length,8);await p.setViewportSize({width:390,height:844});assert.equal(await p.locator('.focus-screen').evaluate(e=>e.scrollWidth>e.clientWidth),false);
 await p.getByRole('searchbox',{name:'查找当前工作屏作品'}).fill('不存在的名称');assert.deepEqual(await ids(p),[]);await p.getByRole('button',{name:'清除状态筛选'}).click();assert.equal(await p.getByRole('searchbox',{name:'查找当前工作屏作品'}).inputValue(),'不存在的名称');assert.equal(await tag(p,'all').getAttribute('aria-pressed'),'true');
});
