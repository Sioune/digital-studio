'use strict';
const https=require('node:https');
const PROD='https://topicv.replit.app/api/v1/studio-read/ask';
class RemoteAssistantError extends Error{constructor(code,status){super(code);this.code=code;this.status=status;}}
function requestBody(input){
 const context=input.context,references=[];
 for(const record of context.records)for(const [stage,fact]of Object.entries(record.facts)){
  if(fact.state==='unknown'&&fact.active==null&&!fact.publication?.records_known&&!fact.publication?.target_platforms_known)continue;
  references.push({task_id:record.id,source:({topics:'topic',production:'production',archive:'warehouse',publish:'publication',analysis:'sampling'})[stage],stage,current:fact.active==null?null:fact.active===true,title:record.title,status:fact.state,updated_at:fact.updated_at?new Date(fact.updated_at).toISOString():undefined});
 }
 const currentScreen=context.screen?.label||({topics:'选题工作屏',production:'制作工作屏',archive:'入仓工作屏',publish:'发布工作屏',analysis:'采样分析工作屏'})[input.stage]||'工作室全景，尚未指定单一工作屏';
 return {question:input.question,history:input.history,facts:{observed_at:context.generated_at,source_times:Object.fromEntries(Object.entries(context.source_times).map(([name,f])=>[name,f.observed_at]).filter(([,date])=>date)),context:{...context,current_screen:currentScreen},references}};
}
function mapResponse(value,payload){
 if(value?.schema!=='studio-fann-answer-v1'||typeof value?.answer!=='string'||!Array.isArray(value.references))throw new RemoteAssistantError('invalid_model_response');
 const allowed=new Map(payload.facts.references.map(r=>[[r.source,r.task_id,r.stage].join(':'),r]));
 const refs=value.references.map(ref=>{
  const source=allowed.get([ref?.source,ref?.task_id,ref?.stage].join(':'));
  if(!source)throw new RemoteAssistantError('invalid_model_reference');
  return {key:(source.source==='topic'?'topic:':'work:')+source.task_id,stage:source.stage};
 });
 return {answer:value.answer,refs};
}
function requestAssistant(input,token,{endpoint=PROD,signal,timeoutMs=55000,requestImpl=https.request}={}){
 const payload=requestBody(input),bytes=Buffer.from(JSON.stringify(payload));
 return new Promise((resolve,reject)=>{
  let req,response,timer,settled=false;
  const finish=(error,value)=>{if(settled)return;settled=true;clearTimeout(timer);signal?.removeEventListener('abort',abort);error?reject(error):resolve(value)};
  const fail=error=>{finish(error);req?.destroy(error);response?.destroy(error)};
  const abort=()=>fail(new RemoteAssistantError('question_cancelled'));
  if(signal?.aborted){abort();return}
  try{req=requestImpl(endpoint,{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json',Accept:'application/json','Content-Length':bytes.length}},res=>{
   response=res;const chunks=[];let length=0;
   res.on('data',part=>{length+=part.length;if(length>512*1024)fail(new RemoteAssistantError('answer_too_large'));else chunks.push(part)});
   res.on('error',()=>finish(new RemoteAssistantError('upstream_network')));
   res.on('aborted',()=>finish(new RemoteAssistantError('upstream_network')));
   res.on('end',()=>{
    if(settled)return;
    let value;try{value=JSON.parse(Buffer.concat(chunks).toString('utf8'))}catch{return finish(new RemoteAssistantError('invalid_model_response',res.statusCode))}
    if(res.statusCode!==200){const raw=value?.code||value?.error,code=typeof raw==='string'&&/^[a-z0-9_]{1,80}$/i.test(raw)?raw:'upstream_http';return finish(new RemoteAssistantError(code,res.statusCode))}
    try{finish(null,mapResponse(value,payload))}catch(error){finish(error)}
   });
  })}catch{return finish(new RemoteAssistantError('upstream_network'))}
  req.setTimeout(timeoutMs,()=>fail(new RemoteAssistantError('upstream_timeout')));
  req.on('error',error=>finish(error instanceof RemoteAssistantError?error:new RemoteAssistantError('upstream_network')));
  // Bound DNS, connection and trickling responses by elapsed time as well.
  timer=setTimeout(()=>fail(new RemoteAssistantError('upstream_timeout')),timeoutMs);
  signal?.addEventListener('abort',abort,{once:true});
  if(signal?.aborted){abort();return}req.end(bytes);
 });
}

module.exports={requestAssistant,requestBody,mapResponse,RemoteAssistantError};
