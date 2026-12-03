'use strict';

// Voice is API-only now: synthesis runs through the Volcengine helper. These
// checks cover text preparation, the helper contract, caching and the endpoint.

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { Writable } = require('node:stream');
const { createTts, cleanText, MAX_TEXT } = require('../studio-tts.cjs');
const { createStudioServer, renderDazaEntry } = require('../studio-server.cjs');

const WAV = Buffer.concat([Buffer.from('RIFF\x24\x00\x00\x00WAVEfmt '), Buffer.alloc(28)]);

function fakeSpawn({ fail = false, hang = false, write = true } = {}) {
  const calls = [];
  const fn = (command, args) => {
    const child = new EventEmitter();
    child.stdout = new EventEmitter();
    child.stderr = new EventEmitter();
    child.kill = () => {};
    child.stdin = new Writable({
      write(chunk, _enc, done) {
        const payload = JSON.parse(String(chunk));
        calls.push({ command, args, payload });
        done();
      },
      final(done) {
        setTimeout(() => {
          if (hang) return;
          if (fail) {
            child.stdout.emit('data', Buffer.from(JSON.stringify({ ok: false, code: 'tts_provider_error', message: 'nope' }) + '\n'));
            child.emit('close', 0);
          } else {
            if (write) fs.writeFileSync(calls[calls.length - 1].payload.output, WAV);
            child.stdout.emit('data', Buffer.from(JSON.stringify({ ok: true, bytes: WAV.length }) + '\n'));
            child.emit('close', 0);
          }
          done();
        }, 5);
      },
    });
    return child;
  };
  fn.calls = calls;
  return fn;
}

const voiceConfig = () => Promise.resolve({ api_key: 'key-1', app_id: '', voice: 'zh_female_xiaohe_uranus_bigtts', model: '1.2.6.1' });

test('answer text is cleaned for speech without losing meaning', () => {
  const spoken = cleanText('# 标题\n\n- 第一条：`code` 已上线\n- 详见 https://example.com/x\n\n**重点** 完成。');
  assert.ok(!spoken.includes('`'));
  assert.ok(!spoken.includes('http'));
  assert.match(spoken, /第一条/);
  assert.match(spoken, /完成/);
});

test('long answers are cut at a sentence boundary under the limit', () => {
  const spoken = cleanText('这是一句完整的话。'.repeat(80));
  assert.ok(spoken.length <= MAX_TEXT);
  assert.ok(spoken.endsWith('。'));
});

test('without an API key the voice reports itself unavailable', async () => {
  const tts = createTts({ configProvider: async () => null });
  assert.equal(await tts.available(), false);
  await assert.rejects(() => tts.synthesize('你好'), /tts_unavailable/);
  assert.equal(await tts.synthesize(''), null);
});

test('synthesis sends the text to the API helper and caches the result', async () => {
  const spawnImpl = fakeSpawn();
  const tts = createTts({ configProvider: voiceConfig, spawnImpl });
  assert.equal(await tts.available(), true);
  const first = await tts.synthesize('今天有三条任务等待处理。');
  assert.equal(first.subarray(0, 4).toString(), 'RIFF');
  const second = await tts.synthesize('今天有三条任务等待处理。');
  assert.equal(second, first);
  assert.equal(spawnImpl.calls.length, 1);
  assert.equal(spawnImpl.calls[0].payload.api_key, 'key-1');
  assert.equal(spawnImpl.calls[0].payload.voice, 'zh_female_xiaohe_uranus_bigtts');
});

test('a stuck or failed synthesis is reported', async () => {
  const slow = createTts({ configProvider: voiceConfig, spawnImpl: fakeSpawn({ hang: true }), timeoutMs: 60 });
  await assert.rejects(() => slow.synthesize('慢'), /tts_timeout/);
  const broken = createTts({ configProvider: voiceConfig, spawnImpl: fakeSpawn({ fail: true }) });
  await assert.rejects(() => broken.synthesize('失败'), /tts_provider_error|tts_failed/);
});

test('the entry advertises the API voice only when it is usable', () => {
  const template = '<html lang="zh-CN"><head><script src="./live-mode.js"></script></head><body></body></html>';
  assert.match(renderDazaEntry(template, { tts: 'volc' }), /<meta name="studio-tts" content="volc">/);
  assert.equal(renderDazaEntry(template, { tts: '' }).includes('studio-tts'), false);
});

test('the TTS endpoint serves audio and the test endpoint reports the provider', async (t) => {
  const tts = { available: async () => true, voice: 'volc', contentType: 'audio/wav', synthesize: async (text) => (text ? WAV : null) };
  const ttsSettings = {
    status: async () => ({ dialog_configured: true }),
    secret: async () => null,
    dialogSecret: async () => ({ api_key: 'k', voice: 'v' }),
    save: async (value) => value,
  };
  const server = createStudioServer({ tts, ttsSettings });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const base = 'http://127.0.0.1:' + server.address().port;

  const ok = await fetch(base + '/api/studio/tts', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text: '你好' }) });
  assert.equal(ok.status, 200);
  assert.equal(ok.headers.get('content-type'), 'audio/wav');

  const tested = await (await fetch(base + '/api/studio/tts/test', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' })).json();
  assert.equal(tested.ok, true);
  assert.equal(tested.provider, 'volc');
});
