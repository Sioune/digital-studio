'use strict';

// Volcengine (Doubao) realtime TTS settings. The access token is a secret and
// is stored encrypted with the same platform cipher as the model key (DPAPI on
// Windows, AES-256-GCM with a 0600 key file elsewhere). The public status never
// returns the token, only whether one is present.

const crypto = require('node:crypto');
const fs = require('node:fs/promises');
const path = require('node:path');
const { createPlatformStorage } = require('./byok-local-store.cjs');

const DEFAULTS = Object.freeze({
  enabled: false,
  app_id: '',
  resource_id: 'seed-tts-1.0',
  voice: 'zh_female_cancan_mars_bigtts',
  model: 'seed-tts-1.1',
});

const ID = /^[A-Za-z0-9_.:-]{1,120}$/;

function normalize(value) {
  const source = value && typeof value === 'object' ? value : {};
  const appId = String(source.app_id || '').trim();
  const resourceId = String(source.resource_id || DEFAULTS.resource_id).trim();
  const voice = String(source.voice || DEFAULTS.voice).trim();
  const model = String(source.model || DEFAULTS.model).trim();
  if (appId && !ID.test(appId)) throw Object.assign(new Error('tts_invalid_app_id'), { code: 'tts_invalid_app_id' });
  if (!ID.test(resourceId)) throw Object.assign(new Error('tts_invalid_resource_id'), { code: 'tts_invalid_resource_id' });
  if (!ID.test(voice)) throw Object.assign(new Error('tts_invalid_voice'), { code: 'tts_invalid_voice' });
  if (model && !ID.test(model)) throw Object.assign(new Error('tts_invalid_model'), { code: 'tts_invalid_model' });
  return { enabled: source.enabled === true, app_id: appId, resource_id: resourceId, voice, model };
}

function createTtsConfigStore({ file, encrypt, decrypt } = {}) {
  let platform = null;
  const storage = () => platform || (platform = createPlatformStorage());
  const target = () => file || path.join(path.dirname(storage().file), 'fann-tts.json');
  const enc = (bytes) => (encrypt || storage().encrypt)(bytes);
  const dec = (bytes) => (decrypt || storage().decrypt)(bytes);

  async function read() {
    try {
      const stat = await fs.stat(target());
      if (stat.size > 16384) throw Object.assign(new Error('tts_config_unavailable'), { code: 'tts_config_unavailable' });
      return JSON.parse(await fs.readFile(target(), 'utf8'));
    } catch (error) {
      if (error.code === 'ENOENT') return { ...DEFAULTS };
      if (error.code === 'tts_config_unavailable') throw error;
      throw Object.assign(new Error('tts_config_unavailable'), { code: 'tts_config_unavailable' });
    }
  }

  function publicValue(stored) {
    const base = normalize(stored);
    const hasToken = typeof stored?.encrypted_token === 'string' && stored.encrypted_token.length > 0;
    return { ...base, has_token: hasToken, configured: base.enabled === true && Boolean(base.app_id) && hasToken };
  }

  return {
    async status() { return publicValue(await read()); },
    async secret() {
      const stored = await read();
      const base = normalize(stored);
      if (!stored.encrypted_token) return null;
      let token = '';
      try {
        token = (await dec(Buffer.from(stored.encrypted_token, 'base64'))).toString('utf8');
      } catch {
        throw Object.assign(new Error('tts_key_unavailable'), { code: 'tts_key_unavailable' });
      }
      if (!token) return null;
      return { ...base, access_token: token };
    },
    async save(value) {
      const previous = await read();
      const next = normalize({ ...previous, ...value });
      if (value?.clear_token === true) next.enabled = false;
      let encrypted = previous.encrypted_token;
      if (typeof value?.access_token === 'string' && value.access_token.trim()) {
        const token = value.access_token.trim();
        if (token.length > 4096 || /[\r\n\0]/.test(token)) throw Object.assign(new Error('tts_invalid_token'), { code: 'tts_invalid_token' });
        encrypted = (await enc(Buffer.from(token, 'utf8'))).toString('base64');
      } else if (value?.clear_token === true) {
        encrypted = undefined;
      }
      if (next.enabled && (!next.app_id || !encrypted)) {
        throw Object.assign(new Error('tts_config_incomplete'), { code: 'tts_config_incomplete' });
      }
      const stored = { version: 1, ...next, ...(encrypted ? { encrypted_token: encrypted } : {}) };
      const targetFile = target();
      await fs.mkdir(path.dirname(targetFile), { recursive: true });
      const tmp = targetFile + '.' + crypto.randomUUID() + '.tmp';
      try {
        await fs.writeFile(tmp, JSON.stringify(stored), { encoding: 'utf8', flag: 'wx', mode: 0o600 });
        await fs.rename(tmp, targetFile);
      } finally {
        await fs.unlink(tmp).catch(() => {});
      }
      return publicValue(stored);
    },
  };
}

module.exports = { createTtsConfigStore, normalize, DEFAULTS };
