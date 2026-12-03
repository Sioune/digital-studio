'use strict';
const {origin:ORIGIN}=require('./studio-source.cjs');
const MAX_BYTES=10*1024*1024;
const idOk=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{1,160}$/.test(x);
const digestOk=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const mimeOk=x=>['image/png','image/jpeg','image/webp'].includes(x);
function safeCover(item){
 // User selected landscape covers. Never stretch, crop or substitute 3:4.
 const c=item?.covers?.cover_4x3, kind=c?.kind, binding=c?.binding;
 // The source is the authority for current version and review. Locally check
 // only work identity, transport shape and safe image bounds.
 if(!idOk(item?.work_id)||kind!=='cover_4x3'||!digestOk(c?.sha256)||!mimeOk(c?.content_type)||!Number.isSafeInteger(c?.byte_size)||c.byte_size<1||c.byte_size>MAX_BYTES||binding?.work_id!==item.work_id)return null;
 let u;try{u=new URL(c.url,ORIGIN)}catch{return null}
 const expected=`/api/v1/studio-read/pipeline/${encodeURIComponent(item.work_id)}/covers/${kind}`;
 if(u.origin!==ORIGIN||u.username||u.password||u.hash||u.pathname!==expected||u.searchParams.size!==1||u.searchParams.get('sha256')!==c.sha256)return null;
 return {work_id:item.work_id,kind,sha256:c.sha256,content_type:c.content_type,byte_size:c.byte_size,upstream_path:u.pathname+u.search,local_path:`/api/studio/cover/${encodeURIComponent(item.work_id)}/${kind}/${c.sha256}`};
}
function safePublicationEntry(item){
 const entry=item?.entry_links?.publication,target=entry?.target,identity=item?.identity;
 if(typeof entry?.url!=='string'||!entry.url.startsWith('/')||entry.url.startsWith('//')||!idOk(item?.work_id)||!target||!identity)return null;
 let url;try{url=new URL(entry.url,ORIGIN)}catch{return null}
 if(url.origin!==ORIGIN||url.pathname!=='/publishing'||url.username||url.password||url.hash||url.searchParams.size!==1)return null;
 const [key,value]=[...url.searchParams][0];if(!idOk(value))return null;
 if(key==='job_id'){
  if(target.job_id!==value||identity.job_id!==value||item.work_id!==value)return null;
 }else if(key==='warehouse_item_id'){
  if(target.warehouse_item_id!==value||!Array.isArray(item.warehouse_items)||item.warehouse_items.filter(x=>x?.warehouse_item_id===value).length!==1)return null;
 }else if(key==='task_id'){
  const platforms=Array.isArray(item.stages)?item.stages.filter(s=>s?.stage==='publication').flatMap(s=>Array.isArray(s.platforms)?s.platforms:[]):[];
  if(!Array.isArray(target.publication_task_ids)||target.publication_task_ids.filter(id=>id===value).length!==1||!Array.isArray(identity.publication_task_ids)||identity.publication_task_ids.filter(id=>id===value).length!==1||platforms.filter(p=>p?.task_id===value).length!==1)return null;
 }else return null;
 return {url:url.href,work_id:item.work_id,identity_type:key,identity_value:value};
}
function safeEntryLinks(item){
 const result={},entries=item?.entry_links||{},id=item?.identity||{},stages=[['topics','topic','/','topic','topic_id'],['production','production','/production','job','job_id'],['archive','warehouse','/warehouse','item','warehouse_item_id'],['analysis','analytics','/data/legacy','video_id',null]];
 for(const [to,from,path,key,targetKey] of stages){
  const e=entries[from];if(typeof e?.url!=='string'||!e.url.startsWith('/')||e.url.startsWith('//'))continue;
  let u;try{u=new URL(e.url,ORIGIN)}catch{continue}
  const value=u.searchParams.get(key);if(u.origin!==ORIGIN||u.pathname!==path||u.username||u.password||u.hash||u.searchParams.size!==1||!idOk(value))continue;
  if(targetKey&&e.target?.[targetKey]!==value)continue;
  if(to==='topics'&&id.topic_id!==value)continue;
  if(to==='production'&&(id.job_id!==value||item.work_id!==value))continue;
  if(to==='archive'){
   const found=(item.warehouse_items||[]).filter(w=>w?.warehouse_item_id===value);
   if(found.length!==1)continue;
  }
  if(to==='analysis'){
   if(!Array.isArray(e.entries)||e.entries.length!==1||e.entries[0]?.url!==e.url||!idOk(e.entries[0]?.publication_task_id)||!(id.publication_task_ids||[]).includes(e.entries[0].publication_task_id))continue;
  }
  result[to]=u.href;
 }
 const publication=safePublicationEntry(item);if(publication)result.publish=publication.url;
 return result;
}
function safeAnalysisLinks(item){
 const entries=item?.entry_links?.analytics?.entries,taskIds=item?.identity?.publication_task_ids;
 const stages=Array.isArray(item?.stages)?item.stages.filter(s=>s?.stage==='publication'):[];
 if(!Array.isArray(entries)||!Array.isArray(taskIds)||stages.length!==1||!Array.isArray(stages[0].platforms))return [];
 const links=new Map();
 for(const entry of entries){
  const platform=entry?.platform,taskId=entry?.publication_task_id;
  if(!idOk(platform)||!idOk(taskId)||!taskIds.includes(taskId))continue;
  if(stages[0].platforms.filter(p=>p?.task_id===taskId&&p.platform===platform).length!==1)continue;
  if(typeof entry.url!=='string'||!entry.url.startsWith('/')||entry.url.startsWith('//'))continue;
  let url;try{url=new URL(entry.url,ORIGIN)}catch{continue}
  if(url.origin!==ORIGIN||url.pathname!=='/data/legacy'||url.username||url.password||url.hash||url.searchParams.size!==1||!idOk(url.searchParams.get('video_id')))continue;
  const key=platform+'\0'+taskId,previous=links.get(key);
  // Repeated identical entries collapse. Conflicting data-page targets for
  // the same source task stay unavailable rather than choosing one of them.
  if(previous&&previous.url!==url.href)links.set(key,null);
  else if(!links.has(key))links.set(key,{platform,publication_task_id:taskId,url:url.href});
 }
 return [...links.values()].filter(Boolean);
}
function dimensions(body,mime){
 try{
  if(mime==='image/png'&&body.length>=24&&body.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))&&body.toString('ascii',12,16)==='IHDR')return [body.readUInt32BE(16),body.readUInt32BE(20)];
  if(mime==='image/jpeg'&&body.length>=4&&body[0]===0xff&&body[1]===0xd8){let p=2;while(p+4<=body.length){if(body[p++]!==0xff)return null;while(body[p]===0xff)p++;const m=body[p++];if(m===0xd9||m===0xda)return null;if(m===0x01||(m>=0xd0&&m<=0xd7))continue;const n=body.readUInt16BE(p);if(n<2||p+n>body.length)return null;if(m>=0xc0&&m<=0xcf&&![0xc4,0xc8,0xcc].includes(m)){if(n<7)return null;return [body.readUInt16BE(p+5),body.readUInt16BE(p+3)]}p+=n}return null}
  if(mime==='image/webp'&&body.length>=30&&body.toString('ascii',0,4)==='RIFF'&&body.toString('ascii',8,12)==='WEBP'&&body.readUInt32LE(4)+8<=body.length){const k=body.toString('ascii',12,16);if(k==='VP8X')return [body.readUIntLE(24,3)+1,body.readUIntLE(27,3)+1];if(k==='VP8L'&&body[20]===0x2f){const b=body.readUInt32LE(21);return [(b&0x3fff)+1,((b>>>14)&0x3fff)+1]}if(k==='VP8 '&&body[23]===0x9d&&body[24]===0x01&&body[25]===0x2a)return [body.readUInt16LE(26)&0x3fff,body.readUInt16LE(28)&0x3fff]}
 }catch{}return null;
}
function verifyImage(body,mime,expected){
 if(!Buffer.isBuffer(body)||body.length!==expected.byte_size||!mimeOk(mime)||mime!==expected.content_type)return false;
 const d=dimensions(body,mime);return !!d&&d.every(n=>Number.isInteger(n)&&n>=16&&n<=8192)&&d[0]>d[1]&&d[0]*d[1]<=40000000;
}
module.exports={safeCover,safeEntryLinks,safePublicationEntry,safeAnalysisLinks,verifyImage,MAX_BYTES,ORIGIN};
