'use strict';

const https=require('node:https');
const dns=require('node:dns/promises');
const net=require('node:net');
const {createHash}=require('node:crypto');
const {StudioReadError}=require('./studio-errors.cjs');
const MAX_BYTES=15*1024*1024;
const IMAGE_TYPES=new Set(['image/jpeg','image/png','image/webp']);

function publicAddress(address){
 if(net.isIP(address)===4){const p=address.split('.').map(Number);return p[0]!==0&&p[0]!==10&&p[0]!==127&&p[0]<224&&!(p[0]===169&&p[1]===254)&&!(p[0]===172&&p[1]>=16&&p[1]<=31)&&!(p[0]===192&&p[1]===168)&&!(p[0]===100&&p[1]>=64&&p[1]<=127)}
 if(net.isIP(address)===6){const a=address.toLowerCase();if(a.startsWith('::ffff:'))return publicAddress(a.slice(7));return !['::','::1'].includes(a)&&!a.startsWith('fc')&&!a.startsWith('fd')&&!/^fe[89ab]/.test(a)&&!a.startsWith('ff')}
 return false;
}
function sourceUrl(value){
 if(typeof value!=='string'||value.length>4096)return null;
 try{const u=new URL(value);if(u.protocol!=='https:'||u.username||u.password||u.port&&u.port!=='443'||u.hostname==='localhost'||u.hostname.endsWith('.localhost')||u.hostname.endsWith('.local')||net.isIP(u.hostname)&&!publicAddress(u.hostname))return null;u.hash='';return u}catch{return null}
}
function topicThumbnail(item){
 const t=item?.thumbnail;
 // Source media classifications are authoritative: do not send a video or
 // interactive audio page to an image element, or substitute invented art.
 if(t?.state!=='available'||t.media_type!=='image')return null;
 const url=sourceUrl(t.url);if(!url)return null;
 return {source_url:url.href,digest:createHash('sha256').update(url.href).digest('hex')};
}
async function requestTopicThumbnail(source,redirects=0){
 const url=sourceUrl(source);if(!url||redirects>3)throw new StudioReadError('invalid_schema');
 let records;try{records=await dns.lookup(url.hostname,{all:true})}catch{throw new StudioReadError('upstream_network')}
 if(!records.length||records.some(x=>!publicAddress(x.address)))throw new StudioReadError('invalid_schema');
 const chosen=records.find(x=>x.family===4)||records[0];
 return new Promise((resolve,reject)=>{
  const req=https.request(url,{method:'GET',headers:{accept:'image/webp,image/png,image/jpeg'},lookup:(_name,opts,cb)=>opts?.all?cb(null,[chosen]):cb(null,chosen.address,chosen.family)},res=>{
   if([301,302,303,307,308].includes(res.statusCode)){const location=res.headers.location;res.resume();if(typeof location!=='string'){reject(new StudioReadError('upstream_http_error'));return}let next;try{next=new URL(location,url)}catch{reject(new StudioReadError('invalid_schema'));return}requestTopicThumbnail(next.href,redirects+1).then(resolve,reject);return}
   if(res.statusCode!==200){res.resume();reject(new StudioReadError('upstream_http_error'));return}
   const contentType=(res.headers['content-type']||'').split(';')[0].trim().toLowerCase();
   if(!IMAGE_TYPES.has(contentType)){res.resume();reject(new StudioReadError('invalid_schema'));return}
   const chunks=[];let size=0;
   res.on('data',c=>{size+=c.length;if(size>MAX_BYTES){req.destroy(new StudioReadError('response_too_large'));return}chunks.push(c)});
   res.on('end',()=>size?resolve({body:Buffer.concat(chunks),contentType}):reject(new StudioReadError('invalid_schema')));
   res.on('error',()=>reject(new StudioReadError('upstream_network')));
  });
  req.setTimeout(10000,()=>req.destroy(new StudioReadError('upstream_timeout')));
  req.on('error',e=>reject(e instanceof StudioReadError?e:new StudioReadError('upstream_network')));req.end();
 });
}
module.exports={topicThumbnail,requestTopicThumbnail,publicAddress,sourceUrl};
