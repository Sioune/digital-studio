const {chromium}=require('playwright'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),Assistant=require('../../dist/studio-assistant.js');
(async()=>{
 const browser=await chromium.launch({headless:true,args:['--use-gl=angle','--use-angle=swiftshader']});
 try{
  const page=await browser.newPage({viewport:{width:1600,height:1000}}),errors=[],results=[];page.on('pageerror',e=>errors.push(e.message));
  const served=await (await page.request.get('http://127.0.0.1:18810/live-mode.js')).text();assert.equal(served,fs.readFileSync(path.join(__dirname,'../../dist/live-mode.js'),'utf8'));
  await page.goto('http://127.0.0.1:18810/',{waitUntil:'domcontentloaded'});await page.waitForFunction(()=>document.querySelector('.app')?.dataset.sync==='ready',null,{timeout:45000});
  await page.locator('.screen-hit[data-stage="production"]').click();await page.waitForFunction(()=>document.querySelector('.app')?.dataset.sync==='ready',null,{timeout:45000});await page.locator('.fann-room').click();
  for(const question of ['现在有多少个在制作，哪些需要我审核？','第一条现在进行到哪一步？']){
   const responsePromise=page.waitForResponse(r=>r.url().endsWith('/api/studio/assistant')&&r.request().method()==='POST',{timeout:80000}),start=Date.now();
   await page.getByLabel('输入工作或进度问题').fill(question);await page.locator('.fann-chat-form button').click();const response=await responsePromise,answer=await response.json();assert.equal(response.status(),200);assert.ok(answer.studio_snapshot);
   await page.waitForFunction(()=>document.querySelector('.fann-chat-form')?.getAttribute('aria-busy')==='false',null,{timeout:80000});
   const view=Assistant.project(answer.studio_snapshot),current=view.works.filter(w=>w.facts.production?.activity===true),room=[];
   for(const work of current){const card=page.locator('.zone-items[data-stage="production"] [data-work-id]').filter({hasText:work.facts.production.label});assert.ok(await card.count()>0,'current source label displayed on room monitor');room.push({id:work.id,title:work.title,label:work.facts.production.label});}
   const text=await page.locator('.fann-bubble').last().innerText();assert.doesNotMatch(text,/暂时未能连通|查询用时较长|未能准确对应|本次未能取得最新数据/);
   results.push({question,ms:Date.now()-start,text,refs:answer.refs,observed_at:answer.studio_snapshot.observed_at,room_current:room});console.log(JSON.stringify({question,ms:Date.now()-start,current:room.length,refs:answer.refs?.length}));
  }
  assert.deepEqual(errors,[]);if(results[0].refs?.[0])assert.ok(results[1].refs.some(r=>r.key===results[0].refs[0].key));
  await page.screenshot({path:path.join(__dirname,'installed-room-and-answer.png')});await page.locator('.fann-chat').screenshot({path:path.join(__dirname,'installed-fann-answer.png')});
  fs.writeFileSync(path.join(__dirname,'installed-report.json'),JSON.stringify({generated_at:new Date().toISOString(),base:'http://127.0.0.1:18810/',passed:true,results,errors},null,2));
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
