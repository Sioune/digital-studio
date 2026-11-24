'use strict';
const http=require('node:http');
const {createStudioServer}=require('../studio-server.cjs');

async function run(keepAlive){
 const agent=new http.Agent({keepAlive}),server=createStudioServer(),events=[];
 server.on('request',(req,res)=>{res.on('error',e=>events.push({event:'server-response-error',code:e.code}));res.on('close',()=>events.push({event:'server-response-close',path:req.url,status:res.statusCode,finished:res.writableFinished}))});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const port=server.address().port;
 async function request(path,{method='GET',etag}={}){return new Promise((resolve,reject)=>{
  const started=Date.now(),req=http.request({host:'127.0.0.1',port,path,method,agent,headers:etag?{'if-none-match':etag}:{}},res=>{
   let bytes=0;res.on('data',b=>bytes+=b.length);res.on('end',()=>resolve({path,method,status:res.statusCode,etag:res.headers.etag,bytes,ms:Date.now()-started}));
   res.on('error',e=>reject(Object.assign(e,{path,phase:'response',bytes})));});
  req.on('error',e=>reject(Object.assign(e,{path,phase:'request'})));req.end();
 })}
 const results=[];
 try{
  for(const path of ['/fann-3d.glb','/ai-workspace-room-empty-v1.png']){
   const first=await request(path);results.push(first);results.push(await request(path,{etag:first.etag}));results.push(await request(path,{method:'HEAD',etag:'W/'+first.etag}));results.push(await request(path,{etag:'"old-version"'}));
  }
  return {keepAlive,results,events};
 }catch(e){return {keepAlive,results,error:{code:e.code,path:e.path,phase:e.phase,bytes:e.bytes},events}}
 finally{agent.destroy();server.closeAllConnections?.();await new Promise(r=>server.close(r))}
}
(async()=>{console.log(JSON.stringify(await run(true)));console.log(JSON.stringify(await run(false)))})().catch(e=>{console.error(e);process.exitCode=1});
