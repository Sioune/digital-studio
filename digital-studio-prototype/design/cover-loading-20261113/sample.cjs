'use strict';
const fs=require('node:fs'),path=require('node:path'),https=require('node:https'),{performance}=require('node:perf_hooks');
const {load}=require('../../安全保存并启动.cjs'),{createReplitReader}=require('../../replit-read.cjs'),{thumbnail}=require('../../cover-cache.cjs');
(async()=>{const token=await load(),reader=createReplitReader({token}),s=await reader(),w=s.works.find(w=>w[Symbol.for('studio.cover_meta')]),m=w[Symbol.for('studio.cover_meta')];
 const body=await new Promise((resolve,reject)=>{https.get('https://topicv.replit.app'+m.upstream_path,{headers:{Authorization:'Bearer '+token}},r=>{if(r.statusCode!==200){r.resume();reject(Error('cover unavailable'));return}const b=[];r.on('data',v=>b.push(v));r.on('end',()=>resolve(Buffer.concat(b)));r.on('error',reject)}).on('error',reject)});
 const ext=({'image/png':'png','image/jpeg':'jpg','image/webp':'webp'})[m.content_type],source=path.join(__dirname,'sample-source.'+ext);fs.writeFileSync(source,body);const report={source: path.basename(source),bytes:body.length,results:[]};
 for(let i=0;i<3;i++){const t=performance.now(),r=await thumbnail({body,contentType:m.content_type});report.results.push({ms:Math.round(performance.now()-t),bytes:r.body.length});fs.writeFileSync(path.join(__dirname,'sample-display.webp'),r.body)}
 fs.writeFileSync(path.join(__dirname,'sample-report.json'),JSON.stringify(report,null,2));console.log(JSON.stringify(report));
})().catch(e=>{console.error(e.message);process.exitCode=1});
