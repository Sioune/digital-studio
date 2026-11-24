'use strict';
const https=require('node:https');
const zlib=require('node:zlib');
const {StudioReadError}=require('./studio-errors.cjs');
const MAX_BYTES=1024*1024;

// Negotiate compressed JSON, then apply the existing response budget to the
// decoded document. Compression changes transport only, never task content.
function requestPage(url,token,{signal,requestImpl=https.request,timeoutMs=10000,maxBytes=MAX_BYTES}={}){
 const budget=Number.isInteger(maxBytes)&&maxBytes>0?maxBytes:MAX_BYTES;
 return new Promise((resolve,reject)=>{
  let request,response,decoder,settled=false,wireBytes=0,decodedBytes=0;
  const chunks=[];
  function fail(error){
   if(settled)return;settled=true;
   if(decoder){response?.unpipe(decoder);decoder.destroy()}
   request?.destroy();
   reject(error instanceof StudioReadError?error:new StudioReadError('upstream_network'));
  }
  try{
   request=requestImpl(url,{method:'GET',signal,headers:{authorization:`Bearer ${token}`,accept:'application/json','accept-encoding':'gzip, deflate, br'}},res=>{
    response=res;
    if(res.statusCode!==200){res.on('error',()=>{});res.resume();settled=true;reject(new StudioReadError(({401:'upstream_unauthorized',403:'upstream_forbidden',404:'upstream_not_found',429:'upstream_rate_limited'})[res.statusCode]||'upstream_http_error'));return}
    const encoding=String(res.headers['content-encoding']||'identity').trim().toLowerCase();
    if(!['identity','gzip','deflate','br'].includes(encoding)){fail(new StudioReadError('invalid_schema'));return}
    if(encoding!=='identity')decoder=encoding==='gzip'?zlib.createGunzip():encoding==='br'?zlib.createBrotliDecompress():zlib.createInflate();
    const body=decoder||res;
    res.on('data',chunk=>{wireBytes+=chunk.length;if(wireBytes>budget)fail(new StudioReadError('response_too_large'))});
    res.on('aborted',()=>fail(new StudioReadError('upstream_network')));
    res.on('error',error=>fail(error));
    if(decoder)decoder.on('error',()=>fail(new StudioReadError('invalid_schema')));
    body.on('data',chunk=>{if(settled)return;decodedBytes+=chunk.length;if(decodedBytes>budget){fail(new StudioReadError('response_too_large'));return}chunks.push(chunk)});
    body.on('end',()=>{
     if(settled)return;
     try{const value=JSON.parse(Buffer.concat(chunks).toString('utf8'));settled=true;resolve(value)}catch{fail(new StudioReadError('invalid_schema'))}
    });
    if(decoder)res.pipe(decoder);
   });
   request.setTimeout(timeoutMs,()=>fail(new StudioReadError('upstream_timeout')));
   request.on('error',error=>fail(error));request.end();
  }catch(error){fail(error)}
 });
}
module.exports={requestPage,MAX_BYTES};
