'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { createStudioServer } = require('../studio-server.cjs');
const { StudioReadError } = require('../studio-errors.cjs');

const SNAPSHOT = {
  version: 1, status: 'ok', source: 'project-ledger',
  observed_at: '2026-11-17T03:59:30.000Z', revision: 128, pages: 1, dropped: 0,
  totals: { projects: 1, tasks: 1, open: 1 },
  counts: { projects: 1, tasks: 1, open: 1, blocked: 0, waiting: 0, confirm: 0 },
  projects: [{ id: 'prj_1', title: '选题网站 V3', status: 'in_progress' }],
  tasks: [{ id: 'tsk_1', project_id: 'prj_1', title: '补齐发布回执读回', status: 'in_progress', updated_at: '2026-11-17T03:50:00.000Z' }],
  fetched_at: '2026-11-17T04:00:00.000Z',
};

async function runServer(options, fn) {
  const server = createStudioServer(options);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = server.address().port;
  const request = (path, init = {}) => new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port, path, method: init.method || 'GET', headers: init.headers || {} }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks).toString('utf8') }));
    });
    req.on('error', reject);
    req.end();
  });
  try {
    await fn(request, port);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}

test('the dispatch endpoint returns the independent project-ledger snapshot', async () => {
  let reads = 0;
  let traces = 0;
  const getDispatch = Object.assign(async () => { reads += 1; return SNAPSHOT; }, {
    status: async () => ({ status: 'ok', revision: 128, counts: SNAPSHOT.counts }),
  });
  await runServer({ getSnapshot: () => ({ version: 1, status: 'ok', works: [] }), getDispatch, onDispatchTrace: () => { traces += 1; } }, async (request) => {
    const response = await request('/api/studio/dispatch');
    assert.equal(response.status, 200);
    assert.match(response.headers['content-type'], /application\/json/);
    assert.equal(response.headers['cache-control'], 'private, no-store');
    assert.match(response.headers['x-studio-read-id'], /^[0-9a-f-]{36}$/);
    const body = JSON.parse(response.body);
    assert.equal(body.source, 'project-ledger');
    assert.equal(body.tasks[0].id, 'tsk_1');
    assert.equal(reads, 1);
    assert.equal(traces, 1);

    const status = await request('/api/studio/dispatch/status');
    assert.equal(status.status, 200);
    assert.equal(JSON.parse(status.body).revision, 128);
    assert.equal(reads, 1, 'status must not trigger a new upstream read');
  });
});

test('a failed dispatch read is reported as unavailable instead of an empty list', async () => {
  const getDispatch = Object.assign(async () => { throw new StudioReadError('upstream_unauthorized'); }, { status: async () => ({ status: 'unread' }) });
  await runServer({ getDispatch }, async (request) => {
    const response = await request('/api/studio/dispatch');
    assert.equal(response.status, 503);
    assert.deepEqual(JSON.parse(response.body), { status: 'unavailable', code: 'upstream_unauthorized' });
  });
});

test('an unconfigured dispatch source answers not_configured and does not fake data', async () => {
  await runServer({ getSnapshot: () => ({ version: 1, status: 'ok', works: [] }) }, async (request) => {
    for (const path of ['/api/studio/dispatch', '/api/studio/dispatch/status']) {
      const response = await request(path);
      assert.equal(response.status, 503);
      assert.deepEqual(JSON.parse(response.body), { status: 'unavailable', code: 'not_configured' });
    }
  });
});

test('dispatch rejects non-GET and a malformed snapshot', async () => {
  const getDispatch = Object.assign(async () => ({ version: 1, status: 'ok', tasks: 'nope', projects: [] }), { status: async () => ({ status: 'ok' }) });
  await runServer({ getDispatch }, async (request) => {
    assert.equal((await request('/api/studio/dispatch', { method: 'POST' })).status, 405);
    const bad = await request('/api/studio/dispatch');
    assert.equal(bad.status, 503);
    assert.equal(JSON.parse(bad.body).code, 'invalid_schema');
  });
});

test('a dispatch read that outlives its budget ends as a timeout, not a hang', async () => {
  const getDispatch = Object.assign(() => new Promise((resolve) => setTimeout(() => resolve(SNAPSHOT), 2000)), { status: async () => ({ status: 'unread' }) });
  await runServer({ getDispatch, dispatchTimeoutMs: 60 }, async (request) => {
    const started = Date.now();
    const response = await request('/api/studio/dispatch');
    assert.equal(response.status, 503);
    assert.equal(JSON.parse(response.body).code, 'upstream_timeout');
    assert.ok(Date.now() - started < 1500);
  });
});

test('the existing live snapshot stays independent from the dispatch source', async () => {
  const getSnapshot = () => ({ version: 1, status: 'ok', works: [], observed_at: '2026-11-17T03:00:00.000Z' });
  const getDispatch = Object.assign(async () => { throw new StudioReadError('upstream_network'); }, { status: async () => ({ status: 'unread' }) });
  await runServer({ getSnapshot, getDispatch }, async (request) => {
    const live = await request('/api/studio/live');
    assert.equal(live.status, 200);
    assert.equal((await request('/api/studio/dispatch')).status, 503);
    assert.equal((await request('/api/studio/live')).status, 200);
  });
});
