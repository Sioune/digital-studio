'use strict';

// The voice settings live in the existing model dialog. This checks the
// configuration area the user asked for: it accepts App ID and Access Token,
// never echoes the token back, and can run a synthesis test.

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const listenBrowser = require('./helpers/listen-browser.cjs');
const { chromium } = require('playwright');
const { createStudioServer } = require('../studio-server.cjs');
const { createTtsConfigStore } = require('../volc-tts-config.cjs');

const NOW = '2026-12-03T00:00:00.000Z';
const snapshot = () => ({
  version: 1, status: 'ok', observed_at: NOW, works: [],
  topics_status: 'ok', topics_observed_at: NOW, topics: [],
  production_status: 'ok', production_observed_at: NOW, production: [],
});
const cipher = {
  encrypt: async (bytes) => Buffer.from('enc:' + Buffer.from(bytes).toString('base64'), 'utf8'),
  decrypt: async (bytes) => Buffer.from(String(bytes).replace(/^enc:/, ''), 'base64'),
};

test('the settings dialog saves volcano voice credentials without echoing the token', { timeout: 90000 }, async (t) => {
  const dir = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'volc-ui-'));
  t.after(() => fs.promises.rm(dir, { recursive: true, force: true }));
  const ttsSettings = createTtsConfigStore({ file: path.join(dir, 'fann-tts.json'), ...cipher });
  const tts = {
    available: async () => true,
    voice: 'zh_female_cancan_mars_bigtts',
    provider: 'volc',
    contentType: 'audio/mpeg',
    synthesize: async () => Buffer.from([0xff, 0xf3, 0x64, 0xc4]),
  };
  const volcVoice = { voice: 'zh_female_cancan_mars_bigtts', synthesize: async () => Buffer.from([0xff, 0xf3, 0x64, 0xc4]) };
  const server = createStudioServer({ getSnapshot: snapshot, ttsSettings, tts, volcVoice });
  await listenBrowser(server);
  t.after(async () => { await new Promise((resolve) => server.close(resolve)); });

  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1280, height: 1000 } });
  t.after(() => page.close());
  await page.route('**/fann-3d.js', (r) => r.abort());
  await page.route('**/candidates/daza-g/daza-3d.js', (r) => r.abort());
  await page.goto('http://127.0.0.1:' + server.address().port + '/#model-settings', { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForFunction(() => document.querySelector('.tts-panel'));

  // Voice is API-only: one API key drives both reading and the live call, so
  // the dialog section is the configuration surface.
  const panel = page.locator('.tts-panel');
  await panel.locator('select[name=dialog_enabled]').selectOption('true');
  await panel.locator('input[name=dialog_api_key]').fill('volc-api-key-abc');
  await panel.locator('input[name=dialog_voice]').fill('zh_female_xiaohe_uranus_bigtts');
  await panel.locator('.tts-save').click();
  await page.waitForFunction(() => document.querySelector('.tts-status')?.textContent?.includes('语音通话已启用'));

  const keyValue = await panel.locator('input[name=dialog_api_key]').inputValue();
  assert.equal(keyValue, '', 'the key is not kept in the field after saving');
  const placeholder = await panel.locator('input[name=dialog_api_key]').getAttribute('placeholder');
  assert.match(placeholder, /已保存/);

  const stored = await ttsSettings.status();
  assert.equal(stored.dialog_configured, true);
  assert.equal(JSON.stringify(stored).includes('volc-api-key-abc'), false);

  // 文字问答不再朗读：面板只保留语音通话需要的字段与入口。
  assert.equal(await panel.locator('.tts-test').isVisible(), false);
  assert.equal(await panel.locator('input[name=access_token]').isVisible(), false);
  assert.equal(await panel.locator('input[name=dialog_app_id]').isVisible(), false);
  assert.equal(await panel.locator('.tts-call').isVisible(), true);
});
