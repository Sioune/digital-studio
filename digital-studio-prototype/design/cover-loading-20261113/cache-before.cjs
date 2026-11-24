'use strict';
const {spawn}=require('node:child_process');
const path=require('node:path');

// The subprocess receives only image bytes; credentials stay in the parent.
// Pillow is optional: if it is absent or a conversion fails, show the source.
function thumbnail(image){
 return new Promise(resolve=>{
  let child;try{child=spawn('python',[path.join(__dirname,'cover-thumbnail.py')],{windowsHide:true,stdio:['pipe','pipe','ignore']})}catch{return resolve(image)}
  const chunks=[];let size=0,done=false;
  const finish=value=>{if(done)return;done=true;clearTimeout(timer);resolve(value)};
  const timer=setTimeout(()=>{child.kill();finish(image)},15000);timer.unref();
  child.on('error',()=>finish(image));
  child.stdout.on('data',chunk=>{size+=chunk.length;if(size>image.body.length){child.kill();finish(image)}else chunks.push(chunk)});
  child.on('close',code=>{const body=Buffer.concat(chunks);finish(code===0&&body.length>0&&body.length<image.body.length?{...image,body,contentType:'image/webp'}:image)});
  child.stdin.on('error',()=>{});child.stdin.end(image.body);
 });
}

function createCoverCache({transform=thumbnail,maxBytes=24*1024*1024,maxEntries=80,concurrency=2}={}){
 const cache=new Map(),pending=new Map(),queue=[];let bytes=0,active=0;
 function runNext(){while(active<concurrency&&queue.length){active++;const task=queue.shift();Promise.resolve().then(task.run).then(task.resolve,task.reject).finally(()=>{active--;runNext()})}}
 function schedule(run){return new Promise((resolve,reject)=>{queue.push({run,resolve,reject});runNext()})}
 async function get(key,load){
  if(cache.has(key)){const value=cache.get(key);cache.delete(key);cache.set(key,value);return value}
  if(pending.has(key))return pending.get(key);
  const promise=schedule(async()=>{
   const original=await load();let value;
   try{value=await transform(original)}catch{value=original}
   if(!value||!Buffer.isBuffer(value.body)||!['image/png','image/jpeg','image/webp'].includes(value.contentType))value=original;
   if(value.body.length<=maxBytes&&maxEntries>0){
    while(cache.size>=maxEntries||bytes+value.body.length>maxBytes){const oldest=cache.keys().next().value;bytes-=cache.get(oldest).body.length;cache.delete(oldest)}
    cache.set(key,value);bytes+=value.body.length;
   }
   return value;
  });pending.set(key,promise);try{return await promise}finally{pending.delete(key)}
 }
 return {get};
}
module.exports={createCoverCache,thumbnail};
