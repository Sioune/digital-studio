'use strict';
require('./helpers/auto-panorama.cjs');
const listenBrowser=require('./helpers/listen-browser.cjs');

// Exercise the actual browser UI against synthetic local snapshots. No live
// upstream, credentials, publication, or changes to the user's work are used.
const {test, before, after} = require('node:test');
const assert = require('node:assert/strict');
const {chromium} = require('playwright');
const {createStudioServer} = require('../studio-server.cjs');
const {StudioReadError} = require('../studio-errors.cjs');

let browser, server, base, provider;
const ids = ['topics','production','archive','publish','analysis'];
const stamp = () => new Date().toISOString();
const phase = (state, active, updated_at) => ({state,active,updated_at});
function makeWork(id,title,changes={},extra={}) {
  const now=stamp(); return {id,title,updated_at:now,
    stages:Object.fromEntries(ids.map(k=>[k,changes[k]||phase('unknown',null,now)])),
    publish:{updated_at:now,target_platforms:[],platforms:[]},
    analysis:{updated_at:now,status:'unknown',records:[]},...extra};
}
function snapshot(){
 const now=stamp();
 const waiting=makeWork('a','制作待本人',{production:phase('awaiting_owner',true,now)});
 const running=makeWork('b','制作进行中',{production:phase('in_progress',true,now)});
 const history=makeWork('c','历史制作记录',{production:phase('in_progress',false,now)});
 const publication=makeWork('d','发布回执待核验',{publish:phase('done',true,now)});
 publication.publish.platforms=[{name:'douyin',status:'unknown',conflict:true,reported_status:'published',evidence_level:'executor_reported'}];
 return {version:1,status:'ok',observed_at:now,works:[waiting,running,history,publication]};
}
before(async()=>{
 server=createStudioServer({getSnapshot:()=>provider()});
 await listenBrowser(server);
 base='http://127.0.0.1:'+server.address().port;
 browser=await chromium.launch({headless:true});
});
after(async()=>{await browser?.close();if(server)await new Promise(resolve=>server.close(resolve))});
async function pageFor(t,getSnapshot,setup){
 // Older fixtures only described workflow records. Supply a synthetic current
 // workspace feed for tests of production UI; missing-feed behavior is tested
 // separately in screen-attention-ui.test.cjs.
 provider=async()=>{const data=await getSnapshot();if(data?.status!=='ok'||data.production_status!==undefined)return data;
  return {...data,production_status:'ok',production_observed_at:data.observed_at,
   production:data.works.filter(w=>w.stages?.production?.state!=='unknown').map(w=>{const p=w.stages.production;
    const label=p.active===null?'状态未知':p.review_next_step||(p.nodes?.some(n=>n.node==='script'&&n.state==='done')?'口播稿已批准':({in_progress:'正在制作',awaiting_owner:'待本人审核',blocked:'异常',waiting:'待处理',done:'交付完成'}[p.state]||'状态未知'));
    return {...w,production_workspace:{section:p.active===false?'completed':'in_progress',label,updated_at:p.updated_at}};})};};
 const page=await browser.newPage({viewport:{width:1500,height:1000}});
 t.after(()=>page.close());if(setup)await setup(page);await page.goto(base);
 await page.waitForFunction(()=>!document.querySelector('#demo-summary').textContent.includes('正在连接'));
 return page;
}
async function openZone(page,id='production'){
 await page.locator('.screen-hit[data-stage="'+id+'"]').click();
 await page.locator('.studio-board.open .zone-viewport').waitFor();
 await page.waitForFunction(()=>{const s=document.querySelector('#demo-summary')?.textContent||'';return !s.includes('正在读取')&&!s.includes('正在连接')});
}
function monitor(page,id){return page.locator('.zone-monitor').nth(ids.indexOf(id))}

test('source records without stage timestamps remain discoverable on their screen',async t=>{
 const now=stamp(),data=snapshot();
 data.topics_status='ok';data.topics_observed_at=now;data.topics=[makeWork('timeless-topic','没有更新时间的已制作选题',{topics:phase('done',false,null)},{topic_status:'produced',production_jobs_status:'known',production_jobs:[],stage_urls:{topics:'https://topicv.replit.app/?topic=timeless-topic'}})];
 data.production_status='ok';data.production_observed_at=now;data.production=[makeWork('timeless-job','没有更新时间的完成制作',{production:phase('done',false,null)},{production_workspace:{section:'completed',sections:['completed'],label:'交付完成，待发布',updated_at:null},stage_urls:{production:'https://topicv.replit.app/production?job=timeless-job'}})];
 const page=await pageFor(t,()=>data);await openZone(page,'topics');await page.locator('.zone-plaque[data-stage="topics"]').click();
 const topic=page.locator('.focus-grid [data-work-id="timeless-topic"]');assert.equal(await topic.count(),1);assert.match(await topic.getAttribute('aria-label'),/已标记制作/);assert.equal(await topic.getAttribute('href'),'https://topicv.replit.app/?topic=timeless-topic');
 await page.getByRole('button',{name:'返回工作区'}).click();await page.locator('.zone-plaque[data-stage="production"]').click();
 const job=page.locator('.focus-grid [data-work-id="timeless-job"]');assert.equal(await job.count(),1);assert.match(await job.getAttribute('aria-label'),/交付完成/);assert.equal(await job.getAttribute('href'),'https://topicv.replit.app/production?job=timeless-job');
});

test('an actively leased executor appears as running on the production screen and linked topic',async t=>{
 const now=stamp(),data=snapshot();
 const job=makeWork('active-job','执行中的作品',{production:phase('in_progress',true,now)},{production_workspace:{section:'in_progress',sections:['in_progress'],label:'执行器已领单 · 租约有效',execution_condition:'running',updated_at:now}});
 data.production_status='ok';data.production_observed_at=now;data.production=[job];
 data.topics_status='ok';data.topics_observed_at=now;data.topics=[makeWork('topic-active','关联中的选题',{topics:phase('done',false,now)},{topic_status:'pending',production_jobs_status:'known',production_jobs:[{job_id:job.id,topic_id:'topic-active',workspace_section:'in_progress',label:job.production_workspace.label}]})];
 const page=await pageFor(t,()=>data);await openZone(page,'production');
 assert.match(await monitor(page,'production').getAttribute('aria-label'),/进行 1/);
 assert.equal(await monitor(page,'production').locator('.picture-status.running').count(),1);
 assert.equal(await monitor(page,'topics').locator('.picture-status.running').count(),1);
});

test('opening a workspace reads again and shows source node progress',async t=>{
 let n=0;const first=snapshot();const current=snapshot();current.works[1].title='最新制作任务';current.works[1].stages.production.nodes=[{node:'script',label:'口播稿',state:'done',raw_status:'approved'},{node:'video',label:'视频',state:'not_started',raw_status:null}];
 const page=await pageFor(t,()=>++n===1?first:current);await openZone(page,'production');
 await page.waitForFunction(()=>document.querySelector('.studio-board.open')?.textContent.includes('最新制作任务'));
 assert.ok(n>=2);assert.match(await page.locator('.studio-board.open').innerText(),/口播稿已批准/);assert.doesNotMatch(await page.locator('.studio-board.open').innerText(),/视频未开始/);
 const before=n;await page.locator('.zone-plaque[data-stage="production"]').click();
 await page.waitForFunction(()=>document.querySelector('.focus-grid')?.textContent.includes('最新制作任务'));
 assert.ok(n>before);
});

test('active video review takes precedence over stale production milestones',async t=>{
 const data=snapshot();const item=data.works[0];item.title='普通版待审';item.stages.production.nodes=[{node:'script',label:'口播稿',state:'done',raw_status:'approved'},{node:'video',label:'视频',state:'not_started',raw_status:null}];item.stages.production.review_next_step='等待本人审核：普通版视频审核';
 const page=await pageFor(t,()=>data);await openZone(page,'production');await page.waitForFunction(()=>document.querySelector('.studio-board.open')?.textContent.includes('普通版待审'));
 const card=page.locator('.zone-items[data-stage="production"] [data-work-id="a"]');assert.match(await card.innerText(),/等待本人审核：普通版视频审核/);assert.doesNotMatch(await card.innerText(),/视频未开始/);
});

test('opening while a request is pending discards it and obtains a newer snapshot',async t=>{
 let requests=0,release;const old=snapshot(),latest=snapshot();latest.works[1].title='访问后的最新任务';
 const pending=new Promise(resolve=>{release=resolve});
 const page=await pageFor(t,()=>{requests++;return requests===1?old:requests===2?pending:latest});
 await page.getByRole('button',{name:'刷新数据'}).click();await page.waitForFunction(()=>document.querySelector('#demo-summary').textContent.includes('正在读取'));
 await openZone(page,'production');await page.waitForFunction(()=>document.querySelector('.studio-board.open')?.textContent.includes('访问后的最新任务'));
 assert.ok(requests>=3);assert.doesNotMatch(await page.locator('.studio-board.open').innerText(),/制作进行中/);release(old);
});

test('returning to a visible page fetches the current snapshot again',async t=>{
 let n=0;const first=snapshot(),current=snapshot();current.works[1].title='切回时的最新任务';
 const page=await pageFor(t,()=>++n===1?first:current);
 await page.evaluate(()=>{Object.defineProperty(document,'hidden',{configurable:true,value:false});document.dispatchEvent(new Event('visibilitychange'))});
 await page.waitForFunction(()=>document.querySelector('#demo-summary').textContent.includes('当前制作'));
 assert.ok(n>=2);
 await openZone(page,'production');await page.waitForFunction(()=>document.querySelector('.studio-board.open')?.textContent.includes('切回时的最新任务'));
});

test('published topic feed shows all visible source topics with their own status and links',async t=>{
 const now=stamp(),data=snapshot();
 const topic=(id,title,status,state,active)=>makeWork(id,title,{topics:phase(state,active,now)},{topic_status:status,production_jobs_status:'known',production_jobs:status==='produced'?[{job_id:'job-'+id,topic_id:id,workspace_section:'in_progress',workspace_sections:['in_progress'],label:'口播稿已批准'}]:[],stage_urls:{topics:'https://topicv.replit.app/?topic='+id}});
 data.topics_status='ok';data.topics_observed_at=now;data.topics_total=3;data.topics=[topic('t-new','真实待选选题','pending','waiting',true),topic('t-made','已做成视频的选题','produced','done',false),topic('t-rejected','真实已拒绝选题','rejected','cancelled',false)];
 data.works.push(makeWork('obsolete','仅工作流中的旧选题',{topics:phase('done',false,now)}));
 const page=await pageFor(t,()=>data);await openZone(page,'topics');await page.locator('.zone-plaque[data-stage="topics"]').click();
 await page.waitForFunction(()=>document.querySelector('.focus-grid')?.textContent.includes('真实待选选题'));
 const focus=page.locator('.focus-screen');const text=await focus.innerText();
 assert.match(text,/真实待选选题/);assert.match(text,/已做成视频的选题/);assert.match(text,/真实已拒绝选题/);assert.doesNotMatch(text,/仅工作流中的旧选题|选题库数据未接入/);
 assert.match(await focus.locator('[data-work-id="t-made"]').getAttribute('aria-label'),/制作中.*选题池：已标记制作/);assert.match(await focus.locator('[data-work-id="t-rejected"]').getAttribute('aria-label'),/已拒绝/);
 assert.equal(await focus.locator('[data-work-id="t-new"]').getAttribute('href'),'https://topicv.replit.app/?topic=t-new');
 assert.match(await page.locator('#sb-meta').textContent(),/选题 3 条/);
 assert.match(await page.locator('#demo-summary').textContent(),/选题 3 条.*作品 5 条.*北京时间/);
 assert.equal(await focus.locator('.topic-source-card').count(),3);assert.equal(await focus.locator('.topic-source-art svg').count(),3);assert.match(await focus.locator('[data-work-id="t-new"] .topic-source-time').textContent(),/^更新 \d\d-\d\d \d\d:\d\d$/);assert.doesNotMatch(text,/暂无封面/);
});

test('unlinked topics sort by collection then publication time before bulk status updates',async t=>{
 const now=stamp(),data=snapshot();data.topics_status='ok';data.topics_observed_at=now;
 const row=(id,collected,published)=>makeWork(id,id,{topics:phase('waiting',true,now)},{topic_status:'pending',production_jobs_status:'known',production_jobs:[],collected_at:collected,published_at:published,stage_urls:{topics:'https://topicv.replit.app/?topic='+id}});
 data.topics=[row('old','2026-01-01T00:00:00Z','2026-01-10T00:00:00Z'),row('latest-old-publication','2026-02-01T00:00:00Z','2026-01-01T00:00:00Z'),row('latest-new-publication','2026-02-01T00:00:00Z','2026-01-15T00:00:00Z'),row('latest-no-publication','2026-02-01T00:00:00Z',null),row('missing',null,null)];
 const page=await pageFor(t,()=>data);await openZone(page,'topics');await page.locator('.zone-plaque[data-stage="topics"]').click();
 assert.deepEqual(await page.locator('.focus-grid [data-work-id]').evaluateAll(els=>els.map(e=>e.dataset.workId)),['latest-new-publication','latest-old-publication','latest-no-publication','old','missing']);
 assert.match(await page.locator('[data-work-id="old"] .topic-source-time').first().textContent(),/^采集 /);
 assert.match(await page.locator('[data-work-id="missing"] .topic-source-time').first().textContent(),/^更新 /);
});

test('screen search finds source titles only through the same work identity',async t=>{
 const now=stamp(),data=snapshot(),old=makeWork('job-same','原视频名称 ABC',{production:phase('waiting',true,now)});
 data.works=[old,makeWork('job-other','不相干作品',{production:phase('waiting',true,now)})];data.production_status='ok';data.production_observed_at=now;
 data.production=[{...old,title:'制作台新名称',production_workspace:{section:'in_progress',sections:['in_progress'],label:'口播稿已批准',updated_at:now},stage_urls:{production:'https://topicv.replit.app/production?job=job-same'}}];
 const page=await pageFor(t,()=>data);await openZone(page,'production');await page.locator('.zone-plaque[data-stage="production"]').click();await page.getByRole('searchbox',{name:'查找当前工作屏作品'}).fill('原视频名称');
 const cards=page.locator('.focus-grid [data-work-id]');assert.equal(await cards.count(),1);assert.equal(await cards.first().getAttribute('data-work-id'),'job-same');assert.match(await cards.first().getAttribute('aria-label'),/制作台新名称.*匹配关联名称：原视频名称 ABC/);assert.match(await page.locator('.focus-match').innerText(),/1 条匹配关联名称/);
});

test('topic imagery remains primary and image failure falls back to the source document card',async t=>{
 const now=stamp(),data=snapshot(),digest='f'.repeat(64);
 const topic=id=>makeWork(id,'真实选题 '+id,{topics:phase('waiting',true,now)},{topic_status:'pending',production_jobs_status:'known',production_jobs:[],cover_url:'/api/studio/cover/'+id+'/cover_4x3/'+digest,stage_urls:{topics:'https://topicv.replit.app/?topic='+id}});
 data.topics_status='ok';data.topics_observed_at=now;data.topics=[topic('topic-good'),topic('topic-bad')];
 const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=','base64');
 const page=await pageFor(t,()=>data,p=>p.route('**/api/studio/cover/**',route=>route.request().url().includes('/topic-good/')?route.fulfill({status:200,contentType:'image/png',body:png}):route.fulfill({status:404,body:''})));
 await openZone(page,'topics');await page.locator('.zone-plaque[data-stage="topics"]').click();await page.waitForFunction(()=>document.querySelector('.focus-grid [data-work-id="topic-bad"] .topic-source-art'));
 const good=page.locator('.focus-grid [data-work-id="topic-good"]'),bad=page.locator('.focus-grid [data-work-id="topic-bad"]');
 assert.equal(await good.locator('img').count(),1);assert.equal(await good.locator('.topic-source-art').count(),0);assert.equal(await bad.locator('.topic-source-art').count(),1);assert.equal(await bad.locator('.picture-empty').count(),0);assert.equal(await bad.getAttribute('href'),'https://topicv.replit.app/?topic=topic-bad');
 const bounds=await bad.locator('.picture-name').boundingBox(),dateBounds=await bad.locator('.topic-source-time').boundingBox();assert.ok(bounds.y>=dateBounds.y+dateBounds.height,'source date and topic title do not overlap');
});

test('graphical topic screen searches the complete list beyond the first page',async t=>{
 const now=stamp(),data=snapshot();data.topics_status='ok';data.topics_observed_at=now;
 data.topics=Array.from({length:40},(_,i)=>makeWork('search-'+i,i===39?'深空目标选题':'普通选题 '+i,{topics:phase('waiting',true,now)},{topic_status:'pending',production_jobs_status:'known',production_jobs:[],stage_urls:{topics:'https://topicv.replit.app/?topic=search-'+i}}));
 const page=await pageFor(t,()=>data);await openZone(page,'topics');await page.locator('.zone-plaque[data-stage="topics"]').click();
 const search=page.getByRole('searchbox',{name:'查找当前工作屏作品'});await search.focus();
 await search.evaluate(e=>{window.testComposingInput=e;e.dispatchEvent(new CompositionEvent('compositionstart',{bubbles:true}));e.value='深';e.dispatchEvent(new InputEvent('input',{bubbles:true,isComposing:true,data:'深'}));document.querySelectorAll('button').forEach(b=>{if(b.textContent==='刷新数据')b.click()})});
 await page.waitForTimeout(500);assert.equal(await search.evaluate(e=>e===window.testComposingInput),true);
 await search.evaluate(e=>{e.value='深空目标';e.dispatchEvent(new CompositionEvent('compositionend',{bubbles:true,data:'深空目标'}))});
 assert.equal(await search.inputValue(),'深空目标');
 const focus=page.locator('.focus-screen');await page.waitForFunction(()=>document.querySelector('.focus-grid')?.textContent.includes('深空目标选题'),null,{timeout:10000}).catch(async()=>{throw Error('search result: '+(await focus.innerText()).slice(0,700))});
 assert.equal(await focus.locator('.picture-item').count(),1);assert.match(await focus.innerText(),/找到 1 \/ 40 条/);
 assert.equal(await focus.locator('.picture-item').getAttribute('href'),'https://topicv.replit.app/?topic=search-39');
 await search.evaluate(e=>e.setSelectionRange(2,2));await search.press('Backspace');assert.equal(await search.inputValue(),'深目标');assert.equal(await search.evaluate(e=>e.selectionStart),1);
 await search.fill('没有这个标题');assert.match(await focus.innerText(),/没有匹配的作品/);
 await search.fill('');assert.equal(await focus.locator('.picture-item').count(),24);
});

test('list refresh updates focused filters without breaking input or an active composition',async t=>{
 const now=stamp(),data=snapshot();const job=makeWork('filter-job','匹配作品',{production:phase('waiting',true,now)},{production_workspace:{section:'in_progress',sections:['in_progress'],label:'口播稿已批准',updated_at:now}});data.production_status='ok';data.production_observed_at=now;data.production=[job];
 const page=await pageFor(t,()=>data);await openZone(page,'production');await monitor(page,'production').locator('[data-work-id="filter-job"]').click();await page.locator('.sb-tab').filter({hasText:'选题制作'}).click();const input=page.locator('.sb-filters input');await input.fill('匹配');await input.evaluate(e=>e.setSelectionRange(1,1));
 job.production_workspace.label='成片待本人审核';await page.evaluate(()=>[...document.querySelectorAll('button')].find(b=>b.textContent==='刷新数据').click());await page.waitForFunction(()=>document.querySelector('.sb-list')?.textContent.includes('成片待本人审核'));assert.equal(await page.locator('.sb-filters input').inputValue(),'匹配');assert.equal(await page.locator('.sb-filters input').evaluate(e=>e.selectionStart),1);assert.equal(await page.locator('.sb-filters input').evaluate(e=>e===document.activeElement),true);
 const current=page.locator('.sb-filters input');await current.evaluate(e=>{window.listInput=e;e.dispatchEvent(new CompositionEvent('compositionstart',{bubbles:true}))});job.production_workspace.label='执行中';const refreshed=page.waitForResponse(r=>r.url().endsWith('/api/studio/live')&&r.status()===200);await page.evaluate(()=>[...document.querySelectorAll('button')].find(b=>b.textContent==='刷新数据').click());await refreshed;await page.waitForFunction(()=>document.querySelector('.studio-board')?.dataset.sync==='ready');assert.equal(await current.evaluate(e=>e===window.listInput),true);await current.evaluate(e=>e.dispatchEvent(new CompositionEvent('compositionend',{bubbles:true})));await page.waitForFunction(()=>document.querySelector('.sb-list')?.textContent.includes('执行中'));assert.equal(await page.locator('.sb-filters input').inputValue(),'匹配');
 job.production_workspace.label='成片待本人审核';const select=page.locator('.sb-filters select');await select.selectOption('review');await select.focus();await page.evaluate(()=>[...document.querySelectorAll('button')].find(b=>b.textContent==='刷新数据').click());await page.waitForFunction(()=>document.querySelector('.sb-list')?.textContent.includes('成片待本人审核'));assert.equal(await page.locator('.sb-filters select').inputValue(),'review');assert.equal(await page.locator('.sb-filters select').evaluate(e=>e===document.activeElement),true);
});

test('topic pool disposition stays separate from explicit production associations',async t=>{
 const now=stamp(),data=snapshot();
 const topic=(id,title,jobs,status='pending',relation='known')=>makeWork(id,title,{topics:phase('waiting',true,now)},{topic_status:status,production_jobs_status:relation,production_jobs:jobs,stage_urls:{topics:'https://topicv.replit.app/?topic='+id}});
 const job=(id,section,sections=[section])=>({job_id:'job-'+id,topic_id:id,workspace_section:section,workspace_sections:sections});
 data.topics_status='ok';data.topics_observed_at=now;data.topics=[
  topic('fable','Fable 已有完成任务',[job('fable','completed')]),
  topic('active','已有进行中的任务',[{...job('active','in_progress'),label:'口播稿已批准',production_url:'https://topicv.replit.app/production?job=job-active'}]),
  topic('overlap','多个分组的制作任务',[{...job('overlap','completed',['completed','in_progress']),label:'普通版成片待本人审核'}]),
  topic('multi','同一选题多个制作任务',[{...job('multi','in_progress'),job_id:'job-multi-1',label:'口播稿已批准',production_url:'https://topicv.replit.app/production?job=job-multi-1'},{...job('multi','in_progress'),job_id:'job-multi-2',label:'普通版成片待本人审核',production_url:'https://topicv.replit.app/production?job=job-multi-2'}]),
  topic('partial','关联不完整的制作任务',[{...job('partial','in_progress'),label:'口播稿已批准',production_url:'https://topicv.replit.app/production?job=other'}],'pending','unknown'),
  topic('published','已有发布任务',[job('published','completed',['completed','published'])],'produced'),
  topic('cancelled','制作任务已取消',[job('cancelled','cancelled')]),
  topic('future','制作分组未知',[job('future','future-section')]),
  topic('uncertain','关联数据不完整',[],'pending','unknown'),
  topic('new','真实尚未关联选题',[])
 ];
 const page=await pageFor(t,()=>data);await openZone(page,'topics');
 const monitorItems=monitor(page,'topics').locator('.picture-item');
 assert.equal(await monitorItems.first().getAttribute('data-work-id'),'overlap','a linked task awaiting review stays pinned');
 assert.equal(await monitorItems.nth(1).getAttribute('data-work-id'),'new','the other screen slot starts with the newest unlinked topic');
 await page.locator('.zone-plaque[data-stage="topics"]').click();await page.waitForFunction(()=>document.querySelector('.focus-grid')?.textContent.includes('Fable 已有完成任务'));
 const focus=page.locator('.focus-screen');assert.match(await focus.innerText(),/总计 10 · 未关联待选 1 · 已关联 7 · 关联待确认 2/);
 assert.equal(await focus.locator('.focus-grid .picture-item').first().getAttribute('data-work-id'),'new','the expanded gallery sorts unlinked pending topics first');
 const fable=focus.locator('[data-work-id="fable"]');assert.match(await fable.getAttribute('aria-label'),/制作已完成.*选题池：待处理/);assert.doesNotMatch(await fable.getAttribute('aria-label'),/未关联待选/);assert.equal(await fable.locator('.picture-status.done').count(),1);
 const active=focus.locator('[data-work-id="active"]');assert.match(await active.getAttribute('aria-label'),/制作中.*口播稿已批准/);
 assert.equal(await active.getAttribute('href'),'https://topicv.replit.app/production?job=job-active');
 const overlap=focus.locator('[data-work-id="overlap"]');assert.match(await overlap.getAttribute('aria-label'),/制作中.*普通版成片待本人审核/);assert.equal(await overlap.locator('.picture-status.done').count(),0);
 const multi=focus.locator('[data-work-id="multi"]');assert.match(await multi.getAttribute('aria-label'),/制作中（2项）.*普通版成片待本人审核/);
 assert.equal(await multi.getAttribute('href'),'https://topicv.replit.app/production?job=job-multi-2');
 assert.match(await focus.locator('[data-work-id="partial"]').getAttribute('aria-label'),/制作中（至少1项，关联待核）/);
 assert.equal(await focus.locator('[data-work-id="partial"]').getAttribute('href'),'https://topicv.replit.app/?topic=partial');
 const published=focus.locator('[data-work-id="published"]');assert.match(await published.getAttribute('aria-label'),/已发布.*选题池：已标记制作/);assert.equal(await published.locator('.picture-status.done').count(),1);
 for(const id of ['cancelled','future','uncertain']){const card=focus.locator('[data-work-id="'+id+'"]');assert.equal(await card.locator('.picture-status.done').count(),0);assert.doesNotMatch(await card.getAttribute('aria-label'),/未关联待选/)}
 assert.match(await focus.locator('[data-work-id="cancelled"]').getAttribute('aria-label'),/制作已取消/);assert.match(await focus.locator('[data-work-id="future"]').getAttribute('aria-label'),/已有制作任务/);assert.match(await focus.locator('[data-work-id="uncertain"]').getAttribute('aria-label'),/制作关联待确认/);
 assert.equal(await fable.getAttribute('href'),'https://topicv.replit.app/?topic=fable');
});

test('linked topic prefers the newer same-ID workbench and opens the task needing review',async t=>{
 const now=stamp(),earlier=new Date(Date.now()-5000).toISOString(),data=snapshot();
 const link=id=>({job_id:id,topic_id:'t-linked',workspace_section:'in_progress',workspace_sections:['in_progress'],label:'口播稿已批准',production_url:'https://topicv.replit.app/production?job='+id});
 data.topics_status='ok';data.topics_observed_at=earlier;data.topics=[makeWork('t-linked','关联进度选题',{topics:phase('waiting',true,earlier)},{topic_status:'pending',production_jobs_status:'known',production_jobs:[link('job-a'),link('job-b')],stage_urls:{topics:'https://topicv.replit.app/?topic=t-linked'}})];
 const job=(id,progress)=>makeWork(id,'关联进度选题',{production:phase('waiting',true,now)},{production_workspace:{section:'in_progress',sections:['in_progress'],label:'口播稿已批准',updated_at:now,progress},stage_urls:{production:'https://topicv.replit.app/production?job='+id}});
 data.production_status='ok';data.production_observed_at=now;data.production=[job('job-a',{}),job('job-b',{owner_review:{state:'awaiting_owner_review',label:'成片待本人审核'}})];
 const page=await pageFor(t,()=>data);await openZone(page,'topics');await page.locator('.zone-plaque[data-stage="topics"]').click();const card=page.locator('.focus-grid [data-work-id="t-linked"]');await card.waitFor();assert.match(await card.getAttribute('aria-label'),/成片待本人审核/);assert.equal(await card.getAttribute('href'),'https://topicv.replit.app/production?job=job-b');
 data.production_observed_at=earlier;data.topics_observed_at=now;await page.getByRole('button',{name:'返回工作区',exact:true}).click();await page.locator('.zone-plaque[data-stage="topics"]').click();await page.waitForFunction(()=>document.querySelector('.focus-grid [data-work-id="t-linked"]')?.getAttribute('href')?.includes('job-a'));assert.doesNotMatch(await page.locator('.focus-grid [data-work-id="t-linked"]').getAttribute('aria-label'),/成片待本人审核/);
});

test('published production workspace supplies the exact current membership and stage label',async t=>{
 const now=stamp(),data=snapshot();
 const production=(id,title,section,label,pstate,active)=>makeWork(id,title,{production:phase(pstate,active,now)},{production_workspace:{section,sections:[section],label,status:'approved',status_label:label,updated_at:now}});
 data.production_status='ok';data.production_observed_at=now;data.production_total=4;data.production=[
  production('p1','苹果机器人','in_progress','口播已批准，制作范围待接续','waiting',true),
  production('p2','Meta 手表','in_progress','口播稿已批准','waiting',true),
  production('p3','Fable 任务','in_progress','成片包装待本人审核','awaiting_owner',true),
  production('old','历史完成任务','completed','已入仓','done',false)
 ];
 data.production[2].stages.production.review_next_step='过时的节点审核提示';
 const page=await pageFor(t,()=>data);await openZone(page,'production');await page.locator('.zone-plaque[data-stage="production"]').click();
 await page.waitForFunction(()=>document.querySelector('.focus-grid')?.textContent.includes('Fable 任务'));
 const text=await page.locator('.focus-screen').innerText();assert.match(text,/苹果机器人/);assert.match(text,/Meta 手表/);assert.match(text,/Fable 任务/);assert.match(text,/成片包装待本人审核/);assert.match(text,/口播已批准，制作范围待接续/);assert.doesNotMatch(text,/历史完成任务|过时的节点审核提示/);
 assert.match(await page.locator('#demo-summary').textContent(),/当前制作 3 条/);
 assert.match(await page.locator('.focus-screen [data-work-id="p1"]').getAttribute('class'),/\breview\b/);assert.match(await page.locator('.focus-screen [data-work-id="p3"]').getAttribute('class'),/\breview\b/);
 assert.doesNotMatch(await page.locator('.focus-screen [data-work-id="p1"]').getAttribute('class'),/\brunning\b/);
});

test('production without artwork shows only recorded node facts and expands a small current queue',async t=>{
 const now=stamp(),data=snapshot();
 const production=(id,title,label,state)=>makeWork(id,title,{production:{...phase(state,true,now),review_next_step:'旧版审核提示',nodes:[{node:'source',label:'来源核验',state:'done',raw_status:'approved'},{node:'script',label:'口播稿',state:'done',raw_status:'approved'},{node:'cover',label:'封面',state:'not_started'},{node:'video',label:'视频',state:'not_started'},{node:'promotion',label:'宣发文案',state:'unknown'},{node:'delivery',label:'交付',state:'waiting'}]}},{production_workspace:{section:'in_progress',sections:['in_progress'],label,status:'approved',updated_at:now},stage_urls:{production:'https://topicv.replit.app/production?job='+id}});
 data.production_status='ok';data.production_observed_at=now;data.production=[production('nodes-a','口播已批的当前任务','口播稿已批准','waiting'),production('nodes-b','已有候选的待审任务','普通版成片待本人审核','awaiting_owner')];
 data.production[0].production_detail={kind:'production_facts',work_id:'nodes-a',observed_at:now,execution:{status:'known',active:false,events:[{phase:'edit_compose',status:'done',received_at:now}]}};
 const page=await pageFor(t,()=>data);await openZone(page,'production');
 const roomCard=monitor(page,'production').locator('[data-work-id="nodes-a"]');await roomCard.waitFor();
 assert.equal(await roomCard.locator('.production-detail').isVisible(),false,'small room screen reserves space for the artwork');
 assert.equal(await roomCard.locator('.picture-name').isVisible(),true);assert.equal(await roomCard.locator('.picture-status').isVisible(),true);
 assert.equal(await roomCard.getAttribute('href'),'https://topicv.replit.app/production?job=nodes-a');
 await page.locator('.zone-plaque[data-stage="production"]').click();await page.waitForFunction(()=>document.querySelector('.focus-grid')?.dataset.count==='2');
 assert.equal(await page.locator('[data-status-filter=owner] .filter-count').innerText(),'1');assert.equal(await page.locator('[data-status-filter=waiting] .filter-count').innerText(),'1');
 const grid=page.locator('.focus-grid'),first=grid.locator('[data-work-id="nodes-a"]'),review=grid.locator('[data-work-id="nodes-b"]');
 assert.equal(await first.locator('.production-detail').isVisible(),true,'expanded screen retains the detailed progress');
 assert.equal(await grid.getAttribute('data-density'),'few');assert.equal(await first.locator('.production-source-art').count(),1);assert.equal(await first.locator('.production-node').count(),6);assert.equal(await first.locator('.production-node.done').count(),2);assert.match(await first.locator('[data-node="script"]').innerText(),/已批准/);assert.match(await first.locator('[data-node="video"]').innerText(),/未记录/);assert.match(await review.locator('.picture-substage').innerText(),/普通版成片待本人审核/);assert.equal(await first.locator('.picture-status.owner-review').count(),0);assert.equal(await review.locator('.picture-status.owner-review svg').count(),1);assert.doesNotMatch(await grid.innerText(),/暂无封面|视频未开始|无成片|\d+%|旧版审核提示/);
 assert.equal(await review.getAttribute('href'),'https://topicv.replit.app/production?job=nodes-b');
 await page.locator('.studio-board').evaluate(e=>e.dataset.sync='refreshing');await first.focus();const popup=first.locator('.production-detail-popup');assert.equal(await popup.isVisible(),true);const popBounds=await popup.boundingBox();assert.ok(popBounds.y>=0&&popBounds.y+popBounds.height<=1000,'the tooltip stays in the viewport while data is refreshing');assert.equal(await grid.evaluate(e=>getComputedStyle(e).filter),'none');
 const a=await first.boundingBox(),b=await review.boundingBox();assert.ok(a.width>500,'two current jobs use larger cards');assert.ok(Math.abs(a.y-b.y)<2,'desktop keeps a two-column queue');
 if(process.env.STUDIO_VISUAL_CAPTURE)await page.screenshot({path:require('node:path').join(__dirname,'../design/制作屏-节点图形-测试.jpg'),fullPage:false});
 await page.setViewportSize({width:390,height:844});const am=await first.boundingBox(),bm=await review.boundingBox(),panel=await page.locator('.focus-screen').boundingBox();assert.ok(am.width<=panel.width&&bm.width<=panel.width);assert.ok(bm.y>=am.y+am.height,'mobile stacks current jobs');assert.ok(am.x>=panel.x&&am.x+am.width<=panel.x+panel.width);await first.focus();await popup.waitFor({state:'visible'});const mobilePopup=await popup.boundingBox();assert.ok(mobilePopup.x>=0&&mobilePopup.y>=0&&mobilePopup.x+mobilePopup.width<=390&&mobilePopup.y+mobilePopup.height<=844,'the tooltip remains inside the mobile viewport');assert.equal(await page.locator('.focus-close').evaluate(e=>getComputedStyle(e).whiteSpace),'nowrap');if(process.env.STUDIO_VISUAL_CAPTURE)await page.screenshot({path:require('node:path').join(__dirname,'../design/制作屏-节点图形-移动测试.jpg'),fullPage:false});
});

test('current owner review is visible and counted independently of an earlier approved script',async t=>{
 const now=stamp(),data=snapshot(),job=makeWork('progress-job','新进度任务',{production:{...phase('waiting',true,now),nodes:[{node:'video',label:'视频',state:'not_started'}]}},{production_workspace:{section:'in_progress',sections:['in_progress'],label:'口播稿已批准',updated_at:now,progress:{owner_review:{state:'awaiting_owner_review',label:'成片待本人审核'},execution:{state:'running',binding_state:'unverified',label:'不得显示旧执行'}}},stage_urls:{production:'https://topicv.replit.app/production?job=progress-job'}});
 data.production_status='ok';data.production_observed_at=now;data.production=[job];const page=await pageFor(t,()=>data);await openZone(page,'production');await page.locator('.zone-plaque[data-stage="production"]').click();const card=page.locator('.focus-grid [data-work-id="progress-job"]');await card.waitFor();assert.match(await card.getAttribute('aria-label'),/口播稿已批准.*成片待本人审核/);assert.doesNotMatch(await card.getAttribute('aria-label'),/不得显示旧执行/);assert.equal(await page.locator('[data-status-filter=owner] .filter-count').innerText(),'1');const video=card.locator('[data-node="video"]');assert.equal(await video.getAttribute('data-node-state'),'not_started');assert.equal(await video.getAttribute('data-workbench-review'),'true');assert.match(await video.innerText(),/待审·节点未记/);assert.match(await video.getAttribute('title'),/正式节点记录未提供/);
 job.production_workspace.progress.owner_review.label='口播稿待本人审核';await page.evaluate(()=>[...document.querySelectorAll('button')].find(b=>b.textContent==='刷新数据').click());await page.waitForFunction(()=>document.querySelector('.focus-grid [data-work-id="progress-job"]')?.getAttribute('aria-label')?.includes('口播稿待本人审核'));assert.equal(await card.locator('[data-node="video"]').getAttribute('data-workbench-review'),null);
});

test('production artwork stays primary and failed images reveal the source nodes',async t=>{
 const now=stamp(),data=snapshot(),digest='a'.repeat(64);const production=id=>makeWork(id,'真实制作 '+id,{production:{...phase('in_progress',true,now),nodes:[{node:'script',label:'口播稿',state:'done',raw_status:'approved'},{node:'video',label:'视频',state:'in_progress'}]}},{production_workspace:{section:'in_progress',sections:['in_progress'],label:'视频制作中',updated_at:now},cover_url:'/api/studio/cover/'+id+'/cover_4x3/'+digest});
 data.production_status='ok';data.production_observed_at=now;data.production=[production('art-good'),production('art-bad')];const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=','base64');
 const page=await pageFor(t,()=>data,p=>p.route('**/api/studio/cover/**',route=>route.request().url().includes('/art-good/')?route.fulfill({status:200,contentType:'image/png',body:png}):route.fulfill({status:404,body:''})));await openZone(page,'production');await page.locator('.zone-plaque[data-stage="production"]').click();await page.waitForFunction(()=>document.querySelector('.focus-grid [data-work-id="art-bad"] .production-source-art'));
 const good=page.locator('.focus-grid [data-work-id="art-good"]'),bad=page.locator('.focus-grid [data-work-id="art-bad"]');assert.equal(await good.locator('img').count(),1);assert.equal(await good.locator('.production-source-art').count(),0);assert.equal(await bad.locator('img').count(),0);assert.equal(await bad.locator('[data-node="video"].running').count(),1);assert.equal(await bad.locator('.picture-empty').count(),0);
 await page.emulateMedia({reducedMotion:'reduce'});assert.equal(await bad.locator('.production-node.running .production-node-mark').evaluate(e=>getComputedStyle(e).animationName),'none');
});

test('large production queues and the topic gallery keep their dense responsive grid',async t=>{
 const now=stamp(),data=snapshot();data.production_status='ok';data.production_observed_at=now;data.production=Array.from({length:9},(_,i)=>makeWork('queue-'+i,'当前制作任务 '+i,{production:phase('waiting',true,now)},{production_workspace:{section:'in_progress',sections:['in_progress'],label:'口播稿已批准',updated_at:now}}));data.topics_status='ok';data.topics_observed_at=now;data.topics=Array.from({length:8},(_,i)=>makeWork('topic-'+i,'待选题 '+i,{topics:phase('waiting',true,now)},{topic_status:'pending',production_jobs_status:'known',production_jobs:[]}));
 const page=await pageFor(t,()=>data);await openZone(page,'production');await page.locator('.zone-plaque[data-stage="production"]').click();await page.waitForFunction(()=>document.querySelectorAll('.focus-grid .picture-item').length===9);assert.equal(await page.locator('.focus-grid').getAttribute('data-density'),null);const cards=page.locator('.focus-grid .picture-item'),a=await cards.nth(0).boundingBox(),b=await cards.nth(1).boundingBox(),c=await cards.nth(2).boundingBox();assert.ok(Math.abs(a.y-b.y)<2&&Math.abs(a.y-c.y)<2,'a busy queue uses at least three columns');assert.equal(await cards.first().locator('.production-source-empty').innerText(),'节点记录尚未提供');
 await page.getByRole('button',{name:'返回工作区',exact:true}).click();await page.locator('.zone-plaque[data-stage="topics"]').click();await page.waitForFunction(()=>document.querySelectorAll('.focus-grid .picture-item').length===8);assert.equal(await page.locator('.focus-screen').getAttribute('data-stage'),'topics');assert.equal(await page.locator('.focus-grid').getAttribute('data-density'),null);const topicWidth=(await page.locator('.focus-grid .picture-item').first().boundingBox()).width;assert.ok(topicWidth<300,'topic browsing stays compact');
});

test('a pending topic backlog does not displace an actionable production priority',async t=>{
 const now=stamp(),data=snapshot();
 data.topics_status='ok';data.topics_observed_at=now;data.topics=[makeWork('new-topic','最新待选题',{topics:phase('waiting',true,now)},{topic_status:'pending',production_jobs_status:'known',production_jobs:[]})];
 data.production_status='ok';data.production_observed_at=now;data.production=[makeWork('review-job','待审成片',{production:phase('awaiting_owner',true,now)},{production_workspace:{section:'in_progress',sections:['in_progress'],label:'成片包装待本人审核',status:'delivered',updated_at:now}})];
 const page=await pageFor(t,()=>data);
 await page.waitForFunction(()=>document.querySelector('.fann-mini')?.dataset.stage==='production');
 assert.equal(await page.locator('.fann-mini').getAttribute('data-stage'),'production');
});

test('failed or stale independent feeds show unavailable instead of old data or zero',async t=>{
 const data=snapshot();data.topics_status='unavailable';data.topics=[];data.production_status='unavailable';data.production=[];
 const page=await pageFor(t,()=>data);await openZone(page,'topics');
 assert.match(await monitor(page,'topics').innerText(),/选题数据暂不可用/);assert.match(await monitor(page,'production').innerText(),/制作数据暂不可用/);
 assert.match(await page.locator('.screen-hit[data-stage="topics"]').getAttribute('aria-label'),/选题数据暂不可用/);
 assert.match(await page.locator('.screen-hit[data-stage="production"]').getAttribute('aria-label'),/制作数据暂不可用/);
 assert.match(await page.locator('#sb-meta').textContent(),/选题数据暂不可用.*制作数据暂不可用/);
 assert.match(await page.locator('#demo-summary').textContent(),/选题数据暂不可用.*制作数据暂不可用/);assert.doesNotMatch(await page.locator('#demo-summary').textContent(),/选题 0 条|当前制作 0 条/);
});

test('expired independent feed is hidden even when its last response said ok',async t=>{
 const data=snapshot(),old=new Date(Date.now()-360000).toISOString();data.topics_status='ok';data.topics_observed_at=old;data.topics=[makeWork('stale','不应出现的旧选题',{topics:phase('waiting',true,old)},{topic_status:'pending'})];
 const page=await pageFor(t,()=>data);await openZone(page,'topics');assert.match(await monitor(page,'topics').innerText(),/选题数据暂不可用/);assert.doesNotMatch(await monitor(page,'topics').innerText(),/不应出现的旧选题/);assert.match(await page.locator('#sb-meta').textContent(),/选题数据暂不可用/);assert.doesNotMatch(await page.locator('#sb-meta').textContent(),/选题 0 条/);assert.match(await page.locator('#demo-summary').textContent(),/选题数据暂不可用/);
});

test('topic screen excludes inactive history and clearly reports the missing topic library',async t=>{
 const now=stamp(),data={version:1,status:'ok',observed_at:now,works:[
  makeWork('topic-old','已流转的历史选题',{topics:phase('done',false,now)}),
  makeWork('topic-active','工作流中的活动选题',{topics:phase('in_progress',true,now)})
 ]};
 const page=await pageFor(t,()=>data);assert.match(await page.locator('.screen-hit[data-stage="topics"]').getAttribute('aria-label'),/选题库数据未接入/);
 await openZone(page,'topics');const topicScreen=monitor(page,'topics');assert.match(await topicScreen.innerText(),/选题库数据未接入/);assert.match(await topicScreen.innerText(),/工作流中的活动选题/);assert.doesNotMatch(await topicScreen.innerText(),/已流转的历史选题/);
 await page.locator('.zone-plaque[data-stage="topics"]').click();const focus=page.locator('.focus-screen');await focus.waitFor();await page.waitForFunction(()=>document.querySelector('.focus-screen')?.textContent.includes('工作流中的活动选题'));assert.match(await focus.innerText(),/选题库数据未接入/);assert.doesNotMatch(await focus.innerText(),/已流转的历史选题/);
});

test('production monitor shows active production and review while excluding historical work',async t=>{
 const now=stamp(),data={version:1,status:'ok',observed_at:now,works:[
  makeWork('prod1','当前制作一',{production:phase('in_progress',true,now)}),
  makeWork('prod2','当前制作二',{production:phase('in_progress',true,now)}),
  makeWork('review','普通版待本人审核',{production:{...phase('awaiting_owner',true,now),review_next_step:'等待本人审核：普通版视频审核'}}),
  makeWork('unknown','活动状态未知的制作',{production:phase('in_progress',null,now)}),
  makeWork('prod-old','早已完成的历史制作',{production:phase('done',false,now)})
 ]};
 const page=await pageFor(t,()=>data);const hit=page.locator('.screen-hit[data-stage="production"]');assert.match(await hit.getAttribute('aria-label'),/进行 2 · 待本人 1 · 等待\/其他 0 · 异常 0 · 已完成 0 · 未知 1/);
 await openZone(page,'production');await page.locator('.zone-plaque[data-stage="production"]').click();const focus=page.locator('.focus-screen');await page.waitForFunction(()=>document.querySelector('.focus-screen')?.textContent.includes('普通版待本人审核'));
 const text=await focus.innerText();for(const title of ['当前制作一','当前制作二','普通版待本人审核','活动状态未知的制作'])assert.match(text,new RegExp(title));assert.doesNotMatch(text,/早已完成的历史制作/);assert.match(text,/等待本人审核：普通版视频审核/);
});

test('temporary upstream network failure is retried without presenting stale data',async t=>{
 let requests=0;const data=snapshot();
 const page=await pageFor(t,()=>{if(++requests===1)throw new StudioReadError('upstream_network');return data});
 await page.waitForFunction(()=>document.querySelector('#demo-summary').textContent.includes('网络波动'));
 assert.match(await page.locator('.screen-hit[data-stage="production"]').getAttribute('aria-label'),/数据未知/);
 await page.waitForFunction(()=>document.querySelector('#demo-summary').textContent.includes('作品'),null,{timeout:7000});
 assert.equal(requests,2);
 assert.match(await page.locator('.screen-hit[data-stage="production"]').getAttribute('aria-label'),/待本人 1/);
});

test('authorization errors do not trigger network retry',async t=>{
 let requests=0;const page=await pageFor(t,()=>{requests++;throw new StudioReadError('upstream_unauthorized')});
 await page.waitForFunction(()=>document.querySelector('#demo-summary').textContent.includes('连接不可用'));
 await page.waitForTimeout(3300);assert.equal(requests,1);
});

test('Fann focuses active priorities, follows a selected screen and returns to automatic focus',async t=>{
 const now=stamp(), data={version:1,status:'ok',observed_at:now,works:[
  makeWork('wait','待处理',{production:phase('awaiting_owner',true,now)}),
  makeWork('issue','当前异常',{publish:phase('blocked',true,now)}),
  makeWork('old','历史异常',{topics:phase('blocked',false,now)}),
  makeWork('unknown','活动未知',{analysis:phase('blocked',null,now)}),
 ]};
 const page=await pageFor(t,()=>data);await page.waitForFunction(()=>document.querySelector('.fann-mini')?.dataset.stage==='publish');
 await openZone(page,'production');
 assert.equal(await page.locator('.fann-room').getAttribute('data-stage'),'production');
 assert.equal(await page.locator('.fann-mini').getAttribute('data-stage'),'production');
 await page.locator('.zone-plaque[data-stage="analysis"]').click();
 assert.equal(await page.locator('.fann-mini').getAttribute('data-stage'),'analysis');
 await page.getByRole('button',{name:'返回工作区'}).click();
 await page.waitForFunction(()=>document.querySelector('.fann-mini')?.dataset.stage==='publish');
 assert.equal(await page.locator('.fann-room').getAttribute('data-stage'),'publish');
 assert.equal(await page.locator('.fann-mini').getAttribute('data-stage'),'publish');
});

test('Fann remains neutral for unknown activity and archive history; loss clears focus while paused',async t=>{
 const now=stamp(),data={version:1,status:'ok',observed_at:now,works:[
  makeWork('unknown','未知活动',{analysis:phase('blocked',null,now)}),
  makeWork('historical','历史异常',{topics:phase('blocked',false,now)}),
  makeWork('archive','已入仓',{archive:phase('done',true,now)}),
 ]};let connected=true;
 const page=await pageFor(t,()=>{if(!connected)throw Error('offline');return data});
 await page.waitForFunction(()=>document.querySelector('#demo-summary').textContent.includes('作品'));
 assert.equal(await page.locator('.fann-mini').getAttribute('data-stage'),'neutral');
 await openZone(page,'production');await page.locator('#sb-cycle').click();connected=false;await page.getByRole('button',{name:'返回工作室 ×'}).click();await page.getByRole('button',{name:'刷新数据'}).click();
 await page.waitForFunction(()=>document.querySelector('#demo-summary').textContent.includes('连接不可用'));
 assert.equal(await page.locator('.fann-mini').getAttribute('data-stage'),'neutral');
});

test('pausing stops Fann position and gait and resumes them together',async t=>{
 const now=stamp(),data={version:1,status:'ok',observed_at:now,works:[makeWork('issue','发布异常',{publish:phase('blocked',true,now)})]};
 const page=await pageFor(t,()=>data);await page.waitForFunction(()=>document.querySelector('.fann-mini')?.dataset.stage==='publish');
 await page.locator('.screen-hit[data-stage="production"]').click();
 // Pause in the same browser task as the walk check. The 3D renderer may take
 // over from the sprite and briefly turn with action=idle before walking.
 await page.waitForFunction(()=>{const actor=document.querySelector('.fann-room');if(actor?.dataset.motion!=='walk')return false;document.querySelector('#sb-cycle').click();return true});
 const actor=page.locator('.fann-room'),before=await actor.evaluate(e=>getComputedStyle(e).left);
 await page.waitForTimeout(500);const after=await actor.evaluate(e=>getComputedStyle(e).left);
 assert.ok(Math.abs(parseFloat(after)-parseFloat(before))<1,`position changed while paused: ${before} -> ${after}`);
 assert.equal(await actor.getAttribute('data-motion'),'walk');
 await page.locator('#sb-cycle').click();await page.waitForFunction(()=>document.querySelector('.fann-room')?.dataset.motion==='idle',{timeout:6000});
 assert.equal(await actor.getAttribute('data-stage'),'production');
});

test('Fann keeps a visible standing pose when gait artwork fails to load',async t=>{
 const now=stamp(),data={version:1,status:'ok',observed_at:now,works:[makeWork('issue','发布异常',{publish:phase('blocked',true,now)})]};
 const page=await pageFor(t,()=>data,async p=>{
  // This scenario verifies the 2D image fallback. An independently ready
  // optional renderer legitimately hides that image, so keep it out here.
  await p.route('**/fann-3d.js',r=>r.abort());await p.route('**/fann-steps.png',r=>r.abort());
 });
 await page.waitForFunction(()=>document.querySelector('.fann-mini')?.dataset.stage==='publish');
 await openZone(page,'production');
 const actor=page.locator('.fann-room');await actor.locator('.fann-idle').waitFor({state:'visible'});
 assert.equal(await actor.getAttribute('data-action'),'idle');
 // 3D locomotion is driven independently of the unavailable 2D gait art.
 assert.equal(await actor.getAttribute('data-motion'),'walk');
 assert.equal(await actor.locator('.fann-idle').evaluate(e=>e.complete&&e.naturalWidth>0),true);
 await page.waitForFunction(()=>document.querySelector('.fann-room')?.dataset.motion==='idle',{timeout:4000});
 assert.equal(await actor.evaluate(e=>getComputedStyle(e).pointerEvents),'auto');
 assert.equal(await actor.getAttribute('aria-label'),'与 Fann 对话，查询工作室进度');
});

test('current production counts omit inactive history; screen content remains graphical',async t=>{
 const data=snapshot(),page=await pageFor(t,()=>data);
 await page.waitForFunction(()=>document.querySelector('#demo-summary').textContent.includes('作品 4 条'));
 assert.equal(await page.locator('#demo-work').isVisible(),false);
 const hit=page.locator('.screen-hit[data-stage="production"]'),label=await hit.getAttribute('aria-label');
 assert.match(label,/进行 1/);assert.match(label,/待本人 1/);assert.match(label,/等待\/其他 0/);assert.match(label,/未知 0/);
 await openZone(page);
 assert.equal(await page.locator('.zone-monitor').count(),5);
 assert.equal(await page.locator('.zone-plaque').count(),5);
 assert.equal(await page.locator('.zone-more').count(),0);
 assert.equal(await page.locator('.zone-monitor h3').count(),0);
 const m=monitor(page,'production');
 assert.equal(await m.locator('.picture-item').count(),2);
 assert.equal(await m.locator('.production-source-art').count(),2);
 assert.equal(await m.locator('.picture-empty').count(),0);
 assert.equal(await m.locator('img').count(),0);
 assert.equal(await m.locator('.picture-status.review').count(),1);
 assert.equal(await hit.getAttribute('aria-label'),label);
});

test('archived records count as complete while preserving unknown version information',async t=>{
 const now=stamp(), data={version:1,status:'ok',observed_at:now,works:[
  makeWork('existing','已有归仓记录',{archive:phase('done',false,now)}),
  makeWork('verified','当前版本已入仓',{archive:{...phase('done',false,now),version_match:'verified'}}),
 ]};
 const page=await pageFor(t,()=>data);
 await page.waitForFunction(()=>document.querySelector('#demo-summary').textContent.includes('作品 2 条'));
 const hit=page.locator('.screen-hit[data-stage="archive"]');
 const label=await hit.getAttribute('aria-label');
 assert.match(label,/已完成 2/);assert.match(label,/待处理 0/);
 await openZone(page,'archive');
 const m=monitor(page,'archive');
 assert.equal(await m.locator('.picture-status.done').count(),2);
 const existing=m.getByRole('button',{name:/已有归仓记录/});
 assert.match(await existing.getAttribute('aria-label'),/已有入仓记录/);
 const verified=m.getByRole('button',{name:/当前版本已入仓/});
 assert.match(await verified.getAttribute('aria-label'),/已入仓/);
 await existing.click();
 const detail=await page.locator('.sb-detail').innerText();
 assert.match(detail,/与当前版本的对应关系暂无信息/);
 assert.doesNotMatch(detail,/入仓版本待核/);
});

test('unverified URL or cover never loads remote content, and opens exact read-only fallback',async t=>{
 const data=snapshot();data.works[0].cover_url='https://evil.example/pic.png';
 data.works[0].stage_urls={production:'https://topicv.replit.app.evil.example/production?job=a'};
 const page=await pageFor(t,()=>data);await page.waitForFunction(()=>document.querySelector('#demo-summary').textContent.includes('作品 4 条'));
 await openZone(page);const card=monitor(page,'production').getByRole('button',{name:/制作待本人/});
 assert.equal(await card.locator('.production-source-art').count(),1);assert.equal(await card.locator('.picture-empty').count(),0);assert.equal(await card.locator('img').count(),0);
 assert.equal(await monitor(page,'production').locator('a[href*="evil.example"]').count(),0);
 await card.click();assert.match(await page.locator('.sb-detail').innerText(),/作品标识：a/);
 assert.match(await page.locator('.sb-detail').innerText(),/未提供这条工作的准确直达入口/);
 assert.equal(await page.locator('.sb-detail a[href*="evil.example"]').count(),0);
 await page.getByRole('button',{name:'← 返回工作区',exact:true}).click();
 assert.equal(await page.locator('.zone-viewport').isVisible(),true);
});

test('source provided same-origin HTTPS task URL is an exact link, not a generated title-based URL',async t=>{
 const data=snapshot();data.works[0].stage_urls={production:'https://topicv.replit.app/production?job=job_explicit'};
 const page=await pageFor(t,()=>data);await page.waitForFunction(()=>document.querySelector('#demo-summary').textContent.includes('作品 4 条'));
 await openZone(page);const link=monitor(page,'production').getByRole('link',{name:/制作待本人/});
 assert.equal(await link.getAttribute('href'),'https://topicv.replit.app/production?job=job_explicit');
 assert.equal(await link.getAttribute('rel'),'noopener noreferrer');
 assert.equal(await link.getAttribute('target'),'_blank');
});

test('local source-provided landscape cover is primary; a broken cover falls back to source nodes',async t=>{
 const data=snapshot(),goodUrl='/api/studio/cover/a/cover_4x3/'+ 'a'.repeat(64),badUrl='/api/studio/cover/b/cover_4x3/'+ 'b'.repeat(64);data.works[0].cover_url=goodUrl;data.works[1].cover_url=badUrl;
 const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=','base64');
 const page=await pageFor(t,()=>data,p=>p.route('**/api/studio/cover/**',route=>route.request().url().endsWith(goodUrl)?route.fulfill({status:200,contentType:'image/png',body:png}):route.fulfill({status:404,body:''})));
 await page.waitForFunction(()=>document.querySelector('#demo-summary').textContent.includes('作品 4 条'));
 await openZone(page);const m=monitor(page,'production');
 const good=m.getByRole('button',{name:/制作待本人/}),bad=m.getByRole('button',{name:/制作进行中/});
 await good.locator('img').waitFor();await page.waitForFunction(()=>[...document.querySelectorAll('.picture-item')].some(e=>e.getAttribute('aria-label')?.includes('制作进行中')&&e.querySelector('.production-source-art')));
 assert.equal(await good.locator('img').getAttribute('src'),goodUrl);
 assert.equal(await good.locator('.production-source-art').count(),0);
 assert.equal(await bad.locator('.production-source-art').count(),1);assert.equal(await bad.locator('img').count(),0);assert.equal(await bad.locator('.picture-empty').count(),0);
});

test('cover references cannot cross work identities or use malformed asset paths',async t=>{
 const data=snapshot();data.works[0].cover_url='/api/studio/cover/b/cover_3x4/'+ 'b'.repeat(64);data.works[1].cover_url='/api/studio/cover/b/original/'+ 'b'.repeat(64);
 let coverRequests=0;const page=await pageFor(t,()=>data,p=>p.route('**/api/studio/cover/**',route=>{coverRequests++;return route.abort()}));
 await page.waitForFunction(()=>document.querySelector('#demo-summary').textContent.includes('作品 4 条'));await openZone(page);
 const m=monitor(page,'production');assert.equal(await m.locator('.production-source-art').count(),2);assert.equal(await m.locator('.picture-empty').count(),0);assert.equal(await m.locator('img').count(),0);assert.equal(coverRequests,0);
});

test('a screen focuses into a graphical gallery and returns; no plain list is required',async t=>{
 const now=stamp(),data=snapshot();data.works=Array.from({length:30},(_,i)=>makeWork('x'+i,'测试作品 '+i,{production:phase('in_progress',true,now)}));
 const page=await pageFor(t,()=>data);await page.waitForFunction(()=>document.querySelector('#demo-summary').textContent.includes('作品 30 条'));
 await openZone(page);await page.locator('.zone-plaque[data-stage="production"]').click();
 const focus=page.locator('.focus-screen');await focus.waitFor();
 assert.equal(await focus.locator('.picture-item').count(),24);assert.equal(await page.locator('.sb-list').count(),0);
 assert.equal(await focus.locator('.picture-item').nth(2).isVisible(),true);
 await focus.getByRole('button',{name:'加载更多'}).click();assert.equal(await page.locator('.focus-screen .picture-item').count(),30);
 await page.locator('.focus-screen .picture-item').first().click();assert.match(await page.locator('.sb-detail').innerText(),/作品标识：x/);
 await page.getByRole('button',{name:/返回 选题制作工作屏/}).click();assert.equal(await page.locator('.focus-screen').isVisible(),true);
 await page.locator('.focus-close').click();assert.equal(await page.locator('.focus-screen').count(),0);
 await page.locator('#sb-close').click();assert.equal(await page.locator('.studio-board').isVisible(),false);
});

test('completed station publication retains executor success without claiming verified public evidence',async t=>{
 const data=snapshot(),page=await pageFor(t,()=>data);await page.waitForFunction(()=>document.querySelector('#demo-summary').textContent.includes('作品 4 条'));
 await openZone(page,'publish');await page.locator('.zone-plaque[data-stage="publish"]').click();
 const card=page.locator('.focus-screen').getByRole('button',{name:/发布回执待核验/});
 assert.equal(await card.locator('.picture-status.done').count(),1);assert.equal(await card.locator('.platform-mark.done').count(),1);assert.equal(await card.locator('.platform-mark.unknown').count(),0);assert.match(await card.getAttribute('aria-label'),/站内发布完成（执行器回执）/);
 assert.doesNotMatch(await card.getAttribute('aria-label'),/公开已核验/);
 await card.click();const detail=await page.locator('.sb-detail').innerText();assert.match(detail,/已发布（执行器回执）/);assert.doesNotMatch(detail,/已公开（已核验）|执行器回传已发布，待独立核验/);
});

test('recorded source targets permit public verification only when every target has official evidence',async t=>{
 const now=stamp(),data=snapshot(),work=data.works[3];work.title='已核验目标平台';work.publish.target_platforms=[];work.publish.recorded_target_platforms=['douyin','bilibili'];
 const verified=name=>({name,status:'published',conflict:false,reported_status:'published',evidence_level:'platform_verified',official_evidence_verified:true,external_post_id:'post_'+name,platform_url:name==='douyin'?'https://www.douyin.com/video/123':'https://www.bilibili.com/video/BV123',published_at:now});
 work.publish.platforms=['douyin','bilibili'].map(verified);
 data.works.push(makeWork('station-done','站内已完成无独立平台证据',{publish:phase('done',false,now)}));
 const page=await pageFor(t,()=>data);await openZone(page,'publish');await page.locator('.zone-plaque[data-stage="publish"]').click();
 const card=page.locator('.focus-screen').getByRole('button',{name:/已核验目标平台/});assert.match(await card.getAttribute('aria-label'),/目标平台公开已核验/);assert.equal(await card.locator('.platform-mark.done').count(),2);
 const stationCard=page.locator('.focus-screen').getByRole('button',{name:/站内已完成无独立平台证据/});assert.match(await stationCard.getAttribute('aria-label'),/站内发布完成/);assert.doesNotMatch(await stationCard.getAttribute('aria-label'),/公开已核验/);assert.equal(await stationCard.locator('.picture-status.done').count(),1);
});

test('mixed publication results and unknown aggregate states are not upgraded to completion',async t=>{
 const now=stamp(),data={version:1,status:'ok',observed_at:now,works:[]};
 const mixed=makeWork('mixed-pub','发布处理中混合结果',{publish:phase('in_progress',true,now)}),unknown=makeWork('unknown-pub','发布整体未知',{publish:phase('unknown',true,now)});
 mixed.publish.platforms=[{name:'douyin',status:'unknown',conflict:true,reported_status:'published',evidence_level:'executor_reported'},{name:'kuaishou',status:'unknown',conflict:false,reported_status:'unknown',evidence_level:'none'}];unknown.publish.platforms=[{name:'douyin',status:'unknown',conflict:true,reported_status:'published',evidence_level:'executor_reported'}];data.works=[mixed,unknown];
 const page=await pageFor(t,()=>data);await openZone(page,'publish');await page.locator('.zone-plaque[data-stage="publish"]').click();
 const partialCard=page.locator('.focus-screen [data-work-id="mixed-pub"]'),unknownCard=page.locator('.focus-screen [data-work-id="unknown-pub"]');assert.equal(await partialCard.locator('.picture-status.running').count(),1);assert.equal(await partialCard.locator('.picture-status.done').count(),0);assert.equal(await partialCard.locator('.platform-mark.done').count(),1);assert.equal(await partialCard.locator('.platform-mark.unknown').count(),1);assert.equal(await unknownCard.locator('.picture-status.unknown').count(),1);assert.equal(await unknownCard.locator('.picture-status.done').count(),0);
});

test('missing source clears task imagery and displays unknown in all screens',async t=>{
 const data=snapshot();let available=true;const page=await pageFor(t,()=>{if(!available)throw Error('offline');return data});
 await page.waitForFunction(()=>document.querySelector('#demo-summary').textContent.includes('作品 4 条'));await openZone(page);
 assert.ok(await page.locator('.picture-item').count()>0);await page.locator('#sb-close').click();available=false;
 await page.getByRole('button',{name:'刷新数据'}).click();await page.waitForFunction(()=>document.querySelector('#demo-summary').textContent.includes('连接不可用'));
 await openZone(page);assert.equal(await page.locator('.zone-monitor.unknown').count(),5);assert.equal(await page.locator('.picture-item').count(),0);
 assert.match(await page.locator('.zone-viewport').innerText(),/数据未连接/);
});

test('screen wheel browses only that screen, with priority work pinned',async t=>{
 const now=stamp(),data=snapshot();data.works=Array.from({length:6},(_,i)=>makeWork('cycle'+i,'轮播任务 '+i,{production:phase(i===0?'blocked':'in_progress',true,now),topics:phase('in_progress',true,now)}));
 const page=await pageFor(t,()=>data);await page.waitForFunction(()=>document.querySelector('#demo-summary').textContent.includes('作品 6 条'));
 await openZone(page);const p=monitor(page,'production'),topics=monitor(page,'topics');
 const before=await p.locator('.picture-item').allTextContents(),other=await topics.locator('.picture-item').allTextContents();
 await p.hover();await page.mouse.wheel(0,250);
 const after=await p.locator('.picture-item').allTextContents();assert.match(after[0],/轮播任务 0/);assert.notEqual(after[1],before[1]);
 assert.deepEqual(await topics.locator('.picture-item').allTextContents(),other);
});

test('ordinary unlinked topics use both screen slots while browsing',async t=>{
 const now=stamp(),data=snapshot();data.topics_status='ok';data.topics_observed_at=now;
 data.topics=Array.from({length:6},(_,i)=>makeWork('browse-topic-'+i,'待选题 '+i,{topics:phase('waiting',true,now)},{topic_status:'pending',production_jobs_status:'known',production_jobs:[],stage_urls:{topics:'https://topicv.replit.app/?topic=browse-topic-'+i}}));
 const page=await pageFor(t,()=>data);await openZone(page,'topics');const topics=monitor(page,'topics'),visible=()=>topics.locator('.picture-item').evaluateAll(items=>items.map(e=>e.dataset.workId));
 const first=await visible();await topics.hover();await page.mouse.wheel(0,200);const next=await visible();assert.equal(first.length,2);assert.equal(next.length,2);assert.equal(next.filter(id=>first.includes(id)).length,0);
});

test('small trackpad wheel events combine into one controlled screen step',async t=>{
 const now=stamp(),data=snapshot();data.topics_status='ok';data.topics_observed_at=now;
 data.topics=Array.from({length:8},(_,i)=>makeWork('pad-'+i,'触控板选题 '+i,{topics:phase('waiting',true,now)},{topic_status:'pending',production_jobs_status:'known',production_jobs:[],stage_urls:{topics:'https://topicv.replit.app/?topic=pad-'+i}}));
 const page=await pageFor(t,()=>data);await openZone(page,'topics');const topics=monitor(page,'topics'),visible=()=>topics.locator('.picture-item').evaluateAll(items=>items.map(e=>e.dataset.workId));
 // Dispatch one gesture within one browser turn; host scheduling between
 // separate evaluations must not turn its four events into separate gestures.
 const states=await topics.evaluate(e=>{const visible=()=>[...e.querySelectorAll('.picture-item')].map(n=>n.dataset.workId),send=(deltaY,deltaMode=0)=>e.dispatchEvent(new WheelEvent('wheel',{deltaY,deltaMode,cancelable:true})),first=visible();for(let i=0;i<3;i++)send(10);const below=visible();send(10);const next=visible();for(let i=0;i<4;i++)send(-10);const reversed=visible();send(3,1);return {first,below,next,reversed,lineMode:visible()}});
 assert.deepEqual(states.below,states.first);assert.notDeepEqual(states.next,states.first);assert.deepEqual(states.reversed,states.first);assert.deepEqual(states.lineMode,states.next);
});

test('pinned screen cycles all remaining cards once and reverses without repeating a page',async t=>{
 const now=stamp(),data=snapshot();data.works=Array.from({length:4},(_,i)=>makeWork('wrap'+i,'循环测试 '+i,{production:phase(i===0?'blocked':'in_progress',true,now)}));
 const page=await pageFor(t,()=>data);await openZone(page);const p=monitor(page,'production');await p.hover();
 const visible=()=>p.locator('.picture-item').evaluateAll(items=>items.map(e=>e.dataset.workId));
 const first=await visible(),seen=[first[1]];assert.equal(first[0],'wrap0');
 for(let i=0;i<2;i++){await page.mouse.wheel(0,200);const next=await visible();assert.equal(next[0],'wrap0');seen.push(next[1])}
 assert.equal(new Set(seen).size,3);await page.mouse.wheel(0,200);assert.deepEqual(await visible(),first);
 await page.mouse.wheel(0,-200);assert.equal((await visible())[1],seen[2]);
});

test('rotation is independently paused by hover or focus and by the pause button',async t=>{
 const now=stamp(),data=snapshot();data.works=Array.from({length:6},(_,i)=>makeWork('r'+i,'轮播作品 '+i,{production:phase('in_progress',true,now),topics:phase('in_progress',true,now)}));
 const page=await pageFor(t,()=>data,p=>p.addInitScript(()=>{const orig=window.setInterval;window.setInterval=(fn,ms,...args)=>orig(fn,ms===9000?250:ms,...args)}));
 await page.waitForFunction(()=>document.querySelector('#demo-summary').textContent.includes('作品 6 条'));await openZone(page);
 const p=monitor(page,'production'),first=p.locator('.picture-item').first();
 await first.focus();const text=await first.getAttribute('aria-label');await page.waitForTimeout(700);assert.equal(await first.getAttribute('aria-label'),text);
 await page.locator('#sb-cycle').focus();await p.hover();const hover=await first.getAttribute('aria-label');await page.waitForTimeout(700);assert.equal(await first.getAttribute('aria-label'),hover);
 await page.mouse.move(0,0);await page.locator('#sb-cycle').click();assert.equal(await page.locator('#sb-cycle').getAttribute('aria-label'),'播放任务轮播');
 const paused=await first.getAttribute('aria-label');await page.waitForTimeout(700);assert.equal(await first.getAttribute('aria-label'),paused);
 await page.locator('#sb-cycle').click();await page.waitForFunction(old=>document.querySelectorAll('.zone-monitor')[1].querySelector('.picture-item')?.getAttribute('aria-label')!==old,paused,{timeout:3000});
});

test('keyboard screen selection opens and escapes the focused gallery',async t=>{
 const data=snapshot(),page=await pageFor(t,()=>data);await page.waitForFunction(()=>document.querySelector('#demo-summary').textContent.includes('作品 4 条'));await openZone(page);
 const p=monitor(page,'production');await p.focus();await page.keyboard.press('Enter');assert.equal(await page.locator('.focus-screen').isVisible(),true);
 await page.keyboard.press('Escape');assert.equal(await page.locator('.focus-screen').count(),0);assert.equal(await page.locator('.studio-board').isVisible(),true);
});

test('analysis shows a chart only when there are two actual compatible timestamped samples',async t=>{
 const now=stamp(),data=snapshot(),w=data.works[0];w.stages.analysis=phase('in_progress',true,now);
 w.analysis.sample_series=[{platform:'douyin',publication_task_id:'pub-douyin',metric:'plays',kind:'collection',points:[{value:10,time:'2026-10-01T00:00:00Z'},{value:18,time:'2026-10-02T00:00:00Z'}]}];
 const page=await pageFor(t,()=>data);await page.waitForFunction(()=>document.querySelector('#demo-summary').textContent.includes('作品 4 条'));await openZone(page,'analysis');
 await page.locator('.zone-plaque[data-stage="analysis"]').click();const c=page.locator('.focus-screen').getByRole('button',{name:/制作待本人/});
 assert.equal(await c.locator('.sample-chart').count(),1);assert.match(await c.locator('.sample-series').getAttribute('aria-label'),/抖音.*2个真实采样点/);assert.match(await c.locator('.sample-series-label').innerText(),/抖.*播放.*18/s);
 const noChart=page.locator('.focus-screen').getByRole('button',{name:/制作进行中/});assert.equal(await noChart.locator('.sample-chart').count(),0);
});

test('different platforms are never combined into an invented trend',async t=>{
 const now=stamp(),data=snapshot(),w=data.works[0];w.stages.analysis=phase('in_progress',true,now);
 w.analysis.sample_series=[{platform:'douyin',publication_task_id:'pub-douyin',metric:'plays',kind:'collection',points:[{value:10,time:'2026-10-01T00:00:00Z'}]},{platform:'bilibili',publication_task_id:'pub-bili',metric:'plays',kind:'collection',points:[{value:18,time:'2026-10-02T00:00:00Z'}]}];
 const page=await pageFor(t,()=>data);await page.waitForFunction(()=>document.querySelector('#demo-summary').textContent.includes('作品 4 条'));await openZone(page,'analysis');
 await page.locator('.zone-plaque[data-stage="analysis"]').click();const c=page.locator('.focus-screen').getByRole('button',{name:/制作待本人/});
 assert.equal(await c.locator('.sample-chart').count(),0);
});

test('overview bars represent current stage counts and clear on connection loss',async t=>{
 const data=snapshot();let available=true;const page=await pageFor(t,()=>{if(!available)throw Error('unavailable');return data});
 await page.waitForFunction(()=>document.querySelector('#demo-summary').textContent.includes('作品 4 条'));
 const bar=page.locator('#screen-production .screen-aggregate');
 assert.equal(Number(await bar.locator('.running').getAttribute('width')),26);
 assert.equal(Number(await bar.locator('.review').getAttribute('width')),26);
 assert.equal(Number(await bar.locator('.blocked').getAttribute('width')),0);
 assert.equal(Number(await bar.locator('.done').getAttribute('width')),0);
 assert.equal(Number(await bar.locator('.unknown').getAttribute('width')),0);
 available=false;await page.getByRole('button',{name:'刷新数据'}).click();
 await page.waitForFunction(()=>document.querySelector('#demo-summary').textContent.includes('不可用'));
 for(const type of ['running','review','blocked','done','unknown']) assert.equal(Number(await bar.locator('.'+type).getAttribute('width')),0);
});


test('panorama mini screens share real rows and cursor with enlarged room and clear on disconnect',async t=>{
 const now=stamp(),data=snapshot();let available=true;
 data.works=Array.from({length:6},(_,i)=>makeWork('mini'+i,'同步作品 '+i,{production:phase(i===0?'blocked':'in_progress',true,now)}));
 const page=await pageFor(t,()=>{if(!available)throw Error('offline');return data});
 await page.waitForFunction(()=>document.querySelector('#demo-summary').textContent.includes('作品 6 条'));
 const mini=page.locator('#screen-production .mini-content [data-work-id]');
 const miniIds=()=>mini.evaluateAll(nodes=>nodes.map(n=>n.dataset.workId));
 const before=await miniIds();assert.deepEqual(before,['mini0','mini1']);
 await openZone(page);const p=monitor(page,'production');
 const fullIds=()=>p.locator('.picture-item').evaluateAll(nodes=>nodes.map(n=>n.dataset.workId));
 assert.deepEqual(await fullIds(),before);await p.hover();await page.mouse.wheel(0,220);
 assert.deepEqual(await miniIds(),await fullIds());assert.notDeepEqual(await miniIds(),before);
 await page.locator('#sb-close').click();available=false;await page.getByRole('button',{name:'刷新数据'}).click();
 await page.waitForFunction(()=>document.querySelector('#demo-summary').textContent.includes('不可用'));
 assert.equal(await mini.count(),0);assert.equal(await page.locator('#screen-production image').count(),0);
});

test('panorama owner-review icon matches enlarged card and is not shown for ordinary waiting',async t=>{
 const now=stamp(),data=snapshot(),job=(id,label)=>makeWork(id,id,{production:phase('waiting',true,now)},{production_workspace:{section:'in_progress',sections:['in_progress'],label,updated_at:now}});data.production_status='ok';data.production_observed_at=now;data.production=[job('review-me','换声成片待本人审核'),job('waiting','口播稿已批准')];
 const page=await pageFor(t,()=>data);await page.waitForFunction(()=>document.querySelector('#screen-production .mini-content [data-work-id="review-me"]'));
 assert.equal(await page.locator('#screen-production [data-work-id="review-me"] [data-owner-review]').count(),1);assert.equal(await page.locator('#screen-production [data-work-id="waiting"] [data-owner-review]').count(),0);await openZone(page,'production');assert.equal(await monitor(page,'production').locator('[data-work-id="review-me"] .picture-status.owner-review svg').count(),1);assert.equal(await monitor(page,'production').locator('[data-work-id="waiting"] .picture-status.owner-review').count(),0);
});
