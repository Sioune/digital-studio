'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readCurrentFeed, normalizeTopics, normalizeProduction } = require('../studio-current-reader.cjs');

const observed = '2026-11-10T11:01:00.256Z';
const expiry = '2026-11-10T11:02:30.256Z';
const now = () => Date.parse(observed) + 1000;
const token = 'sr_test_only_not_a_real_token';
const topic = (i, status='pending') => ({
  topic_id: `t_${i}`, title: `选题 ${i}`, status, source_status: status,
  visibility_state: 'visible', updated_at: observed, status_updated_at: observed,
  thumbnail: { state: 'missing', url: null, media_type: null, reason: 'no_thumbnail_recorded' },
  topic_url: `/?topic=t_${i}`, production_jobs: []
});
const page = (items, extra={}) => ({
  schema: 'replit-studio-current-state-v1', read_only: true, source_system: 'topic-video',
  resource: 'topics', observed_at: observed, snapshot_id: 'snapshot-1', snapshot_expires_at: expiry,
  total: items.length, items, has_more: false, end_of_snapshot: true, next_cursor: null,
  ...extra
});

test('topic collection and publication timestamps are retained only when valid',()=>{
 const a={...topic('dated'),collected_at:'2026-11-10T10:00:00Z',published_at:'2026-11-09T10:00:00Z'},b={...topic('missing'),collected_at:'invalid'};
 const [first,second]=normalizeTopics({items:[a,b]});
 assert.equal(first.collected_at,a.collected_at);assert.equal(first.published_at,a.published_at);
 assert.equal(second.collected_at,null);assert.equal(second.published_at,null);
});

test('all topic pages use the exact cursor, one snapshot, and retain every unique ID', async () => {
  const all = Array.from({length: 205}, (_, i) => topic(i));
  const pages = [
    page(all.slice(0, 100), {total: 205, has_more: true, end_of_snapshot: false, next_cursor: 'cursor-1'}),
    page(all.slice(100, 200), {total: 205, has_more: true, end_of_snapshot: false, next_cursor: 'cursor-2'}),
    page(all.slice(200), {total: 205})
  ];
  const calls = [];
  const getPage = async (url, receivedToken) => {
    assert.equal(receivedToken, token);
    const u = new URL(url);
    assert.equal(u.origin, 'https://topicv.replit.app');
    assert.equal(u.pathname, '/api/v1/studio-read/topics');
    assert.equal(u.searchParams.get('limit'), '100');
    calls.push(u.searchParams.get('cursor'));
    return pages[calls.length - 1];
  };
  const result = await readCurrentFeed('topics', {token, getPage, now});
  assert.deepEqual(calls, [null, 'cursor-1', 'cursor-2']);
  assert.equal(result.snapshot_id, 'snapshot-1');
  assert.equal(result.observed_at, observed);
  assert.equal(result.items.length, 205);
  assert.equal(new Set(result.items.map(x => x.topic_id)).size, 205);
});

test('inconsistent snapshots, repeated IDs and incomplete totals fail instead of showing partial data', async () => {
  const first = page([topic(1)], {total: 2, has_more: true, end_of_snapshot: false, next_cursor: 'next'});
  const alternatives = [
    page([topic(2)], {total: 2, snapshot_id: 'different'}),
    page([topic(2)], {total: 2, observed_at: '2026-11-10T11:01:01.256Z'}),
    page([topic(2)], {total: 2, snapshot_expires_at: '2026-11-10T11:02:31.256Z'}),
    page([topic(1)], {total: 2}),
    page([], {total: 2})
  ];
  for (const second of alternatives) {
    let n = 0;
    await assert.rejects(readCurrentFeed('topics', {token, now, getPage: async () => n++ ? second : first}), {code: 'pagination_error'});
  }
});

test('repeated cursor and inconsistent page-end flags are rejected', async () => {
  const repeated = [
    page([topic(1)], {total: 3, has_more: true, end_of_snapshot: false, next_cursor: 'same'}),
    page([topic(2)], {total: 3, has_more: true, end_of_snapshot: false, next_cursor: 'same'})
  ];
  let n=0;
  await assert.rejects(readCurrentFeed('topics', {token, now, getPage: async () => repeated[n++]}), {code:'pagination_error'});
  await assert.rejects(readCurrentFeed('topics', {token, now, getPage: async () => page([topic(1)], {has_more:true, end_of_snapshot:true})}), {code:'invalid_schema'});
});

test('expired, stale, unauthorized or malformed feeds never become current', async () => {
  for (const bad of [
    page([topic(1)], {snapshot_expires_at: observed}),
    page([topic(1)], {read_only:false}),
    page([topic(1)], {resource:'production'}),
    page([topic(1)], {schema:'unexpected'})
  ]) {
    await assert.rejects(readCurrentFeed('topics', {token, now, getPage: async () => bad}), {code:'invalid_schema'});
  }
});

test('topic statuses and deep links are source-backed; unknown and malformed links stay honest', () => {
  const a=topic('pending'), b=topic('produced','produced'), c=topic('bad','future_value');
  c.topic_url='https://example.com/?topic=t_bad';
  const result=normalizeTopics({items:[a,b,c]});
  assert.deepEqual(result.map(x=>[x.topic_status,x.stages.topics.state,x.stages.topics.active]), [
    ['pending','waiting',true], ['produced','done',false], ['future_value','unknown',false]
  ]);
  assert.equal(result[0].stage_urls.topics,'https://topicv.replit.app/?topic=t_pending');
  assert.equal(result[1].stage_urls.topics,'https://topicv.replit.app/?topic=t_produced');
  assert.equal(result[2].stage_urls,undefined);
  assert.equal(result[0].thumbnail_state,'missing');
  assert.equal(result[0].cover_url,undefined);
});

test('topic disposition remains unchanged while stable linked jobs retain their own progress',()=>{
  const a=topic('linked');
  a.production_jobs=[
    {...production('job_complete','completed',['completed','published'],'已交付'),topic_id:a.topic_id,topic:{topic_id:a.topic_id,title:a.title}},
    {...production('job_cancelled','cancelled',['cancelled'],'已取消'),topic_id:a.topic_id,topic:{topic_id:a.topic_id,title:a.title}},
    {...production('job_unknown','in_progress',['future_section'],'待确认'),workspace_section:'future_section',topic_id:a.topic_id,topic:{topic_id:a.topic_id,title:a.title}}
  ];
  const [out]=normalizeTopics({items:[a]});
  assert.equal(out.topic_status,'pending');assert.equal(out.stages.topics.state,'waiting');
  assert.equal(out.production_jobs_status,'known');assert.equal(out.production_jobs.length,3);
  assert.deepEqual(out.production_jobs[0].workspace_sections,['completed','published']);
  assert.equal(out.production_jobs[1].workspace_section,'cancelled');assert.equal(out.production_jobs[2].workspace_section,'future_section');
  assert.equal(out.production_jobs[0].production_url,'https://topicv.replit.app/production?job=job_complete');
  assert.equal(out.production_jobs[0].label,'已交付');
});

test('a missing or conflicting topic-job identity is unknown, never an unlinked topic inferred by title',()=>{
  const a=topic('a'),b=topic('b');b.title=a.title;
  const job={...production('job_a','in_progress',['in_progress'],''),topic_id:a.topic_id,topic:{topic_id:a.topic_id,title:a.title}};
  a.production_jobs=[job];b.production_jobs=[job];
  const missing=topic('missing');delete missing.production_jobs;
  const [first,wrong,absent,empty]=normalizeTopics({items:[a,b,missing,topic('empty')]});
  assert.equal(first.production_jobs_status,'known');assert.equal(first.production_jobs.length,1);
  assert.equal(wrong.production_jobs_status,'unknown');assert.equal(wrong.production_jobs.length,0);
  assert.equal(absent.production_jobs_status,'unknown');assert.equal(empty.production_jobs_status,'known');assert.equal(empty.production_jobs.length,0);
  a.production_jobs=[job,{...job,workspace_badge:'conflicting'}];
  assert.equal(normalizeTopics({items:[a]})[0].production_jobs_status,'unknown');
});

const production = (id, section, members, badge, statusLabel='口播稿已批准') => ({
  job_id:id, topic_id:'t_1', workspace_section:section, workspace_sections:members,
  workspace_badge:badge, status:'approved', status_label:statusLabel,
  current_stage:null, current_stage_reason:'no_current_node_record', updated_at:observed,
  status_updated_at:observed, execution_condition:'approved', topic:{topic_id:'t_1',title:'真实选题'},
  production_url:`/production?job=${id}`
});

test('workbench overlapping memberships and status label match the source; link is exact', () => {
  const original={id:'job_1',title:'现有作品',updated_at:observed,stages:{production:{state:'done',active:false},archive:{state:'done'}},stage_urls:{archive:'existing'}};
  const x=production('job_1','in_progress',['in_progress','published'],'成片包装待本人审核');
  const [out]=normalizeProduction({items:[x]},[original]);
  assert.equal(out.id,'job_1');
  assert.deepEqual(out.production_workspace.sections,['in_progress','published']);
  assert.equal(out.production_workspace.label,'成片包装待本人审核');
  assert.equal(out.title,'真实选题');
  assert.equal(out.production_workspace.current_stage_reason,'no_current_node_record');
  assert.equal(out.stages.production.active,true);
  assert.equal(out.stages.production.state,'unknown');
  assert.equal(out.stages.archive.state,'done');
  assert.equal(out.stage_urls.production,'https://topicv.replit.app/production?job=job_1');
  assert.equal(out.stage_urls.archive,'existing');
  assert.equal(original.stages.production.active,false);
});

test('production joins only stable job IDs; unmatched job remains standalone and not a different work', () => {
  const sameTitle={id:'job_old',title:'真实选题',updated_at:observed,stages:{archive:{state:'done'}}};
  const item=production('job_new','in_progress',['in_progress'],'');
  const [out]=normalizeProduction({items:[item]},[sameTitle]);
  assert.equal(out.id,'job_new');
  assert.equal(out.title,'真实选题');
  assert.equal(out.production_workspace.label,'口播稿已批准');
  assert.equal(out.stages.archive,undefined);
  assert.equal(sameTitle.stages.archive.state,'done');
});

test('source progress is optional, identity scoped and preserves only bounded display facts',()=>{
 const x=production('job_new','in_progress',['in_progress'],'口播稿已批准');
 x.clone_progress_display={state:'current',display_label:'本人音轨已取得',waiting_label:'等待 2 小时',next_step:'继续同步',binding_state:'current'};
 x.preview_progress={state:'approved_pending',display_label:'预览已通过，待接续',reason:'正式节点待审核',preview:{sha256:'private'}};
 x.execution_progress={state:'unknown',display_label:'执行状态未知'};
 x.owner_review_progress={state:'awaiting_owner_review',display_label:'待本人审核',updated_at:observed};
 const out=normalizeProduction({items:[x]},[])[0].production_workspace.progress;
 assert.equal(out.clone.label,'本人音轨已取得');assert.equal(out.clone.waiting_label,'等待 2 小时');assert.equal(out.preview.state,'approved_pending');assert.equal(out.preview.reason,'正式节点待审核');assert.equal(out.execution.state,'unknown');assert.equal(out.owner_review.updated_at,observed);assert.equal(JSON.stringify(out).includes('private'),false);
 delete x.preview_progress;x.execution_progress={state:'future_state',display_label:'不能推断'};assert.equal(normalizeProduction({items:[x]},[])[0].production_workspace.progress.preview,undefined);assert.equal(normalizeProduction({items:[x]},[])[0].production_workspace.progress.execution,undefined);
 assert.deepEqual(normalizeProduction({items:[production('old','in_progress',['in_progress'],'')]},[])[0].production_workspace.progress,{});
});

test('untrusted production links and invalid section memberships are not silently accepted', () => {
  const wrong=production('job_1','in_progress',['in_progress'],'');wrong.production_url='/production?job=job_other';
  assert.equal(normalizeProduction({items:[wrong]},[])[0].stage_urls,undefined);
  const bad=production('job_1','in_progress',['completed'],'');
  assert.throws(()=>normalizeProduction({items:[bad]},[]), {code:'invalid_schema'});
});
