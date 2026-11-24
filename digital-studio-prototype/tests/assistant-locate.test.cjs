'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),{createAssistantService,buildContext}=require('../studio-assistant-service.cjs');
function fixture(){const stamp=new Date().toISOString();return {version:1,status:'ok',observed_at:stamp,works:[{id:'one',title:'同名作品',stages:{archive:{state:'done',active:false,updated_at:stamp},publish:{state:'waiting',active:true,updated_at:stamp}}}],production_status:'ok',production_observed_at:stamp,production:['one','two'].map(id=>({id,title:'同名作品',production_workspace:{sections:['completed'],label:'交付完成',updated_at:stamp},stages:{production:{state:'done',active:false,updated_at:stamp}}}))}}
test('result cards expose only source-confirmed cited screen stages and merge a work’s repeated references',async()=>{
 const ask=createAssistantService({getSnapshot:()=>fixture(),complete:async()=>({answer:'同名作品的两个环节。',refs:[{key:'work:one',stage:'production'},{key:'work:one',stage:'publish'}]})});const result=await ask({question:'这条如何？'});assert.equal(result.cards.length,1);assert.deepEqual(result.cards[0].stages,['production','publish']);
 const invalid=createAssistantService({getSnapshot:()=>fixture(),complete:async()=>({answer:'无效',refs:[{key:'work:one',stage:'topics'}]})});await assert.rejects(invalid({question:'这条如何？'}),e=>e.code==='invalid_reference');
});
test('located graphical screens use exact identity, retain updated titles and cannot substitute a same-title record',()=>{
 const s=fixture(),screen={surface:'focus',stage:'production',scope:'all',selected_key:'work:two',displayed_keys:['work:two']};let c=buildContext(s,{question:'这条呢？',screen}).context;assert.equal(c.screen.matched_count,1);assert.deepEqual(c.screen.matched_record_keys,['work:two']);assert.match(c.screen.label,/已定位/);
 s.production[1].title='本次新名称';c=buildContext(s,{screen}).context;assert.equal(c.screen.matched_count,1);assert.equal(c.records.find(r=>r.key==='work:two').title,'本次新名称');s.production.pop();c=buildContext(s,{screen}).context;assert.equal(c.screen.matched_count,0);assert.equal(c.screen.displayed_records[0].available,false);
});
test('a located topic remains a priority query subject after an old conversation saturates candidate limits',()=>{
 const s=fixture();s.topics_status='ok';s.topics_observed_at=s.observed_at;s.topics=Array.from({length:50},(_,i)=>({id:'topic-'+i,title:'选题 '+i,topic_status:'pending',production_jobs_status:'known',production_jobs:[]}));
 const history=[{role:'assistant',content:Array.from({length:24},(_,i)=>'topic:topic-'+i).join('\n')}],screen={surface:'focus',stage:'topics',selected_key:'topic:topic-49',displayed_keys:[]};
 const c=buildContext(s,{question:'这条呢？',history,screen}).context;assert.equal(c.screen.matched_count,1);assert.equal(c.records[0].key,'topic:topic-49');
});
