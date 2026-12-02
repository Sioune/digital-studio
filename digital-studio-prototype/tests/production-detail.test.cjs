'use strict';
require('./helpers/auto-panorama.cjs');
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const path=require('node:path');
const {chromium}=require('playwright');
const Detail=require('../dist/production-detail.js');
const {productionFacts}=require('../production-facts.cjs');
const now=Date.parse('2026-11-11T05:30:00Z'),stamp=new Date(now).toISOString(),prior=new Date(now-1000).toISOString();
function detail(extra={}){return {kind:'production_facts',work_id:'job-one',observed_at:stamp,revision:3,preview:{status:'known',stage:'voice_review',projection_state:'projected',owner_decision:'approve',decided_at:prior},packaging:{status:'known',state:'approved',owner_decision:'approve',decided_at:prior,version_relation:'current_package',missing_kinds_status:'known',missing_kinds:[]},deliverables:{status:'known',items:[{kind:'video_final',state:'verified',bound_revision:3,verified_at:prior}]},...extra}}
const work=d=>({id:'job-one',title:'真实结构的制作任务',production_workspace:{label:'交付完成，待发布',updated_at:prior},production_detail:d});
const project=d=>Detail.project(work(d),{now});

test('matching preview files are associated without asserting a current revision',()=>{
 const hash='a'.repeat(64),d=detail({preview:{status:'known',stage:'normal_review',projection_state:'projected',owner_decision:'approve',decided_at:prior,artifact_sha256:hash},deliverables:{status:'known',items:[{kind:'video_draft',state:'verified',bound_revision:null,sha256:hash}]}});
 const v=project(d);assert.equal(v.preview.stage_label,'普通版预览');assert.equal(v.badges[0].label,'已记录预览通过');assert.equal(v.draft.label,'有预览片记录·版本待核');assert.equal(v.draft.same_preview_file,true);assert.match(v.draft.note,/指向同一文件.*不据此推断当前版次/);assert.equal(v.badges[1].label,'未提供成片');
 for(const change of [x=>x.preview.artifact_sha256='b'.repeat(64),x=>x.preview.artifact_sha256='invalid',x=>x.preview.owner_decision=null,x=>x.preview.status='unknown',x=>x.preview.decided_at=new Date(now+120000).toISOString(),x=>x.deliverables.items[0].state='pending']){const copy=structuredClone(d);change(copy);assert.notEqual(project(copy).draft?.same_preview_file,true)}
 assert.equal(Detail.project(work(d),{now:now+360000}).draft,null);
});

test('current milestone nodes and executor receipts retain their distinct source facts',()=>{
 const d=detail({nodes_status:'known',nodes:[{node:'source',state:'awaiting_owner',updated_at:prior},{node:'script',state:'awaiting_owner',updated_at:prior},{node:'video',state:'not_started'}],execution:{status:'known',active:false,events:[{phase:'script_shotlist',status:'done',received_at:prior},{phase:'research',status:'done',received_at:prior}]}});
 const v=project(d);assert.deepEqual(v.nodes.map(n=>[n.label,n.status_label]),[['来源核验','待本人审核'],['口播稿','待本人审核'],['视频','未记录']]);
 assert.deepEqual([v.execution.phase_label,v.execution.status_label,v.execution.active],['稿件与分镜','已完成',false]);
 assert.equal(Detail.project(work(d),{now:now+360000}).nodes,null);
 assert.equal(project({...d,work_id:'other'}).execution,null);
});

test('latest executor receipt includes video composition and unknown future phases never fall back to older events',()=>{
 const d=detail({execution:{status:'known',active:false,events:[
  {phase:'research',status:'done',received_at:prior},
  {phase:'edit_compose',status:'done',received_at:stamp}
 ]}});
 assert.deepEqual([project(d).execution.phase_label,project(d).execution.status_label],['视频剪辑合成','已完成']);
 d.execution.events[1].phase='future_stage';d.execution.events[1].status='future_state';
 const e=project(d).execution;assert.equal(e.phase_label,'阶段待识别');assert.equal(e.status_label,'状态待识别');assert.equal(e.at,stamp);
 d.execution.events[1].phase='toString';assert.equal(project(d).execution.phase_label,'阶段待识别');
});

test('preview decisions formal artifacts and packaging approvals remain three independent facts',()=>{
 const d=detail({deliverables:{status:'known',items:[{kind:'video_draft',state:'verified',bound_revision:3},{kind:'voice_audio',state:'verified',bound_revision:3}]},packaging:{status:'unknown'}}),v=project(d);
 assert.equal(v.badges[0].label,'本人通过');assert.match(v.badges[0].note,/不代表正式成片或包装/);assert.equal(v.badges[1].label,'未提供成片');assert.equal(v.badges[1].visual,'neutral');assert.equal(v.badges[2].label,'未知');assert.equal(work(d).production_workspace.label,'交付完成，待发布');
});

test('verified preview video is a separate fact and its production version is never invented',()=>{
 const d=detail({deliverables:{status:'known',items:[{kind:'video_draft',state:'verified',bound_revision:null}]}});
 let v=project(d);assert.equal(v.draft.label,'有预览片记录·版本待核');assert.equal(v.badges.find(b=>b.key==='formal').label,'未提供成片');
 d.deliverables.items[0].bound_revision=3;v=project(d);assert.equal(v.draft.label,'本版有预览片');
 d.deliverables.items[0].bound_revision=2;assert.equal(project(d).draft.label,'旧版预览片记录');
 d.deliverables.items[0].state='pending';assert.equal(project(d).draft,null);
 d.deliverables.status='unknown';d.deliverables.items[0].state='verified';assert.equal(project(d).draft,null);
 assert.equal(Detail.project(work(d),{now:now+360000}).draft,null);
});

test('verified video_final with no bound revision retains its existence without claiming the current version or approval',()=>{
 const d=detail();d.deliverables.items[0].bound_revision=null;const v=project(d);assert.equal(v.badges[1].label,'有成片记录');assert.equal(v.badges[1].visual,'unknown');assert.match(v.badges[1].note,/版本未注明/);assert.doesNotMatch(v.badges[1].label,/批准|本版/);assert.equal(v.formal.unbound_count,1);
 d.deliverables.items[0].bound_revision=2;assert.equal(project(d).badges[1].label,'旧版成片记录');d.deliverables.items[0].bound_revision=3;assert.equal(project(d).badges[1].label,'本版已提供');
});

test('a recorded owner preview decision survives unfamiliar projection stages in neutral form',()=>{
 const d=detail();d.preview.stage='future_preview_stage';const v=project(d);assert.equal(v.badges[0].label,'已记录预览通过');assert.equal(v.badges[0].visual,'unknown');assert.equal(v.preview.owner_decision,'approve');
 d.preview.decided_at=null;assert.equal(project(d).badges[0].label,'已记录预览通过');d.preview.status='unknown';assert.equal(project(d).badges[0].label,'未知');
});

test('a future-dated preview decision is not projected as a current approval or rejection',()=>{
 const d=detail();d.preview.decided_at=new Date(now+120000).toISOString();
 assert.equal(project(d).badges[0].label,'已记录预览通过');assert.equal(project(d).badges[0].visual,'unknown');
 d.preview.owner_decision='reject';assert.equal(project(d).badges[0].label,'已记录预览退回');assert.equal(project(d).badges[0].visual,'unknown');
});

test('a different or unknown packaging hash never becomes current approval',()=>{
 const d=detail();d.packaging.version_relation='different_package';const old=project(d);assert.equal(old.badges[2].label,'旧包装已通过');assert.equal(old.badges[2].visual,'unknown');
 d.packaging.version_relation='unknown';assert.equal(project(d).badges[2].label,'通过记录·版本待核');assert.equal(project(d).badges[2].visual,'unknown');d.packaging.version_relation='current_package';assert.equal(project(d).badges[2].label,'本人通过');assert.equal(project(d).badges[2].visual,'done');
});

test('unknown missing kinds differ from an explicitly empty set and explicit missing slots',()=>{
 const d=detail();d.packaging.missing_kinds_status='unknown';assert.equal(project(d).missing_known,false);assert.deepEqual(project(d).missing,[]);
 d.packaging.missing_kinds_status='known';assert.equal(project(d).missing_known,true);assert.deepEqual(project(d).missing,[]);
 d.packaging.state='awaiting_owner';d.packaging.owner_decision=null;d.packaging.missing_kinds=['cover_3x4','promotion','platform_first_comments'];const v=project(d);assert.equal(v.badges[2].label,'缺 3 项');assert.deepEqual(v.missing.map(x=>x.label),['竖版封面','宣发材料','分平台首评']);
});

test('pending packaging without a hash keeps explicit missing slots visible without claiming package approval',()=>{
 const d=detail();d.packaging={status:'known',state:'pending',owner_decision:null,version_relation:'unknown',package_hash:null,missing_kinds_status:'known',missing_kinds:['cover_3x4','promotion','platform_first_comments']};
 const missing=project(d);assert.equal(missing.badges[2].label,'缺 3 项');assert.equal(missing.badges[2].visual,'review');assert.match(missing.badges[2].note,/版本关系尚未关联/);assert.equal(missing.missing.length,3);assert.doesNotMatch(missing.badges[2].label,/通过|已审|入仓/);
 d.packaging.missing_kinds=[];d.packaging.state='awaiting_owner';const pending=project(d);assert.equal(pending.badges[2].label,'待本人终审');assert.equal(pending.badges[2].visual,'review');assert.match(pending.badges[2].note,/版本关系尚未关联/);assert.equal(pending.missing_known,true);
 d.packaging.missing_kinds_status='unknown';d.packaging.missing_kinds=['untrusted_missing'];const unknown=project(d);assert.equal(unknown.missing_known,false);assert.deepEqual(unknown.missing,[]);assert.equal(unknown.badges[2].label,'待本人终审');
 d.packaging.state='approved';d.packaging.owner_decision='approve';assert.equal(project(d).badges[2].visual,'unknown');assert.equal(project(d).badges[2].label,'通过记录·版本待核');
 d.packaging.version_relation='different_package';d.packaging.state='pending';d.packaging.missing_kinds_status='known';d.packaging.missing_kinds=['cover_4x3'];assert.equal(project(d).badges[2].label,'旧包装记录');assert.equal(project(d).badges[2].visual,'unknown');
});

test('freshness uses node source time and invalidates auxiliary facts after a newer workbench update',()=>{
 const w=work(detail());w.production_workspace.updated_at=new Date(now+1).toISOString();const v=Detail.project(w,{now});assert.equal(v.availability,'needs_refresh');assert.equal(v.fresh,false);assert.ok(v.badges.every(b=>b.label==='待刷新'&&b.visual==='unknown'));assert.equal(v.preview,null);assert.equal(v.formal,null);assert.equal(v.packaging,null);
});

test('unavailable expired missing and wrong-identity details do not carry old success forward',()=>{
 const d=detail();for(const v of [Detail.project(work(d),{now,sourceAvailable:false}),Detail.project(work(d),{now:now+360000}),project({...d,work_id:'another-job'}),project(null)]){assert.equal(v.fresh,false);assert.ok(v.badges.every(b=>b.visual==='unknown'));assert.ok(v.badges.every(b=>!b.label.includes('通过')))}
});

test('the helper accepts the exact normalized productionFacts output without source reinterpretation',()=>{
 const sha='a'.repeat(64),raw={work_id:'job-one',identity:{job_id:'job-one'},stages:[{stage:'production',revision:3,nodes:[]},{stage:'owner_review',video_review:{stage:'voice_review',projection_state:'projected',owner_decision:'approve',decided_at:prior},package_review:{state:'approved',owner_decision:'approve',package_hash:sha,decided_at:prior,missing_kinds:[]}}],version_status:{current_package:{package_hash:sha}},deliverables:[{kind:'video_final',state:'verified',bound_revision:null}]};
 const facts=productionFacts(raw,stamp),v=project(facts);assert.equal(v.fresh,true);assert.deepEqual(v.badges.map(b=>b.label),['本人通过','有成片记录','本人通过']);assert.equal(v.missing_known,true);
});

test('workbench progress displays source labels without upgrading unknown or missing fields',async t=>{
 const browser=await chromium.launch({headless:true});t.after(()=>browser.close());const page=await browser.newPage();t.after(()=>page.close());await page.setContent('<!doctype html><div id="out"></div>');await page.addScriptTag({content:await fs.readFile(path.join(__dirname,'../dist/production-detail.js'),'utf8')});
 const w=work(detail());w.production_workspace.progress={preview:{state:'approved_pending',label:'预览已通过，待接续'},clone:{state:'current',binding_state:'current',label:'等待同步成片',waiting_label:'已等待 2 小时'},execution:{state:'running',binding_state:'unverified',label:'不能当作正在执行'}};
 const result=await page.evaluate(w=>{const n=StudioProductionDetail.render(w,{now:Date.parse(w.production_detail.observed_at)});return n.querySelector('.production-detail-popup').textContent},w);assert.match(result,/预览已通过，待接续/);assert.match(result,/等待同步成片/);assert.match(result,/已等待 2 小时/);assert.doesNotMatch(result,/不能当作正在执行/);
 const unavailable=await page.evaluate(w=>StudioProductionDetail.render(w,{sourceAvailable:false}).textContent,w);assert.doesNotMatch(unavailable,/预览已通过，待接续/);
});

test('UMD rendering exposes compact glyphs full labels and noninteractive source details inside a parent task link',async t=>{
 const browser=await chromium.launch({headless:true});t.after(()=>browser.close());const page=await browser.newPage({viewport:{width:1100,height:800}});t.after(()=>page.close());
 await page.setContent('<!doctype html><style>body{background:#06262b;color:white}.picture-item{display:block;position:relative;width:650px;margin-top:330px;padding:20px}.compact{width:220px}</style><a class="picture-item" href="https://topicv.replit.app/production?job=job-one" id="task"></a><span id="compact"></span>');await page.addScriptTag({content:await fs.readFile(path.join(__dirname,'../dist/production-detail.js'),'utf8')});
 const d=detail();d.deliverables.items[0].bound_revision=null;d.packaging.missing_kinds_status='unknown';d.execution={status:'known',active:false,events:[{phase:'edit_compose',status:'done',received_at:prior}]};await page.evaluate(w=>{document.head.append(Object.assign(document.createElement('style'),{textContent:StudioProductionDetail.css}));document.querySelector('#task').append(StudioProductionDetail.render(w,{density:'full',now:Date.parse(w.production_detail.observed_at)}));document.querySelector('#compact').append(StudioProductionDetail.render(w,{now:Date.parse(w.production_detail.observed_at)}))},work(d));
 const full=page.locator('#task .production-detail'),compact=page.locator('#compact .production-detail');assert.equal(await full.locator('button,details,[tabindex],a').count(),0);assert.equal(await full.locator('.production-detail-badge').count(),3);assert.equal(await compact.locator('.production-detail-name').first().isVisible(),false);assert.equal(await compact.locator('.production-detail-mark').count(),3);
 assert.match(await full.innerText(),/预览决定/);assert.match(await full.innerText(),/成片产物/);assert.match(await full.innerText(),/有成片记录/);await page.locator('#task').focus();assert.equal(await full.locator('.production-detail-popup').isVisible(),true);assert.match(await full.locator('.production-detail-popup').innerText(),/缺项明细未知/);assert.match(await full.locator('.production-detail-popup').innerText(),/版本未注明/);assert.match(await full.locator('.production-detail-popup').innerText(),/节点读取/);assert.equal(await page.locator('#task').getAttribute('href'),'https://topicv.replit.app/production?job=job-one');
 assert.match(await full.locator('.production-detail-popup').innerText(),/最近执行回执\s*视频剪辑合成 · 已完成/);assert.match(await full.locator('.production-detail-popup').innerText(),/历史回执 · 当前执行器无活动/);assert.equal(await full.locator('.production-detail-popup > :first-child').getAttribute('class'),'production-receipt');
 await page.setViewportSize({width:1100,height:280});await page.locator('#task').evaluate(e=>e.blur());await page.locator('#task').scrollIntoViewIfNeeded();await page.locator('#task').hover();const popup=full.locator('.production-detail-popup'),bounds=await popup.boundingBox();assert.ok(bounds);await page.mouse.move(bounds.x+bounds.width/2,bounds.y+Math.min(25,bounds.height/2));await page.mouse.wheel(0,220);await page.waitForFunction(()=>document.querySelector('#task .production-detail-popup').scrollTop>0);assert.equal(await popup.isVisible(),true);await popup.click({position:{x:10,y:10}});assert.equal(page.url(),'about:blank','clicking the tooltip must not open the task link');
});
