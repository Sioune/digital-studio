'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { TOOLS, runTool, collectCalls } = require('../studio-voice-tools.cjs');

const snapshot = {
  works: [
    { id: 'w1', title: 'DeepSeek 灰度测试', updated_at: '2026-12-02T10:00:00.000Z', stages: { publish: { state: 'done', updated_at: '2026-12-02T10:00:00.000Z' }, production: { state: 'done', updated_at: '2026-12-02T09:00:00.000Z' } } },
    { id: 'w2', title: 'MAGI-2 视频模型', updated_at: '2026-12-01T10:00:00.000Z', stages: { publish: { state: 'done', updated_at: '2026-12-01T10:00:00.000Z' } } },
  ],
  topics: [{ id: 't1', title: 'DeepSeek 招聘具身智能人才', collected_at: '2026-12-02T08:00:00.000Z' }],
  production: [],
};

test('the tool schemas are flat, as the duplex session expects', () => {
  for (const tool of TOOLS) {
    assert.equal(tool.type, 'function');
    assert.equal(typeof tool.name, 'string');
    assert.equal(tool.function, undefined, 'name must not be nested under function');
    assert.equal(tool.parameters.type, 'object');
  }
});

test('function call items are read from the service event', () => {
  const calls = collectCalls({ type: 'response.function_call_arguments.done', items: [{ call_id: 'call_1', name: 'studio_find', arguments: '{"query":"DeepSeek"}' }] });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].callId, 'call_1');
  assert.deepEqual(calls[0].args, { query: 'DeepSeek' });
  assert.deepEqual(collectCalls({ items: [] }), []);
});

test('search returns matching works and topics', () => {
  const output = runTool('studio_find', { query: 'DeepSeek' }, snapshot, { now: Date.now() });
  assert.match(output, /DeepSeek 灰度测试/);
  assert.match(output, /招聘具身智能人才/);
  assert.match(output, /找到 3 条|找到 2 条/);
});

test('listing a stage only includes works that reached it', () => {
  const output = runTool('studio_list_works', { stage: 'publish', limit: 5 }, snapshot, { now: Date.now() });
  assert.match(output, /发布最近 2 条/);
  const empty = runTool('studio_list_works', { stage: 'archive' }, snapshot, { now: Date.now() });
  assert.match(empty, /没有可列出的记录/);
});

test('unknown tools and broken arguments stay safe', () => {
  assert.match(runTool('nope', {}, snapshot, { now: Date.now() }), /没有这个工具/);
  const calls = collectCalls({ items: [{ call_id: 'c1', name: 'studio_find', arguments: 'not json' }] });
  assert.deepEqual(calls[0].args, {});
});
