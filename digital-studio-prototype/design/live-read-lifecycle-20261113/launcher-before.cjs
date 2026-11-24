'use strict';

// Opt-in only: Windows DPAPI CurrentUser protects a single local token. The
// token travels only through anonymous child-process pipes and process memory.
const {spawn}=require('node:child_process');
const fs=require('node:fs/promises');
const path=require('node:path');
const {readValidToken}=require('./启动工作室只读.cjs');
const {createReplitReader}=require('./replit-read.cjs');
const {createStudioServer}=require('./studio-server.cjs');

function storagePath(){
  if(process.platform!=='win32'||!process.env.LOCALAPPDATA) throw Error('加密保存仅支持当前 Windows 用户。');
  return path.join(process.env.LOCALAPPDATA,'DigitalStudioReadOnly','credential.dpapi');
}
function dpapi(data,mode){
  if(!['encrypt','decrypt'].includes(mode))return Promise.reject(Error('操作无效。'));
  const method=mode==='encrypt'?'Protect':'Unprotect';
  const script=`$ErrorActionPreference='Stop'; Add-Type -AssemblyName System.Security; $v=[Console]::In.ReadToEnd(); $b=[Convert]::FromBase64String($v); $o=[System.Security.Cryptography.ProtectedData]::${method}($b,$null,[System.Security.Cryptography.DataProtectionScope]::CurrentUser); [Console]::Out.Write([Convert]::ToBase64String($o))`;
  const encoded=Buffer.from(script,'utf16le').toString('base64');
  return new Promise((resolve,reject)=>{
    const child=spawn('powershell.exe',['-NoLogo','-NoProfile','-NonInteractive','-EncodedCommand',encoded],{stdio:['pipe','pipe','pipe'],windowsHide:true});
    const chunks=[];let size=0;let bad=false;
    child.stdout.on('data',c=>{size+=c.length;if(size>16384){bad=true;child.kill();}else chunks.push(c)});
    child.stderr.resume();
    child.on('error',()=>reject(Error('Windows 加密服务不可用。')));
    child.on('close',code=>{if(code!==0||bad)return reject(Error('Windows 加密处理失败。'));const s=Buffer.concat(chunks).toString('ascii');if(!/^[A-Za-z0-9+/]+={0,2}$/.test(s))return reject(Error('Windows 加密结果无效。'));resolve(Buffer.from(s,'base64'));});
    child.stdin.on('error',()=>{});child.stdin.end(Buffer.from(data).toString('base64'));
  });
}
async function checkDir(dir){await fs.mkdir(dir,{recursive:true});const stat=await fs.lstat(dir);if(!stat.isDirectory()||stat.isSymbolicLink())throw Error('本机授权目录不可用。');}
async function save(token){
  if(!createReplitReader({token}))throw Error('令牌格式不正确。');
  const file=storagePath(),dir=path.dirname(file);await checkDir(dir);
  const encrypted=await dpapi(Buffer.from(token,'utf8'),'encrypt');
  const tmp=path.join(dir,`credential-${process.pid}-${require('node:crypto').randomBytes(8).toString('hex')}.tmp`);
  try{await fs.writeFile(tmp,encrypted,{flag:'wx',mode:0o600});await fs.rename(tmp,file);}finally{await fs.unlink(tmp).catch(()=>{});}
}
async function load(){
  const file=storagePath();const st=await fs.lstat(file);if(!st.isFile()||st.isSymbolicLink()||st.size>16384)throw Error('本机授权文件不可用。');
  return (await dpapi(await fs.readFile(file),'decrypt')).toString('utf8');
}
async function remove(){const file=storagePath();await fs.unlink(file).catch(e=>{if(e.code!=='ENOENT')throw e});}
function selectPort(value){
 if(value===undefined)return 8765;
 if(typeof value!=='string'||!/^\d{1,5}$/.test(value))throw Error('工作室端口无效。');
 const port=Number(value);if(!Number.isInteger(port)||port<1||port>65535)throw Error('工作室端口无效。');return port;
}
async function main(){
 const mode=process.argv[2]||'start';if(!['start','save','delete'].includes(mode)||process.argv.length>3)throw Error('可用操作：save、start、delete。');
 if(mode==='delete'){await remove();console.log('已删除本机加密授权；如需停止网站授权，请同时到网站撤销。');return;}
 const port=selectPort(process.env.STUDIO_PORT);
 let token;
 if(mode==='save'){token=await readValidToken(process.stdin,process.stdout);await save(token);console.log('已使用当前 Windows 用户加密保存。');}
 else {try{token=await load();}catch{throw Error('未找到可用的本机加密授权；请使用 save 重新输入。');}}
 const reader=createReplitReader({token});token=null;if(!reader)throw Error('本机授权无效。');
 const server=createStudioServer({getSnapshot:reader,onAssistantTrace:record=>console.log('FANN_QUERY '+JSON.stringify(record))});server.on('error',e=>{console.error(e.code==='EADDRINUSE'?`端口 ${port} 已被占用，请先关闭旧工作室。`:'工作室启动失败。');process.exitCode=1});
 server.listen(port,'127.0.0.1',()=>console.log(`工作室已启动：http://127.0.0.1:${port}/。保持窗口打开，按 Ctrl+C 停止。`));
}
if(require.main===module)main().catch(e=>{const safe=['请在交互式终端中运行，不能通过管道输入令牌。','已取消。','令牌格式不正确。','未找到可用的本机加密授权；请使用 save 重新输入。','本机授权无效。','可用操作：save、start、delete。','工作室端口无效。'];console.error(safe.includes(e.message)?e.message:'启动或授权处理失败，请检查本机授权和 Windows 用户。');process.exitCode=1});
module.exports={dpapi,save,load,remove,selectPort};
