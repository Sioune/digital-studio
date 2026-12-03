'use strict';

// The read-only workflow sources moved off Replit. The contract stayed the
// same, so only the origin is configurable: STUDIO_READ_BASE. These checks pin
// the default, the validation, and the URL the reader actually builds.

const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { DEFAULT_ORIGIN, resolveOrigin } = require('../studio-source.cjs');

test('the default origin stays the historical Replit host', () => {
  assert.equal(DEFAULT_ORIGIN, 'https://topicv.replit.app');
  assert.equal(resolveOrigin(undefined), DEFAULT_ORIGIN);
  assert.equal(resolveOrigin(''), DEFAULT_ORIGIN);
  assert.equal(resolveOrigin('   '), DEFAULT_ORIGIN);
});

test('a self-hosted https origin is accepted and normalized to an origin', () => {
  assert.equal(resolveOrigin('https://topicv.siounexzhao.com'), 'https://topicv.siounexzhao.com');
  assert.equal(resolveOrigin('https://topicv.siounexzhao.com/'), 'https://topicv.siounexzhao.com');
  assert.equal(resolveOrigin('  https://topicv.siounexzhao.com  '), 'https://topicv.siounexzhao.com');
  assert.equal(resolveOrigin('http://127.0.0.1:18810'), 'http://127.0.0.1:18810');
  assert.equal(resolveOrigin('http://localhost:9000/'), 'http://localhost:9000');
});

test('a path, query, credentials, plain http or a bad URL is rejected', () => {
  for (const value of [
    'https://topicv.siounexzhao.com/api',
    'https://topicv.siounexzhao.com/?x=1',
    'https://topicv.siounexzhao.com/#x',
    'https://user:pass@topicv.siounexzhao.com',
    'http://topicv.siounexzhao.com',
    'topicv.siounexzhao.com',
    'not a url',
  ]) {
    assert.throws(() => resolveOrigin(value), /invalid_studio_read_base/, value);
  }
});

test('the reader sends its snapshot request to the configured base', () => {
  const fixture = path.join(__dirname, 'fixtures', 'print-read-url.cjs');
  const output = execFileSync(process.execPath, [fixture], {
    encoding: 'utf8',
    timeout: 20000,
    env: { ...process.env, STUDIO_READ_BASE: 'http://127.0.0.1:59999' },
  });
  const url = output.split(/\r?\n/).map((line) => line.trim()).find((line) => line.startsWith('http'));
  assert.ok(url, 'fixture printed no upstream URL: ' + output.slice(0, 200));
  const parsed = new URL(url);
  assert.equal(parsed.origin, 'http://127.0.0.1:59999');
  assert.match(parsed.pathname, /^\/api\/v1\/studio-read\//);
});

test('without the override the reader keeps the default host', () => {
  const fixture = path.join(__dirname, 'fixtures', 'print-read-url.cjs');
  const env = { ...process.env };
  delete env.STUDIO_READ_BASE;
  const output = execFileSync(process.execPath, [fixture], { encoding: 'utf8', timeout: 20000, env });
  const url = output.split(/\r?\n/).map((line) => line.trim()).find((line) => line.startsWith('http'));
  assert.ok(url, 'fixture printed no upstream URL');
  assert.equal(new URL(url).origin, 'https://topicv.replit.app');
});
