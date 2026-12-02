'use strict';

// Windows keeps its existing current-account DPAPI protection. macOS and Linux
// have no DPAPI equivalent in the standard library, so the same BYOK document
// is protected with AES-256-GCM and a per-user key file that stays mode 0600.
//
// This is file protection, not a hardware keystore: a process running as the
// same user can still read the key file and decrypt the document. It does keep
// the API key out of the config document itself, out of logs and out of Git.

const crypto = require('node:crypto');
const fsp = require('node:fs/promises');
const path = require('node:path');

const KEY_BYTES = 32;
const IV_BYTES = 12;
const TAG_BYTES = 16;
const PREFIX = Buffer.from('v1', 'ascii');
const MIN_CIPHERTEXT = PREFIX.length + IV_BYTES + TAG_BYTES;

function defaultDataDir({ platform = process.platform, env = process.env } = {}) {
  if (platform === 'win32') {
    if (!env.LOCALAPPDATA) throw new Error('byok_storage_unavailable');
    return path.join(env.LOCALAPPDATA, 'DigitalStudioReadOnly');
  }
  const base = env.XDG_DATA_HOME || (env.HOME ? path.join(env.HOME, '.local', 'share') : '');
  if (!base) throw new Error('byok_storage_unavailable');
  return path.join(base, 'digital-studio');
}

async function readOrCreateKey(keyFile) {
  try {
    const existing = await fsp.readFile(keyFile);
    if (existing.length !== KEY_BYTES) throw new Error('byok_key_invalid');
    return existing;
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
  await fsp.mkdir(path.dirname(keyFile), { recursive: true, mode: 0o700 });
  const created = crypto.randomBytes(KEY_BYTES);
  try {
    await fsp.writeFile(keyFile, created, { flag: 'wx', mode: 0o600 });
    return created;
  } catch (error) {
    // Another process created the key between our read and write.
    if (error.code !== 'EEXIST') throw error;
    const existing = await fsp.readFile(keyFile);
    if (existing.length !== KEY_BYTES) throw new Error('byok_key_invalid');
    return existing;
  }
}

function createAesFileCipher({ keyFile } = {}) {
  if (!keyFile) throw new Error('byok_key_path_required');
  let cached = null;
  async function key() {
    if (!cached) cached = await readOrCreateKey(keyFile);
    return cached;
  }
  return {
    async encrypt(bytes) {
      const iv = crypto.randomBytes(IV_BYTES);
      const cipher = crypto.createCipheriv('aes-256-gcm', await key(), iv);
      const body = Buffer.concat([cipher.update(bytes), cipher.final()]);
      return Buffer.concat([PREFIX, iv, cipher.getAuthTag(), body]);
    },
    async decrypt(bytes) {
      if (!Buffer.isBuffer(bytes) || bytes.length < MIN_CIPHERTEXT || !bytes.subarray(0, PREFIX.length).equals(PREFIX)) {
        throw new Error('byok_ciphertext_invalid');
      }
      const iv = bytes.subarray(PREFIX.length, PREFIX.length + IV_BYTES);
      const tag = bytes.subarray(PREFIX.length + IV_BYTES, MIN_CIPHERTEXT);
      const decipher = crypto.createDecipheriv('aes-256-gcm', await key(), iv);
      decipher.setAuthTag(tag);
      return Buffer.concat([decipher.update(bytes.subarray(MIN_CIPHERTEXT)), decipher.final()]);
    },
  };
}

function createPlatformStorage({ platform = process.platform, env = process.env, dir } = {}) {
  const dataDir = dir || defaultDataDir({ platform, env });
  const file = path.join(dataDir, 'fann-byok.json');
  if (platform === 'win32') {
    const dpapi = (bytes, mode) => require('./安全保存并启动.cjs').dpapi(bytes, mode);
    return {
      file,
      storage: 'dpapi',
      encrypt: (bytes) => dpapi(bytes, 'encrypt'),
      decrypt: (bytes) => dpapi(bytes, 'decrypt'),
    };
  }
  const cipher = createAesFileCipher({ keyFile: path.join(dataDir, 'byok.key') });
  return { file, storage: 'aes-256-gcm-file', encrypt: cipher.encrypt, decrypt: cipher.decrypt };
}

module.exports = { createAesFileCipher, createPlatformStorage, defaultDataDir, KEY_BYTES };
