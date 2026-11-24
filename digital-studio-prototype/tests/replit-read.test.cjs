'use strict';
const { test }=require('node:test');
const assert=require('node:assert/strict');
const { createReplitReader }=require('../replit-read.cjs');
const time='2026-11-05T12:00:00Z';
const now=()=>Date.parse(time);
const page=(works,next_cursor=null)=>({schema:'replit-studio-read-v1',read_only:true,source_system:'topic-video',observed_at:time,works,next_cursor});
const item=(id,platforms=[])=>({warehouse_item_id:id,title:'示例作品',updated_at:time,platforms});
test('fixed upstream, pagination and unknown target platforms',async()=>{
  const requests=[];const getPage=async(url)=>{requests.push({url});return requests.length===1?page([item('one')],'next'):page([item('two')]);};
  const reader=createReplitReader({preferPipeline:false,token:'sr_abcdefghijklmnop',getPage,now});const result=await reader();
  assert.equal(result.works.length,2);assert.deepEqual(result.works[0].publish.target_platforms,[]);
  assert.ok(requests.every(x=>new URL(x.url).origin==='https://topicv.replit.app'&&new URL(x.url).pathname==='/api/v1/studio-read/works'));
  assert.ok(!JSON.stringify(result).includes('sr_abcdefghijklmnop'));
});
test('overlapping pages select the newest version independent of arrival order',async()=>{
  const older={...item('one'),updated_at:'2026-11-05T11:58:00Z',title:'旧版本'};
  const newer={...item('one'),updated_at:'2026-11-05T11:59:00Z',title:'新版本'};
  for(const pair of [[older,newer],[newer,older]]){
    let n=0;const reader=createReplitReader({preferPipeline:false,token:'sr_abcdefghijklmnop',now,getPage:async()=>++n===1?page([pair[0]],'next'):page([pair[1]])});
    const result=await reader();assert.equal(result.works.length,1);assert.equal(result.works[0].title,'新版本');
  }
});
test('identical duplicate is accepted; equal-time conflicting records fail closed',async()=>{
  const first=item('one'),same={...first,updated_at:'2026-11-05T12:00:00.000Z'};
  for(const [other,shouldFail] of [[same,false],[{...same,title:'冲突'},true]]){
    let n=0;const reader=createReplitReader({preferPipeline:false,token:'sr_abcdefghijklmnop',now,getPage:async()=>++n===1?page([first],'next'):page([other])});
    if(shouldFail)await assert.rejects(reader(),{code:'pagination_error'});else assert.equal((await reader()).works.length,1);
  }
});
test('latest superseded record is not resurrected and malformed identity or time fails',async()=>{
  const prior={...item('one'),updated_at:'2026-11-05T11:59:00Z'};
  let n=0;const reader=createReplitReader({preferPipeline:false,token:'sr_abcdefghijklmnop',now,getPage:async()=>++n===1?page([prior],'next'):page([{...item('one'),superseded:true}])});
  assert.deepEqual((await reader()).works,[]);
  for(const bad of [{...item(''),updated_at:time},{...item('one'),updated_at:null}]){
    const r=createReplitReader({preferPipeline:false,token:'sr_abcdefghijklmnop',now,getPage:async()=>page([bad])});await assert.rejects(r(),{code:'invalid_schema'});
  }
});
test('unverified or off-domain public evidence cannot become published',async()=>{
  const p={platform:'bilibili',status:'published',platform_post_id:'123',platform_url:'https://bilibili.com.attacker.invalid/post',published_at:time,evidence_level:'platform_verified',receipt:{source:'platform_verified',outcome:'published'}};
  const reader=createReplitReader({preferPipeline:false,token:'sr_abcdefghijklmnop',now,getPage:async()=>page([item('one',[p])])});
  const result=await reader();assert.equal(result.works[0].publish.platforms[0].status,'unknown');assert.equal(result.works[0].publish.platforms[0].official_evidence_verified,false);
  assert.equal(result.works[0].current_stage,undefined);
});
test('published receipt cannot override a conflicting current platform state',async()=>{
  const evidence={platform:'bilibili',platform_post_id:'123',platform_url:'https://www.bilibili.com/video/123',published_at:time,evidence_level:'platform_verified',receipt:{source:'platform_verified',outcome:'published'}};
  const reader=createReplitReader({preferPipeline:false,token:'sr_abcdefghijklmnop',now,getPage:async()=>page([item('one',[{...evidence,status:'published'},{...evidence,status:'blocked'},{...evidence,status:'unknown'}])])});
  const results=(await reader()).works[0].publish.platforms;
  assert.equal(results[0].status,'published');assert.equal(results[0].official_evidence_verified,true);
  for(const result of results.slice(1)){assert.equal(result.status,'unknown');assert.equal(result.conflict,true);assert.equal(result.official_evidence_verified,false);}
});
test('reported publication without official verification remains unverified and returns only selected evidence fields',async()=>{
  const p={platform:'bilibili',status:'published',platform_post_id:'123',platform_url:'https://www.bilibili.com/video/123',published_at:time,evidence_level:'executor_reported',updated_at:time,receipt:{source:'executor',outcome:'published',private_detail:'must-not-leak'},unrelated_private_field:'must-not-leak'};
  const reader=createReplitReader({preferPipeline:false,token:'sr_abcdefghijklmnop',now,getPage:async()=>page([item('one',[p])])});
  const result=(await reader()).works[0].publish.platforms[0];
  assert.equal(result.status,'unknown');assert.equal(result.conflict,true);assert.equal(result.official_evidence_verified,false);
  assert.equal(result.reported_status,'published');assert.equal(result.evidence_level,'executor_reported');assert.equal(result.updated_at,time);
  assert.equal(result.external_post_id,null);assert.equal(result.platform_url,null);assert.doesNotMatch(JSON.stringify(result),/must-not-leak/);
});
test('maps observed platform states conservatively without inventing submission',async()=>{
  const states={queued:'waiting',in_progress:'submitted',submitted:'submitted',in_review:'review',blocked:'blocked',failed:'blocked',cancelled:'unknown',no_task:'unknown',insufficient_evidence:'unknown'};
  const platforms=Object.keys(states).map((status,i)=>({platform:'test-'+i,status}));
  const reader=createReplitReader({preferPipeline:false,token:'sr_abcdefghijklmnop',now,getPage:async()=>page([item('one',platforms)])});
  const result=await reader();
  assert.deepEqual(result.works[0].publish.platforms.map(x=>x.status),Object.values(states));
  assert.deepEqual(result.works[0].publish.target_platforms,[]);
});
test('preserves collection and followup samples without inventing zero',async()=>{
  const platform={platform:'bilibili',status:'in_review',samples:{collection:[{target_hours:24,observed_at:time,metrics:{views:null,likes:0}}],followup:[{sampled_at:time,metrics:{views:14,shares:null}}]}};
  const reader=createReplitReader({preferPipeline:false,token:'sr_abcdefghijklmnop',now,getPage:async()=>page([item('one',[platform])])});
  const records=(await reader()).works[0].analysis.records;
  assert.equal(records.length,2);assert.match(records[0].title,/T\+24/);assert.match(records[0].detail,/likes: 0/);assert.doesNotMatch(records[0].detail,/views/);
  assert.match(records[1].title,/跟进/);assert.match(records[1].detail,/views: 14/);assert.doesNotMatch(records[1].detail,/shares/);assert.equal(records[1].time,time);
});
test('refuses invalid source, stale timestamps and cursor loops',async()=>{
  assert.equal(createReplitReader({preferPipeline:false,token:'bad'}),null);
  for(const payload of [{...page([]),source_system:'other'},{...page([]),observed_at:'2020-01-01T00:00:00Z'},page([],'same')]){
    const reader=createReplitReader({preferPipeline:false,token:'sr_abcdefghijklmnop',now,getPage:async()=>payload});
    await assert.rejects(reader());
  }
});
