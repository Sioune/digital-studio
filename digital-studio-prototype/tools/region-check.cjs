'use strict';

// 分区几何核对工具（只读）。
// 用法：node tools/region-check.cjs [输出目录]
// 作用：
//   1. 起一个只含合成数据的本机工作室（不打真实上游、不读令牌）；
//   2. 逐区域核对页面上的标签/热区/屏多边形是否与 dist/studio-regions.js 完全一致；
//   3. 给每个区域输出一张带红色标注框的对照图，便于肉眼确认落位。
// 任何一处不一致都会以非零退出码结束。

const fs = require('node:fs/promises');
const path = require('node:path');
const { chromium } = require('playwright');
const { createStudioServer } = require('../studio-server.cjs');
const Regions = require('../dist/studio-regions.js');

const ROOT = path.join(__dirname, '..');
const OUT = path.resolve(process.argv[2] || path.join(ROOT, 'design', 'region-check'));
const STAGE_VIEWPORT = { width: 1800, height: 1200 };

function syntheticSnapshot() {
  const now = new Date().toISOString();
  return {
    version: 1, status: 'ok', observed_at: now, works: [],
    topics_status: 'ok', topics_observed_at: now, topics: [], topics_total: 0,
    production_status: 'ok', production_observed_at: now, production: [], production_total: 0,
  };
}

function boundsOf(region) {
  const boxes = [];
  const tag = region.overview?.tag;
  if (tag) boxes.push([tag.x, tag.y, tag.x + tag.w, tag.y + tag.h]);
  const hit = region.overview?.hit;
  if (hit && hit.type === 'circle') boxes.push([hit.cx - hit.r, hit.cy - hit.r, hit.cx + hit.r, hit.cy + hit.r]);
  if (hit && hit.type !== 'circle') boxes.push([hit.x, hit.y, hit.x + hit.w, hit.y + hit.h]);
  for (const screen of region.overview?.screens || []) {
    for (const [x, y] of [...screen.hitPolygon, ...screen.artPolygon]) boxes.push([x, y, x, y]);
  }
  if (region.overview?.title) {
    const t = region.overview.title;
    boxes.push([t.x - 70, t.y - 24, t.x + 70, t.y + 12]);
  }
  if (!boxes.length) return null;
  return [
    Math.min(...boxes.map((b) => b[0])), Math.min(...boxes.map((b) => b[1])),
    Math.max(...boxes.map((b) => b[2])), Math.max(...boxes.map((b) => b[3])),
  ];
}

async function main() {
  const problems = [];
  for (const problem of Regions.validate()) problems.push(`manifest: ${problem}`);

  await fs.mkdir(OUT, { recursive: true });
  const server = createStudioServer({ getSnapshot: () => syntheticSnapshot() });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const base = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: STAGE_VIEWPORT });
  const report = { checked_at: new Date().toISOString(), style: Regions.style, regions: [], problems };

  try {
    await page.route('**/fann-3d.js', (route) => route.abort());
    await page.goto(base, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => document.querySelector('.app')?.dataset.sync === 'ready', null, { timeout: 60000 });
    await page.waitForTimeout(600);

    const dom = await page.evaluate(() => ({
      render: window.StudioRegionRender || null,
      tags: [...document.querySelectorAll('.tag')].map((node) => ({
        station: node.dataset.station,
        transform: node.getAttribute('transform'),
        width: node.querySelector('rect')?.getAttribute('width'),
        height: node.querySelector('rect')?.getAttribute('height'),
      })),
      hits: [...document.querySelectorAll('.hit[data-id]')]
        .filter((node) => node.tagName !== 'polygon')
        .map((node) => ({
          id: node.dataset.id, x: node.getAttribute('x'), y: node.getAttribute('y'),
          width: node.getAttribute('width'), height: node.getAttribute('height'),
          cx: node.getAttribute('cx'), cy: node.getAttribute('cy'), r: node.getAttribute('r'),
        })),
      screens: [...document.querySelectorAll('.screen-hit')].map((node) => ({ stage: node.dataset.stage, points: node.getAttribute('points') })),
      art: [...document.querySelectorAll('.screen-art .screen-bg')].map((node) => ({ id: node.parentElement.id, points: node.getAttribute('points') })),
    }));

    if (!dom.render) problems.push('renderer: StudioRegionRender 未运行');
    else if (dom.render.style !== Regions.style) problems.push(`renderer: style ${dom.render.style} != ${Regions.style}`);

    for (const region of Regions.regions) {
      const entry = { id: region.id, stationId: region.stationId || null, ok: true };
      if (region.stationId) {
        const tag = dom.tags.find((item) => item.station === region.stationId);
        const hit = dom.hits.find((item) => item.id === region.stationId);
        const wantTag = Regions.tagTransform(region.overview.tag);
        if (!tag) problems.push(`${region.id}: 页面缺少标签 .tag[data-station="${region.stationId}"]`);
        else if (tag.transform !== wantTag) problems.push(`${region.id}: 标签 ${tag.transform} != ${wantTag}`);
        if (!hit) problems.push(`${region.id}: 页面缺少热区 .hit[data-id="${region.stationId}"]`);
        else if (region.overview.hit.type === 'circle') {
          if (hit.cx !== String(region.overview.hit.cx) || hit.cy !== String(region.overview.hit.cy) || hit.r !== String(region.overview.hit.r)) {
            problems.push(`${region.id}: 圆形热区与 manifest 不一致`);
          }
        } else if (hit.x !== String(region.overview.hit.x) || hit.y !== String(region.overview.hit.y) ||
          hit.width !== String(region.overview.hit.w) || hit.height !== String(region.overview.hit.h)) {
          problems.push(`${region.id}: 矩形热区与 manifest 不一致`);
        }
      }
      for (const screen of region.overview?.screens || []) {
        const hit = dom.screens.find((item) => item.stage === screen.id);
        if (!hit || hit.points !== Regions.points(screen.hitPolygon)) problems.push(`${region.id}/${screen.id}: 点击多边形不一致`);
      }
      report.regions.push(entry);
    }

    // 标注图：把 manifest 的几何描红后逐区截图
    const stageBox = await page.locator('.stage').boundingBox();
    const scale = stageBox.width / Regions.viewBox[0];
    await page.evaluate((regions) => {
      const svg = document.querySelector('svg.scene-overlay');
      const ns = 'http://www.w3.org/2000/svg';
      const group = document.createElementNS(ns, 'g');
      group.setAttribute('id', 'region-check-outline');
      group.setAttribute('pointer-events', 'none');
      const style = 'fill:none;stroke:#ff3b3b;stroke-width:2;stroke-dasharray:6 4';
      for (const region of regions) {
        const tag = region.overview?.tag;
        if (tag) {
          const rect = document.createElementNS(ns, 'rect');
          rect.setAttribute('x', tag.x); rect.setAttribute('y', tag.y);
          rect.setAttribute('width', tag.w); rect.setAttribute('height', tag.h);
          rect.setAttribute('style', style);
          group.append(rect);
        }
        const hit = region.overview?.hit;
        if (hit && hit.type === 'circle') {
          const circle = document.createElementNS(ns, 'circle');
          circle.setAttribute('cx', hit.cx); circle.setAttribute('cy', hit.cy); circle.setAttribute('r', hit.r);
          circle.setAttribute('style', style);
          group.append(circle);
        } else if (hit) {
          const rect = document.createElementNS(ns, 'rect');
          rect.setAttribute('x', hit.x); rect.setAttribute('y', hit.y);
          rect.setAttribute('width', hit.w); rect.setAttribute('height', hit.h);
          rect.setAttribute('style', style);
          group.append(rect);
        }
        for (const screen of region.overview?.screens || []) {
          const poly = document.createElementNS(ns, 'polygon');
          poly.setAttribute('points', (screen.hitPolygon || []).map(([x, y]) => `${x},${y}`).join(' '));
          poly.setAttribute('style', style);
          group.append(poly);
        }
      }
      svg.append(group);
    }, Regions.regions);

    await page.locator('.stage').screenshot({ path: path.join(OUT, 'overview.png') });

    for (const region of Regions.regions) {
      const bounds = boundsOf(region);
      if (!bounds) continue;
      const pad = 36;
      const clip = {
        x: stageBox.x + (bounds[0] - pad) * scale,
        y: stageBox.y + (bounds[1] - pad) * scale,
        width: (bounds[2] - bounds[0] + pad * 2) * scale,
        height: (bounds[3] - bounds[1] + pad * 2) * scale,
      };
      clip.x = Math.max(0, clip.x);
      clip.y = Math.max(0, clip.y);
      await page.screenshot({ path: path.join(OUT, `${region.id}.png`), clip });
    }

    await page.evaluate(() => document.getElementById('region-check-outline')?.remove());
  } finally {
    await browser.close();
    await new Promise((resolve) => server.close(resolve));
    report.problems = problems;
    await fs.writeFile(path.join(OUT, 'report.json'), JSON.stringify(report, null, 2), 'utf8');
  }

  console.log(`style ${Regions.style} · ${Regions.regions.length} 个区域 · 输出 ${OUT}`);
  if (problems.length) {
    for (const problem of problems) console.error('✖ ' + problem);
    process.exitCode = 1;
  } else {
    console.log('✔ 所有区域与 manifest 一致，对照图已写出');
  }
}

main().catch((error) => {
  console.error('核对失败：', error.message);
  process.exitCode = 1;
});
