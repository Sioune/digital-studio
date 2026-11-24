(function(root,factory){if(typeof module==='object'&&module.exports)module.exports=factory(require('./studio-assistant.js'));else root.StudioSnapshotChanges=factory(root.StudioAssistant)})(typeof globalThis!=='undefined'?globalThis:this,function(Assistant){
 'use strict';
 const stages=['topics','production','archive','publish','analysis'],feedFor=s=>s==='topics'?'topics':s==='production'?'production':'pipeline';
 const pick=(obj,keys)=>Object.fromEntries(keys.filter(k=>obj?.[k]!==undefined).map(k=>[k,obj[k]]));
 function stable(value){if(Array.isArray(value))return '['+value.map(stable).sort().join(',')+']';if(value&&typeof value==='object')return '{'+Object.keys(value).sort().map(k=>JSON.stringify(k)+':'+stable(value[k])).join(',')+'}';return JSON.stringify(value)}
 function semantic(value){if(Array.isArray(value))return value.map(semantic);if(value&&typeof value==='object')return Object.fromEntries(Object.entries(value).filter(([k])=>!['observed_at','updated_at','received_at','occurred_at','expires_at','heartbeat_at','lease_until'].includes(k)).map(([k,v])=>[k,semantic(v)]));return value}
 function fingerprint(row,f,raw){
  const d=raw?.production_detail,p=f.publication,r=f.sampling_results;
  // Compare each feed's own facts. Enrichment from a differently timed feed
  // can improve the current display but must not invent a source change.
  if(f.stage==='topics'&&raw)return stable({title:raw.title,cover:raw.cover_url||null,...pick(raw,['topic_status','topic_source_status','visibility_state','production_jobs_status']),jobs:(Array.isArray(raw.production_jobs)?raw.production_jobs:[]).map(j=>pick(j,['job_id','topic_id','workspace_section','workspace_sections','label','status','status_label']))});
  return stable({title:raw?.title||row.title,cover:raw?.cover_url||null,...pick(f,['state','label','visual','activity','manual_required']),
   progress:Object.fromEntries(Object.entries(f.progress||{}).map(([k,v])=>[k,pick(v,['state','label','binding_state','waiting_label'])])),
   details:d?semantic(pick(d,['revision','nodes_status','nodes','preview','packaging','deliverables'])):null,
   publication:p?{targets:p.target_platforms,known:p.target_platforms_known,records_known:p.records_known,records:p.records.map(x=>pick(x,['platform','state','reported_status','evidence_level','official_evidence_verified','published_at']))}:null,
   sampling:f.sampling?{known:f.sampling.known,state:f.sampling.state,tasks:f.sampling.tasks.map(t=>pick(t,['id','state','is_current_work','is_due','due_at','metrics_count']))}:null,
   results:r?{known:r.known,groups:r.groups.map(g=>({platform:g.platform,publication_task_id:g.publication_task_id,metrics:g.metrics.map(m=>pick(m,['metric','value','unit','observed_at']))}))}:null});
 }
 function create({retentionMs=120000,flashMs=2600}={}){
  const baseline=new Map(),events=new Map();
  function reset(){baseline.clear();events.clear()}
  function prune(now=Date.now()){let changed=false;for(const [key,event]of events)if(event.until<=now){events.delete(key);changed=true}return changed}
  function observe(snapshot,{now=Date.now()}={}){
   const view=Assistant.project(snapshot,{now});prune(now);
   for(const stage of stages){
    const feed=view.feeds[feedFor(stage)],old=baseline.get(stage);
    if(!feed.known){baseline.delete(stage);for(const [key,event]of events)if(event.stage===stage)events.delete(key);continue}
    const rawRows=new Map((stage==='topics'?snapshot.topics:stage==='production'?snapshot.production:snapshot.works).map(w=>[w.id,w]));
    const stamp=Date.parse(feed.observed_at),rows=new Map(view.rows.filter(r=>r.facts[stage]).map(row=>[row.key,{title:row.title,label:row.facts[stage].label,signature:fingerprint(row,row.facts[stage],rawRows.get(row.id))}]));
    if(old&&stamp<old.stamp)continue;
    const comparable=old&&stamp>old.stamp&&now-old.stamp<=300000;
    for(const [key,row]of rows)if(comparable){const before=old.rows.get(key);if(!before||before.signature!==row.signature){const id=stage+':'+key;events.set(id,{key,stage,title:row.title,kind:before?'changed':'appeared',before_label:before?.label||null,after_label:row.label,detected_at:new Date(now).toISOString(),at:now,until:now+retentionMs,flash_until:now+flashMs})}}
    for(const [key,event]of events)if(event.stage===stage&&!rows.has(event.key))events.delete(key);
    baseline.set(stage,{stamp,rows});
   }
   return view;
  }
  function list(stage,{now=Date.now(),available=true}={}){if(!available)return [];return [...events.values()].filter(e=>e.stage===stage&&e.until>now).sort((a,b)=>b.at-a.at||a.key.localeCompare(b.key))}
  function get(stage,key,options){return list(stage,options).find(e=>e.key===key)||null}
  function deadline(now=Date.now()){const values=[...events.values()].flatMap(e=>[e.until,e.flash_until]).filter(t=>t>now);return values.length?Math.min(...values):null}
  return {observe,reset,prune,list,get,deadline};
 }
 return {create,fingerprint};
});
