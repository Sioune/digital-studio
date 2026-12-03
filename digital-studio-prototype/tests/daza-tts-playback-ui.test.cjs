'use strict';

// Fann reads her answers with the studio's own neural voice when the page
// advertises one. This keeps the client wiring honest without needing the real
// model: the page must ask the server, play what comes back, and keep the
// browser voice only as a fallback.

const { test } = require('node:test');
const assert = require('node:assert/strict');
const listenBrowser = require('./helpers/listen-browser.cjs');
const { chromium } = require('playwright');
const { createStudioServer } = require('../studio-server.cjs');

const NOW = '2026-12-03T00:00:00.000Z';
function snapshot() {
  return {
    version: 1, status: 'ok', observed_at: NOW, works: [],
    topics_status: 'ok', topics_observed_at: NOW, topics: [],
    production_status: 'ok', production_observed_at: NOW, production: [],
  };
}

test('the advertised server voice is requested and played for an answer', { timeout: 60000 }, async (t) => {
  const tts = {
    available: () => true,
    voice: 'zh_CN-huayan-medium',
    synthesize: async () => Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(32)]),
  };
  const server = createStudioServer({ getSnapshot: () => snapshot(), tts });
  await listenBrowser(server);
  t.after(async () => { await new Promise((resolve) => server.close(resolve)); });

  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  t.after(() => page.close());
  await page.route('**/fann-3d.js', (r) => r.abort());
  await page.route('**/candidates/daza-g/daza-3d.js', (r) => r.abort());
  await page.goto('http://127.0.0.1:' + server.address().port + '/preview/daza-g');
  await page.waitForFunction(() => document.querySelector('.app')?.dataset.sync === 'ready');
  // The controller is normally imported by the 3D layer, which these tests abort.
  await page.addScriptTag({ url: '/candidates/daza-g/daza-motion-controller.js' });

  const meta = await page.evaluate(() => document.querySelector('meta[name="studio-tts"]')?.getAttribute('content') ?? null);
  assert.equal(meta, 'zh_CN-huayan-medium');

  const result = await page.evaluate(async () => {
    const calls = [];
    let played = 0;
    const fakeFetch = async (url, options) => {
      calls.push({ url, body: JSON.parse(options.body).text });
      return { ok: true, blob: async () => new Blob([new Uint8Array([82, 73, 70, 70])], { type: 'audio/wav' }) };
    };
    class FakeAudio {
      constructor(src) { this.src = src; this.listeners = {}; }
      addEventListener(name, fn) { this.listeners[name] = fn; }
      play() { played += 1; return Promise.resolve(); }
      pause() {}
    }
    const speech = window.DazaMotionController.createSpeech(null, { fetchImpl: fakeFetch, audioCtor: FakeAudio, audioContextFactory: null, settleMs: 0 });
    const outcome = speech.speak('当前制作 0 条，待处理 3 条，最近一次读取在四分钟前。');
    await new Promise((resolve) => setTimeout(resolve, 50));
    return { outcome, calls, played, server: speech.server };
  });

  assert.equal(result.server, true);
  assert.equal(result.outcome.reason, 'server');
  assert.equal(result.calls.length, 1, 'the answer should be sent to the server voice once');
  assert.equal(result.calls[0].url, '/api/studio/tts');
  assert.match(result.calls[0].body, /待处理 3 条/);
  assert.equal(result.played, 1, 'the returned audio should be played');
});

test('the recording plays through the unlocked audio context after the click', { timeout: 60000 }, async (t) => {
  const tts = {
    available: () => true,
    voice: 'zh_CN-huayan-medium',
    synthesize: async () => Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(32)]),
  };
  const server = createStudioServer({ getSnapshot: () => snapshot(), tts });
  await listenBrowser(server);
  t.after(async () => { await new Promise((resolve) => server.close(resolve)); });

  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage();
  t.after(() => page.close());
  await page.route('**/fann-3d.js', (r) => r.abort());
  await page.route('**/candidates/daza-g/daza-3d.js', (r) => r.abort());
  await page.goto('http://127.0.0.1:' + server.address().port + '/preview/daza-g');
  await page.waitForFunction(() => document.querySelector('.app')?.dataset.sync === 'ready');
  await page.addScriptTag({ url: '/candidates/daza-g/daza-motion-controller.js' });

  const result = await page.evaluate(async () => {
    const state = { started: 0, resumed: 0 };
    const fakeContext = {
      state: 'running',
      destination: {},
      createBuffer: () => ({}),
      createBufferSource() {
        return { buffer: null, connect() {}, disconnect() {}, stop() {}, start() { state.started += 1; } };
      },
      decodeAudioData(bytes, ok) { ok({ duration: 1 }); },
      resume() { state.resumed += 1; return Promise.resolve(); },
    };
    const fakeFetch = async () => ({ ok: true, blob: async () => new Blob([new Uint8Array([82, 73, 70, 70])], { type: 'audio/wav' }) });
    const speech = window.DazaMotionController.createSpeech(null, {
      fetchImpl: fakeFetch,
      audioContextFactory: () => fakeContext,
      settleMs: 0,
    });
    const before = state.started;
    speech.speak('当前制作 0 条，待处理 3 条，最近一次读取在四分钟前。');
    await new Promise((resolve) => setTimeout(resolve, 120));
    return { before, after: state.started, server: speech.server };
  });

  assert.equal(result.server, true);
  assert.equal(result.after, result.before + 1, 'the recording should start exactly once through Web Audio');
});

test('without an advertised voice Fann stays silent instead of using a system voice', { timeout: 60000 }, async (t) => {
  // API-only: without the meta tag the server has no voice, and the studio must
  // not fall back to the robotic browser voice.
  const server = createStudioServer({ getSnapshot: () => snapshot() });
  await listenBrowser(server);
  t.after(async () => { await new Promise((resolve) => server.close(resolve)); });

  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  t.after(() => page.close());
  await page.route('**/fann-3d.js', (r) => r.abort());
  await page.route('**/candidates/daza-g/daza-3d.js', (r) => r.abort());
  await page.goto('http://127.0.0.1:' + server.address().port + '/preview/daza-g');
  await page.waitForFunction(() => document.querySelector('.app')?.dataset.sync === 'ready');
  await page.addScriptTag({ url: '/candidates/daza-g/daza-motion-controller.js' });

  const meta = await page.evaluate(() => document.querySelector('meta[name="studio-tts"]')?.getAttribute('content') ?? null);
  assert.equal(meta, null, 'no voice is advertised without credentials');

  const result = await page.evaluate(async () => {
    let spoke = false;
    const synth = { speak() { spoke = true; }, cancel() {}, getVoices() { return [{ lang: 'zh-CN', name: '测试' }]; } };
    const speech = window.DazaMotionController.createSpeech(synth, { settleMs: 0 });
    const outcome = speech.speak('这段话不应该被读出来。');
    await new Promise((resolve) => setTimeout(resolve, 60));
    return { outcome, spoke, server: speech.server };
  });
  assert.equal(result.server, false);
  assert.equal(result.outcome.spoken, false);
  assert.equal(result.outcome.reason, 'unconfigured');
  assert.equal(result.spoke, false, 'the browser voice must never be used');
});
