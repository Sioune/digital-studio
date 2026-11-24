'use strict';
const Filters=require('./dist/workflow-filters.js');
const {normalizeBatch}=require('./assistant-list-context.cjs');
const MAX_SEEN=10000;
const key=value=>typeof value==='string'&&/^topic:[A-Za-z0-9_-]{1,160}$/.test(value);
function normalize(value){
 if(value?.kind!=='recent_topics'||!Array.isArray(value.seen_keys))return null;
 const keys=[...new Set(value.seen_keys.filter(key))];
 return {kind:'recent_topics',seen_keys:keys.slice(0,MAX_SEEN),batch_keys:normalizeBatch(value.batch_keys,keys.slice(0,MAX_SEEN),'topic'),limit:Number.isInteger(value.limit)&&value.limit>=1&&value.limit<=20?value.limit:8,limited:value.limited===true||keys.length>MAX_SEEN,query:typeof value.query==='string'?value.query.normalize('NFKC').trim().slice(0,200):'',status_filter:Filters.has('topics',value.status_filter)?value.status_filter:'all'};
}
function amount(question,fallback=8){
 const token=question.match(/([0-9]{1,3}|[一二两三四五六七八九十]{1,3})\s*[条个项]/)?.[1],digits={一:1,二:2,两:2,三:3,四:4,五:5,六:6,七:7,八:8,九:9};
 const n=!token?fallback:/^[0-9]+$/.test(token)?Number(token):token.includes('十')?(digits[token.split('十')[0]]||1)*10+(digits[token.split('十')[1]]||0):digits[token];
 return Math.min(20,Math.max(1,n||fallback));
}
function request(question,cursor,screen){
 const original=question.normalize('NFKC');let q=original,query='';
 const quotes=[...q.matchAll(/[“"「《]([^”"」》]{1,200})[”"」》]/g)];if(quotes.length>1)return null;
 if(quotes.length){query=quotes[0][1].trim();q=q.replace(quotes[0][0],'');}
 const statuses=new Set();
 for(const [name,pattern]of [['unlinked',/尚未关联(?:制作)?(?:任务)?|还没关联(?:制作)?(?:任务)?|未关联(?:制作)?(?:任务)?(?:待选)?/g],['unknown',/关联待核对|关联待核|关联未知/g],['linked',/有制作关联|已关联(?:制作)?(?:任务)?/g],['in_production',/正在制作(?:中)?|制作中/g],['rejected',/已拒绝|被拒绝/g]])q=q.replace(pattern,()=>{statuses.add(name);return ''});
 if(statuses.size>1)return null;
 if(!query){const keyword=q.match(/(?:关于|有关|包含|带有)(.{1,200}?)(?=选题|话题)/)||q.match(/(?:查找|搜索|找一下|查一下|找)(.{1,200}?)(?=选题|话题)/);if(keyword){query=keyword[1].trim().replace(/的$/,'').trim();if(statuses.size)query=query.replace(/^的/,'').trim();q=q.replace(keyword[0],'')}}
 if(/第\s*[0-9一二两三四五六七八九十]+\s*[条个项]|为什么|为何|如何|怎么|原因|分析|比较|是否/.test(q))return null;
 q=q.replace(/[\s，,。？！?!、；;：:]/g,'');
 const remainder=q.replace(/只写标题即可|逐条编号|从新到旧|采集时间|任务卡片|不要重复|不重复|下一批|下一页|接着看|接下来|选题库|选题|话题|最近|最新|有哪些|哪些|列出|列一下|给我|帮我|继续|再来|换一批|看一下|看看|查看|查找|搜索|找一下|查一下|关于|有关|包含|带有|全部|提供|标题|每一条|每条|附上|以及|即可|然后|请|找|按|并|附|的|再|条|个|项|[0-9一二两三四五六七八九十]/g,'');
 if(remainder||query.length>200)return null;
 const continued=/^(?:请)?(?:下一批|下一页|再来|继续|接着看|接下来|换一批)/.test(q);
 if(continued){if(query||statuses.size)return null;const previous=normalize(cursor);return previous?{...previous,limit:amount(q,previous.limit)}:null;}
 if(!/选题|话题/.test(q)||!/最近|最新|采集时间|哪些|列出|列一下|给我|看看|查看|查找|搜索|找|全部/.test(original))return null;
 // A filtered topic screen is a different scope; its ordinary questions keep
 // using the existing model/screen path instead of silently widening the list.
 if(screen?.stage==='topics'&&['focus','detail'].includes(screen.surface)&&!query&&!statuses.size)return null;
 return {kind:'recent_topics',seen_keys:[],limit:amount(q),limited:false,query,status_filter:[...statuses][0]||'all'};
}
function page(view,plan){
 const cursor=normalize(plan),known=view.feeds.topics.known,stamp=view.feeds.topics.observed_at;
 const needle=cursor.query.toLocaleLowerCase(),filtered=Boolean(needle||cursor.status_filter!=='all'),matches=view.topics.filter(r=>(!needle||r.title.normalize('NFKC').toLocaleLowerCase().includes(needle))&&Filters.matches('topics',r.facts.topics,cursor.status_filter));
 const metadata={available:known,scope:filtered?'filtered_topics':'all_topics',query:cursor.query,status_filter:cursor.status_filter,source_observed_at:stamp,limit:cursor.limit,total:known?matches.length:null,library_total:known?view.topics.length:null};
 if(!known)return {model:{answer:'本次暂时未能读取选题库，无法确认这批选题。浏览位置已保留，可以重试这批。',refs:[]},topic_browse:cursor,topic_page:{...metadata,shown:0,remaining:null,has_more:null}};
 const seen=new Set(cursor.seen_keys),time=row=>Date.parse(row.facts.topics.collected_at)||Date.parse(row.facts.topics.published_at)||Date.parse(row.facts.topics.updated_at)||0;
 const ordered=matches.sort((a,b)=>time(b)-time(a)||a.key.localeCompare(b.key,'en')),unseen=ordered.filter(r=>!seen.has(r.key));
 const rows=cursor.limited?[]:unseen.slice(0,Math.min(cursor.limit,MAX_SEEN-seen.size));
 for(const row of rows)seen.add(row.key);
 const seenCurrent=ordered.filter(r=>seen.has(r.key)).length,remaining=ordered.length-seenCurrent,limited=cursor.limited||seen.size>=MAX_SEEN&&remaining>0;
 const label=(cursor.query?'关键词「'+cursor.query+'」':'全选题库')+(cursor.status_filter!=='all'?' · '+Filters.label('topics',cursor.status_filter):'');
 const header=limited?'本轮已达到可记住的 10000 条选题浏览上限；未浏览内容仍可能存在，请在选题工作屏继续查看。':!view.topics.length?'本次读取的选题库暂无记录。':!ordered.length?label+'：本次选题库没有匹配结果。':!rows.length?(filtered?'本轮已浏览完当前匹配结果':'本轮已浏览完当前选题库')+'；下次继续时仍会重新读取，并查找新增的选题。':`${label} · 按采集时间从新到旧，本批 ${rows.length} 条（每批最多 20 条）。${filtered?'本次匹配':'本次来源共'} ${ordered.length} 条${filtered?'（选题库 '+view.topics.length+' 条）':''}，本轮已浏览 ${seenCurrent} 条，尚有 ${remaining} 条未浏览。`;
 return {model:{answer:header,refs:rows.map(r=>({key:r.key,stage:'topics'}))},topic_browse:{kind:'recent_topics',seen_keys:[...seen],batch_keys:rows.map(r=>r.key),limit:cursor.limit,limited,query:cursor.query,status_filter:cursor.status_filter},topic_page:{...metadata,shown:rows.length,seen_current:seenCurrent,remaining,has_more:!limited&&remaining>0,limited}};
}
module.exports={normalize,request,page,amount};
