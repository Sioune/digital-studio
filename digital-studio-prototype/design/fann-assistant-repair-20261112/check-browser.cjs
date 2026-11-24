'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {chromium}=require('playwright');
const {load}=require('../../安全保存并启动.cjs'),{createReplitReader}=require('../../replit-read.cjs'),{createStudioServer}=require('../../studio-server.cjs'),{requestAssistant}=require('../../studio-assistant-remote.cjs');
(async()=>{
 const endpoint=process.argv[2]||'https://topicv.replit.app/api/v1/studio-read/ask';
 const token=await load(),requests=[];
 const reader=createReplitReader({token,askModel:async(input,credential)=>{
  const start=Date.now(),answer=await requestAssistant(input,credential,{endpoint});
  requests.push({question:input.question,modelMs:Date.now()-start,counts:input.context.counts,source_times:input.context.source_times,answer:answer.answer,refs:answer.refs});return answer;
 }});
 const server=createStudioServer({getSnapshot:reader});await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const browser=await chromium.launch({headless:true,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
 const output=path.join(__dirname,'real-browser');fs.mkdirSync(output,{recursive:true});
 try{
  const page=await browser.newPage({viewport:{width:1500,height:1000}}),errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/live-mode.js',r=>r.fulfill({contentType:'text/javascript',body:fs.readFileSync(path.join(__dirname,'live-mode-candidate.js'))}));
  await page.goto('http://127.0.0.1:'+server.address().port+'/',{waitUntil:'domcontentloaded'});await page.waitForFunction(()=>document.querySelector('.app')?.dataset.sync==='ready',null,{timeout:45000});
  await page.locator('.fann-mini').click();
  const questions=['现在有多少个在制作？','为什么制作屏幕都是完成的？','最近入仓的视频有哪些？','第一条现在发布了吗？','哪些需要我处理？'];
  const results=[];
  for(let i=0;i<questions.length;i++){
   const question=questions[i],start=Date.now();await page.getByLabel('输入工作或进度问题').fill(question);await page.locator('.fann-chat-form button').click();
   await page.waitForFunction(()=>document.querySelector('.fann-chat-form')?.getAttribute('aria-busy')==='false',null,{timeout:80000});
   const bubble=page.locator('.fann-bubble').last(),text=await bubble.innerText(),links=await bubble.locator('a').evaluateAll(nodes=>nodes.map(n=>({text:n.innerText,href:n.href})));
   assert.doesNotMatch(text,/暂时未能连通|查询用时较长|未能准确对应|本次未能取得最新数据/);
   assert.ok(links.every(l=>new URL(l.href).origin==='https://topicv.replit.app'));
   results.push({question,ms:Date.now()-start,text,links});await page.locator('.fann-chat').screenshot({path:path.join(output,'answer-'+(i+1)+'.png')});
   fs.writeFileSync(path.join(output,'report.json'),JSON.stringify({generated_at:new Date().toISOString(),endpoint,results,requests,errors},null,2));
   console.log(JSON.stringify({question,ms:results.at(-1).ms,text,links:links.length}));
  }
  assert.equal(requests.length,questions.length);assert.deepEqual(errors,[]);
  const current=requests[0].counts.production.current;if(current===0)assert.match(results[0].text,/0|零|没有|暂无/);
  const archive=requests[2].refs.find(r=>r.stage==='archive');if(archive&&requests[3].refs.length)assert.ok(requests[3].refs.some(r=>r.key===archive.key),'first result remains the same work during follow-up');
  console.log(JSON.stringify({passed:true,questions:results.length,errors}));
 }finally{await browser.close();await new Promise(r=>server.close(r));}
})().catch(e=>{console.error(JSON.stringify({error:e.code||e.message,status:e.status||null}));process.exitCode=1});
