'use strict';
const fs=require('node:fs'),path=require('node:path');
const {load}=require('../../安全保存并启动.cjs');
const {buildContext,modelAnswer}=require('../../studio-assistant-service.cjs');
const {requestAssistant,requestBody}=require('../../studio-assistant-remote.cjs');
const endpoint='https://3c7870ed-0b2e-45fd-a88e-f7ba8e46fbc5-00-2at0venjw2dzh.sisko.replit.dev/api/v1/studio-read/ask';
(async()=>{
 const response=await fetch('http://127.0.0.1:18810/api/studio/live');if(!response.ok)throw Error('source_unavailable');
 const snapshot=await response.json(),{view,context}=buildContext(snapshot),question=process.argv[2]||'现在有多少个在制作？';
 const input={question,history:[],stage:'production',context},body=requestBody(input);
 console.log(JSON.stringify({phase:'sending',records:context.records.length,references:body.facts.references.length,bytes:Buffer.byteLength(JSON.stringify(body))}));
 const token=await load(),start=Date.now(),model=await requestAssistant(input,token,{endpoint}),answer=modelAnswer(model,view,context);
 const report={question,ms:Date.now()-start,text:answer.text,refs:answer.refs,cards:answer.cards,feed_times:answer.feed_times};
 fs.writeFileSync(path.join(__dirname,'dev-model-check.json'),JSON.stringify(report,null,2));console.log(JSON.stringify(report));
})().catch(e=>{console.error(JSON.stringify({error:e.code||'check_failed',status:e.status||null}));process.exitCode=1});
