'use strict';
const {chromium}=require('playwright'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({headless:true,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
 const output=path.join(__dirname,'installed');fs.mkdirSync(output,{recursive:true});
 try{
  const page=await browser.newPage({viewport:{width:1500,height:1000}}),errors=[],api=[];page.on('pageerror',e=>errors.push(e.message));
  page.on('response',async r=>{if(r.url()==='http://127.0.0.1:18810/api/studio/assistant')try{const value=await r.json();api.push({status:r.status(),kind:value.kind,refs:value.refs,feed_times:value.feed_times});}catch{}});
  await page.goto('http://127.0.0.1:18810/',{waitUntil:'domcontentloaded'});await page.waitForFunction(()=>document.querySelector('.app')?.dataset.sync==='ready',null,{timeout:45000});await page.locator('.fann-mini').click();
  const questions=['现在有多少个在制作？','为什么制作屏幕都是完成的？','最近入仓的视频有哪些？能说明时间记录吗？','第一条现在发布了吗？'],results=[];
  for(let i=0;i<questions.length;i++){
   const start=Date.now();await page.getByLabel('输入工作或进度问题').fill(questions[i]);await page.locator('.fann-chat-form button').click();await page.waitForFunction(()=>document.querySelector('.fann-chat-form')?.getAttribute('aria-busy')==='false',null,{timeout:80000});
   const bubble=page.locator('.fann-bubble').last(),text=await bubble.innerText(),links=await bubble.locator('a').evaluateAll(nodes=>nodes.map(n=>({label:n.innerText,url:n.href})));
   assert.doesNotMatch(text,/暂时未能连通|查询用时较长|未能准确对应|本次未能取得最新数据|current_screen/);assert.ok(links.every(l=>new URL(l.url).origin==='https://topicv.replit.app'));
   results.push({question:questions[i],ms:Date.now()-start,text,links});await page.locator('.fann-chat').screenshot({path:path.join(output,'answer-'+(i+1)+'.png')});
   fs.writeFileSync(path.join(output,'report.json'),JSON.stringify({generated_at:new Date().toISOString(),base:'http://127.0.0.1:18810/',results,api,errors},null,2));console.log(JSON.stringify(results.at(-1)));
  }
  assert.equal(api.length,4);assert.ok(api.every(r=>r.status===200&&r.kind==='conversation'));
  assert.match(results[2].text,/记录.*更新|更新时间|未提供|不能确认|无法确认|没有.*时间|不代表/);
  const firstArchive=api[2].refs[0];if(firstArchive)assert.ok(api[3].refs.some(r=>r.key===firstArchive.key));assert.deepEqual(errors,[]);
  console.log(JSON.stringify({passed:true,questions:results.length,errors}));
 }finally{await browser.close()}
})().catch(e=>{console.error(e.message);process.exitCode=1});
