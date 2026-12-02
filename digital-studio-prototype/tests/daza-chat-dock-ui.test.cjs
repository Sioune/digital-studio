'use strict';

// The preview entry docks the Fann panel bottom-left. The candidate's manual
// motion bar used to sit in the same corner, so the panel covered its buttons
// once the chat opened. These checks keep both control sets usable and are
// intentionally 3D-free so they stay fast and deterministic.

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const listenBrowser = require('./helpers/listen-browser.cjs');
const { chromium } = require('playwright');
const { createStudioServer } = require('../studio-server.cjs');

let browser;
before(async () => { browser = await chromium.launch(); });
after(async () => { await browser?.close(); });

const NOW = '2026-12-02T16:00:00.000Z';
function snapshot() {
  return {
    version: 1, status: 'ok', observed_at: NOW, works: [],
    topics_status: 'ok', topics_observed_at: NOW, topics: [],
    production_status: 'ok', production_observed_at: NOW, production: [],
  };
}

async function boot(t, viewport) {
  const server = createStudioServer({ getSnapshot: () => snapshot(), getDispatch: Object.assign(async () => null, { status: async () => ({ status: 'unread' }) }) });
  await listenBrowser(server);
  t.after(async () => { await new Promise((resolve) => server.close(resolve)); });
  const page = await browser.newPage({ viewport });
  t.after(() => page.close());
  await page.route('**/fann-3d.js', (r) => r.abort());
  await page.route('**/candidates/daza-g/daza-3d.js', (r) => r.abort());
  await page.goto('http://127.0.0.1:' + server.address().port + '/preview/daza-g');
  await page.waitForFunction(() => document.querySelector('.app')?.dataset.sync === 'ready');
  if (await page.locator('.studio-board.open').count()) {
    await page.locator('#sb-close').click();
    await page.waitForFunction(() => !document.querySelector('.studio-board.open'));
  }
  return page;
}

function boxes(page) {
  return page.evaluate(() => {
    const rect = (selector) => {
      const node = document.querySelector(selector);
      if (!node) return null;
      const box = node.getBoundingClientRect();
      return { left: box.left, right: box.right, top: box.top, bottom: box.bottom, display: getComputedStyle(node).display };
    };
    return { chat: rect('.fann-chat'), bar: rect('.daza-preview-bar') };
  });
}

test('opening Fann moves the motion bar out of the chat panel and closing restores it', { timeout: 60000 }, async (t) => {
  const page = await boot(t, { width: 1500, height: 1000 });
  const parked = await boxes(page);
  assert.equal(parked.bar.display, 'flex');

  await page.locator('.fann-mini').click();
  await page.waitForFunction(() => document.body.hasAttribute('data-daza-chat-open'));
  const open = await boxes(page);
  const overlapX = Math.max(0, Math.min(open.chat.right, open.bar.right) - Math.max(open.chat.left, open.bar.left));
  const overlapY = Math.max(0, Math.min(open.chat.bottom, open.bar.bottom) - Math.max(open.chat.top, open.bar.top));
  assert.equal(open.bar.display, 'flex');
  assert.equal(overlapX * overlapY, 0, 'the chat panel must not cover the motion bar');
  assert.ok(open.bar.left > open.chat.right, 'the bar docks to the right of the chat panel');
  const hit = await page.evaluate(() => {
    const button = document.querySelector('.daza-preview-bar button');
    const box = button.getBoundingClientRect();
    return document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2)?.tagName;
  });
  assert.equal(hit, 'BUTTON', 'the motion bar buttons stay clickable while the chat is open');

  await page.locator('.fann-chat-close').click();
  await page.waitForFunction(() => !document.body.hasAttribute('data-daza-chat-open'));
  const restored = await boxes(page);
  assert.ok(restored.bar.left < 100, 'closing the chat returns the bar to its original corner');
});

test('a narrow viewport hides the motion bar while the chat is open instead of stacking two panels', { timeout: 60000 }, async (t) => {
  const page = await boot(t, { width: 390, height: 844 });
  await page.locator('.fann-mini').click();
  await page.waitForFunction(() => document.body.hasAttribute('data-daza-chat-open'));
  const open = await boxes(page);
  assert.equal(open.bar.display, 'none');
  await page.locator('.fann-chat-close').click();
  await page.waitForFunction(() => !document.body.hasAttribute('data-daza-chat-open'));
  assert.equal((await boxes(page)).bar.display, 'flex');
});
