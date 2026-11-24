'use strict';
const {chromium}=require('playwright'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),Assistant=require('../../dist/studio-assistant.js'),Filters=require('../../dist/workflow-filters.js');
(async()=>{
 const visualOnly=process.argv.includes('--visual-only'),base='http://127.0.0.1:18810/',browser=await chromium.launch(),report={errors:[],visual_only:visualOnly};
 try{
  const p=await browser.newPage({viewport:{width:1600,height:1100}});p.on('pageerror',e=>report.errors.push(e.message));await p.goto(base,{waitUntil:'domcontentloaded'});
  const ready=()=>p.waitForFunction(()=>document.querySelector('.app')?.dataset.sync==='ready',null,{timeout:45000});await ready();await p.locator('.screen-hit[data-stage=topics]').click();await ready();
  const read=p.waitForResponse(r=>r.url().endsWith('/api/studio/live'));await p.locator('.zone-plaque[data-stage=topics]').click();const data=await (await read).json();await ready();
  const facts=Assistant.project(data).topics.map(t=>t.facts.topics);report.observed_at=data.topics_observed_at;report.counts=Filters.counts('topics',facts);report.source_topic_images=data.topics.filter(t=>t.cover_url).length;
  const tag=key=>p.locator('.focus-status-filters [data-status-filter='+key+']');await tag('unlinked').click();assert.equal(await p.locator('.focus-grid .picture-item').count(),Math.min(24,report.counts.unlinked));assert.match(await tag('unlinked').innerText(),new RegExp(String(report.counts.unlinked)));await p.screenshot({path:path.join(__dirname,'actual-unlinked-topics.png')});
  await tag('linked').click();if(report.counts.linked>24)await p.locator('.focus-load').click();assert.equal(await p.locator('.focus-grid .picture-item').count(),report.counts.linked);
  report.covers=await p.locator('.focus-grid .picture-item').evaluateAll(nodes=>nodes.map(n=>({topic_id:n.dataset.workId,origin:n.dataset.coverOrigin||null,src:n.querySelector('img')?.getAttribute('src')||null})));
  for(const row of report.covers){const topic=data.topics.find(t=>t.id===row.topic_id);if(row.origin==='linked_video'){assert.ok(topic.production_jobs.some(j=>row.src.includes('/cover/'+j.job_id+'/cover_4x3/')));assert.ok(!topic.cover_url)}}
  report.linked_video_covers=report.covers.filter(r=>r.origin==='linked_video').length;assert.ok(report.linked_video_covers>0);
  await p.waitForFunction(()=>[...document.querySelectorAll('.focus-grid img')].every(i=>i.complete&&i.naturalWidth>0),null,{timeout:45000});await p.locator('.focus-screen').evaluate(e=>e.scrollTop=0);await p.screenshot({path:path.join(__dirname,'actual-linked-video-covers.png')});
  if(!visualOnly){
  await p.getByRole('button',{name:'询问 Fann 当前工作屏'}).click();const next=p.waitForResponse(r=>r.url().endsWith('/api/studio/assistant')&&r.request().method()==='POST',{timeout:80000}),start=Date.now();
  await p.getByLabel('输入工作或进度问题').fill('当前筛选共多少条选题？这些都是还没开始制作的新选题吗？请只解释这组选题的制作关联情况，不必逐条列出。');await p.locator('.fann-chat-form button').click();const response=await next,result=await response.json();
  report.answer={status:response.status(),request_id:result.request_id,elapsed_ms:Date.now()-start,text:result.text,view_context:result.view_context,refs:result.refs};assert.equal(response.status(),200);assert.equal(result.view_context.status_filter,'linked');
  const latest=Assistant.project(result.studio_snapshot).topics.filter(t=>Filters.matches('topics',t.facts.topics,'linked'));assert.equal(result.view_context.matched_count,latest.length);assert.match(result.text,new RegExp(String(latest.length)));assert.match(result.text,/关联|制作任务/);assert.doesNotMatch(result.text,/linked_job_ids|current_job_count|source_navigation/);
  await p.waitForFunction(()=>document.querySelector('.fann-chat-form')?.getAttribute('aria-busy')==='false');await p.screenshot({path:path.join(__dirname,'actual-topic-fann.png')});await p.locator('.fann-chat').screenshot({path:path.join(__dirname,'actual-answer.png')});await p.getByRole('button',{name:'关闭 Fann 对话'}).click();
  }
  await p.setViewportSize({width:390,height:844});await p.locator('.focus-screen').evaluate(e=>e.scrollTop=0);assert.equal(await p.locator('.focus-screen').evaluate(e=>e.scrollWidth>e.clientWidth),false);await p.screenshot({path:path.join(__dirname,'actual-linked-mobile.png')});
  for(const name of ['live-mode.js','workflow-filters.js','studio-assistant.js'])assert.equal(await (await p.request.get(base+name)).text(),fs.readFileSync(path.join(__dirname,'../../dist',name),'utf8'));
  assert.deepEqual(report.errors,[]);report.passed=true;report.completed_at=new Date().toISOString();console.log(JSON.stringify({passed:true,counts:report.counts,linked_video_covers:report.linked_video_covers,question_ms:report.answer?.elapsed_ms,request_id:report.answer?.request_id}));
 }finally{fs.writeFileSync(path.join(__dirname,visualOnly?'visual-report.json':'installed-report.json'),JSON.stringify(report,null,2));await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
