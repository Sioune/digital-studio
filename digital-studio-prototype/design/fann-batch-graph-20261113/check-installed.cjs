'use strict';
const {chromium}=require('playwright'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),A=require('../../dist/studio-assistant.js'),F=require('../../dist/workflow-filters.js');
(async()=>{
 const browser=await chromium.launch(),base='http://127.0.0.1:18810/',report={errors:[],answers:[],reads:[]};
 try{
  const p=await browser.newPage({viewport:{width:1500,height:1000}});p.on('pageerror',e=>report.errors.push(e.message));
  const ready=()=>p.waitForFunction(()=>document.querySelector('.app')?.dataset.sync==='ready',null,{timeout:45000});
  await p.goto(base,{waitUntil:'domcontentloaded'});await ready();await p.locator('.fann-mini').click();
  async function ask(q){const pending=p.waitForResponse(r=>r.url()===base+'api/studio/assistant',{timeout:80000}),start=Date.now();await p.getByLabel('输入工作或进度问题').fill(q);await p.locator('.fann-chat-form button').click();const r=await pending,a=await r.json();await p.waitForFunction(()=>document.querySelector('.fann-chat-form')?.getAttribute('aria-busy')==='false');assert.equal(r.status(),200);report.answers.push({question:q,ms:Date.now()-start,request_id:a.request_id,text:a.text,query_context:a.query_context,view_context:a.view_context});return a}
  const first=await ask('列出已入仓的20部作品'),keys=first.refs.map(r=>r.key);assert.equal(keys.length,20);report.batch_keys=keys;
  const answer=await ask('这一批20部作品的发布状态如何？只统计这一批。');assert.equal(answer.query_context.kind,'batch');assert.deepEqual(answer.query_context.ordered_records.map(r=>r.key),keys);
  await p.locator('.fann-chat').screenshot({path:path.join(__dirname,'actual-batch-answer.png')});
  async function captureRead(action){const pending=p.waitForResponse(r=>r.url()===base+'api/studio/live',{timeout:45000});await action();const r=await pending,s=await r.json();assert.equal(r.status(),200);await ready();report.reads.push({pipeline:s.pipeline_observed_at||s.observed_at,topics:s.topics_observed_at,production:s.production_observed_at,works:s.works.length});return s}
  function expected(s,status='all'){const set=new Set(keys);return A.project(s).works.filter(r=>set.has(r.key)&&r.facts.publish&&F.matches('publish',r.facts.publish,status)).map(r=>r.id).sort()}
  const screenIds=()=>p.locator('.focus-grid .picture-item').evaluateAll(ns=>ns.map(n=>n.dataset.workId).sort());
  const fresh=await captureRead(()=>p.locator('.fann-batch-browse[data-stage=publish]').last().click());assert.deepEqual(await screenIds(),expected(fresh));assert.equal(await p.evaluate(()=>history.state.studio_view_v1.selection.kind),'batch');assert.match(await p.locator('.focus-sub').innerText(),/本批 20 条/);assert.doesNotMatch(await p.locator('.focus-location').innerText(),/读取变化/);
  report.batch_location=await p.locator('.focus-location').innerText();report.status_counts=F.counts('publish',A.project(fresh).works.filter(r=>keys.includes(r.key)&&r.facts.publish).map(r=>r.facts.publish));
  await p.locator('.focus-screen').screenshot({path:path.join(__dirname,'actual-batch-screen.png')});
  const filter=report.status_counts.unknown?'unknown':Object.keys(report.status_counts).find(k=>k!=='all'&&report.status_counts[k]>0)||'all';
  await p.locator('[data-status-filter='+filter+']').click();assert.deepEqual(await screenIds(),expected(fresh,filter));
  const reloaded=await captureRead(()=>p.reload({waitUntil:'domcontentloaded'}));assert.deepEqual(await screenIds(),expected(reloaded,filter));assert.deepEqual(await p.evaluate(()=>history.state.studio_view_v1.selection.keys),keys);report.filter=filter;
  await p.getByRole('button',{name:'查看此屏全部作品',exact:true}).click();await p.waitForFunction(()=>!history.state.studio_view_v1.selection);await ready();
  const returned=await captureRead(()=>p.goBack({waitUntil:'domcontentloaded'}));assert.deepEqual(await screenIds(),expected(returned,filter));assert.equal(await p.evaluate(()=>history.state.studio_view_v1.selection.kind),'batch');
  await p.getByRole('button',{name:'询问 Fann 当前工作屏'}).click();const here=await ask('这里当前显示的这批作品是什么范围？有多少条？请区分本批总数和当前筛选数量。');assert.equal(here.view_context.selection_kind,'batch');assert.equal(here.view_context.selected_keys.length,20);assert.equal(here.view_context.matched_count,expected(here.studio_snapshot,filter).length);assert.equal(here.view_context.selection_source_count,A.project(here.studio_snapshot).works.filter(r=>keys.includes(r.key)&&r.facts.publish).length);assert.match(here.view_context.label,/本批作品/);
  await p.locator('.fann-chat').screenshot({path:path.join(__dirname,'actual-screen-question.png')});assert.deepEqual(report.errors,[]);report.passed=true;console.log(JSON.stringify({passed:true,answers:report.answers.map(a=>({ms:a.ms,text:a.text,view_context:a.view_context})),counts:report.status_counts,reads:report.reads}));
 }finally{fs.writeFileSync(path.join(__dirname,'installed-report.json'),JSON.stringify(report,null,2));await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
