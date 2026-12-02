'use strict';
const listenBrowser=require('./helpers/listen-browser.cjs');
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const { createStudioServer } = require('../studio-server.cjs');
const R = require('../dist/studio-regions.js');

let browser;
before(async () => { browser = await chromium.launch(); });
after(async () => { await browser?.close(); });

const NOW = () => new Date().toISOString();

async function openStudio(t) {
  const server = createStudioServer({
    getSnapshot: () => ({
      version: 1, status: 'ok', observed_at: NOW(),
      works: [], topics_status: 'ok', topics: [], production_status: 'ok', production: [],
    }),
  });
  await listenBrowser(server);
  t.after(async () => { await new Promise((resolve) => server.close(resolve)); });
  const page = await browser.newPage({ viewport: { width: 1720, height: 1180 } });
  t.after(() => page.close());
  await page.route('**/fann-3d.js', (route) => route.abort());
  await page.route('**/daza-3d.js', (route) => route.abort());
  await page.goto('http://127.0.0.1:' + server.address().port);
  await page.waitForFunction(() => document.querySelector('.app')?.dataset.sync === 'ready');
  return page;
}

test('the page renders every region from the manifest, not from markup', async (t) => {
  const page = await openStudio(t);
  const dom = await page.evaluate(() => ({
    render: window.StudioRegionRender,
    tags: [...document.querySelectorAll('.tag')].map((node) => ({
      station: node.dataset.station,
      transform: node.getAttribute('transform'),
      width: node.querySelector('rect')?.getAttribute('width'),
      height: node.querySelector('rect')?.getAttribute('height'),
    })),
    hits: [...document.querySelectorAll('.hit[data-id]')]
      .filter((node) => node.tagName !== 'polygon')
      .map((node) => ({
        id: node.dataset.id,
        x: node.getAttribute('x'), y: node.getAttribute('y'),
        width: node.getAttribute('width'), height: node.getAttribute('height'),
        cx: node.getAttribute('cx'), cy: node.getAttribute('cy'), r: node.getAttribute('r'),
      })),
    screens: [...document.querySelectorAll('.screen-hit')].map((node) => ({ stage: node.dataset.stage, points: node.getAttribute('points') })),
    art: [...document.querySelectorAll('.screen-art .screen-bg')].map((node) => ({ id: node.parentElement.id, points: node.getAttribute('points') })),
    title: (() => {
      const group = document.querySelector('.console-title');
      const path = group?.querySelector('path');
      const text = group?.querySelector('text');
      return { d: path?.getAttribute('d'), x: text?.getAttribute('x'), y: text?.getAttribute('y') };
    })(),
  }));

  assert.ok(dom.render && dom.render.applied >= 19, 'renderer must have applied the manifest');
  assert.equal(dom.render.style, R.style);

  for (const region of R.regions) {
    if (!region.stationId) continue;
    const tag = dom.tags.find((item) => item.station === region.stationId);
    assert.ok(tag, region.stationId);
    assert.equal(tag.transform, R.tagTransform(region.overview.tag), `${region.stationId} tag`);
    assert.equal(tag.width, String(region.overview.tag.w));
    assert.equal(tag.height, String(region.overview.tag.h));
    const hit = dom.hits.find((item) => item.id === region.stationId);
    assert.ok(hit, region.stationId);
    if (region.overview.hit.type === 'circle') {
      assert.equal(hit.cx, String(region.overview.hit.cx));
      assert.equal(hit.cy, String(region.overview.hit.cy));
      assert.equal(hit.r, String(region.overview.hit.r));
    } else {
      assert.equal(hit.x, String(region.overview.hit.x));
      assert.equal(hit.y, String(region.overview.hit.y));
      assert.equal(hit.width, String(region.overview.hit.w));
      assert.equal(hit.height, String(region.overview.hit.h));
    }
  }

  for (const screen of R.overviewScreens('ai-workspace')) {
    const hit = dom.screens.find((item) => item.stage === screen.id);
    assert.equal(hit.points, R.points(screen.hitPolygon), `${screen.id} hit`);
    const art = dom.art.find((item) => item.id === 'screen-' + screen.id);
    assert.equal(art.points, R.points(screen.artPolygon), `${screen.id} art`);
  }

  const title = R.byId('ai-workspace').overview.title;
  assert.equal(dom.title.d, title.path);
  assert.equal(dom.title.x, String(title.x));
  assert.equal(dom.title.y, String(title.y));
});
