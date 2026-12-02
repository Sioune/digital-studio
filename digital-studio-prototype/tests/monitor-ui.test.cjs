'use strict';
require('./helpers/auto-panorama.cjs');
const listenBrowser=require('./helpers/listen-browser.cjs');

// Panorama/room correspondence, using a synthetic local provider only.
const {test,before,after}=require('node:test');
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const {createStudioServer}=require('../studio-server.cjs');
let browser,server,base,provider;
const ids=['topics','production','archive','publish','analysis'];
const stamp=()=>new Date().toISOString();
const phase=(state,active,updated_at=stamp())=>({state,active,updated_at});
function work(id,title,stage,extra={}){
 const now=stamp();return {id,title,updated_at:now,stages:Object.fromEntries(ids.map(k=>[k,phase(k===stage?'in_progress':'unknown',k===stage?true:null,now)])),publish:{updated_at:now,target_platforms:[],platforms:[]},analysis:{updated_at:now,status:'unknown',records:[]},...extra};
}
function snapshot(works,production=[]){const now=stamp();return {version:1,status:'ok',observed_at:now,works,topics_status:'ok',topics_observed_at:now,topics:[],topics_total:0,production_status:'ok',production_observed_at:now,production,production_total:production.length}}
const nodes=[{node:'source',label:'来源核验',state:'done',raw_status:'approved'},{node:'script',label:'口播稿',state:'done',raw_status:'approved'},{node:'video',label:'视频',state:'not_started'},{node:'delivery',label:'交付',state:'waiting'}];
function productionWork(id,extra={}){const w=work(id,'制作作品 '+id,'production',extra);w.stages.production={...phase('waiting',true),nodes:nodes.map(n=>({...n}))};w.production_workspace={section:'in_progress',sections:['in_progress'],label:'口播稿已批准',status:'approved',updated_at:stamp()};return w}
before(async()=>{server=createStudioServer({getSnapshot:()=>provider()});await listenBrowser(server);base='http://127.0.0.1:'+server.address().port;browser=await chromium.launch({headless:true})});
after(async()=>{await browser?.close();if(server)await new Promise(resolve=>server.close(resolve))});
async function ready(page){await page.waitForFunction(()=>{const s=document.querySelector('#demo-summary')?.textContent||'';return s.includes('作品')&&!s.includes('正在读取')&&!s.includes('正在连接')})}
async function pageFor(t,getSnapshot,setup){provider=getSnapshot;const page=await browser.newPage({viewport:{width:1500,height:1000}});t.after(()=>page.close());if(setup)await setup(page);await page.goto(base);await ready(page);await page.locator('.app').evaluate(e=>e.classList.add('paused'));return page}
async function openZone(page,stage){await page.locator('.screen-hit[data-stage="'+stage+'"]').click();await page.locator('.studio-board.open .zone-viewport').waitFor();await ready(page)}
const mini=(page,stage,id)=>page.locator('#screen-'+stage+' .mini-content [data-work-id="'+id+'"]');
const room=(page,stage,id)=>page.locator('.zone-items[data-stage="'+stage+'"] [data-work-id="'+id+'"]');
async function nodeStates(locator,selector){return locator.locator(selector).evaluateAll(rows=>rows.map(n=>[n.dataset.node,n.dataset.nodeState]))}

test('same-platform records preserve a current failure on both monitor views',async t=>{
 const w=work('platform-repeat','同平台多条记录','publish');w.publish.platforms=[{name:'douyin',status:'unknown',reported_status:'published',evidence_level:'executor_reported',conflict:true},{name:'douyin',status:'blocked',reported_status:'failed',evidence_level:'executor_reported'},{name:'bilibili',status:'waiting',reported_status:'queued'}];const data=snapshot([w]),page=await pageFor(t,()=>data);const m=mini(page,'publish',w.id);await m.locator('[data-platform="douyin"]').waitFor();assert.equal(await m.locator('[data-platform="douyin"]').getAttribute('data-visual'),'blocked');assert.match(await m.locator('[data-platform="douyin"] title').textContent(),/2 条记录/);
 await openZone(page,'publish');const card=room(page,'publish',w.id),marks=card.locator('.platform-mark');assert.equal(await marks.count(),2);const dy=marks.filter({hasText:'抖'});assert.match(await dy.getAttribute('class'),/blocked/);assert.match(await dy.getAttribute('title'),/失败.*2 条记录/);assert.equal(await page.locator('#screen-publish').getAttribute('data-state'),'blocked');
});

test('panorama production cards without images or with failed images show the same source nodes as the room',async t=>{
 const absent=productionWork('no-art'),failed=productionWork('bad-art',{cover_url:'/api/studio/cover/bad-art/cover_4x3/'+'b'.repeat(64)}),data=snapshot([absent,failed],[absent,failed]);
 const page=await pageFor(t,()=>data,p=>p.route('**/api/studio/cover/**',route=>route.fulfill({status:404,body:''})));
 await page.waitForFunction(()=>document.querySelectorAll('#screen-production .mini-production-glyph [data-node]').length===8);
 for(const id of ['no-art','bad-art']){const m=mini(page,'production',id);assert.equal(await m.locator('.mini-production-glyph').count(),1);assert.equal(await m.locator('image').count(),0);assert.doesNotMatch(await m.textContent(),/暂无封面/)}
 await openZone(page,'production');
 for(const id of ['no-art','bad-art']){const m=mini(page,'production',id),r=room(page,'production',id);await r.locator('.production-source-art').waitFor();assert.deepEqual(await nodeStates(m,'.mini-production-glyph [data-node]'),await nodeStates(r,'.production-source-art [data-node]'));assert.match(await m.locator('.mini-production-glyph').getAttribute('aria-label'),/口播稿：已批准/);assert.match(await m.locator('.mini-production-glyph').getAttribute('aria-label'),/视频：未记录/)}
});

test('a valid landscape production cover stays primary in both panorama and room',async t=>{
 const url='/api/studio/cover/cover-good/cover_4x3/'+'c'.repeat(64),w=productionWork('cover-good',{cover_url:url}),data=snapshot([w],[w]),png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=','base64');
 const page=await pageFor(t,()=>data,p=>p.route('**/api/studio/cover/**',route=>route.fulfill({status:200,contentType:'image/png',body:png})));
 assert.equal(await mini(page,'production',w.id).locator('image').getAttribute('href'),url);assert.equal(await mini(page,'production',w.id).locator('.mini-production-glyph').count(),0);
 await openZone(page,'production');const r=room(page,'production',w.id);assert.equal(await r.locator('img').getAttribute('src'),url);assert.equal(await r.locator('.production-source-art').count(),0);
});

test('a covered active work shows its current milestone glyphs without replacing the cover',async t=>{
 const url='/api/studio/cover/cover-review/cover_4x3/'+'d'.repeat(64),w=productionWork('cover-review',{cover_url:url}),now=stamp();
 w.production_workspace={section:'in_progress',sections:['in_progress'],label:'来源待本人审核',updated_at:now};
 w.production_detail={kind:'production_facts',work_id:w.id,observed_at:now,nodes_status:'known',nodes:[{node:'source',state:'awaiting_owner'},{node:'script',state:'awaiting_owner'},{node:'video',state:'not_started'}],preview:{status:'unknown'},packaging:{status:'unknown'},deliverables:{status:'known',items:[]}};
 const data=snapshot([w],[w]),png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=','base64');
 const page=await pageFor(t,()=>data,p=>p.route('**/api/studio/cover/**',route=>route.fulfill({status:200,contentType:'image/png',body:png})));await openZone(page,'production');
 const card=room(page,'production',w.id);assert.equal(await card.locator('img').count(),1);assert.equal(await card.locator('.picture-node-overlay').count(),1);
 assert.deepEqual(await nodeStates(card,'.picture-node-overlay [data-node]'),[['source','awaiting_owner'],['script','awaiting_owner'],['video','not_started']]);
 assert.match(await card.locator('.picture-node-overlay [role="img"]').getAttribute('aria-label'),/口播稿：待审核/);
});

test('panorama publication badges preserve exactly the platforms and status labels shown in the room',async t=>{
 const w=work('published','多平台发布作品','publish');w.stages.publish=phase('in_progress',true);
 w.publish.platforms=[{name:'douyin',status:'unknown',reported_status:'published',evidence_level:'executor_reported',conflict:true},{name:'wechat_channels',status:'submitted',reported_status:'submitted'},{name:'bilibili',status:'blocked',reported_status:'blocked'}];
 const data=snapshot([w]),page=await pageFor(t,()=>data);await mini(page,'publish',w.id).locator('.mini-platforms-glyph').waitFor();
 const m=mini(page,'publish',w.id);assert.deepEqual(await m.locator('[data-platform]').evaluateAll(rows=>rows.map(n=>n.dataset.platform)),['bilibili','douyin','wechat_channels']);assert.equal(await m.locator('[data-platform="kuaishou"]').count(),0);
 await openZone(page,'publish');const r=room(page,'publish',w.id);
 const expected={bilibili:['blocked','阻塞'],douyin:['done','已发布（执行器回执）'],wechat_channels:['running','处理中']};
 for(const [platform,[visual,label]]of Object.entries(expected)){const badge=m.locator('[data-platform="'+platform+'"]');assert.equal(await badge.getAttribute('data-visual'),visual);assert.match(await badge.locator('title').textContent(),new RegExp(label.replace(/[()]/g,'\\$&')));const roomBadge=r.locator('.platform-mark').filter({hasText:({bilibili:'哔',douyin:'抖',wechat_channels:'视'})[platform]});assert.match(await roomBadge.getAttribute('class'),new RegExp('\\b'+visual+'\\b'));assert.ok((await roomBadge.getAttribute('title')).endsWith('：'+label))}
 assert.doesNotMatch(await m.locator('.mini-platforms-glyph').getAttribute('aria-label'),/公开已核验|已公开（已核验）/);
});

test('panorama analysis windows share room ratios and source due colors including historical failures',async t=>{
 const w=work('sampling','采样时点作品','analysis');w.stages.analysis=phase('partial',true);
 const task=(id,state,target_hours,extra={})=>({id,state,target_hours,platform:'bilibili',is_current_work:true,is_due:false,...extra});
 w.analysis={kind:'publication_sampling',status:'partial',updated_at:stamp(),records:[],collection_tasks_status:'known',collection_tasks:[task('one','collected',1),task('due','pending',24,{is_due:true}),task('old-fail','failed',48,{is_current_work:false})]};
 const data=snapshot([w]),page=await pageFor(t,()=>data);await mini(page,'analysis',w.id).locator('.mini-sampling-glyph').waitFor();await openZone(page,'analysis');
 const m=mini(page,'analysis',w.id),r=room(page,'analysis',w.id);
 for(const [hours,ratio,visual]of [[1,'1/1','done'],[24,'0/1','review'],[48,'0/1','unknown']]){const badge=m.locator('[data-window="'+hours+'"]'),roomBadge=r.locator('.sampling-window').filter({hasText:'T+'+hours+'h'});assert.equal(await badge.getAttribute('data-visual'),visual);assert.match(await badge.textContent(),new RegExp(ratio));assert.match(await roomBadge.innerText(),new RegExp(ratio));assert.match(await roomBadge.getAttribute('class'),new RegExp('\\b'+visual+'\\b'));if(hours===24){assert.match(await badge.locator('title').textContent(),/已到期 1/);assert.match(await roomBadge.getAttribute('title'),/已到期 1/)}}
 assert.equal(await m.locator('.mini-sampling-glyph [data-visual="blocked"]').count(),0);assert.match(await r.locator('.sampling-caption').innerText(),/已到采样时间 1 项/);
});

test('panorama and room keep identical task order and glyph identities while manually browsing a busy screen',async t=>{
 const jobs=Array.from({length:6},(_,i)=>productionWork('browse-'+i));jobs[0].production_workspace.label='视频制作失败';jobs[0].stages.production=phase('failed',true);jobs[0].stages.production.nodes=[{node:'video',label:'视频',state:'failed'}];
 const data=snapshot(jobs,jobs),page=await pageFor(t,()=>data);const miniIds=()=>page.locator('#screen-production .mini-content [data-work-id]').evaluateAll(rows=>rows.map(n=>n.dataset.workId));
 const original=await miniIds();await openZone(page,'production');const r=page.locator('.zone-items[data-stage="production"]'),roomIds=()=>r.locator('[data-work-id]').evaluateAll(rows=>rows.map(n=>n.dataset.workId));assert.deepEqual(await roomIds(),original);
 const monitor=r.locator('..');await monitor.hover();await page.mouse.wheel(0,240);const latest=await roomIds();assert.deepEqual(await miniIds(),latest);assert.notDeepEqual(latest,original);assert.equal(latest[0],'browse-0','the failed priority task remains pinned');
 for(const id of latest)assert.deepEqual(await nodeStates(mini(page,'production',id),'.mini-production-glyph [data-node]'),await nodeStates(room(page,'production',id),'.production-source-art [data-node]'));
});
