'use strict';

// Fann's spoken answers: the local neural voice replaces the old SAPI set.
// These checks cover text preparation, the process contract, caching and the
// HTTP surface, without needing the real voice model on the build machine.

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

function fakeSpawn({ fail = false, hang = false } = {}) {
  const calls = [];
  const fn = (bin, args) => {
    calls.push({ bin, args });
    const output = args[args.indexOf('--output_file') + 1];
    const child = new EventEmitter();
    child.stderr = new EventEmitter();
    child.stdin = new Writable({ write(_c, _e, cb) { cb(); } });
    child.kill = () => {};
    if (!hang) {
      setTimeout(() => {
        if (fail) return child.emit('close', 1);
        fs.writeFileSync(output, WAV);
        child.emit('close', 0);
      }, 5);
    }
    return child;
  };
  fn.calls = calls;
  return fn;
}

test('answer text is cleaned for speech without losing meaning', () => {
  const raw = '# 标题\n\n- 第一条：`code` 已上线\n- 详见 https://example.com/x\n\n**重点** 完成。';
  const spoken = cleanText(raw);
  assert.ok(!spoken.includes('`'));
  assert.ok(!spoken.includes('http'));
  assert.ok(!spoken.includes('#'));
  assert.ok(!spoken.includes('*'));
  assert.match(spoken, /第一条/);
  assert.match(spoken, /完成/);
});

test('long answers are cut at a sentence boundary under the limit', () => {
  const long = '这是一句完整的话。'.repeat(80);
  const spoken = cleanText(long);
  assert.ok(spoken.length <= MAX_TEXT);
  assert.ok(spoken.endsWith('。'), 'cut should land on a sentence end');
});

test('empty or decoration-only text produces no speech', () => {
  assert.equal(cleanText(''), '');
  assert.equal(cleanText('```js\nconsole.log(1)\n```'), '');
  assert.equal(cleanText('   \n\t '), '');
});

test('an unavailable voice reports itself instead of failing late', async () => {
  const tts = createTts({ provider: 'piper', bin: path.join(os.tmpdir(), 'no-such-piper'), model: path.join(os.tmpdir(), 'no-such.onnx') });
  assert.equal(await tts.available(), false);
  await assert.rejects(() => tts.synthesize('你好'), /tts_unavailable/);
  assert.equal(await tts.synthesize(''), null);
});

test('synthesis returns audio and reuses the cache for the same answer', async (t) => {
  const dir = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'tts-'));
  t.after(() => fs.promises.rm(dir, { recursive: true, force: true }));
  const bin = path.join(dir, 'piper');
  const model = path.join(dir, 'voice.onnx');
  fs.writeFileSync(bin, '');
  fs.writeFileSync(model, '');
  const spawnImpl = fakeSpawn();
  const tts = createTts({ provider: 'piper', bin, model, spawnImpl });
  assert.equal(await tts.available(), true);
  const first = await tts.synthesize('今天有三条任务等待处理。');
  assert.ok(Buffer.isBuffer(first));
  assert.equal(first.subarray(0, 4).toString(), 'RIFF');
  const second = await tts.synthesize('今天有三条任务等待处理。');
  assert.equal(second, first);
  assert.equal(spawnImpl.calls.length, 1, 'the same answer should not be synthesised twice');
  assert.deepEqual(spawnImpl.calls[0].args.slice(0, 2), ['--model', model]);
});

test('a stuck synthesis times out and a process failure is reported', async (t) => {
  const dir = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'tts-'));
  t.after(() => fs.promises.rm(dir, { recursive: true, force: true }));
  const bin = path.join(dir, 'piper');
  const model = path.join(dir, 'voice.onnx');
  fs.writeFileSync(bin, '');
  fs.writeFileSync(model, '');
  const slow = createTts({ provider: 'piper', bin, model, spawnImpl: fakeSpawn({ hang: true }), timeoutMs: 60 });
  await assert.rejects(() => slow.synthesize('慢'), /tts_timeout/);
  const broken = createTts({ provider: 'piper', bin, model, spawnImpl: fakeSpawn({ fail: true }) });
  await assert.rejects(() => broken.synthesize('失败'), /tts_failed/);
});

test('the edge voice wins by default and returns mp3', async (t) => {
  const dir = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'tts-edge-'));
  t.after(() => fs.promises.rm(dir, { recursive: true, force: true }));
  const calls = [];
  const spawnImpl = (command, args) => {
    calls.push({ command, args });
    const child = new EventEmitter();
    child.stderr = new EventEmitter();
    child.kill = () => {};
    setTimeout(() => {
      const at = args.indexOf('--write-media');
      if (at >= 0) fs.writeFileSync(args[at + 1], Buffer.from([0xff, 0xf3, 0x64, 0x00, 0x01]));
      child.emit('close', 0);
    }, 5);
    return child;
  };
  const tts = createTts({
    provider: 'auto',
    edge: { python: 'python3', voice: 'zh-CN-XiaoxiaoNeural', spawnImpl, probe: false },
    piper: { bin: path.join(dir, 'piper'), model: path.join(dir, 'voice.onnx'), enabled: true, spawnImpl },
  });
  const audio = await tts.synthesize('你好，我是 Fann。');
  assert.ok(Buffer.isBuffer(audio));
  assert.equal(audio[0], 0xff, 'mp3 frame sync');
  assert.equal(tts.provider, 'edge');
  assert.equal(tts.voice, 'zh-CN-XiaoxiaoNeural');
  assert.equal(tts.contentType, 'audio/mpeg');
  const call = calls.find((entry) => entry.args.includes('edge_tts'));
  assert.ok(call, 'edge-tts should be invoked');
  assert.equal(call.command, 'python3');
  assert.ok(call.args.includes('zh-CN-XiaoxiaoNeural'));
  assert.ok(call.args.includes('--file'), 'text is passed through a file to keep quoting safe');
});

test('piper stays available when the edge service cannot be reached', async (t) => {
  const dir = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'tts-fallback-'));
  t.after(() => fs.promises.rm(dir, { recursive: true, force: true }));
  const bin = path.join(dir, 'piper');
  const model = path.join(dir, 'voice.onnx');
  fs.writeFileSync(bin, '');
  fs.writeFileSync(model, '');
  const failing = () => {
    const child = new EventEmitter();
    child.stderr = new EventEmitter();
    child.kill = () => {};
    setTimeout(() => child.emit('close', 1), 5);
    return child;
  };
  const piperSpawn = fakeSpawn();
  const tts = createTts({
    provider: 'auto',
    edge: { python: 'python3', spawnImpl: failing, probe: false },
    piper: { bin, model, spawnImpl: piperSpawn },
  });
  const audio = await tts.synthesize('兜底音色');
  assert.equal(audio.subarray(0, 4).toString(), 'RIFF');
  assert.equal(tts.provider, 'piper');
  assert.equal(tts.contentType, 'audio/wav');
});

test('the entry advertises the server voice only when it is usable', () => {
  const template = '<html lang="zh-CN"><head><script src="./live-mode.js"></script></head><body></body></html>';
  const withVoice = renderDazaEntry(template, { tts: 'zh_CN-huayan-medium' });
  assert.match(withVoice, /<meta name="studio-tts" content="zh_CN-huayan-medium">/);
  const without = renderDazaEntry(template, { tts: '' });
  assert.equal(without.includes('studio-tts'), false);
  const injected = renderDazaEntry(template, { tts: '"><script>alert(1)</script>' });
  assert.equal(injected.includes('studio-tts'), false, 'only a voice id may be injected');
});

test('the TTS endpoint serves WAV audio and refuses unusable input', async (t) => {
  const tts = { available: () => true, voice: 'zh_CN-huayan-medium', synthesize: async (text) => (text ? WAV : null) };
  const server = createStudioServer({ tts });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const base = 'http://127.0.0.1:' + server.address().port;
  const post = (body, type = 'application/json') => fetch(base + '/api/studio/tts', { method: 'POST', headers: { 'Content-Type': type }, body: JSON.stringify(body) });

  const ok = await post({ text: '你好' });
  assert.equal(ok.status, 200);
  assert.equal(ok.headers.get('content-type'), 'audio/wav');
  assert.equal(Buffer.from(await ok.arrayBuffer()).subarray(0, 4).toString(), 'RIFF');

  assert.equal((await post({ text: '' })).status, 400);
  assert.equal((await post({ text: '你好' }, 'text/plain')).status, 415);
  assert.equal((await fetch(base + '/api/studio/tts')).status, 405);
});

test('without a voice the endpoint says so instead of failing silently', async (t) => {
  const server = createStudioServer({ tts: { available: () => false, synthesize: async () => null } });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const res = await fetch('http://127.0.0.1:' + server.address().port + '/api/studio/tts', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text: '你好' }),
  });
  assert.equal(res.status, 503);
  assert.equal((await res.json()).code, 'tts_unavailable');
});
