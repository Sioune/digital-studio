'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const {normalizeSampleSeries}=require('../sample-series.cjs');
const {project}=require('../dist/sample-series.js');
const at=n=>`2026-11-11T${String(n).padStart(2,'0')}:00:00.000Z`;
const sample=(id,n,metrics,extra={})=>({sample_id:id,collection_task_id:'ct_'+id,state:'collected',observed_at:at(n),metrics,...extra});
const publication=(task_id,platform,collection,followup=[])=>({task_id,platform,samples:{collection,followup}});
const rawSeries=(platform='douyin',task='pt_1',metric='plays',kind='collection',values=[0,10])=>({platform,publication_task_id:task,metric,kind,points:values.map((value,n)=>({time:at(n),value}))});

test('normalization retains task, platform, metric and kind identities and real zero values',()=>{
 const data=normalizeSampleSeries([
  publication('pt_1','douyin',[sample('a',1,{plays:0,likes:1}),sample('b',2,{plays:20,likes:2})],[{sample_id:'f_a',sampled_at:at(1),metrics:{plays:100}},{sample_id:'f_b',sampled_at:at(2),metrics:{plays:105}}]),
  publication('pt_2','douyin',[sample('c',1,{plays:200}),sample('d',2,{plays:300})]),
  publication('pt_3','bilibili',[sample('e',1,{plays:1}),sample('f',2,{plays:4})])
 ]);
 assert.equal(data.length,5);
 const collection=data.find(s=>s.publication_task_id==='pt_1'&&s.metric==='plays'&&s.kind==='collection');
 assert.deepEqual(collection.points,[{time:at(1),value:0},{time:at(2),value:20}]);
 const followup=data.find(s=>s.publication_task_id==='pt_1'&&s.kind==='followup');
 assert.deepEqual(followup.points.map(p=>p.value),[100,105]);
 assert.equal(data.some(s=>s.points.some(p=>p.value===5)),false,'follow-up is never reinterpreted as a delta');
 assert.equal(data.filter(s=>s.metric==='plays'&&s.platform==='douyin').length,3);
});

test('missing publication or sample identities and explicitly uncollected records do not form trends',()=>{
 const good=[sample('a',1,{plays:0}),sample('b',2,{plays:5})];
 assert.deepEqual(normalizeSampleSeries([publication(null,'douyin',good)]),[]);
 assert.deepEqual(normalizeSampleSeries([publication('pt','unknown',good)]),[]);
 assert.deepEqual(normalizeSampleSeries([publication('pt',undefined,good)]),[]);
 for(const extra of [{sample_id:null},{collection_task_id:null},{state:'failed'},{observed_at:'invalid'},{metrics:{plays:'0'}}])assert.deepEqual(normalizeSampleSeries([publication('pt','douyin',good.map(s=>({...s,...extra})))]),[]);
 assert.deepEqual(normalizeSampleSeries([publication('same','douyin',good),publication('same','bilibili',good)]),[]);
});

test('duplicate identical samples are harmless but conflicting stable sample and collection IDs are excluded',()=>{
 const a=sample('a',1,{plays:1}),b=sample('b',2,{plays:2});
 assert.equal(normalizeSampleSeries([publication('pt','douyin',[a,a,b])])[0].points.length,2);
 assert.deepEqual(normalizeSampleSeries([publication('pt','douyin',[a,{...a,metrics:{plays:9}},b])]),[]);
 assert.deepEqual(normalizeSampleSeries([publication('pt','douyin',[a,{...a,sample_id:'other',metrics:{plays:9}},b])]),[]);
});

test('equal timestamps deduplicate equal values and drop conflicting metric points without picking arrival order',()=>{
 const a=sample('a',1,{plays:1,likes:1}),same=sample('same',1,{plays:1,likes:1}),conflict=sample('conflict',1,{plays:9,likes:1}),b=sample('b',2,{plays:2,likes:2}),c=sample('c',3,{plays:3,likes:3});
 const input=[a,same,conflict,b,c];
 const forward=normalizeSampleSeries([publication('pt','douyin',input)]),reverse=normalizeSampleSeries([publication('pt','douyin',input.slice().reverse())]);
 assert.deepEqual(forward,reverse);
 assert.deepEqual(forward.find(s=>s.metric==='plays').points.map(p=>p.value),[2,3]);
 assert.deepEqual(forward.find(s=>s.metric==='likes').points.map(p=>p.value),[1,2,3]);
 assert.deepEqual(normalizeSampleSeries([publication('pt','douyin',[a,conflict,b])]).map(s=>s.metric),['likes']);
});

test('different tasks or sample kinds cannot supply the second point of a curve',()=>{
 assert.deepEqual(normalizeSampleSeries([publication('one','douyin',[sample('a',1,{plays:1})]),publication('two','douyin',[sample('b',2,{plays:2})])]),[]);
 assert.deepEqual(normalizeSampleSeries([publication('one','douyin',[sample('a',1,{plays:1})],[{sample_id:'f',sampled_at:at(2),metrics:{plays:2}}])]),[]);
});

test('browser projection selects one independent curve per platform in stable platform order',()=>{
 const curves=project([rawSeries('kuaishou','pt_k'),rawSeries('bilibili','pt_b'),rawSeries('wechat_channels','pt_w'),rawSeries('douyin','pt_d'),rawSeries('douyin','pt_d','likes'),rawSeries('unknown','pt_u')]);
 assert.deepEqual(curves.map(s=>s.platform),['douyin','wechat_channels','bilibili','kuaishou']);
 assert.deepEqual(curves.map(s=>s.mark),['抖','视','哔','快']);
 for(const s of curves){assert.equal(s.points.length,2);assert.equal(s.point_count,2);assert.deepEqual(s.latest,{time:at(1),value:10});assert.equal(s.metric,'plays');assert.equal(s.metric_label,'播放');assert.equal(s.polyline,'2,24 98,2');assert.ok(s.label&&s.color);}
});

test('collection wins over follow-up; selection never blends different tasks or metrics',()=>{
 const [chosen]=project([rawSeries('douyin','pt_later','plays','followup',[100,900]),rawSeries('douyin','pt_collection','likes','collection',[2,5])]);
 assert.equal(chosen.kind,'collection');assert.equal(chosen.metric,'likes');assert.equal(chosen.latest.value,5);
 const inputs=[rawSeries('douyin','pt_old'),{...rawSeries('douyin','pt_new'),points:[{time:at(2),value:40},{time:at(3),value:50}]}];
 assert.equal(project(inputs)[0].publication_task_id,'pt_new');
 assert.deepEqual(project(inputs),project(inputs.slice().reverse()));
});

test('browser projection rejects partial or conflicting identities and unique-timestamp conflicts',()=>{
 assert.deepEqual(project([rawSeries('douyin',null)]),[]);
 assert.deepEqual(project([rawSeries('douyin','same'),rawSeries('bilibili','same')]),[]);
 const a=rawSeries();a.points=[{time:at(1),value:1},{time:at(1),value:2},{time:at(2),value:3}];assert.deepEqual(project([a]),[]);
 a.points.push({time:at(3),value:4});assert.deepEqual(project([a])[0].points.map(p=>p.value),[3,4]);
 assert.deepEqual(project([{...rawSeries(),points:[{time:at(1),value:0},{time:at(1),value:0}]}]),[]);
 assert.deepEqual(project([{...rawSeries(),points:[{time:at(1),value:0},{time:at(2),value:Infinity}]}]),[]);
});

test('zero-only and custom-geometry trends remain finite without fabricated increments',()=>{
 const [zero]=project([rawSeries('douyin','zero','plays','collection',[0,0])],{width:80,height:20,padding:1});
 assert.equal(zero.polyline,'1,10 79,10');assert.equal(zero.latest.value,0);assert.equal(zero.domain.value_min,0);assert.equal(zero.domain.value_max,0);
 const [negative]=project([rawSeries('douyin','negative','plays','collection',[-1,1])]);assert.equal(negative.polyline,'2,24 98,2');
 assert.ok(!/NaN|Infinity/.test(JSON.stringify(project([rawSeries()],{width:NaN,height:0,padding:-1}))));
});

test('the served module exports a usable browser namespace without a CommonJS environment',()=>{
 const browser={};vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../dist/sample-series.js'),'utf8'),browser);
 assert.equal(typeof browser.StudioSampleSeries.project,'function');
 const [curve]=browser.StudioSampleSeries.project([rawSeries()]);assert.equal(curve.mark,'抖');assert.equal(curve.latest.value,10);
});
