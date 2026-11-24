'use strict';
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
function requestAssistant(){
 return Promise.reject(new RemoteAssistantError('replit_ai_disabled'));
}

module.exports={requestAssistant,requestBody,mapResponse,RemoteAssistantError};
