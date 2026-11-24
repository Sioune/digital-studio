'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),{createReplitReader}=require('../replit-read.cjs'),{StudioReadError}=require('../studio-errors.cjs');
const Feed=require('../dist/feed-state.js'),Assistant=require('../dist/studio-assistant.js'),{buildContext}=require('../studio-assistant-service.cjs');
const stamp='2026-11-13T00:00:00Z',now=()=>Date.parse(stamp),expiry='2026-11-13T00:05:00Z';
const topic={topic_id:'topic-one',title:'独立选题',status:'pending',source_status:'pending',visibility_state:'visible',updated_at:stamp,status_updated_at:stamp,production_jobs:[],topic_url:'/?topic=topic-one'};
const production={job_id:'one',topic_id:'topic-one',workspace_section:'in_progress',workspace_sections:['in_progress'],workspace_badge:'成片包装待本人审核',status:'approved',status_label:'已批准',updated_at:stamp,status_updated_at:stamp,topic:{topic_id:'topic-one',title:'独立制作任务'},production_url:'/production?job=one'};
const page=(resource,items)=>({schema:'replit-studio-current-state-v1',source_system:'topic-video',read_only:true,resource,observed_at:stamp,snapshot_id:'s-'+resource,snapshot_expires_at:expiry,total:items.length,items,has_more:false,end_of_snapshot:true,next_cursor:null});
const key=url=>new URL(url).pathname.split('/').at(-1);
function reader({pipelineError='upstream_network',topics=true,prod=true,legacy=false}={}){return createReplitReader({token:'sr_synthetic_independent_token',now,getPage:async url=>{const k=key(url);if(k==='pipeline')throw new StudioReadError(pipelineError);if(k==='works'&&legacy)throw new StudioReadError('upstream_not_found');if(k==='topics'&&topics)return page(k,[topic]);if(k==='production'&&prod)return page(k,[production]);throw new StudioReadError('upstream_network')}})}
test('pipeline failure retains only current independent facts and declares workflow totals unknown',async()=>{
 const s=await reader()();assert.equal(s.pipeline_status,'unavailable');assert.equal(s.pipeline_observed_at,null);assert.equal(Feed.get(s,'pipeline',{now:now()}).known,false);assert.equal(Feed.get(s,'production',{now:now()}).known,true);
 const view=Assistant.project(s,{now:now()});assert.equal(view.available,true);assert.equal(view.topics.length,1);assert.equal(view.works[0].facts.production.activity,true);assert.equal(view.works[0].facts.archive,undefined);assert.equal(view.works[0].facts.publish,undefined);
 const c=buildContext(s,{now:now(),screen:{surface:'focus',stage:'archive'}}).context;assert.equal(c.counts.production.current,1);assert.equal(c.counts.workflows.total,null);assert.equal(c.screen.available,false);assert.equal(c.screen.matched_count,null);assert.equal(c.source_times.pipeline.available,false);
});
test('a valid topic-only source still has its facts, but total source failure remains a failure',async()=>{
 const s=await reader({prod:false})();assert.equal(s.production_status,'unavailable');assert.equal(s.topics_status,'ok');const c=buildContext(s,{now:now()}).context;assert.equal(c.counts.topics.total,1);assert.equal(c.counts.production.current,null);assert.equal(c.counts.workflows.total,null);
 await assert.rejects(reader({prod:false,topics:false})(),{code:'upstream_network'});
});
test('a missing pipeline and failing legacy interface can still use the independent current feeds',async()=>{
 const s=await reader({pipelineError:'upstream_not_found',legacy:true})();assert.equal(s.pipeline_status,'unavailable');assert.equal(s.production_status,'ok');assert.equal(s.topics.length,1);
});
test('explicitly failed or malformed pipeline metadata cannot expose retained workflow rows or turn an empty list into a known zero',()=>{
 for(const extra of [{pipeline_status:'unavailable',pipeline_observed_at:stamp},{pipeline_status:'ok',pipeline_observed_at:null},{pipeline_status:'unexpected',pipeline_observed_at:stamp}]){const s={version:1,status:'ok',observed_at:stamp,works:[{id:'old',title:'旧入仓作品',stages:{archive:{state:'done',updated_at:stamp}}}],...extra};const v=Assistant.project(s,{now:now()});assert.equal(v.feeds.pipeline.known,false);assert.equal(v.works.length,0)}
 assert.equal(Feed.get({status:'ok',observed_at:stamp,works:[]},'pipeline',{now:now()}).known,true,'older internal snapshots without the extension remain supported');
});
test('pipeline and independent feeds expire on their own source times instead of inheriting one another’s age',()=>{
 const old=new Date(now()-301000).toISOString(),s={status:'ok',observed_at:old,pipeline_status:'ok',pipeline_observed_at:stamp,works:[],topics_status:'ok',topics_observed_at:old,topics:[],production_status:'ok',production_observed_at:stamp,production:[]};assert.equal(Feed.get(s,'pipeline',{now:now()}).known,true);assert.equal(Feed.get(s,'topics',{now:now()}).known,false);assert.equal(Feed.any(s,{now:now()}),true);
});

test('Fann projects workflow events using the workflow observation, even if another source is older',()=>{
 const old=new Date(now()-180000).toISOString(),event=new Date(now()-10000).toISOString();
 const s={status:'ok',observed_at:old,pipeline_status:'ok',pipeline_observed_at:stamp,works:[{id:'fresh',title:'刚入仓的作品',stages:{archive:{state:'done',active:false,updated_at:event},publish:{state:'in_progress',active:true,updated_at:event},analysis:{state:'waiting',active:true,updated_at:event}},publish:{platforms:[{name:'douyin',reported_status:'failed'}]}}],topics_status:'ok',topics_observed_at:old,topics:[]};
 const v=Assistant.project(s,{now:now()}),f=v.works[0].facts;
 assert.equal(f.archive.state,'done');assert.equal(f.archive.observed_at,stamp);assert.equal(f.publish.state,'in_progress');assert.equal(f.publish.visual,'blocked');assert.equal(f.analysis.state,'waiting');
 const model=buildContext(s,{now:now()}).context.records[0];assert.equal(model.facts.archive.state,'done');assert.equal(model.facts.publish.attention.reason,'current_platform_failure');
 const expired={...s,observed_at:stamp,pipeline_observed_at:new Date(now()-301000).toISOString()};assert.equal(Assistant.project(expired,{now:now()}).works.length,0,'a fresh independent source cannot revive an expired workflow');
});
test('a non-returning source has its own deadline and cannot hold successful independent facts indefinitely',{timeout:3000},async()=>{
 const signals=[];const read=createReplitReader({token:'sr_synthetic_independent_token',now,feedTimeoutMs:25,getPage:async(url,_token,{signal})=>{signals.push({key:key(url),signal});if(key(url)==='topics')return new Promise(()=>{});if(key(url)==='pipeline')return {schema:'replit-studio-read-v1',pipeline_schema:'replit-studio-pipeline-v1',source_system:'topic-video',read_only:true,observed_at:stamp,works:[],next_cursor:null};return page('production',[production])}});
 const s=await read();assert.equal(s.pipeline_status,'ok');assert.equal(s.production_status,'ok');assert.equal(s.topics_status,'unavailable');assert.equal(signals.find(s=>s.key==='topics').signal.reason.code,'upstream_timeout');assert.equal(s.production.length,1);
 const pipelineHang=createReplitReader({token:'sr_synthetic_independent_token',now,feedTimeoutMs:25,getPage:async url=>key(url)==='pipeline'?new Promise(()=>{}):page(key(url),key(url)==='topics'?[topic]:[production])});const partial=await pipelineHang();assert.equal(partial.pipeline_status,'unavailable');assert.equal(partial.pipeline_error,'upstream_timeout');assert.equal(partial.topics_status,'ok');
});
test('legacy fallback retains current feeds that already arrived, and its own hang cannot discard them',{timeout:3000},async()=>{
 for(const hang of [false,true]){const read=createReplitReader({token:'sr_synthetic_independent_token',now,feedTimeoutMs:40,getPage:async url=>{const k=key(url);if(k==='pipeline')throw new StudioReadError('upstream_not_found');if(k==='works'){if(hang)return new Promise(()=>{});await new Promise(r=>setTimeout(r,10));return {schema:'replit-studio-read-v1',source_system:'topic-video',read_only:true,observed_at:stamp,works:[],next_cursor:null}}return page(k,k==='topics'?[topic]:[production])}});const s=await read();assert.equal(s.production_status,'ok');assert.equal(s.topics_status,'ok');assert.equal(s.pipeline_status,hang?'unavailable':'ok');}
});
