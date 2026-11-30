'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const supervision=require('../dist/candidates/daza-g/daza-supervision.js');
const perf=require('../dist/candidates/daza-g/daza-perf.js');
const motion=require('../dist/candidates/daza-g/daza-motion-controller.js');

const NOW=Date.parse('2026-11-27T02:00:00.000Z');
const FRESH=new Date(NOW-60*1000).toISOString();
const STALE=new Date(NOW-10*60*1000).toISOString();

function work(id,overrides={}){
 const base={
  id,title:'作品 '+id,updated_at:FRESH,
  stage_urls:{production:'https://topicv.replit.app/production?job='+id},
  stages:{production:{state:'waiting',active:true,updated_at:FRESH}},
  production_workspace:{section:'in_progress',sections:['in_progress'],label:'等待执行器领取',updated_at:FRESH,progress:{execution:{state:'waiting'}}},
 };
 return {...base,...overrides,production_workspace:{...base.production_workspace,...overrides.production_workspace},stage_urls:{...base.stage_urls,...overrides.stage_urls}};
}
function snapshot(production,extra={}){
 return {version:1,status:'ok',observed_at:FRESH,works:extra.works||[],topics_status:'ok',topics_observed_at:FRESH,topics:extra.topics||[],production_status:'ok',production_observed_at:FRESH,production,...extra};
}

test('supervision queue orders real items and names who handles them',()=>{
 const blocked=work('blocked',{title:'发布失败',production_workspace:{label:'平台发布失败',updated_at:new Date(NOW-3*60*60*1000).toISOString(),progress:{execution:{state:'failed'}}}});
 const owner=work('owner',{title:'成片待审',production_workspace:{label:'成片待本人审核',updated_at:new Date(NOW-20*60*1000).toISOString(),progress:{owner_review:{state:'awaiting_owner_review'}}}});
 const waiting=work('wait',{title:'等待领取',production_workspace:{label:'稿件已通过，等待执行器领取',updated_at:new Date(NOW-5*60*1000).toISOString(),progress:{execution:{state:'waiting'}}}});
 const running=work('run',{title:'正在制作',production_workspace:{label:'口播录制',updated_at:FRESH,progress:{execution:{state:'in_progress'}}}});
 const done=work('done',{production_workspace:{section:'completed',sections:['completed'],label:'交付完成',progress:{}}});
 const view=supervision.assess({mode:'live',snapshot:snapshot([running,done,waiting,owner,blocked]),dispatch:{code:'not_configured'},readAt:FRESH},NOW);
 assert.deepEqual(view.items.filter(item=>item.rank<=4).map(item=>item.id),['production:blocked','production:owner','production:wait']);
 const first=view.items[0];
 assert.equal(first.station,'选题制作');
 assert.equal(first.owner,'站主');
 assert.equal(first.role,'运营');
 assert.equal(first.evidenceAt,blocked.production_workspace.updated_at);
 assert.equal(first.readAt,FRESH);
 assert.equal(first.href,'https://topicv.replit.app/production?job=blocked');
 assert.equal(view.items.find(item=>item.id==='production:wait').owner,'执行（等待领取，不是正在执行）');
 assert.equal(view.items.some(item=>item.id==='production:run'||item.id==='production:done'),false);
 assert.equal(view.items.find(item=>item.id==='source:dispatch').statusLabel,'未接入');
 assert.equal(view.attention.itemId,'production:blocked');
 assert.equal(view.attention.stationId,'production');
});

test('production list total and current production stay side by side',()=>{
 const rows=[work('a'),work('b',{production_workspace:{section:'completed',sections:['completed'],label:'交付完成'}}),work('c')];
 const view=supervision.assess({mode:'live',snapshot:snapshot(rows),dispatch:{status:'ok',observed_at:FRESH,counts:{tasks:9}}},NOW);
 assert.equal(view.scopes.list.count,3);
 assert.equal(view.scopes.current.count,2);
 assert.match(view.scopes.current.definition,/in_progress/);
 assert.match(view.scopes.current.definition,/不表示执行器正在运行/);
 const asked=supervision.productionCountForQuestion('现在有多少个在制作？',view);
 assert.equal(asked.count,2);
 assert.notEqual(asked.count,view.scopes.list.count);
 assert.equal(supervision.productionCountForQuestion('制作列表一共多少条？',view).count,3);
 assert.equal(view.sources.find(item=>item.id==='create').label,'未接入');
 assert.equal(view.sources.find(item=>item.id==='create').count,null);
 assert.equal(view.sources.find(item=>item.id==='dispatch').label,'已接入');
});

test('failure, timeout, expiry and unknown are never shown as zero or demo',()=>{
 const expired=snapshot([work('a')],{production_observed_at:STALE});
 const stale=supervision.assess({mode:'live',snapshot:expired,dispatch:{httpStatus:403,code:'upstream_forbidden'}},NOW);
 assert.equal(stale.scopes.list.known,false);
 assert.equal(stale.scopes.list.count,null);
 assert.equal(stale.scopes.list.label,'已过期');
 assert.equal(stale.scopes.current.count,null);
 assert.equal(supervision.countLabel(stale.scopes.current),'已过期');
 assert.notEqual(supervision.countLabel(stale.scopes.current),'0');
 assert.equal(stale.mode,'live');
 assert.equal(stale.items.find(item=>item.id==='source:production').statusLabel,'已过期');
 assert.equal(stale.items.find(item=>item.id==='source:dispatch').statusLabel,'不可用');
 const denied=supervision.dispatchHealth({httpStatus:401,code:'upstream_unauthorized'},NOW);
 assert.equal(denied.count,null);
 assert.equal(denied.label,'不可用');
 const timeout=supervision.dispatchHealth({code:'upstream_timeout'},NOW);
 assert.equal(timeout.label,'超时');
 assert.equal(timeout.count,null);
 const missing=supervision.assess({mode:'live',snapshot:null,dispatch:{code:'not_configured'}},NOW);
 assert.equal(missing.scopes.current.label,'不可用');
 assert.equal(missing.dataModeLabel,'真实只读');
 const demo=supervision.assess({mode:'demo',snapshot:snapshot([work('a'),work('b')])},NOW);
 assert.equal(demo.dataModeLabel,'模拟演示 · 非真实数据');
 assert.equal(demo.scopes.current.count,null);
 assert.equal(demo.scopes.list.count,null);
 assert.equal(demo.attention,null);
 assert.equal(demo.items.length,0);
});

test('a confirmed empty current scope can be zero, and dwell is not a deadline',()=>{
 const view=supervision.assess({mode:'live',snapshot:snapshot([]),dispatch:{status:'unread'}},NOW);
 assert.equal(view.scopes.list.count,0);
 assert.equal(view.scopes.current.count,0);
 assert.equal(view.headline,'当前无待处理');
 assert.match(view.dwellNote,/不是截止日期/);
 const due=work('due',{production_workspace:{label:'采集',due_at:new Date(NOW-1000).toISOString(),progress:{}}});
 const ranked=supervision.assess({mode:'live',snapshot:snapshot([due,work('later')])},NOW);
 assert.equal(ranked.items.find(item=>item.id==='production:due').kind,'due');
 assert.equal(ranked.items.find(item=>item.id==='production:due').statusLabel,'已到点');
 const held=supervision.assess({mode:'live',snapshot:snapshot([
  work('short',{production_workspace:{label:'等待执行器',updated_at:new Date(NOW-60*1000).toISOString(),progress:{execution:{state:'waiting'}}}}),
  work('long',{production_workspace:{label:'等待执行器',updated_at:new Date(NOW-3*60*60*1000).toISOString(),progress:{execution:{state:'waiting'}}}}),
 ])},NOW);
 assert.equal(held.items.find(item=>item.id==='production:long').escalation,'longer');
 assert.equal(held.items.find(item=>item.id==='production:short').escalation,'none');
 assert.match(held.dwellNote,/不是截止日期/);
 const dueWork={id:'pipe-due',title:'发布排队',updated_at:FRESH,stages:{publish:{state:'waiting',active:true,updated_at:FRESH,due_at:new Date(NOW-1000).toISOString(),reason:'还在排队'}}};
 const pipeline=supervision.assess({mode:'live',snapshot:snapshot([],{works:[dueWork],pipeline_status:'ok',pipeline_observed_at:FRESH})},NOW);
 const dueRow=pipeline.items.find(item=>item.id==='pipeline:publish:pipe-due');
 assert.equal(dueRow.kind,'due');
 assert.equal(dueRow.rank,3);
 assert.equal(dueRow.statusLabel,'已到点');
 assert.equal(pipeline.attention,null);
 const laterWork={id:'pipe-later',title:'发布未到点',updated_at:FRESH,stages:{publish:{state:'waiting',active:true,updated_at:FRESH,due_at:new Date(NOW+60*60*1000).toISOString(),reason:'还在排队'}}};
 const waiting=supervision.assess({mode:'live',snapshot:snapshot([],{works:[laterWork],pipeline_status:'ok',pipeline_observed_at:FRESH})},NOW);
 assert.equal(waiting.items.find(item=>item.id==='pipeline:publish:pipe-later').statusLabel,'等待接续');
});

test('character pose follows real waiting, answers, and a single station',()=>{
 const controller=motion.createController({greetDuration:.2,contactPhases:[.21,.51]});
 let view=controller.step({dt:.05,conversation:true,waiting:true});
 assert.equal(view.pose,'think');
 assert.equal(view.gestureSource,'live');
 view=controller.step({dt:.05,conversation:true,waiting:false,answerSerial:1});
 assert.equal(view.pose,'explain');
 for(let i=0;i<80&&view.pose!=='breathe';i++)view=controller.step({dt:.05,conversation:true,waiting:false,answerSerial:1});
 assert.equal(view.pose,'breathe');
 const preview=motion.createController();
 view=preview.step({dt:.2,gesturePreview:'think',previewSerial:1});
 assert.equal(view.pose,'think');
 assert.equal(view.gestureSource,'preview');
 view=preview.step({dt:.2,gesturePreview:'think',previewSerial:1,waiting:true,conversation:true});
 assert.equal(view.gestureSource,'live');
 const idle=motion.createController();
 view=idle.step({dt:.2});
 assert.equal(view.pose,'breathe');
 assert.equal(view.mode==='walk',false);
 const pointed=motion.createController();
 view=pointed.step({dt:.2,attend:true});
 assert.equal(view.pose,'attend');
 assert.equal(view.gestureSource,'live');
 assert.equal(view.overlay.point,0);
 assert.ok(view.weights.idle>.5);
 view=pointed.step({dt:.2,attend:true,conversation:true,waiting:true});
 assert.equal(view.pose,'think');
 assert.equal(motion.isConfirmedAnswer('本次未能取得最新数据'),false);
 assert.equal(motion.isConfirmedAnswer('当前制作 2 条。'),true);
 const far=motion.poseAngles({nod:1,explain:1});
 assert.ok(far.headX>=.3);
 assert.ok(far.upperR>=.5);
});

test('hidden tabs slow polling and late generations are dropped',()=>{
 assert.deepEqual(supervision.pollPlan(false),{intervalMs:30000,animate:true});
 assert.deepEqual(supervision.pollPlan(true),{intervalMs:120000,animate:false});
 assert.equal(supervision.shouldApply(4,4),true);
 assert.equal(supervision.shouldApply(3,4),false);
 const instrument=perf.createInstrument(()=>1000);
 instrument.markFirstFrame();
 instrument.sampleFrame(0.02,{render:{calls:12,triangles:3400}});
 instrument.setVisibility(true);
 const report=instrument.report();
 assert.equal(report.macMiniMeasured,false);
 assert.equal(report.realBusiness,false);
 assert.match(report.label,/不是 M4 Mac mini/);
 assert.equal(report.hidden,true);
 assert.equal(report.animate,false);
 assert.equal(report.pollIntervalMs,120000);
 assert.equal(report.rendererCalls,12);
 const events=[];
 const canvas={listeners:{},addEventListener(type,fn){this.listeners[type]=fn;},removeEventListener(){}};
 perf.bindWebglLifecycle(canvas,{onLost(){events.push('lost');},onRestored(){events.push('restored');}});
 const lost={defaultPrevented:false,preventDefault(){this.defaultPrevented=true;}};
 canvas.listeners.webglcontextlost(lost);
 assert.equal(lost.defaultPrevented,true);
 canvas.listeners.webglcontextrestored();
 assert.deepEqual(events,['lost','restored']);
});

test('preview wires supervision without changing the official character files',()=>{
 const root=path.join(__dirname,'..');
 const preview=fs.readFileSync(path.join(root,'dist/candidates/daza-g/daza-3d.js'),'utf8');
 assert.match(preview,/webglcontextlost/);
 assert.match(preview,/preventDefault/);
 assert.match(preview,/webglcontextrestored/);
 assert.match(preview,/document\.hidden/);
 const server=fs.readFileSync(path.join(root,'studio-server.cjs'),'utf8');
 assert.match(server,/daza-supervision\.js/);
 const official=fs.readFileSync(path.join(root,'dist/index.html'),'utf8');
 assert.equal(official.includes('daza-supervision'),false);
 assert.equal(official.includes('data-candidate'),false);
 const template=fs.readFileSync(path.join(root,'dist/candidates/daza-g/daza-acceptance-template.md'),'utf8');
 assert.match(template,/尚未在 M4 Mac mini 完成验收/);
 assert.match(template,/实机结果/);
 assert.doesNotMatch(template,/fps\s*[:=]\s*\d+/i);
});
