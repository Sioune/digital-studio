'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {load}=require('../../安全保存并启动.cjs'),{createReplitReader}=require('../../replit-read.cjs'),{createAssistantService}=require('../../studio-assistant-service.cjs');
(async()=>{
 let token=await load(),models=0,reads=0;const reader=createReplitReader({token});token=null;
 const ask=createAssistantService({getSnapshot:options=>{reads++;return reader(options)},complete:()=>{models++;throw Error('model_must_not_be_invoked')}}),results=[];
 for(const [question,source,expected]of [
  ['选题有多少条？','topics',s=>s.topics.length],
  ['现在有多少个在制作？','production',s=>s.production.filter(w=>(w.production_workspace?.sections||[w.production_workspace?.section]).includes('in_progress')).length],
  ['入仓作品有多少部？','pipeline',s=>s.works.length]
 ]){
  const started=Date.now(),a=await ask({question}),raw=a.studio_snapshot;assert.equal(a.answer_origin,'source_statistics');assert.equal(a.model_invoked,false);assert.equal(a.statistics.available,true);assert.equal(a.statistics.count,expected(raw));assert.equal(models,0);
  results.push({question,source,count:a.statistics.count,expected_from_full_source:expected(raw),source_observed_at:a.statistics.source_observed_at,elapsed_ms:Date.now()-started,independent_source_status:{topics:raw.topics_status,production:raw.production_status,pipeline:raw.pipeline_status},text:a.text});
 }
 const report={checked_at:new Date().toISOString(),verification_scope:'in_process_core_with_real_read_only_source_not_running_local_ui',read_calls:reads,model_calls:models,replit_ai_called:false,results};
 fs.writeFileSync(path.join(__dirname,'real-source-results.json'),JSON.stringify(report,null,2));console.log(JSON.stringify(report));
})().catch(e=>{console.error('Real source verification incomplete: '+(e.code||e.name));process.exitCode=1});
