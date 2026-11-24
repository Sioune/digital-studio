'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),P=require('../assistant-work-pages.cjs'),{createAssistantService}=require('../studio-assistant-service.cjs'),A=require('../dist/studio-assistant.js'),F=require('../dist/workflow-filters.js');
function fixture(){const stamp=new Date().toISOString();return {version:1,status:'ok',observed_at:stamp,topics_status:'ok',topics_observed_at:stamp,topics:[],production_status:'ok',production_observed_at:stamp,production:Array.from({length:70},(_,i)=>({id:'j-'+i,title:'制作作品 '+i,production_workspace:{sections:[i<5?'in_progress':i<65?'completed':i<68?'published':'cancelled'],label:i<5?'成片包装待本人审核':'交付完成，待发布',updated_at:stamp},stages:{production:{state:i<5?'waiting':'done',active:i<5,updated_at:stamp}}})),works:Array.from({length:70},(_,i)=>({id:'j-'+i,title:'原站作品 '+i,stages:{archive:{state:i<60?'done':'waiting',active:i>=60,updated_at:stamp},publish:{state:i<20?'done':i<35?'waiting':i<50?'in_progress':'failed',active:i>=20&&i<60,updated_at:stamp},analysis:{state:i<5?'waiting':'done',active:i<5,updated_at:stamp}},analysis:{kind:'publication_sampling',collection_tasks_status:'known',collection_tasks:Array.from({length:i<5?2:1},(_,j)=>({id:'s-'+i+'-'+j,state:i<5?'pending':'collected',is_current_work:i<5,is_due:false,platform:'bilibili',target_hours:24}))}}))};}
const service=data=>createAssistantService({getSnapshot:()=>data,complete:async()=>({answer:'普通模型查询。',refs:[]})});
test('stage and status parsing separates work records, production scope and sampling task questions',()=>{
 for(const [q,stage,status]of [['列出已入仓的20部作品','archive','done'],['列出发布待处理的作品','publish','review'],['列出已发布作品','publish','done'],['有哪些发布失败的作品','publish','blocked'],['列出待采样作品','analysis','pending'],['有哪些历史失败的采样作品','analysis','historical'],['列出当前待本人审核的制作任务','production','owner']]){const p=P.request(q,null);assert.equal(p.stage,stage);assert.equal(p.status_filter,status)}
 assert.equal(P.request('列出已完成制作的20条记录',null).scope,'completed');assert.equal(P.request('列出全部制作记录',null).scope,'all');assert.equal(P.request('列出等待接续的制作任务',null).status_filter,'waiting');assert.equal(P.request('列出当前制作记录',null).scope,'current');
 for(const q of ['列出采样任务','哪些平台发布失败','这些作品是否已发布','为什么入仓失败','哪些制作完成但尚未发布','列出未完成发布作品','第十七条入仓了吗'])assert.equal(P.request(q,null),null);
});
test('stage-wide pages cover complete archive records beyond the 40-record candidate ceiling',async()=>{
 const data=fixture(),ask=service(data),all=[];let cursor;
 for(let i=0;i<3;i++){const a=await ask({question:i?'下一批入仓作品':'列出已入仓的20部作品',work_browse:cursor});assert.equal(a.work_page.total,60);assert.equal(a.work_page.unit,'work');assert.equal(a.cards.length,20);assert.ok(a.refs.every(r=>r.stage==='archive'));all.push(...a.refs.map(r=>r.key));cursor=a.work_browse;assert.equal(a.work_page.remaining,60-all.length)}
 assert.equal(new Set(all).size,60);assert.ok(all.every(key=>Number(key.split('-').at(-1))<60));
});
test('current, completed and all-production lists use the same independent workbench sections as the screen',async()=>{
 const ask=service(fixture());for(const [q,scope,count]of [['列出当前制作记录','current',5],['列出已完成制作的20条记录','completed',60],['列出全部制作记录','all',70]]){const a=await ask({question:q});assert.equal(a.work_page.scope,scope);assert.equal(a.work_page.total,count)}
});
test('publication lists preserve current versus historical failure and station versus public evidence',async()=>{
 const data=fixture(),ask=service(data),view=A.project(data);for(const [q,tag]of [['列出发布待处理的作品','review'],['列出已发布作品','done'],['列出发布失败的作品','blocked'],['列出发布未知的作品','unknown']]){const a=await ask({question:q}),expected=view.works.filter(r=>r.facts.publish&&F.matches('publish',r.facts.publish,tag));assert.equal(a.work_page.total,expected.length);assert.ok(a.refs.every(r=>expected.some(row=>row.key===r.key)));if(tag==='done')assert.match(a.text,/按站内发布状态统计/)}
 assert.equal((await ask({question:'列出发布失败的作品'})).work_page.total,10);
});
test('sampling pages count works with pending tasks rather than the number of tasks',async()=>{
 const a=await service(fixture())({question:'列出待采样作品'});assert.equal(a.work_page.total,5);assert.equal(a.work_page.unit,'work');assert.match(a.text,/与采样任务数不同/);assert.equal(a.refs.length,5);assert.ok(a.refs.every(r=>r.stage==='analysis'));
});
test('quoted keyword aliases use the same cross-source identities as graphical work queries',async()=>{
 const data=fixture();data.production[0].title='Atlas 当前制作名';data.works[0].title='Neptune 入仓名';const ask=service(data),a=await ask({question:'查找“Atlas”的已入仓作品'});assert.equal(a.work_page.total,1);assert.equal(a.refs[0].key,'work:j-0');assert.equal(a.work_page.query,'Atlas');
 const next=await ask({question:'下一批入仓作品',work_browse:a.work_browse});assert.equal(next.work_page.total,1);assert.equal(next.refs.length,0);
});
test('unavailable and expired independent sources preserve the cursor, keep counts unknown and do not hide the other stage',async()=>{
 const data=fixture(),ask=service(data),first=await ask({question:'列出已入仓的20部作品'});data.pipeline_status='unavailable';data.pipeline_observed_at=data.observed_at;let a=await ask({question:'下一批',work_browse:first.work_browse});assert.equal(a.work_page.total,null);assert.equal(a.work_page.remaining,null);assert.equal(a.work_page.available,false);assert.deepEqual(a.work_browse,first.work_browse);assert.equal((await ask({question:'列出当前制作记录'})).work_page.total,5);
 data.pipeline_status='ok';data.pipeline_observed_at=new Date(Date.now()-360000).toISOString();a=await ask({question:'下一批',work_browse:first.work_browse});assert.equal(a.work_page.total,null);
});
test('continuation cannot cross the explicitly requested stage or silently change its filter',()=>{
 const cursor={kind:'work_stage',stage:'archive',scope:'all',status_filter:'done',query:'Atlas',seen_keys:['work:j-0'],limit:20};assert.equal(P.request('下一批',cursor).stage,'archive');assert.equal(P.request('下一批入仓作品',cursor).query,'Atlas');assert.equal(P.request('下一批发布作品',cursor),null);assert.equal(P.request('下一批失败的入仓作品',cursor),null);assert.equal(P.request('继续优化工作室',cursor),null);
 assert.equal(P.request('有哪些入仓作品',null,{surface:'focus',stage:'archive',query:'Atlas'}),null);
});
test('the cursor validates identifiers and caps exclusions without claiming unseen work is exhausted',async()=>{
 const normalized=P.normalize({kind:'work_stage',stage:'publish',seen_keys:['topic:bad','work:good','work:good'],scope:'invented',status_filter:'injected',query:'Ａｔｌａｓ',limit:999});assert.deepEqual(normalized.seen_keys,['work:good']);assert.equal(normalized.status_filter,'all');assert.equal(normalized.query,'Atlas');assert.equal(normalized.limit,8);
 const data=fixture(),a=await service(data)({question:'下一批',work_browse:{kind:'work_stage',stage:'archive',scope:'all',status_filter:'done',seen_keys:Array.from({length:10000},(_,i)=>'work:other-'+i)}});assert.equal(a.work_page.limited,true);assert.equal(a.work_page.has_more,false);assert.equal(a.work_page.remaining,60);assert.match(a.text,/上限/);
});
