'use strict';
const F=require('./dist/workflow-filters.js');
const aliases={topics:/选题|话题/,production:/制作|生产/,archive:/入仓|归仓|仓库/,publish:/发布/,analysis:/采样|数据分析|分析/};
const names={topics:'选题',production:'制作',archive:'入仓',publish:'发布',analysis:'计划采样'};
function plan(question,context){
 let q=question.normalize('NFKC').replace(/怎么用好\s*AI/gi,'');
 const quantities=q.match(/多少|几条|几部|几项|几个|数量统计|统计数量/g)||[];
 if(quantities.length!==1||/[“"「《]/.test(q)||/为什么|为何|原因|如何|怎么|建议|优先|优化|比较|对比|是否|能否|今天|昨日|昨天|本周|本月|最近|新增|增长|趋势|完成率|效率|耗时|平均|公开|核验|所有平台|各平台|未完成|没完成|未发布|没发布|未入仓|没入仓|第\s*[0-9一二三四五六七八九十]+/.test(q))return null;
 if(/多少(?:个)?平台|几个平台|平台(?:数量|总数|有多少|有几)/.test(q))return null;
 const mentioned=Object.keys(aliases).filter(k=>aliases[k].test(q));if(mentioned.length>1)return null;
 const here=/这里|屏上|屏幕上|当前页|当前工作屏|当前筛选|当前结果/.test(q),global=/全工作区|整个工作区|整个工作室|全工作室/.test(q),batch=/这(?:一)?批|这(?:一)?组|这几条|上一批|刚才(?:列出|那批|这些|列表)|上面这些|全部匹配|所有匹配/.test(q);
 if(global&&batch)return null;
 const group=!here&&!global&&batch?context.query_scope:null,screen=!global&&!group&&context.screen?.stage&&(here||!mentioned.length)?context.screen:null;
 if(batch&&!group&&!screen)return null;
 const stage=mentioned[0]||group?.stage||screen?.stage;if(!stage||group&&!group.stages?.[stage]||screen&&screen.stage!==stage)return null;
 if(stage==='analysis'&&/任务/.test(q)&&!/作品|视频|记录/.test(q))return null;
 const distribution=/状态/.test(q)&&/各|分别|分布|统计/.test(q);if(/各|分别|分布/.test(q)&&!distribution)return null;
 const tags=new Set(),tag=(name,pattern)=>{q=q.replace(pattern,()=>{tags.add(name);return ''})};
 if(stage==='topics'){tag('unlinked',/未关联待选|未关联制作|未关联|待选/g);tag('in_production',/制作中的选题|选题制作中/g);tag('linked',/有制作关联|已关联/g);tag('rejected',/已拒绝|拒绝/g);tag('unknown',/关联待核|待核|未知/g)}
 else if(stage==='production'){tag('owner',/待本人审核|待本人处理|待本人|待审核/g);tag('rework',/返工|退回修改/g);tag('done',/已完成制作|制作已完成|制作完成|已完成|完成记录/g);tag('waiting',/等待接续|等待中|等待/g)}
 else if(stage==='analysis'){tag('pending',/待采样|等待采样/g);tag('due',/已到期|到期/g);tag('historical',/历史失败|历史缺失/g);tag('no_plan',/无采样计划|没有采样计划/g);tag('done',/已完成采样|采样完成|已完成/g)}
 else{tag('done',stage==='archive'?/已入仓|已归仓|入仓完成|归仓完成|已完成/g:/站内发布完成|已发布|发布完成|已完成/g);tag('review',/待本人处理|待本人|待处理|待发布|等待中/g)}
 tag('blocked',/当前异常|当前失败|异常|失败|报错|阻塞/g);tag('unknown',/未知或历史|未知\/历史|未知|待核对|待核|历史记录/g);tag('running',/实际执行中|正在执行|执行中|进行中/g);
 if(tags.size>1||distribution&&tags.size)return null;
 const numbers=q.match(/[0-9]+/g)||[];if(numbers.some(n=>Number(n)!==group?.selected_count))return null;
 q=q.replace(/选题|话题|制作|生产|入仓|归仓|仓库|平台发布|发布|计划采样|数据分析|采样|分析|这(?:一)?批|这(?:一)?组|这几条|上一批|刚才列出|刚才列表|刚才那批|刚才这些|上面这些|全部匹配|所有匹配|这里|屏幕上|屏上|当前工作屏|当前页|当前筛选|当前结果|全工作区|整个工作区|整个工作室|全工作室|数量统计|统计数量|多少|几条|几部|几项|几个|当前|现在|目前|正在|全部|所有|总共|共有|共|总计|总数|合计|状态|分布|统计|分别|各个|各|工作室|工作区|记录|作品|视频|任务|数量|条|部|项|个|请问|请|帮我|告诉我|的|里|中|在|有|是|还|吗|呢|[\s0-9，,。？！?!、；;：:]/g,'');
 if(q)return null;
 const tagKey=[...tags][0]||'all';if(!F.has(stage,tagKey))return null;
 const productionScope=stage==='production'?(group?'all':screen?.scope||'current'):'all';
 const currentProduction=stage==='production'&&/当前|现在.*(?:在制作|正在制作)|正在制作|制作中|在制作/.test(question),completedProduction=stage==='production'&&tagKey==='done';
 return {stage,tag:tagKey,distribution,group,screen,scope:group?'query':screen?'screen':'global',productionScope:!screen?(completedProduction?'completed':/全部|所有/.test(question.replace(/全部匹配|所有匹配/g,''))?'all':currentProduction?'current':productionScope):productionScope};
}
function answer(snapshot,view,context,question){
 const p=plan(question,context);if(!p)return null;const {stage,group,screen}=p,source=stage==='topics'?'topics':stage==='production'?'production':'pipeline',feed=view.feeds[source];
 let available=feed.known,counts,selected=null,found=null,missing=null,label='怎么用好 AI · '+names[stage],productionScope=p.productionScope;
 if(group){const g=group.stages[stage];available=g.available;counts=stage==='production'?g.scope_status_counts?.[productionScope]:g.status_counts;selected=group.selected_count;found=g.found_count;missing=g.missing_count;label=group.label+' · '+names[stage]+(stage==='production'?' · '+({all:'全部记录',current:'当前制作',completed:'完成记录'})[productionScope]:'');}
 else if(screen){available=screen.available;counts=screen.status_counts;label=screen.label;selected=screen.selection_keys_count??screen.selected_keys?.length??null;found=screen.selection_source_count??null;missing=screen.selection_missing_count??null;}
 else if(stage==='production'){
  let rows=view.rows.filter(r=>r.facts.production);if(productionScope==='current')rows=rows.filter(r=>r.facts.production.activity===true);if(productionScope==='completed'){const ids=new Set((snapshot.production||[]).filter(w=>{const sections=w.production_workspace?.sections||[w.production_workspace?.section];return sections.includes('completed')&&!sections.includes('in_progress')}).map(w=>w.id));rows=rows.filter(r=>ids.has(r.id));}
  counts=available?F.counts(stage,rows.map(r=>r.facts.production)):null;label+=' · '+({current:'当前制作',completed:'完成记录',all:'全部记录'})[productionScope];
 }else counts=context.counts.stages[stage].status_counts;
 const countTag=stage==='production'&&!screen&&productionScope==='completed'&&!p.distribution?'all':p.tag;
 const unit=stage==='topics'?'条':'部',lines=[label+'：'];
 if(!available)lines.push('本次来源不可用，当前数量未知。'+(selected!==null?'已保留这组 '+selected+' 个身份，不将旧状态当作本次结果。':''));
 else{
  if(missing>0)lines.push('原范围 '+selected+' '+unit+'，本次返回 '+found+' '+unit+'，另有 '+missing+' '+unit+'本次未返回对应环节记录。以下只统计已返回记录。');
  if(screen?.selection_truncated)lines.push('当前屏幕仅保留部分选中身份，以下数量只覆盖此子集，不代表全部关联或变化。');
  if(screen?.association_complete===false)lines.push('关联信息尚未齐全，以下数量只覆盖已知关联，不能代表全部。');
  if(p.distribution){for(const d of F.definitions(stage))lines.push(d.key==='all'?'合计：'+counts.all+' '+unit+'。':d.label+'：'+counts[d.key]+' '+unit+'。');lines.push('状态标记可能重叠，各项不能直接相加。')}
  else{const name=stage==='production'&&productionScope==='current'&&p.tag==='all'?'当前制作':stage==='production'&&productionScope==='completed'&&p.tag==='done'?'工作台完成记录':p.tag==='all'?'当前范围共':stage==='publish'&&p.tag==='done'?'站内发布完成':F.label(stage,p.tag);lines.push(name+'：'+counts[countTag]+' '+unit+'。')}
 }
 if(p.scope==='global')lines.push('统计仅覆盖已接入的“怎么用好AI”工作区；其它全景工位数量未知。');
 if(stage==='publish')lines.push('已完成按站内发布记录统计，不等同于平台公开已核验。');
 if(stage==='analysis')lines.push('这里按作品统计，和采样任务数不同；采样完成不代表已有分析结论。');
 if(stage==='production'&&productionScope==='current')lines.push('当前制作包含等待审核或接续的任务，不表示执行器都在运行。');
 return {model:{answer:lines.join('\n'),refs:[]},statistics:{stage,scope:p.scope,production_scope:productionScope,tag:p.tag,count_tag:countTag,available,unit:stage==='topics'?'topic':'work',count:available?counts[countTag]:null,status_counts:available?counts:null,selected_count:selected,source_count:found,missing_count:missing,source_observed_at:available?feed.observed_at:null}};
}
module.exports={plan,answer};
