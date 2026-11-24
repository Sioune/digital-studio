'use strict';
const Filters=require('./dist/workflow-filters.js'),{amount}=require('./assistant-topic-pages.cjs');
const {normalizeBatch}=require('./assistant-list-context.cjs');
const stages=['production','archive','publish','analysis'],names={production:'制作',archive:'入仓',publish:'发布',analysis:'计划采样'},patterns={production:/制作|生产/,archive:/入仓|归仓|仓库/,publish:/发布/,analysis:/采样|分析|复盘/};
const key=value=>typeof value==='string'&&/^work:[A-Za-z0-9_-]{1,160}$/.test(value),MAX_SEEN=10000;
function normalize(value){
 if(value?.kind!=='work_stage'||!stages.includes(value.stage)||!Array.isArray(value.seen_keys))return null;
 const keys=[...new Set(value.seen_keys.filter(key))];
 return {kind:'work_stage',stage:value.stage,scope:value.stage==='production'&&['current','completed','all'].includes(value.scope)?value.scope:'all',query:typeof value.query==='string'?value.query.normalize('NFKC').trim().slice(0,200):'',status_filter:Filters.has(value.stage,value.status_filter)?value.status_filter:'all',seen_keys:keys.slice(0,MAX_SEEN),batch_keys:normalizeBatch(value.batch_keys,keys.slice(0,MAX_SEEN),'work'),limit:Number.isInteger(value.limit)&&value.limit>=1&&value.limit<=20?value.limit:8,limited:value.limited===true||keys.length>MAX_SEEN};
}
function request(question,cursor,screen){
 const original=question.normalize('NFKC');let q=original,query='';const quoted=[...q.matchAll(/[“"「《]([^”"」》]{1,200})[”"」》]/g)];if(quoted.length>1)return null;
 if(quoted.length){query=quoted[0][1].trim();q=q.replace(quoted[0][0],'')}
 if(/选题|话题/.test(q))return null;
 const mentioned=stages.filter(s=>patterns[s].test(q));if(mentioned.length>1)return null;
 const continued=/^(?:\s*请)?\s*(?:下一批|下一页|继续|再来|接着看|接下来|换一批)/.test(q);
 if(continued){
  const previous=normalize(cursor),rest=q.replace(/下一批|下一页|继续|再来|接着看|接下来|换一批|不要重复|不重复|看一下|看看|制作|生产|入仓|归仓|仓库|发布|计划采样|数据分析|采样|分析|复盘|作品|视频|记录|任务|列表|条|个|项|部|请|再|的|[\s，,。？！?!、；;：:0-9一二两三四五六七八九十]/g,'');
  return previous&&!rest&&!query&&(!mentioned.length||mentioned[0]===previous.stage)?{...previous,limit:amount(q.replace(/部/g,'条'),previous.limit)}:null;
 }
 if(mentioned.length!==1||!/列出|列一下|查看|看看|有哪些|哪些|给我|查找|搜索|找|全部|所有/.test(q))return null;
 const stage=mentioned[0];if(/未完成|没完成|尚未发布|未发布|没发布|未入仓|没入仓/.test(q))return null;
 if(['publish','analysis'].includes(stage)&&/任务/.test(q)&&!/作品|视频|记录/.test(q))return null;
 const tags=new Set(),tag=(name,pattern)=>{q=q.replace(pattern,()=>{tags.add(name);return ''})};
 if(stage==='production'){
  tag('owner',/待本人(?:审核|处理)?|本人待审核|待审核/g);tag('rework',/返工|退回修改/g);tag('done',/已完成(?:制作)?|制作已完成|制作完成|完成记录/g);tag('waiting',/等待接续|等待(?:中)?/g);
 }else if(stage==='analysis'){
  tag('historical',/历史缺失|历史失败/g);tag('no_plan',/暂无适用采样|没有采样计划|无采样计划/g);tag('pending',/等待采样|待采样/g);tag('due',/已到期|到期/g);tag('done',/已完成采样|采样已完成|采样完成|已完成/g);
 }else{
  tag('done',stage==='archive'?/已入仓|已归仓|入仓完成|归仓完成|已完成/g:/站内发布完成|已发布|发布已完成|发布完成|已完成/g);
  tag('review',/待本人(?:审核|处理)?|待审核|待处理|待发布|等待中/g);
 }
 tag('blocked',/当前失败|失败|异常|报错|阻塞/g);tag('unknown',/待核对|待核|未知|历史记录/g);tag('running',/进行中|正在(?:制作|发布|入仓|归仓|采样)|制作中|发布中|入仓中|归仓中|采样中/g);
 if(tags.size>1)return null;
 if(!query){const word=q.match(/(?:关于|有关|包含|带有)(.{1,200}?)(?=制作|生产|入仓|归仓|仓库|发布|采样|分析|复盘|作品|视频|记录)/)||q.match(/(?:查找|搜索|找一下|找)(.{1,200}?)(?=制作|生产|入仓|归仓|仓库|发布|采样|分析|复盘|作品|视频|记录)/);if(word){query=word[1].trim().replace(/的$/,'').trim();if(tags.size)query=query.replace(/^的/,'').trim();q=q.replace(word[0],'')}}
 if(/第\s*[0-9一二两三四五六七八九十]+\s*[条个项部]|为什么|为何|如何|怎么|原因|比较|是否|这里|这批|这条|那条/.test(q))return null;
 const rest=q.replace(/列出|列一下|查看|看看|有哪些|哪些|给我|帮我|查找|搜索|找一下|找|关于|有关|包含|带有|全部记录|完成记录|当前|现在|全部|所有|最近|最新|本次|制作|生产|入仓|归仓|仓库|发布|计划采样|数据分析|采样|分析|复盘|作品|视频|记录|任务|列表|条|个|项|部|请|的|中|在|[\s，,。？！?!、；;：:0-9一二两三四五六七八九十]/g,'');
 if(rest||query.length>200)return null;
 const status=[...tags][0]||'all';if(!Filters.has(stage,status))return null;
 if(screen?.stage===stage&&['focus','detail'].includes(screen.surface)&&!query&&!tags.size&&!/当前|全部|所有|完成记录/.test(original))return null;
 const scope=stage!=='production'?'all':status==='done'&&!/全部记录/.test(original)?'completed':/全部|所有|历史/.test(original)||status==='unknown'?'all':'current';
 return {kind:'work_stage',stage,scope,query,status_filter:status,seen_keys:[],limit:amount(q.replace(/部/g,'条')),limited:false};
}
function page(view,plan,scope){
 const cursor=normalize(plan),stage=cursor.stage,sourceTotal=view.rows.filter(r=>r.facts[stage]).length;
 const metadata={available:scope.available,stage,scope:cursor.scope,query:cursor.query,status_filter:cursor.status_filter,unit:'work',source_observed_at:scope.source_observed_at,total:scope.matched_count,source_total:scope.available?sourceTotal:null,limit:cursor.limit};
 if(!scope.available)return {model:{answer:names[stage]+'来源本次不可用，当前数量未知；这批的浏览位置已保留，可以重试。',refs:[]},work_browse:cursor,work_page:{...metadata,shown:0,remaining:null,has_more:null}};
 const matched=new Set(scope.matched_record_keys),rank={blocked:0,review:1,running:2,done:3,unknown:4},ordered=view.rows.filter(r=>matched.has(r.key)).sort((a,b)=>(rank[a.facts[stage].visual]??4)-(rank[b.facts[stage].visual]??4)||(Date.parse(b.facts[stage].updated_at)||0)-(Date.parse(a.facts[stage].updated_at)||0)||a.key.localeCompare(b.key,'en'));
 const seen=new Set(cursor.seen_keys),unseen=ordered.filter(r=>!seen.has(r.key)),rows=cursor.limited?[]:unseen.slice(0,Math.min(cursor.limit,MAX_SEEN-seen.size));for(const row of rows)seen.add(row.key);
 const seenCurrent=ordered.filter(r=>seen.has(r.key)).length,remaining=ordered.length-seenCurrent,limited=cursor.limited||seen.size>=MAX_SEEN&&remaining>0;
 const label=names[stage]+(stage==='production'?' · '+({current:'当前制作',completed:'完成记录',all:'全部记录'})[cursor.scope]:'')+(cursor.status_filter!=='all'?' · '+Filters.label(stage,cursor.status_filter):' · 全部状态')+(cursor.query?' · 关键词「'+cursor.query+'」':'');
 const note=stage==='publish'&&cursor.status_filter==='done'?' 完成按站内发布状态统计，平台公开核验需看各平台证据。':stage==='analysis'?' 数量按作品计，与采样任务数不同；采样完成不代表分析结论已完成。':'';
 const header=limited?label+'：已达到本轮10000条身份的浏览上限，未浏览内容仍可能存在。':!ordered.length?label+'：本次没有匹配记录。':!rows.length?label+'：本轮已浏览完当前匹配记录，继续查询仍会重新取数。':`${label}：完整匹配 ${ordered.length} 条，本批 ${rows.length} 条（每批最多20条），本轮已浏览 ${seenCurrent} 条，尚有 ${remaining} 条未浏览。当前问题优先，按本环节记录更新时间排序。`;
 return {model:{answer:header+note,refs:rows.map(r=>({key:r.key,stage}))},work_browse:{...cursor,seen_keys:[...seen],batch_keys:rows.map(r=>r.key),limited},work_page:{...metadata,shown:rows.length,seen_current:seenCurrent,remaining,has_more:!limited&&remaining>0,limited}};
}
module.exports={normalize,request,page};
