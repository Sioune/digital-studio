'use strict';
const Assistant=require('./dist/studio-assistant.js');
const WorkflowFilters=require('./dist/workflow-filters.js');
const Coverage=require('./dist/studio-coverage.js');
const WorkTrace=require('./dist/work-trace.js');
const TopicPages=require('./assistant-topic-pages.cjs');
const WorkPages=require('./assistant-work-pages.cjs');
const ListContext=require('./assistant-list-context.cjs');
const SourceStatistics=require('./assistant-source-statistics.cjs');
const STAGES=['topics','production','archive','publish','analysis'];
const NAMES={topics:'选题',production:'制作',archive:'入仓',publish:'发布',analysis:'采样'};
const {AssistantError,createQuestionLifecycle}=require('./assistant-request-lifecycle.cjs');
const short=(value,length=200)=>typeof value==='string'?value.slice(0,length):null;
const rowKey=value=>typeof value==='string'&&/^(?:work|topic):[A-Za-z0-9_-]{1,160}$/.test(value);
const beijing=value=>typeof value==='string'&&Number.isFinite(Date.parse(value))?new Date(Date.parse(value)+8*3600000).toISOString().replace('Z','+08:00'):null;
function ordinalPosition(question){
 const token=question.match(/第\s*([0-9]{1,2}|[一二三四五六七八九十]{1,3})\s*[条个项]/)?.[1],digits={一:1,二:2,三:3,四:4,五:5,六:6,七:7,八:8,九:9};
 if(!token)return null;
 return /^[0-9]+$/.test(token)?Number(token):token.includes('十')?(digits[token.split('十')[0]]||1)*10+(digits[token.split('十')[1]]||0):digits[token]||null;
}
function normalizeScreen(value){
 if(!value||!['panorama','workspace','focus','detail'].includes(value.surface))return null;
 const stage=STAGES.includes(value.stage)?value.stage:null;
 const selectedKeys=value.surface==='focus'?[...new Set((Array.isArray(value.selected_keys)?value.selected_keys:[]).filter(rowKey))].slice(0,10000):[];
 if(['focus','detail'].includes(value.surface)&&!stage)return null;
 const batch=value.surface==='focus'&&value.selection_kind==='batch'&&Array.isArray(value.selected_keys),traceOrigin=!batch&&value.surface==='focus'&&rowKey(value.trace_origin)?value.trace_origin:null;
 return {surface:value.surface,stage:['focus','detail'].includes(value.surface)?stage:null,scope:stage==='production'&&['current','completed','all'].includes(value.scope)?value.scope:'all',query:short(value.query,200)||'',status_filter:value.surface==='focus'&&WorkflowFilters.has(stage,value.status_filter)?value.status_filter:'all',observed_at:typeof value.observed_at==='string'&&Number.isFinite(Date.parse(value.observed_at))?value.observed_at:null,displayed_keys:[...new Set((Array.isArray(value.displayed_keys)?value.displayed_keys:[]).filter(rowKey))].slice(0,64),selected_key:rowKey(value.selected_key)?value.selected_key:null,...(traceOrigin?{trace_origin:traceOrigin}:{}),...(selectedKeys.length||batch?{selected_keys:selectedKeys,selection_truncated:value.selection_truncated===true||value.selected_keys.length>10000,...(batch?{selection_kind:'batch'}:value.selection_kind==='related'?{selection_kind:'related'}:{})}:{})};
}
function screenContext(snapshot,view,requested){
 const screen=normalizeScreen(requested);if(!screen)return null;
 const association=screen.trace_origin?WorkTrace.fromView(view).trace(screen.trace_origin).find(n=>n.stage===screen.stage):null;
 if(screen.trace_origin){screen.selected_keys=association?.targets||[];screen.selected_key=screen.selected_keys.length===1?screen.selected_keys[0]:null;screen.selection_kind='related';screen.selection_truncated=false;screen.association_available=Boolean(association?.available&&(association.association_complete||screen.selected_keys.length));screen.association_complete=association?.association_complete??false;}
 const stage=screen.stage,feed=stage==='topics'?view.feeds.topics:stage==='production'?view.feeds.production:view.feeds.pipeline;
 const label=stage?NAMES[stage]+(screen.surface==='detail'?'工作详情':'工作屏')+(stage==='production'&&screen.surface==='focus'?' · '+({current:'当前制作',completed:'完成记录',all:'全部记录'})[screen.scope]:'')+(screen.status_filter!=='all'?' · '+WorkflowFilters.label(stage,screen.status_filter):'')+(screen.selected_key&&screen.surface==='focus'?' · 已定位作品':'')+(screen.selection_kind==='batch'||screen.selected_keys?.length||screen.trace_origin?(screen.selection_kind==='batch'?' · 本批作品':screen.selection_kind==='related'?' · 关联作品':' · 读取变化中的作品')+(screen.selection_truncated?'（部分）':''):'')+(screen.query?' · 搜索「'+screen.query+'」':''):screen.surface==='workspace'?'怎么用好 AI · 工作区全景':'工作室全景';
 const base=stage==='topics'?snapshot?.topics:stage==='production'?snapshot?.production:snapshot?.works;
 const keys=new Set((stage&&feed.known&&Array.isArray(base)?base:[]).map(w=>(stage==='topics'?'topic:':'work:')+w.id));
 let rows=view.rows.filter(r=>keys.has(r.key));
 if(stage==='production'){
  const sections=new Map((Array.isArray(snapshot?.production)?snapshot.production:[]).map(w=>[w.id,Array.isArray(w.production_workspace?.sections)?w.production_workspace.sections:[w.production_workspace?.section]]));
  if(screen.scope==='current')rows=rows.filter(r=>sections.get(r.id)?.includes('in_progress'));
  if(screen.scope==='completed')rows=rows.filter(r=>sections.get(r.id)?.includes('completed')&&!sections.get(r.id)?.includes('in_progress'));
 }
 if(stage)rows=rows.filter(r=>WorkflowFilters.matches(stage,r.facts[stage],screen.status_filter));
 if(screen.surface==='detail'||screen.selected_key)rows=rows.filter(r=>r.key===screen.selected_key);
 if(screen.selected_keys?.length){const chosen=new Set(screen.selected_keys);rows=rows.filter(r=>chosen.has(r.key));}
 if(screen.selection_kind==='batch'&&!screen.selected_keys?.length)rows=[];
 if(screen.trace_origin&&!screen.selected_keys.length)rows=[];
 const query=screen.query.trim().normalize('NFKC').toLocaleLowerCase();
 if(query)rows=rows.filter(r=>[r.title,...(r.search_titles||[])].some(title=>typeof title==='string'&&title.normalize('NFKC').toLocaleLowerCase().includes(query)));
 const matched=new Set(rows.map(r=>r.key)),available=Boolean((stage?feed.known:view.available)&&(!screen.trace_origin||screen.association_available)),statusCounts=stage&&available?WorkflowFilters.counts(stage,rows.map(r=>r.facts[stage])):null;
 if(screen.selection_kind==='batch'){const selected=new Set(screen.selected_keys),found=view.rows.filter(r=>selected.has(r.key)&&r.facts[stage]).length;screen.selection_source_count=feed.known?found:null;screen.selection_missing_count=feed.known?screen.selected_keys.length-found:null;}
 return {...screen,label,available,source_observed_at:stage?feed.observed_at:snapshot?.observed_at||null,matched_count:stage&&available?rows.length:null,status_counts:statusCounts,matched_record_keys:rows.map(r=>r.key),displayed_records:screen.displayed_keys.map((key,i)=>({position:i+1,key,available:keys.has(key),still_in_results:available?matched.has(key):null})),guide:'这是用户提问时所看的范围，统计已用本次最新来源重新计算。status_filter是当前状态标记，matched_count为筛选后完整结果数，status_counts覆盖同一完整匹配集，不能用有限候选明细替代它；各标记可能重叠，数量不能相加。这里/这些作品默认指本范围；明确问全工作室或其它环节时服从问题。单条搜索结果可对应这条；多条且指代不明时先澄清。屏上第几条按displayed_records的身份顺序查询最新事实，移出范围要说明变化；普通连续追问第一条优先沿用上轮回答顺序。浏览器记录不代替来源事实；available=false或未提供明细时不得推断完成、正常或零任务。'};
}
function screenPriority(screen,question,history){
 if(!screen?.stage)return {targets:[],scope:[]};
 const displayed=screen.displayed_records.filter(r=>r.available).map(r=>r.key),ordinal=question.match(/第\s*([0-9]{1,2}|[一二三四五六七八九十]{1,3})\s*[条个项]/),digits={一:1,二:2,三:3,四:4,五:5,六:6,七:7,八:8,九:9};
 let target=null;
 if(ordinal&&(/屏|这里|当前页|当前结果/.test(question)||!history.length)){
  const token=ordinal[1],n=/^[0-9]+$/.test(token)?Number(token):token.includes('十')?(digits[token.split('十')[0]]||1)*10+(digits[token.split('十')[1]]||0):digits[token];
  target=screen.displayed_records[n-1]?.key;
 }
 return {targets:[target,screen.selected_key].filter(Boolean),scope:[...new Set([...displayed,...screen.matched_record_keys])]};
}
function normalizeInput(input){
 if(!input||typeof input.question!=='string'||!input.question.trim()||input.question.length>1000)throw new AssistantError('invalid_question');
 const history=[];let previousRefs=[];
 for(const item of Array.isArray(input.history)?input.history.slice(-8):[]){
  if(!['user','assistant'].includes(item?.role)||typeof item.content!=='string')continue;
  let content=item.content.slice(0,2400);
  if(item.role==='assistant')previousRefs=Array.isArray(item.refs)?item.refs.slice(0,20).map((r,i)=>rowKey(r?.key)&&typeof r.title==='string'?{position:i+1,key:r.key,title:short(r.title,120),stage:STAGES.includes(r.stage)?r.stage:null}:null).filter(Boolean):[];
  if(item.role==='assistant'&&Array.isArray(item.refs)){
   const ordered=item.refs.slice(0,8).filter(r=>rowKey(r?.key)&&typeof r.title==='string').map((r,i)=>`${i+1}. ${r.key} 《${short(r.title,120)}》`);
   if(ordered.length){const references='\n上轮展示的任务顺序：\n'+ordered.join('\n');content=content.slice(0,Math.max(0,3000-references.length))+references;}
  }
  history.push({role:item.role,content:content.slice(0,3000)});
 }
 while(history.reduce((n,m)=>n+m.content.length,0)>12000)history.shift();
 const screen=normalizeScreen(input.screen);
 return {question:input.question.trim(),history,stage:screen?screen.stage:STAGES.includes(input.stage)?input.stage:null,screen,previous_refs:previousRefs,topic_browse:TopicPages.normalize(input.topic_browse),work_browse:WorkPages.normalize(input.work_browse)};
}
function compactFact(fact){
 const out={state:fact.state,label:short(fact.label,350),visual:fact.visual,active:fact.activity,manual_required:fact.manual_required===true,updated_at:fact.updated_at};
 out.source_navigation={available:Array.isArray(fact.links)&&fact.links.length>0,entry_labels:(fact.links||[]).map(link=>short(link.label,120)).filter(Boolean)};
 if(fact.job_ids)out.linked_job_ids=fact.job_ids;
 if(fact.stage==='topics')for(const name of ['topic_status','job_count','current_job_count','current_jobs_known'])out[name]=fact[name];
 if(fact.linkage_known!==undefined)out.linkage_known=fact.linkage_known;
 if(fact.unlinked_pending!==undefined)out.unlinked_pending=fact.unlinked_pending;
 if(fact.collected_at)out.collected_at=fact.collected_at;
 if(fact.published_at)out.published_at=fact.published_at;
 if(fact.attention)out.attention=fact.attention;
 if(fact.stage==='production'&&fact.activity===true){
  out.progress={};
  for(const name of ['owner_review','execution','clone','preview']){
   const value=fact.progress?.[name];
   if(!value||['unknown','not_applicable','historical','not_reviewed'].includes(value.state)||['execution','clone'].includes(name)&&value.binding_state!=='current')continue;
   out.progress[name]={state:value.state,label:short(value.label,300),waiting_label:short(value.waiting_label,160)};
  }
 }
 if(fact.detail?.fresh){
  out.nodes=(fact.detail.nodes||[]).map(n=>({node:n.node,label:n.label,state:n.state==='not_started'?'not_recorded':n.state,source_state:n.state,status_label:n.status_label}));
  out.details=(fact.detail.badges||[]).map(b=>({key:b.key,label:b.label,visual:b.visual}));
  out.missing_known=fact.detail.missing_known;
  if(fact.detail.missing_known)out.missing=fact.detail.missing;
 }
 if(fact.sampling){
  out.sampling={};for(const key of ['known','state','total','collected','pending','due','current_failed','historical_failed','current_unknown','due_unknown','label'])if(fact.sampling[key]!==undefined)out.sampling[key]=fact.sampling[key];
 }
 if(fact.publication){
  const p=fact.publication;
  out.publication={records_known:p.records_known,target_platforms_known:p.target_platforms_known,target_platforms:p.target_platforms,
   summary:p.summary,platforms:p.groups.map(g=>({platform:g.platform,label:short(g.label,350),visual:g.visual,record_count:g.count})),
   records:p.records.slice(0,32),records_provided:Math.min(32,p.records.length),records_truncated:p.records.length>32};
 }
 if(fact.sampling_results){
  const r=fact.sampling_results;
  out.sampling_results={kind:'planned_collection',known:r.known,unbound_tasks:r.unbound_tasks,groups_total:r.groups.length,groups_provided:Math.min(8,r.groups.length),groups_truncated:r.groups.length>8,
   groups:r.groups.slice(0,8).map(g=>({platform:g.platform,publication_task_id:g.publication_task_id,
    summary:Object.fromEntries(['total','collected','pending','due','current_failed','historical_failed','current_unknown','due_unknown','next_due_at'].map(k=>[k,k==='next_due_at'?beijing(g.summary[k]):g.summary[k]])),
    metrics:g.metrics.slice(0,16).map(m=>({...m,observed_at:beijing(m.observed_at),previous_observed_at:beijing(m.previous_observed_at)})),metrics_total:g.metrics.length,metrics_truncated:g.metrics.length>16,
    tasks:g.tasks.slice().sort((a,b)=>(a.is_current_work===true?0:1)-(b.is_current_work===true?0:1)).slice(0,16).map(t=>({id:t.id,state:t.state,label:t.label,window:t.window,is_current_work:t.is_current_work,is_due:t.is_due,due_at:beijing(t.due_at),observed_at:beijing(t.observed_at)})),tasks_truncated:g.tasks.length>16}))};
 }
 return out;
}
function selectRecords(records,question,history,screenRanks={targets:[],scope:[]},previousRefs=[],reference=null){
 const chosen=new Map(),counts={work:0,topic:0};
 const add=record=>{if(!record||chosen.has(record.key)||counts[record.kind]>=(record.kind==='topic'?24:40))return;chosen.set(record.key,record);counts[record.kind]++;};
 const recent=record=>record.kind==='topic'?(Date.parse(record.facts.topics.collected_at)||Date.parse(record.facts.topics.published_at)||Date.parse(record.facts.topics.updated_at)||0):Math.max(0,...Object.values(record.facts).flatMap(f=>[f.collected_at,f.published_at,f.updated_at]).map(d=>Date.parse(d)||0));
 const byKey=new Map(records.map(r=>[r.key,r]));
 const canonical=value=>String(value||'').normalize('NFKC').toLocaleLowerCase();
 const q=canonical(question),ids=new Set(q.match(/[a-z0-9_-]+/g)||[]),keys=new Set(q.match(/(?:work|topic):[a-z0-9_-]+/g)||[]);
 const referenced=message=>{const text=message?.content||'',mark=text.lastIndexOf('上轮展示的任务顺序：');return [...new Set((mark<0?text:text.slice(mark)).match(/(?:work|topic):[A-Za-z0-9_-]{1,160}/g)||[])]};
 const replies=history.filter(m=>m.role==='assistant').slice().reverse(),latestKeys=previousRefs.length?previousRefs.map(r=>r.key):referenced(replies[0]),position=ordinalPosition(question);
 // Protect the actual subject before candidate caps and the final byte budget.
 // Old history is context, not a reservation of every available candidate slot.
 const exact=records.map(record=>({record,score:keys.has(canonical(record.key))?10000:ids.has(canonical(record.id))?9000:Math.max(0,...[record.title,...record.aliases].map(canonical).filter(t=>t.length>=4&&q.includes(t)).map(t=>t.length))})).filter(x=>x.score>0).sort((a,b)=>b.score-a.score);
 for(const item of exact)add(item.record);
 if(reference?.context.kind==='batch'&&position)add(byKey.get(reference.context.ordered_records.find(r=>r.position===position)?.key));
 if(reference)for(const key of reference.priority_keys)add(byKey.get(key));
 if(!reference&&position&&!/屏|这里|当前页|当前结果/.test(question))add(byKey.get(previousRefs.length?previousRefs.find(r=>r.position===position)?.key:latestKeys[position-1]));
 for(const key of screenRanks.targets)add(byKey.get(key));
 // An explicit fresh topic-list request changes the conversation subject.
 // Keep collection order ahead of work recency and prior reply identities.
 if(topicListRequest(question))for(const record of records.filter(r=>r.kind==='topic').sort((a,b)=>recent(b)-recent(a)||(Date.parse(b.facts.topics.published_at)||0)-(Date.parse(a.facts.topics.published_at)||0)))add(record);
 // The latest displayed reply order is needed for "first one" follow-ups.
 // Use complete keys, so job-1 cannot accidentally reference job-10.
 for(const key of latestKeys.slice(0,20))add(byKey.get(key));
 const simple=q.replace(/现在|目前|当前|今天|最近|最新|工作室|工作|制作|选题|视频|任务|作品|帮我|请问|多少|几个|哪些|什么|为什么|为啥|处理|完成|审核|进度|状态|情况|平台|发布|入仓|归仓|分析|采样|屏幕|显示|都是|需要|第一条|第二条|第三条|这条|那条|这个|那个|可以|推荐|我|你|吗|呢|的/g,'');
 const words=simple.match(/[a-z0-9][a-z0-9.+-]{2,}/g)||[];
 for(const chars of simple.match(/[\u3400-\u9fff]+/g)||[])for(let n=2;n<=Math.min(4,chars.length);n++)for(let i=0;i+n<=chars.length;i++)words.push(chars.slice(i,i+n));
 const matches=records.map(record=>{const title=canonical([record.title,...record.aliases].join(' '));return {record,score:words.reduce((n,w)=>n+(title.includes(w)?w.length:0),0)};}).filter(x=>x.score>=2).sort((a,b)=>b.score-a.score||recent(b.record)-recent(a.record));
 for(const item of matches.slice(0,16))add(item.record);
 for(const key of screenRanks.scope)add(byKey.get(key));
 for(const message of history.slice().reverse())for(const key of referenced(message))add(byKey.get(key));
 const work=records.filter(r=>r.kind==='work');
 const priority=r=>Object.values(r.facts).some(f=>f.active===true&&(f.visual==='blocked'||f.manual_required))?0:Object.values(r.facts).some(f=>f.active===true&&f.state!=='done')?1:2;
 work.sort((a,b)=>priority(a)-priority(b)||recent(b)-recent(a));for(const record of work)add(record);
 const topics=records.filter(r=>r.kind==='topic').sort((a,b)=>recent(b)-recent(a)||(Date.parse(b.facts.topics.published_at)||0)-(Date.parse(a.facts.topics.published_at)||0));for(const record of topics)add(record);
 return [...chosen.values()];
}
function topicListRequest(question){
 return /选题|话题/.test(question)&&/最近|最新|列出|列一下|推荐|有哪些|给我|看看|查看/.test(question)&&!(/第\s*(?:[0-9一二三四五六七八九十]+)\s*[条个项]|这条|那条|这个|那个/.test(question));
}
function completeStageCounts(view){
 return Object.fromEntries(STAGES.map(stage=>{
  const source=stage==='topics'?'topics':stage==='production'?'production':'pipeline',feed=view.feeds[source];
  const facts=view.rows.flatMap(row=>row.facts[stage]?[row.facts[stage]]:[]);
  const statusCounts=WorkflowFilters.counts(stage,facts);
  if(!feed.known)for(const key of Object.keys(statusCounts))statusCounts[key]=null;
  return [stage,{available:feed.known,source,observed_at:feed.observed_at,scope:'complete_source',unit:stage==='topics'?'topic':'work',
   status_counts:statusCounts,status_labels:Object.fromEntries(WorkflowFilters.definitions(stage).map(d=>[d.key,d.label]))}];
 }));
}
function buildContext(snapshot,{now=Date.now(),question='',history=[],screen=null,previous_refs=[],topic_browse=null,work_browse=null}={}){
 const view=Assistant.project(snapshot,{now});
 const current=view.works.filter(r=>r.facts.production?.activity===true),topics=view.topics.map(r=>r.facts.topics);
 const completedIds=new Set((Array.isArray(snapshot?.production)?snapshot.production:[]).filter(w=>{const sections=Array.isArray(w.production_workspace?.sections)?w.production_workspace.sections:[w.production_workspace?.section];return sections.includes('completed')&&!sections.includes('in_progress')}).map(w=>w.id));
 const counts={topics:{available:view.feeds.topics.known,total:topics.length,unlinked_pending:topics.filter(f=>f.unlinked_pending).length,linked:topics.filter(f=>f.linkage_known&&f.job_count>0).length},production:{available:view.feeds.production.known,current:current.length,executing:current.filter(r=>r.facts.production.visual==='running').length,awaiting_owner:current.filter(r=>r.facts.production.manual_required).length,waiting:current.filter(r=>r.facts.production.state==='waiting').length,failures:current.filter(r=>r.facts.production.visual==='blocked').length,completed_records:view.works.filter(r=>completedIds.has(r.id)).length},workflows:{available:view.feeds.pipeline.known,total:view.works.filter(r=>r.facts.archive||r.facts.publish||r.facts.analysis).length},sampling:view.sampling};
 for(const group of [counts.topics,counts.production,counts.workflows,counts.sampling])if(group.available===false||group.known===false)for(const key of Object.keys(group))if(typeof group[key]==='number')group[key]=null;
 counts.stages=completeStageCounts(view);
 counts.sampling={...counts.sampling,unit:'sampling_task',work_count_fields:['no_plan','unknown_work_count'],observed_at:view.feeds.pipeline.observed_at};
 const publicationFacts=view.works.flatMap(r=>r.facts.publish?[r.facts.publish]:[]),pipelineKnown=view.feeds.pipeline.known;
 counts.publication_evidence={available:pipelineKnown,unit:'work',observed_at:view.feeds.pipeline.observed_at,
  all_targets_reported_published:pipelineKnown?publicationFacts.filter(f=>f.publication?.summary.all_targets_reported_published===true).length:null,
  all_targets_verified_public:pipelineKnown?publicationFacts.filter(f=>f.publication?.summary.all_targets_verified_public===true).length:null,
  target_set_unknown:pipelineKnown?publicationFacts.filter(f=>f.publication?.target_platforms_known!==true).length:null};
 const allRecords=view.rows.map(row=>({key:row.key,id:row.id,kind:row.kind,title:short(row.title),aliases:(row.search_titles||[]).slice(0,3).map(t=>short(t)).filter(Boolean),facts:Object.fromEntries(Object.entries(row.facts).map(([name,fact])=>[name,compactFact(fact)]))}));
 const currentScreen=screenContext(snapshot,view,screen);
 const listing=WorkPages.normalize(work_browse)||TopicPages.normalize(topic_browse),listingStage=listing?.kind==='recent_topics'?'topics':listing?.stage;
 const listingScope=listing?screenContext(snapshot,view,{surface:'focus',stage:listingStage,scope:listing.scope||'all',status_filter:listing.status_filter,query:listing.query,displayed_keys:[]}):null;
 const reference=ListContext.create(snapshot,view,{question,listing,scope:listingScope});
 const matchedScreenKeys=new Set(currentScreen?.matched_record_keys||[]);
 const records=selectRecords(allRecords,question,history,screenPriority(currentScreen,question,history),previous_refs,reference);
 const context={version:1,workspace:'怎么用好AI',timezone:'Asia/Shanghai',generated_at:new Date(now).toISOString(),retrieval:{total_records:allRecords.length,provided_records:records.length,note:'汇总数量覆盖完整快照；明细为按问题、上轮引用、当前关注及近期时间选出的候选，不能把候选数当作全部任务数。'},display_rules:{production_empty_current:'当前制作任务为0时，制作屏会展示已完成制作记录供回看；完成记录不是正在制作的任务。',production_browse:'房间内制作小屏按当前任务优先轮播；放大制作工作屏后可在当前制作、完成记录和全部记录间切换，也可搜索完成作品。完成记录按工作台completed分组且非当前任务统计；全部记录的已完成状态筛选还可能包含只在published分组的记录。制作完成不代表平台公开已经核验。',pending_topics:'未关联待选题不等于需要本人审核的制作任务。',sampling:'历史采样失败不等于当前异常；采样完成不等于已形成分析结论。逐平台计划采样任务与已有指标见sampling_results，范围仅为计划采样，不含后续跟进，不能称为当前实时播放或所有最新数据。对用户使用计划采样/后续跟进等中文，不输出collection/followup等内部字段名。sampling_results中的时间已转换为+08:00北京时间，引用时使用这个时间并明确为北京时间，不原样输出UTC或重复加八小时。按publication_task_id分开，不同平台不汇总或直接排名；observed_at是实际采样时点，不是本次读取或当前实时指标。delta是同平台同任务同指标两次实际采样值之差，不能声称是固定24小时增长或因果效果。unit为unspecified的率与时长只可引用原始值，单位未知，不转换百分比或跨平台比较。缺指标不填0，不把采样覆盖率当完播率。',record_times:'updated_at仅表示来源记录更新时间。事实没有提供独立的入仓发生时间或发布完成时间，不能把记录更新时间当作这些事件发生的时间。',publication:'逐平台发布状态见facts.publish.publication。summary计数为记录条数，platforms为分平台分组；同平台多记录须说明冲突或多条，不能任意取一条。目标集合未知或目标记录缺失时，不说所有平台完成；缺记录不等于失败。记录updated_at不是公开时间；只有已核验的published_at才是平台公开时间。stage的active控制是否为当前工作，历史失败不冒充当前异常。站内发布记录或执行器回执，与独立核验平台已公开是不同证据。'},source_times:Object.fromEntries(Object.entries(view.feeds).map(([name,f])=>[name,{available:f.known,observed_at:f.observed_at}])),counts,records};
 if(currentScreen)context.screen=currentScreen;
 if(reference){context.query_scope=reference.context;context.display_rules.reference_scope='query_scope是本次明确提问范围，必须优先于screen、previous_reply与全工作区counts。用户说这一批/这组时使用query_scope.stages的完整批次统计，即使上一轮只查看了其中一条，也不能把范围缩成这一条；全部匹配使用原筛选本次重算的完整范围。各阶段available/complete与missing_count决定能确认到哪里，不能从候选明细补齐未返回记录。只有明确说屏上/当前页/这里时才以背景screen为准。';}
 if(previous_refs.length){const rows=new Map(view.rows.map(r=>[r.key,r]));context.previous_reply={ordered_records:previous_refs.map(r=>({position:r.position,key:r.key,displayed_title:r.title,stage:r.stage,available:Boolean(r.stage?rows.get(r.key)?.facts[r.stage]:rows.get(r.key))})),guide:'这是上一轮实际展示的任务卡片身份和顺序，最多20条。用户说刚才/上轮第几条时按position查找，不能以本次候选排序、采集顺序或当前屏幕顺序替换。displayed_title仅为上次显示标题，当前事实以records为准；available=false表示对应来源现不可用或该身份已不在来源中，不能用同名其它记录代替，也不能据此认定生产任务被删除。明确说屏上/当前页第几条时用screen.displayed_records。'};}
 context.coverage=Coverage.project();
 context.display_rules.complete_counts='counts.stages是本次完整来源的五环节统计，在明细筛选与字节裁剪前计算，不能从records候选推算总量。status_labels说明每个状态；unit=topic按选题条数，unit=work按作品条数。available=false时数量为null，表示未知，不是0。各环节可能并行，各状态标记可能重叠，不可相加。当前屏幕内/这里的数量优先使用screen.matched_count和screen.status_counts；明确问全工作区则使用counts.stages。production的全部来源已完成标记可能包含published分组，工作台完成记录数量用counts.production.completed_records，当前制作用counts.production.current。';
 context.display_rules.count_units='counts.stages.analysis.status_counts.pending是待采样作品数；counts.sampling.pending是待采样任务数；一部作品可有多个平台/多个时点任务。counts.sampling以采样任务为默认单位，work_count_fields中的no_plan和unknown_work_count例外，按作品计数。历史缺失作品数与历史失败任务数同样不同，不可混称。sampling.unknown_work_count大于0说明仍有作品任务详情未知，任务统计只是已知任务，不能声称覆盖全部或把缺项填0。';
 context.display_rules.publication_counts='counts.stages.publish.status_counts.done为工作屏站内发布完成作品数，review为工作屏当前待处理作品数，running为进行中，unknown为待核或历史，四者不得改名为平台公开数量。counts.publication_evidence按作品统计目标平台全部有发布回执或全部已核验公开，分别对应all_targets_reported_published和all_targets_verified_public；只能说明本次来源记录的证据，0不证明实际上没有作品公开。目标集合未知时不能声称全部平台发布成功。';
 context.display_rules.source_independence='选题、制作、流程来源独立，以source_times各自的available判断。流程来源不可用时，归仓/发布/采样数量与状态未知，不能把空works解释为零任务，不能从制作完成推断入仓或发布；也不能把仍可用的选题或制作说成整个工作区失联。';
 context.display_rules.task_navigation='facts中source_navigation.available=true表示本机已确认该环节有原站工作入口，回答引用对应记录与环节后，界面会显示可点击的任务卡片。用户要查看、处理或进入原站时，请引导点击下方任务卡片，不得因模型上下文不含URL就说无法提供入口，也不要生成或猜测URL。选题网站的记录入口与新闻/资料原文链接是不同内容；有记录入口不表示已提供新闻原文。available=false时只说明该环节暂未提供直达入口。';
 context.display_rules.language='面向使用者使用简洁中文，优先使用事实中的label解释状态。不直接展示JSON字段名、枚举名或内部任务标识，例如pending、linked_job_ids、source_navigation；用户明确询问技术字段时例外。';
 context.display_rules.topic_browsing='选题屏的未关联待选以明确无制作关联且选题待处理为准，不是本人待审核。选题即使仍标待处理，只要job_count大于0，就不能当作未制作的新选题。current_job_count统计已知关联中的当前制作任务数，一条选题可能对应多条制作；筛选结果数按选题计。current_jobs_known=false且current_job_count=null表示无法确认当前制作数量，不能当作0。有制作关联、制作中、关联待核等标记可能重叠。制作是否完成不证明发布。';
 context.display_rules.read_change_selection='screen.selected_keys是本机选中的作品身份；selection_kind=batch表示Fann上一批明确身份的作品，跨环节只按相同身份查看当前状态，不是读取变化或业务关联；selection_source_count是本环节本次返回的成员数，selection_missing_count是未返回数，独立于当前/完成范围和状态筛选，不能把筛选排除的成员说成缺项。selection_kind=related表示按来源明确的身份关联追踪得到的一组作品，不能称为最近发生变化；其它类型才表示从最近读取比较选中。当前状态与数量仍按本次来源重新计算。它不是上游事件记录，不能证明任务新建、完成或发生时间，不能据此编造之前的状态。matched_count按本次来源核对全部传入选择；selection_keys_count是传入身份数。selected_keys与matched_record_keys会为模型截取前64个身份，selection_keys_truncated仅表示这些明细身份截短，不能将其长度当成完整匹配数。selection_truncated=true才表示用户的选择本身过大、仅传入部分身份，不能把该子集数当作全部关联或变化数。';
 context.display_rules.trace_association='screen.trace_origin指定跨环节追踪的起点身份，关联已按本次来源重新解析，浏览器原传入的selected_keys不作为关联事实。association_available=false表示无法确认当前关联范围，不能把空列表说成零任务；association_complete=false表示关联信息未齐，仅能说明已知关联，不能说覆盖全部。关联已解除时不得继续回答此前选中的任务；它们可能仍存在于其它来源中，但不属于本次关联范围。';
 context.display_rules.node_records='制作nodes是节点里程碑记录。state=not_recorded、status_label=未记录表示当前版次没有该节点的里程碑记录，不证明实际工作未开始，也不证明没有成片或封面；source_state=not_started仅保留来源枚举供追溯，不作为实际进度结论。对用户优先使用status_label。若工作台已完成交付或details记录有成片、包装通过等事实，应保留这些成果事实，并将缺项描述为节点记录未补齐，不能写成“封面、视频、交付未开始”或推翻完成记录。';
 context.display_rules.topic_list='用户明确换问最近选题时，使用kind=topic及facts.topics的独立选题库，按collected_at采集时间排序，缺采集时间才参考published_at或updated_at。不能用制作记录更新时间替代选题采集时间，不能沿用上一轮的制作记录冒充新选题；明确查询制作关联或单条作品时再说明对应事实。';
 if(topicListRequest(question))context.query_focus={kind:'topic_list',source:'topics',available:view.feeds.topics.known,ordered_keys:records.filter(r=>r.kind==='topic').map(r=>r.key),guide:'本次明确查询选题列表，优先回答上述独立选题记录并引用topics环节；此前的制作问题仅作对话背景。来源未知时明确无法确认，不能换用制作列表。'};
 context.display_rules.coverage='全景其它工位未接入独立任务来源，数量与状态未知；不要拿本工作区的选题/制作数据冒充这些全景工位的数据。用户问整个工作室时，明确统计只覆盖怎么用好AI，不能报整个工作室总数或断言其它工位正常。用户明确问怎么用好AI内部的选题、制作等环节时，仍按已接入数据回答。';
 context.display_state={production:{mode:!view.feeds.production.known?'unknown':current.length?'current_tasks_only':'completed_history_only',current_tasks:counts.production.current,completed_history_in_rotation:!view.feeds.production.known?null:current.length?0:counts.production.completed_records,exclusive:true,explanation:!view.feeds.production.known?'制作数据暂不可用，不能确认工作屏应显示哪些任务。':current.length?`房间内制作小屏的轮播列表只包含 ${current.length} 条当前任务；放大制作屏可切换完成记录。用户当前查看范围以screen字段为准。`:'当前制作任务为0，因此房间小屏轮播已完成记录供回看；放大后的查看范围以screen字段为准。'}};
 if(currentScreen){const matched=new Set(currentScreen.matched_record_keys);currentScreen.matched_records_provided=context.records.filter(r=>matched.has(r.key)).length;currentScreen.matched_record_keys=currentScreen.matched_record_keys.slice(0,64);if(currentScreen.selected_keys){currentScreen.selection_keys_count=currentScreen.selected_keys.length;currentScreen.selection_keys_truncated=currentScreen.selected_keys.length>64;currentScreen.selected_keys=currentScreen.selected_keys.slice(0,64)}}
 if(currentScreen)currentScreen.displayed_records.forEach(r=>{r.detail_included=false});
 if(reference){context.query_scope.ordered_records.forEach(r=>{r.detail_included=false});const included=new Set(context.records.map(r=>r.key));context.query_scope.details_provided=reference.priority_keys.filter(k=>included.has(k)).length;}
 while(Buffer.byteLength(JSON.stringify(context))>175000&&context.records.length>1){context.records.pop();context.retrieval.provided_records=context.records.length;}
 if(currentScreen){const included=new Set(context.records.map(r=>r.key));currentScreen.displayed_records.forEach(r=>{r.detail_included=included.has(r.key)});currentScreen.matched_records_provided=context.records.filter(r=>matchedScreenKeys.has(r.key)).length;}
 if(reference){const included=new Set(context.records.map(r=>r.key));context.query_scope.ordered_records.forEach(r=>{r.detail_included=included.has(r.key)});context.query_scope.details_provided=reference.priority_keys.filter(k=>included.has(k)).length;}
 return {view,context};
}
function modelAnswer(model,view,context){
 if(typeof model?.answer!=='string'||!model.answer.trim()||model.answer.length>10000)throw new AssistantError('invalid_answer');
 const refs=Array.isArray(model.refs)?model.refs.slice():[];
 if(refs.length>20)throw new AssistantError('invalid_answer');
 // Some successful answers name the selected work but omit the model's refs.
 // Attach only an unambiguous, explicitly named sole result, using the same
 // source-owned destination resolver as normal citations.
 if(!refs.length&&context.screen?.available&&context.screen.matched_count===1){
  const row=view.rows.find(r=>r.key===context.screen.matched_record_keys[0]),stage=context.screen.stage;
  if(row&&row.title.length>=4&&model.answer.includes(row.title)&&view.rows.filter(r=>r.title===row.title).length===1&&row.facts[stage])refs.push({key:row.key,stage});
 }
 const rows=new Map(view.rows.map(r=>[r.key,r])),cards=[],links=[],seen=new Set(),resolved=[];
 for(const ref of refs){
  if(typeof ref?.key!=='string'||!rows.has(ref.key)||ref.stage!==undefined&&!STAGES.includes(ref.stage))throw new AssistantError('invalid_reference');
  const row=rows.get(ref.key),stages=ref.stage?[ref.stage]:Object.keys(row.facts);
  if(stages.some(s=>!row.facts[s]))throw new AssistantError('invalid_reference');
  if(!resolved.some(item=>item.key===row.key))resolved.push({key:row.key,id:row.id,title:row.title,stage:ref.stage||null});
  for(const stage of stages)for(const link of row.facts[stage]?.links||[])if(!links.some(l=>l.url===link.url))links.push({...link,row_key:row.key,title:row.title});
  if(seen.has(row.key)){const card=cards.find(c=>c.key===row.key);card.stages=[...new Set([...card.stages,...stages])];continue;}seen.add(row.key);
  cards.push({key:row.key,id:row.id,title:row.title,cover_url:row.cover_url,stages,detail:stages.map(s=>NAMES[s]+'：'+row.facts[s].label).join('\n')});
 }
 return {version:1,kind:'conversation',text:model.answer.trim(),cards,links,refs:resolved,feed_times:Object.fromEntries(Object.entries(context.source_times).map(([name,source])=>[name,source.observed_at])),source_times:context.source_times,...(context.query_scope?{query_context:context.query_scope}:{})};
}
function createAssistantService({getSnapshot,complete,now=()=>Date.now(),timeouts}={}){
 return async function ask(input,{signal,onTrace}={}){
  const lifecycle=createQuestionLifecycle({signal,onTrace,timeouts});let outcome='ok',freshSnapshot=null,viewContext=null;
  try{lifecycle.signal.throwIfAborted();
  const question=normalizeInput(input);
  const displayedRead=input?.displayed_read===true;
  if(Assistant.isSmallTalk(question.question))return {version:1,kind:'conversation',text:'我是 Fann，负责帮你查询“怎么用好 AI”工作区。你可以直接问现在有多少条在制作、哪些需要你处理、某个作品做到哪一步，或让我说明处理顺序。查到任务后，我会给出对应工作入口；也可以接着问“第一条呢”“为什么卡在这里”。',cards:[],links:[],refs:[]};
  let snapshot;try{snapshot=await lifecycle.run('source',signal=>getSnapshot({signal}));}catch(error){
   const cancelled=error instanceof AssistantError&&error.code==='question_cancelled';
   let remembered=null;
   try{remembered=!cancelled&&displayedRead&&typeof getSnapshot.remembered==='function'?getSnapshot.remembered():null;}catch{remembered=null;}
   if(!remembered||remembered.version!==1||remembered.status!=='ok')throw error instanceof AssistantError?error:new AssistantError('source_unavailable');
   snapshot=remembered;
  }
  const workPlan=typeof complete==='function'?WorkPages.request(question.question,question.work_browse,question.screen):null;
  if(workPlan){
   const view=Assistant.project(snapshot,{now:now()});if(!view.available)throw new AssistantError('source_unavailable');
   freshSnapshot=snapshot;viewContext=screenContext(snapshot,view,question.screen);
   const scope=screenContext(snapshot,view,{surface:'focus',stage:workPlan.stage,scope:workPlan.scope,status_filter:workPlan.status_filter,query:workPlan.query,displayed_keys:[]});
   const page=WorkPages.page(view,workPlan,scope),context={source_times:Object.fromEntries(Object.entries(view.feeds).map(([name,f])=>[name,{available:f.known,observed_at:f.observed_at}]))};
   return {...modelAnswer(page.model,view,context),work_browse:page.work_browse,work_page:page.work_page,topic_browse:null,studio_snapshot:snapshot,view_context:viewContext};
  }
  const topicPlan=typeof complete==='function'?TopicPages.request(question.question,question.topic_browse,question.screen):null;
  if(topicPlan){
   const view=Assistant.project(snapshot,{now:now()});if(!view.available)throw new AssistantError('source_unavailable');
   freshSnapshot=snapshot;viewContext=screenContext(snapshot,view,question.screen);
   const page=TopicPages.page(view,topicPlan),context={source_times:Object.fromEntries(Object.entries(view.feeds).map(([name,f])=>[name,{available:f.known,observed_at:f.observed_at}]))};
   return {...modelAnswer(page.model,view,context),topic_browse:page.topic_browse,topic_page:page.topic_page,work_browse:null,studio_snapshot:snapshot,view_context:viewContext};
  }
  const {view,context}=buildContext(snapshot,{now:now(),question:question.question,history:question.history,screen:question.screen,previous_refs:question.previous_refs,topic_browse:question.topic_browse,work_browse:question.work_browse});
  if(!view.available)throw new AssistantError('source_unavailable');
  freshSnapshot=snapshot;viewContext=context.screen;
  const statistics=SourceStatistics.answer(snapshot,view,context,question.question);
  if(statistics)return {...modelAnswer(statistics.model,view,context),studio_snapshot:snapshot,view_context:context.screen,answer_origin:'source_statistics',model_invoked:false,statistics:statistics.statistics};
  if(typeof complete!=='function')return {...Assistant.answer(snapshot,question.question,{now:now()}),version:1,mode:'task_query',studio_snapshot:snapshot,view_context:context.screen};
  let model;try{model=await lifecycle.run('model',signal=>complete({...question,context},{signal}));}catch(error){const code=['byok_not_configured','byok_auth_invalid','byok_quota_exhausted','byok_rate_limited','byok_model_not_found','byok_key_unavailable','byok_invalid_endpoint','byok_invalid_response','byok_network','byok_config_unavailable'].includes(error?.code)?error.code:error?.code==='byok_timeout'?'model_timeout':'model_unavailable';throw error instanceof AssistantError?error:new AssistantError(code);}
  return {...modelAnswer(model,view,context),studio_snapshot:snapshot,view_context:context.screen,...(model.model_info?{model_info:model.model_info}:{}),...(model.usage?{model_usage:model.usage}:{})};
  }catch(error){outcome=error instanceof AssistantError?error.code:'assistant_unavailable';if(freshSnapshot&&error instanceof AssistantError&&error.code!=='question_cancelled'){error.studio_snapshot=freshSnapshot;error.view_context=viewContext;}throw error;}finally{lifecycle.finish(outcome)}
 };
}
module.exports={AssistantError,normalizeInput,buildContext,modelAnswer,createAssistantService};
