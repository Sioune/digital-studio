'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {chromium}=require('playwright');
const {createStudioServer}=require('../../studio-server.cjs');
const {liveRequest}=require('./live-proxy.cjs');

test('page clears the old snapshot during a temporary failure and reads the recovered snapshot automatically',{timeout:150000},async t=>{
 let calls=0;
 function snapshot(label){const now=new Date().toISOString();const ids=['topics','production','archive','publish','analysis'];return {version:1,status:'ok',observed_at:now,works:[{id:label,title:label,updated_at:now,stages:Object.fromEntries(ids.map(id=>[id,{state:'unknown',active:null,updated_at:now}])),publish:{target_platforms:[],platforms:[]},analysis:{records:[]}}]}}
 const fetchImpl=async()=>{calls++;if(calls===2)return new Response(JSON.stringify({status:'unavailable',code:'upstream_network'}),{status:503});const d=snapshot(calls===1?'旧样本':'恢复后新样本');if(calls>2)d.works.push({...d.works[0],id:'second',title:'第二个新样本'});return new Response(JSON.stringify(d))};
 const server=createStudioServer({getSnapshot:async()=>(await liveRequest('/api/studio/live',{fetchImpl})).json()});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));t.after(()=>new Promise(r=>server.close(r)));
 const browser=await chromium.launch({headless:true});t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width:1200,height:800}});page.setDefaultTimeout(60000);
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.route('**/*',route=>{const req=route.request(),p=new URL(req.url()).pathname;if(p==='/fann-3d.js'||req.resourceType()==='image')return route.abort();return route.continue()});
 await page.goto(`http://127.0.0.1:${server.address().port}/`,{waitUntil:'domcontentloaded',timeout:60000});
 await page.waitForFunction(()=>document.querySelector('#demo-summary')?.textContent.includes('本次读取'),null,{timeout:60000});
 await page.evaluate(()=>{window.qaSummaries=[];const el=document.querySelector('#demo-summary');new MutationObserver(()=>window.qaSummaries.push(el.textContent)).observe(el,{childList:true,characterData:true,subtree:true})});
 await page.getByRole('button',{name:'刷新数据'}).click();
 await page.waitForFunction(()=>document.querySelector('#demo-summary')?.textContent.includes('网络波动'),null,{timeout:60000});
 assert.match(await page.locator('.topright .demo').textContent(),/状态未知/);
 await page.waitForFunction(()=>document.querySelector('#demo-summary')?.textContent.includes('本次读取 2 条'),null,{timeout:60000});
 const result=await page.evaluate(()=>({summaries:window.qaSummaries,badge:document.querySelector('.topright .demo').textContent}));
 assert.ok(calls>=3,'automatic retry requested a new snapshot');
 assert.ok(result.summaries.some(s=>s.includes('网络波动，正在重试')));
 assert.ok(result.summaries.at(-1).includes('本次读取'));
 assert.match(result.badge,/已读取/);assert.deepEqual(errors,[]);
 console.log(JSON.stringify({calls,summaries:result.summaries,badge:result.badge}));
});
