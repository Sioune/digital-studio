'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { PassThrough } = require('node:stream');
const { readHidden, readValidToken } = require('../启动工作室只读.cjs');

function terminal() {
  const input = new PassThrough();
  input.isTTY = true;
  input.isRaw = false;
  input.setRawMode = value => { input.isRaw = value; };
  let output = '';
  return { input, out: { write: s => { output += s; } }, output: () => output };
}

test('hidden input accepts pasted token and backspace without echo and restores terminal mode', async () => {
  const t = terminal();
  const result = readHidden(t.input, t.out);
  t.input.write('sr_syntheticX\x7ftoken\r');
  assert.equal(await result, 'sr_synthetictoken');
  assert.equal(t.input.isRaw, false);
  assert.ok(!t.output().includes('synthetic'));
});

test('cancellation restores terminal mode; piped input is rejected', async () => {
  const t = terminal();
  const result = readHidden(t.input, t.out);
  t.input.write('sr_fake\x03');
  await assert.rejects(result, /已取消/);
  assert.equal(t.input.isRaw, false);
  assert.ok(!t.output().includes('fake'));
  t.input.isTTY = false;
  await assert.rejects(readHidden(t.input, t.out), /交互式终端/);
});

test('bracketed paste sequences split across chunks do not contaminate input', async () => {
  const t=terminal(); const result=readHidden(t.input,t.out);
  for (const chunk of ['\x1b','[20','0~','sr_abcdefghijklmnop','\x1b[','201','~','\r']) t.input.write(chunk);
  assert.equal(await result,'sr_abcdefghijklmnop');
  assert.ok(!t.output().includes('abcdefghijklmnop'));
});

test('empty and malformed input can be retried without echoing secrets', async () => {
  const t=terminal(); const result=readValidToken(t.input,t.out);
  t.input.write('\r'); await new Promise(resolve=>setImmediate(resolve));
  t.input.write('invalid\r'); await new Promise(resolve=>setImmediate(resolve));
  t.input.write('sr_abcdefghijklmnop\r');
  assert.equal(await result,'sr_abcdefghijklmnop');
  assert.match(t.output(),/没有读取到令牌/);
  assert.match(t.output(),/令牌格式不正确/);
  assert.ok(!t.output().includes('abcdefghijklmnop'));
  assert.ok(!t.output().includes('invalid'));
});
