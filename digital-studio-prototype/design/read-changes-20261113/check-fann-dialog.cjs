'use strict';
const {chromium}=require('playwright'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch(),report={base:'http://127.0.0.1:18810/',answers:[],errors:[]};let page;
 try{
  page=await browser.newPage({viewport:{width:1600,height:1050}});page.on('pageerror',e=>report.errors.push(e.message));
  await page.goto(report.base,{waitUntil:'domcontentloaded'});await page.waitForFunction(()=>document.querySelector('.app')?.dataset.sync==='ready',null,{timeout:45000});
  await page.locator('.fann-mini').click();await page.locator('.fann-chat').waitFor({state:'visible'});
  async function ask(question){
   const response=page.waitForResponse(r=>r.url()===report.base+'api/studio/assistant'&&r.request().method()==='POST',{timeout:80000}),started=Date.now();
   await page.getByLabel('输入工作或进度问题').fill(question);await page.locator('.fann-chat-form button').click();
   const res=await response,value=await res.json();await page.waitForFunction(()=>document.querySelector('.fann-chat-form')?.getAttribute('aria-busy')==='false',null,{timeout:80000});
   const result={question,status:res.status(),ms:Date.now()-started,request_id:value.request_id,text:value.text,refs:value.refs,counts:value.view_context?.status_counts,view:value.view_context?.label,feed_times:value.feed_times};report.answers.push(result);
   assert.equal(res.status(),200);assert.equal(value.kind,'conversation');assert.ok(value.text?.trim());assert.doesNotMatch(value.text,/暂时未能连通|节点显示未开始|current_job_count|selected_keys/);
   await page.locator('.fann-chat').screenshot({path:path.join(__dirname,'fann-live-answer-'+report.answers.length+'.png')});console.log(JSON.stringify(result));return value;
  }
  await ask('现在有多少在制作？请区分当前制作和已经完成的记录。');
  const topics=await ask('给我最近的两个选题，并提供可以打开的任务入口。');assert.ok(topics.refs?.some(r=>r.stage==='topics'));
  const follow=await ask('第一条已经开始制作了吗？');assert.ok(follow.refs?.some(r=>r.key===topics.refs[0].key));
  await page.getByRole('button',{name:'关闭 Fann 对话'}).click();await page.locator('.screen-hit[data-stage=production]').click();await page.waitForFunction(()=>document.querySelector('.app')?.dataset.sync==='ready',null,{timeout:45000});
  await page.locator('.fann-room').click();await page.locator('.fann-chat').waitFor({state:'visible'});report.room_click_opened=true;
  const sent=page.waitForRequest(r=>r.url()===report.base+'api/studio/assistant'&&r.method()==='POST');await page.getByLabel('输入工作或进度问题').fill('重新查询制作进度');await page.locator('.fann-chat-form button').click();await sent;await page.getByRole('button',{name:'停止本次问答'}).click();assert.match(await page.locator('.fann-bubble').last().innerText(),/已停止本次查询/);report.cancellation_passed=true;
  assert.deepEqual(report.errors,[]);report.passed=true;
 }finally{report.completed_at=new Date().toISOString();fs.writeFileSync(path.join(__dirname,'fann-dialog-report.json'),JSON.stringify(report,null,2));await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
