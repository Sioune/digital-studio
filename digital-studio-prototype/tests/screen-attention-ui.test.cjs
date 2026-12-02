'use strict';
require('./helpers/auto-panorama.cjs');
const listenBrowser=require('./helpers/listen-browser.cjs');
// All warning scenarios below are synthetic and use local providers only.
const {test,before,after}=require('node:test');
const assert=require('node:assert/strict');
const path=require('node:path');
const {chromium}=require('playwright');
const {createStudioServer}=require('../studio-server.cjs');
let browser,server,base,provider;
const stamp=()=>new Date().toISOString();
function fixture(){const now=stamp();return {version:1,status:'ok',observed_at:now,works:[],topics_status:'ok',topics_observed_at:now,topics:[],production_status:'ok',production_observed_at:now,production:[]}}
function publication(activity){const now=stamp();return {id:'pub-warning',title:'合成测试：总状态完成但当前平台失败',updated_at:now,stages:{publish:{state:'done',active:activity,updated_at:now}},publish:{updated_at:now,target_platforms:[],recorded_target_platforms:['douyin','bilibili'],platforms:[{name:'douyin',status:'unknown',conflict:true,reported_status:'failed',evidence_level:'executor_reported',receipt:{outcome:'published'}},{name:'bilibili',status:'unknown',conflict:true,reported_status:'published',evidence_level:'executor_reported'}]}}}
function production(id='production-warning'){
 const now=stamp(),prior=new Date(Date.now()-1000).toISOString();return {id,title:'合成测试：主标签不变，独立当前错误亮红',updated_at:now,stage_urls:{production:'https://topicv.replit.app/production?job='+id},stages:{production:{state:'waiting',active:true,updated_at:prior}},production_workspace:{section:'in_progress',sections:['in_progress'],label:'口播稿已批准',updated_at:prior},production_detail:{kind:'production_facts',work_id:id,observed_at:now,revision:1,preview:{status:'known',stage:'voice_review',projection_state:'projected',owner_decision:'approve',decided_at:prior},packaging:{status:'known',state:'approved',owner_decision:'approve',version_relation:'current_package',missing_kinds_status:'known',missing_kinds:[],decided_at:prior},deliverables:{status:'known',items:[]}}};
}
before(async()=>{server=createStudioServer({getSnapshot:()=>provider()});await listenBrowser(server);base='http://127.0.0.1:'+server.address().port;browser=await chromium.launch({headless:true})});
after(async()=>{await browser?.close();if(server)await new Promise(resolve=>server.close(resolve))});
async function pageFor(t,data){provider=()=>data;const page=await browser.newPage({viewport:{width:1500,height:1000}});t.after(()=>page.close());await page.goto(base);await page.waitForFunction(()=>{const s=document.querySelector('#demo-summary')?.textContent||'';return s.includes('作品')&&!s.includes('正在读取')&&!s.includes('正在连接')});await page.locator('.app').evaluate(e=>e.classList.add('paused'));return page}
async function openZone(page,stage){await page.locator('.screen-hit[data-stage="'+stage+'"]').click();await page.locator('.studio-board.open .zone-viewport').waitFor();await page.waitForFunction(()=>{const s=document.querySelector('#demo-summary')?.textContent||'';return s.includes('作品')&&!s.includes('正在读取')&&!s.includes('正在连接')})}
const monitor=(page,stage)=>page.locator('.zone-monitor').nth(['topics','production','archive','publish','analysis'].indexOf(stage));
async function expectMood(page,stage,kind){assert.equal(await page.locator('#screen-'+stage).getAttribute('data-state'),kind);await openZone(page,stage);assert.match(await monitor(page,stage).getAttribute('class'),new RegExp('\\b'+kind+'\\b'))}
async function capture(page,name,label){if(!process.env.STUDIO_VISUAL_CAPTURE)return;await page.evaluate(label=>{const n=document.createElement('div');n.textContent='合成数据 · 浏览器回归：'+label;Object.assign(n.style,{position:'fixed',zIndex:'100',bottom:'12px',left:'12px',padding:'8px 12px',background:'#071e24ed',color:'#ffe3a4',border:'1px solid #d8b67c',font:'12px Microsoft YaHei'});document.body.append(n)},label);await page.screenshot({path:path.join(__dirname,'../design/'+name+'.png'),fullPage:false})}

test('current platform failures turn panorama and room red even when the source publication stage is done',async t=>{
 const data=fixture();data.works=[publication(true)];const page=await pageFor(t,data);await expectMood(page,'publish','blocked');const card=monitor(page,'publish').locator('[data-work-id="pub-warning"]');assert.match(await card.getAttribute('class'),/\bblocked\b/);assert.match(await card.getAttribute('aria-label'),/站内发布完成/);assert.equal(await card.locator('.platform-mark.blocked').count(),1);assert.match(await card.locator('.platform-mark.blocked').getAttribute('title'),/失败/);assert.equal(await card.locator('.platform-mark.done').count(),1);await capture(page,'屏幕注意色-合成-当前平台失败','当前平台失败：红色；主来源事实保留');
});

test('publication warning clears in both views after a fresh successful source update',async t=>{
 const data=fixture(),work=publication(true);data.works=[work];const page=await pageFor(t,data);await expectMood(page,'publish','blocked');
 work.publish.platforms[0]={name:'douyin',status:'unknown',conflict:true,reported_status:'published',evidence_level:'executor_reported'};
 const refreshed=page.waitForResponse(r=>r.url().endsWith('/api/studio/live')&&r.status()===200);await page.evaluate(()=>[...document.querySelectorAll('button')].find(b=>b.textContent==='刷新数据').click());await refreshed;
 await page.waitForFunction(()=>document.querySelector('#screen-publish')?.dataset.state==='done'&&!document.querySelector('.studio-board')?.matches('[data-sync="refreshing"]'));
 assert.doesNotMatch(await monitor(page,'publish').getAttribute('class'),/\bblocked\b/);const card=monitor(page,'publish').locator('[data-work-id="pub-warning"]');assert.equal(await card.locator('.platform-mark.blocked').count(),0);assert.equal(await card.locator('.platform-mark.done').count(),2);assert.match(await card.getAttribute('aria-label'),/执行器回执/);
});

test('historical or unknown activity cannot promote a platform error to a current red screen and normal receipts remain completed',async t=>{
 for(const activity of [false,null]){const data=fixture();data.works=[publication(activity)];const page=await pageFor(t,data);await expectMood(page,'publish','done');assert.equal(await monitor(page,'publish').locator('.picture-item.blocked').count(),0);await page.close()}
 const data=fixture(),success=publication(true);success.publish.platforms=success.publish.platforms.filter(p=>p.reported_status==='published');data.works=[success];const page=await pageFor(t,data);await expectMood(page,'publish','done');assert.match(await monitor(page,'publish').locator('.picture-item').getAttribute('aria-label'),/执行器回执/);
});

test('only a fresh clearly projected current preview rejection escalates production attention without replacing its main label',async t=>{
 for(const scenario of ['current','unprojected','stale','historical']){
  const data=fixture(),w=production('preview-'+scenario);w.production_detail.preview.owner_decision='reject';if(scenario==='unprojected')w.production_detail.preview.projection_state='unknown';if(scenario==='stale')w.production_detail.observed_at=new Date(Date.now()-360000).toISOString();if(scenario==='historical'){w.production_workspace.section='completed';w.production_workspace.sections=['completed'];w.production_workspace.label='交付完成，待发布'}data.production=[w];const page=await pageFor(t,data);await expectMood(page,'production',scenario==='current'?'blocked':scenario==='historical'?'done':'review');const card=monitor(page,'production').locator('[data-work-id="'+w.id+'"]');assert.equal(await card.locator('.picture-substage').innerText(),w.production_workspace.label);if(scenario==='current')await capture(page,'屏幕注意色-合成-当前预览退回','当前预览退回：红色；口播主标签保留');await page.close();
 }
});

test('only a rejection bound to the current packaging hash raises current production attention',async t=>{
 for(const relation of ['current_package','different_package','unknown']){
  const data=fixture(),w=production('package-'+relation);Object.assign(w.production_detail.packaging,{state:'rejected',owner_decision:'reject',version_relation:relation});data.production=[w];const page=await pageFor(t,data);await expectMood(page,'production',relation==='current_package'?'blocked':'review');assert.equal(await monitor(page,'production').locator('.picture-substage').innerText(),'口播稿已批准');if(relation!=='current_package')assert.equal(await monitor(page,'production').locator('.picture-item.blocked').count(),0);if(relation==='different_package')await capture(page,'屏幕注意色-合成-旧包装不染红','旧包装退回不当当前错误；主工作台待处理为暖橙');await page.close();
 }
});

test('the room review surface uses a restrained warm orange while unavailable data does not become a current error',async t=>{
 const data=fixture(),w=production('warm-review');data.production=[w];const page=await pageFor(t,data);await expectMood(page,'production','review');const rgb=await monitor(page,'production').evaluate(n=>getComputedStyle(n).backgroundColor.match(/[\d.]+/g).map(Number));assert.ok(rgb[0]>rgb[1]&&rgb[1]>rgb[2],'review surface is warm orange rather than green');
 const missing=fixture();missing.production_status='unavailable';missing.production=[w];const other=await pageFor(t,missing);await expectMood(other,'production','unknown');assert.equal(await monitor(other,'production').locator('.picture-item').count(),0);
});

test('a missing production feed never presents old work records as current production',async t=>{
 const data=fixture(),w=production('legacy-work');data.works=[w];delete data.production_status;delete data.production;delete data.production_observed_at;
 const page=await pageFor(t,data);await expectMood(page,'production','unknown');
 assert.match(await monitor(page,'production').innerText(),/制作工作台未接入/);
 assert.equal(await monitor(page,'production').locator('.picture-item').count(),0);
 assert.match(await page.locator('#demo-summary').innerText(),/制作工作台未接入/);
 assert.match(await page.locator('.screen-hit[data-stage="production"]').getAttribute('aria-label'),/制作工作台未接入/);
});
