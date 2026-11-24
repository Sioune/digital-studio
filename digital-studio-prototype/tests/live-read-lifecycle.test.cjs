'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),{createStudioServer}=require('../studio-server.cjs');
const {StudioReadError}=require('../studio-errors.cjs');
const data=()=>({version:1,status:'ok',observed_at:new Date().toISOString(),works:[]});
function gate(){let resolve;const promise=new Promise(r=>resolve=r);return {promise,resolve}}
async function fixture(t,getSnapshot,options={}){const traces=[],server=createStudioServer({getSnapshot,onSnapshotTrace:r=>traces.push(r),...options});await new Promise(r=>server.listen(0,'127.0.0.1',r));t.after(()=>new Promise(r=>server.close(r)));return {url:'http://127.0.0.1:'+server.address().port+'/api/studio/live',traces}}
async function until(predicate){for(let i=0;i<100;i++){if(predicate())return;await new Promise(r=>setTimeout(r,5))}assert.fail('expected lifecycle event did not arrive')}
test('disconnect cancels the source read and emits exactly one terminal record without waiting for an uncooperative provider',{timeout:3000},async t=>{
 const started=gate(),stopped=gate(),late=gate(),ctrl=new AbortController();let observed;
 const {url,traces}=await fixture(t,({signal})=>{observed=signal;signal.addEventListener('abort',()=>stopped.resolve(signal.reason),{once:true});started.resolve();return late.promise});
 const response=fetch(url,{signal:ctrl.signal});await started.promise;ctrl.abort();await assert.rejects(response);const reason=await stopped.promise;assert.equal(reason.code,'read_cancelled');assert.equal(observed.aborted,true);await until(()=>traces.length===1);assert.equal(traces[0].outcome,'read_cancelled');assert.match(traces[0].request_id,/^[a-f0-9-]{36}$/);late.resolve(data());await new Promise(r=>setTimeout(r,20));assert.equal(traces.length,1);
});
test('the whole-read deadline cancels child IO and keeps the existing retryable timeout response',{timeout:3000},async t=>{
 let signal;const {url,traces}=await fixture(t,options=>{signal=options.signal;return new Promise(()=>{})},{liveTimeoutMs:25});const response=await fetch(url),body=await response.json();assert.equal(response.status,503);assert.equal(body.code,'upstream_timeout');assert.equal(signal.aborted,true);assert.equal(signal.reason.code,'upstream_timeout');assert.equal(traces.length,1);assert.equal(traces[0].outcome,'upstream_timeout');assert.equal(response.headers.get('x-studio-read-id'),traces[0].request_id);
});
test('success clears its deadline, cleans up remaining children and does not affect an independent read',{timeout:3000},async t=>{
 const signals=[];let calls=0;const waiting=gate();const {url,traces}=await fixture(t,({signal})=>{signals.push(signal);if(++calls===1)return data();return waiting.promise},{liveTimeoutMs:500});
 const first=await fetch(url);assert.equal(first.status,200);await first.json();assert.equal(signals[0].aborted,true);assert.equal(signals[0].reason.code,'read_finished');const second=fetch(url);await until(()=>signals.length===2);assert.equal(signals[1].aborted,false);waiting.resolve(data());assert.equal((await second).status,200);assert.equal(traces.length,2);assert.ok(traces.every(t=>t.outcome==='ok'));await new Promise(r=>setTimeout(r,40));assert.equal(traces.length,2);
});
test('provider failure ends leftover work and diagnostics never include private error text',{timeout:3000},async t=>{
 let signal;const {url,traces}=await fixture(t,options=>{signal=options.signal;throw Error('private source detail must not leak')});const r=await fetch(url),body=await r.json();assert.equal(r.status,503);assert.equal(body.code,'unavailable');assert.equal(signal.aborted,true);assert.equal(traces[0].outcome,'unavailable');assert.ok(!JSON.stringify(traces).includes('private source'));assert.ok(!JSON.stringify(body).includes('private source'));
 const configured=await fixture(t,()=>{throw new StudioReadError('upstream_rate_limited')});assert.equal((await (await fetch(configured.url)).json()).code,'upstream_rate_limited');
});


test('HTTP cancellation reaches all three reader connections without starting another source page',{timeout:5000},async t=>{
 const http=require('node:http'),{createReplitReader}=require('../replit-read.cjs'),received=[],closed=[];
 const source=http.createServer((req,res)=>{received.push(req.url);res.on('close',()=>closed.push(req.url))});await new Promise(r=>source.listen(0,'127.0.0.1',r));t.after(()=>new Promise(r=>{source.closeAllConnections();source.close(r)}));
 const reader=createReplitReader({token:'sr_synthetic_read_cancel_token',getPage:async(url,_token,{signal})=>{const incoming=new URL(url);return (await fetch('http://127.0.0.1:'+source.address().port+incoming.pathname+incoming.search,{signal})).json()}});
 const {url,traces}=await fixture(t,reader),ctrl=new AbortController(),response=fetch(url,{signal:ctrl.signal});await until(()=>received.length===3);ctrl.abort();await assert.rejects(response);await until(()=>closed.length===3);await until(()=>traces.length===1);assert.equal(traces[0].outcome,'read_cancelled');assert.equal(received.length,3);assert.ok(['pipeline','topics','production'].every(name=>received.some(p=>p.split('?')[0].endsWith('/'+name))));
});
