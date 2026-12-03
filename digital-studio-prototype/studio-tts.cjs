'use strict';

// Fann speaks her answers. The browser voices on the studio machine are the old
// SAPI set (Huihui / Yaoyao / Kangkang), which is what made her sound robotic.
// This module renders speech with a local neural voice instead: Piper runs
// offline, needs no API key, and is fast enough to answer in the same beat.
//
// Only the answer text is sent to the process; nothing leaves the machine.

const { spawn } = require('node:child_process');
const crypto = require('node:crypto');
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');

const MAX_TEXT = 480;
const MAX_AUDIO_BYTES = 4 * 1024 * 1024;
const DEFAULT_BIN = '/opt/piper/piper';
const DEFAULT_MODEL = '/opt/piper/voices/zh_CN-huayan-medium.onnx';

function cleanText(value) {
  let text = String(value || '');
  text = text.replace(/\r\n?/g, '\n');
  // Code, links and table/markdown decoration are not spoken.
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

function createTts({ bin = DEFAULT_BIN, model = DEFAULT_MODEL, enabled = true, timeoutMs = 15000, spawnImpl = spawn, cacheLimit = 16 } = {}) {
  const cache = new Map();
  function available() {
    if (!enabled || !bin || !model) return false;
    try { return fs.existsSync(bin) && fs.existsSync(model); } catch { return false; }
  }
  function remember(text, audio) {
    cache.set(text, audio);
    if (cache.size > cacheLimit) cache.delete(cache.keys().next().value);
  }
  async function render(text) {
    const file = path.join(os.tmpdir(), 'fann-tts-' + crypto.randomUUID() + '.wav');
    try {
      const audio = await new Promise((resolve, reject) => {
        const child = spawnImpl(bin, ['--model', model, '--output_file', file], { stdio: ['pipe', 'ignore', 'pipe'] });
        let stderr = '';
        let settled = false;
        const fail = (error) => { if (settled) return; settled = true; try { child.kill(); } catch {} reject(error); };
        const timer = setTimeout(() => fail(Object.assign(new Error('tts_timeout'), { code: 'tts_timeout' })), timeoutMs);
        timer.unref?.();
        child.on('error', () => { clearTimeout(timer); fail(Object.assign(new Error('tts_unavailable'), { code: 'tts_unavailable' })); });
        child.stderr?.on('data', (chunk) => { if (stderr.length < 4000) stderr += chunk; });
        child.on('close', async (code) => {
          clearTimeout(timer);
          if (settled) return;
          settled = true;
          if (code !== 0) return reject(Object.assign(new Error('tts_failed'), { code: 'tts_failed' }));
          try {
            const buf = await fsp.readFile(file);
            if (!buf.length || buf.length > MAX_AUDIO_BYTES) return reject(Object.assign(new Error('tts_failed'), { code: 'tts_failed' }));
            resolve(buf);
          } catch {
            reject(Object.assign(new Error('tts_failed'), { code: 'tts_failed' }));
          }
        });
        child.stdin.on('error', () => {});
        child.stdin.end(text, 'utf8');
      });
      return audio;
    } finally {
      fsp.unlink(file).catch(() => {});
    }
  }
  return {
    available,
    voice: 'zh_CN-huayan-medium',
    async synthesize(value) {
      const text = cleanText(value);
      if (!text) return null;
      if (!available()) throw Object.assign(new Error('tts_unavailable'), { code: 'tts_unavailable' });
      const hit = cache.get(text);
      if (hit) return hit;
      const audio = await render(text);
      remember(text, audio);
      return audio;
    },
  };
}

module.exports = { createTts, cleanText, MAX_TEXT, DEFAULT_BIN, DEFAULT_MODEL };
