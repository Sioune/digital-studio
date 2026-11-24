'use strict';
const MAX_SEEN=10000;
const key=value=>typeof value==='string'&&/^topic:[A-Za-z0-9_-]{1,160}$/.test(value);
function normalize(value){
 if(value?.kind!=='recent_topics'||!Array.isArray(value.seen_keys))return null;
 const keys=[...new Set(value.seen_keys.filter(key))];
 return {kind:'recent_topics',seen_keys:keys.slice(0,MAX_SEEN),limit:Number.isInteger(value.limit)&&value.limit>=1&&value.limit<=20?value.limit:8,limited:value.limited===true||keys.length>MAX_SEEN};
}
function amount(question,fallback=8){
 const token=question.match(/([0-9]{1,3}|[一二两三四五六七八九十]{1,3})\s*[条个项]/)?.[1],digits={一:1,二:2,两:2,三:3,四:4,五:5,六:6,七:7,八:8,九:9};
 const n=!token?fallback:/^[0-9]+$/.test(token)?Number(token):token.includes('十')?(digits[token.split('十')[0]]||1)*10+(digits[token.split('十')[1]]||0):digits[token];
 return Math.min(20,Math.max(1,n||fallback));
}
function request(question,cursor,screen){
 const q=question.normalize('NFKC').replace(/[\s，,。？！?!、；;：:]/g,'');
 const remainder=q.replace(/只写标题即可|逐条编号|从新到旧|采集时间|任务卡片|不要重复|不重复|下一批|下一页|接着看|接下来|选题库|选题|话题|最近|最新|有哪些|列出|列一下|给我|帮我|继续|再来|换一批|看一下|看看|查看|提供|标题|每一条|每条|附上|以及|即可|然后|请|按|并|附|的|再|条|个|项|[0-9一二两三四五六七八九十]/g,'');
 if(remainder||/第[0-9一二两三四五六七八九十]+[条个项]/.test(q))return null;
 const continued=/^(?:请)?(?:下一批|下一页|再来|继续|接着看|接下来|换一批)/.test(q);
 if(continued){const previous=normalize(cursor);return previous?{...previous,limit:amount(q,previous.limit)}:null;}
 if(!/选题|话题/.test(q)||!/最近|最新|采集时间/.test(q))return null;
 // A filtered topic screen is a different scope; its ordinary questions keep
 // using the existing model/screen path instead of silently widening the list.
 if(screen?.stage==='topics'&&['focus','detail'].includes(screen.surface))return null;
 return {kind:'recent_topics',seen_keys:[],limit:amount(q),limited:false};
}
function page(view,plan){
 const cursor=normalize(plan),known=view.feeds.topics.known,stamp=view.feeds.topics.observed_at;
 const metadata={available:known,scope:'all_topics',source_observed_at:stamp,limit:cursor.limit,total:known?view.topics.length:null};
 if(!known)return {model:{answer:'本次暂时未能读取选题库，无法确认这批选题。浏览位置已保留，可以重试这批。',refs:[]},topic_browse:cursor,topic_page:{...metadata,shown:0,remaining:null,has_more:null}};
 const seen=new Set(cursor.seen_keys),time=row=>Date.parse(row.facts.topics.collected_at)||Date.parse(row.facts.topics.published_at)||Date.parse(row.facts.topics.updated_at)||0;
 const ordered=view.topics.slice().sort((a,b)=>time(b)-time(a)||a.key.localeCompare(b.key,'en')),unseen=ordered.filter(r=>!seen.has(r.key));
 const rows=cursor.limited?[]:unseen.slice(0,Math.min(cursor.limit,MAX_SEEN-seen.size));
 for(const row of rows)seen.add(row.key);
 const seenCurrent=ordered.filter(r=>seen.has(r.key)).length,remaining=ordered.length-seenCurrent,limited=cursor.limited||seen.size>=MAX_SEEN&&remaining>0;
 const header=limited?'本轮已达到可记住的 10000 条选题浏览上限；未浏览内容仍可能存在，请在选题工作屏继续查看。':!ordered.length?'本次读取的选题库暂无记录。':!rows.length?'本轮已浏览完当前选题库；下次继续时仍会重新读取，并查找新增的选题。':`全选题库 · 按采集时间从新到旧，本批 ${rows.length} 条（每批最多 20 条）。本次来源共 ${ordered.length} 条，本轮已浏览 ${seenCurrent} 条，尚有 ${remaining} 条未浏览。`;
 return {model:{answer:header,refs:rows.map(r=>({key:r.key,stage:'topics'}))},topic_browse:{kind:'recent_topics',seen_keys:[...seen],limit:cursor.limit,limited},topic_page:{...metadata,shown:rows.length,seen_current:seenCurrent,remaining,has_more:!limited&&remaining>0,limited}};
}
module.exports={normalize,request,page};
