'use strict';
const enterPanorama=require('./helpers/enter-panorama.cjs');
const listenBrowser=require('./helpers/listen-browser.cjs');
const {test}=require('node:test'),assert=require('node:assert/strict');
const {safePublicationEntry,safeEntryLinks}=require('../studio-media.cjs');
const {readPipeline}=require('../pipeline-reader.cjs');
const Assistant=require('../dist/studio-assistant.js');
const stamp='2026-11-11T06:00:00.000Z',now=()=>Date.parse(stamp);
function work(){return {work_id:'job_one',identity:{job_id:'job_one',publication_task_ids:['pt_one','pt_two']},title:'一条作品',updated_at:stamp,warehouse_items:[{warehouse_item_id:'wh_one'}],stages:[{stage:'publication',state:'waiting',active:true,updated_at:stamp,platforms:[{task_id:'pt_one',platform:'douyin',status:'queued'},{task_id:'pt_two',platform:'bilibili',status:'queued'}]}],entry_links:{publication:{url:'/publishing?job_id=job_one',target:{job_id:'job_one',warehouse_item_id:'wh_one',publication_task_ids:['pt_one','pt_two']}}}}}
const page=works=>({schema:'replit-studio-read-v1',pipeline_schema:'replit-studio-pipeline-v1',read_only:true,source_system:'topic-video',observed_at:stamp,works,next_cursor:null});

test('source publication links preserve exact job warehouse or platform-task identity without choosing a platform',()=>{
 const w=work();assert.deepEqual(safePublicationEntry(w),{url:'https://topicv.replit.app/publishing?job_id=job_one',work_id:'job_one',identity_type:'job_id',identity_value:'job_one'});
 w.entry_links.publication.url='/publishing?warehouse_item_id=wh_one';assert.equal(safePublicationEntry(w).identity_value,'wh_one');assert.equal(safeEntryLinks(w).publish,'https://topicv.replit.app/publishing?warehouse_item_id=wh_one');
 w.entry_links.publication.url='/publishing?task_id=pt_two';assert.equal(safePublicationEntry(w).identity_value,'pt_two');
 const onlyWarehouse=work();onlyWarehouse.work_id='wh_one';onlyWarehouse.identity={publication_task_ids:['pt_one','pt_two']};onlyWarehouse.entry_links.publication.url='/publishing?warehouse_item_id=wh_one';onlyWarehouse.entry_links.publication.target.job_id=null;assert.equal(safePublicationEntry(onlyWarehouse).work_id,'wh_one');
});

test('missing malformed conflicting or cross-work publication entries remain unavailable rather than guessed',()=>{
 for(const mutate of [
  w=>w.entry_links.publication.url=null,
  w=>w.entry_links.publication.url='/publishing?job_id=another_job',
  w=>w.entry_links.publication.target.job_id='another_job',
  w=>w.identity.job_id='another_job',
  w=>w.entry_links.publication.url='//evil.example/publishing?job_id=job_one',
  w=>w.entry_links.publication.url='https://topicv.replit.app/publishing?job_id=job_one',
  w=>w.entry_links.publication.url='/publishing?job_id=job_one&task_id=pt_one',
  w=>w.entry_links.publication.url='/publishing?job_id=job_one#other',
  w=>{w.entry_links.publication.url='/publishing?warehouse_item_id=wh_missing';w.entry_links.publication.target.warehouse_item_id='wh_missing'},
  w=>{w.entry_links.publication.url='/publishing?warehouse_item_id=wh_one';w.warehouse_items.push({warehouse_item_id:'wh_one'})},
  w=>{w.entry_links.publication.url='/publishing?task_id=pt_one';w.identity.publication_task_ids=['pt_two']},
  w=>{w.entry_links.publication.url='/publishing?task_id=pt_one';w.stages[0].platforms.push({...w.stages[0].platforms[0]})},
 ]){const w=work();mutate(w);assert.equal(safePublicationEntry(w),null);assert.equal(safeEntryLinks(w).publish,undefined)}
});

test('the pipeline and Fann retain the same source publication destination and expose it in named answers',async()=>{
 const raw=work();const snap=await readPipeline({token:'test-only',now,getPage:async()=>page([raw]),mapPlatform:p=>({name:p.platform,status:'waiting',reported_status:p.status})});
 const w=snap.works[0];assert.equal(w.publish.entry.work_id,w.id);assert.equal(w.stage_urls.publish,'https://topicv.replit.app/publishing?job_id=job_one');
 const result=Assistant.answer(snap,'一条作品发布进度',{now:now()});assert.equal(result.matched_count,1);assert.equal(result.links.length,1);assert.equal(result.links[0].stage,'publish');assert.equal(result.links[0].url,w.stage_urls.publish);
 w.publish.entry.identity_value='another_job';assert.equal(Assistant.answer(snap,'一条作品发布进度',{now:now()}).links.length,0);
});

test('the actual publication screen links directly to the source work page and the source-selected task survives the click',async t=>{
 const {chromium}=require('playwright'),{createStudioServer}=require('../studio-server.cjs');
 const at=new Date().toISOString(),w={id:'job_one',title:'对应的发布作品',updated_at:at,stages:{publish:{state:'waiting',active:true,updated_at:at}},stage_urls:{publish:'https://topicv.replit.app/publishing?job_id=job_one'},publish:{entry:{url:'https://topicv.replit.app/publishing?job_id=job_one',work_id:'job_one',identity_type:'job_id',identity_value:'job_one'},platforms:[]}};
 const server=createStudioServer({getSnapshot:async()=>({version:1,status:'ok',observed_at:new Date().toISOString(),works:[w]})});await listenBrowser(server);t.after(()=>new Promise(r=>server.close(r)));
 const browser=await chromium.launch({headless:true});t.after(()=>browser.close());const context=await browser.newContext({viewport:{width:1500,height:1000}});await context.route('https://topicv.replit.app/**',route=>route.fulfill({status:200,contentType:'text/html',body:'<main>合成目标页面：job_one</main>'}));
 const p=await context.newPage();await p.route('**/fann-3d.js',r=>r.abort());await p.goto('http://127.0.0.1:'+server.address().port);await p.waitForFunction(()=>document.querySelector('.app')?.dataset.sync==='ready');await enterPanorama(p);await p.locator('.screen-hit[data-stage="publish"]').click();await p.waitForFunction(()=>document.querySelector('.studio-board')?.dataset.sync==='ready');
 const card=p.locator('.zone-items[data-stage="publish"] [data-work-id="job_one"]');assert.equal(await card.getAttribute('href'),w.stage_urls.publish);assert.match(await card.getAttribute('aria-label'),/打开原站对应工作/);
 const [target]=await Promise.all([context.waitForEvent('page'),card.click()]);await target.waitForLoadState('domcontentloaded');assert.equal(target.url(),w.stage_urls.publish);assert.match(await target.locator('main').innerText(),/job_one/);assert.equal(await p.locator('.sb-detail').count(),0);
});
