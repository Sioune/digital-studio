'use strict';
const {chromium}=require('playwright'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
(async()=>{
 const base='http://127.0.0.1:18810/',browser=await chromium.launch(),report={errors:[],test_mode:'controlled_history_real_sources_real_model'};let p;
 try{
  p=await browser.newPage({viewport:{width:1600,height:1080}});p.on('pageerror',e=>report.errors.push(e.message));
  await p.goto(base,{waitUntil:'domcontentloaded'});await p.waitForFunction(()=>document.querySelector('.app')?.dataset.sync==='ready',null,{timeout:45000});
  const source=await p.request.get(base+'api/studio/live');assert.equal(source.status(),200);const data=await source.json();
  assert.equal(data.topics_status,'ok');
  const target=data.topics.slice(40).reverse().find(w=>w.title.length>=10&&w.title.length<160&&w.production_jobs_status==='known'&&w.production_jobs?.length===0);assert.ok(target);
  const previous=data.topics.filter(w=>w.id!==target.id).slice(0,24),history=[];
  for(let i=0;i<3;i++)history.push({role:'user',content:'看看另一组选题。'},{role:'assistant',content:'此前查询的一组选题。',refs:previous.slice(i*8,(i+1)*8).map(w=>({key:'topic:'+w.id,title:w.title}))});
  await p.route('**/api/studio/assistant',async route=>{const input=route.request().postDataJSON();await route.continue({postData:JSON.stringify({...input,history:[...history,...(input.history||[])]})})});
  await p.locator('.screen-hit[data-stage=topics]').click();await p.waitForFunction(()=>document.querySelector('.app')?.dataset.sync==='ready',null,{timeout:45000});
  await p.locator('.zone-plaque[data-stage=topics]').click();await p.waitForFunction(()=>document.querySelector('.app')?.dataset.sync==='ready',null,{timeout:45000});
  await p.getByRole('searchbox',{name:'查找当前工作屏作品'}).fill(target.title);
  assert.equal(await p.locator('.focus-grid [data-work-id="'+target.id+'"]').count(),1);
  await p.getByRole('button',{name:'询问 Fann 当前工作屏'}).click();
  await p.evaluate(()=>{const label=document.createElement('div');label.textContent='受控连续问答测试 · 预置24条真实选题引用 · 当前查询使用实时接口与真实回答';label.style.cssText='position:fixed;top:7px;left:50%;transform:translateX(-50%);z-index:9999;padding:7px 12px;background:#392714;color:#ffe1a7;border:1px solid #bd9761;font:12px sans-serif';document.body.append(label)});
  const question='请只查询《'+target.title+'》：目前选题状态是什么，是否已关联制作？请提供该选题的原站入口。';
  const answerPromise=p.waitForResponse(r=>r.url().endsWith('/api/studio/assistant')&&r.request().method()==='POST',{timeout:80000});
  await p.getByLabel('输入工作或进度问题').fill(question);const started=Date.now();await p.locator('.fann-chat-form button').click();console.log('已提交真实模型查询，历史中预置24条其它选题引用。');
  const response=await answerPromise,result=await response.json();report.status=response.status();report.elapsed_ms=Date.now()-started;report.request_id=result.request_id;report.text=result.text;report.refs=result.refs;report.question=question;report.target={id:target.id,title:target.title,url:target.stage_urls.topics};report.prepared_history_references=24;report.source_times=result.source_times;report.view_context=result.view_context;
  assert.equal(response.status(),200);assert.ok(result.refs.some(r=>r.key==='topic:'+target.id));assert.equal(result.view_context.matched_count,1);assert.ok(result.links.some(l=>l.url===target.stage_urls.topics));
  assert.doesNotMatch(result.text,/linked_job_ids|source_navigation|\bpending\b/);assert.match(result.text,/下方|卡片|点击/);assert.doesNotMatch(result.text,/无法提供.*入口|入口[^\n]*无法提供/);
  const same=result.studio_snapshot.topics.find(w=>w.id===target.id);report.same_read_target={topic_status:same.topic_status,production_jobs_status:same.production_jobs_status,job_count:same.production_jobs.length};assert.equal(same.production_jobs.length,0);
  await p.waitForFunction(()=>document.querySelector('.fann-chat-form')?.getAttribute('aria-busy')==='false');const last=p.locator('.fann-bubble').last();assert.ok((await last.locator('a').evaluateAll(a=>a.map(x=>x.href))).includes(target.stage_urls.topics));
  await p.screenshot({path:path.join(__dirname,'actual-controlled-history.png')});await p.locator('.fann-chat').screenshot({path:path.join(__dirname,'actual-answer.png')});
  for(const name of ['studio-assistant.js','feed-state.js'])assert.equal(await (await p.request.get(base+name)).text(),fs.readFileSync(path.join(__dirname,'../../dist',name),'utf8'));
  assert.deepEqual(report.errors,[]);report.passed=true;report.completed_at=new Date().toISOString();console.log(JSON.stringify({passed:true,status:report.status,request_id:report.request_id,elapsed_ms:report.elapsed_ms,refs:report.refs?.length}));
 }finally{fs.writeFileSync(path.join(__dirname,'installed-report.json'),JSON.stringify(report,null,2));await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
