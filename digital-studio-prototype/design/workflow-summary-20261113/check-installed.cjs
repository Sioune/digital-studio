'use strict';
const {chromium}=require('playwright'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {buildContext}=require('../../studio-assistant-service.cjs'),Filters=require('../../dist/workflow-filters.js');
const baseline=process.argv.includes('--baseline');
(async()=>{const browser=await chromium.launch(),report={base:'http://127.0.0.1:18810/',baseline,errors:[],answers:[]};try{
 const page=await browser.newPage({viewport:{width:1500,height:1000}});page.on('pageerror',e=>report.errors.push(e.message));
 await page.goto(report.base,{waitUntil:'domcontentloaded'});await page.waitForFunction(()=>document.querySelector('.app')?.dataset.sync==='ready',null,{timeout:45000});
 await page.locator('.fann-mini').click();assert.equal(await page.locator('.fann-chat').isVisible(),true);report.clicked_actor=true;
 const questions=['请汇总怎么用好AI：选题总量、当前制作、已入仓作品、站内发布完成作品、发布待处理作品，以及待采样作品数和待采样任务数。请区分作品和任务，不把站内发布回执说成公开核验。'];
 if(!baseline)questions.push('发布待处理的是哪条？给我对应的工作入口。');
 for(const question of questions){const start=Date.now(),pending=page.waitForResponse(r=>r.url()===report.base+'api/studio/assistant',{timeout:80000});await page.getByLabel('输入工作或进度问题').fill(question);await page.locator('.fann-chat-form button').click();const response=await pending,value=await response.json();await page.waitForFunction(()=>document.querySelector('.fann-chat-form')?.getAttribute('aria-busy')==='false');
  const entry={question,status:response.status(),elapsed_ms:Date.now()-start,text:value.text,code:value.code,request_id:value.request_id,refs:value.refs,cards:value.cards,links:value.links};
  if(value.studio_snapshot){const {view,context}=buildContext(value.studio_snapshot,{question});entry.observed_at=value.studio_snapshot.observed_at;entry.counts=context.counts;entry.retrieval=context.retrieval;entry.fact_bytes=Buffer.byteLength(JSON.stringify(context));entry.full_status_counts=Object.fromEntries(['topics','production','archive','publish','analysis'].map(stage=>[stage,Filters.counts(stage,view.rows.filter(r=>r.facts[stage]).map(r=>r.facts[stage]))]));fs.writeFileSync(path.join(__dirname,baseline?'baseline-snapshot.json':'installed-snapshot.json'),JSON.stringify(value.studio_snapshot));}
  report.answers.push(entry);fs.writeFileSync(path.join(__dirname,baseline?'baseline-report.json':'installed-report.json'),JSON.stringify(report,null,2));assert.equal(response.status(),200);assert.ok(value.text);await page.locator('.fann-chat').screenshot({path:path.join(__dirname,(baseline?'baseline':'actual')+'-answer-'+report.answers.length+'.png')});
 }
 assert.deepEqual(report.errors,[]);report.passed=true;textReport();
 function textReport(){console.log(JSON.stringify({clicked_actor:report.clicked_actor,answers:report.answers.map(({text,status,elapsed_ms,retrieval,full_status_counts})=>({text,status,elapsed_ms,retrieval,full_status_counts})),errors:report.errors}));}
 }finally{report.completed_at=new Date().toISOString();fs.writeFileSync(path.join(__dirname,baseline?'baseline-report.json':'installed-report.json'),JSON.stringify(report,null,2));await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
