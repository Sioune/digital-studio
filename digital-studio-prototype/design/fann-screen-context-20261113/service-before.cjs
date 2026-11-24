'use strict';
const Assistant=require('./dist/studio-assistant.js');
const STAGES=['topics','production','archive','publish','analysis'];
const NAMES={topics:'选题',production:'制作',archive:'入仓',publish:'发布',analysis:'采样'};
class AssistantError extends Error{constructor(code){super(code);this.code=code;}}
const short=(value,length=200)=>typeof value==='string'?value.slice(0,length):null;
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
 return {question:input.question.trim(),history,stage:STAGES.includes(input.stage)?input.stage:null};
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
 return out;
}
function selectRecords(records,question,history){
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
 const work=records.filter(r=>r.kind==='work');
 const priority=r=>Object.values(r.facts).some(f=>f.active===true&&(f.visual==='blocked'||f.manual_required))?0:Object.values(r.facts).some(f=>f.active===true&&f.state!=='done')?1:2;
 work.sort((a,b)=>priority(a)-priority(b)||recent(b)-recent(a));for(const record of work)add(record);
 const topics=records.filter(r=>r.kind==='topic').sort((a,b)=>recent(b)-recent(a)||(Date.parse(b.facts.topics.published_at)||0)-(Date.parse(a.facts.topics.published_at)||0));for(const record of topics)add(record);
 return [...chosen.values()];
}
function buildContext(snapshot,{now=Date.now(),question='',history=[]}={}){
 const view=Assistant.project(snapshot,{now});
 const current=view.works.filter(r=>r.facts.production?.activity===true),topics=view.topics.map(r=>r.facts.topics);
 const counts={topics:{available:view.feeds.topics.known,total:topics.length,unlinked_pending:topics.filter(f=>f.unlinked_pending).length,linked:topics.filter(f=>f.linkage_known&&f.job_count>0).length},production:{available:view.feeds.production.known,current:current.length,executing:current.filter(r=>r.facts.production.visual==='running').length,awaiting_owner:current.filter(r=>r.facts.production.manual_required).length,waiting:current.filter(r=>r.facts.production.state==='waiting').length,failures:current.filter(r=>r.facts.production.visual==='blocked').length,completed_records:view.works.filter(r=>r.facts.production?.activity===false&&r.facts.production.state==='done').length},workflows:{available:view.feeds.pipeline.known,total:view.works.filter(r=>r.facts.archive||r.facts.publish||r.facts.analysis).length},sampling:view.sampling};
 for(const group of [counts.topics,counts.production,counts.workflows,counts.sampling])if(group.available===false||group.known===false)for(const key of Object.keys(group))if(typeof group[key]==='number')group[key]=null;
 const allRecords=view.rows.map(row=>({key:row.key,id:row.id,kind:row.kind,title:short(row.title),aliases:(row.search_titles||[]).slice(0,3).map(t=>short(t)).filter(Boolean),facts:Object.fromEntries(Object.entries(row.facts).map(([name,fact])=>[name,compactFact(fact)]))}));
 const records=selectRecords(allRecords,question,history);
 const context={version:1,workspace:'怎么用好AI',timezone:'Asia/Shanghai',generated_at:new Date(now).toISOString(),retrieval:{total_records:allRecords.length,provided_records:records.length,note:'汇总数量覆盖完整快照；明细为按问题、上轮引用、当前关注及近期时间选出的候选，不能把候选数当作全部任务数。'},display_rules:{production_empty_current:'当前制作任务为0时，制作屏会展示已完成制作记录供回看；完成记录不是正在制作的任务。',production_browse:'房间内制作小屏按当前任务优先轮播；放大制作工作屏后可在当前制作、完成记录和全部记录间切换，也可搜索完成作品。完成记录指制作完成，不代表已发布。',pending_topics:'未关联待选题不等于需要本人审核的制作任务。',sampling:'历史采样失败不等于当前异常；采样完成不等于已形成分析结论。',record_times:'updated_at仅表示来源记录更新时间。事实没有提供独立的入仓发生时间或发布完成时间，不能把记录更新时间当作这些事件发生的时间。',publication:'站内发布记录或执行器回执，与独立核验平台已公开是不同证据。'},source_times:Object.fromEntries(Object.entries(view.feeds).map(([name,f])=>[name,{available:f.known,observed_at:f.observed_at}])),counts,records};
 context.display_state={production:{mode:!view.feeds.production.known?'unknown':current.length?'current_tasks_only':'completed_history_only',current_tasks:counts.production.current,completed_history_in_rotation:!view.feeds.production.known?null:current.length?0:counts.production.completed_records,exclusive:true,explanation:!view.feeds.production.known?'制作数据暂不可用，不能确认工作屏应显示哪些任务。':current.length?`本次制作屏的轮播列表只包含 ${current.length} 条当前任务，不会同时混入已完成制作记录。若用户仍看到全是已完成，这与最新数据不符；尚不能确认旧画面的具体原因，可以重新打开工作区。`:'当前制作任务为0，因此制作屏只轮播已完成记录供回看。'}};
 while(Buffer.byteLength(JSON.stringify(context))>175000&&context.records.length>1){context.records.pop();context.retrieval.provided_records=context.records.length;}
 return {view,context};
}
function modelAnswer(model,view,context){
 if(typeof model?.answer!=='string'||!model.answer.trim()||model.answer.length>10000)throw new AssistantError('invalid_answer');
 const refs=Array.isArray(model.refs)?model.refs:[];
 if(refs.length>20)throw new AssistantError('invalid_answer');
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
function createAssistantService({getSnapshot,complete,now=()=>Date.now()}={}){
 return async function ask(input){
  const question=normalizeInput(input);
  const plain=question.question.replace(/[\s？?！!。]/g,'');
  if(/^(?:你好|您好|嗨|在吗|谢谢|你是谁|你叫什么|你能做什么|你会什么|你有什么用|我能问什么|怎么用你)$/.test(plain))return {version:1,kind:'conversation',text:'我是 Fann，负责帮你查询“怎么用好 AI”工作区。你可以直接问现在有多少条在制作、哪些需要你处理、某个作品做到哪一步，或让我说明处理顺序。查到任务后，我会给出对应工作入口；也可以接着问“第一条呢”“为什么卡在这里”。',cards:[],links:[],refs:[]};
  let snapshot;try{snapshot=await getSnapshot();}catch{throw new AssistantError('source_unavailable');}
  const {view,context}=buildContext(snapshot,{now:now(),question:question.question,history:question.history});
  if(!view.available)throw new AssistantError('source_unavailable');
  if(typeof complete!=='function')return {...Assistant.answer(snapshot,question.question,{now:now()}),version:1,mode:'task_query',studio_snapshot:snapshot};
  let model;try{model=await complete({...question,context});}catch(error){throw error instanceof AssistantError?error:new AssistantError('model_unavailable');}
  return {...modelAnswer(model,view,context),studio_snapshot:snapshot};
 };
}
module.exports={AssistantError,normalizeInput,buildContext,modelAnswer,createAssistantService};
