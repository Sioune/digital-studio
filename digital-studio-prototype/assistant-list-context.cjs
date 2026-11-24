'use strict';
const Filters=require('./dist/workflow-filters.js');
const names={topics:'选题',production:'制作记录',archive:'入仓记录',publish:'发布记录',analysis:'计划采样记录'};
function normalizeBatch(value,seen,kind){
 if(!Array.isArray(value)||value.length>20)return null;
 const allowed=new Set(seen),valid=kind==='topic'?/^topic:[A-Za-z0-9_-]{1,160}$/:/^work:[A-Za-z0-9_-]{1,160}$/;
 return value.every(k=>typeof k==='string'&&valid.test(k)&&allowed.has(k))&&new Set(value).size===value.length?value.slice():null;
}
function referenceKind(question){
 const q=question.normalize('NFKC').replace(/[“"「《][^”"」》]*[”"」》]/g,'');
 if(/屏上|屏幕上|当前页|当前工作屏|这里/.test(q))return null;
 if(/全部匹配|所有匹配|整个查询范围|这个筛选范围|本次匹配/.test(q))return 'listing';
 return /这(?:一)?批|这(?:一)?组|这几条|上一批|刚才(?:列出|那批|这些|列表)|上面这些/.test(q)?'batch':null;
}
function create(snapshot,view,{question,listing,scope}={}){
 const kind=referenceKind(question);if(!kind||!listing)return null;
 const stage=listing?.kind==='recent_topics'?'topics':listing?.stage||null;
 const keys=kind==='batch'?listing?.batch_keys:scope?.available?scope.matched_record_keys:null,known=Array.isArray(keys),selected=known?keys:[];
 const rows=new Map(view.rows.map(r=>[r.key,r])),scopeKeys=new Set(scope?.available?scope.matched_record_keys:[]),stageNames=stage==='topics'?['topics']:stage?['production','archive','publish','analysis']:[];
 const completed=new Set((Array.isArray(snapshot?.production)?snapshot.production:[]).filter(w=>{const s=Array.isArray(w.production_workspace?.sections)?w.production_workspace.sections:[w.production_workspace?.section];return s.includes('completed')&&!s.includes('in_progress')}).map(w=>w.id));
 const groups=Object.fromEntries(stageNames.map(name=>{
  const feed=view.feeds[name==='topics'?'topics':name==='production'?'production':'pipeline'],available=known&&feed.known,records=selected.map(k=>rows.get(k)).filter(r=>r?.facts[name]);
  const group={available,source_available:feed.known,observed_at:feed.observed_at,unit:name==='topics'?'topic':'work',found_count:available?records.length:null,missing_count:available?selected.length-records.length:null,complete:available?records.length===selected.length:null,status_counts:available?Filters.counts(name,records.map(r=>r.facts[name])):null};
  if(name==='production'){const currentRows=records.filter(r=>r.facts.production.activity===true),completedRows=records.filter(r=>completed.has(r.id));group.current_records=available?currentRows.length:null;group.completed_records=available?completedRows.length:null;group.scope_status_counts={all:group.status_counts,current:available?Filters.counts(name,currentRows.map(r=>r.facts.production)):null,completed:available?Filters.counts(name,completedRows.map(r=>r.facts.production)):null};}
  return [name,group];
 }));
 const origin=groups[stage],inFilter=known&&scope?.available?selected.filter(k=>scopeKeys.has(k)).length:null;
 const context={kind,stage,identity_known:known,selected_count:known?selected.length:null,label:(kind==='batch'?'上一批':'当前查询的全部匹配')+(names[stage]||'记录')+(known?' · '+selected.length+' 条':' · 范围待确认'),
  original_scope:{scope:listing?.scope||'all',query:listing?.query||'',status_filter:listing?.status_filter||'all',available:scope?.available??false,matched_count:scope?.matched_count??null,source_observed_at:scope?.source_observed_at||null},
  in_original_filter_count:inFilter,outside_original_filter_count:inFilter!==null&&origin?.available?origin.found_count-inFilter:null,stages:groups,
  ordered_records:selected.slice(0,kind==='batch'?20:64).map((key,i)=>({position:kind==='batch'?i+1:null,key,present_at_origin:origin?.available?Boolean(rows.get(key)?.facts[stage]):null,matches_original_filter:scope?.available?scopeKeys.has(key):null})),identities_truncated:selected.length>64,
  guide:'这是用户明确说这一批/这组或全部匹配时的提问对象，优先于背景screen与全工作区counts。batch按上一批实际展示的身份固定成员，单条追问不改变这组；listing按本次来源重新计算原筛选的完整匹配。stages中统计覆盖这组完整成员，数字在明细裁剪前计算，不能用records候选条数替代。每个环节按自己的available判断：身份已知时一个来源失效，不影响其它有效来源查询这组。missing_count表示该独立来源本次未返回相应成员记录，不能说成员已删除、未开始或计为失败；状态只覆盖found_count条，complete=false时说明缺项。in_original_filter_count与outside_original_filter_count只表示当前是否仍符合原筛选，已移出者仍属于这批身份并按最新事实统计。identity_known=false时不能从上次单条回复、累计seen数量、候选或全工作区数量补成这一批，需明确范围待确认。状态标签可能重叠，不相加；发布done是站内状态，采样状态按作品计，不当作任务数或分析结论。production.current_records是这组当前制作，completed_records是这组完成记录分组，不能用全工作区总量替换。ordered_records只供身份与序号定位，不提供旧状态；detail_included=false时不能引用未提供明细的记录。'};
 if(kind==='listing')context.guide+=' 全部匹配中的position为空，仅提供部分身份，不代表当前跨所有结果的展示序号，不能据数组顺序猜全局第几条。';
 context.guide+=' complete=false时统计只覆盖已返回的成员，未返回成员的状态不能按零补齐。';
 return {context,priority_keys:selected};
}
module.exports={normalizeBatch,referenceKind,create};
