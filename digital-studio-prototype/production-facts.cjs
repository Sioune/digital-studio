'use strict';

// The existing pipeline feed contains the selected review projections. Preserve
// those independently of workbench membership and the formal milestone nodes.
const id=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{1,160}$/.test(x)?x:null;
const text=x=>typeof x==='string'&&x.trim()?x.slice(0,300):null;
const date=x=>typeof x==='string'&&Number.isFinite(Date.parse(x))?x:null;
const integer=x=>Number.isSafeInteger(x)&&x>=0?x:null;
const hash=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x)?x:null;
const kinds=new Set(['source','script','cover','video','promotion','delivery']);
const {isDeepStrictEqual}=require('node:util');
const one=(rows,stage)=>{const found=rows.filter(s=>s?.stage===stage);return found.length===1?found[0]:null};
const object=x=>x&&typeof x==='object'&&!Array.isArray(x);

function productionFacts(work,observedAt){
 if(!id(work?.work_id)||work.identity?.job_id!==work.work_id||!Array.isArray(work.stages))return null;
 const production=one(work.stages,'production'),review=one(work.stages,'owner_review');
 const revision=integer(production?.revision),preview=object(review?.video_review)?review.video_review:null,packaging=object(review?.package_review)?review.package_review:null;
 const current=object(work.version_status?.current_package)?work.version_status.current_package:null;
 const packageHash=hash(packaging?.package_hash),currentHash=hash(current?.package_hash);
 const missingKnown=Array.isArray(packaging?.missing_kinds)&&packaging.missing_kinds.every(x=>typeof x==='string'&&x.length>0&&x.length<=160);
 const nodeMap=new Map();
 for(const n of Array.isArray(production?.nodes)?production.nodes:[]){
  if(!kinds.has(n?.node))continue;
  const fact={node:n.node,label:text(n.label),state:text(n.state)||'unknown',raw_status:text(n.raw_status),reason:text(n.reason),artifact_version:integer(n.artifact_version),artifact_hash:hash(n.artifact_hash),updated_at:date(n.updated_at),basis:text(n.basis)};
  if(!nodeMap.has(n.node))nodeMap.set(n.node,fact);else if(!isDeepStrictEqual(nodeMap.get(n.node),fact))nodeMap.set(n.node,{node:n.node,label:fact.label,state:'unknown',raw_status:null,reason:'ambiguous_node_records',artifact_version:null,artifact_hash:null,updated_at:null,basis:null});
 }
 const nodes=[...nodeMap.values()];
 const deliverablesKnown=Array.isArray(work.deliverables);
 const deliverables=deliverablesKnown?work.deliverables.filter(x=>object(x)&&text(x.kind)).map(x=>({artifact_id:id(x.artifact_id),kind:text(x.kind),state:text(x.state)||'unknown',bound_revision:integer(x.bound_revision),sha256:hash(x.sha256),byte_size:integer(x.byte_size),created_at:date(x.created_at),verified_at:date(x.verified_at),evidence_level:text(x.evidence_level)})):[];
 const reviews=(Array.isArray(review?.reviews)?review.reviews:[]).filter(x=>x?.kind==='video_preview'&&id(x.review_id)&&integer(x.revision)===revision&&revision!==null).map(x=>({review_id:id(x.review_id),revision,owner_decision:text(x.owner_decision),created_at:date(x.created_at),evidence_level:text(x.evidence_level)}));
 const executor=object(work.executor)?work.executor:null,lease=object(executor?.lease)?executor.lease:null;
 const events=(Array.isArray(executor?.recent_events)?executor.recent_events:[]).filter(e=>object(e)&&(date(e.received_at)||date(e.occurred_at))).map(e=>({phase:text(e.phase),status:text(e.status),blocked_reason:text(e.blocked_reason),next_node:text(e.next_node),occurred_at:date(e.occurred_at),received_at:date(e.received_at),evidence_level:text(e.evidence_level)})).sort((a,b)=>Date.parse(b.received_at||b.occurred_at)-Date.parse(a.received_at||a.occurred_at)).slice(0,10);
 return {
  kind:'production_facts',work_id:work.work_id,observed_at:date(observedAt),revision,
  next_step:text(typeof review?.next_step==='object'?review.next_step?.label:review?.next_step)||text(typeof production?.next_step==='object'?production.next_step?.label:production?.next_step),
  nodes_status:production&&Array.isArray(production.nodes)?'known':'unknown',nodes,
  preview:{status:preview?'known':'unknown',stage:text(preview?.stage),projection_state:text(preview?.projection_state),projection_reason:text(preview?.projection_reason),owner_decision:text(preview?.owner_decision),decided_at:date(preview?.decided_at),artifact_sha256:hash(preview?.artifact_sha256),reviews},
  packaging:{status:packaging?'known':'unknown',state:text(packaging?.state)||'unknown',reason:text(packaging?.reason),missing_kinds_status:missingKnown?'known':'unknown',missing_kinds:missingKnown?[...new Set(packaging.missing_kinds)]:[],owner_decision:text(packaging?.owner_decision),decided_at:date(packaging?.decided_at),package_hash:packageHash,version_relation:packageHash&&currentHash?(packageHash===currentHash?'current_package':'different_package'):'unknown'},
  deliverables:{status:deliverablesKnown?'known':'unknown',items:deliverables},
  execution:{status:executor?'known':'unknown',state:text(executor?.state),active:typeof lease?.active==='boolean'?lease.active:null,phase:text(lease?.phase),phase_at:date(lease?.phase_at),events},
  current_package:{status:current?'known':'unknown',package_hash:currentHash,review_state:text(current?.review_state),archived:typeof current?.archived==='boolean'?current.archived:null,warehouse_item_id:id(current?.archived_warehouse_item_id),warehouse_revision:integer(current?.archived_warehouse_revision)}
 };
}
module.exports={productionFacts};
