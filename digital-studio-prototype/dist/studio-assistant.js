(function(root,factory){
 if(typeof module==='object'&&module.exports)module.exports=factory(require('./pipeline-state.js'),require('./sampling-state.js'),require('./production-detail.js'),require('./work-attention.js'),require('./publication-state.js'),require('./sampling-results.js'),require('./feed-state.js'));
 else root.StudioAssistant=factory(root.StudioPipelineState,root.StudioSamplingState,root.StudioProductionDetail,root.StudioWorkAttention,root.StudioPublicationState,root.StudioSamplingResults,root.StudioFeedState);
})(typeof globalThis!=='undefined'?globalThis:this,function(Pipeline,Sampling,ProductionDetail,WorkAttention,Publication,SamplingResults,FeedState){
 'use strict';
 const stages=['topics','production','archive','publish','analysis'];
 const names={topics:'选题池',production:'选题制作',archive:'视频归仓',publish:'平台发布',analysis:'发布后采样'};
 const platformNames={douyin:'抖音',bilibili:'哔哩哔哩',kuaishou:'快手',wechat_channels:'视频号'};
 const idOk=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{1,160}$/.test(x);
 const dateOk=x=>typeof x==='string'&&Number.isFinite(Date.parse(x));
 const nonempty=x=>typeof x==='string'&&x.trim()?x.trim():null;
 function isSmallTalk(value){const plain=typeof value==='string'?value.replace(/[\s？?！!。]/g,''):'';return /^(?:你好|您好|嗨|在吗|谢谢|你是谁|你叫什么|你能做什么|你会什么|你有什么用|我能问什么|怎么用你)$/.test(plain)}
 const normalize=x=>String(x||'').normalize('NFKC').toLocaleLowerCase().replace(/\s+/g,'');
 function fresh(time,now){const value=dateOk(time)?Date.parse(time):NaN;return Number.isFinite(value)&&value<=now+60000&&now-value<=300000}
 function time(value){return dateOk(value)?new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(new Date(value))+' 北京时间':'未知'}
 function workspaceVisual(label){
  if(!nonempty(label))return {state:'unknown',visual:'unknown',manual_required:false};
  if(/阻塞|失败|错误|异常/.test(label))return {state:'blocked',visual:'blocked',manual_required:false};
  if(/待本人审核|待本人审阅|待本人审片|待审核|待审片|需本人审核|需本人确认/.test(label))return {state:'awaiting_owner',visual:'review',manual_required:true};
  if(/正在制作|制作中|制作进行中|执行中|正在生成|正在处理/.test(label))return {state:'in_progress',visual:'running',manual_required:false};
  if(/已批准|等待|待接续|待领取|待准备|待执行|待开始|待处理/.test(label))return {state:'waiting',visual:'review',manual_required:false};
  return {state:'unknown',visual:'unknown',manual_required:false};
 }
 function sourceUrl(raw,path,key,identity){
  if(typeof raw!=='string')return null;
  try{const u=new URL(raw);if(u.origin!=='https://topicv.replit.app'||u.username||u.password||u.hash||u.pathname!==path||u.searchParams.size!==1||!idOk(u.searchParams.get(key))||identity&&u.searchParams.get(key)!==identity)return null;return u.href}catch{return null}
 }
 function taskLinks(work,stage){
  const result=[],add=(url,label,extra={})=>{if(url&&!result.some(x=>x.url===url))result.push({stage,work_id:work.id,label,url,...extra})};
  const raw=work.stage_urls?.[stage];
  if(stage==='topics')add(sourceUrl(raw,'/','topic',work.id),'打开选题原页');
  if(stage==='production')add(sourceUrl(raw,'/production','job',work.id),'打开制作任务');
  if(stage==='archive')add(sourceUrl(raw,'/warehouse','item'),'打开对应入仓记录');
  if(stage==='publish'){
   const entry=work.publish?.entry;if(entry?.work_id===work.id&&entry.url===raw&&['job_id','warehouse_item_id','task_id'].includes(entry.identity_type)&&(entry.identity_type!=='job_id'||entry.identity_value===work.id))add(sourceUrl(raw,'/publishing',entry.identity_type,entry.identity_value),'打开作品发布任务');
  }
  if(stage==='analysis'){
   const groups=new Map();
   for(const entry of Array.isArray(work.analysis_links)?work.analysis_links:[]){
    if(!entry||!Object.hasOwn(platformNames,entry.platform)||!idOk(entry.publication_task_id))continue;
    const url=sourceUrl(entry.url,'/data/legacy','video_id');if(!url)continue;
    const key=entry.platform+':'+entry.publication_task_id,old=groups.get(key);
    if(old&&old.url!==url)groups.set(key,null);else if(!groups.has(key))groups.set(key,{...entry,url});
   }
   for(const entry of groups.values())if(entry)add(entry.url,'打开'+platformNames[entry.platform]+'数据页',{platform:entry.platform,publication_task_id:entry.publication_task_id});
   // An older adapter can provide a single exact data-page link directly.
   if(!groups.size)add(sourceUrl(raw,'/data/legacy','video_id'),'打开对应数据页');
  }
  return result;
 }
 function membership(work){const ws=work?.production_workspace;return Array.isArray(ws?.sections)?ws.sections:[ws?.section].filter(Boolean)}
 function productionFact(work,observed,now){
  const ws=work.production_workspace||{},sections=membership(work),current=sections.includes('in_progress');
  let label=nonempty(ws.label)||nonempty(ws.status_label)||'制作阶段未知',status=workspaceVisual(label);
  if(current&&status.visual!=='blocked'&&ws.progress?.owner_review?.state==='awaiting_owner_review')status={state:'awaiting_owner',visual:'review',manual_required:true};
  else if(current&&status.visual!=='blocked'&&ws.progress?.owner_review?.state==='revision_requested')status={state:'rework',visual:'review',manual_required:true};
  if(status.visual!=='blocked'&&!['awaiting_owner','rework'].includes(status.state)&&Pipeline.executorWorking({observed_at:observed},work,now)){
   status={state:'in_progress',visual:'running',manual_required:false};if(label==='制作阶段未知')label='执行中';
  }
  if(!current){if(sections.includes('completed')||sections.includes('published'))status={state:'done',visual:'done',manual_required:false};else if(sections.includes('cancelled'))status={state:'cancelled',visual:'unknown',manual_required:false};else status={state:'unknown',visual:'unknown',manual_required:false};}
  const detail=work.production_detail&&ProductionDetail?ProductionDetail.project(work,{now}):null,attention=WorkAttention?.project(work,'production',{activity:current,observed_at:observed,now,detail});
  return {stage:'production',...status,visual:attention?.visual||status.visual,label,activity:current,attention,progress:ws.progress||{},updated_at:dateOk(ws.updated_at)?ws.updated_at:null,observed_at:observed,links:taskLinks(work,'production'),detail};
 }
 function pipelineFact(snapshot,work,stage,now){
  const p=Pipeline.project(snapshot,work,now).stages[stage],raw=work.stages?.[stage];
  const activity=typeof raw?.active==='boolean'?raw.active:Pipeline.project(snapshot,work,now).current?.stage===stage?true:null;
  let label=p.label,visual=p.visual;
  if(stage==='publish'&&p.state==='done'){
   const platforms=Array.isArray(work.publish?.platforms)?work.publish.platforms:[];
   const targets=Array.isArray(work.publish?.recorded_target_platforms)&&work.publish.recorded_target_platforms.length?work.publish.recorded_target_platforms:work.publish?.target_platforms;
   const verified=Publication?.project(work.publish).summary.all_targets_verified_public===true;
   label=verified?'目标平台公开已核验':platforms.some(x=>x?.reported_status==='published'&&x.evidence_level==='executor_reported')?'站内发布完成（执行器回执）':'站内发布完成';
  }
  if(activity!==true&&p.state!=='done'&&p.state!=='unknown'){visual='unknown';label=(activity===false?'历史：':'活动待核：')+label;}
  const attention=WorkAttention?.project(work,stage,{activity,observed_at:snapshot.observed_at,now});if(attention)visual=attention.visual;
  return {stage,state:p.state,label,visual,activity,attention,manual_required:activity===true&&p.state==='awaiting_owner',updated_at:p.updated_at,observed_at:snapshot.observed_at,links:taskLinks(work,stage),...(stage==='publish'&&Publication?{publication:Publication.project(work.publish)}:{})};
 }
 function topicMembership(work,jobs=work?.production_jobs){
  const raw=Array.isArray(jobs)?jobs:[],valid=raw.filter(j=>idOk(j?.job_id)&&j.topic_id===work?.id),linked=[...new Map(valid.map(j=>[j.job_id,j])).values()];
  const known=work?.production_jobs_status==='known'&&Array.isArray(jobs)&&valid.length===raw.length;
  const sections=j=>[j.workspace_section,...(Array.isArray(j.workspace_sections)?j.workspace_sections:[])].filter(Boolean);
  const current=linked.filter(j=>sections(j).includes('in_progress')),membersKnown=known&&linked.every(j=>sections(j).length>0&&sections(j).every(s=>['in_progress','completed','published','cancelled'].includes(s)));
  return {topic_status:work?.topic_status||'unknown',linkage_known:known,job_count:linked.length,current_jobs_known:membersKnown,current_job_count:current.length>0||membersKnown?current.length:null,unlinked_pending:known&&!linked.length&&work?.topic_status==='pending'};
 }
 function topicFact(work,observed,productionById,productionObserved){
  const jobs=Array.isArray(work.production_jobs)?work.production_jobs.filter(j=>idOk(j?.job_id)&&j.topic_id===work.id):[];
  const known=work.production_jobs_status==='known',pool=({pending:'待处理',produced:'已标记制作',rejected:'已拒绝'})[work.topic_status]||'状态未知';
  const canUseProduction=dateOk(productionObserved)&&dateOk(observed)&&Date.parse(productionObserved)>=Date.parse(observed);
  const resolved=jobs.map(j=>{const ws=canUseProduction?productionById.get(j.job_id)?.production_workspace:null;return ws?{...j,workspace_section:ws.section,workspace_sections:ws.sections}:j});
  let progress=known&&!jobs.length?(work.topic_status==='pending'?'未关联制作':'未记录关联制作'):'制作关联待核';
  if(jobs.length){
   progress=jobs.map(j=>{const ws=canUseProduction?productionById.get(j.job_id)?.production_workspace:null,base=nonempty(ws?.label)||nonempty(ws?.status_label)||nonempty(j.label)||'已有制作任务',p=ws?.progress||{},current=(Array.isArray(ws?.sections)?ws.sections:[ws?.section]).includes('in_progress');const extra=current?[p.owner_review,p.execution?.binding_state==='current'?p.execution:null,p.clone?.binding_state==='current'?p.clone:null,p.preview].find(x=>x&&!['unknown','not_applicable','historical','not_reviewed'].includes(x.state)&&nonempty(x.label)&&x.label!==base):null;return extra?base+' · '+extra.label:base}).join('；')+(known?'':'；关联尚未完整核实');
  }
  return {stage:'topics',state:work.topic_status||'unknown',label:pool+' · '+progress,visual:'unknown',activity:false,manual_required:false,updated_at:dateOk(work.stages?.topics?.updated_at)?work.stages.topics.updated_at:null,collected_at:dateOk(work.collected_at)?work.collected_at:null,published_at:dateOk(work.published_at)?work.published_at:null,observed_at:observed,links:taskLinks(work,'topics'),job_ids:jobs.map(j=>j.job_id),...topicMembership(work,resolved)};
 }
 function samplingFact(snapshot,work,now){
  const base=pipelineFact(snapshot,work,'analysis',now);
  if(work.analysis?.kind!=='publication_sampling')return {...base,tasks_known:false,tasks:[]};
  const v=Sampling.project({state:base.state},work.analysis,{fresh:fresh(snapshot.observed_at,now)});
  let visual=base.visual,activity=base.activity,label=v.label;
  if(v.state==='not_applicable'){visual='unknown';activity=false}
  else if(v.current_failed>0){visual='blocked';activity=true}
  else if(v.due>0){visual='review';activity=true}
  else if(base.activity!==true&&v.state!=='done'){visual='unknown';if(v.historical_failed>0)label='历史采样存在失败或缺失';else if(base.activity===false&&v.state!=='unknown')label='历史：'+label;}
  if(!v.known)label+=' · 任务详情未知';
  else if(v.current_unknown)label+=' · 活动待核 '+v.current_unknown+' 项';
  else if(v.due_unknown)label+=' · 到期待核 '+v.due_unknown+' 项';
  return {...base,state:v.state,label,visual,activity,manual_required:false,tasks_known:v.known,tasks:v.tasks,sampling:v,sampling_results:SamplingResults?SamplingResults.project(work.analysis):null};
 }
 function uniqueRows(rows){const byId=new Map();for(const w of rows||[])if(w&&idOk(w.id)&&typeof w.title==='string'&&!byId.has(w.id))byId.set(w.id,w);return byId}
 function project(snapshot,{now=Date.now(),mode='live'}={}){
  const feeds=Object.fromEntries(['pipeline','topics','production'].map(kind=>[kind,FeedState.get(snapshot,kind,{now})]));
  const pipelineSnapshot={observed_at:feeds.pipeline.observed_at};
  const worksById=feeds.pipeline.known?uniqueRows(snapshot.works):new Map(),productionById=feeds.production.known?uniqueRows(snapshot.production):new Map();
  // Independent workbench facts override only their own stage. A subsequent
  // pipeline/archive traversal must never overwrite the current production.
  for(const [id,w]of productionById){const old=worksById.get(id)||{};worksById.set(id,{...old,id,title:w.title,search_titles:[old.title,w.title].filter(x=>typeof x==='string'&&x),updated_at:w.updated_at,cover_url:w.cover_url||old.cover_url,production_workspace:w.production_workspace,production_detail:w.production_detail||old.production_detail,stages:{...old.stages,production:w.stages?.production},stage_urls:{...old.stage_urls,production:w.stage_urls?.production}});}
  const works=[];
  for(const work of worksById.values()){
   const facts={};
   if(productionById.has(work.id))facts.production=productionFact(work,feeds.production.observed_at,now);
   if(feeds.pipeline.known&&Array.isArray(snapshot.works)&&snapshot.works.some(x=>x.id===work.id)){
    for(const stage of ['archive','publish'])facts[stage]=pipelineFact(pipelineSnapshot,work,stage,now);
    facts.analysis=samplingFact(pipelineSnapshot,work,now);
   }
   works.push({key:'work:'+work.id,id:work.id,title:work.title,search_titles:work.search_titles||[work.title],cover_url:work.cover_url,kind:'work',facts});
  }
  const topics=feeds.topics.known?[...uniqueRows(snapshot.topics).values()].map(work=>({key:'topic:'+work.id,id:work.id,title:work.title,cover_url:work.cover_url,kind:'topic',facts:{topics:topicFact(work,feeds.topics.observed_at,productionById,feeds.production.observed_at)}})):[];
  const rows=[...topics,...works],attention=[],failures=[];
  for(const row of works)for(const fact of Object.values(row.facts)){
   if(fact.activity===true&&fact.visual==='blocked')failures.push({row,fact});
   if(fact.activity===true&&fact.visual==='review'&&(fact.stage!=='analysis'||fact.sampling?.due>0))attention.push({row,fact});
  }
  const taskIndex=new Map();let unknownSets=0,noPlan=0;
  for(const row of works){const f=row.facts.analysis;if(!f)continue;if(f.sampling?.state==='not_applicable')noPlan++;if(!f.tasks_known){unknownSets++;continue;}for(const task of f.tasks){if(!task.id)continue;const old=taskIndex.get(task.id);if(!old)taskIndex.set(task.id,task);else if(JSON.stringify(old)!==JSON.stringify(task))taskIndex.set(task.id,{id:task.id,state:'unknown',is_current_work:null,is_due:null,conflict:true});}}
  const tasks=[...taskIndex.values()],sampling={known:feeds.pipeline.known,known_total:tasks.length,unknown_work_count:unknownSets,no_plan:noPlan,collected:tasks.filter(t=>t.state==='collected').length,pending:tasks.filter(t=>t.is_current_work===true&&['pending','in_progress'].includes(t.state)).length,due:tasks.filter(t=>t.is_current_work===true&&t.state==='pending'&&t.is_due===true).length,current_failed:tasks.filter(t=>t.is_current_work===true&&['failed','missed'].includes(t.state)).length,historical_failed:tasks.filter(t=>t.is_current_work===false&&['failed','missed'].includes(t.state)).length,current_unknown:tasks.filter(t=>t.is_current_work===null).length,due_unknown:tasks.filter(t=>t.is_current_work===true&&t.state==='pending'&&t.is_due===null).length};
  return {mode,feeds,rows,works,topics,attention,failures,sampling,available:Object.values(feeds).some(f=>f.known)};
 }
 function summaryFor(view,stage){
  const feed=stage==='topics'?view.feeds.topics:stage==='production'?view.feeds.production:view.feeds.pipeline;
  if(!feed.known)return names[stage]+'：数据暂不可用，当前数量未知';
  if(stage==='topics'){
   const facts=view.topics.map(r=>r.facts.topics),unlinked=facts.filter(f=>f.unlinked_pending).length,linked=facts.filter(f=>f.linkage_known&&f.job_count>0).length,unknown=facts.filter(f=>!f.linkage_known).length;
   return `选题池：${facts.length} 条，未关联待选 ${unlinked}，已关联制作 ${linked}${unknown?'，关联待核 '+unknown:''}；待选记录不等于待本人审核`;
  }
  if(stage==='production'){
   const facts=view.works.flatMap(r=>r.facts.production?[r.facts.production]:[]),current=facts.filter(f=>f.activity===true);
   return `选题制作：工作台当前制作 ${current.length} 条；正在执行 ${current.filter(f=>f.visual==='running').length}，待本人 ${current.filter(f=>f.manual_required).length}，等待接续 ${current.filter(f=>f.state==='waiting').length}，异常 ${current.filter(f=>f.visual==='blocked').length}，阶段待核 ${current.filter(f=>f.visual==='unknown').length}`;
  }
  if(stage==='analysis'){
   const a=view.sampling,prefix=a.unknown_work_count?'已知采样任务':'采样任务';
   return `${prefix}：已采 ${a.collected}/${a.known_total}，当前待采 ${a.pending}，已到期 ${a.due}，当前失败或缺失 ${a.current_failed}${a.historical_failed?'，历史失败或缺失 '+a.historical_failed:''}${a.no_plan?'；尚无采样计划 '+a.no_plan+' 条作品':''}${a.unknown_work_count?'；'+a.unknown_work_count+' 条作品的任务详情未知':''}${a.current_unknown?'；活动待核 '+a.current_unknown+' 项':''}${a.due_unknown?'；到期待核 '+a.due_unknown+' 项':''}；采样完成不代表分析结论已完成`;
  }
  const facts=view.works.flatMap(r=>r.facts[stage]?[r.facts[stage]]:[]);
  return names[stage]+`：已完成 ${facts.filter(f=>f.state==='done').length}，当前进行 ${facts.filter(f=>f.activity===true&&f.visual==='running').length}，当前待处理 ${facts.filter(f=>f.activity===true&&f.visual==='review').length}，当前异常 ${facts.filter(f=>f.activity===true&&f.visual==='blocked').length}，未知或历史 ${facts.filter(f=>f.state!=='done'&&f.activity!==true||f.state==='unknown').length}`;
 }
 function selectedStages(query){
  const found=[];
  if(/选题|抓取/.test(query))found.push('topics');
  if(/制作|生产|脚本|剪辑|口播稿|预览|包装|终审|成片|缺项/.test(query))found.push('production');
  if(/归仓|入仓|仓库/.test(query))found.push('archive');
  if(/发布|平台/.test(query)&&!/采样|分析|复盘|数据/.test(query))found.push('publish');
  if(/采样|分析|复盘|数据采集/.test(query)||/采集/.test(query)&&!/选题|抓取/.test(query))found.push('analysis');
  return found.length?found:stages;
 }
 function cleanSearch(query){const detailQuestion=/预览|包装|终审|成片|缺项/.test(query);return query.replace(/(?:请问|帮我|查一下|查询|看看|告诉我|一下|如何|怎么样|是什么|这个|那条|作品|视频|任务|工作|目前|当前|现在|的|进度|状态|情况|有没有|有哪些|哪里|多少|什么|相关|需要|处理|问题|几条|几项|几个|吗|呢|呀|了|？|\?|：|:|，|,|。|「|」|《|》|“|”)/g,'').replace(/(?:选题|抓取|制作|生产|脚本|剪辑|口播稿|归仓|入仓|仓库|发布|平台|采样|分析|复盘|数据采集|采集|异常|阻塞|失败|报错|待审核|审核|待本人|人工干预|人工|等待|进行中|已完成|总览|概览|全部|所有|阶段|环节)/g,'').replace(/预览|包装|终审|成片|缺项/g,'').replace(detailQuestion?/是否|通过|缺少|缺|还要|补充|齐全|齐套/g:/$^/g,'')}
 function searchTerm(query){return normalize(cleanSearch(query))}
 function arrangeMatches(rows){
  const works=new Map(rows.filter(r=>r.kind==='work').map(r=>[r.id,{...r,related_topics:[],related_links:[]}])),remaining=[];
  for(const row of rows){
   if(row.kind!=='topic')continue;
   const related=(row.facts.topics.job_ids||[]).map(id=>works.get(id)).filter(Boolean);
   if(!related.length){remaining.push(row);continue;}
   // A source job ID establishes this relation. Matching titles alone never
   // remove a topic or attach its link to another work.
   for(const work of related){
    work.related_topics.push({id:row.id,title:row.title,fact:row.facts.topics});
    work.related_links.push(...row.facts.topics.links.map(link=>({...link,title:row.title,related_work_id:work.id})));
   }
  }
  const rank=row=>row.kind==='work'?(row.facts.production?.activity===true?0:1):2;
  return [...works.values(),...remaining].sort((a,b)=>rank(a)-rank(b));
 }
 function rowText(row,selected,query){
  const facts=Object.values(row.facts).filter(f=>selected.includes(f.stage)),unknown=[],lines=[];
  for(const fact of facts){
   const compact=fact.stage!=='production'&&fact.state==='unknown'&&fact.activity!==true&&!(fact.links?.length)&&!(fact.sampling?.known&&fact.sampling.total>0);
   if(compact){unknown.push(names[fact.stage]);continue;}
   const publication=row.facts.publish,olderProduction=fact.stage==='production'&&fact.activity===false&&fact.state==='done'&&publication?.state==='done'&&dateOk(fact.updated_at)&&dateOk(publication.updated_at)&&Date.parse(publication.updated_at)>Date.parse(fact.updated_at);
   lines.push(names[fact.stage]+'：'+(olderProduction?'工作台早期记录：':'')+fact.label+(dateOk(fact.updated_at)?'（来源更新 '+time(fact.updated_at)+'）':fact.state==='not_applicable'?'':'（来源更新时间未知）'));
   if(fact.stage==='production'&&fact.activity===true){for(const [key,name] of [['owner_review','本人审核'],['execution','制作进度'],['clone','自动换声'],['preview','预览审核']]){const p=fact.progress?.[key];if(!p||['unknown','not_applicable','historical','not_reviewed'].includes(p.state)||!nonempty(p.label)||(['execution','clone'].includes(key)&&p.binding_state!=='current'))continue;lines.push(name+'：'+p.label+(key==='clone'&&nonempty(p.waiting_label)?'（'+p.waiting_label+'）':''))}}
   if(fact.attention){const a=fact.attention;lines.push(a.reason==='current_platform_failure'?'当前平台异常：'+(a.platforms.map(p=>platformNames[p]||p).join('、')||'平台未注明'):a.reason==='current_preview_rejected'?'当前预览已被本人退回':'当前包装需要返工');}
  }
  const detail=selected.includes('production')?row.facts.production?.detail:null;
  if(detail){
   let badges=detail.badges;const q=String(query||'');if(/预览/.test(q))badges=badges.filter(b=>b.key==='preview');else if(/包装|终审|缺项/.test(q))badges=badges.filter(b=>b.key==='packaging');else if(/成片/.test(q))badges=badges.filter(b=>b.key==='formal');
   const activeNodes=detail.fresh&&Array.isArray(detail.nodes)?detail.nodes.filter(n=>['in_progress','awaiting_owner','rework','blocked','failed','paused'].includes(n.state)):[];
   if(activeNodes.length&&!/预览|包装|终审|缺项/.test(q))lines.push('制作节点：'+activeNodes.map(n=>n.label+' '+n.status_label).join('、'));
   if(detail.fresh&&detail.execution&&!/预览|包装|终审|缺项/.test(q))lines.push('最近执行器回执：'+detail.execution.phase_label+' '+detail.execution.status_label+'（'+time(detail.execution.at)+'）');
   lines.push(badges.map(b=>b.name+'：'+b.label).join('；'));
   if(detail.fresh&&!/包装|终审|缺项|成片/.test(q)){if(detail.preview?.stage_label)lines.push('预览阶段：'+detail.preview.stage_label);if(detail.draft)lines.push(detail.draft.name+'：'+detail.draft.label+(detail.draft.same_preview_file?'（与预览审核记录指向同一文件）':''));}
   if(/预览/.test(q))lines.push('预览决定不代表正式成片或包装终审通过');
   if(/成片/.test(q)&&/通过|批准/.test(q))lines.push('产物存在记录不等同正式视频节点已批准');
   if(/包装|终审|缺项/.test(q))lines.push(detail.fresh?(detail.missing_known?(detail.missing.length?'包装缺项：'+detail.missing.map(x=>x.label).join('、'):'来源明确没有包装缺项'):'包装缺项明细未知'):'节点记录当前不可用或待刷新');
  }
  if(unknown.length)lines.push(unknown.join('、')+'状态未知');
  return '《'+row.title+'》\n'+lines.join(' · ');
 }
 function answer(snapshot,query,{now=Date.now(),mode='live',limit=8}={}){
  const view=project(snapshot,{now,mode}),q=typeof query==='string'?query.trim().slice(0,300):'';
  // A complete title may itself contain words such as “发布” or “预览”.
  // Interpret those words as intent only outside the matched title.
  const lower=q.toLocaleLowerCase(),exactTitle=view.rows.flatMap(r=>r.search_titles||[r.title]).filter(t=>typeof t==='string'&&t.length>=2&&lower.includes(t.toLocaleLowerCase())).sort((a,b)=>b.length-a.length)[0];
  const pos=exactTitle?lower.indexOf(exactTitle.toLocaleLowerCase()):-1,intent=pos<0?q:q.slice(0,pos)+q.slice(pos+exactTitle.length),selected=selectedStages(intent),feed_times=Object.fromEntries(Object.entries(view.feeds).map(([k,v])=>[k,v.observed_at]));
  const header=(mode==='demo'?'模拟演示，非真实任务':'真实只读快照')+'\n'+Object.entries(view.feeds).map(([k,f])=>({pipeline:'工作流',topics:'选题池',production:'制作工作台'})[k]+'读取：'+time(f.observed_at)+(f.known?'':'（当前不可用）')).join(' · ');
  const result={kind:'overview',observed_at:feed_times.pipeline,feed_times,matched_count:0,rows:[],links:[],text:''};
  if(!view.available){result.kind='unavailable';result.text=header+'\n当前没有可用的新鲜数据，任务数量、阶段和是否需要处理均无法确认。请刷新工作室数据。';return result;}
  const cleaned=cleanSearch(q),terms=cleaned.split(/\s+/).map(normalize).filter(Boolean),term=searchTerm(q),candidateRows=view.rows.filter(row=>selected.some(s=>row.facts[s]));
  const matches=candidateRows.filter(row=>{
   return (row.search_titles||[row.title]).some(name=>{if(exactTitle&&typeof name==='string'&&name.toLocaleLowerCase()===exactTitle.toLocaleLowerCase()&&!normalize(cleanSearch(intent)).replace(/待接续|接续/g,''))return true;const title=normalize(name),keywordsMatch=term.length>=2&&(terms.length>1?terms.every(token=>title.includes(token)):title.includes(term));
    const exactCleanedTitle=title.length>=2&&normalize(q).includes(title)&&normalize(cleaned)===normalize(cleanSearch(name));return keywordsMatch||exactCleanedTitle;});
  });
  const appendRows=(rows,formatRow=row=>rowText(row,selected,intent))=>{
   result.rows=rows.slice(0,Math.max(1,limit));result.matched_count=rows.length;
   const seen=new Set();for(const row of result.rows){
    for(const fact of Object.values(row.facts))for(const link of fact.links||[])if(selected.includes(fact.stage)&&!seen.has(link.url)){seen.add(link.url);result.links.push({...link,title:row.title});}
    for(const link of row.related_links||[])if(!seen.has(link.url)){seen.add(link.url);result.links.push(link);}
   }
   return result.rows.map(formatRow).join('\n\n');
  };
  if(!exactTitle&&/^(?:请问|帮我|查一下|查询|看看|告诉我|一下|有哪些|有什么|哪些|的|一下|\s)*(?:最近|最新|近期)(?:的|有哪些|有什么|哪些|\s)*(?:选题|待选选题)(?:有哪些|有什么|哪些|情况|进度|[？?。！!\s])*$/u.test(q)){
   result.kind='recent_topics';
   if(!view.feeds.topics.known){result.text=header+'\n选题池数据当前不可用，无法确认近期选题。';return result;}
   const rows=view.topics.filter(r=>r.facts.topics.unlinked_pending).sort((a,b)=>{
    const x=a.facts.topics,y=b.facts.topics;
    for(const k of ['collected_at','published_at','updated_at']){const av=Date.parse(x[k]),bv=Date.parse(y[k]),ak=Number.isFinite(av),bk=Number.isFinite(bv);if(ak!==bk)return ak?-1:1;if(ak&&av!==bv)return bv-av}return 0;
   });
   const body=rows.length?appendRows(rows,row=>{const f=row.facts.topics;return rowText(row,selected,intent)+'\n采集：'+time(f.collected_at)+' · 原文发布：'+time(f.published_at)}):'当前没有可确认的未关联待选题。';
   result.text=header+'\n近期未关联待选题 '+rows.length+' 条'+(rows.length>limit?'，展示前 '+limit+' 条':'')+'；按采集时间、同批原文发布时间排序，缺失时间排后。\n'+body;
   return result;
  }
  const simpleProductionQuestion=q.replace(/[\s？?。！!，,]/g,'').replace(/请问|帮我|查一下|查询|看看|告诉我/g,'');
  if(!exactTitle&&/(?:有哪些|有什么|哪几条|哪些|多少|几条|正在|制作中)/.test(simpleProductionQuestion)&&/^(?:现在|目前|当前)?(?:有哪些|有什么|哪几条|哪些|多少|几条)?(?:视频|作品|任务)?(?:正在|在|进行中|当前)?制作(?:中)?(?:的)?(?:视频|作品|任务)?(?:有哪些|有什么|多少|几条|吗)?$/.test(simpleProductionQuestion)){
   result.kind='current_production';
   if(!view.feeds.production.known){result.text=header+'\n制作工作台当前不可用，无法确认正在制作的任务。';return result;}
   const rows=view.works.filter(r=>r.facts.production?.activity===true).sort((a,b)=>(Date.parse(b.facts.production.updated_at)||0)-(Date.parse(a.facts.production.updated_at)||0));
   const body=rows.length?appendRows(rows):'工作台当前没有制作任务。';
   result.cards=result.rows.map(row=>{const rendered=rowText(row,selected,intent),newline=rendered.indexOf('\n');return {id:row.id,title:row.title,cover_url:row.cover_url,detail:newline<0?'':rendered.slice(newline+1)}});
   result.text=header+'\n制作工作台当前任务 '+rows.length+' 条'+(rows.length>limit?'，展示前 '+limit+' 条':'')+'；各条的状态以工作台记录为准，列入制作不等于执行器正在运行。\n'+body;return result;
  }
  if(!exactTitle&&!matches.length&&/预览/.test(q)&&/待接续|等待接续|尚未接续/.test(q)){
   result.kind='preview_pending';
   if(!view.feeds.production.known){result.text=header+'\n制作工作台当前不可用，无法确认预览待接续的任务。';return result}
   const current=view.works.filter(r=>r.facts.production?.activity===true),rows=current.filter(r=>r.facts.production.progress?.preview?.state==='approved_pending'),unknown=current.filter(r=>!r.facts.production.progress?.preview||r.facts.production.progress.preview.state==='unknown').length;
   const body=rows.length?appendRows(rows):'已知记录中暂无预览已通过但待接续的当前任务。';
   result.cards=result.rows.map(row=>{const rendered=rowText(row,['production'],intent),newline=rendered.indexOf('\n');return {id:row.id,title:row.title,cover_url:row.cover_url,detail:newline<0?'':rendered.slice(newline+1)}});
   result.text=header+'\n预览已通过、待接续 '+rows.length+' 条。\n'+body+(unknown?'\n另有 '+unknown+' 条当前制作的预览进度未知，无法判断是否待接续。':'');return result;
  }
  if(matches.length){const arranged=arrangeMatches(matches);result.kind='matches';result.source_matched_count=matches.length;result.text=header+'\n匹配 '+arranged.length+' 项'+(arranged.length<matches.length?'，已合并 '+(matches.length-arranged.length)+' 条关联选题记录':'')+(arranged.length>limit?'，展示前 '+limit+' 项':'')+'：\n'+appendRows(arranged);result.cards=result.rows.map(row=>{const rendered=rowText(row,selected,intent),newline=rendered.indexOf('\n'),alias=term.length>=2&&!normalize(row.title).includes(term)?(row.search_titles||[]).find(t=>normalize(t).includes(term)):null;return {id:row.id,title:row.title,cover_url:row.cover_url,detail:(alias?'来源关联名称：'+alias+'\n':'')+(newline<0?'':rendered.slice(newline+1))}});return result;}
  if(/包装.*缺项|缺项.*包装|有哪些缺项/.test(q)&&term.length<2){
   if(!view.feeds.production.known){result.kind='packaging_gaps';result.text=header+'\n制作来源当前不可用，包装缺项数量未知。';return result;}
   const all=view.works.filter(r=>r.facts.production),known=all.filter(r=>r.facts.production.detail?.fresh&&r.facts.production.detail.missing_known),missing=known.filter(r=>r.facts.production.detail.missing.length>0),unknown=all.length-known.length;
   result.kind='packaging_gaps';
   const body=missing.length?appendRows(missing):known.length?'已取得明细的任务没有列出包装缺项。':all.length?'尚未取得可确认的包装缺项明细。':'来源当前没有制作任务。';
   result.text=header+'\n'+body+(unknown?'\n另有 '+unknown+' 条任务的缺项明细未知，不能据此认定齐套。':'');return result;
  }

  if(/^(?:你好|您好|嗨|在吗|谢谢)[！!。\s]*$/.test(q)){result.kind='greeting';result.text='你好，我可以查询当前工作室的任务、制作节点和发布后采样进度。可以问“工作进度总览”“有哪些待处理”，或输入作品名称。';return result;}
  const exceptional=/异常|阻塞|失败|报错|出错|错误|故障|出(?:了)?问题|有问题/.test(intent),pending=/待处理|待审核|待本人|等待|人工干预|人工审核|已到期|到采样时间/.test(intent);
  if(term.length>=2&&!exceptional&&!pending){
   result.kind='no_match';result.text=header+'\n可用数据中没有找到名称包含“'+term+'”的记录。'+(selected.some(s=>!(s==='topics'?view.feeds.topics:s==='production'?view.feeds.production:view.feeds.pipeline).known)?'部分来源不可用，不能确认那些来源中是否存在此任务。':'');return result;
  }
  if(exceptional||pending){
   const manualOnly=!exceptional&&/待本人|待审核|人工审核/.test(q);
   const items=(exceptional?view.failures:view.attention).filter(x=>selected.includes(x.fact.stage)&&(!manualOnly||x.fact.manual_required));
   const rows=[...new Map(items.map(({row,fact})=>[row.key,{...row,facts:{...(items.filter(x=>x.row.key===row.key).reduce((a,x)=>(a[x.fact.stage]=x.fact,a),{}))}}])).values()];
   result.kind=exceptional?'exceptions':'attention';result.matched_count=rows.length;
   const label=exceptional?'当前异常':manualOnly?'待本人审核':'当前待处理或等待接续',body=rows.length?appendRows(rows):'已知记录中暂未发现此类当前工作。';
   const unknown=selected.filter(s=>!(s==='topics'?view.feeds.topics:s==='production'?view.feeds.production:view.feeds.pipeline).known).map(s=>names[s]);
   const samplingUnknown=selected.includes('analysis')&&view.feeds.pipeline.known?[view.sampling.unknown_work_count?'采样任务详情未知 '+view.sampling.unknown_work_count+' 条作品':'',view.sampling.current_unknown?'采样活动待核 '+view.sampling.current_unknown+' 项':'',view.sampling.due_unknown?'采样到期待核 '+view.sampling.due_unknown+' 项':''].filter(Boolean).join('；'):'';
   const productionUnknown=selected.includes('production')?view.works.filter(r=>r.facts.production?.activity===true&&r.facts.production.visual==='unknown').length:0;
   result.text=header+'\n'+label+' '+rows.length+' 条'+(rows.length>limit?'，展示前 '+limit+' 条':'')+'。\n'+body+(unknown.length?'\n'+unknown.join('、')+'数据不可用，不能据此判断其没有待处理任务。':'')+(productionUnknown?'\n'+productionUnknown+' 条当前制作的阶段待核，是否需要处理尚不能确认。':'')+(samplingUnknown?'\n'+samplingUnknown+'；不能据此确认这些任务无需处理。':'')+'\n未关联待选选题不计入人工审核；历史采样失败不计入当前异常。';return result;
  }
  if(/你好|您好|嗨|在吗|谢谢/.test(q)){result.kind='greeting';result.text='你好，我可以查询当前工作室的任务、制作节点和发布后采样进度。可以问“工作进度总览”“有哪些待处理”，或输入作品名称。';return result;}
  result.text=header+'\n'+selected.map(s=>summaryFor(view,s)).join('\n');return result;
 }
 function reply(snapshot,query,options){return answer(snapshot,query,options).text}
 return {project,answer,reply,workspaceVisual,topicMembership,isSmallTalk};
});
