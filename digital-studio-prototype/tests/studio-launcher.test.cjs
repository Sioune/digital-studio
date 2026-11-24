'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const http=require('node:http');
const {TITLE,isStudioPage,probe,ensureStudio}=require('../open-studio.cjs');

test('launcher only recognizes HTTP 200 with the actual studio title',()=>{
 assert.equal(isStudioPage(200,`<html><title>${TITLE}</title></html>`),true);
 assert.equal(isStudioPage(403,`<title>${TITLE}</title>`),false);
 assert.equal(isStudioPage(200,'<title>Another app</title>'),false);
 assert.equal(isStudioPage(200,'{"status":"ok"}'),false);
});
test('launcher opens a recognized existing studio without starting another process',async()=>{
 let opened=0,started=0;
 assert.equal(await ensureStudio({check:async()=> 'studio',start:async()=>{started++;throw Error('should not start')},open:async()=>{opened++}}),'opened');
 assert.equal(opened,1);assert.equal(started,0);
});
test('launcher starts only when absent, waits for its page and then opens',async()=>{
 const checks=['absent','absent','studio'];let started=0,opened=0;
 assert.equal(await ensureStudio({check:async()=>checks.shift(),start:async()=>{started++;return {child:{exitCode:null},errPath:'test.log'}},open:async()=>{opened++},wait:async()=>{}}),'started');
 assert.equal(started,1);assert.equal(opened,1);
});
test('launcher refuses an occupied non-studio port and reports an unsuccessful child',async()=>{
 let started=0,opened=0;
 await assert.rejects(ensureStudio({check:async()=> 'occupied',start:async()=>{started++},open:async()=>{opened++}}),/已被其他应用占用/);
 assert.equal(started,0);assert.equal(opened,0);
 const checks=['absent','absent'];
 await assert.rejects(ensureStudio({check:async()=>checks.shift(),start:async()=>({child:{exitCode:1},errPath:'test.log'}),open:async()=>{opened++},wait:async()=>{}}),/未能启动/);
 assert.equal(opened,0);
});
test('HTTP probe treats a real studio, other application and unavailable port distinctly',async()=>{
 const server=http.createServer((req,res)=>res.end(req.url==='/api/studio/assistant/provider'?JSON.stringify({transport:'byok',replit_ai_enabled:false}):`<title>${TITLE}</title>`));
 await new Promise(r=>server.listen(0,'127.0.0.1',r));const port=server.address().port;
 try{assert.equal(await probe({port}),'studio')}finally{await new Promise(r=>server.close(r))}
 assert.equal(await probe({port}),'absent');
 const other=http.createServer((req,res)=>res.end('<title>Different local app</title>'));
 await new Promise(r=>other.listen(0,'127.0.0.1',r));
 try{assert.equal(await probe({port:other.address().port}),'occupied')}finally{await new Promise(r=>other.close(r))}
});

test('a studio title cannot cause reuse of an old or Integration-capable backend',async()=>{
 for(const body of [null,{transport:'legacy',replit_ai_enabled:true},{transport:'byok',replit_ai_enabled:true}]){
  const server=http.createServer((req,res)=>{if(req.url==='/api/studio/assistant/provider'){res.statusCode=body?200:404;res.end(JSON.stringify(body||{status:'not_found'}))}else res.end(`<title>${TITLE}</title>`)});await new Promise(r=>server.listen(0,'127.0.0.1',r));try{assert.equal(await probe({port:server.address().port}),'upgrade-required')}finally{await new Promise(r=>server.close(r))}
 }
 let opened=0,started=0;await assert.rejects(ensureStudio({check:async()=> 'upgrade-required',start:async()=>started++,open:async()=>opened++}),/旧版工作室/);assert.equal(opened,0);assert.equal(started,0);
});
