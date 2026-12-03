'use strict';

// The voice call UI: a real browser with a fake microphone must actually stream
// audio to the server. A missing VAD declaration once killed the first callback
// and the panel sat silent, so this asserts frames and the commit reach the
// bridge.

const { test } = require('node:test');
const assert = require('node:assert/strict');
const listenBrowser = require('./helpers/listen-browser.cjs');
const { chromium } = require('playwright');
const { createStudioServer } = require('../studio-server.cjs');

const NOW = '2026-12-03T00:00:00.000Z';
const snapshot = () => ({
  version: 1, status: 'ok', observed_at: NOW, works: [],
  topics_status: 'ok', topics_observed_at: NOW, topics: [],
  production_status: 'ok', production_observed_at: NOW, production: [],
});

test('the call streams microphone frames and commits the turn', { timeout: 90000 }, async (t) => {
  const received = [];
  const bridge = {
    start({ onEvent }) {
      return {
        send(message) { received.push(message); },
        close() {},
        kill() {},
      };
    },
  };
  const ttsSettings = {
    status: async () => ({ dialog_configured: true }),
    secret: async () => null,
    dialogSecret: async () => ({ api_key: 'k', voice: 'v' }),
    save: async (value) => value,
  };
  const server = createStudioServer({ getSnapshot: snapshot, ttsSettings, voiceBridge: bridge });
  await listenBrowser(server);
  t.after(async () => { await new Promise((resolve) => server.close(resolve)); });

  const browser = await chromium.launch({
    args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required'],
  });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  t.after(() => page.close());
  const errors = [];
  page.on('pageerror', (error) => errors.push(String(error).slice(0, 120)));
  await page.route('**/fann-3d.js', (r) => r.abort());
  await page.route('**/candidates/daza-g/daza-3d.js', (r) => r.abort());
  await page.goto('http://127.0.0.1:' + server.address().port + '/');
  await page.waitForFunction(() => document.getElementById('fann-voice-call'), null, { timeout: 30000 });

  await page.locator('#fann-voice-call').click();
  await page.waitForTimeout(4000);
  await page.locator('[data-role=mute]').click();
  await page.waitForTimeout(600);

  const audio = received.filter((message) => message.type === 'audio');
  assert.ok(audio.length >= 10, 'expected microphone frames, got ' + audio.length);
  assert.ok(audio[0].data.length > 100, 'frames carry base64 PCM');
  assert.ok(received.some((message) => message.type === 'commit'), 'muting commits the turn');
  assert.deepEqual(errors, []);
  const status = await page.locator('.fann-voice-status').textContent();
  assert.doesNotMatch(status, /出错/);
});
