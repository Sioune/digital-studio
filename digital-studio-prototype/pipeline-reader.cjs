'use strict';
const {isDeepStrictEqual}=require('node:util');
const {StudioReadError}=require('./studio-errors.cjs');
const {safeCover,safeEntryLinks,safePublicationEntry,safeAnalysisLinks}=require('./studio-media.cjs');
const {samplingDetails}=require('./sampling-reader.cjs');
const {normalizeSampleSeries}=require('./sample-series.cjs');
const {productionFacts}=require('./production-facts.cjs');
const {origin:SOURCE_ORIGIN}=require('./studio-source.cjs');
const URL_BASE=SOURCE_ORIGIN+'/api/v1/studio-read/pipeline';
// A pipeline work now carries reviews, deliverables and sampling history.
// Keep each upstream response under the existing bounded transport budget;
// use more pages rather than requesting one hundred rich works at once.
const PAGE_SIZE=25,MAX_PAGES=100;
const validDate=x=>typeof x==='string'&&Number.isFinite(Date.parse(x));
const stageMap={collection:'topics',selection:'topics',production:'production',owner_review:'production',warehouse:'archive',publication:'publish',sampling:'analysis'};
const states=new Set(['not_started','waiting','in_progress','awaiting_owner','rework','blocked','paused','partial','done','failed','cancelled','not_applicable','unknown']);
const priority={failed:0,blocked:1,paused:2,awaiting_owner:3,rework:4,in_progress:5,waiting:6,partial:7,done:8,cancelled:9,not_started:10,not_applicable:11,unknown:12};
const brief=x=>typeof x==='string'?x.slice(0,300):null;
const nextStep=x=>brief(typeof x==='object'&&x!==null?x.label:x);
// Preserve source node facts without deriving an execution stage from them.
function productionNodes(stages){
 const entries=stages.filter(s=>s?.stage==='production');
 if(entries.length!==1||!Array.isArray(entries[0].nodes))return [];
 const nodes=[];const seen=new Set();
 for(const n of entries[0].nodes){
  if(!n||typeof n.node!=='string'||!n.node||n.node.length>64||seen.has(n.node)||!states.has(n.state))continue;
  seen.add(n.node);nodes.push({node:n.node,label:typeof n.label==='string'&&n.label?n.label.slice(0,48):null,state:n.state,raw_status:brief(n.raw_status),reason:brief(n.reason),updated_at:validDate(n.updated_at)?n.updated_at:null});
  if(nodes.length===32)break;
 }
 return nodes;
}
function selectStage(stages,ids){
 const related=stages.filter(s=>ids.includes(s?.stage));
 // Do not substitute an old completed stage for an active branch whose state
 // or timestamp is missing. Its current state cannot be established safely.
 if(related.some(s=>s.active===true&&(!states.has(s.state)||!validDate(s.updated_at))))return {state:'unknown',active:true,updated_at:null,reason:null,next_step:null};
 const candidates=related.filter(s=>states.has(s.state)&&validDate(s.updated_at));
 if(!candidates.length)return {state:'unknown',active:related.length>0&&related.every(s=>s.active===false)?false:null,updated_at:null,reason:null,next_step:null};
 const active=candidates.filter(s=>s.active===true);
 const chosen=(active.length?active:candidates).slice().sort((a,b)=>active.length?(priority[a.state]-priority[b.state] || Date.parse(b.updated_at)-Date.parse(a.updated_at)):(Date.parse(b.updated_at)-Date.parse(a.updated_at)))[0];
 return {state:chosen.state,active:chosen.active===true?true:related.every(s=>s.active===false)?false:null,updated_at:chosen.updated_at,reason:brief(chosen.blocked_reason)||brief(chosen.reason),next_step:nextStep(chosen.next_step),source:Array.isArray(chosen.source)?chosen.source.filter(x=>typeof x==='string').slice(0,8).map(brief):[]};
}
function recordSamples(platforms){
 const records=[];
 for(const p of platforms)for(const kind of ['collection','followup'])for(const s of (Array.isArray(p?.samples?.[kind])?p.samples[kind]:[])){
  const t=kind==='followup'?s?.sampled_at:s?.observed_at;if(!validDate(t))continue;
  const values=s.metrics&&typeof s.metrics==='object'?Object.entries(s.metrics).filter(([k,v])=>typeof k==='string'&&typeof v==='number'&&Number.isFinite(v)).slice(0,6):[];
  const target=typeof s.target_hours==='number'&&Number.isFinite(s.target_hours)?' T+'+s.target_hours:'';
  records.push({title:String(p.platform||'平台')+(kind==='followup'?' 跟进':' 采样')+target,detail:values.length?values.map(([k,v])=>`${k}: ${v}`).join(' / '):'指标未知',time:t});
 }
 return records.slice(0,20);
}
function convert(item,observed,mapPlatform){
 if(!item||typeof item.work_id!=='string'||!item.work_id||!validDate(item.updated_at)||!Array.isArray(item.stages))throw new StudioReadError('invalid_schema');
 const stages={topics:selectStage(item.stages,['collection','selection']),production:selectStage(item.stages,['production','owner_review']),archive:selectStage(item.stages,['warehouse'])};
 stages.production.nodes=productionNodes(item.stages);
 const review=item.stages.filter(s=>s?.stage==='owner_review'&&s.active===true&&s.state==='awaiting_owner');
 if(review.length===1)stages.production.review_next_step=nextStep(review[0].next_step);
 // A current-version match requires both explicit upstream assertions on the
 // single warehouse stage. Old sources, missing fields, and ambiguity remain
 // unverified even if an earlier artifact was archived.
 if(stages.archive.state==='done') {
  const entries=item.stages.filter(x=>x?.stage==='warehouse');
  const entry=entries.length===1?entries[0]:null;
  stages.archive.version_match=entry?.state==='done'&&entry.version_relation==='current_package'&&entry.current_package_archived===true?'verified':'unknown';
 }
 const publication=item.stages.find(s=>s?.stage==='publication');
 const platformList=Array.isArray(publication?.platforms)?publication.platforms:[];
 const publishStage=selectStage(item.stages,['publication']);const sampleStage=selectStage(item.stages,['sampling']);stages.publish=publishStage;stages.analysis=sampleStage;
 const output={id:item.work_id,title:typeof item.title==='string'&&item.title?item.title:'未命名作品',updated_at:item.updated_at,stages,
  publish:{updated_at:publishStage.updated_at||item.updated_at,target_platforms:[],
   recorded_target_platforms:item.target_platforms?.known===true&&Array.isArray(item.target_platforms.platforms)?item.target_platforms.platforms.filter(x=>typeof x==='string'&&['douyin','wechat_channels','bilibili','kuaishou'].includes(x)):[],platforms:platformList.map(mapPlatform)},
  analysis:{...samplingDetails(item.stages,sampleStage,platformList),updated_at:sampleStage.updated_at||item.updated_at,sample_series:normalizeSampleSeries(item.stages.filter(x=>x?.stage==='publication').length===1?platformList:[]),records:recordSamples(platformList)}};
 const media=safeCover(item);if(media){output.cover_url=media.local_path;Object.defineProperty(output,Symbol.for('studio.cover_meta'),{value:media});}
 const facts=productionFacts(item,observed);if(facts)output.production_detail=facts;
 const urls=safeEntryLinks(item);if(Object.keys(urls).length)output.stage_urls=urls;
 const publicationEntry=safePublicationEntry(item);if(publicationEntry)output.publish.entry=publicationEntry;
 const analysisLinks=safeAnalysisLinks(item);if(analysisLinks.length)output.analysis_links=analysisLinks;
 // Only a unique, source-provided active branch with compatible phase and an
 // explicit stage timestamp can place a robot. Never infer from old records.
 const cur=item.current,active=cur?.active_stages;
 if(cur?.parallel===false&&Array.isArray(active)&&active.length===1&&active[0]&&stageMap[active[0].stage]&&stageMap[cur.phase]===stageMap[active[0].stage]){
  const entry=item.stages.find(x=>x?.stage===active[0].stage&&x.active===true);
  const t=entry?.updated_at;
  if(validDate(t)&&Date.parse(t)<=Date.parse(observed)+60000){const name=stageMap[entry.stage];output.current={stage:name,active_stages:[name],updated_at:t};output.current_stage=name;output.current_stage_updated_at=t;}
 }
 return output;
}
async function readPipeline({token,getPage,now,mapPlatform}){
 const seen=new Set(),all=new Map();let cursor=null,observed=null;
 for(let page=0;page<MAX_PAGES;page++){
  const url=new URL(URL_BASE);url.searchParams.set('limit',String(PAGE_SIZE));if(cursor)url.searchParams.set('cursor',cursor);
  const data=await getPage(url.toString(),token);
  if(data?.schema!=='replit-studio-read-v1'||data.pipeline_schema!=='replit-studio-pipeline-v1'||data.read_only!==true||data.source_system!=='topic-video'||!validDate(data.observed_at)||!Array.isArray(data.works)||Date.parse(data.observed_at)>now()+60000||now()-Date.parse(data.observed_at)>300000)throw new StudioReadError('invalid_schema');
  if(!observed||Date.parse(data.observed_at)<Date.parse(observed))observed=data.observed_at;
  for(const w of data.works){if(!w||typeof w.work_id!=='string'||!w.work_id||!validDate(w.updated_at))throw new StudioReadError('invalid_schema');const prev=all.get(w.work_id);if(!prev||Date.parse(w.updated_at)>Date.parse(prev.updated_at))all.set(w.work_id,w);else if(Date.parse(w.updated_at)===Date.parse(prev.updated_at)&&!isDeepStrictEqual(w,prev))throw new StudioReadError('pagination_error');}
  if(data.next_cursor==null||data.next_cursor==='')return {version:1,status:'ok',observed_at:observed,works:[...all.values()].map(w=>convert(w,observed,mapPlatform))};
  if(typeof data.next_cursor!=='string'||data.next_cursor.length>1024||seen.has(data.next_cursor))throw new StudioReadError('pagination_error');seen.add(data.next_cursor);cursor=data.next_cursor;
 }
 throw new StudioReadError('pagination_error');
}
module.exports={readPipeline};
