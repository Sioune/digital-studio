(function(root,factory){
 if(typeof module==='object'&&module.exports)module.exports=factory();
 else root.StudioPublicationState=factory();
})(typeof globalThis!=='undefined'?globalThis:this,function(){
 'use strict';
 const names={douyin:'抖音',wechat_channels:'微信视频号',bilibili:'哔哩哔哩',kuaishou:'快手'};
 const domains={douyin:['douyin.com'],wechat_channels:['channels.weixin.qq.com'],bilibili:['bilibili.com'],kuaishou:['kuaishou.com']};
 const text=(v,n=160)=>typeof v==='string'&&v.trim()?v.trim().slice(0,n):null;
 const date=v=>typeof v==='string'&&Number.isFinite(Date.parse(v))?v:null;
 function official(p){
  if(p?.status!=='published'||p.conflict===true||p.official_evidence_verified!==true||!text(p.external_post_id)||!date(p.published_at))return false;
  try{const u=new URL(p.platform_url);return u.protocol==='https:'&&!u.username&&!u.password&&!u.port&&(domains[p.name]||[]).some(d=>u.hostname===d||u.hostname.endsWith('.'+d))}catch{return false}
 }
 // Input is the adapter's normalized read model. A receipt remains a receipt;
 // neither a green marker nor its record timestamp establishes public time.
 function record(p){
  const name=text(p?.name)||'unknown',reported=text(p?.reported_status,40)||'unknown';
  let state='unknown',visual='unknown',label='待核对';
  const verified=official(p);
  if(reported==='failed'||p?.status==='failed'){state='failed';visual='blocked';label='失败'}
  else if(reported==='blocked'||p?.status==='blocked'){state='blocked';visual='blocked';label='阻塞'}
  else if(verified){state='published';visual='done';label='已公开（已核验）'}
  else if(reported==='published'&&['executor_reported','owner_reported'].includes(p?.evidence_level)){
   state='published';visual='done';label=p.evidence_level==='executor_reported'?'已发布（执行器回执）':'已发布（站内回执）';
  }else if(p?.conflict!==true&&p?.status!=='unknown'){
   if(p?.status==='published'){state='published';visual='done';label='已发布（站内记录）'}
   else if(p?.status==='submitted'){state='processing';visual='running';label='处理中'}
   else if(p?.status==='review'){state='review';visual='review';label='待处理'}
   else if(p?.status==='waiting'){state='waiting';visual='review';label='等待中'}
  }
  return {platform:name,platform_label:names[name]||name,state,visual,label,reported_status:reported,
   evidence_level:['platform_verified','executor_reported','owner_reported','none'].includes(p?.evidence_level)?p.evidence_level:'none',
   official_evidence_verified:verified,updated_at:date(p?.updated_at),published_at:verified?date(p.published_at):null};
 }
 function project(pub){
  const recordsKnown=Array.isArray(pub?.platforms),records=(recordsKnown?pub.platforms:[]).map(record);
  const rawTargets=Array.isArray(pub?.recorded_target_platforms)&&pub.recorded_target_platforms.length?pub.recorded_target_platforms:pub?.target_platforms;
  const targetsKnown=Array.isArray(rawTargets)&&rawTargets.length>0&&new Set(rawTargets).size===rawTargets.length&&rawTargets.every(p=>Object.hasOwn(names,p));
  const targetPlatforms=targetsKnown?rawTargets.slice():[],rank={blocked:0,review:1,running:2,unknown:3,done:4},groups=new Map();
  for(const r of records){let g=groups.get(r.platform);if(!g){g={platform:r.platform,label:r.label,visual:r.visual,labels:[],count:0,verified:0};groups.set(r.platform,g)}g.count++;g.verified+=r.official_evidence_verified?1:0;if(!g.labels.includes(r.label))g.labels.push(r.label);if(rank[r.visual]<rank[g.visual]){g.label=r.label;g.visual=r.visual}}
  const missing=targetPlatforms.filter(p=>!groups.has(p)),ambiguous=targetPlatforms.filter(p=>groups.get(p)?.count>1);
  for(const p of missing)groups.set(p,{platform:p,label:'目标平台记录未提供',visual:'unknown',labels:['目标平台记录未提供'],count:0,verified:0});
  const views=[...groups.values()].map(g=>({...g,label:g.count>1?g.label+'（'+g.count+' 条记录：'+g.labels.join('、')+'）':g.label}));
  const complete=targetsKnown&&recordsKnown?targetPlatforms.every(p=>{const g=groups.get(p);return g?.count===1&&g.visual==='done'}):null;
  const verified=targetsKnown&&recordsKnown?targetPlatforms.every(p=>{const g=groups.get(p);return g?.count===1&&g.verified===1}):null;
  return {records_known:recordsKnown,records,target_platforms_known:targetsKnown,target_platforms:targetPlatforms,groups:views,
   summary:{record_count:recordsKnown?records.length:null,platform_count:recordsKnown?new Set(records.map(r=>r.platform)).size:null,
    target_count:targetsKnown?targetPlatforms.length:null,missing_targets:missing,ambiguous_targets:ambiguous,
    reported_published:recordsKnown?records.filter(r=>r.state==='published').length:null,
    verified_public:recordsKnown?records.filter(r=>r.official_evidence_verified).length:null,
    failed_or_blocked:recordsKnown?records.filter(r=>r.visual==='blocked').length:null,
    processing:recordsKnown?records.filter(r=>r.visual==='running').length:null,
    waiting_or_review:recordsKnown?records.filter(r=>r.visual==='review').length:null,
    unknown:recordsKnown?records.filter(r=>r.visual==='unknown').length:null,
    all_targets_reported_published:complete,all_targets_verified_public:verified}};
 }
 return {record,project};
});
