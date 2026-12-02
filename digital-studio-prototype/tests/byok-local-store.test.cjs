'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { createAesFileCipher, createPlatformStorage, defaultDataDir } = require('../byok-local-store.cjs');
const { createByokStore } = require('../assistant-byok-config.cjs');

async function tempDir(t) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'byok-local-'));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  return dir;
}

test('aes file cipher round-trips and produces a versioned envelope', async (t) => {
  const dir = await tempDir(t);
  const cipher = createAesFileCipher({ keyFile: path.join(dir, 'byok.key') });
  const plain = Buffer.from('sk-test-0123456789abcdef', 'utf8');
  const encrypted = await cipher.encrypt(plain);
  assert.equal(encrypted.subarray(0, 2).toString('ascii'), 'v1');
  assert.notEqual(encrypted.toString('base64'), plain.toString('base64'));
  assert.equal((await cipher.decrypt(encrypted)).toString('utf8'), plain.toString('utf8'));
  const key = await fs.readFile(path.join(dir, 'byok.key'));
  assert.equal(key.length, 32);
  if (process.platform !== 'win32') {
    const mode = (await fs.stat(path.join(dir, 'byok.key'))).mode & 0o777;
    assert.equal(mode, 0o600, 'key file must stay private to the user');
  }
});

test('a second cipher instance reuses the stored key while a different key cannot decrypt', async (t) => {
  const dir = await tempDir(t);
  const keyFile = path.join(dir, 'byok.key');
  const encrypted = await createAesFileCipher({ keyFile }).encrypt(Buffer.from('reuse-me'));
  const again = createAesFileCipher({ keyFile });
  assert.equal((await again.decrypt(encrypted)).toString('utf8'), 'reuse-me');

  const otherDir = await tempDir(t);
  const other = createAesFileCipher({ keyFile: path.join(otherDir, 'byok.key') });
  await assert.rejects(() => other.decrypt(encrypted));
});

test('tampered, truncated or unversioned ciphertext is rejected', async (t) => {
  const dir = await tempDir(t);
  const cipher = createAesFileCipher({ keyFile: path.join(dir, 'byok.key') });
  const encrypted = Buffer.from(await cipher.encrypt(Buffer.from('secret')));
  const tampered = Buffer.from(encrypted);
  tampered[tampered.length - 1] ^= 0xff;
  await assert.rejects(() => cipher.decrypt(tampered));
  await assert.rejects(() => cipher.decrypt(encrypted.subarray(0, 10)));
  const unversioned = Buffer.from(encrypted);
  unversioned[0] = 0x78;
  await assert.rejects(() => cipher.decrypt(unversioned));
});

test('non-Windows storage lives under the per-user data directory with a separate key file', async (t) => {
  const home = await tempDir(t);
  const storage = createPlatformStorage({ platform: 'linux', env: { HOME: home } });
  assert.equal(storage.storage, 'aes-256-gcm-file');
  assert.equal(storage.file, path.join(home, '.local', 'share', 'digital-studio', 'fann-byok.json'));
  const xdg = await tempDir(t);
  assert.equal(defaultDataDir({ platform: 'darwin', env: { XDG_DATA_HOME: xdg } }), path.join(xdg, 'digital-studio'));
  assert.throws(() => defaultDataDir({ platform: 'linux', env: {} }), /byok_storage_unavailable/);
  assert.equal(createPlatformStorage({ platform: 'win32', env: { LOCALAPPDATA: home } }).storage, 'dpapi');
});

test('the store persists only ciphertext and reloads the key on non-Windows storage', async (t) => {
  const home = await tempDir(t);
  const storage = createPlatformStorage({ platform: 'linux', env: { HOME: home } });
  const store = createByokStore({ file: storage.file, encrypt: storage.encrypt, decrypt: storage.decrypt });
  const saved = await store.save({ provider: 'deepseek', model: 'deepseek-chat', api_key: 'sk-live-abcdef0123456789' });
  assert.equal(saved.key_saved, true);
  assert.equal(saved.configured, true);

  const stored = await fs.readFile(storage.file, 'utf8');
  assert.equal(stored.includes('sk-live-abcdef0123456789'), false, 'the API key must not appear in the document');
  const loaded = await store.load();
  assert.equal(loaded.api_key, 'sk-live-abcdef0123456789');

  const reopened = createByokStore({ file: storage.file, encrypt: storage.encrypt, decrypt: storage.decrypt });
  assert.equal((await reopened.load()).api_key, 'sk-live-abcdef0123456789');
});
