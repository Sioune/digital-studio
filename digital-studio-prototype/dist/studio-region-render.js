(function (root) {
  'use strict';

  // 把 StudioRegions 里的几何写进静态 SVG 骨架。结构（类名、id、aria）留在 HTML，
  // 坐标只在 manifest 里有一份。这个脚本必须在 live-mode.js 之前执行。

  const R = root.StudioRegions;
  if (!R) {
    console.warn('StudioRegions 未加载：场景坐标无法应用');
    return;
  }

  const svg = document.querySelector('svg.scene-overlay') || document.querySelector('.stage svg');
  if (!svg) return;

  function applyHit(node, hit) {
    if (!hit) return;
    if (hit.type === 'circle') {
      node.setAttribute('cx', hit.cx);
      node.setAttribute('cy', hit.cy);
      node.setAttribute('r', hit.r);
      return;
    }
    node.setAttribute('x', hit.x);
    node.setAttribute('y', hit.y);
    node.setAttribute('width', hit.w);
    node.setAttribute('height', hit.h);
    if (Number.isFinite(hit.rx)) node.setAttribute('rx', hit.rx);
  }

  let applied = 0;

  for (const region of R.regions) {
    // 工位在总图上的 DOM 身份（data-station / data-id）与区 id 不一定同名。
    const station = region.stationId || (region.kind === 'station' || region.kind === 'roundtable' ? region.id : null);
    if (!station) continue;
    const tag = svg.querySelector(`.tag[data-station="${station}"]`);
    if (tag && region.overview?.tag) {
      const t = region.overview.tag;
      tag.setAttribute('transform', R.tagTransform(t));
      const rect = tag.querySelector('rect');
      if (rect) {
        rect.setAttribute('width', t.w);
        rect.setAttribute('height', t.h);
      }
      applied += 1;
    }
    const hit = svg.querySelector(`.hit[data-id="${station}"]`);
    if (hit) {
      applyHit(hit, region.overview?.hit);
      applied += 1;
    }
  }

  for (const screen of R.overviewScreens('ai-workspace')) {
    const hitPoly = svg.querySelector(`.screen-hit[data-stage="${screen.id}"]`);
    if (hitPoly) {
      hitPoly.setAttribute('points', R.points(screen.hitPolygon));
      applied += 1;
    }
    const artPoly = svg.querySelector(`#screen-${screen.id} .screen-bg`);
    if (artPoly) {
      artPoly.setAttribute('points', R.points(screen.artPolygon));
      applied += 1;
    }
  }

  const title = R.byId('ai-workspace')?.overview?.title;
  const titleGroup = svg.querySelector('.console-title');
  if (title && titleGroup) {
    const path = titleGroup.querySelector('path');
    if (path) path.setAttribute('d', title.path);
    const text = titleGroup.querySelector('text');
    if (text) {
      text.setAttribute('x', title.x);
      text.setAttribute('y', title.y);
    }
    applied += 1;
  }

  root.StudioRegionRender = Object.freeze({ applied, style: R.style, version: R.version });
})(typeof globalThis !== 'undefined' ? globalThis : this);
