'use strict';
const listenBrowser=require('./helpers/listen-browser.cjs');
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const { createStudioServer } = require('../studio-server.cjs');
const { StudioReadError } = require('../studio-errors.cjs');

let browser;
before(async () => { browser = await chromium.launch(); });
after(async () => { await browser?.close(); });

const NOW = '2026-11-17T03:59:30.000Z';
function snapshot(over = {}) {
  return {
    version: 1, status: 'ok', source: 'project-ledger', observed_at: NOW, revision: 128,
    counts: { projects: 2, tasks: 3, open: 2, blocked: 1, waiting: 1, confirm: 1 },
    totals: { projects: 2, tasks: 3, open: 2, blocked: 1, waiting: 1, confirm: 1, files: 2 },
    projects: [
      { id: 'prj_1', title: '选题网站 V3', status: 'in_progress', task_total: 2, task_open: 2, planned_start_at: '2026-10-01' },
      { id: 'prj_2', title: '项目簿日历', status: 'planned', task_total: 1, task_open: 1 },
    ],
    tasks: [
      {
        id: 'tsk_1', project_id: 'prj_1', title: '补齐发布回执读回', status: 'blocked',
        next_action: '等平台回执后补读', blocked: true, blocked_by: ['tsk_2'],
        depends_on: [{ id: 'tsk_2', title: '平台回执落库', status: 'in_progress' }],
        confirm_state: 'none', waiting_on: null, updated_at: '2026-11-17T03:40:00.000Z',
        entry_url: 'https://todocheck.replit.app/workspace?project=prj_1&task=tsk_1',
      },
      {
        id: 'tsk_2', project_id: 'prj_1', title: '平台回执落库', status: 'in_progress',
        next_action: null, blocked: false, depends_on: [], confirm_state: 'pending',
        waiting_on: '平台审核', waiting_since: '2026-11-16T10:00:00.000Z',
        updated_at: '2026-11-16T10:00:00.000Z', entry_url: null,
      },
    ],
    fetched_at: NOW,
    ...over,
  };
}

async function leaveWorkspace(page) {
  if (await page.locator('.studio-board.open').count()) {
    await page.locator('#sb-close').click();
    await page.waitForFunction(() => !document.querySelector('.studio-board')?.classList.contains('open'));
  }
}

async function boot(t, provider) {
  const server = createStudioServer({
    getSnapshot: () => ({ version: 1, status: 'ok', works: [], observed_at: NOW }),
    getDispatch: provider,
  });
  await listenBrowser(server);
  t.after(async () => { await new Promise((r) => server.close(r)); });
  const base = 'http://127.0.0.1:' + server.address().port;
  const page = await browser.newPage({ viewport: { width: 1500, height: 1000 } });
  t.after(() => page.close());
  await page.route('**/fann-3d.js', (r) => r.abort());
  await page.route('**/daza-3d.js', (r) => r.abort());
  await page.goto(base);
  await page.waitForFunction(() => document.querySelector('.app')?.dataset.sync === 'ready');
  await leaveWorkspace(page);
  return { page, base };
}

test('the panorama dispatch station shows real counts from the project ledger', async (t) => {
  let reads = 0;
  const provider = Object.assign(async () => { reads += 1; return snapshot(); }, { status: async () => ({ status: 'unread' }) });
  const { page } = await boot(t, provider);
  const tag = page.locator('.tag[data-station="dispatch"]');
  await page.waitForFunction(() => document.querySelector('.tag[data-station="dispatch"]')?.dataset.sourceState === 'connected');
  assert.match(await tag.locator('.tiny').textContent(), /3 项任务/);
  assert.match(await tag.locator('.tiny').textContent(), /1 阻塞/);
  assert.equal(await page.locator('.tag[data-source-state=not_connected]').count(), 3);
});

test('opening the station reads again and renders five real screens instead of the demo panel', async (t) => {
  let reads = 0;
  const provider = Object.assign(async () => { reads += 1; return snapshot(); }, { status: async () => ({ status: 'unread' }) });
  const { page } = await boot(t, provider);
  await page.waitForFunction(() => document.querySelector('.tag[data-station="dispatch"]')?.dataset.sourceState === 'connected');
  const before = reads;
  await page.locator('.hit[data-id=dispatch]').click();
  await page.waitForFunction(() => document.querySelector('.sd-board')?.dataset.open === 'true');
  await page.waitForFunction(() => document.querySelector('.sd-monitor[data-screen=projects]')?.dataset.state === 'ok');
  assert.ok(reads > before, 'opening must trigger a fresh read');
  assert.equal(await page.locator('#detail').getAttribute('aria-hidden'), 'true');
  assert.equal(await page.locator('.sd-monitor').count(), 5);
  const heads = await page.locator('.sd-monitor .sd-head').allInnerTexts();
  assert.deepEqual(heads.map((text) => text.split('\n')[0]), ['项目', '任务', '依赖', '等待', '下一步']);
  assert.match(heads[2], /1/, 'blocked count comes from the source');
  assert.match(await page.locator('.sd-monitor[data-screen=blocked]').innerText(), /补齐发布回执读回/);
  assert.match(await page.locator('.sd-monitor[data-screen=waiting]').innerText(), /平台审核|待确认/);
  assert.match(await page.locator('.sd-monitor[data-screen=next]').innerText(), /等平台回执后补读/);
  assert.match(await page.locator('.sd-sync').innerText(), /观察.*版本 128/);
  const art = await page.locator('.sd-scene').evaluate((n) => getComputedStyle(n).backgroundImage);
  assert.match(art, /dispatch-room-v1\.png/, 'the room must use the central-dispatch artwork, not the AI console');
});

test('a screen opens the full list, a card opens the record, and Escape walks back', async (t) => {
  const provider = Object.assign(async () => snapshot(), { status: async () => ({ status: 'unread' }) });
  const { page } = await boot(t, provider);
  await page.waitForFunction(() => document.querySelector('.tag[data-station="dispatch"]')?.dataset.sourceState === 'connected');
  await page.locator('.hit[data-id=dispatch]').click();
  await page.waitForFunction(() => document.querySelector('.sd-monitor[data-screen=projects]')?.dataset.state === 'ok');

  await page.locator('.sd-plaque[data-screen=blocked]').click();
  await page.waitForFunction(() => document.querySelector('.sd-focus')?.dataset.open === 'true');
  assert.match(await page.locator('.sd-focus-head h3').innerText(), /依赖/);
  assert.equal(await page.locator('.sd-list .sd-card').count(), 1);

  await page.locator('.sd-list .sd-card').click();
  await page.waitForFunction(() => document.querySelector('.sd-detail')?.dataset.open === 'true');
  const detail = page.locator('.sd-detail');
  assert.match(await detail.innerText(), /补齐发布回执读回/);
  assert.match(await detail.innerText(), /平台回执落库/);
  const link = detail.locator('a.sd-link');
  assert.equal(await link.getAttribute('href'), 'https://todocheck.replit.app/workspace?project=prj_1&task=tsk_1');
  assert.equal(await link.getAttribute('rel'), 'noreferrer noopener');

  await page.keyboard.press('Escape');
  assert.equal(await isOpen(page, '.sd-detail'), false);
  await page.keyboard.press('Escape');
  assert.equal(await isOpen(page, '.sd-focus'), false);
  await page.keyboard.press('Escape');
  assert.equal(await isOpen(page, '.sd-board'), false);
  assert.equal(await page.locator('.hit[data-id=dispatch]').evaluate((n) => n === document.activeElement), true);
});

async function isOpen(page, selector) {
  return page.locator(selector).evaluate((n) => n.dataset.open === 'true');
}

test('a failed project-ledger read shows unknown, keeps no old numbers and does not fake zero', async (t) => {
  let fail = true;
  const provider = Object.assign(async () => { if (fail) throw new StudioReadError('upstream_unauthorized'); return snapshot(); }, { status: async () => ({ status: 'unread' }) });
  const { page } = await boot(t, provider);
  await page.waitForFunction(() => document.querySelector('.tag[data-station="dispatch"]')?.dataset.sourceState === 'failed');
  assert.match(await page.locator('.tag[data-station="dispatch"] .tiny').textContent(), /来源失败/);

  await page.locator('.hit[data-id=dispatch]').click();
  await page.waitForFunction(() => document.querySelector('.sd-board')?.dataset.open === 'true');
  await page.waitForFunction(() => document.querySelector('.sd-sync')?.dataset.sync === undefined && document.querySelector('.sd-sync')?.textContent.includes('拒绝'));
  assert.match(await page.locator('.sd-monitor[data-screen=projects]').innerText(), /未知/);
  assert.doesNotMatch(await page.locator('.sd-board').innerText(), /\b3 项任务\b/);
  assert.equal(await page.locator('.sd-monitor[data-state=failed]').count(), 5);

  fail = false;
  await page.locator('#sd-refresh').click();
  await page.waitForFunction(() => document.querySelector('.sd-monitor[data-screen=projects]')?.dataset.state === 'ok');
  assert.match(await page.locator('.sd-monitor[data-screen=projects]').innerText(), /选题网站 V3/);
});

test('an unconfigured token still opens the room, but every screen says unknown', async (t) => {
  const { page } = await boot(t, undefined);
  await page.waitForTimeout(400);
  const tag = page.locator('.tag[data-station="dispatch"]');
  assert.equal(await tag.getAttribute('data-source-state'), 'not_connected');
  assert.match(await tag.locator('.tiny').textContent(), /数据未接入/);
  await page.locator('.hit[data-id=dispatch]').click();
  await page.waitForFunction(() => document.querySelector('.sd-board')?.dataset.open === 'true');
  await page.waitForFunction(() => document.querySelector('.sd-monitor[data-screen=projects]')?.dataset.state === 'failed');
  assert.match(await page.locator('.sd-sync').innerText(), /还没有保存项目簿令牌.*数据未知/);
  assert.equal(await page.locator('.sd-monitor[data-state=failed]').count(), 5);
  assert.match(await page.locator('.sd-monitor[data-screen=projects]').innerText(), /未知/);
  assert.equal(await tag.getAttribute('data-source-state'), 'not_connected');
});

test('an old backend without the dispatch routes opens the room with an explicit missing-route message', async (t) => {
  const { page } = await boot(t, Object.assign(async () => snapshot(), { status: async () => ({ status: 'unread' }) }));
  await page.route('**/api/studio/dispatch**', (route) => route.fulfill({ status: 404, contentType: 'application/json', body: '{"status":"not_found"}' }));
  await page.reload();
  await page.waitForFunction(() => document.querySelector('.app')?.dataset.sync === 'ready');
  await leaveWorkspace(page);
  await page.waitForTimeout(500);
  const tag = page.locator('.tag[data-station="dispatch"]');
  assert.equal(await tag.getAttribute('data-source-state'), 'not_connected');
  await page.locator('.hit[data-id=dispatch]').click();
  await page.waitForFunction(() => document.querySelector('.sd-board')?.dataset.open === 'true');
  await page.waitForFunction(() => document.querySelector('.sd-monitor[data-screen=projects]')?.dataset.state === 'failed');
  assert.match(await page.locator('.sd-sync').innerText(), /没有这个只读接口/);
});
