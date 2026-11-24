'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createDispatchReader, tokenOk, DEFAULT_BASE } = require('../dispatch-read.cjs');
const { StudioReadError } = require('../studio-errors.cjs');

const TOKEN = 'sd_synthetic_dispatch_token';
const HOST = new URL(DEFAULT_BASE).hostname;
const NOW = Date.parse('2026-11-17T04:00:00.000Z');

function page(over = {}) {
  return {
    schema: 'project-ledger-studio-read-v1',
    read_only: true,
    source_system: 'project-ledger',
    observed_at: '2026-11-17T03:59:30.000Z',
    generated_at: '2026-11-17T03:59:30.500Z',
    revision: 128,
    totals: { projects: 1, tasks: 1, open: 1, blocked: 0, waiting: 0, confirm: 0, files: 2 },
    projects: [{ id: 'prj_1', title: '选题网站 V3', status: 'in_progress', planned_start_at: '2026-10-01', task_total: 1, task_open: 1 }],
    tasks: [{
      id: 'tsk_1', project_id: 'prj_1', title: '补齐发布回执读回', status: 'in_progress',
      next_action: '等平台回执后补读', depends_on: [{ id: 'tsk_0', title: '回执落库', status: 'in_progress' }],
      blocked: false, blocked_by: [], waiting_on: null, confirm_state: 'none',
      subtask_total: 3, subtask_done: 1, updated_at: '2026-11-17T03:50:00.000Z',
      entry_url: `https://${HOST}/workspace?project=prj_1&task=tsk_1`,
    }],
    next_cursor: null,
    ...over,
  };
}

function reader(handler, options = {}) {
  const calls = [];
  const read = createDispatchReader({
    token: TOKEN,
    now: () => NOW,
    getPage: async (url, token, opts) => { calls.push({ url, token, opts }); return handler(url, token, opts); },
    ...options,
  });
  read.calls = calls;
  return read;
}

test('the reader is only created for an sd_ token and an https base', async () => {
  assert.equal(createDispatchReader({ token: 'sr_synthetic_dispatch_token' }), null);
  assert.equal(createDispatchReader({ token: 'sd_short' }), null);
  assert.equal(tokenOk(TOKEN), true);
  assert.equal(createDispatchReader({ token: TOKEN, base: 'http://todocheck.replit.app' }), null);
  assert.ok(createDispatchReader({ token: TOKEN }));
});

test('a healthy read normalizes projects and tasks and keeps the recorded facts', async () => {
  const read = reader(() => page());
  const snap = await read();
  assert.equal(snap.version, 1);
  assert.equal(snap.status, 'ok');
  assert.equal(snap.source, 'project-ledger');
  assert.equal(snap.revision, 128);
  assert.equal(snap.observed_at, '2026-11-17T03:59:30.000Z');
  assert.deepEqual(snap.counts, { projects: 1, tasks: 1, open: 1, blocked: 0, waiting: 0, confirm: 0 });
  const task = snap.tasks[0];
  assert.equal(task.title, '补齐发布回执读回');
  assert.equal(task.next_action, '等平台回执后补读');
  assert.deepEqual(task.depends_on, [{ id: 'tsk_0', title: '回执落库', status: 'in_progress' }]);
  assert.equal(task.subtask_done, 1);
  assert.equal(task.entry_url, `https://${HOST}/workspace?project=prj_1&task=tsk_1`);
  assert.equal(snap.dropped, 0);
  assert.equal(read.calls[0].token, TOKEN);
  assert.match(read.calls[0].url, /\/api\/v1\/studio-read\/dispatch\?limit=200$/);
});

test('missing facts stay unknown instead of becoming zero', async () => {
  const bare = page({
    totals: null,
    tasks: [{ id: 'tsk_2', project_id: 'prj_1', title: '没有依赖字段的任务', updated_at: '2026-11-17T03:40:00.000Z' }],
    projects: [],
  });
  const snap = await reader(() => bare)();
  assert.equal(snap.totals, null);
  assert.equal(snap.counts.tasks, 1);
  assert.equal(snap.counts.open, null);
  assert.equal(snap.counts.blocked, null);
  assert.equal(snap.counts.waiting, null);
  assert.equal(snap.counts.confirm, null);
  const task = snap.tasks[0];
  assert.equal(task.status, 'unknown');
  assert.equal(task.depends_on, null);
  assert.equal(task.blocked, null);
  assert.equal(task.next_action, null);
  assert.equal(task.entry_url, null);
});

test('entry links from another origin or with credentials are dropped', async () => {
  const mk = (entry_url) => page({ tasks: [{ ...page().tasks[0], entry_url }] });
  for (const url of ['https://evil.example/workspace', 'https://user:pw@todocheck.replit.app/workspace', 'http://todocheck.replit.app/workspace', 'javascript:alert(1)']) {
    const snap = await reader(() => mk(url))();
    assert.equal(snap.tasks[0].entry_url, null, url);
  }
});

test('records that cannot be identified are counted, not silently dropped', async () => {
  const body = page({
    projects: [{ id: '', title: '坏项目' }, { id: 'prj_1', title: '选题网站 V3' }],
    tasks: [{ id: 'tsk_x', title: '缺少更新时间' }, { ...page().tasks[0] }],
  });
  const snap = await reader(() => body)();
  assert.equal(snap.dropped, 2);
  assert.equal(snap.tasks.length, 1);
  assert.equal(snap.projects.length, 1);
});

test('pagination follows the cursor, rejects repeats and mixes pages into one snapshot', async () => {
  const first = page({
    tasks: [page().tasks[0]],
    projects: [page().projects[0]],
    next_cursor: 'c1',
  });
  const second = page({
    tasks: [{ ...page().tasks[0], id: 'tsk_2', title: '第二页任务', updated_at: '2026-11-17T03:55:00.000Z' }],
    projects: [],
    next_cursor: null,
  });
  const read = reader((url) => (url.includes('cursor=c1') ? second : first));
  const snap = await read();
  assert.equal(snap.pages, 2);
  assert.deepEqual(snap.tasks.map((t) => t.id).sort(), ['tsk_1', 'tsk_2']);
  assert.equal(snap.projects.length, 1);
  // 最近更新的排前面
  assert.equal(snap.tasks[0].id, 'tsk_2');

  const looping = reader((url) => (url.includes('cursor=') ? page({ next_cursor: 'c1' }) : page({ next_cursor: 'c1' })));
  await assert.rejects(looping(), { code: 'pagination_error' });
});

test('a schema, freshness or revision mismatch fails loudly', async () => {
  for (const bad of [
    page({ schema: 'other-v1' }),
    page({ read_only: false }),
    page({ source_system: 'topic-video' }),
    page({ observed_at: '2026-11-16T20:00:00.000Z' }),
    page({ observed_at: '2026-11-18T00:00:00.000Z' }),
    page({ revision: 'many' }),
    page({ tasks: 'nope' }),
  ]) {
    await assert.rejects(reader(() => bad)(), { code: 'invalid_schema' });
  }
  const drifted = reader((url) => (url.includes('cursor=') ? page({ revision: 129 }) : page({ next_cursor: 'c1' })));
  await assert.rejects(drifted(), { code: 'pagination_error' });
});

test('upstream failures keep their own meaning and never become an empty snapshot', async () => {
  for (const code of ['upstream_unauthorized', 'upstream_timeout', 'upstream_network', 'upstream_http_error']) {
    const read = reader(() => { throw new StudioReadError(code); });
    await assert.rejects(read(), { code });
  }
  const plain = reader(() => { throw new Error('boom'); });
  await assert.rejects(plain(), { code: 'upstream_network' });
});

test('status reports the last successful read without touching the upstream', async () => {
  const read = reader(() => page());
  assert.equal((await read.status()).status, 'unread');
  await read();
  const before = read.calls.length;
  const status = await read.status();
  assert.equal(status.status, 'ok');
  assert.equal(status.revision, 128);
  assert.deepEqual(status.counts, { projects: 1, tasks: 1, open: 1, blocked: 0, waiting: 0, confirm: 0 });
  assert.equal(read.calls.length, before);
});

test('a cancelled read rejects instead of resolving the previous snapshot', async () => {
  const controller = new AbortController();
  const read = reader(() => page());
  await read();
  controller.abort();
  await assert.rejects(read({ signal: controller.signal }));
});
