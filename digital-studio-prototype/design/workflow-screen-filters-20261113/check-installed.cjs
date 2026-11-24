'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),{chromium}=require('playwright');
const Assistant=require('../../dist/studio-assistant.js'),Filters=require('../../dist/workflow-filters.js');
(async()=>{
 const visualOnly=process.argv.includes('--visual-only'),base='http://127.0.0.1:18810/',browser=await chromium.launch(),report={errors:[],screens:[],visual_only:visualOnly};
 try{
  const p=await browser.newPage({viewport:{width:1600,height:1100}});p.on('pageerror',e=>report.errors.push(e.message));
  await p.goto(base,{waitUntil:'domcontentloaded'});await p.waitForFunction(()=>document.querySelector('.app')?.dataset.sync==='ready',null,{timeout:45000});
  for(const file of ['workflow-filters.js','live-mode.js'])assert.equal(await (await p.request.get(base+file)).text(),fs.readFileSync(path.join(__dirname,'../../dist',file),'utf8'));
  async function ready(){await p.waitForFunction(()=>document.querySelector('.app')?.dataset.sync==='ready',null,{timeout:45000})}
  async function open(stage){
   if(await p.locator('.focus-close').count()){await p.locator('.focus-close').click();await ready()}
   if(!await p.locator('.studio-board').evaluate(e=>e.classList.contains('open'))){await p.locator('.screen-hit[data-stage='+stage+']').click();await ready()}
   const next=p.waitForResponse(r=>r.url().endsWith('/api/studio/live'));await p.locator('.zone-plaque[data-stage='+stage+']').click();const data=await (await next).json();await ready();return data;
  }
  async function verify(stage,key,filename){
   const data=await open(stage),facts=Assistant.project(data).works.flatMap(w=>w.facts[stage]?[{key:w.key,id:w.id,fact:w.facts[stage]}]:[]),expected=facts.filter(w=>Filters.matches(stage,w.fact,key)).map(w=>w.id).sort();
   assert.ok(expected.length>0,'real source has matching '+stage+'/'+key+' records');await p.locator('.focus-status-filters [data-status-filter='+key+']').click();
   const actual=await p.locator('.focus-grid .picture-item').evaluateAll(nodes=>nodes.map(n=>n.dataset.workId).sort());assert.deepEqual(actual,expected.slice(0,24).sort());
   const covers=p.locator('.focus-grid img');if(await covers.count())await p.waitForFunction(()=>[...document.querySelectorAll('.focus-grid img')].every(i=>i.complete&&i.naturalWidth>0),null,{timeout:35000});
   const checks={stage,key,matched:actual.length,total:facts.length,observed_at:stage==='production'?data.production_observed_at:data.pipeline_observed_at,ids:actual};report.screens.push(checks);await p.screenshot({path:path.join(__dirname,filename)});console.log(JSON.stringify(checks));return checks;
  }
  await verify('analysis','historical','actual-analysis-history.png');
  const publication=await verify('publish','review','actual-publication-review.png');
  if(!visualOnly){
  await p.getByRole('button',{name:'询问 Fann 当前工作屏'}).click();
  const responsePromise=p.waitForResponse(r=>r.url().endsWith('/api/studio/assistant')&&r.request().method()==='POST',{timeout:80000}),start=Date.now();
  await p.getByLabel('输入工作或进度问题').fill('请只解释当前筛选出的发布作品：各是什么进度，是否需要我处理？请给出对应工作入口。');await p.locator('.fann-chat-form button').click();
  const response=await responsePromise,result=await response.json();report.answer={status:response.status(),elapsed_ms:Date.now()-start,request_id:result.request_id,text:result.text,refs:result.refs,view_context:result.view_context};assert.equal(response.status(),200);assert.equal(result.view_context.status_filter,'review');assert.equal(result.view_context.stage,'publish');
  const fresh=Assistant.project(result.studio_snapshot).works.filter(w=>w.facts.publish&&Filters.matches('publish',w.facts.publish,'review')).map(w=>w.key).sort();assert.deepEqual(result.view_context.matched_record_keys.slice().sort(),fresh);assert.equal(result.view_context.matched_count,fresh.length);
  assert.ok(result.refs?.length>0);assert.ok(result.refs.every(r=>fresh.includes(r.key)));assert.ok(result.links?.length>0);await p.waitForFunction(()=>document.querySelector('.fann-chat-form')?.getAttribute('aria-busy')==='false');assert.match(await p.locator('.fann-chat-context').innerText(),/待处理/);
  await p.screenshot({path:path.join(__dirname,'actual-publication-fann.png')});await p.locator('.fann-chat').screenshot({path:path.join(__dirname,'actual-answer.png')});
  await p.getByRole('button',{name:'关闭 Fann 对话'}).click();
  }
  assert.ok((await p.locator('.focus-grid .picture-item').first().boundingBox()).width>480);
  await p.setViewportSize({width:390,height:844});assert.equal(await p.locator('.focus-screen').evaluate(e=>e.scrollWidth>e.clientWidth),false);assert.ok((await p.locator('.focus-grid .picture-item').first().boundingBox()).width>320);await p.screenshot({path:path.join(__dirname,'actual-publication-mobile.png')});
  assert.deepEqual(report.errors,[]);report.passed=true;report.completed_at=new Date().toISOString();console.log(JSON.stringify({passed:true,publication_matched:publication.matched,question_ms:report.answer?.elapsed_ms,request_id:report.answer?.request_id}));
 }finally{fs.writeFileSync(path.join(__dirname,visualOnly?'visual-report.json':'installed-report.json'),JSON.stringify(report,null,2));await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
