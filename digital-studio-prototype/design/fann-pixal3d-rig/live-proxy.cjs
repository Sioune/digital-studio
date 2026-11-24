'use strict';

const {StudioReadError,SAFE_CODES}=require('../../studio-errors.cjs');

// Preserve only the fixed public error codes from the local studio; never copy
// arbitrary upstream error text into the preview response.
async function liveRequest(url,{fetchImpl=fetch,timeoutMs=30000}={}){
 let response;
 try{
  const port=Number(process.env.STUDIO_PREVIEW_SOURCE_PORT || 18768);
  if(!Number.isInteger(port)||port<1||port>65535)throw new Error('Invalid preview source port');
  response=await fetchImpl(`http://127.0.0.1:${port}`+url,{
   cache:'no-store',signal:AbortSignal.timeout(timeoutMs),
  });
 }catch(error){
  throw new StudioReadError(error?.name==='TimeoutError'||error?.name==='AbortError'?'upstream_timeout':'upstream_network');
 }
 if(!response.ok){
  let code='unavailable';
  try{const body=await response.json();if(SAFE_CODES.has(body?.code))code=body.code}catch{}
  throw new StudioReadError(code);
 }
 return response;
}

module.exports={liveRequest};
