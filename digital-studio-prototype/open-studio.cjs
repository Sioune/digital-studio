'use strict';

// A double-click launcher for this local prototype. Reuse the saved Windows
// account authorization and never stop a process or change system settings.
const http=require('node:http');
const path=require('node:path');
const fs=require('node:fs/promises');
const {spawn}=require('node:child_process');
// This port serves the reader that understands the production progress feed.
// Older studio processes may remain open and are never stopped by the launcher.
const PORT=18810;
const URL=`http://127.0.0.1:${PORT}/`;
const TITLE='数智工作室 | 空间指挥台';

function isStudioPage(status,body){
 const title=typeof body==='string'?body.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i)?.[1]:null;
 return status===200&&typeof title==='string'&&title.replace(/\s+/g,' ').trim()===TITLE;
}

function probeByok({port,timeoutMs}){
 return new Promise(resolve=>{
  let done=false;const finish=value=>{if(!done){done=true;resolve(value)}};
  const req=http.get({hostname:'127.0.0.1',port,path:'/api/studio/assistant/provider',agent:false,headers:{accept:'application/json'}},res=>{
   let size=0;const chunks=[];
   res.on('data',chunk=>{size+=chunk.length;if(size>32768){res.destroy();finish('upgrade-required')}else chunks.push(chunk)});
   res.on('end',()=>{try{const value=JSON.parse(Buffer.concat(chunks).toString('utf8'));finish(res.statusCode===200&&value.transport==='byok'&&value.replit_ai_enabled===false?'studio':'upgrade-required')}catch{finish('upgrade-required')}});
   res.on('error',()=>finish('upgrade-required'));
  });req.setTimeout(timeoutMs,()=>{req.destroy();finish('upgrade-required')});req.on('error',()=>finish('upgrade-required'));
 });
}

function probe({port=PORT,timeoutMs=2000}={}){
 return new Promise(resolve=>{
  let done=false;const finish=value=>{if(!done){done=true;resolve(value)}};
  const req=http.get({hostname:'127.0.0.1',port,path:'/',agent:false,headers:{accept:'text/html'}},res=>{
   let size=0;const chunks=[];
   res.on('data',chunk=>{size+=chunk.length;if(size>512*1024){res.destroy();finish('occupied')}else chunks.push(chunk)});
   res.on('end',()=>{if(!isStudioPage(res.statusCode,Buffer.concat(chunks).toString('utf8')))finish('occupied');else probeByok({port,timeoutMs}).then(finish)});
   res.on('error',()=>finish('occupied'));
  });
  req.setTimeout(timeoutMs,()=>{req.destroy();finish('occupied')});
  req.on('error',error=>finish(error.code==='ECONNREFUSED'?'absent':'occupied'));
 });
}

async function launchSavedStudio(){
 const dir=path.join(__dirname,'launcher-logs');await fs.mkdir(dir,{recursive:true});
 const stamp=new Date().toISOString().replace(/[:.]/g,'-');
 const outPath=path.join(dir,`studio-${PORT}-${stamp}.out.log`),errPath=path.join(dir,`studio-${PORT}-${stamp}.err.log`);
 const out=await fs.open(outPath,'wx'),err=await fs.open(errPath,'wx');
 const env={...process.env,STUDIO_PORT:String(PORT)};delete env.STUDIO_READ_TOKEN;
 let child;
 try{
  child=spawn(process.execPath,[path.join(__dirname,'安全保存并启动.cjs'),'start'],{cwd:__dirname,env,detached:true,windowsHide:true,stdio:['ignore',out.fd,err.fd]});
  await new Promise((resolve,reject)=>{child.once('spawn',resolve);child.once('error',reject)});
 }finally{await out.close();await err.close()}
 child.unref();
 return {child,errPath};
}

function openBrowser(){
 return new Promise((resolve,reject)=>{
  const child=spawn('explorer.exe',[URL],{detached:true,windowsHide:true,stdio:'ignore'});
  child.once('spawn',()=>{child.unref();resolve()});child.once('error',reject);
 });
}

async function ensureStudio({check=probe,start=launchSavedStudio,open=openBrowser,wait=ms=>new Promise(r=>setTimeout(r,ms)),attempts=80}={}){
 const initial=await check();
 if(initial==='upgrade-required')throw Error(`检测到 ${PORT} 的旧版工作室，未打开旧问答后台。请先关闭旧工作室服务，再重新启动 BYOK 新版。`);
 if(initial==='occupied')throw Error(`端口 ${PORT} 已被其他应用占用，或服务未返回工作室页面。没有停止任何进程。`);
 if(initial==='studio'){await open();return 'opened'}
 console.log('正在使用已保存的授权启动工作室……');
 const launched=await start();
 for(let i=0;i<attempts;i++){
  const status=await check();
  if(status==='upgrade-required')throw Error(`工作室页面已响应，但 BYOK 新版后台尚未就绪。请核对启动的是当前项目版本；未停止任何进程。`);
  if(status==='studio'){await open();return 'started'}
  if(status==='occupied')throw Error(`端口 ${PORT} 已被占用，但未返回工作室页面。没有停止任何进程。`);
  if(launched.child.exitCode!==null&&launched.child.exitCode!==undefined)throw Error(`工作室未能启动，请查看启动日志：${launched.errPath}`);
  await wait(250);
 }
 throw Error(`工作室尚未启动，请查看启动日志：${launched.errPath}`);
}

async function main(){
 if(process.argv.slice(2).length){console.error('请直接双击“一键打开工作室.cmd”。');return 1}
 if(process.platform!=='win32'){console.error('这个启动器用于当前 Windows 工作室。');return 1}
 try{const result=await ensureStudio();console.log(result==='started'?'工作室已启动并打开。':'工作室已打开。');return 0}
 catch(error){console.error(error.message||'工作室启动失败。');return 1}
}
if(require.main===module)main().then(code=>{process.exitCode=code});
module.exports={PORT,URL,TITLE,isStudioPage,probe,ensureStudio};
