'use strict';
const enterPanorama=require('./helpers/enter-panorama.cjs');
const listenBrowser=require('./helpers/listen-browser.cjs');
const {test}=require('node:test'),assert=require('node:assert/strict'),{chromium}=require('playwright'),{createStudioServer}=require('../studio-server.cjs');

test('after three topic result pages the newly requested topic still reaches the answer provider and opens its own source',async t=>{
 const stamp=new Date().toISOString(),topics=Array.from({length:70},(_,i)=>({id:'candidate-'+i,title:i===69?'本次指定的科研选题':'早先查询的选题 '+i,topic_status:'pending',production_jobs_status:'known',production_jobs:[],collected_at:stamp,updated_at:stamp,stage_urls:{topics:'https://topicv.replit.app/?topic=candidate-'+i}}));
 const data={version:1,status:'ok',observed_at:stamp,works:[],topics_status:'ok',topics_observed_at:stamp,topics,production_status:'ok',production_observed_at:stamp,production:[]};
 let calls=0,received;
 const provider=()=>data;provider.askAssistant=async input=>{
  calls++;received=input;
  if(calls<=3)return {answer:'此前查询的一组选题。',refs:topics.slice((calls-1)*8,calls*8).map(w=>({key:'topic:'+w.id,stage:'topics'}))};
  assert.ok(input.context.records.some(r=>r.key==='topic:candidate-69'));
  return {answer:'本次指定的科研选题还未关联制作。',refs:[{key:'topic:candidate-69',stage:'topics'}]};
 };
 const server=createStudioServer({getSnapshot:provider});await listenBrowser(server);const browser=await chromium.launch();
 t.after(async()=>{await browser.close();await new Promise(r=>server.close(r))});
 const p=await browser.newPage({viewport:{width:1500,height:1000}});await p.route('**/fann-3d.js',r=>r.abort());await p.goto('http://127.0.0.1:'+server.address().port);await p.waitForFunction(()=>document.querySelector('.app')?.dataset.sync==='ready');await enterPanorama(p);await p.locator('.fann-mini').click();
 for(const q of ['请列出一组选题','再看看另一组选题','继续看看其它选题','本次指定的科研选题现在做到哪一步？']){
  await p.getByLabel('输入工作或进度问题').fill(q);await p.locator('.fann-chat-form button').click();await p.waitForFunction(()=>document.querySelector('.fann-chat-form')?.getAttribute('aria-busy')==='false');
 }
 assert.equal(calls,4);assert.equal(received.history.length,6);assert.equal(received.context.counts.topics.total,70);
 const last=p.locator('.fann-bubble').last();assert.match(await last.innerText(),/本次指定的科研选题还未关联制作/);assert.equal(await last.locator('a').getAttribute('href'),topics[69].stage_urls.topics);
 assert.doesNotMatch(await last.innerText(),/暂时未能连通|未能准确对应/);
});
