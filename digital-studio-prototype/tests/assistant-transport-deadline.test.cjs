'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),http=require('node:http');
const {requestByokAssistant}=require('../studio-assistant-byok.cjs');
const requestAssistant=(input,_token,options)=>requestByokAssistant(input,{...options,configStore:{load:async()=>({provider:'custom',base_url:options.endpoint||'http://127.0.0.1:1',model:'test-model',api_key:'synthetic-byok-key'})}});
const input={question:'查任务',history:[],context:{generated_at:new Date().toISOString(),source_times:{},records:[]}};

test('a trickling model response cannot extend its absolute timeout and closes the local transport',{timeout:3000},async()=>{
 let closed;const close=new Promise(r=>closed=r),server=http.createServer((req,res)=>{req.resume();res.writeHead(200,{'Content-Type':'application/json'});res.write(' ');const timer=setInterval(()=>res.write(' '),5);res.on('close',()=>{clearInterval(timer);closed()})});await new Promise(r=>server.listen(0,'127.0.0.1',r));
 try{await assert.rejects(requestAssistant(input,'sr_synthetic',{endpoint:'http://127.0.0.1:'+server.address().port,requestImpl:http.request,timeoutMs:80}),e=>e.code==='byok_timeout');await close;}finally{await new Promise(r=>server.close(r))}
});

test('an already cancelled question never opens a model connection',async()=>{
 const ctrl=new AbortController();ctrl.abort();let calls=0;await assert.rejects(requestAssistant(input,'sr_synthetic',{signal:ctrl.signal,requestImpl:()=>{calls++}}),e=>e.code==='question_cancelled');assert.equal(calls,0);
});
