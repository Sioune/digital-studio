'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');const {createStudioServer}=require('../studio-server.cjs');
test('question endpoint accepts only its JSON request and returns a model answer without enabling other writes',async()=>{
 let calls=0,received;const server=createStudioServer({answerQuestion:async input=>{calls++;received=input;return {version:1,kind:'conversation',text:'当前制作 0 条。',cards:[],links:[]};}});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));const base='http://127.0.0.1:'+server.address().port;
 try{
  const result=await fetch(base+'/api/studio/assistant',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({question:'现在有多少个在制作？'})});assert.equal(result.status,200);assert.equal((await result.json()).text,'当前制作 0 条。');assert.equal(received.question,'现在有多少个在制作？');assert.equal(calls,1);
  const write=await fetch(base+'/api/studio/live',{method:'POST'});assert.equal(write.status,405);
  const cross=await fetch(base+'/api/studio/assistant',{method:'POST',headers:{'Content-Type':'application/json',Origin:'https://example.com'},body:'{}'});assert.equal(cross.status,403);assert.equal(calls,1);
  const invalid=await fetch(base+'/api/studio/assistant',{method:'POST',headers:{'Content-Type':'application/json'},body:'bad'});assert.equal(invalid.status,400);assert.equal(calls,1);
 }finally{await new Promise(r=>server.close(r));}
});
