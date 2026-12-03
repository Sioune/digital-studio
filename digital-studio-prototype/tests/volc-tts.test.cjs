'use strict';

// Volcengine realtime voice: encrypted settings, the helper-process contract and
// the endpoint surface. The real service needs the user's own credentials, so
// the helper is exercised through an injected spawn.

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { Writable } = require('node:stream');
const { createTtsConfigStore } = require('../volc-tts-config.cjs');
const { createVolcVoice } = require('../volc-tts.cjs');
const { createTts } = require('../studio-tts.cjs');
const { createStudioServer } = require('../studio-server.cjs');

const MP3 = Buffer.from([0xff, 0xf3, 0x64, 0xc4, 0x00, 0x01, 0x02]);

function memoryCipher() {
  return {
    encrypt: async (bytes) => Buffer.from('enc:' + Buffer.from(bytes).toString('base64'), 'utf8'),
    decrypt: async (bytes) => Buffer.from(String(bytes).replace(/^enc:/, ''), 'base64'),
  };
}

async function tempDir(t) {
  const dir = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'volc-'));
  t.after(() => fs.promises.rm(dir, { recursive: true, force: true }));
  return dir;
}

function fakeHelper({ ok = true, code = 'tts_failed', write = true } = {}) {
  const calls = [];
  const spawnImpl = (command, args) => {
    const call = { command, args, payload: null };
    calls.push(call);
    const child = new EventEmitter();
    child.stdout = new EventEmitter();
    child.stderr = new EventEmitter();
    child.kill = () => {};
    child.stdin = new Writable({
      write(chunk, _enc, done) {
        call.payload = JSON.parse(String(chunk));
        done();
      },
      final(done) {
        setTimeout(() => {
          if (ok) {
            if (write) fs.writeFileSync(call.payload.output, MP3);
            child.stdout.emit('data', Buffer.from(JSON.stringify({ ok: true, bytes: MP3.length })));
          } else {
            child.stdout.emit('data', Buffer.from(JSON.stringify({ ok: false, code, message: 'nope' })));
          }
          child.emit('close', 0);
        }, 5);
        done();
      },
    });
    return child;
  };
  spawnImpl.calls = calls;
  return spawnImpl;
}

test('voice settings keep the token encrypted and require it when enabled', async (t) => {
  const dir = await tempDir(t);
  const cipher = memoryCipher();
  const store = createTtsConfigStore({ file: path.join(dir, 'fann-tts.json'), ...cipher });

  const initial = await store.status();
  assert.equal(initial.enabled, false);
  assert.equal(initial.configured, false);
  assert.equal(initial.has_token, false);
  assert.equal(initial.resource_id, 'seed-tts-1.0');

  await assert.rejects(() => store.save({ enabled: true, app_id: '123456' }), /tts_config_incomplete/);

  const saved = await store.save({ enabled: true, app_id: '123456', access_token: 'tok-secret', voice: 'zh_female_cancan_mars_bigtts' });
  assert.equal(saved.configured, true);
  assert.equal(saved.has_token, true);
  assert.equal(JSON.stringify(saved).includes('tok-secret'), false, 'status must never echo the token');

  const onDisk = await fs.promises.readFile(path.join(dir, 'fann-tts.json'), 'utf8');
  assert.equal(onDisk.includes('tok-secret'), false, 'the token must be encrypted on disk');

  const secret = await store.secret();
  assert.equal(secret.access_token, 'tok-secret');
  assert.equal(secret.voice, 'zh_female_cancan_mars_bigtts');

  const cleared = await store.save({ clear_token: true });
  assert.equal(cleared.has_token, false);
  assert.equal(cleared.enabled, false);
  assert.equal(await store.secret(), null);
});

test('the helper receives credentials over stdin and returns mp3', async (t) => {
  const dir = await tempDir(t);
  const spawnImpl = fakeHelper();
  const voice = createVolcVoice({
    spawnImpl,
    configProvider: async () => ({ enabled: true, app_id: 'app-1', access_token: 'tok-1', resource_id: 'seed-tts-1.0', voice: 'zh_female_cancan_mars_bigtts', model: 'seed-tts-1.1' }),
  });
  assert.equal(await voice.ready(), true);
  const audio = await voice.synthesize('你好，我是 Fann。');
  assert.equal(audio.subarray(0, 2).toString('hex'), 'fff3');
  assert.equal(voice.contentType, 'audio/mpeg');
  assert.equal(voice.voice, 'zh_female_cancan_mars_bigtts');
  const payload = spawnImpl.calls[0].payload;
  assert.equal(payload.app_id, 'app-1');
  assert.equal(payload.access_token, 'tok-1');
  assert.equal(payload.text, '你好，我是 Fann。');
  assert.ok(payload.output.endsWith('.mp3'));
  assert.deepEqual(spawnImpl.calls[0].args.length, 1, 'credentials travel on stdin, not argv');
});

test('missing settings or an auth failure move to the next voice', async (t) => {
  const dir = await tempDir(t);
  const bin = path.join(dir, 'piper');
  const model = path.join(dir, 'voice.onnx');
  fs.writeFileSync(bin, '');
  fs.writeFileSync(model, '');

  const silent = createVolcVoice({ configProvider: async () => null, spawnImpl: fakeHelper() });
  assert.equal(await silent.ready(), false);

  const piperSpawn = (command, args) => {
    const child = new EventEmitter();
    child.stderr = new EventEmitter();
    child.kill = () => {};
    child.stdin = new Writable({ write(_c, _e, cb) { cb(); } });
    setTimeout(() => {
      const at = args.indexOf('--output_file');
      fs.writeFileSync(args[at + 1], Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(20)]));
      child.emit('close', 0);
    }, 5);
    return child;
  };

  const tts = createTts({
    provider: 'auto',
    volc: createVolcVoice({
      spawnImpl: fakeHelper({ ok: false, code: 'tts_auth_failed' }),
      configProvider: async () => ({ enabled: true, app_id: 'a', access_token: 'b', voice: 'v', resource_id: 'seed-tts-1.0' }),
    }),
    edge: { python: 'python3', spawnImpl: () => { throw new Error('offline'); }, probe: false },
    piper: { bin, model, spawnImpl: piperSpawn },
  });
  const audio = await tts.synthesize('兜底');
  assert.equal(audio.subarray(0, 4).toString(), 'RIFF');
  assert.equal(tts.provider, 'piper');
});

test('the settings and test endpoints expose status without the token', async (t) => {
  const dir = await tempDir(t);
  const cipher = memoryCipher();
  const ttsSettings = createTtsConfigStore({ file: path.join(dir, 'fann-tts.json'), ...cipher });
  const tts = {
    available: async () => true,
    voice: 'zh_female_cancan_mars_bigtts',
    contentType: 'audio/mpeg',
    provider: 'volc',
    synthesize: async () => MP3,
  };
  const volcVoice = { voice: 'zh_female_cancan_mars_bigtts', synthesize: async () => MP3 };
  const server = createStudioServer({ ttsSettings, tts, volcVoice });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const base = 'http://127.0.0.1:' + server.address().port;

  const before = await (await fetch(base + '/api/studio/tts/config')).json();
  assert.equal(before.enabled, false);

  const saved = await (await fetch(base + '/api/studio/tts/config', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ enabled: true, app_id: 'app-9', access_token: 'tok-9', voice: 'zh_female_cancan_mars_bigtts' }),
  })).json();
  assert.equal(saved.configured, true);
  assert.equal(JSON.stringify(saved).includes('tok-9'), false);

  const tested = await (await fetch(base + '/api/studio/tts/test', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' })).json();
  assert.equal(tested.ok, true);
  assert.equal(tested.provider, 'volc');
  assert.equal(tested.bytes, MP3.length);

  const bad = await fetch(base + '/api/studio/tts/config', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ enabled: true, app_id: 'bad id with spaces' }),
  });
  assert.equal(bad.status, 400);
  assert.equal((await bad.json()).code, 'tts_invalid_app_id');
});
