'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const R = require('../dist/studio-regions.js');

test('the manifest validates and keeps one entry per scene region', () => {
  assert.deepEqual(R.validate(), []);
  assert.equal(R.version, 1);
  assert.equal(R.style, 'style-v1');
  assert.deepEqual(R.viewBox, [1672, 941]);
  assert.deepEqual(R.regions.map((region) => region.id), ['ai-workspace', 'central-dispatch', 'input', 'create', 'review']);
});

test('station regions carry the DOM identity used by the panorama', () => {
  assert.equal(R.byId('central-dispatch').stationId, 'dispatch');
  assert.equal(R.byId('input').stationId, 'input');
  assert.equal(R.byId('create').stationId, 'create');
  assert.equal(R.byId('review').stationId, 'review');
  assert.equal(R.byId('ai-workspace').stationId, undefined, 'the console is not a station tag');
  assert.equal(R.byId('nope'), null);
});

test('the console keeps five four-point screens with mini cards', () => {
  const screens = R.overviewScreens('ai-workspace');
  assert.equal(screens.length, 5);
  for (const screen of screens) {
    assert.equal(screen.artPolygon.length, 4, screen.id);
    assert.equal(screen.hitPolygon.length, 4, screen.id);
    for (const key of ['x', 'y', 'w', 'h', 'skew', 'labelX', 'labelY']) {
      assert.ok(Number.isFinite(screen.mini[key]), `${screen.id}.mini.${key}`);
    }
  }
  const mini = R.miniGeometry();
  assert.equal(mini.length, 5);
  assert.deepEqual(mini[0], { x: 1152, y: 590, w: 53, h: 25, skew: -19, labelX: 1178, labelY: 574 });
});

test('the dispatch room keeps five percentage boxes plus a plaque row', () => {
  const screens = R.roomScreens('central-dispatch');
  assert.equal(screens.length, 5);
  for (const screen of screens) {
    for (const key of ['left', 'top', 'width', 'height', 'plaqueLeft']) {
      assert.match(screen[key], /^\d+(\.\d+)?%$/, `${screen.id}.${key}`);
    }
  }
  assert.equal(R.byId('central-dispatch').room.plaqueTop, '23.2%');
  assert.equal(R.roomScreens('input').length, 0);
});

test('geometry helpers keep the SVG attribute format', () => {
  assert.equal(R.points([[1, 2], [3, 4]]), '1,2 3,4');
  assert.equal(R.tagTransform({ x: 110, y: 140 }), 'translate(110 140)');
});

test('every region declares how missing data must read', () => {
  for (const region of R.regions) {
    assert.ok(region.source && typeof region.source.kind === 'string', region.id);
    if (region.source.kind !== 'none') assert.equal(region.source.empty, 'unknown', region.id);
  }
});
