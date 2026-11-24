'use strict';
const fs=require('node:fs/promises'),path=require('node:path'),os=require('node:os');
const {createHash,randomBytes}=require('node:crypto');
const types=['image/webp','image/jpeg','image/png'];
function defaultCoverDirectory(){return path.join(process.env.LOCALAPPDATA||path.join(os.homedir(),'.cache'),'DigitalStudioReadOnly','covers-v1')}
function createDiskCoverCache({directory,maxBytes=64*1024*1024,maxEntries=512,maxEntryBytes=2*1024*1024}={}){
 const root=path.resolve(directory),entries=new Map();let bytes=0,initializing,serial=Promise.resolve();
 const filename=key=>createHash('sha256').update(key).digest('hex')+'.thumb';
 const forget=name=>{const old=entries.get(name);if(old){bytes-=old;entries.delete(name)}};
 const remember=(name,size)=>{forget(name);entries.set(name,size);bytes+=size};
 async function evict(extra=0){while(entries.size&&(entries.size+(extra?1:0)>maxEntries||bytes+extra>maxBytes)){
  const name=entries.keys().next().value;await fs.unlink(path.join(root,name)).catch(()=>{});forget(name);
 }}
 async function init(){
  if(!initializing)initializing=(async()=>{await fs.mkdir(root,{recursive:true});const files=await fs.readdir(root);
   const found=await Promise.all(files.filter(f=>/^[a-f0-9]{64}\.thumb$/.test(f)).map(async name=>{try{const s=await fs.stat(path.join(root,name));return s.isFile()?{name,size:s.size,time:s.mtimeMs}:null}catch{return null}}));
   for(const f of found.filter(Boolean).sort((a,b)=>a.time-b.time))remember(f.name,f.size);await evict();
  })();return initializing;
 }
 async function get(key){
  try{await init();const name=filename(key),file=path.join(root,name),stat=await fs.stat(file);if(!stat.isFile()||stat.size<2||stat.size>maxEntryBytes+1)return null;
   const data=await fs.readFile(file),contentType=types[data[0]];if(!contentType||data.length<2||data.length>maxEntryBytes+1)return null;
   remember(name,data.length);const when=new Date();fs.utimes(file,when,when).catch(()=>{});return {body:data.subarray(1),contentType};
  }catch{return null}
 }
 async function set(key,image){
  if(!image||!Buffer.isBuffer(image.body)||!image.body.length||image.body.length>maxEntryBytes||!types.includes(image.contentType)||maxEntries<1||image.body.length+1>maxBytes)return;
  const write=async()=>{let temporary;try{await init();const name=filename(key),body=Buffer.concat([Buffer.from([types.indexOf(image.contentType)]),image.body]);
   forget(name);await evict(body.length);temporary=path.join(root,`${name}.${process.pid}.${randomBytes(6).toString('hex')}.tmp`);
   await fs.writeFile(temporary,body,{flag:'wx'});await fs.rename(temporary,path.join(root,name));temporary=null;remember(name,body.length);
  }catch{}finally{if(temporary)await fs.unlink(temporary).catch(()=>{})}};
  serial=serial.then(write,write);await serial;
 }
 return {get,set};
}
module.exports={createDiskCoverCache,defaultCoverDirectory};
