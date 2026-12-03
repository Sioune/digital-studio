'use strict';

// Seeduplex voice call: frame helpers, the helper-process contract and the
// settings gate. Socket-level behaviour was verified manually against the
// running server; these checks avoid leaving handles that keep the runner open.

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { Writable } = require('node:stream');
const { acceptKey, encodeFrame } = require('../studio-ws.cjs');
const { createVoiceBridge } = require('../volc-voice.cjs');
const { createTtsConfigStore } = require('../volc-tts-config.cjs');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const cipher = {
  encrypt: async (bytes) => Buffer.from('enc:' + Buffer.from(bytes).toString('base64'), 'utf8'),
  decrypt: async (bytes) => Buffer.from(String(bytes).replace(/^enc:/, ''), 'base64'),
};

test('the websocket handshake key matches RFC 6455', () => {
  assert.equal(acceptKey('dGhlIHNhbXBsZSBub25jZQ=='), 's3pPLMBiTxaQ9kYGzzhZRbK+xOo=');
});

test('text frames are unmasked and length-encoded correctly', () => {
  const short = encodeFrame(0x1, 'hi');
  assert.equal(short[0], 0x81);
  assert.equal(short[1], 2);
  assert.equal(short.subarray(2).toString(), 'hi');

  const medium = encodeFrame(0x1, 'x'.repeat(300));
  assert.equal(medium[0], 0x81);
  assert.equal(medium[1], 126);
  assert.equal(medium.readUInt16BE(2), 300);

  const large = encodeFrame(0x1, 'y'.repeat(70000));
  assert.equal(large[0], 0x81);
  assert.equal(large[1], 127);
  assert.equal(Number(large.readBigUInt64BE(2)), 70000);
});

test('the voice bridge sends the config over stdin and forwards events', async (t) => {
  const lines = [];
  let stdout;
  const spawnImpl = () => {
    const child = new EventEmitter();
    child.stdout = new EventEmitter();
    child.stderr = new EventEmitter();
    child.kill = () => {};
    child.stdin = new Writable({ write(chunk, _enc, done) { lines.push(JSON.parse(String(chunk))); done(); } });
    stdout = child.stdout;
    return child;
  };
  const events = [];
  const bridge = createVoiceBridge({ spawnImpl }).start({
    config: { app_id: 'app-1', api_key: 'key-1', resource_id: 'volc.speech.dialog', voice: 'zh_female_vv_jupiter_bigtts', model: '1.2.6.1' },
    onEvent: (event) => events.push(event),
    onExit: () => events.push({ type: 'bridge.exit' }),
  });
  assert.equal(lines[0].type, 'start');
  assert.equal(lines[0].api_key, 'key-1');
  assert.equal(lines[0].voice, 'zh_female_vv_jupiter_bigtts');

  bridge.send({ type: 'audio', data: 'AAAA' });
  assert.equal(lines[1].type, 'audio');

  stdout.emit('data', Buffer.from(JSON.stringify({ type: 'session.created' }) + '\n'));
  stdout.emit('data', Buffer.from(JSON.stringify({ type: 'response.output_audio.delta', delta: 'xx' }) + '\n'));
  await new Promise((resolve) => setTimeout(resolve, 20));
  assert.equal(events[0].type, 'session.created');
  assert.equal(events[1].type, 'response.output_audio.delta');

  bridge.close();
});

test('dialog credentials are stored encrypted and reported without the key', async (t) => {
  const dir = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'voice-'));
  t.after(() => fs.promises.rm(dir, { recursive: true, force: true }));
  const store = createTtsConfigStore({ file: path.join(dir, 'fann-tts.json'), ...cipher });

  await assert.rejects(
    () => store.save({ dialog_enabled: true, dialog_app_id: '123456' }),
    /tts_config_incomplete/
  );

  const saved = await store.save({ dialog_enabled: true, dialog_app_id: '123456', dialog_api_key: 'volc-api-key' });
  assert.equal(saved.dialog_configured, true);
  assert.equal(saved.has_dialog_key, true);
  assert.equal(JSON.stringify(saved).includes('volc-api-key'), false);

  const secret = await store.dialogSecret();
  assert.equal(secret.api_key, 'volc-api-key');
  assert.equal(secret.app_id, '123456');
  assert.equal(secret.resource_id, 'volc.speech.dialog');

  const cleared = await store.save({ clear_dialog_key: true });
  assert.equal(cleared.dialog_configured, false);
  assert.equal(await store.dialogSecret(), null);
});
