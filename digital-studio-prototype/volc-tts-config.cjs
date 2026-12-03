'use strict';

// Volcengine voice settings: the one-shot TTS voice and the Seeduplex realtime
// dialog voice. Secrets (Access Token, API key) are stored encrypted with the
// platform cipher (DPAPI on Windows, AES-256-GCM elsewhere); the public status
// only reports whether they are present.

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
  dialog_enabled: false,
  dialog_app_id: '',
  dialog_resource_id: 'volc.speech.dialog',
  dialog_voice: 'zh_female_vv_jupiter_bigtts',
  dialog_model: '1.2.6.1',
});

const ID = /^[A-Za-z0-9_.:-]{1,160}$/;

function normalize(value) {
  const source = value && typeof value === 'object' ? value : {};
  const appId = String(source.app_id || '').trim();
  const resourceId = String(source.resource_id || DEFAULTS.resource_id).trim();
  const voice = String(source.voice || DEFAULTS.voice).trim();
  const model = String(source.model || DEFAULTS.model).trim();
  const dialogAppId = String(source.dialog_app_id || '').trim();
  const dialogResourceId = String(source.dialog_resource_id || DEFAULTS.dialog_resource_id).trim();
  const dialogVoice = String(source.dialog_voice || DEFAULTS.dialog_voice).trim();
  const dialogModel = String(source.dialog_model || DEFAULTS.dialog_model).trim();
  if (appId && !ID.test(appId)) throw Object.assign(new Error('tts_invalid_app_id'), { code: 'tts_invalid_app_id' });
  if (!ID.test(resourceId)) throw Object.assign(new Error('tts_invalid_resource_id'), { code: 'tts_invalid_resource_id' });
  if (!ID.test(voice)) throw Object.assign(new Error('tts_invalid_voice'), { code: 'tts_invalid_voice' });
  if (model && !ID.test(model)) throw Object.assign(new Error('tts_invalid_model'), { code: 'tts_invalid_model' });
  if (dialogAppId && !ID.test(dialogAppId)) throw Object.assign(new Error('tts_invalid_app_id'), { code: 'tts_invalid_app_id' });
  if (!ID.test(dialogResourceId)) throw Object.assign(new Error('tts_invalid_resource_id'), { code: 'tts_invalid_resource_id' });
  if (!ID.test(dialogVoice)) throw Object.assign(new Error('tts_invalid_voice'), { code: 'tts_invalid_voice' });
  if (dialogModel && !ID.test(dialogModel)) throw Object.assign(new Error('tts_invalid_model'), { code: 'tts_invalid_model' });
  return {
    enabled: source.enabled === true,
    app_id: appId,
    resource_id: resourceId,
    voice,
    model,
    dialog_enabled: source.dialog_enabled === true,
    dialog_app_id: dialogAppId,
    dialog_resource_id: dialogResourceId,
    dialog_voice: dialogVoice,
    dialog_model: dialogModel,
  };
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
      if (stat.size > 32768) throw Object.assign(new Error('tts_config_unavailable'), { code: 'tts_config_unavailable' });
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
    const hasKey = typeof stored?.encrypted_dialog_key === 'string' && stored.encrypted_dialog_key.length > 0;
    return {
      ...base,
      has_token: hasToken,
      has_dialog_key: hasKey,
      configured: base.enabled === true && Boolean(base.app_id) && hasToken,
      dialog_configured: base.dialog_enabled === true && Boolean(base.dialog_app_id) && hasKey,
    };
  }

  async function write(stored) {
    const targetFile = target();
    await fs.mkdir(path.dirname(targetFile), { recursive: true });
    const tmp = targetFile + '.' + crypto.randomUUID() + '.tmp';
    try {
      await fs.writeFile(tmp, JSON.stringify(stored), { encoding: 'utf8', flag: 'wx', mode: 0o600 });
      await fs.rename(tmp, targetFile);
    } finally {
      await fs.unlink(tmp).catch(() => {});
    }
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
    async dialogSecret() {
      const stored = await read();
      const base = normalize(stored);
      if (!stored.encrypted_dialog_key) return null;
      let key = '';
      try {
        key = (await dec(Buffer.from(stored.encrypted_dialog_key, 'base64'))).toString('utf8');
      } catch {
        throw Object.assign(new Error('tts_key_unavailable'), { code: 'tts_key_unavailable' });
      }
      if (!key) return null;
      return {
        app_id: base.dialog_app_id || base.app_id,
        api_key: key,
        resource_id: base.dialog_resource_id,
        voice: base.dialog_voice,
        model: base.dialog_model,
      };
    },
    async save(value) {
      const previous = await read();
      const next = normalize({ ...previous, ...value });
      if (value?.clear_token === true) next.enabled = false;
      if (value?.clear_dialog_key === true) next.dialog_enabled = false;

      let token = previous.encrypted_token;
      if (typeof value?.access_token === 'string' && value.access_token.trim()) {
        const raw = value.access_token.trim();
        if (raw.length > 4096 || /[\r\n\0]/.test(raw)) throw Object.assign(new Error('tts_invalid_token'), { code: 'tts_invalid_token' });
        token = (await enc(Buffer.from(raw, 'utf8'))).toString('base64');
      } else if (value?.clear_token === true) {
        token = undefined;
      }

      let dialogKey = previous.encrypted_dialog_key;
      if (typeof value?.dialog_api_key === 'string' && value.dialog_api_key.trim()) {
        const raw = value.dialog_api_key.trim();
        if (raw.length > 4096 || /[\r\n\0]/.test(raw)) throw Object.assign(new Error('tts_invalid_token'), { code: 'tts_invalid_token' });
        dialogKey = (await enc(Buffer.from(raw, 'utf8'))).toString('base64');
      } else if (value?.clear_dialog_key === true) {
        dialogKey = undefined;
      }

      if (next.enabled && (!next.app_id || !token)) {
        throw Object.assign(new Error('tts_config_incomplete'), { code: 'tts_config_incomplete' });
      }
      if (next.dialog_enabled && (!(next.dialog_app_id || next.app_id) || !dialogKey)) {
        throw Object.assign(new Error('tts_config_incomplete'), { code: 'tts_config_incomplete' });
      }

      const stored = {
        version: 1,
        ...next,
        ...(token ? { encrypted_token: token } : {}),
        ...(dialogKey ? { encrypted_dialog_key: dialogKey } : {}),
      };
      await write(stored);
      return publicValue(stored);
    },
  };
}

module.exports = { createTtsConfigStore, normalize, DEFAULTS };
