(function(root,factory){if(typeof module==='object'&&module.exports)module.exports=factory(require('./studio-assistant.js'));else root.StudioSearch=factory(root.StudioAssistant)})(typeof globalThis!=='undefined'?globalThis:this,function(Assistant){
 'use strict';
 const order=['topics','production','archive','publish','analysis'],normalize=v=>String(v||'').normalize('NFKC').toLocaleLowerCase();
 const rank=f=>f.activity===true?(f.visual==='blocked'?0:f.manual_required?1:f.visual==='review'?2:f.visual==='running'?3:4):f.state==='done'?5:f.state==='unknown'?8:6;
 function create(snapshot,options){
  const view=Assistant.project(snapshot,options),works=new Map(view.works.map(w=>[w.id,{...w,search_titles:[...new Set([w.title,...w.search_titles||[]])]}])),topics=[];
  for(const t of view.topics){const ids=[...new Set(t.facts.topics.job_ids||[])],related=ids.map(id=>works.get(id)).filter(Boolean);for(const w of related)w.search_titles=[...new Set([...w.search_titles,t.title])];if(!t.facts.topics.linkage_known||!ids.length||related.length!==ids.length)topics.push(t)}
  const records=[...works.values(),...topics].map(row=>{const facts=Object.values(row.facts),primary=facts.slice().sort((a,b)=>rank(a)-rank(b)||order.indexOf(a.stage)-order.indexOf(b.stage))[0];return {...row,primary_stage:primary?.stage,priority:primary?rank(primary):9,recent:Math.max(0,...facts.flatMap(f=>[f.updated_at,f.collected_at,f.published_at]).map(d=>Date.parse(d)||0)),normalized_titles:[...new Set([row.title,...row.search_titles||[]])].map(title=>({title,text:normalize(title)}))}});
  function find(query,{limit=12}={}){
   const q=normalize(query).trim().slice(0,200),words=q.split(/\s+/).filter(Boolean),matches=[];
   for(const row of records){const exactId=q===normalize(row.id)||q===normalize(row.key),title=row.normalized_titles.find(t=>words.every(word=>t.text.includes(word)));if(!q||exactId||title){const matched_title=title?.title||row.title,score=exactId?100:q&&normalize(matched_title)===q?90:q?60:0;matches.push({...row,matched_title,score})}}
   matches.sort((a,b)=>b.score-a.score||a.priority-b.priority||b.recent-a.recent||a.key.localeCompare(b.key));
   return {rows:matches.slice(0,Math.max(0,Math.floor(limit)||0)),matched_count:matches.length,total_records:records.length,raw_counts:{topics:view.topics.length,works:view.works.length},feeds:view.feeds};
  }
  return {view,find};
 }
 return {create};
});
