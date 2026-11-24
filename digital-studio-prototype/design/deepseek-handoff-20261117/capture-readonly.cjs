'use strict';
// Handoff inventory only. GET requests, no model call, no credential read.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const root=path.resolve(__dirname,'../..');
const hash=b=>crypto.createHash('sha256').update(b).digest('hex');
const base='http://127.0.0.1:18810';
async function read(route){
 const started=Date.now();
 try{
  const r=await fetch(base+route,{signal:AbortSignal.timeout(route.endsWith('/live')?80000:10000)});
  const b=Buffer.from(await r.arrayBuffer());
  const result={route,status:r.status,bytes:b.length,elapsed_ms:Date.now()-started};
  if(route==='/api/studio/assistant/provider'){
   const j=JSON.parse(b.toString());
   result.public_config=Object.fromEntries(['provider','model','enabled','configured','key_saved','transport','replit_ai_enabled'].filter(k=>k in j).map(k=>[k,j[k]]));
  }else if(route==='/api/studio/live'){
   const j=JSON.parse(b.toString());
   result.snapshot=Object.fromEntries(['version','status','code','observed_at','topics_status','topics_observed_at','topics_total','production_status','production_observed_at','production_total','pipeline_status','pipeline_observed_at'].filter(k=>k in j).map(k=>[k,j[k]]));
   for(const k of ['topics','production','works'])result.snapshot[k+'_loaded_count']=Array.isArray(j[k])?j[k].length:null;
  }else{
   result.sha256=hash(b);
   const local=route==='/'?'index.html':route.slice(1),file=path.join(root,'dist',local);
   if(fs.existsSync(file))result.matches_disk=hash(fs.readFileSync(file))===result.sha256;
  }
  return result;
 }catch(e){return {route,error:e.name,elapsed_ms:Date.now()-started};}
}
async function main(){
 const captured_at=new Date().toISOString();
 const routes=['/','/live-mode.js','/studio-model-settings.js','/api/studio/assistant/provider','/api/studio/live'];
 const results=await Promise.all(routes.map(read));
 const report={captured_at,timezone:'Asia/Shanghai',base_url:base,node_version:process.version,inspection:'GET only; no model request, no settings save, no restart',results};
 fs.writeFileSync(path.join(__dirname,'现场核对.json'),JSON.stringify(report,null,2)+'\n');
 const files=[];
 function add(relative){const b=fs.readFileSync(path.join(root,relative));files.push({path:relative.split(path.sep).join('/'),bytes:b.length,sha256:hash(b)});}
 for(const name of fs.readdirSync(root))if(/\.(cjs|md|cmd|ps1)$/.test(name)&&fs.statSync(path.join(root,name)).isFile())add(name);
 for(const name of ['index.html','live-mode.js','studio-model-settings.js','fann-3d.glb','fann-3d.js','fann-motion-controller.js','fann-travel-timing.js'])add(path.join('dist',name));
 fs.writeFileSync(path.join(__dirname,'源文件快照.json'),JSON.stringify({captured_at,files},null,2)+'\n');
 console.log(JSON.stringify(report,null,2));
}
main().catch(e=>{console.error(e.message);process.exitCode=1;});
