'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),Filter=require('../dist/production-filters.js'),{buildContext}=require('../studio-assistant-service.cjs');

test('action filters use actual current facts and retain overlapping rejection and rework tags',()=>{
 const facts=[{activity:true,state:'awaiting_owner',visual:'review'},{activity:true,state:'rework',visual:'blocked'},{activity:true,state:'waiting',visual:'review'},{activity:true,state:'in_progress',visual:'running'},{activity:false,state:'done',visual:'done'},{activity:null,state:'awaiting_owner',visual:'unknown'}];
 assert.deepEqual(Filter.counts(facts),{all:6,owner:1,rework:1,blocked:1,running:1,waiting:1,done:1,unknown:1});assert.equal(Filter.matches(facts[5],'owner'),false);assert.equal(Filter.matches({activity:false,state:'rework',visual:'unknown'},'blocked'),false);
});
function fixture(){const now=new Date().toISOString(),job=(id,section,label,review)=>({id,title:'筛选作品 '+id,updated_at:now,stages:{production:{state:'waiting',active:section==='in_progress',updated_at:now}},production_workspace:{section,sections:[section],label,updated_at:now,progress:{owner_review:{state:review}}}});return {version:1,status:'ok',observed_at:now,works:[],topics_status:'ok',topics_observed_at:now,topics:[],production_status:'ok',production_observed_at:now,production:[job('owner','in_progress','成片待本人审核','awaiting_owner_review'),job('rework','in_progress','包装已打回','revision_requested'),job('done','completed','交付完成','not_applicable')]};}

test('Fann recomputes the exact selected action tag from fresh facts without using the global count as its filtered result',()=>{
 const data=fixture(),screen={surface:'focus',stage:'production',scope:'all',status_filter:'owner',query:'筛选作品',displayed_keys:['work:owner']};const {context}=buildContext(data,{question:'这里有几条要我看？',screen});assert.equal(context.screen.status_filter,'owner');assert.match(context.screen.label,/待本人/);assert.equal(context.screen.matched_count,1);assert.equal(context.counts.production.current,2);assert.deepEqual(context.screen.matched_record_keys,['work:owner']);
 data.production[0].production_workspace.progress.owner_review.state='not_applicable';data.production[0].production_workspace.label='等待执行器';const newer=buildContext(data,{screen}).context;assert.equal(newer.screen.matched_count,0);assert.equal(newer.screen.displayed_records[0].still_in_results,false);
});

test('the completed-record tab count follows source membership while the all-records done tag includes published-only work',()=>{
 const data=fixture();data.production.push({...data.production[2],id:'published-only',production_workspace:{...data.production[2].production_workspace,section:'published',sections:['published'],label:'已发布'}});const {context}=buildContext(data,{screen:{surface:'focus',stage:'production',scope:'all',status_filter:'done'}});assert.equal(context.counts.production.completed_records,1);assert.equal(context.screen.matched_count,2);
 const unavailable=fixture();unavailable.production_status='unavailable';const missing=buildContext(unavailable,{screen:{surface:'focus',stage:'production',scope:'current',status_filter:'owner'}}).context;assert.equal(missing.screen.matched_count,null);assert.equal(missing.counts.production.completed_records,null);
});
