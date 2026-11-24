'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {productionFacts}=require('../production-facts.cjs');
const {readPipeline}=require('../pipeline-reader.cjs');
const now='2026-11-11T05:00:00Z',before='2026-11-10T04:00:00Z',digest='a'.repeat(64),other='b'.repeat(64);
function work(extra={}){return {work_id:'job-1',identity:{job_id:'job-1'},title:'真实版本',updated_at:now,stages:[{stage:'production',state:'done',active:false,updated_at:before,revision:2,nodes:[{node:'script',label:'口播稿',state:'done',raw_status:'approved',artifact_version:2,artifact_hash:digest,updated_at:before,basis:'production_milestones'},{node:'video',label:'视频',state:'not_started',reason:'no_milestone_recorded_for_current_revision',updated_at:null}]},{stage:'owner_review',state:'done',active:false,updated_at:before,video_review:{stage:'voice_review',projection_state:'projected',owner_decision:'approve',decided_at:before,artifact_sha256:digest,storage_key:'private',url:'https://private.invalid/signed'},package_review:{state:'approved',owner_decision:'approve',decided_at:before,package_hash:digest,missing_kinds:[]},reviews:[{kind:'video_preview',review_id:'review-current',revision:2,owner_decision:'approve',created_at:before},{kind:'video_preview',review_id:'review-old',revision:1,owner_decision:'approve',created_at:before}]}],version_status:{current_package:{package_hash:digest,review_state:'approved',archived:true,archived_warehouse_item_id:'wh-1',archived_warehouse_revision:3}},deliverables:[{artifact_id:'art-1',kind:'video_final',state:'verified',bound_revision:null,sha256:digest,byte_size:12,verified_at:before,storage_key:'private',download_url:'https://private.invalid/signed'}],...extra}}

test('source preview, formal milestones, verified artifacts and packaging remain independent facts',()=>{
 const facts=productionFacts(work(),now);
 assert.equal(facts.revision,2);assert.equal(facts.observed_at,now);assert.equal(facts.preview.owner_decision,'approve');assert.equal(facts.preview.projection_state,'projected');assert.equal(facts.nodes.find(n=>n.node==='video').state,'not_started');assert.equal(facts.nodes[1].updated_at,null);
 assert.equal(facts.deliverables.items[0].state,'verified');assert.equal(facts.deliverables.items[0].bound_revision,null);assert.equal(facts.packaging.version_relation,'current_package');assert.equal(facts.current_package.archived,true);assert.equal(Object.hasOwn(facts,'formal_approved'),false);
 assert.deepEqual(facts.preview.reviews.map(r=>r.review_id),['review-current']);
 const text=JSON.stringify(facts);assert.ok(!text.includes('private'));assert.ok(!text.includes('download_url'));assert.ok(!text.includes('storage_key'));
});

test('source job identity is required instead of matching titles or an unrelated work',()=>{
 assert.equal(productionFacts(work({identity:{job_id:'another-job'}}),now),null);assert.equal(productionFacts(work({identity:{}}),now),null);assert.equal(productionFacts(null,now),null);
});

test('an old packaging approval stays recorded without claiming the current package was approved',()=>{
 const item=work();item.version_status.current_package.package_hash=other;
 const facts=productionFacts(item,now);assert.equal(facts.packaging.state,'approved');assert.equal(facts.packaging.version_relation,'different_package');assert.equal(facts.packaging.package_hash,digest);assert.equal(facts.current_package.package_hash,other);
 delete item.version_status.current_package.package_hash;assert.equal(productionFacts(item,now).packaging.version_relation,'unknown');
});

test('explicitly empty packaging gaps and missing gap data are not the same',()=>{
 const item=work(),pkg=item.stages[1].package_review;
 assert.equal(productionFacts(item,now).packaging.missing_kinds_status,'known');assert.deepEqual(productionFacts(item,now).packaging.missing_kinds,[]);
 delete pkg.missing_kinds;assert.equal(productionFacts(item,now).packaging.missing_kinds_status,'unknown');
 pkg.missing_kinds=['cover_4x3','promotion','cover_4x3'];assert.deepEqual(productionFacts(item,now).packaging.missing_kinds,['cover_4x3','promotion']);
 pkg.missing_kinds=['cover_4x3',null];assert.equal(productionFacts(item,now).packaging.missing_kinds_status,'unknown');
});

test('ambiguous review stages, absent artifacts and absent revisions remain unknown',()=>{
 const item=work();item.stages.push({...item.stages[1],video_review:{owner_decision:'reject'}});delete item.deliverables;delete item.stages[0].revision;
 const facts=productionFacts(item,now);assert.equal(facts.preview.status,'unknown');assert.equal(facts.preview.owner_decision,null);assert.deepEqual(facts.preview.reviews,[]);assert.equal(facts.packaging.status,'unknown');assert.equal(facts.deliverables.status,'unknown');assert.equal(facts.revision,null);
});

test('pipeline conversion retains facts in the existing snapshot without an additional request',async()=>{
 let reads=0;const response={schema:'replit-studio-read-v1',pipeline_schema:'replit-studio-pipeline-v1',read_only:true,source_system:'topic-video',observed_at:now,works:[work()],next_cursor:null};
 const result=await readPipeline({token:'test',getPage:async()=>{reads++;return response},now:()=>Date.parse(now),mapPlatform:p=>({name:p.platform})});
 assert.equal(reads,1);assert.equal(result.works[0].production_detail.preview.owner_decision,'approve');assert.equal(result.works[0].production_detail.packaging.state,'approved');assert.equal(result.works[0].stages.production.nodes[1].state,'not_started');
});

test('conflicting formal node facts stay unknown rather than selecting the first approval',()=>{
 const item=work();item.stages[0].nodes.push({...item.stages[0].nodes[0],state:'awaiting_owner',raw_status:'ready'});
 const node=productionFacts(item,now).nodes.find(n=>n.node==='script');assert.equal(node.state,'unknown');assert.equal(node.reason,'ambiguous_node_records');assert.equal(node.artifact_hash,null);
});

test('executor receipts retain history without asserting current execution or owner approval',()=>{
 const item=work({executor:{state:'released',lease:{active:false,phase:'package_ready',phase_at:before},recent_events:[{phase:'package_ready',status:'done',received_at:before,evidence_level:'executor_reported',storage_key:'private'},{phase:'voice_swap',status:'done',occurred_at:'2026-11-09T04:00:00Z'}]}});
 const facts=productionFacts(item,now);assert.equal(facts.execution.active,false);assert.equal(facts.execution.events[0].phase,'package_ready');assert.equal(facts.execution.events[0].evidence_level,'executor_reported');assert.equal(facts.execution.events.length,2);assert.equal(Object.hasOwn(facts.execution.events[0],'owner_decision'),false);assert.ok(!JSON.stringify(facts.execution).includes('private'));
});
