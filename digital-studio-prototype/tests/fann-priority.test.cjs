'use strict';
const enterPanorama=require('./helpers/enter-panorama.cjs');
const listenBrowser=require('./helpers/listen-browser.cjs');
const {test,before,after}=require('node:test'),assert=require('node:assert/strict');
const {chromium}=require('playwright');const {createStudioServer}=require('../studio-server.cjs');
let browser,server,base,provider;
const stamp=()=>new Date().toISOString();
const phase=(state,active,updated_at=stamp())=>({state,active,updated_at});
const work=(id,stage,state,active=true)=>({id,title:id,updated_at:stamp(),stages:{[stage]:phase(state,active)},publish:{platforms:[]},analysis:{records:[]}});
const production=(id,label,section='in_progress')=>({...work(id,'production','in_progress'),production_workspace:{section,sections:[section],label,updated_at:stamp()}});
const snapshot=()=>{const now=stamp();return {version:1,status:'ok',observed_at:now,works:[],topics_status:'ok',topics_observed_at:now,topics:[],production_status:'ok',production_observed_at:now,production:[]}};
const sampling=(id,state,current,due,stageState='waiting',stageActive=true)=>({...work(id,'analysis',stageState,stageActive),analysis:{kind:'publication_sampling',status:stageState,collection_tasks_status:'known',collection_tasks:[{id:'sample_'+id,state,is_current_work:current,is_due:due,target_hours:24,updated_at:stamp()}]}});
before(async()=>{server=createStudioServer({getSnapshot:()=>provider()});await listenBrowser(server);base='http://127.0.0.1:'+server.address().port;browser=await chromium.launch({headless:true});});
after(async()=>{await browser?.close();if(server)await new Promise(r=>server.close(r));});
async function pageFor(t,get,setup){provider=get;const page=await browser.newPage({viewport:{width:1500,height:1000}});t.after(()=>page.close());await page.route('**/fann-3d.js',route=>route.abort());if(setup)await setup(page);await page.goto(base);await page.waitForFunction(()=>document.querySelector('#demo-summary')?.textContent.includes('已读取')||document.querySelector('.app')?.dataset.sync==='ready');return page;}
async function expectStage(page,stage){await page.waitForFunction(s=>document.querySelector('.fann-mini')?.dataset.stage===s,stage,{timeout:3000});assert.equal(await page.locator('.fann-mini').getAttribute('data-stage'),stage);}
async function refresh(page){await page.getByRole('button',{name:'刷新数据',exact:true}).click();await page.waitForFunction(()=>document.querySelector('.app')?.dataset.sync==='ready');await enterPanorama(page);}

test('all five manual screen targets keep the entire Fann host inside her own workspace',async t=>{
 const data=snapshot();const page=await pageFor(t,()=>data);
 await page.emulateMedia({reducedMotion:'reduce'});
 for(const stage of ['topics','production','archive','publish','analysis']){
  await page.locator(`.screen-hit[data-stage="${stage}"]`).click();
  await expectStage(page,stage);
  const bounds=await page.locator('.fann-room').evaluate(el=>{const a=el.getBoundingClientRect(),b=el.closest('.zone-viewport').getBoundingClientRect();return {left:a.left-b.left,right:b.right-a.right,top:a.top-b.top,bottom:b.bottom-a.bottom}});
  for(const [side,distance] of Object.entries(bounds))assert.ok(distance>=-1,`${stage}: ${side} overflow ${distance}`);
  await page.getByRole('button',{name:'返回工作室 ×'}).click();
 }
});

test('entering a room follows the selected screen briefly, then resumes current priorities',async t=>{
 const data=snapshot();data.works=[work('attention','publish','blocked')];
 const page=await pageFor(t,()=>data,p=>p.addInitScript(()=>{const original=window.setTimeout;window.setTimeout=(fn,ms,...args)=>original(fn,ms===15000?700:ms,...args)}));
 await expectStage(page,'publish');await page.locator('.screen-hit[data-stage="production"]').click();await expectStage(page,'production');
 await page.waitForFunction(()=>document.querySelector('.app')?.dataset.sync==='ready');await expectStage(page,'publish');
});

test('opening an enlarged screen cancels temporary follow expiry until the user returns',async t=>{
 const data=snapshot();data.works=[work('attention','publish','blocked')];
 const page=await pageFor(t,()=>data,p=>p.addInitScript(()=>{const original=window.setTimeout;window.setTimeout=(fn,ms,...args)=>original(fn,ms===15000?700:ms,...args)}));
 await expectStage(page,'publish');await page.locator('.screen-hit[data-stage="production"]').click();await page.locator('.zone-plaque[data-stage="analysis"]').click();await expectStage(page,'analysis');
 await page.waitForTimeout(1000);await expectStage(page,'analysis');await page.getByRole('button',{name:'返回工作区',exact:true}).click();await expectStage(page,'publish');
});

test('future sampling and pending topic pool do not displace an executing production job',async t=>{
 const s=snapshot();s.production=[production('rendering','正在制作普通版视频')];s.works=[sampling('future','pending',true,false)];s.topics=[{...work('candidate','topics','waiting'),topic_status:'pending',production_jobs_status:'known',production_jobs:[]}];
 const page=await pageFor(t,()=>s);await expectStage(page,'production');
});

test('a current owner review from the workbench moves Fann to production after refresh',async t=>{
 const s=snapshot(),job=production('review-progress','口播稿已批准');job.production_workspace.progress={owner_review:{state:'not_applicable',label:null}};s.production=[job];s.works=[sampling('sampling-live','in_progress',true,false,'in_progress',true)];
 const page=await pageFor(t,()=>s);await expectStage(page,'analysis');
 job.production_workspace.progress.owner_review={state:'awaiting_owner_review',label:'换声成片待本人审核'};await refresh(page);await expectStage(page,'production');
 assert.equal(await page.locator('#screen-production').getAttribute('data-state'),'review');assert.match(await page.locator('.screen-hit[data-stage="production"]').getAttribute('aria-label'),/待本人 1/);
});

test('due, failed and in-progress sample tasks use their explicit current flags even if stage activity is false',async t=>{
 for(const [index,state,due]of [[0,'pending',true],[1,'failed',false],[2,'in_progress',false]]){
  const s=snapshot();s.works=[sampling('current_'+index,state,true,due,state==='failed'?'partial':'waiting',false)];
  const page=await pageFor(t,()=>s);await expectStage(page,'analysis');await page.close();
 }
});

test('historical or unclassified sampling failures never become a current focus',async t=>{
 const s=snapshot();s.works=[sampling('history','failed',false,false,'failed',true),sampling('unknown','failed',null,true,'failed',true),sampling('future','pending',true,false)];
 const page=await pageFor(t,()=>s);await expectStage(page,'neutral');
});

test('completed production fallback and stale linked topic labels do not become live attention',async t=>{
 const s=snapshot();s.production=[production('done','交付完成，待发布','completed')];s.works=[work('done','production','awaiting_owner')];s.topics=[{...work('linked_topic','topics','waiting'),topic_status:'pending',production_jobs_status:'known',production_jobs:[{job_id:'done',topic_id:'linked_topic',workspace_section:'in_progress',label:'旧视频待本人审核'}]}];
 const page=await pageFor(t,()=>s);await expectStage(page,'neutral');
});

test('a source-confirmed collection task remains eligible independently of the topic pool',async t=>{
 const s=snapshot();s.works=[work('real_collection','topics','in_progress')];s.topics=[{...work('pool','topics','waiting'),topic_status:'pending',production_jobs_status:'known',production_jobs:[]}];
 const page=await pageFor(t,()=>s);await expectStage(page,'topics');
});

test('completed targets leave immediately and new owner attention upgrades an executing target',async t=>{
 let data=snapshot();data.production=[production('prod','正在制作')];const page=await pageFor(t,()=>data);await expectStage(page,'production');
 data={...snapshot(),production:[production('prod','正在制作')],works:[work('owner','publish','awaiting_owner')]};await refresh(page);await expectStage(page,'publish');
 data={...snapshot(),production:[production('prod','正在制作')],works:[work('owner','publish','done',false)]};await refresh(page);await expectStage(page,'production');
});

test('owner review and active work take priority over a generic waiting task',async t=>{
 let data=snapshot();data.works=[work('waiting','publish','waiting')];
 const page=await pageFor(t,()=>data);await expectStage(page,'publish');
 data={...snapshot(),production:[production('owner','来源待本人审核')],works:[work('waiting','publish','waiting')]};
 await refresh(page);await expectStage(page,'production');
 data={...snapshot(),production:[production('waiting-prod','口播稿已批准')],works:[work('executing','publish','in_progress')]};
 await refresh(page);await expectStage(page,'publish');
});

test('equal priorities keep the current target instead of chasing newer timestamps',async t=>{
 let data=snapshot();data.production=[production('prod','普通版视频待本人审核')];const page=await pageFor(t,()=>data);await expectStage(page,'production');
 data={...snapshot(),production:[production('prod','普通版视频待本人审核')],works:[work('other_review','publish','awaiting_owner')]};await refresh(page);await expectStage(page,'production');
});

test('a current failed platform still attracts focus when aggregate publication remains done',async t=>{
 const publication={...work('publication','publish','done'),publish:{platforms:[{name:'douyin',status:'unknown',reported_status:'failed',evidence_level:'executor_reported',conflict:true}]}};
 let data={...snapshot(),production:[production('prod','正在制作')],works:[publication]};const page=await pageFor(t,()=>data);await expectStage(page,'publish');
 data={...snapshot(),production:[production('prod','正在制作')],works:[{...publication,stages:{publish:phase('done',false)}}]};await refresh(page);await expectStage(page,'production');
});

test('explicit current preview or package rejection overrides an unknown workspace label while other-package history does not',async t=>{
 for(const kind of ['preview','packaging','different_package']){
  const p=production('prod_'+kind,'源站新增状态');p.production_detail={kind:'production_facts',work_id:p.id,observed_at:stamp(),revision:1,preview:{status:'unknown'},deliverables:{status:'known',items:[]},packaging:{status:'unknown'}};
  if(kind==='preview')p.production_detail.preview={status:'known',stage:'voice_review',projection_state:'projected',owner_decision:'reject',decided_at:stamp()};
  else p.production_detail.packaging={status:'known',state:'rejected',owner_decision:'reject',version_relation:kind==='different_package'?'different_package':'current_package',decided_at:stamp()};
  const data={...snapshot(),production:[p],works:[work('other_owner','publish','awaiting_owner')]};const page=await pageFor(t,()=>data);await expectStage(page,kind==='different_package'?'publish':'production');await page.close();
 }
});

test('refreshing freezes automatic reselection, manual screen attention stays in the room, and fresh facts win afterwards',async t=>{
 let data=snapshot(),hold=false,release;data.production=[production('prod','普通版视频待本人审核')];const gate=new Promise(r=>release=r);
 const page=await pageFor(t,()=>hold?gate:data);await expectStage(page,'production');hold=true;await page.getByRole('button',{name:'刷新数据',exact:true}).click();await page.waitForFunction(()=>document.querySelector('.app')?.dataset.sync==='refreshing');
 await page.locator('.screen-hit[data-stage="analysis"]').click();await expectStage(page,'analysis');await page.getByRole('button',{name:'返回工作室 ×'}).click();await expectStage(page,'analysis');
 await page.waitForTimeout(1100);await expectStage(page,'analysis');const x=await page.locator('.fann-room').evaluate(e=>parseFloat(e.style.left));assert.ok(x>=22&&x<=78);
 hold=false;data={...snapshot(),works:[work('new_failure','publish','blocked')]};release(data);await page.waitForFunction(()=>document.querySelector('.app')?.dataset.sync==='ready');await expectStage(page,'publish');
});

test('closing a manually focused room does not jump to an old automatic target before its new read begins',async t=>{
 let hold=false,release;const data=snapshot();data.production=[production('prod','普通版视频待本人审核')];const gate=new Promise(r=>release=r);
 const page=await pageFor(t,()=>hold?gate:data);await expectStage(page,'production');await page.locator('.screen-hit[data-stage="analysis"]').click();await page.waitForFunction(()=>document.querySelector('.app')?.dataset.sync==='ready');await expectStage(page,'analysis');
 hold=true;await page.getByRole('button',{name:'返回工作室 ×'}).click();await page.waitForFunction(()=>document.querySelector('.app')?.dataset.sync==='refreshing');await expectStage(page,'analysis');
 hold=false;release({...snapshot(),works:[work('updated_failure','publish','blocked')]});await page.waitForFunction(()=>document.querySelector('.app')?.dataset.sync==='ready');await expectStage(page,'publish');
});
