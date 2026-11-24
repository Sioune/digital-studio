(function(root,factory){
 if(typeof module==='object'&&module.exports)module.exports=factory();
 else root.StudioSampleSeries=factory();
})(typeof globalThis!=='undefined'?globalThis:this,function(){
 'use strict';
 const order=['douyin','wechat_channels','bilibili','kuaishou'];
 const platforms={douyin:{mark:'抖',label:'抖音',color:'#76e0dd'},wechat_channels:{mark:'视',label:'视频号',color:'#efc979'},bilibili:{mark:'哔',label:'哔哩哔哩',color:'#98c5fc'},kuaishou:{mark:'快',label:'快手',color:'#f1a382'}};
 const metricOrder=['plays','views','view_count','likes','comments','shares','saves','follows','completion_rate'];
 const metricLabels={plays:'播放',views:'浏览',view_count:'播放',likes:'点赞',comments:'评论',shares:'分享',saves:'收藏',follows:'关注',completion_rate:'完播率',three_second_rate:'三秒留存率',average_duration:'平均播放时长',recommendations:'推荐',recommendation_views:'推荐浏览'};
 const idOk=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{1,160}$/.test(x);
 const metricOk=x=>typeof x==='string'&&/^[A-Za-z][A-Za-z0-9_]{0,63}$/.test(x);
 const stamp=x=>typeof x==='string'&&Number.isFinite(Date.parse(x))?new Date(x).toISOString():null;
 const sortText=(a,b)=>a<b?-1:a>b?1:0;
 const metricRank=x=>metricOrder.includes(x)?metricOrder.indexOf(x):metricOrder.length;

 function project(rawSeries,{width=100,height=26,padding=2}={}){
  if(!Array.isArray(rawSeries))return [];
  width=Number.isFinite(width)&&width>0?width:100;height=Number.isFinite(height)&&height>0?height:26;padding=Number.isFinite(padding)&&padding>=0?Math.min(padding,width/3,height/3):2;
  const identities=new Map();
  for(const raw of rawSeries){if(!idOk(raw?.publication_task_id)||!Object.hasOwn(platforms,raw.platform))continue;if(!identities.has(raw.publication_task_id))identities.set(raw.publication_task_id,raw.platform);else if(identities.get(raw.publication_task_id)!==raw.platform)identities.set(raw.publication_task_id,null)}
  const groups=new Map();
  for(const raw of rawSeries){
   if(!idOk(raw?.publication_task_id)||!Object.hasOwn(platforms,raw.platform)||identities.get(raw.publication_task_id)!==raw.platform||!metricOk(raw.metric)||!['collection','followup'].includes(raw.kind)||!Array.isArray(raw.points))continue;
   const key=JSON.stringify([raw.platform,raw.publication_task_id,raw.metric,raw.kind]);
   if(!groups.has(key))groups.set(key,{platform:raw.platform,publication_task_id:raw.publication_task_id,metric:raw.metric,kind:raw.kind,times:new Map()});
   const times=groups.get(key).times;
   for(const point of raw.points){const time=stamp(point?.time),value=point?.value;if(!time||typeof value!=='number'||!Number.isFinite(value))continue;if(!times.has(time))times.set(time,value);else if(times.get(time)!==value)times.set(time,null)}
  }
  const valid=[...groups.values()].map(({times,...identity})=>({...identity,points:[...times].filter(([,value])=>value!==null).sort(([a],[b])=>Date.parse(a)-Date.parse(b)).map(([time,value])=>({time,value}))})).filter(s=>s.points.length>=2);
  const result=[];
  for(const platform of order){
   const candidates=valid.filter(s=>s.platform===platform).sort((a,b)=>(a.kind==='collection'?0:1)-(b.kind==='collection'?0:1)||metricRank(a.metric)-metricRank(b.metric)||Date.parse(b.points.at(-1).time)-Date.parse(a.points.at(-1).time)||sortText(a.metric,b.metric)||sortText(a.publication_task_id,b.publication_task_id));
   if(!candidates.length)continue;
   const source=candidates[0],timeMin=Date.parse(source.points[0].time),timeMax=Date.parse(source.points.at(-1).time),valueMin=Math.min(0,...source.points.map(p=>p.value)),valueMax=Math.max(0,...source.points.map(p=>p.value)),span=valueMax-valueMin;
   const coordinates=source.points.map(p=>({x:padding+(Date.parse(p.time)-timeMin)/(timeMax-timeMin)*(width-padding*2),y:span?height-padding-(p.value-valueMin)/span*(height-padding*2):height/2}));
   result.push({...source,...platforms[platform],metric_label:metricLabels[source.metric]||source.metric,latest:{...source.points.at(-1)},point_count:source.points.length,polyline:coordinates.map(p=>`${Number(p.x.toFixed(3))},${Number(p.y.toFixed(3))}`).join(' '),coordinates,width,height,domain:{time_min:source.points[0].time,time_max:source.points.at(-1).time,value_min:valueMin,value_max:valueMax}});
  }
  return result;
 }
 return {project};
});
