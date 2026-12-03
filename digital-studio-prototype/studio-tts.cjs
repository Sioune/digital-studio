'use strict';

// Fann's voice is the Volcengine Seeduplex API only. One API key covers both
// the live conversation and reading an answer aloud: the reading path sends the
// text into a duplex session and collects the returned PCM.
//
// There is deliberately no browser or local-model fallback: if the API is not
// configured the studio stays silent instead of switching to a robotic voice.

const { spawn } = require('node:child_process');
const crypto = require('node:crypto');
const fsp = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');

const MAX_TEXT = 480;
const MAX_AUDIO_BYTES = 8 * 1024 * 1024;
const DEFAULT_SCRIPT = path.join(__dirname, 'volc_say.py');

function cleanText(value) {
  let text = String(value || '');
  text = text.replace(/\r\n?/g, '\n');
  text = text.replace(/```[\s\S]*?```/g, ' ');
  text = text.replace(/`[^`\n]*`/g, ' ');
  text = text.replace(/https?:\/\/\S+/g, ' ');
  text = text.replace(/^\s{0,3}(?:[-*+]|\d+[.)])\s+/gm, '');
  text = text.replace(/[*_~#>|]/g, ' ');
  text = text.replace(/[ \t\f\v]+/g, ' ');
  text = text.replace(/\s*\n\s*/g, '，');
  text = text.replace(/[，,]{2,}/g, '，');
  text = text.trim().replace(/^[，,。.\s]+/, '');
  if (text.length > MAX_TEXT) {
    text = text.slice(0, MAX_TEXT);
    const stop = Math.max(text.lastIndexOf('。'), text.lastIndexOf('，'), text.lastIndexOf('；'), text.lastIndexOf('!'), text.lastIndexOf('?'));
    if (stop > MAX_TEXT * 0.6) text = text.slice(0, stop + 1);
  }
  return text.trim();
}

function createTts({ configProvider, script = DEFAULT_SCRIPT, python = 'python3', timeoutMs = 30000, spawnImpl = spawn, cacheLimit = 24 } = {}) {
  const cache = new Map();
  let cachedVoice = '';

  async function config() {
    if (typeof configProvider !== 'function') return null;
    try {
      const value = await configProvider();
      if (!value || !value.api_key) return null;
      if (value.voice) cachedVoice = value.voice;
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
      const fail = (error) => {
        if (settled) return;
        settled = true;
        try { child.kill(); } catch {}
        reject(error);
      };
      const timer = setTimeout(() => fail(Object.assign(new Error('tts_timeout'), { code: 'tts_timeout' })), timeoutMs);
      timer.unref?.();
      child.stdout?.on('data', (chunk) => { if (stdout.length < 8192) stdout += chunk; });
      child.stderr?.on('data', () => {});
      child.on('error', () => { clearTimeout(timer); fail(Object.assign(new Error('tts_unavailable'), { code: 'tts_unavailable' })); });
      child.on('close', async (code) => {
        clearTimeout(timer);
        if (settled) return;
        settled = true;
        let result = null;
        try { result = JSON.parse(stdout.trim().split('\n').pop() || 'null'); } catch {}
        if (!result || result.ok !== true) {
          const errorCode = result?.code === 'tts_provider_error' ? 'tts_provider_error' : 'tts_failed';
          return reject(Object.assign(new Error(errorCode), { code: errorCode, detail: result?.message }));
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
    get voice() { return cachedVoice || 'volc'; },
    contentType: 'audio/wav',
    async available() { return Boolean(await config()); },
    async synthesize(value) {
      const text = cleanText(value);
      if (!text) return null;
      const conf = await config();
      if (!conf) throw Object.assign(new Error('tts_unavailable'), { code: 'tts_unavailable' });
      const hit = cache.get(text);
      if (hit) return hit;
      const output = path.join(os.tmpdir(), 'fann-say-' + crypto.randomUUID() + '.wav');
      try {
        const audio = await run({ api_key: conf.api_key, app_id: conf.app_id || '', voice: conf.voice, model: conf.model, text, output }, output);
        cache.set(text, audio);
        if (cache.size > cacheLimit) cache.delete(cache.keys().next().value);
        return audio;
      } finally {
        fsp.unlink(output).catch(() => {});
      }
    },
  };
}

module.exports = { createTts, cleanText, MAX_TEXT, DEFAULT_SCRIPT };
