'use strict';

// Volcengine (Doubao) realtime TTS. The WebSocket protocol needs custom
// handshake headers, which Node's global WebSocket cannot send, so the framed
// session runs in a small Python helper that ships with the image. Node owns
// the credentials, the timeout and the file handoff.

const { spawn } = require('node:child_process');
const crypto = require('node:crypto');
const fsp = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');

const DEFAULT_SCRIPT = path.join(__dirname, 'volc_tts.py');
const MAX_AUDIO_BYTES = 8 * 1024 * 1024;

function createVolcVoice({ python = 'python3', script = DEFAULT_SCRIPT, configProvider, timeoutMs = 30000, spawnImpl = spawn } = {}) {
  let voiceName = 'zh_female_cancan_mars_bigtts';

  async function config() {
    if (typeof configProvider !== 'function') return null;
    try {
      const value = await configProvider();
      if (!value || value.enabled !== true || !value.app_id || !value.access_token) return null;
      voiceName = value.voice || voiceName;
      return value;
    } catch {
      return null;
    }
  }

  function run(payload, output) {
    return new Promise((resolve, reject) => {
      let child;
      try {
        child = spawnImpl(python, [script], { stdio: ['pipe', 'pipe', 'pipe'] });
      } catch {
        reject(Object.assign(new Error('tts_unavailable'), { code: 'tts_unavailable' }));
        return;
      }
      let settled = false;
      let stdout = '';
      let stderr = '';
      const fail = (error) => {
        if (settled) return;
        settled = true;
        try { child.kill(); } catch {}
        reject(error);
      };
      const timer = setTimeout(() => fail(Object.assign(new Error('tts_timeout'), { code: 'tts_timeout' })), timeoutMs);
      timer.unref?.();
      child.stdout?.on('data', (chunk) => { if (stdout.length < 8192) stdout += chunk; });
      child.stderr?.on('data', (chunk) => { if (stderr.length < 4000) stderr += chunk; });
      child.on('error', () => { clearTimeout(timer); fail(Object.assign(new Error('tts_unavailable'), { code: 'tts_unavailable' })); });
      child.on('close', async (code) => {
        clearTimeout(timer);
        if (settled) return;
        settled = true;
        let result = null;
        try { result = JSON.parse(stdout.trim().split('\n').pop() || 'null'); } catch {}
        if (!result || result.ok !== true) {
          const code2 = result?.code || 'tts_failed';
          return reject(Object.assign(new Error(code2), { code: code2 === 'tts_auth_failed' ? 'tts_auth_failed' : 'tts_failed', detail: result?.message }));
        }
        if (code !== 0) return reject(Object.assign(new Error('tts_failed'), { code: 'tts_failed' }));
        try {
          const audio = await fsp.readFile(output);
          if (!audio.length || audio.length > MAX_AUDIO_BYTES) return reject(Object.assign(new Error('tts_failed'), { code: 'tts_failed' }));
          resolve(audio);
        } catch {
          reject(Object.assign(new Error('tts_failed'), { code: 'tts_failed' }));
        }
      });
      child.stdin?.on('error', () => {});
      child.stdin?.end(JSON.stringify(payload), 'utf8');
    });
  }

  return {
    name: 'volc',
    get voice() { return voiceName; },
    contentType: 'audio/mpeg',
    async ready() {
      if (!(await config())) return false;
      return true;
    },
    async synthesize(text) {
      const value = await config();
      if (!value) throw Object.assign(new Error('tts_unavailable'), { code: 'tts_unavailable' });
      const output = path.join(os.tmpdir(), 'fann-volc-' + crypto.randomUUID() + '.mp3');
      try {
        return await run({
          app_id: value.app_id,
          access_token: value.access_token,
          resource_id: value.resource_id,
          voice: value.voice,
          model: value.model,
          text,
          output,
        }, output);
      } finally {
        fsp.unlink(output).catch(() => {});
      }
    },
  };
}

module.exports = { createVolcVoice, DEFAULT_SCRIPT };
