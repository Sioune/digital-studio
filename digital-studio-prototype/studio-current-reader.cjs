'use strict';

const { StudioReadError } = require('./studio-errors.cjs');
const {topicThumbnail}=require('./topic-thumbnail.cjs');
const {origin:ORIGIN}=require('./studio-source.cjs');
const SCHEMA = 'replit-studio-current-state-v1';
const idOk = x => typeof x === 'string' && /^[A-Za-z0-9_-]{1,160}$/.test(x);
const dateOk = x => typeof x === 'string' && Number.isFinite(Date.parse(x));
const text = (x, max=300) => typeof x === 'string' ? x.slice(0,max) : null;
const sections = new Set(['in_progress','completed','published','cancelled']);

// Use only the exact item URL supplied by the source, with matching identity.
function itemLink(raw, path, parameter, id) {
  if(typeof raw !== 'string' || !raw.startsWith('/') || raw.startsWith('//') || !idOk(id)) return undefined;
  try { const u=new URL(raw,ORIGIN); if(u.origin!==ORIGIN || u.pathname!==path || u.hash || u.username || u.password || u.searchParams.size!==1 || u.searchParams.get(parameter)!==id) return undefined; return u.href; } catch { return undefined; }
}

async function readCurrentFeed(resource,{token,getPage,now}) {
  if(!['topics','production'].includes(resource)) throw new StudioReadError('invalid_schema');
  const seenCursors=new Set(),seenIds=new Set(),items=[];let cursor=null,meta=null;
  for(let page=0;page<100;page++) {
    const url=new URL(`/api/v1/studio-read/${resource}`,ORIGIN);url.searchParams.set('limit','100');if(cursor)url.searchParams.set('cursor',cursor);
    const d=await getPage(url.toString(),token);
    if(!d || d.schema!==SCHEMA || d.read_only!==true || d.source_system!=='topic-video' || d.resource!==resource || !dateOk(d.observed_at) || !dateOk(d.snapshot_expires_at) || typeof d.snapshot_id!=='string' || !d.snapshot_id || !Number.isSafeInteger(d.total) || d.total<0 || !Array.isArray(d.items) || typeof d.has_more!=='boolean' || typeof d.end_of_snapshot!=='boolean' || d.has_more===d.end_of_snapshot) throw new StudioReadError('invalid_schema');
    const observed=Date.parse(d.observed_at),expiry=Date.parse(d.snapshot_expires_at);
    if(observed>now()+60000 || now()-observed>300000 || expiry<=observed || expiry<=now()) throw new StudioReadError('invalid_schema');
    if(!meta) meta={snapshot_id:d.snapshot_id,observed_at:d.observed_at,snapshot_expires_at:d.snapshot_expires_at,total:d.total};
    else if(d.snapshot_id!==meta.snapshot_id || d.observed_at!==meta.observed_at || d.snapshot_expires_at!==meta.snapshot_expires_at || d.total!==meta.total) throw new StudioReadError('pagination_error');
    for(const x of d.items){const id=resource==='topics'?x?.topic_id:x?.job_id;if(!idOk(id)||seenIds.has(id))throw new StudioReadError('pagination_error');seenIds.add(id);items.push(x);}
    if(!d.has_more){if(d.next_cursor!=null && d.next_cursor!=='')throw new StudioReadError('pagination_error');if(items.length!==meta.total)throw new StudioReadError('pagination_error');return {...meta,items};}
    if(typeof d.next_cursor!=='string' || !d.next_cursor || d.next_cursor.length>4096 || seenCursors.has(d.next_cursor))throw new StudioReadError('pagination_error');
    seenCursors.add(d.next_cursor);cursor=d.next_cursor;
  }
  throw new StudioReadError('pagination_error');
}

function topicProductionJobs(item){
 const source=item.production_jobs;
 if(!Array.isArray(source))return {production_jobs:[],production_jobs_status:'unknown'};
 const jobs=new Map();let complete=true;
 for(const j of source){
  const relation=[j?.topic_id,j?.topic?.topic_id].filter(x=>x!==undefined&&x!==null);
  if(!idOk(j?.job_id)||!relation.length||relation.some(x=>x!==item.topic_id)){complete=false;continue;}
  const link=itemLink(j.production_url,'/production','job',j.job_id);
  const out={job_id:j.job_id,topic_id:item.topic_id,workspace_section:text(j.workspace_section,48),workspace_sections:Array.isArray(j.workspace_sections)?[...new Set(j.workspace_sections.filter(s=>typeof s==='string').map(s=>s.slice(0,48)))].slice(0,8):[],workspace_badge:text(j.workspace_badge),status:text(j.status),status_label:text(j.status_label),label:text(j.workspace_badge)||text(j.status_label),updated_at:dateOk(j.updated_at)?j.updated_at:null,status_updated_at:dateOk(j.status_updated_at)?j.status_updated_at:null};
  if(link)out.production_url=link;
  const previous=jobs.get(j.job_id);
  if(previous&&JSON.stringify(previous)!==JSON.stringify(out)){complete=false;continue;}
  jobs.set(j.job_id,out);
 }
 return {production_jobs:[...jobs.values()],production_jobs_status:complete?'known':'unknown'};
}

function normalizeTopics(feed) {
 return feed.items.map(x=>{
  if(typeof x.title!=='string'||!x.title||!dateOk(x.updated_at)||!dateOk(x.status_updated_at)||typeof x.status!=='string'||typeof x.visibility_state!=='string')throw new StudioReadError('invalid_schema');
  const stageState=({pending:'waiting',produced:'done',rejected:'cancelled',unknown:'unknown'})[x.status]||'unknown';
  const link=itemLink(x.topic_url,'/','topic',x.topic_id);
  const w={id:x.topic_id,title:x.title,updated_at:x.updated_at,collected_at:dateOk(x.collected_at)?x.collected_at:null,published_at:dateOk(x.published_at)?x.published_at:null,topic_status:x.status,topic_source_status:text(x.source_status),visibility_state:x.visibility_state,...topicProductionJobs(x),
    stages:{topics:{state:stageState,active:x.status==='pending',updated_at:x.status_updated_at}},thumbnail_state:text(x.thumbnail?.state)};
  if(link)w.stage_urls={topics:link};
  const image=topicThumbnail(x);if(image){w.cover_url=`/api/studio/cover/${x.topic_id}/cover_4x3/${image.digest}`;Object.defineProperty(w,Symbol.for('studio.topic_thumbnail_meta'),{value:image});}
  return w;
 });
}

// These optional projections are authored by the source workbench. Missing or
// unfamiliar fields stay unavailable; raw hashes and internal binding data are
// not needed by the display and are not propagated to the browser.
function productionProgress(item){
 const specs={clone:['clone_progress_display',new Set(['current','unknown','not_applicable'])],preview:['preview_progress',new Set(['approved_linked','approved_pending','revise_saved','not_reviewed','historical','not_applicable','unknown'])],execution:['execution_progress',new Set(['queued','running','result_unknown','awaiting_owner_review','approved','completed_waiting_return','blocked','unknown','paused','failed','waiting_executor','preparation','not_applicable'])],owner_review:['owner_review_progress',new Set(['awaiting_owner_review','revision_requested','not_applicable'])]};
 const out={};for(const [key,[source,states]] of Object.entries(specs)){
  const p=item?.[source];if(!p||typeof p!=='object'||Array.isArray(p)||!states.has(p.state))continue;
  out[key]={state:p.state,label:text(p.display_label,200),reason:text(p.reason,400),updated_at:dateOk(p.updated_at)?p.updated_at:null};
  if(key==='clone'||key==='execution')out[key].binding_state=['current','unverified','not_applicable'].includes(p.binding_state)?p.binding_state:'unverified';
  if(key==='clone'){out[key].waiting_label=text(p.waiting_label,200);out[key].retry_label=text(p.retry_label,200);out[key].next_step=text(p.next_step,400)}
 }
 return out;
}

function normalizeProduction(feed, works) {
 const byId=new Map(works.map(w=>[w.id,w]));
 return feed.items.map(x=>{
  if(!dateOk(x.updated_at)||!dateOk(x.status_updated_at)||!sections.has(x.workspace_section)||!Array.isArray(x.workspace_sections)||!x.workspace_sections.length||x.workspace_sections.some(s=>!sections.has(s))||!x.workspace_sections.includes(x.workspace_section)||typeof x.topic?.title!=='string'||!x.topic.title)throw new StudioReadError('invalid_schema');
  const original=byId.get(x.job_id);const inProgress=x.workspace_sections.includes('in_progress');
  const base=original||{id:x.job_id,title:x.topic.title,updated_at:x.updated_at,stages:{}};
  const previous=base.stages?.production||{};
  // Workbench membership is authoritative for membership; detailed stage
  // facts remain source facts and do not imply that an executor is running.
  const stage={...previous,state:inProgress&&previous.state==='done'?'unknown':(previous.state||'unknown'),active:inProgress,updated_at:x.status_updated_at};
  const link=itemLink(x.production_url,'/production','job',x.job_id);
  const result={...base,title:x.topic.title,updated_at:x.updated_at,stages:{...base.stages,production:stage},production_workspace:{section:x.workspace_section,sections:[...new Set(x.workspace_sections)],label:text(x.workspace_badge)||text(x.status_label),status:text(x.status),status_label:text(x.status_label),current_stage:text(x.current_stage),current_stage_reason:text(x.current_stage_reason),execution_condition:text(x.execution_condition),updated_at:x.status_updated_at,progress:productionProgress(x)}};
  if(link)result.stage_urls={...base.stage_urls,production:link};
  return result;
 });
}
module.exports={readCurrentFeed,normalizeTopics,normalizeProduction};
