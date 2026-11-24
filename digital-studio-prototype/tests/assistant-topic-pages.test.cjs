'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),Pages=require('../assistant-topic-pages.cjs'),{createAssistantService}=require('../studio-assistant-service.cjs');
function fixture(n=93){const stamp=new Date().toISOString();return {version:1,status:'ok',observed_at:stamp,works:[],production_status:'ok',production_observed_at:stamp,production:[],topics_status:'ok',topics_observed_at:stamp,topics:Array.from({length:n},(_,i)=>({id:'topic-'+i,title:'选题 '+i,collected_at:new Date(Date.now()-i*10000).toISOString(),topic_status:'pending',production_jobs_status:'known',production_jobs:[],stage_urls:{topics:'https://topicv.replit.app/?topic=topic-'+i}}))};}
function service(data){let reads=0,calls=0;return {ask:createAssistantService({getSnapshot:()=>{reads++;return data},complete:async()=>{calls++;return {answer:'复杂查询仍由模型处理。',refs:[]}}}),counts:()=>({reads,calls})};}
test('simple list detection stays conservative about subject, scope and ordinary continuation work',()=>{
 assert.equal(Pages.request('请列出最近的20条选题',null)?.limit,20);assert.equal(Pages.request('给我最近的两个选题，并提供可以打开的任务入口。',null),null);
 assert.equal(Pages.request('最近有哪些选题？',null)?.limit,8);assert.equal(Pages.request('最近关于英伟达的选题有哪些？',null).query,'英伟达');assert.equal(Pages.request('继续优化工作室',null),null);assert.equal(Pages.request('下一批20条',null),null);assert.equal(Pages.request('第十七条选题最近怎么样？',null),null);
 assert.equal(Pages.request('最近有哪些选题？',null,{surface:'focus',stage:'topics',query:'英伟达'}),null);
 const cursor={kind:'recent_topics',seen_keys:['topic:one'],limit:8};assert.equal(Pages.request('下一批20条，不要重复',cursor).limit,20);assert.equal(Pages.request('下一批制作任务',cursor),null);assert.equal(Pages.request('再来五条选题',cursor).limit,5);
});
test('five pages traverse the complete pool beyond the candidate caps without model calls or duplicate identities',async()=>{
 const data=fixture(),s=service(data);let cursor,seen=[];
 for(let i=0;i<5;i++){const a=await s.ask({question:i?'下一批20条，不要重复':'请列出最近的20条选题',topic_browse:cursor});assert.equal(a.topic_page.total,93);assert.equal(a.cards.length,i===4?13:20);assert.deepEqual(a.refs.map(r=>r.key),a.cards.map(c=>c.key));for(const card of a.cards){assert.ok(!seen.includes(card.key));seen.push(card.key)}cursor=a.topic_browse;assert.equal(a.topic_page.remaining,93-seen.length);assert.equal(a.topic_page.has_more,i<4)}
 assert.equal(seen.length,93);assert.deepEqual(s.counts(),{reads:5,calls:0});const empty=await s.ask({question:'下一批选题',topic_browse:cursor});assert.equal(empty.cards.length,0);assert.equal(empty.topic_page.has_more,false);assert.match(empty.text,/已浏览完当前选题库/);
});
test('new insertions, changes and deletions use fresh identities without offsets skipping or repeating topics',async()=>{
 const data=fixture(6),s=service(data),first=await s.ask({question:'最近三条选题'}),originalKeys=first.refs.map(r=>r.key);
 data.topics[1].title='已浏览选题修改后的标题';data.topics.unshift({id:'new-topic',title:'刚加入的选题',collected_at:new Date(Date.now()+1000).toISOString(),topic_status:'pending',production_jobs_status:'known',production_jobs:[]});data.topics=data.topics.filter(t=>t.id!=='topic-2');
 const next=await s.ask({question:'下一批选题',topic_browse:first.topic_browse});assert.equal(next.refs[0].key,'topic:new-topic');assert.ok(next.refs.every(r=>!originalKeys.includes(r.key)));assert.equal(next.topic_page.seen_current,5);assert.equal(next.topic_page.total,6);assert.equal(next.topic_page.remaining,1);
});
test('unavailable topic source keeps the cursor and never turns its size into a source count',async()=>{
 const data=fixture(7),s=service(data),first=await s.ask({question:'最近三条选题'});data.topics_status='unavailable';let a=await s.ask({question:'下一批选题',topic_browse:first.topic_browse});assert.equal(a.topic_page.available,false);assert.equal(a.topic_page.total,null);assert.equal(a.topic_page.remaining,null);assert.equal(a.cards.length,0);assert.deepEqual(a.topic_browse,first.topic_browse);
 data.topics_status='ok';a=await s.ask({question:'下一批选题',topic_browse:a.topic_browse});assert.deepEqual(a.refs.map(r=>r.key),['topic:topic-3','topic:topic-4','topic:topic-5']);assert.equal(a.topic_page.remaining,1);
});
test('empty source, exhausted source and unavailable source have distinct outcomes',async()=>{
 const data=fixture(0),s=service(data),a=await s.ask({question:'最近有哪些选题？'});assert.equal(a.topic_page.available,true);assert.equal(a.topic_page.total,0);assert.match(a.text,/暂无记录/);assert.equal(a.topic_page.has_more,false);
 data.topics_status='unavailable';const b=await s.ask({question:'最近有哪些选题？'});assert.equal(b.topic_page.total,null);assert.match(b.text,/未能读取/);
});
test('requested page size is bounded, identifiers are validated and the exclusion limit is explicit',async()=>{
 assert.equal(Pages.request('最近99条选题',null).limit,20);assert.equal(Pages.request('最近二十条选题',null).limit,20);
 const clean=Pages.normalize({kind:'recent_topics',seen_keys:['file:bad','topic:a','topic:a',null],limit:99,facts:{state:'done'}});assert.deepEqual(clean.seen_keys,['topic:a']);assert.equal(clean.limit,8);assert.equal(clean.facts,undefined);
 const data=fixture(1),s=service(data),cursor={kind:'recent_topics',seen_keys:Array.from({length:10000},(_,i)=>'topic:other-'+i),limit:20};const a=await s.ask({question:'下一批选题',topic_browse:cursor});assert.equal(a.topic_page.limited,true);assert.equal(a.topic_page.remaining,1);assert.equal(a.topic_page.has_more,false);assert.equal(a.cards.length,0);assert.match(a.text,/上限/);
});
test('complex questions retain model conversation and ordinary recent lists restart the browsing session',async()=>{
 const data=fixture(8),s=service(data),first=await s.ask({question:'最近三条选题'});await s.ask({question:'为什么最近关于英伟达的选题变少了？',topic_browse:first.topic_browse});assert.equal(s.counts().calls,1);
 const restarted=await s.ask({question:'最近三条选题',topic_browse:first.topic_browse});assert.deepEqual(restarted.refs.map(r=>r.key),first.refs.map(r=>r.key));assert.equal(restarted.topic_browse.seen_keys.length,3);
});
