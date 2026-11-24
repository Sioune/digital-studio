'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const fs=require('node:fs');
const Assistant=require('../dist/studio-assistant.js');
const productionDetail=(id)=>({kind:'production_facts',work_id:id,observed_at:'2026-11-11T05:00:00Z',revision:1,preview:{status:'known',stage:'voice_review',projection_state:'projected',owner_decision:'approve',decided_at:'2026-11-11T04:50:00Z'},packaging:{status:'known',state:'awaiting_owner',version_relation:'unknown',missing_kinds_status:'known',missing_kinds:['promotion']},deliverables:{status:'known',items:[{kind:'video_final',state:'verified',bound_revision:null}]}});
const now=Date.parse('2026-11-11T05:00:00Z'),stamp=new Date(now).toISOString(),old=new Date(now-600000).toISOString();
const phase=(state,active,updated_at=stamp)=>({state,active,updated_at});
const work=(id,title,changes={})=>({id,title,updated_at:stamp,stages:{archive:phase('done',false),publish:phase('waiting',false),analysis:phase('unknown',false),...changes}});
const production=(id,title,label,section='in_progress')=>({...work(id,title),stages:{production:phase('awaiting_owner',true)},production_workspace:{section,sections:[section],label,updated_at:stamp},stage_urls:{production:'https://topicv.replit.app/production?job='+id}});
const topic=(id,title,changes={})=>({id,title,updated_at:stamp,topic_status:'pending',production_jobs_status:'known',production_jobs:[],stages:{topics:phase('waiting',true)},stage_urls:{topics:'https://topicv.replit.app/?topic='+id},...changes});
const fixture=()=>({status:'ok',version:1,observed_at:stamp,topics_status:'ok',topics_observed_at:stamp,topics:[],production_status:'ok',production_observed_at:stamp,production:[],works:[]});
const answer=(s,q)=>Assistant.answer(s,q,{now});
const sampling=(w,tasks,state='partial',active=false)=>({...w,stages:{...w.stages,analysis:phase(state,active)},analysis:{kind:'publication_sampling',status:state,collection_tasks_status:'known',collection_tasks:tasks}});
const task=(id,state,extra={})=>({id,state,target_hours:24,is_current_work:false,is_due:false,updated_at:stamp,...extra});

test('Fann explains a matching normal preview file without claiming the current version or final video',()=>{
 const s=fixture(),w=production('preview-link','关联测试作品','普通版视频待本人审核'),hash='a'.repeat(64);
 w.production_detail={...productionDetail(w.id),preview:{status:'known',stage:'normal_review',projection_state:'projected',owner_decision:'approve',decided_at:stamp,artifact_sha256:hash},deliverables:{status:'known',items:[{kind:'video_draft',state:'verified',bound_revision:null,sha256:hash}]}};s.production=[w];
 const result=answer(s,'关联测试作品进度').text;assert.match(result,/预览阶段：普通版预览/);assert.match(result,/有预览片记录·版本待核（与预览审核记录指向同一文件）/);assert.match(result,/成片产物：未提供成片/);assert.doesNotMatch(result,/本版有预览片|正式成片已完成/);
});

test('keywords inside an exact work title do not override the question intent',()=>{
 const s=fixture(),title='AI发布和包装预览功能实测',w=production('keywords',title,'口播稿已批准');w.production_detail=productionDetail(w.id);s.production=[w];
 const general=answer(s,title+'进度');assert.equal(general.kind,'matches');assert.match(general.text,/选题制作：口播稿已批准/);assert.match(general.text,/预览决定：本人通过/);assert.match(general.text,/包装终审：缺 1 项/);assert.match(general.text,/成片产物：有成片记录/);
 const specific=answer(s,title+'的包装缺项');assert.match(specific.text,/包装缺项：宣发材料/);assert.doesNotMatch(specific.text,/预览决定：本人通过/);
});

test('executor lease and active production facts count as running in Fann answers',()=>{
 const s=fixture(),running=production('active','执行中的作品','执行器已领单 · 租约有效');
 running.production_workspace.execution_condition='running';running.stages.production=phase('in_progress',true);
 s.production=[running];
 const overview=answer(s,'工作进度总览');assert.match(overview.text,/正在执行 1/);assert.match(overview.text,/阶段待核 0/);
 const fact=answer(s,'执行中的作品进度').rows[0].facts.production;assert.equal(fact.visual,'running');assert.equal(fact.label,'执行器已领单 · 租约有效');
 running.production_workspace.label='成片待本人审核';assert.equal(answer(s,'有哪些待本人审核').matched_count,1);
 running.production_workspace.label='执行器已领单 · 租约有效';running.production_workspace.execution_condition='waiting_executor';assert.equal(answer(s,'执行中的作品进度').rows[0].facts.production.visual,'unknown');
});

test('named production progress reports the actual review nodes and separate executor receipt',()=>{
 const s=fixture(),w=production('nodes','当前制作作品','来源待本人审核');
 w.production_detail={...productionDetail(w.id),nodes_status:'known',nodes:[{node:'source',state:'awaiting_owner',updated_at:stamp},{node:'script',state:'awaiting_owner',updated_at:stamp},{node:'video',state:'not_started'}],execution:{status:'known',active:false,events:[{phase:'script_shotlist',status:'done',received_at:stamp}]}};
 s.production=[w];const result=answer(s,'当前制作作品进度');
 assert.match(result.text,/来源核验 待本人审核、口播稿 待本人审核/);
 assert.match(result.text,/最近执行器回执：稿件与分镜 已完成/);
 assert.doesNotMatch(result.text,/视频 已完成/);
});

test('Fann reports an existing draft separately without treating it as a current final video',()=>{
 const s=fixture(),w=production('draft-case','测试作品甲','口播稿已批准');
 w.production_detail={...productionDetail(w.id),deliverables:{status:'known',items:[{kind:'video_draft',state:'verified',bound_revision:null}]}};s.production=[w];
 const response=answer(s,'测试作品甲进度').text;
 assert.match(response,/预览片记录：有预览片记录·版本待核/);assert.match(response,/成片产物：未提供成片/);
 assert.doesNotMatch(response,/本版有预览片|正式成片已完成/);
});

test('same-ID pipeline traversals never overwrite authoritative production labels, membership or task links',()=>{
 const s=fixture();s.works=[work('same','旧标题',{production:phase('awaiting_owner',true)})];s.production=[production('same','当前作品','口播稿已批准')];
 const r=answer(s,'当前作品进度');
 assert.equal(r.kind,'matches');assert.equal(r.rows.length,1);assert.match(r.text,/口播稿已批准/);assert.doesNotMatch(r.text,/待本人|旧标题/);assert.equal(r.rows[0].facts.production.state,'waiting');
 assert.equal(r.links.find(l=>l.stage==='production').url,'https://topicv.replit.app/production?job=same');
 const v=Assistant.project(s,{now});assert.equal(v.attention.length,1);assert.equal(v.attention[0].fact.manual_required,false);
});

test('search finds an alternate pipeline title only for the same work identity',()=>{
 const s=fixture(),w=work('same','实测腾讯Hy4：WorkBuddy',{production:phase('done',false)});s.works=[w,work('other','完全不同作品')];s.production=[production('same','腾讯混元模型开源','口播稿已批准')];
 const r=answer(s,'腾讯Hy4进度');assert.equal(r.kind,'matches');assert.equal(r.rows[0].id,'same');assert.equal(r.rows[0].title,'腾讯混元模型开源');assert.match(r.cards[0].detail,/来源关联名称：实测腾讯Hy4：WorkBuddy/);assert.ok(r.links.some(x=>x.url==='https://topicv.replit.app/production?job=same'));assert.ok(!r.rows.some(x=>x.id==='other'));
});

test('301 pending topic candidates are not 301 manual reviews or current task attention items',()=>{
 const s=fixture();s.topics=Array.from({length:301},(_,n)=>topic('t_'+n,'选题'+n));
 const overview=answer(s,'工作进度总览'),pending=answer(s,'有哪些待处理');
 assert.match(overview.text,/选题池：301 条，未关联待选 301/);assert.match(overview.text,/待本人 0/);assert.equal(pending.matched_count,0);assert.match(pending.text,/未关联待选选题不计入人工审核/);
});

test('everyday problem questions identify current failures and provide the matching task link',()=>{
 const s=fixture(),issue=production('broken','故障制作任务','视频生成失败'),healthy=production('healthy','正常制作任务','正在制作'),oldIssue=production('old','历史失败任务','视频生成失败','completed');
 s.production=[issue,healthy,oldIssue];
 for(const q of ['哪里出问题了','哪些视频有问题','制作环节出错了','制作有哪些错误','哪里有故障']){
  const r=answer(s,q);assert.equal(r.kind,'exceptions',q);assert.deepEqual(r.rows.map(x=>x.id),['broken'],q);
  assert.ok(r.links.some(x=>x.url==='https://topicv.replit.app/production?job=broken'),q);assert.doesNotMatch(r.text,/历史失败任务/,q);
 }
 s.production_status='unavailable';assert.match(answer(s,'制作环节出错了').text,/选题制作数据不可用/);
 const named=fixture();named.production=[production('title','哪里出问题了','口播稿已批准')];assert.equal(answer(named,'哪里出问题了').kind,'matches');
});

test('recent topics follow collection and publication time and keep source links',()=>{
 const s=fixture();s.topics=[topic('old','旧选题',{collected_at:'2026-01-01T00:00:00Z'}),topic('new-a','新选题 A',{collected_at:'2026-02-01T00:00:00Z',published_at:'2026-01-01T00:00:00Z'}),topic('new-b','新选题 B',{collected_at:'2026-02-01T00:00:00Z',published_at:'2026-01-15T00:00:00Z'}),topic('unknown','缺时间'),topic('linked','已关联',{production_jobs:[{job_id:'job1',topic_id:'linked'}]})];
 const r=answer(s,'最近有哪些选题');assert.equal(r.kind,'recent_topics');assert.deepEqual(r.rows.map(x=>x.id),['new-b','new-a','old','unknown']);assert.ok(r.links.some(x=>x.url==='https://topicv.replit.app/?topic=new-b'));assert.match(r.text,/按采集时间/);assert.match(r.text,/采集：2026-02-01 08:00 北京时间 · 原文发布：2026-01-15 08:00 北京时间/);assert.match(r.text,/采集：未知 · 原文发布：未知/);
 s.topics_status='unavailable';const unavailable=answer(s,'最新选题');assert.match(unavailable.text,/选题池数据当前不可用/);
});

test('current production list uses workbench membership without claiming active execution',()=>{
 const s=fixture();s.production=[production('active','当前任务','口播稿已批准'),production('done','旧任务','交付完成','completed')];
 for(const q of ['现在有哪些视频在制作','哪些视频正在制作','制作中的任务有哪些']){const r=answer(s,q);assert.equal(r.kind,'current_production',q);assert.deepEqual(r.rows.map(x=>x.id),['active']);assert.match(r.text,/列入制作不等于执行器正在运行/);assert.ok(r.links.some(x=>x.url==='https://topicv.replit.app/production?job=active'))}
 s.production_status='unavailable';assert.match(answer(s,'哪些视频正在制作').text,/制作工作台当前不可用/);
 const named=fixture();named.production=[production('named','哪些视频正在制作','待本人审核')];assert.equal(answer(named,'哪些视频正在制作').kind,'matches');
});

test('Fann reports current workbench progress and owner review without promoting unbound execution',()=>{
 const s=fixture(),w=production('new-progress','最新进度作品','口播稿已批准');w.production_workspace.progress={preview:{state:'approved_pending',label:'预览已通过，待接续'},owner_review:{state:'awaiting_owner_review',label:'成片待本人审核'},execution:{state:'running',binding_state:'unverified',label:'旧版执行中'},clone:{state:'current',binding_state:'current',label:'等待同步成片',waiting_label:'已等待 2 小时'}};s.production=[w];
 const r=answer(s,'最新进度作品进度');assert.match(r.text,/口播稿已批准/);assert.match(r.text,/预览已通过，待接续/);assert.match(r.text,/成片待本人审核/);assert.match(r.text,/等待同步成片（已等待 2 小时）/);assert.doesNotMatch(r.text,/旧版执行中/);assert.equal(answer(s,'有哪些待本人审核').matched_count,1);
 w.production_workspace.progress.owner_review={state:'revision_requested',label:'本人要求修改'};w.production_workspace.execution_condition='running';w.stages.production=phase('in_progress',true);const revised=answer(s,'最新进度作品进度').rows[0].facts.production;assert.equal(revised.state,'rework');assert.equal(revised.manual_required,true);
 s.production_status='unavailable';assert.doesNotMatch(answer(s,'最新进度作品进度').text,/预览已通过，待接续/);
});

test('preview pending queries filter current source state and disclose unknowns',()=>{
 const s=fixture(),a=production('pending','需要接续作品','口播稿已批准'),b=production('linked','已经接续作品','口播稿已批准'),c=production('missing','信息缺失作品','口播稿已批准'),d=production('old','历史接续作品','交付完成','completed');
 a.production_workspace.progress={preview:{state:'approved_pending',label:'预览已通过，待接续'}};b.production_workspace.progress={preview:{state:'approved_linked',label:'预览已通过，正式节点已接续'}};d.production_workspace.progress={preview:{state:'approved_pending',label:'预览已通过，待接续'}};s.production=[a,b,c,d];
 const r=answer(s,'有哪些预览待接续');assert.equal(r.kind,'preview_pending');assert.equal(r.matched_count,1);assert.equal(r.rows[0].id,'pending');assert.match(r.text,/另有 1 条当前制作的预览进度未知/);assert.ok(r.links.some(x=>x.url==='https://topicv.replit.app/production?job=pending'));
 assert.equal(answer(s,'需要接续作品预览待接续').kind,'matches');s.production_status='unavailable';assert.match(answer(s,'哪些预览等待接续').text,/无法确认/);
});

test('linked topic uses newer same-job workbench progress and does not overwrite newer topic data',()=>{
 const s=fixture(),j=production('j1','对应作品','口播稿已批准');j.production_workspace.progress={preview:{state:'approved_pending',label:'预览已通过，待接续'}};s.production=[j];s.topics=[topic('t1','关联选题',{production_jobs:[{job_id:'j1',topic_id:'t1',label:'待领取'}]})];
 s.topics_observed_at=new Date(now-5000).toISOString();assert.match(Assistant.project(s,{now}).topics[0].facts.topics.label,/预览已通过，待接续/);
 s.topics_observed_at=stamp;s.production_observed_at=new Date(now-5000).toISOString();const label=Assistant.project(s,{now}).topics[0].facts.topics.label;assert.match(label,/待领取/);assert.doesNotMatch(label,/预览已通过/);
});

test('partially known topic associations remain visibly unconfirmed in summaries and named answers',()=>{
 const s=fixture();s.topics=[topic('free','尚未关联'),topic('linked','关联完整',{production_jobs:[{job_id:'j1',topic_id:'linked',label:'口播稿已批准'}]}),topic('partial','部分关联',{production_jobs_status:'unknown',production_jobs:[{job_id:'j2',topic_id:'partial',label:'待本人审核'}]})];
 const overview=answer(s,'选题采集进度');assert.match(overview.text,/未关联待选 1，已关联制作 1，关联待核 1/);
 const named=answer(s,'选题部分关联');assert.match(named.text,/待本人审核/);assert.match(named.text,/关联尚未完整核实/);
});

test('completed workbench membership wins over an old in-progress production stage',()=>{
 const s=fixture();s.works=[work('done','Fable',{production:phase('in_progress',true)})];s.production=[production('done','Fable','交付完成，待发布','completed')];
 const r=answer(s,'Fable进度');assert.equal(r.rows[0].facts.production.activity,false);assert.equal(r.rows[0].facts.production.state,'done');assert.match(r.text,/交付完成，待发布/);
 assert.equal(answer(s,'制作有哪些待处理').matched_count,0);assert.match(answer(s,'制作进度总览').text,/当前制作 0 条/);
});

test('a newer published record labels older completed workbench text as an earlier record',()=>{
 const s=fixture(),w=work('dated','时间对照作品',{publish:phase('done',false,stamp)});s.works=[w];const p=production('dated','时间对照作品','交付完成，待发布','completed');p.production_workspace.updated_at='2026-11-10T05:00:00Z';s.production=[p];
 const r=answer(s,'时间对照作品进度');assert.match(r.text,/工作台早期记录：交付完成，待发布/);assert.match(r.text,/平台发布：站内发布完成/);assert.equal(r.rows[0].facts.production.label,'交付完成，待发布');
 p.production_workspace.updated_at=stamp;assert.doesNotMatch(answer(s,'时间对照作品进度').text,/工作台早期记录/);
});

test('asking for owner review does not include an approved script waiting for executor pickup',()=>{
 const s=fixture();s.production=[production('waiting','等执行器','口播稿已批准'),production('review','等本人','普通版视频待本人审核'),production('unknown','阶段不明','新增阶段代号')];
 const r=answer(s,'有哪些待本人审核');assert.equal(r.matched_count,1);assert.equal(r.rows[0].id,'review');assert.match(r.text,/1 条当前制作的阶段待核/);assert.equal(answer(s,'有哪些待处理').matched_count,2);
});

test('linked topics use exact production IDs to retain the authoritative workbench stage',()=>{
 const s=fixture();s.production=[production('job_a','同名作品','普通版视频待本人审核')];s.topics=[topic('topic_a','同名作品',{production_jobs:[{job_id:'job_a',topic_id:'topic_a',label:'旧稿件已批准'}]})];
 const r=answer(s,'选题同名作品');assert.match(r.text,/普通版视频待本人审核/);assert.doesNotMatch(r.text,/旧稿件已批准/);
 assert.equal(r.rows[0].kind,'topic');assert.equal(r.links[0].url,'https://topicv.replit.app/?topic=topic_a');
});

test('sampling due and current failure follow explicit task flags independently of historical stage state',()=>{
 const s=fixture();s.works=[sampling(work('history','历史采样'),[task('old_failed','failed')]),sampling(work('due','到期作品'),[task('due_task','pending',{is_current_work:true,is_due:true})],'waiting'),sampling(work('bad','当前采样失败'),[task('bad_task','failed',{is_current_work:true})])];
 const v=Assistant.project(s,{now});assert.equal(v.sampling.current_failed,1);assert.equal(v.sampling.historical_failed,1);assert.equal(v.sampling.due,1);
 const errors=answer(s,'采样有哪些异常'),pending=answer(s,'采样有哪些待处理');assert.equal(errors.matched_count,1);assert.match(errors.text,/当前采样失败/);assert.doesNotMatch(errors.rows.map(x=>x.title).join(' '),/历史采样/);assert.equal(pending.matched_count,1);assert.match(pending.text,/到期作品/);
});

test('Meta queries retain the current native badge and sampling collection queries select analysis',()=>{
 const s=fixture();s.works=[work('meta','Meta Muse',{production:phase('awaiting_owner',true)})];s.production=[production('meta','Meta Muse','口播稿已批准')];s.topics=[topic('t_meta','Meta Muse')];
 const r=answer(s,'查一下Meta的进度');assert.equal(r.kind,'matches');assert.match(r.text,/口播稿已批准/);assert.equal(r.rows.find(x=>x.kind==='work').facts.production.manual_required,false);
 const collection=answer(s,'采集进度');assert.match(collection.text,/采样任务/);assert.doesNotMatch(collection.text,/选题池：1 条/);
 const source=answer(s,'选题采集进度');assert.match(source.text,/选题池：1 条/);
});

test('real Meta-shaped source data prioritizes current production and folds only its ID-linked topic',()=>{
 for(const badge of ['口播稿已批准','换声成片待本人审核']){
  const s=fixture(),title='Meta 旗下 AI 助手 Muse 登陆苹果 Apple Watch';
  s.topics=[topic('meta_age','Meta 将推广 AI 年龄估算技术'),topic('muse_topic',title,{production_jobs:[{job_id:'muse_job',topic_id:'muse_topic',workspace_section:'in_progress',workspace_sections:['in_progress'],label:'旧稿件状态',production_url:'https://topicv.replit.app/production?job=muse_job'}]}),topic('meta_open','Meta Muse Spark Open 模型开放')];
  s.works=[{id:'muse_job',title,updated_at:stamp,stages:{production:phase('awaiting_owner',true),archive:phase('unknown',false,null),publish:phase('unknown',false,null),analysis:phase('unknown',false,null)},analysis:{kind:'publication_sampling',source_state:'not_applicable',source_reason:'nothing_published_yet',collection_tasks_status:'known',collection_tasks:[]}}];
  s.production=[{...production('muse_job',title,badge),production_workspace:{section:'in_progress',sections:['in_progress'],label:badge,status:'approved',status_label:'已批准',current_stage:'production',updated_at:stamp}}];
  const r=answer(s,'Meta进度');
  assert.equal(r.source_matched_count,4);assert.equal(r.matched_count,3);assert.equal(r.rows[0].id,'muse_job');assert.equal(r.rows[0].facts.production.label,badge);assert.equal(r.rows[0].related_topics[0].id,'muse_topic');
  assert.deepEqual(r.rows.slice(1).map(x=>x.id),['meta_age','meta_open']);assert.equal(r.text.split('《'+title+'》').length-1,1);
  assert.match(r.text,/视频归仓、平台发布状态未知/);assert.equal(r.rows[0].facts.archive.updated_at,null);assert.match(r.text,/来源显示暂无已发布记录，暂无适用采样/);
  assert.ok(r.links.some(x=>x.url==='https://topicv.replit.app/production?job=muse_job'));assert.ok(r.links.some(x=>x.url==='https://topicv.replit.app/?topic=muse_topic'&&x.related_work_id==='muse_job'));
  const one=Assistant.answer(s,'Meta进度',{now,limit:1});assert.equal(one.rows[0].id,'muse_job');assert.ok(one.links.some(x=>x.work_id==='muse_topic'));
 }
});

test('name queries put current work before other work and never deduplicate an unrelated same-title topic',()=>{
 const s=fixture();s.topics=[topic('same_title','Meta Muse')];s.works=[work('old','Meta old'),work('current','Meta Muse')];s.production=[production('current','Meta Muse','口播稿已批准'),production('old','Meta old','交付完成，待发布','completed')];
 const r=answer(s,'Meta进度');assert.deepEqual(r.rows.map(x=>x.id),['current','old','same_title']);assert.equal(r.rows[0].related_topics.length,0);assert.equal(r.matched_count,3);
});

test('space-separated name keywords all match literally even when the title separates them',()=>{
 const s=fixture(),title='Meta 旗下 AI 助手 Muse 登陆苹果 Apple Watch';
 s.production=[production('wanted',title,'口播稿已批准'),production('meta_only','Meta 将推广年龄估算','正在制作'),production('muse_only','Muse 新功能介绍','正在制作'),production('apple_only','Apple 发布桌面产品','正在制作'),production('watch_only','智能 Watch 应用体验','正在制作'),production('short_meta','Meta','正在制作'),production('short_watch','Watch','正在制作')];
 for(const q of ['Meta Muse进度','查一下 Meta Muse 的制作进度','APPLE Watch进度']){
  const r=answer(s,q);assert.equal(r.kind,'matches');assert.equal(r.matched_count,1);assert.equal(r.rows[0].id,'wanted');
 }
 assert.equal(answer(s,'Meta 不存在进度').kind,'no_match');
 assert.equal(answer(s,'旗下AI助手进度').rows[0].id,'wanted');
 assert.equal(answer(s,title+'进度').rows[0].id,'wanted');
});

test('a future sampling plan is not a due task that needs handling now',()=>{
 const s=fixture();s.works=[sampling(work('future','未来采样'),[task('future_task','pending',{is_current_work:true,is_due:false})],'waiting',true)];
 assert.equal(answer(s,'采样有哪些待处理').matched_count,0);assert.equal(Assistant.project(s,{now}).sampling.pending,1);assert.equal(Assistant.project(s,{now}).sampling.due,0);
});

test('unknown task sets, activity flags and due flags never become a clean bill of health',()=>{
 const s=fixture();s.works=[sampling(work('u','活动未知'),[task('unknown','pending',{is_current_work:null,is_due:true}),task('due_unknown','pending',{is_current_work:true,is_due:null})],'waiting',true),{...work('missing','任务详情未知'),analysis:{kind:'publication_sampling',collection_tasks_status:'unknown'}}];
 const r=answer(s,'采样进度总览');assert.match(r.text,/已知采样任务/);assert.match(r.text,/任务详情未知/);assert.match(r.text,/活动待核 1 项/);assert.match(r.text,/到期待核 1 项/);
 assert.equal(Assistant.project(s,{now}).sampling.due,0);
 assert.match(answer(s,'采样有哪些异常').text,/不能据此确认这些任务无需处理/);
});

test('identical topic titles remain independent source identities with their own links',()=>{
 const s=fixture();s.topics=[topic('topic_1','相同标题'),topic('topic_2','相同标题')];
 const r=answer(s,'相同标题');assert.equal(r.matched_count,2);assert.deepEqual(r.rows.map(x=>x.id),['topic_1','topic_2']);assert.deepEqual(r.links.map(x=>x.url),['https://topicv.replit.app/?topic=topic_1','https://topicv.replit.app/?topic=topic_2']);
});

test('missing, expired and independently failed feeds report unknown instead of falling back to old production',()=>{
 const s=fixture();s.observed_at=old;s.topics_observed_at=old;s.production_observed_at=old;s.works=[work('old','旧工作')];s.production=[production('old','旧工作','正在制作')];
 assert.equal(answer(s,'工作进度总览').kind,'unavailable');
 s.observed_at=stamp;s.production_status='unavailable';const r=answer(s,'制作进度总览');assert.match(r.text,/选题制作：数据暂不可用，当前数量未知/);assert.doesNotMatch(r.text,/正在执行 1/);
 const miss=answer(s,'查一下不存在的作品');assert.equal(miss.kind,'no_match');assert.match(miss.text,/部分来源不可用/);
});

test('source read times and unknown stage event times remain available in answer evidence',()=>{
 const s=fixture();s.production=[production('x','无更新时间','无法识别的新状态')];s.production[0].production_workspace.updated_at=null;
 const r=answer(s,'无更新时间');assert.equal(r.feed_times.production,stamp);assert.equal(r.rows[0].facts.production.updated_at,null);assert.match(r.text,/来源更新时间未知/);assert.equal(r.rows[0].facts.production.visual,'unknown');
});

test('analysis links are exact source-supplied platform destinations without choosing or inventing one',()=>{
 const s=fixture();const w=sampling(work('a','多平台采样'),[],'done');w.analysis_links=[{platform:'douyin',publication_task_id:'pt_1',url:'https://topicv.replit.app/data/legacy?video_id=data_1'},{platform:'bilibili',publication_task_id:'pt_2',url:'https://topicv.replit.app/data/legacy?video_id=data_2'}];s.works=[w];
 const r=answer(s,'多平台采样');assert.equal(r.links.filter(x=>x.stage==='analysis').length,2);assert.deepEqual(r.links.filter(x=>x.stage==='analysis').map(x=>x.platform),['douyin','bilibili']);
 w.analysis_links.push({platform:'kuaishou',publication_task_id:'pt_3',url:'https://evil.example/data/legacy?video_id=data_3'});w.stage_urls={production:'https://topicv.replit.app/production?job=other'};assert.equal(answer(s,'多平台采样').links.length,2);
 w.analysis_links=[];delete w.stage_urls;assert.equal(answer(s,'多平台采样').links.length,0);
});

test('browser UMD loads with the same pure-state dependencies',()=>{
 const context={StudioFeedState:require('../dist/feed-state.js'),StudioPipelineState:require('../dist/pipeline-state.js'),StudioSamplingState:require('../dist/sampling-state.js'),StudioPublicationState:require('../dist/publication-state.js'),Intl,Date,Map,Set,URL};vm.createContext(context);vm.runInContext(fs.readFileSync(require.resolve('../dist/studio-assistant.js'),'utf8'),context);
 assert.equal(typeof context.StudioAssistant.answer,'function');assert.match(context.StudioAssistant.reply(fixture(),'工作进度总览',{now}),/真实只读快照/);
});


test('named preview packaging and final-artifact questions use independent source facts',()=>{
 const s=fixture(),w=production('detail','Meta Muse','成片包装待本人审核');w.production_detail=productionDetail('detail');s.production=[w];s.works=[work('detail','Meta Muse')];
 const preview=answer(s,'Meta Muse预览通过了吗');assert.equal(preview.kind,'matches');assert.match(preview.text,/预览决定：本人通过/);assert.match(preview.text,/预览决定不代表正式成片或包装终审通过/);assert.doesNotMatch(preview.text,/包装终审：本人通过/);
 const packaging=answer(s,'Meta Muse包装缺什么');assert.equal(packaging.kind,'matches');assert.match(packaging.text,/包装终审：缺 1 项/);assert.match(packaging.text,/宣发材料/);
 const formal=answer(s,'Meta Muse成片通过了吗');assert.match(formal.text,/成片产物：有成片记录/);assert.match(formal.text,/产物存在记录不等同正式视频节点已批准/);
});

test('packaging gap queries do not turn an unavailable source or unknown details into zero missing work',()=>{
 const s=fixture();s.production_status='unavailable';assert.match(answer(s,'有哪些包装缺项').text,/包装缺项数量未知/);
 s.production_status='ok';const w=production('unknown-detail','未知明细任务','口播稿已批准');s.production=[w];s.works=[work('unknown-detail','未知明细任务')];
 const unknown=answer(s,'有哪些包装缺项');assert.match(unknown.text,/尚未取得可确认的包装缺项明细/);assert.doesNotMatch(unknown.text,/0 项|没有包装缺项/);
 w.production_detail=productionDetail('unknown-detail');const gaps=answer(s,'有哪些包装缺项');assert.equal(gaps.kind,'packaging_gaps');assert.match(gaps.text,/宣发材料/);assert.equal(gaps.matched_count,1);
});

test('exception queries report a current failed platform even when aggregate publication still says completed',()=>{
 const s=fixture(),w=work('pub_failed','发布测试作品',{publish:phase('done',true)});w.publish={platforms:[{name:'douyin',status:'unknown',reported_status:'failed',evidence_level:'executor_reported',conflict:true},{name:'bilibili',status:'unknown',reported_status:'published',evidence_level:'executor_reported'}]};s.works=[w];
 const r=answer(s,'发布有哪些异常');assert.equal(r.matched_count,1);assert.equal(r.rows[0].facts.publish.state,'done');assert.equal(r.rows[0].facts.publish.visual,'blocked');assert.match(r.text,/当前平台异常：抖音/);assert.match(r.text,/站内发布完成/);
 w.stages.publish.active=false;assert.equal(answer(s,'发布有哪些异常').matched_count,0);
 w.stages.publish.active=null;assert.equal(answer(s,'发布有哪些异常').matched_count,0);
});

test('production exception answers preserve the workbench label and explain only confirmed current preview or package rejection',()=>{
 for(const branch of ['preview','packaging']){
  const s=fixture(),w=production('current_error','制作测试作品','口播稿已批准');w.production_detail=productionDetail(w.id);w.production_detail.packaging={status:'known',state:'approved',owner_decision:'approve',version_relation:'current_package',missing_kinds_status:'known',missing_kinds:[]};
  if(branch==='preview')w.production_detail.preview.owner_decision='reject';else Object.assign(w.production_detail.packaging,{state:'rejected',owner_decision:'reject'});
  s.production=[w];const r=answer(s,'制作有哪些异常');assert.equal(r.matched_count,1);assert.equal(r.rows[0].facts.production.state,'waiting');assert.equal(r.rows[0].facts.production.label,'口播稿已批准');assert.match(r.text,branch==='preview'?/当前预览已被本人退回/:/当前包装需要返工/);assert.equal(r.links[0].url,'https://topicv.replit.app/production?job=current_error');
  w.production_workspace.section='completed';w.production_workspace.sections=['completed'];assert.equal(answer(s,'制作有哪些异常').matched_count,0);
 }
});

test('old unknown-version and stale detail rejections are not described as current production exceptions',()=>{
 for(const relation of ['different_package','unknown']){const s=fixture(),w=production('old_pack','包装测试作品','口播稿已批准');w.production_detail=productionDetail(w.id);Object.assign(w.production_detail.packaging,{state:'rejected',owner_decision:'reject',version_relation:relation});s.production=[w];assert.equal(answer(s,'制作有哪些异常').matched_count,0)}
 const s=fixture(),w=production('old_preview','预览测试作品','口播稿已批准');w.production_detail=productionDetail(w.id);w.production_detail.preview.owner_decision='reject';w.production_detail.observed_at=old;s.production=[w];assert.equal(answer(s,'制作有哪些异常').matched_count,0);
});

test('browser assistant and screens share the attention module and classify a failed platform identically',()=>{
 const context={Intl,Date,Map,Set,URL};vm.createContext(context);
 for(const name of ['pipeline-state','sampling-state','production-detail','work-attention','publication-state','feed-state','studio-assistant'])vm.runInContext(fs.readFileSync(require.resolve('../dist/'+name+'.js'),'utf8'),context);
 const s=fixture(),w=work('shared','共享异常作品',{publish:phase('done',true)});w.publish={platforms:[{name:'douyin',status:'unknown',reported_status:'failed',conflict:true}]};s.works=[w];
 const attention=context.StudioWorkAttention.project(w,'publish',{activity:true,observed_at:stamp,now}),fact=context.StudioAssistant.project(s,{now}).works[0].facts.publish;
 assert.equal(attention.reason,fact.attention.reason);assert.equal(fact.visual,attention.visual);assert.equal(fact.publication.records[0].state,'failed');assert.equal(fact.publication.summary.failed_or_blocked,1);assert.equal(context.StudioAssistant.answer(s,'发布有哪些异常',{now}).matched_count,1);
});

