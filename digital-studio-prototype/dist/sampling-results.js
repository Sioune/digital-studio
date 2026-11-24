(function(root,factory){
 if(typeof module==='object'&&module.exports)module.exports=factory(require('./sampling-state.js'));
 else root.StudioSamplingResults=factory(root.StudioSamplingState);
})(typeof globalThis!=='undefined'?globalThis:this,function(Sampling){
 'use strict';
 const names={plays:'播放',views:'浏览',view_count:'播放',likes:'点赞',comments:'评论',shares:'分享',saves:'收藏',follows:'关注',recommendations:'推荐',recommendation_views:'推荐浏览',completion_rate:'完播率',three_second_rate:'三秒留存率',average_duration:'平均播放时长'};
 const order=Object.keys(names),platforms=['douyin','wechat_channels','bilibili','kuaishou'];
 const countMetrics=new Set(['plays','views','view_count','likes','comments','shares','saves','follows','recommendations','recommendation_views']);
 const id=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{1,160}$/.test(v),date=v=>typeof v==='string'&&Number.isFinite(Date.parse(v));
 function project(analysis){
  if(analysis?.collection_tasks_status!=='known'||!Array.isArray(analysis.collection_tasks))return {known:false,groups:[],unbound_tasks:null};
  const identities=new Map(),byId=new Map();let conflict=false;
  for(const t of analysis.collection_tasks){
   if(!id(t?.id)){conflict=true;break}
   const metrics=t.metrics&&typeof t.metrics==='object'&&!Array.isArray(t.metrics)?Object.fromEntries(Object.entries(t.metrics).filter(([k,v])=>/^[A-Za-z][A-Za-z0-9_]{0,63}$/.test(k)&&typeof v==='number'&&Number.isFinite(v)).sort(([a],[b])=>a.localeCompare(b))):{};
   const task={...Sampling.taskView(t),publication_task_id:id(t.publication_task_id)?t.publication_task_id:null,sample_id:id(t.sample_id)?t.sample_id:null,metrics};
   if(byId.has(t.id)&&JSON.stringify(byId.get(t.id))!==JSON.stringify(task)){conflict=true;break}byId.set(t.id,task);
   if(task.publication_task_id){const old=identities.get(task.publication_task_id);if(old&&old!==task.platform)identities.set(task.publication_task_id,'conflict');else if(!old)identities.set(task.publication_task_id,task.platform)}
  }
  if(conflict)return {known:false,groups:[],unbound_tasks:null};
  const groups=new Map();let unbound=0;
  for(const t of byId.values()){
   if(!t.publication_task_id||!platforms.includes(t.platform)||identities.get(t.publication_task_id)!==t.platform){unbound++;continue}
   if(!groups.has(t.publication_task_id))groups.set(t.publication_task_id,{platform:t.platform,publication_task_id:t.publication_task_id,tasks:[]});groups.get(t.publication_task_id).tasks.push(t);
  }
  const result=[];
  for(const g of groups.values()){
   const summary=Sampling.project({state:analysis.status},{...analysis,collection_tasks:g.tasks},{fresh:true}),points=new Map(),samples=new Map();
   for(const t of g.tasks){if(t.state!=='collected'||!t.sample_id||!date(t.observed_at))continue;const signature=JSON.stringify([new Date(t.observed_at).toISOString(),t.metrics]);if(!samples.has(t.sample_id))samples.set(t.sample_id,signature);else if(samples.get(t.sample_id)!==signature)samples.set(t.sample_id,null)}
   for(const t of g.tasks){if(t.state!=='collected'||!t.sample_id||!date(t.observed_at)||samples.get(t.sample_id)===null)continue;
    for(const [metric,value]of Object.entries(t.metrics)){
     if(!points.has(metric))points.set(metric,new Map());const times=points.get(metric),stamp=new Date(t.observed_at).toISOString(),old=times.get(stamp);
     if(old===undefined)times.set(stamp,{value,time:stamp,target_hours:t.target_hours});
     else if(old===null||old.value!==value)times.set(stamp,null);
     else if(old.target_hours!==t.target_hours)old.target_hours=null;
    }
   }
   const metrics=[];
   for(const [metric,times]of points){const values=[...times.values()].filter(Boolean).sort((a,b)=>Date.parse(a.time)-Date.parse(b.time));if(!values.length)continue;
    const latest=values.at(-1),previous=values.at(-2)||null;
    const difference=previous?latest.value-previous.value:null;
    metrics.push({metric,label:names[metric]||metric,unit:countMetrics.has(metric)?'source_count':'unspecified',value:latest.value,observed_at:latest.time,target_hours:latest.target_hours,point_count:values.length,previous_value:previous?.value??null,previous_observed_at:previous?.time||null,delta:previous&&Number.isFinite(difference)?Number(difference.toPrecision(12)):null});
   }
   metrics.sort((a,b)=>(order.includes(a.metric)?order.indexOf(a.metric):order.length)-(order.includes(b.metric)?order.indexOf(b.metric):order.length)||a.metric.localeCompare(b.metric));
   result.push({...g,metrics,primary:metrics[0]||null,summary});
  }
  result.sort((a,b)=>platforms.indexOf(a.platform)-platforms.indexOf(b.platform)||a.publication_task_id.localeCompare(b.publication_task_id));
  return {known:true,groups:result,unbound_tasks:unbound};
 }
 return {project};
});
