'use strict';
const enterPanorama=require('./helpers/enter-panorama.cjs');
const {test,before,after}=require('node:test'),assert=require('node:assert/strict'),{chromium}=require('playwright'),{createStudioServer}=require('../studio-server.cjs'),listen=require('./helpers/listen-browser.cjs');
let browser,server,base,data,reads,seen;
function fixture(){
 const at=new Date().toISOString(),work=(id,stage,state,active=true)=>({id,title:'告警入口测试 '+id,updated_at:at,stages:{[stage]:{state,active,updated_at:at}},stage_urls:{[stage]:'https://topicv.replit.app/production?job='+id}});
 const error=work('error','production','failed'),owner=work('owner','production','awaiting_owner'),rework=work('rework','production','rework'),history=work('history','production','failed',false);
 for(const [w,label]of [[error,'视频制作失败'],[owner,'成片待本人审核'],[rework,'待接续'],[history,'交付完成']])w.production_workspace={section:w===history?'completed':'in_progress',sections:[w===history?'completed':'in_progress'],label,updated_at:at};rework.production_workspace.progress={owner_review:{state:'revision_requested',label:'稿件需要返工'}};
 const pub=work('pub-error','publish','failed'),old=work('pub-old','publish','failed',false),waiting=work('pub-waiting','publish','waiting');for(const w of [pub,old])w.publish={platforms:[{name:'douyin',status:'failed',reported_status:'failed'}]};
 const sample=(id,current,state,is_due=false)=>({...work(id,'analysis','partial',current),analysis:{kind:'publication_sampling',status:'partial',collection_tasks_status:'known',collection_tasks:[{id:id+'-task',platform:'bilibili',publication_task_id:id+'-pub',target_hours:24,state,is_current_work:current,is_due}]}});
 return {version:1,status:'ok',observed_at:at,works:[pub,old,waiting,sample('sample-fail',true,'failed'),sample('sample-old',false,'failed'),sample('sample-due',true,'pending',true)],production_status:'ok',production_observed_at:at,production:[error,owner,rework,history],topics_status:'ok',topics_observed_at:at,topics:[{id:'pending-topic',title:'普通待选题',topic_status:'pending',production_jobs_status:'known',production_jobs:[]}]};
}
before(async()=>{const provider=()=>{reads++;if(data instanceof Error)throw data;return data};provider.askAssistant=async input=>{seen=input;return {answer:'当前筛选的这一条制作任务报告异常。',refs:[{key:'work:error',stage:'production'}]}};server=createStudioServer({getSnapshot:provider});await listen(server);base='http://127.0.0.1:'+server.address().port;browser=await chromium.launch()});
after(async()=>{await browser?.close();if(server)await new Promise(r=>server.close(r))});
const badge=(p,stage,key)=>p.locator('.zone-attention[data-stage='+stage+'][data-filter='+key+']');
const mini=(p,stage)=>p.locator('.mini-attention[data-stage='+stage+']');
const ids=p=>p.locator('.focus-grid .picture-item').evaluateAll(ns=>ns.map(n=>n.dataset.workId));
async function ready(p){await p.waitForFunction(()=>document.querySelector('.app')?.dataset.sync==='ready');await enterPanorama(p)}
async function pageFor(t,room=false){data=fixture();reads=0;seen=null;const p=await browser.newPage({viewport:{width:1500,height:1000}});t.after(()=>p.close());await p.route('**/fann-3d.js',r=>r.abort());await p.goto(base);await ready(p);if(room){await p.locator('.screen-hit[data-stage=production]').click();await ready(p)}return p}
test('current issue badges share source filters and omit ordinary pending topics and historical failures',async t=>{
 const p=await pageFor(t,true);assert.equal(await mini(p,'topics').count(),0);for(const stage of ['production','publish','analysis']){assert.equal(await mini(p,stage).getAttribute('data-filter'),'blocked');assert.match(await mini(p,stage).getAttribute('aria-label'),/1 条/)}
 for(const [stage,key]of [['production','blocked'],['production','owner'],['production','rework'],['publish','blocked'],['publish','review'],['analysis','blocked'],['analysis','due']])assert.equal(await badge(p,stage,key).locator('b').innerText(),'1');assert.equal(await p.locator('.zone-attention').count(),7);
});
test('a panorama issue button opens its exact current range and Fann sees the same filter',async t=>{
 const p=await pageFor(t),before=reads;await mini(p,'production').click();await ready(p);assert.ok(reads>before);assert.deepEqual(await ids(p),['error']);assert.equal(await p.locator('[data-status-filter=blocked]').getAttribute('aria-pressed'),'true');assert.equal(await p.locator('[data-production-scope=current]').getAttribute('aria-pressed'),'true');await p.getByRole('button',{name:'询问 Fann 当前工作屏'}).click();await p.getByLabel('输入工作或进度问题').fill('这里是什么问题？');await p.locator('.fann-chat-form button').click();await p.waitForFunction(()=>document.querySelector('.fann-chat-form')?.getAttribute('aria-busy')==='false');assert.equal(seen.context.screen.status_filter,'blocked');assert.equal(seen.context.screen.matched_count,1);
});
test('an owner badge rereads source state and stays an empty current filter when the task completes before entry',async t=>{
 const p=await pageFor(t,true);data.production[1].production_workspace={section:'completed',sections:['completed'],label:'交付完成',updated_at:data.observed_at};await badge(p,'production','owner').click();await ready(p);assert.deepEqual(await ids(p),[]);assert.equal(await p.locator('[data-production-scope=current]').getAttribute('aria-pressed'),'true');assert.match(await p.locator('.focus-grid').innerText(),/没有“待本人”/);
});
test('unavailable sources remove their badges while independent sources retain current alerts',async t=>{
 const p=await pageFor(t,true);data.production_status='unavailable';await p.getByRole('button',{name:'刷新数据',exact:true}).evaluate(n=>n.click());await ready(p);assert.equal(await mini(p,'production').count(),0);assert.equal(await p.locator('.zone-attention[data-stage=production]').count(),0);assert.equal(await mini(p,'publish').count(),1);assert.equal(await badge(p,'analysis','due').count(),1);await p.getByRole('combobox',{name:'数据模式'}).selectOption('demo');assert.equal(await p.locator('.mini-attention,.zone-attention').count(),0);
});
test('keyboard entry returns focus to the stable panorama screen and room badge focus survives updates',async t=>{
 const p=await pageFor(t);await mini(p,'production').focus();await p.keyboard.press('Enter');await ready(p);assert.deepEqual(await ids(p),['error']);await p.getByRole('button',{name:'返回工作区',exact:true}).click();await ready(p);await badge(p,'production','owner').focus();await p.evaluate(()=>window.dispatchEvent(new Event('focus')));await ready(p);assert.equal(await p.evaluate(()=>document.activeElement?.dataset.filter),'owner');await p.locator('#sb-close').click();await ready(p);assert.equal(await p.evaluate(()=>document.activeElement?.dataset.stage),'production');assert.equal(await p.evaluate(()=>document.activeElement?.classList.contains('screen-hit')),true);
});
