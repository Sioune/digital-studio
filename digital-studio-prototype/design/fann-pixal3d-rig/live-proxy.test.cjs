'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {liveRequest}=require('./live-proxy.cjs');
const {createStudioServer}=require('../../studio-server.cjs');

test('preview preserves temporary source error and recovers without inventing data',async t=>{
 let calls=0;
 const fetchImpl=async()=>++calls===1
  ?new Response(JSON.stringify({status:'unavailable',code:'upstream_network'}),{status:503})
  :new Response(JSON.stringify({version:1,status:'ok',works:[]}));
 const server=createStudioServer({getSnapshot:async()=>(await liveRequest('/api/studio/live',{fetchImpl})).json()});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));t.after(()=>new Promise(r=>server.close(r)));
 const url=`http://127.0.0.1:${server.address().port}/api/studio/live`;
 const failed=await fetch(url);assert.equal(failed.status,503);assert.deepEqual(await failed.json(),{status:'unavailable',code:'upstream_network'});
 const recovered=await fetch(url);assert.equal(recovered.status,200);assert.equal((await recovered.json()).status,'ok');
});

test('preview maps transport errors and does not forward arbitrary upstream text',async()=>{
 await assert.rejects(liveRequest('/api/studio/live',{fetchImpl:async()=>{throw new TypeError('private network detail')}}),e=>e.code==='upstream_network');
 await assert.rejects(liveRequest('/api/studio/live',{fetchImpl:async()=>{throw new DOMException('timed out','TimeoutError')}}),e=>e.code==='upstream_timeout');
 await assert.rejects(liveRequest('/api/studio/live',{fetchImpl:async()=>new Response(JSON.stringify({code:'unexpected',message:'private'}),{status:503})}),e=>e.code==='unavailable');
});
