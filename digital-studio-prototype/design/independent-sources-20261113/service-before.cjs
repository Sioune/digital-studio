'use strict';
const Assistant=require('./dist/studio-assistant.js');
const ProductionFilters=require('./dist/production-filters.js');
const Coverage=require('./dist/studio-coverage.js');
const STAGES=['topics','production','archive','publish','analysis'];
const NAMES={topics:'选题',production:'制作',archive:'入仓',publish:'发布',analysis:'采样'};
const {AssistantError,createQuestionLifecycle}=require('./assistant-request-lifecycle.cjs');
const short=(value,length=200)=>typeof value==='string'?value.slice(0,length):null;
const rowKey=value=>typeof value==='string'&&/^(?:work|topic):[A-Za-z0-9_-]{1,160}$/.test(value);
const beijing=value=>typeof value==='string'&&Number.isFinite(Date.parse(value))?new Date(Date.parse(value)+8*3600000).toISOString().replace('Z','+08:00'):null;
function normalizeScreen(value){
 if(!value||!['panorama','workspace','focus','detail'].includes(value.surface))return null;
 const stage=STAGES.includes(value.stage)?value.stage:null;
 if(['focus','detail'].includes(value.surface)&&!stage)return null;
 return {surface:value.surface,stage:['focus','detail'].includes(value.surface)?stage:null,scope:stage==='production'&&['current','completed','all'].includes(value.scope)?value.scope:'all',query:short(value.query,200)||'',status_filter:value.surface==='focus'&&stage==='production'&&ProductionFilters.has(value.status_filter)?value.status_filter:'all',observed_at:typeof value.observed_at==='string'&&Number.isFinite(Date.parse(value.observed_at))?value.observed_at:null,displayed_keys:[...new Set((Array.isArray(value.displayed_keys)?value.displayed_keys:[]).filter(rowKey))].slice(0,64),selected_key:rowKey(value.selected_key)?value.selected_key:null};
}
function screenContext(snapshot,view,requested){
 const screen=normalizeScreen(requested);if(!screen)return null;
 const stage=screen.stage,feed=stage==='topics'?view.feeds.topics:stage==='production'?view.feeds.production:view.feeds.pipeline;
 const label=stage?NAMES[stage]+(screen.surface==='detail'?'工作详情':'工作屏')+(stage==='production'&&screen.surface==='focus'?' · '+({current:'当前制作',completed:'完成记录',all:'全部记录'})[screen.scope]:'')+(screen.status_filter!=='all'?' · '+ProductionFilters.label(screen.status_filter):'')+(screen.query?' · 搜索「'+screen.query+'」':''):screen.surface==='workspace'?'怎么用好 AI · 工作区全景':'工作室全景';
 const base=stage==='topics'?snapshot?.topics:stage==='production'?snapshot?.production:snapshot?.works;
 const keys=new Set((stage&&feed.known&&Array.isArray(base)?base:[]).map(w=>(stage==='topics'?'topic:':'work:')+w.id));
 let rows=view.rows.filter(r=>keys.has(r.key));
 if(stage==='production'){
  const sections=new Map((Array.isArray(snapshot?.production)?snapshot.production:[]).map(w=>[w.id,Array.isArray(w.production_workspace?.sections)?w.production_workspace.sections:[w.production_workspace?.section]]));
  if(screen.scope==='current')rows=rows.filter(r=>sections.get(r.id)?.includes('in_progress'));
  if(screen.scope==='completed')rows=rows.filter(r=>sections.get(r.id)?.includes('completed')&&!sections.get(r.id)?.includes('in_progress'));
 }
 if(stage==='production')rows=rows.filter(r=>ProductionFilters.matches(r.facts.production,screen.status_filter));
 if(screen.surface==='detail')rows=rows.filter(r=>r.key===screen.selected_key);
 const query=screen.query.trim().normalize('NFKC').toLocaleLowerCase();
 if(query)rows=rows.filter(r=>[r.title,...(r.search_titles||[])].some(title=>typeof title==='string'&&title.normalize('NFKC').toLocaleLowerCase().includes(query)));
 const matched=new Set(rows.map(r=>r.key)),available=Boolean(stage?feed.known:view.available);
 return {...screen,label,available,source_observed_at:stage?feed.observed_at:snapshot?.observed_at||null,matched_count:stage&&available?rows.length:null,matched_record_keys:rows.map(r=>r.key),displayed_records:screen.displayed_keys.map((key,i)=>({position:i+1,key,available:keys.has(key),still_in_results:available?matched.has(key):null})),guide:'这是用户提问时所看的范围，统计已用本次最新来源重新计算。status_filter是当前状态标记，matched_count为筛选后完整结果数；各标记可能重叠，数量不能相加。这里/这些作品默认指本范围；明确问全工作室或其它环节时服从问题。单条搜索结果可对应这条；多条且指代不明时先澄清。屏上第几条按displayed_records的身份顺序查询最新事实，移出范围要说明变化；普通连续追问第一条优先沿用上轮回答顺序。浏览器记录不代替来源事实；available=false或未提供明细时不得推断完成、正常或零任务。'};
}
function screenPriority(screen,question,history){
 if(!screen?.stage)return [];
 const displayed=screen.displayed_records.filter(r=>r.available).map(r=>r.key),ordinal=question.match(/第\s*([0-9]{1,2}|[一二三四五六七八九十]{1,3})\s*[条个项]/),digits={一:1,二:2,三:3,四:4,五:5,六:6,七:7,八:8,九:9};
 let target=null;
 if(ordinal&&(/屏|这里|当前页|当前结果/.test(question)||!history.length)){
  const token=ordinal[1],n=/^[0-9]+$/.test(token)?Number(token):token.includes('十')?(digits[token.split('十')[0]]||1)*10+(digits[token.split('十')[1]]||0):digits[token];
  target=screen.displayed_records[n-1]?.key;
 }
 return [...new Set([target,...displayed,...screen.matched_record_keys].filter(Boolean))];
}
function normalizeInput(input){
 if(!input||typeof input.question!=='string'||!input.question.trim()||input.question.length>1000)throw new AssistantError('invalid_question');
 const history=[];
 for(const item of Array.isArray(input.history)?input.history.slice(-8):[]){
  if(!['user','assistant'].includes(item?.role)||typeof item.content!=='string')continue;
  let content=item.content.slice(0,2400);
  if(item.role==='assistant'&&Array.isArray(item.refs)){
   const ordered=item.refs.slice(0,8).filter(r=>typeof r?.key==='string'&&typeof r.title==='string').map((r,i)=>`${i+1}. ${short(r.key,180)} 《${short(r.title)}》`);
   if(ordered.length)content+='\n上轮展示的任务顺序：\n'+ordered.join('\n');
  }
  history.push({role:item.role,content:content.slice(0,3000)});
 }
 while(history.reduce((n,m)=>n+m.content.length,0)>12000)history.shift();
 const screen=normalizeScreen(input.screen);
 return {question:input.question.trim(),history,stage:screen?screen.stage:STAGES.includes(input.stage)?input.stage:null,screen};
}
function compactFact(fact){
 const out={state:fact.state,label:short(fact.label,350),visual:fact.visual,active:fact.activity,manual_required:fact.manual_required===true,updated_at:fact.updated_at};
 if(fact.job_ids)out.linked_job_ids=fact.job_ids;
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
  out.nodes=(fact.detail.nodes||[]).map(n=>({node:n.node,label:n.label,state:n.state}));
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
function selectRecords(records,question,history,priorityKeys=[]){
 const chosen=new Map(),counts={work:0,topic:0};
 const add=record=>{if(!record||chosen.has(record.key)||counts[record.kind]>=(record.kind==='topic'?24:40))return;chosen.set(record.key,record);counts[record.kind]++;};
 const recent=record=>record.kind==='topic'?(Date.parse(record.facts.topics.collected_at)||Date.parse(record.facts.topics.published_at)||Date.parse(record.facts.topics.updated_at)||0):Math.max(0,...Object.values(record.facts).flatMap(f=>[f.collected_at,f.published_at,f.updated_at]).map(d=>Date.parse(d)||0));
 const past=history.map(m=>m.content).join('\n');
 for(const record of records)if(past.includes(record.key))add(record);
 const q=(question||'').toLocaleLowerCase(),simple=q.replace(/现在|目前|当前|今天|最近|最新|工作室|工作|制作|选题|视频|任务|作品|帮我|请问|多少|几个|哪些|什么|为什么|为啥|处理|完成|审核|进度|状态|情况|平台|发布|入仓|归仓|分析|采样|屏幕|显示|都是|需要|第一条|第二条|第三条|这条|那条|这个|那个|可以|推荐|我|你|吗|呢|的/g,'');
 const words=simple.match(/[a-z0-9][a-z0-9.+-]{2,}/g)||[];
 for(const chars of simple.match(/[\u3400-\u9fff]+/g)||[])for(let n=2;n<=Math.min(4,chars.length);n++)for(let i=0;i+n<=chars.length;i++)words.push(chars.slice(i,i+n));
 const matches=records.map(record=>{const title=[record.title,...record.aliases].join(' ').toLocaleLowerCase();return {record,score:q.includes(record.id)?1000:words.reduce((n,w)=>n+(title.includes(w)?w.length:0),0)};}).filter(x=>x.score>=2).sort((a,b)=>b.score-a.score||recent(b.record)-recent(a.record));
 for(const item of matches.slice(0,16))add(item.record);
 const byKey=new Map(records.map(r=>[r.key,r]));for(const key of priorityKeys)add(byKey.get(key));
 const work=records.filter(r=>r.kind==='work');
 const priority=r=>Object.values(r.facts).some(f=>f.active===true&&(f.visual==='blocked'||f.manual_required))?0:Object.values(r.facts).some(f=>f.active===true&&f.state!=='done')?1:2;
 work.sort((a,b)=>priority(a)-priority(b)||recent(b)-recent(a));for(const record of work)add(record);
 const topics=records.filter(r=>r.kind==='topic').sort((a,b)=>recent(b)-recent(a)||(Date.parse(b.facts.topics.published_at)||0)-(Date.parse(a.facts.topics.published_at)||0));for(const record of topics)add(record);
 return [...chosen.values()];
}
function buildContext(snapshot,{now=Date.now(),question='',history=[],screen=null}={}){
 const view=Assistant.project(snapshot,{now});
 const current=view.works.filter(r=>r.facts.production?.activity===true),topics=view.topics.map(r=>r.facts.topics);
 const completedIds=new Set((Array.isArray(snapshot?.production)?snapshot.production:[]).filter(w=>{const sections=Array.isArray(w.production_workspace?.sections)?w.production_workspace.sections:[w.production_workspace?.section];return sections.includes('completed')&&!sections.includes('in_progress')}).map(w=>w.id));
 const counts={topics:{available:view.feeds.topics.known,total:topics.length,unlinked_pending:topics.filter(f=>f.unlinked_pending).length,linked:topics.filter(f=>f.linkage_known&&f.job_count>0).length},production:{available:view.feeds.production.known,current:current.length,executing:current.filter(r=>r.facts.production.visual==='running').length,awaiting_owner:current.filter(r=>r.facts.production.manual_required).length,waiting:current.filter(r=>r.facts.production.state==='waiting').length,failures:current.filter(r=>r.facts.production.visual==='blocked').length,completed_records:view.works.filter(r=>completedIds.has(r.id)).length},workflows:{available:view.feeds.pipeline.known,total:view.works.filter(r=>r.facts.archive||r.facts.publish||r.facts.analysis).length},sampling:view.sampling};
 for(const group of [counts.topics,counts.production,counts.workflows,counts.sampling])if(group.available===false||group.known===false)for(const key of Object.keys(group))if(typeof group[key]==='number')group[key]=null;
 const allRecords=view.rows.map(row=>({key:row.key,id:row.id,kind:row.kind,title:short(row.title),aliases:(row.search_titles||[]).slice(0,3).map(t=>short(t)).filter(Boolean),facts:Object.fromEntries(Object.entries(row.facts).map(([name,fact])=>[name,compactFact(fact)]))}));
 const currentScreen=screenContext(snapshot,view,screen);
 const matchedScreenKeys=new Set(currentScreen?.matched_record_keys||[]);
 const records=selectRecords(allRecords,question,history,screenPriority(currentScreen,question,history));
 const context={version:1,workspace:'怎么用好AI',timezone:'Asia/Shanghai',generated_at:new Date(now).toISOString(),retrieval:{total_records:allRecords.length,provided_records:records.length,note:'汇总数量覆盖完整快照；明细为按问题、上轮引用、当前关注及近期时间选出的候选，不能把候选数当作全部任务数。'},display_rules:{production_empty_current:'当前制作任务为0时，制作屏会展示已完成制作记录供回看；完成记录不是正在制作的任务。',production_browse:'房间内制作小屏按当前任务优先轮播；放大制作工作屏后可在当前制作、完成记录和全部记录间切换，也可搜索完成作品。完成记录按工作台completed分组且非当前任务统计；全部记录的已完成状态筛选还可能包含只在published分组的记录。制作完成不代表平台公开已经核验。',pending_topics:'未关联待选题不等于需要本人审核的制作任务。',sampling:'历史采样失败不等于当前异常；采样完成不等于已形成分析结论。逐平台计划采样任务与已有指标见sampling_results，范围仅为计划采样，不含后续跟进，不能称为当前实时播放或所有最新数据。对用户使用计划采样/后续跟进等中文，不输出collection/followup等内部字段名。sampling_results中的时间已转换为+08:00北京时间，引用时使用这个时间并明确为北京时间，不原样输出UTC或重复加八小时。按publication_task_id分开，不同平台不汇总或直接排名；observed_at是实际采样时点，不是本次读取或当前实时指标。delta是同平台同任务同指标两次实际采样值之差，不能声称是固定24小时增长或因果效果。unit为unspecified的率与时长只可引用原始值，单位未知，不转换百分比或跨平台比较。缺指标不填0，不把采样覆盖率当完播率。',record_times:'updated_at仅表示来源记录更新时间。事实没有提供独立的入仓发生时间或发布完成时间，不能把记录更新时间当作这些事件发生的时间。',publication:'逐平台发布状态见facts.publish.publication。summary计数为记录条数，platforms为分平台分组；同平台多记录须说明冲突或多条，不能任意取一条。目标集合未知或目标记录缺失时，不说所有平台完成；缺记录不等于失败。记录updated_at不是公开时间；只有已核验的published_at才是平台公开时间。stage的active控制是否为当前工作，历史失败不冒充当前异常。站内发布记录或执行器回执，与独立核验平台已公开是不同证据。'},source_times:Object.fromEntries(Object.entries(view.feeds).map(([name,f])=>[name,{available:f.known,observed_at:f.observed_at}])),counts,records};
 if(currentScreen)context.screen=currentScreen;
 context.coverage=Coverage.project();
 context.display_rules.coverage='全景其它工位未接入独立任务来源，数量与状态未知；不要拿本工作区的选题/制作数据冒充这些全景工位的数据。用户问整个工作室时，明确统计只覆盖怎么用好AI，不能报整个工作室总数或断言其它工位正常。用户明确问怎么用好AI内部的选题、制作等环节时，仍按已接入数据回答。';
 context.display_state={production:{mode:!view.feeds.production.known?'unknown':current.length?'current_tasks_only':'completed_history_only',current_tasks:counts.production.current,completed_history_in_rotation:!view.feeds.production.known?null:current.length?0:counts.production.completed_records,exclusive:true,explanation:!view.feeds.production.known?'制作数据暂不可用，不能确认工作屏应显示哪些任务。':current.length?`房间内制作小屏的轮播列表只包含 ${current.length} 条当前任务；放大制作屏可切换完成记录。用户当前查看范围以screen字段为准。`:'当前制作任务为0，因此房间小屏轮播已完成记录供回看；放大后的查看范围以screen字段为准。'}};
 if(currentScreen){const matched=new Set(currentScreen.matched_record_keys);currentScreen.matched_records_provided=context.records.filter(r=>matched.has(r.key)).length;currentScreen.matched_record_keys=currentScreen.matched_record_keys.slice(0,64);}
 while(Buffer.byteLength(JSON.stringify(context))>175000&&context.records.length>1){context.records.pop();context.retrieval.provided_records=context.records.length;}
 if(currentScreen){const included=new Set(context.records.map(r=>r.key));currentScreen.displayed_records.forEach(r=>{r.detail_included=included.has(r.key)});currentScreen.matched_records_provided=context.records.filter(r=>matchedScreenKeys.has(r.key)).length;}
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
  if(seen.has(row.key))continue;seen.add(row.key);
  cards.push({key:row.key,id:row.id,title:row.title,cover_url:row.cover_url,detail:stages.map(s=>NAMES[s]+'：'+row.facts[s].label).join('\n')});
 }
 return {version:1,kind:'conversation',text:model.answer.trim(),cards,links,refs:resolved,feed_times:Object.fromEntries(Object.entries(context.source_times).map(([name,source])=>[name,source.observed_at])),source_times:context.source_times};
}
function createAssistantService({getSnapshot,complete,now=()=>Date.now(),timeouts}={}){
 return async function ask(input,{signal,onTrace}={}){
  const lifecycle=createQuestionLifecycle({signal,onTrace,timeouts});let outcome='ok',freshSnapshot=null,viewContext=null;
  try{lifecycle.signal.throwIfAborted();
  const question=normalizeInput(input);
  const plain=question.question.replace(/[\s？?！!。]/g,'');
  if(/^(?:你好|您好|嗨|在吗|谢谢|你是谁|你叫什么|你能做什么|你会什么|你有什么用|我能问什么|怎么用你)$/.test(plain))return {version:1,kind:'conversation',text:'我是 Fann，负责帮你查询“怎么用好 AI”工作区。你可以直接问现在有多少条在制作、哪些需要你处理、某个作品做到哪一步，或让我说明处理顺序。查到任务后，我会给出对应工作入口；也可以接着问“第一条呢”“为什么卡在这里”。',cards:[],links:[],refs:[]};
  let snapshot;try{snapshot=await lifecycle.run('source',signal=>getSnapshot({signal}));}catch(error){throw error instanceof AssistantError?error:new AssistantError('source_unavailable');}
  const {view,context}=buildContext(snapshot,{now:now(),question:question.question,history:question.history,screen:question.screen});
  if(!view.available)throw new AssistantError('source_unavailable');
  freshSnapshot=snapshot;viewContext=context.screen;
  if(typeof complete!=='function')return {...Assistant.answer(snapshot,question.question,{now:now()}),version:1,mode:'task_query',studio_snapshot:snapshot,view_context:context.screen};
  let model;try{model=await lifecycle.run('model',signal=>complete({...question,context},{signal}));}catch(error){throw error instanceof AssistantError?error:new AssistantError('model_unavailable');}
  return {...modelAnswer(model,view,context),studio_snapshot:snapshot,view_context:context.screen};
  }catch(error){outcome=error instanceof AssistantError?error.code:'assistant_unavailable';if(freshSnapshot&&error instanceof AssistantError&&error.code!=='question_cancelled'){error.studio_snapshot=freshSnapshot;error.view_context=viewContext;}throw error;}finally{lifecycle.finish(outcome)}
 };
}
module.exports={AssistantError,normalizeInput,buildContext,modelAnswer,createAssistantService};
