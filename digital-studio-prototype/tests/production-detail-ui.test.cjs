'use strict';
require('./helpers/auto-panorama.cjs');
const listenBrowser=require('./helpers/listen-browser.cjs');
const {test,before,after}=require('node:test');
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const {createStudioServer}=require('../studio-server.cjs');
let browser,server,base,provider;
const stamp=()=>new Date().toISOString();
function job(id,section='in_progress'){
 const now=stamp(),before=new Date(Date.now()-1000).toISOString();
 return {id,title:'制作任务 '+id+'：需要清楚观察预览本人决定、正式成片产物及包装终审的长标题',updated_at:now,stage_urls:{production:'https://topicv.replit.app/production?job='+id},stages:{production:{state:'waiting',active:section==='in_progress',updated_at:now}},production_workspace:{section,sections:[section],label:section==='in_progress'?'口播稿已批准':'交付完成，待发布',updated_at:before},production_detail:{kind:'production_facts',work_id:id,observed_at:now,revision:1,preview:{status:'known',stage:'voice_review',projection_state:'projected',owner_decision:'approve',decided_at:before},deliverables:{status:'known',items:[{kind:'video_draft',state:'verified',bound_revision:1}]},packaging:{status:'known',state:'approved',owner_decision:'approve',decided_at:before,version_relation:'unknown',missing_kinds_status:'known',missing_kinds:[]}}};
}
function snapshot(production){const now=stamp();return {version:1,status:'ok',observed_at:now,works:[],topics_status:'ok',topics_observed_at:now,topics:[],production_status:'ok',production_observed_at:now,production_total:production.length,production}}
before(async()=>{server=createStudioServer({getSnapshot:()=>provider()});await listenBrowser(server);base='http://127.0.0.1:'+server.address().port;browser=await chromium.launch({headless:true})});
after(async()=>{await browser?.close();if(server)await new Promise(resolve=>server.close(resolve))});
async function idle(page){await page.waitForFunction(()=>{const s=document.querySelector('#demo-summary')?.textContent||'';return s.includes('作品')&&!s.includes('正在读取')&&!s.includes('正在连接')})}
async function pageFor(t,getSnapshot){provider=getSnapshot;const page=await browser.newPage({viewport:{width:1500,height:1000}});t.after(()=>page.close());await page.goto(base);await idle(page);await page.locator('.app').evaluate(e=>e.classList.add('paused'));return page}
async function openZone(page){await page.locator('.screen-hit[data-stage="production"]').click();await page.locator('.studio-board.open .zone-viewport').waitFor();await idle(page)}
async function openFocus(page){await page.locator('.zone-plaque[data-stage="production"]').click();await page.locator('.focus-screen[data-stage="production"] .focus-grid').waitFor();await idle(page)}
const room=(page,id)=>page.locator('.zone-items[data-stage="production"] [data-work-id="'+id+'"]');
const fact=(card,key)=>card.locator('.production-detail-badge[data-fact="'+key+'"]');

test('current production cards show three independent facts without treating approved previews or drafts as final approval',async t=>{
 const w=job('independent'),page=await pageFor(t,()=>snapshot([w]));await openZone(page);const card=room(page,w.id);assert.equal(await card.locator('.production-detail-badge').count(),3);assert.equal(await card.locator('.production-detail-value').evaluateAll(nodes=>nodes.every(n=>getComputedStyle(n).display==='none')),true);assert.equal(await card.locator('.production-detail-short-name').evaluateAll(nodes=>nodes.every(n=>getComputedStyle(n).display!=='none')),true);
 assert.match(await fact(card,'preview').getAttribute('class'),/\bdone\b/);assert.match(await fact(card,'preview').getAttribute('title'),/本人通过/);assert.match(await fact(card,'preview').getAttribute('title'),/本版有预览片/);assert.equal(await fact(card,'preview').locator('.production-detail-short-name').innerText(),'预·样');assert.match(await fact(card,'formal').getAttribute('title'),/未提供成片/);assert.doesNotMatch(await fact(card,'formal').getAttribute('class'),/\bdone\b/);assert.match(await fact(card,'packaging').getAttribute('title'),/版本待核/);assert.doesNotMatch(await fact(card,'packaging').getAttribute('class'),/\bdone\b/);assert.equal(await card.locator('.picture-substage').innerText(),'口播稿已批准');
 await openFocus(page);const full=page.locator('.focus-grid [data-work-id="independent"]');assert.equal(await full.locator('.production-detail-name').first().isVisible(),true);assert.equal(await full.locator('.production-detail-value').nth(1).innerText(),'未提供成片');assert.doesNotMatch(await full.locator('.production-detail-value').nth(1).innerText(),/批准/);
});

test('current missing packaging requirements stay orange even before any package hash exists',async t=>{
 const w=job('missing');w.production_detail.packaging={status:'known',state:'pending',owner_decision:null,package_hash:null,version_relation:'unknown',missing_kinds_status:'known',missing_kinds:['cover_3x4','promotion','platform_first_comments']};const page=await pageFor(t,()=>snapshot([w]));await openZone(page);await openFocus(page);const card=page.locator('.focus-grid [data-work-id="missing"]');
 assert.equal(await fact(card,'packaging').locator('.production-detail-value').innerText(),'缺 3 项');assert.match(await fact(card,'packaging').getAttribute('class'),/\breview\b/);await card.hover();const popup=card.locator('.production-detail-popup');assert.equal(await popup.isVisible(),true);assert.equal(await popup.locator('.production-detail-slot').count(),3);assert.match(await popup.innerText(),/竖版封面/);assert.match(await popup.innerText(),/分平台首评/);assert.match(await popup.innerText(),/当前版本关系未知/);
});

test('completed results retain zero current count and an exact clickable source link without nested interaction',async t=>{
 const w=job('completed','completed');w.production_detail.deliverables.items=[{kind:'video_final',state:'verified',bound_revision:null}];w.production_detail.packaging.version_relation='current_package';const page=await pageFor(t,()=>snapshot([w]));await openZone(page);const card=room(page,w.id),url=w.stage_urls.production;
 assert.match(await page.locator('#demo-summary').textContent(),/当前制作 0 条.*完成记录 1 条/);assert.equal(await card.evaluate(e=>e.tagName),'A');assert.equal(await card.getAttribute('href'),url);assert.equal(await card.locator('.production-detail-badge').count(),3);assert.equal(await card.locator('.production-detail button,.production-detail details,.production-detail [tabindex],.production-detail a').count(),0);assert.match(await fact(card,'formal').getAttribute('title'),/有成片记录/);assert.doesNotMatch(await fact(card,'formal').getAttribute('title'),/本人通过/);
 await page.context().route(url,route=>route.fulfill({status:200,contentType:'text/html',body:'<!doctype html><title>Exact local test destination</title>'}));const [popup]=await Promise.all([page.waitForEvent('popup'),card.click()]);t.after(()=>popup.close());await popup.waitForURL(url);assert.equal(popup.url(),url);
});

test('a newer workspace update marks all older auxiliary facts for refresh rather than retaining green approval',async t=>{
 const w=job('changed');w.production_workspace.updated_at=stamp();w.production_detail.observed_at=new Date(Date.now()-2000).toISOString();w.production_detail.packaging.version_relation='current_package';w.production_detail.deliverables.items=[{kind:'video_final',state:'verified',bound_revision:1}];const page=await pageFor(t,()=>snapshot([w]));await openZone(page);await openFocus(page);const card=page.locator('.focus-grid [data-work-id="changed"]');
 assert.equal(await card.locator('.production-detail').getAttribute('data-availability'),'needs_refresh');assert.equal(await card.locator('.production-detail-badge.done').count(),0);assert.equal(await card.locator('.production-detail-badge.unknown').count(),3);assert.deepEqual(await card.locator('.production-detail-value').allTextContents(),['待刷新','待刷新','待刷新']);assert.equal(await card.locator('.picture-substage').innerText(),'口播稿已批准');await card.focus();assert.match(await card.locator('.production-detail-popup').innerText(),/节点待刷新/);assert.doesNotMatch(await card.locator('.production-detail-popup').innerText(),/本人通过|本版已提供/);
});

test('production labels and independent badges stay separate in three or four desktop columns and on mobile with a visible popup',async t=>{
 const jobs=Array.from({length:9},(_,i)=>job('layout-'+i)),page=await pageFor(t,()=>snapshot(jobs));await openZone(page);await openFocus(page);const first=page.locator('.focus-grid .picture-item').first(),issues=[];
 const transforms=await first.evaluate(node=>{const found=[];for(let n=node;n;n=n.parentElement){const transform=getComputedStyle(n).transform;if(transform!=='none')found.push({tag:n.tagName,class:n.className,transform})}return found});assert.deepEqual(transforms,[],'fixed source tooltip requires untransformed focus ancestors');t.diagnostic('Task card and every focus ancestor have transform: none.');
 for(const [width,height,columns]of [[1024,900,3],[1280,900,4],[390,844,1]]){
  await page.setViewportSize({width,height});const boxes=await page.locator('.focus-grid .picture-item').evaluateAll(cards=>cards.slice(0,5).map(c=>{const r=c.getBoundingClientRect();return{x:r.x,y:r.y,width:r.width,height:r.height}}));const onFirstRow=boxes.filter(b=>Math.abs(b.y-boxes[0].y)<2).length;assert.equal(onFirstRow,columns,'expected '+columns+' columns at '+width);
  const title=await first.locator('.picture-name').boundingBox(),badges=await first.locator('.production-detail-badges').boundingBox(),top=await first.locator('.picture-substage').boundingBox();if(title.y+title.height>badges.y-1)issues.push({width,issue:'title overlaps independent badges',title,badges});if(top.y+top.height>title.y)issues.push({width,issue:'workspace label overlaps title',top,title});
  await first.hover();const popup=first.locator('.production-detail-popup');assert.equal(await popup.isVisible(),true);const bounds=await popup.boundingBox();if(bounds.x<0||bounds.x+bounds.width>width)issues.push({width,issue:'popup exceeds viewport width',bounds});if(bounds.y<0)issues.push({width,issue:'popup exceeds viewport top',bounds});assert.match(await popup.innerText(),/预览决定/);assert.match(await popup.innerText(),/包装终审/);assert.match(await popup.innerText(),/节点读取/);
  await page.mouse.move(0,0);await page.keyboard.press('Tab');await first.focus();assert.equal(await popup.isVisible(),true,'keyboard focus exposes the same source explanation');
  if(process.env.STUDIO_VISUAL_CAPTURE)await page.screenshot({path:require('node:path').join(__dirname,'../design/制作副层-正式UI-'+width+'.png'),fullPage:false});await first.blur();
 }
 assert.deepEqual(issues,[],'responsive production facts must remain readable: '+JSON.stringify(issues));
});
