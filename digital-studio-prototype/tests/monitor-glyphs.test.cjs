'use strict';
require('./helpers/auto-panorama.cjs');
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const path=require('node:path');
const {chromium}=require('playwright');
const glyphs=require('../dist/monitor-glyphs.js');
const sampling=require('../dist/sampling-state.js');
const flatten=spec=>[spec,...(spec.children||[]).flatMap(flatten)];
const work=nodes=>({stages:{production:{nodes}}});
const task=(id,state,extra={})=>({id,state,target_hours:24,is_current_work:true,is_due:false,...extra});

test('production mini glyphs retain only supplied unique source nodes and their actual states',()=>{
 const input=[{node:'source',state:'done',raw_status:'approved'},{node:'script',state:'done',raw_status:'approved'},{node:'video',state:'not_started'},{node:'delivery',state:'waiting'},{node:'video',state:'done'},{node:'invented',state:'done'}];
 const spec=glyphs.production(work(input),{width:63,height:29,y:32});
 assert.deepEqual(spec.nodes,[{node:'source',state:'done'},{node:'script',state:'done'},{node:'video',state:'not_started'},{node:'delivery',state:'waiting'}]);
 assert.match(spec.label,/来源：已批准/);assert.match(spec.label,/视频：未记录/);assert.doesNotMatch(spec.label,/%|视频已完成/);assert.equal(spec.attrs.transform,'translate(0 32)');
 const groups=flatten(spec).filter(n=>n.attrs?.['data-node']);assert.deepEqual(groups.map(n=>n.attrs['data-visual']),['done','done','unknown','review']);
});

test('missing production nodes use one unknown source glyph without inventing a completed pipeline',()=>{
 const spec=glyphs.production(work([]));assert.equal(spec.empty,true);assert.equal(spec.state,'unknown');assert.equal(flatten(spec).filter(n=>n.attrs?.['data-node']).length,0);assert.match(spec.label,/尚未提供/);
});

test('sampling glyphs use the same projection for ratios, due and historical failure colors',()=>{
 const view=sampling.project({state:'partial'},{collection_tasks_status:'known',collection_tasks:[task('one','collected',{target_hours:1}),task('two','pending',{is_due:true}),task('history','failed',{target_hours:48,is_current_work:false}),task('past','pending',{target_hours:72,due_at:'2000-01-01T00:00:00Z',is_due:false})]});
 const spec=glyphs.sampling(view,{width:72,height:30});
 assert.deepEqual(spec.windows.map(w=>[w.target_hours,w.collected,w.total,w.visual]),[[1,1,1,'done'],[24,0,1,'review'],[48,0,1,'unknown'],[72,0,1,'waiting']]);
 assert.match(spec.label,/已到期 1/);assert.match(spec.label,/历史失败或缺失 1/);assert.doesNotMatch(spec.label,/%/);
});

test('sampling unknown, explicitly empty, not applicable and overflow remain distinct',()=>{
 const unknown=glyphs.sampling({known:false}),empty=glyphs.sampling({known:true,windows:[],state:'unknown'}),noPlan=glyphs.sampling({known:true,windows:[],state:'not_applicable',label:'尚未发布，无采样计划'});
 assert.equal(unknown.state,'unknown');assert.equal(empty.state,'empty');assert.equal(noPlan.state,'not_applicable');assert.match(noPlan.label,/尚未发布/);assert.equal(flatten(noPlan).filter(n=>n.tag==='text')[0].text,'—');
 const windows=[1,6,24,48,72].map(target_hours=>({target_hours,label:'T+'+target_hours+'h',collected:0,total:1,visual:'waiting'}));
 const spec=glyphs.sampling({known:true,windows},{width:60,height:25});assert.equal(spec.windows.length,2);assert.equal(spec.overflow,3);assert.match(spec.label,/另有 3/);
});

test('platform micro badges retain supplied status only and use fixed platform order',()=>{
 const spec=glyphs.platforms([{platform:'wechat_channels',label:'处理中',visual:'running'},{platform:'douyin',label:'执行器回执已发布',visual:'done'},{platform:'bilibili',label:'当前阻塞',visual:'blocked'},{platform:'kuaishou',label:'来源新状态',visual:'future'},{platform:'douyin',label:'重复来源',visual:'unknown'},{platform:'invented',label:'不应出现',visual:'done'}],{width:53,height:25,y:28});
 assert.deepEqual(spec.badges.map(b=>[b.platform,b.visual]),[['bilibili','blocked'],['douyin','done'],['kuaishou','unknown'],['wechat_channels','running']]);assert.equal(spec.attrs.transform,'translate(0 28)');
 assert.deepEqual(flatten(spec).filter(n=>n.tag==='text').map(n=>n.text),['哔','抖','快','视']);assert.match(spec.label,/执行器回执已发布/);assert.doesNotMatch(spec.label,/重复来源|不应出现|公开已核验/);
 assert.deepEqual(glyphs.platforms([{platform:'douyin',label:'待处理',visual:'review'}]).badges.map(b=>b.platform),['douyin']);assert.equal(glyphs.platforms([]).badges.length,0);assert.equal(flatten(glyphs.platforms([])).filter(n=>n.attrs?.['data-platform']).length,0);
});

test('UMD SVG drawing fits micro cards without entering the title or upper status indicator',async t=>{
 const browser=await chromium.launch({headless:true});t.after(()=>browser.close());const page=await browser.newPage({viewport:{width:900,height:650}});t.after(()=>page.close());
 await page.setContent('<!doctype html><style>body{background:#03191e}svg{overflow:visible}</style><svg width="850" height="600" xmlns="http://www.w3.org/2000/svg" id="canvas"></svg>');
 await page.addScriptTag({content:await fs.readFile(path.join(__dirname,'../dist/monitor-glyphs.js'),'utf8')});
 const result=await page.evaluate(()=>{
  const nodes=['source','script','cover','video','promotion','delivery'].map((node,i)=>({node,state:['done','in_progress','unknown','not_started','blocked','waiting'][i]})),canvas=document.querySelector('#canvas'),all=[];
  for(const [index,[width,height]]of [[53,25],[63,29],[72,30]].entries())for(const kind of ['production','sampling','empty']){
   const parent=document.createElementNS(canvas.namespaceURI,'g');parent.setAttribute('transform',`translate(${index*220} ${kind==='production'?20:kind==='sampling'?130:240}) scale(3)`);canvas.append(parent);
   const glyph=kind==='production'?StudioMonitorGlyphs.appendProduction(parent,{stages:{production:{nodes}}},{width,height}):StudioMonitorGlyphs.appendSampling(parent,kind==='sampling'?{known:true,windows:[{target_hours:1,label:'T+1h',collected:2,total:2,visual:'done'},{target_hours:24,label:'T+24h',collected:0,total:1,visual:'review'},{target_hours:48,label:'T+48h',collected:0,total:1,visual:'unknown'}]}:{known:true,windows:[],state:'not_applicable',label:'尚未发布，无采样计划'},{width,height});
   const b=glyph.getBBox();all.push({width,height,kind,x:b.x,y:b.y,right:b.x+b.width,bottom:b.y+b.height});
   const rect=document.createElementNS(canvas.namespaceURI,'rect');for(const [k,v]of Object.entries({x:0,y:0,width,height,fill:'none',stroke:'#448b86','stroke-width':'.5'}))rect.setAttribute(k,v);parent.prepend(rect);
   const title=document.createElementNS(canvas.namespaceURI,'rect');for(const [k,v]of Object.entries({x:1,y:height-8,width:width-2,height:7,fill:'#bbaa7755'}))title.setAttribute(k,v);parent.append(title);
   const indicator=document.createElementNS(canvas.namespaceURI,'circle');for(const [k,v]of Object.entries({cx:width-5,cy:5,r:3,fill:'#f7ba60'}))indicator.setAttribute(k,v);parent.append(indicator);
  }return all;
 });
 for(const b of result){assert.ok(b.x>=1,JSON.stringify(b));assert.ok(b.y>=1,JSON.stringify(b));assert.ok(b.right<=b.width-8,JSON.stringify(b));assert.ok(b.bottom<=b.height-8,JSON.stringify(b))}
 if(process.env.STUDIO_VISUAL_CAPTURE)await page.screenshot({path:path.join(__dirname,'../design/全景微型节点-独立测试.png')});
});
