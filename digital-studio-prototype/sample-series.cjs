'use strict';

// A trend belongs to one publication task, one metric and one sample kind.
// Keep collection and follow-up records separate; neither is a delta series.
const platforms=new Set(['douyin','wechat_channels','bilibili','kuaishou']);
const idOk=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{1,160}$/.test(x);
const metricOk=x=>typeof x==='string'&&/^[A-Za-z][A-Za-z0-9_]{0,63}$/.test(x);
const stamp=x=>typeof x==='string'&&Number.isFinite(Date.parse(x))?new Date(x).toISOString():null;
const valueOk=x=>typeof x==='number'&&Number.isFinite(x);
const sortText=(a,b)=>a<b?-1:a>b?1:0;

function sampleFact(sample,kind){
 if(!sample||!idOk(sample.sample_id)||kind==='collection'&&(!idOk(sample.collection_task_id)||sample.state!==undefined&&sample.state!=='collected'))return null;
 const time=stamp(kind==='collection'?sample.observed_at:sample.sampled_at);
 if(!time||!sample.metrics||typeof sample.metrics!=='object'||Array.isArray(sample.metrics))return null;
 const metrics=Object.entries(sample.metrics).filter(([metric,value])=>metricOk(metric)&&valueOk(value)).sort(([a],[b])=>sortText(a,b));
 if(!metrics.length)return null;
 return {sample_id:sample.sample_id,collection_task_id:kind==='collection'?sample.collection_task_id:null,time,metrics};
}

function normalizeSampleSeries(rawPlatforms){
 if(!Array.isArray(rawPlatforms))return [];
 const identities=new Map();
 for(const p of rawPlatforms){
  if(!idOk(p?.task_id)||!platforms.has(p.platform))continue;
  if(!identities.has(p.task_id))identities.set(p.task_id,p.platform);
  else if(identities.get(p.task_id)!==p.platform)identities.set(p.task_id,null);
 }
 const samples=new Map();
 for(const p of rawPlatforms){
  if(!idOk(p?.task_id)||!platforms.has(p.platform)||identities.get(p.task_id)!==p.platform)continue;
  for(const kind of ['collection','followup'])for(const raw of Array.isArray(p.samples?.[kind])?p.samples[kind]:[]){
   const fact=sampleFact(raw,kind);if(!fact)continue;
   const key=JSON.stringify([p.platform,p.task_id,kind,fact.sample_id]);
   const signature=JSON.stringify(fact);
   if(!samples.has(key))samples.set(key,{platform:p.platform,publication_task_id:p.task_id,kind,fact,signature});
   else if(samples.get(key)?.signature!==signature)samples.set(key,null);
  }
 }
 // Collection task IDs are also stable identities. A task with conflicting
 // sample records is ambiguous even when it reports different sample IDs.
 const collectionIds=new Map();
 for(const sample of samples.values())if(sample?.kind==='collection'){
  const key=JSON.stringify([sample.platform,sample.publication_task_id,sample.fact.collection_task_id]);
  if(!collectionIds.has(key))collectionIds.set(key,sample.signature);
  else if(collectionIds.get(key)!==sample.signature)collectionIds.set(key,null);
 }
 const groups=new Map();
 for(const sample of samples.values()){
  if(!sample)continue;
  const {platform,publication_task_id,kind,fact}=sample;
  if(kind==='collection'&&collectionIds.get(JSON.stringify([platform,publication_task_id,fact.collection_task_id]))!==sample.signature)continue;
  for(const [metric,value]of fact.metrics){
   const key=JSON.stringify([platform,publication_task_id,metric,kind]);
   if(!groups.has(key))groups.set(key,{platform,publication_task_id,metric,kind,times:new Map()});
   const times=groups.get(key).times;
   if(!times.has(fact.time))times.set(fact.time,value);
   else if(times.get(fact.time)!==value)times.set(fact.time,null);
  }
 }
 return [...groups.values()].map(({times,...identity})=>({...identity,points:[...times].filter(([,value])=>value!==null).sort(([a],[b])=>Date.parse(a)-Date.parse(b)).map(([time,value])=>({time,value}))})).filter(s=>s.points.length>=2).sort((a,b)=>sortText(a.platform,b.platform)||sortText(a.publication_task_id,b.publication_task_id)||sortText(a.kind,b.kind)||sortText(a.metric,b.metric));
}

module.exports={normalizeSampleSeries};
