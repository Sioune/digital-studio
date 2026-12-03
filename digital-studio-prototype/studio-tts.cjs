'use strict';

// Fann speaks her answers. Two local renderers are supported:
//
//   edge  — Microsoft Edge's neural voices through the `edge-tts` CLI. These are
//           the warm "Natural" voices, far closer to a person than the old SAPI
//           set. Streaming is handled by the CLI; we hand back the MP3.
//   piper — a small offline VITS model baked into the image. Used when edge-tts
//           is unavailable (no Python, no network) so the studio never goes
//           silent or falls back to the robotic system voices.
//
// Both run behind the same contract: available() / synthesize(text) / voice /
// contentType. Only answer text is sent; nothing leaves the machine except the
// text handed to the configured neural service.

const { spawn } = require('node:child_process');
const crypto = require('node:crypto');
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { createVolcVoice } = require('./volc-tts.cjs');

const MAX_TEXT = 480;
const MAX_AUDIO_BYTES = 6 * 1024 * 1024;
const DEFAULT_BIN = '/opt/piper/piper';
const DEFAULT_MODEL = '/opt/piper/voices/zh_CN-huayan-medium.onnx';
const DEFAULT_EDGE_VOICE = 'zh-CN-XiaoxiaoNeural';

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

function runProcess(command, args, { timeoutMs = 20000, spawnImpl = spawn, stdinText = null, outputFile = null } = {}) {
  return new Promise((resolve, reject) => {
    let child;
    try {
      child = spawnImpl(command, args, { stdio: [stdinText === null ? 'ignore' : 'pipe', 'ignore', 'pipe'] });
    } catch {
      reject(Object.assign(new Error('tts_unavailable'), { code: 'tts_unavailable' }));
      return;
    }
    let settled = false;
    let stderr = '';
    const fail = (error) => {
      if (settled) return;
      settled = true;
      try { child.kill(); } catch {}
      reject(error);
    };
    const timer = setTimeout(() => fail(Object.assign(new Error('tts_timeout'), { code: 'tts_timeout' })), timeoutMs);
    timer.unref?.();
    child.on('error', () => { clearTimeout(timer); fail(Object.assign(new Error('tts_unavailable'), { code: 'tts_unavailable' })); });
    child.stderr?.on('data', (chunk) => { if (stderr.length < 4000) stderr += chunk; });
    child.on('close', async (code) => {
      clearTimeout(timer);
      if (settled) return;
      settled = true;
      if (code !== 0) return reject(Object.assign(new Error('tts_failed'), { code: 'tts_failed' }));
      if (!outputFile) return resolve(null);
      try {
        const buf = await fsp.readFile(outputFile);
        if (!buf.length || buf.length > MAX_AUDIO_BYTES) return reject(Object.assign(new Error('tts_failed'), { code: 'tts_failed' }));
        resolve(buf);
      } catch {
        reject(Object.assign(new Error('tts_failed'), { code: 'tts_failed' }));
      }
    });
    if (stdinText !== null) {
      child.stdin.on('error', () => {});
      child.stdin.end(stdinText, 'utf8');
    }
  });
}

function createPiperVoice({ bin = DEFAULT_BIN, model = DEFAULT_MODEL, enabled = true, timeoutMs = 15000, spawnImpl = spawn } = {}) {
  return {
    name: 'piper',
    voice: 'zh_CN-huayan-medium',
    contentType: 'audio/wav',
    available() {
      if (!enabled || !bin || !model) return false;
      try { return fs.existsSync(bin) && fs.existsSync(model); } catch { return false; }
    },
    async synthesize(text) {
      const file = path.join(os.tmpdir(), 'fann-piper-' + crypto.randomUUID() + '.wav');
      try {
        return await runProcess(bin, ['--model', model, '--output_file', file], { timeoutMs, spawnImpl, stdinText: text, outputFile: file });
      } finally {
        fsp.unlink(file).catch(() => {});
      }
    },
  };
}

const edgeProbeCache = new Map();

function createEdgeVoice({ python = 'python3', voice = DEFAULT_EDGE_VOICE, timeoutMs = 25000, spawnImpl = spawn, probe = true } = {}) {
  async function pythonReady() {
    if (!probe) return true;
    const key = python + '\u0000' + String(spawnImpl === spawn);
    if (edgeProbeCache.has(key)) return edgeProbeCache.get(key);
    const check = runProcess(python, ['-c', 'import edge_tts'], { timeoutMs: 8000, spawnImpl }).then(() => true, () => false);
    edgeProbeCache.set(key, check);
    return check;
  }
  return {
    name: 'edge',
    voice,
    contentType: 'audio/mpeg',
    available() { return Promise.resolve(pythonReady()); },
    async ready() { return pythonReady(); },
    async synthesize(text) {
      if (!(await pythonReady())) throw Object.assign(new Error('tts_unavailable'), { code: 'tts_unavailable' });
      const dir = path.join(os.tmpdir(), 'fann-edge-' + crypto.randomUUID());
      const textFile = dir + '.txt';
      const mediaFile = dir + '.mp3';
      await fsp.writeFile(textFile, text, 'utf8');
      try {
        return await runProcess(python, ['-m', 'edge_tts', '--voice', voice, '--file', textFile, '--write-media', mediaFile], { timeoutMs, spawnImpl, outputFile: mediaFile });
      } finally {
        fsp.unlink(textFile).catch(() => {});
        fsp.unlink(mediaFile).catch(() => {});
      }
    },
  };
}

function createTts(options = {}) {
  const provider = String(options.provider || 'auto').trim().toLowerCase();
  const piper = options.piper && typeof options.piper.synthesize === 'function'
    ? options.piper
    : createPiperVoice({ bin: options.bin, model: options.model, enabled: options.enabled, spawnImpl: options.spawnImpl, timeoutMs: options.timeoutMs, ...(options.piper || {}) });
  const edge = options.edge && typeof options.edge.synthesize === 'function'
    ? options.edge
    : createEdgeVoice({ python: options.python, voice: options.voice, spawnImpl: options.spawnImpl, timeoutMs: options.timeoutMs ? options.timeoutMs + 10000 : undefined, ...(options.edge || {}) });
  const volc = options.volc && typeof options.volc.synthesize === 'function'
    ? options.volc
    : (typeof options.volcConfig === 'function'
      ? createVolcVoice({ python: options.python, script: options.volcScript, spawnImpl: options.spawnImpl, timeoutMs: options.timeoutMs ? options.timeoutMs + 15000 : undefined, configProvider: options.volcConfig })
      : null);
  const order = provider === 'off' ? []
    : provider === 'piper' ? [piper, edge]
    : provider === 'edge' ? [edge, piper]
    : [volc, edge, piper].filter(Boolean);
  const cache = new Map();
  const cacheLimit = Number.isInteger(options.cacheLimit) ? options.cacheLimit : 16;
  const skipped = new Set();
  let chosen = null;

  async function ready(candidate) {
    if (skipped.has(candidate)) return false;
    try {
      return Boolean(await (typeof candidate.ready === 'function' ? candidate.ready() : candidate.available()));
    } catch { return false; }
  }

  async function pick() {
    if (chosen && !skipped.has(chosen)) return chosen;
    for (const candidate of order) {
      if (await ready(candidate)) { chosen = candidate; return chosen; }
    }
    return null;
  }

  return {
    get voice() { return chosen?.voice || (order[0]?.voice || ''); },
    get contentType() { return chosen?.contentType || 'audio/wav'; },
    get provider() { return chosen?.name || 'none'; },
    available: async () => Boolean(await pick()),
    async synthesize(value) {
      const text = cleanText(value);
      if (!text) return null;
      const hit = cache.get(text);
      if (hit) return hit;
      let lastError = null;
      for (const candidate of order) {
        if (!(await ready(candidate))) continue;
        try {
          const audio = await candidate.synthesize(text);
          chosen = candidate;
          cache.set(text, audio);
          if (cache.size > cacheLimit) cache.delete(cache.keys().next().value);
          return audio;
        } catch (error) {
          lastError = error;
          // A transient network or service problem moves to the next voice
          // instead of leaving the answer silent forever.
          if (['tts_unavailable', 'tts_failed', 'tts_auth_failed', 'tts_provider_unreachable'].includes(error?.code)) { skipped.add(candidate); continue; }
          throw error;
        }
      }
      throw lastError || Object.assign(new Error('tts_unavailable'), { code: 'tts_unavailable' });
    },
  };
}

module.exports = { createTts, createPiperVoice, createEdgeVoice, cleanText, MAX_TEXT, DEFAULT_BIN, DEFAULT_MODEL, DEFAULT_EDGE_VOICE };
