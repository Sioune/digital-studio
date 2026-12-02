'use strict';
const enterPanorama=require('./helpers/enter-panorama.cjs');
const listenBrowser=require('./helpers/listen-browser.cjs');
const {test,before,after}=require('node:test'),assert=require('node:assert/strict'),{chromium}=require('playwright'),{createStudioServer}=require('../studio-server.cjs');
let data,seen,server,browser,base;
function topic(id,status='pending',jobs=[],known='known'){const stamp=new Date().toISOString();return {id,title:'选题浏览 '+id,topic_status:status,collected_at:stamp,updated_at:stamp,production_jobs_status:known,production_jobs:jobs.map(j=>({topic_id:id,production_url:'https://topicv.replit.app/production?job='+j.job_id,...j})),stage_urls:{topics:'https://topicv.replit.app/?topic='+id}}}
function fixture(){const stamp=new Date().toISOString(),p=(id,label)=>({id,title:'关联制作 '+id,production_workspace:{section:'in_progress',sections:['in_progress'],label,updated_at:stamp},stages:{production:{state:'waiting',active:true,updated_at:stamp}},stage_urls:{production:'https://topicv.replit.app/production?job='+id}});return {version:1,status:'ok',observed_at:stamp,works:[],topics_status:'ok',topics_observed_at:stamp,topics:[...Array.from({length:60},(_,i)=>topic('new-'+i)),topic('linked-old','pending',[{job_id:'completed-job',workspace_section:'completed',label:'制作已完成'}]),topic('current','pending',[{job_id:'job-a',workspace_section:'in_progress',label:'等待接续'},{job_id:'job-b',workspace_section:'in_progress',label:'制作失败'}]),topic('rejected','rejected'),topic('unknown','pending',[],'unknown'),topic('flag-only','produced')],production_status:'ok',production_observed_at:stamp,production:[p('job-a','等待接续'),p('job-b','制作失败')]}}
before(async()=>{const provider=()=>data;provider.askAssistant=async input=>{seen=input;return {answer:'已按当前选题范围查询。',refs:[{key:'topic:current',stage:'topics'}]}};server=createStudioServer({getSnapshot:provider});await listenBrowser(server);base='http://127.0.0.1:'+server.address().port;browser=await chromium.launch()});
after(async()=>{await browser.close();await new Promise(r=>server.close(r))});
async function ready(p){await p.waitForFunction(()=>document.querySelector('.app')?.dataset.sync==='ready');await enterPanorama(p)}
async function page(t){data=fixture();seen=null;const p=await browser.newPage({viewport:{width:1500,height:1000}});t.after(()=>p.close());await p.route('**/fann-3d.js',r=>r.abort());await p.goto(base);await ready(p);await p.locator('.screen-hit[data-stage=topics]').click();await ready(p);await p.locator('.zone-plaque[data-stage=topics]').click();await ready(p);return p}
const tag=(p,key)=>p.locator('.focus-status-filters [data-status-filter='+key+']');
const ids=p=>p.locator('.focus-grid .picture-item').evaluateAll(nodes=>nodes.map(n=>n.dataset.workId).sort());
test('topic screen distinguishes new candidates, linked history, current production, rejected and uncertain associations',async t=>{
 const p=await page(t);assert.match(await tag(p,'all').innerText(),/65/);await tag(p,'unlinked').click();assert.match(await tag(p,'unlinked').innerText(),/60/);assert.equal((await ids(p)).length,24);assert.ok((await ids(p)).every(id=>id.startsWith('new-')));
 await tag(p,'linked').click();assert.deepEqual(await ids(p),['current','linked-old']);assert.equal(await p.locator('.focus-grid [data-work-id=linked-old]').getAttribute('href'),'https://topicv.replit.app/?topic=linked-old');
 await tag(p,'in_production').click();assert.deepEqual(await ids(p),['current']);assert.equal(await p.locator('.focus-grid [data-work-id=current]').getAttribute('href'),'https://topicv.replit.app/production?job=job-b','the active failing linked job stays directly actionable');
 await tag(p,'rejected').click();assert.deepEqual(await ids(p),['rejected']);await tag(p,'unknown').click();assert.deepEqual(await ids(p),['flag-only','unknown']);
});
test('topic statistics and title search cover the whole queue beyond the loaded page and clear only the chosen status',async t=>{
 const p=await page(t);await tag(p,'unlinked').click();await p.locator('.focus-load').click();assert.equal((await ids(p)).length,48);await p.getByRole('searchbox',{name:'查找当前工作屏作品'}).fill('new-59');assert.deepEqual(await ids(p),['new-59']);assert.match(await tag(p,'unlinked').innerText(),/1/);
 await p.getByRole('searchbox',{name:'查找当前工作屏作品'}).fill('linked-old');assert.deepEqual(await ids(p),[]);await p.getByRole('button',{name:'清除状态筛选'}).click();assert.deepEqual(await ids(p),['linked-old']);assert.equal(await p.getByRole('searchbox',{name:'查找当前工作屏作品'}).inputValue(),'linked-old');
});
test('a newer exact workbench membership moves a linked topic out of current production after refresh without reclassifying it as new',async t=>{
 const p=await page(t);await tag(p,'in_production').click();const stamp=new Date(Date.now()+1000).toISOString();data.production_observed_at=stamp;for(const w of data.production){w.production_workspace.section='completed';w.production_workspace.sections=['completed'];w.production_workspace.label='制作已完成';w.production_workspace.updated_at=stamp}await tag(p,'in_production').focus();await p.evaluate(()=>window.dispatchEvent(new Event('focus')));await ready(p);
 assert.deepEqual(await ids(p),[]);assert.equal(await tag(p,'in_production').getAttribute('aria-pressed'),'true');assert.equal(await tag(p,'in_production').evaluate(e=>document.activeElement===e),true);await tag(p,'linked').click();assert.deepEqual(await ids(p),['current','linked-old']);await tag(p,'unlinked').click();assert.ok(!(await ids(p)).includes('current'));
});
test('Fann sees one current topic with two linked current jobs, and source failure leaves topic counters unknown',async t=>{
 const p=await page(t);await tag(p,'in_production').click();await p.getByRole('button',{name:'询问 Fann 当前工作屏'}).click();await p.getByLabel('输入工作或进度问题').fill('这里有几个选题，关联了几个制作任务？');await p.locator('.fann-chat-form button').click();await p.waitForFunction(()=>document.querySelector('.fann-chat-form')?.getAttribute('aria-busy')==='false');assert.equal(seen.context.screen.status_filter,'in_production');assert.equal(seen.context.screen.matched_count,1);assert.equal(seen.context.records.find(r=>r.key==='topic:current').facts.topics.current_job_count,2);assert.match(await p.locator('.fann-chat-context').innerText(),/制作中/);
 await p.getByRole('button',{name:'关闭 Fann 对话'}).click();data.topics_status='unavailable';await p.getByRole('button',{name:'刷新当前工作屏'}).click();await ready(p);assert.match(await tag(p,'all').innerText(),/—/);assert.equal(await tag(p,'in_production').isDisabled(),true);assert.deepEqual(await ids(p),[]);
 data=fixture();await p.getByRole('button',{name:'刷新当前工作屏'}).click();await ready(p);assert.deepEqual(await ids(p),['current']);await p.setViewportSize({width:390,height:844});assert.equal(await p.locator('.focus-screen').evaluate(e=>e.scrollWidth>e.clientWidth),false);
});

test('topics reuse an exact linked video cover in all views, prefer native art and never pick an ambiguous historical video',async t=>{
 const p=await page(t),png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=','base64');
 await p.route('**/api/studio/cover/**',r=>r.fulfill({status:200,contentType:'image/png',body:png}));
 const url=id=>'/api/studio/cover/'+id+'/cover_4x3/'+'a'.repeat(64);for(const w of data.production)w.cover_url=url(w.id);data.works=[{id:'completed-job',title:'历史关联视频',cover_url:url('completed-job')}];
 await p.getByRole('button',{name:'刷新当前工作屏'}).click();await ready(p);await tag(p,'linked').click();
 const current=p.locator('.focus-grid [data-work-id=current]'),old=p.locator('.focus-grid [data-work-id=linked-old]');
 assert.equal(await current.locator('img').getAttribute('src'),url('job-b'));assert.equal(await old.locator('img').getAttribute('src'),url('completed-job'));assert.equal(await current.getAttribute('data-cover-origin'),'linked_video');assert.match(await current.innerText(),/关联视频/);
 assert.equal(await p.locator('#screen-topics [data-work-id=current] image').getAttribute('href'),url('job-b'));assert.equal(await p.locator('.zone-items[data-stage=topics] [data-work-id=current] img').getAttribute('src'),url('job-b'));
 const source=data.topics.find(t=>t.id==='current');source.cover_url=url(source.id);await p.getByRole('button',{name:'刷新当前工作屏'}).click();await ready(p);assert.equal(await current.locator('img').getAttribute('src'),url('current'));assert.equal(await current.getAttribute('data-cover-origin'),null);
 delete source.cover_url;const stamp=new Date(Date.now()+1000).toISOString();data.production_observed_at=stamp;for(const w of data.production){w.production_workspace.section='completed';w.production_workspace.sections=['completed']}
 await p.getByRole('button',{name:'刷新当前工作屏'}).click();await ready(p);assert.equal(await current.locator('img').count(),0,'multiple completed linked videos do not supply an arbitrary cover');
 data.pipeline_status='unavailable';data.pipeline_observed_at=null;await p.getByRole('button',{name:'刷新当前工作屏'}).click();await ready(p);assert.equal(await old.locator('img').count(),0,'a failed video source cannot keep supplying an old image');
 await tag(p,'unlinked').click();assert.equal(await p.locator('.focus-grid img').count(),0,'unassociated topics never borrow another work’s image');
});
