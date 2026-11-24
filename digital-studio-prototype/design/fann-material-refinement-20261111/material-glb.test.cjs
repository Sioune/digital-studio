'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {parseGlb, viewBytes, replaceImages} = require('./material-glb.cjs');

const originalBytes = fs.readFileSync(path.join(__dirname, '../../dist/fann-3d.glb'));
const original = parseGlb(originalBytes);

test('repacking a texture preserves every mesh, skin and animation stream byte for byte', () => {
  const image = original.json.images[0];
  const result = replaceImages(originalBytes, new Map([[0, {
    bytes: viewBytes(original, image.bufferView), mimeType: image.mimeType,
  }]]));
  const candidate = parseGlb(result.bytes);
  assert.ok(result.report.other_binary_views_byte_identical);
  assert.ok(result.report.geometry_skin_animation_metadata_equal);
  assert.deepEqual(candidate.json.meshes, original.json.meshes);
  assert.deepEqual(candidate.json.animations, original.json.animations);
  for (const accessor of original.json.accessors) {
    if (accessor.bufferView === undefined) continue;
    assert.ok(viewBytes(candidate, accessor.bufferView).equals(viewBytes(original, accessor.bufferView)));
  }
});

test('different texture lengths update aligned buffer views without moving data inside geometry streams', () => {
  const image = original.json.images[0];
  const secondImage = original.json.images[1];
  const replacement = viewBytes(original, secondImage.bufferView);
  const result = replaceImages(originalBytes, new Map([[0, {bytes: replacement, mimeType: secondImage.mimeType}]]));
  const candidate = parseGlb(result.bytes);
  assert.equal(candidate.json.bufferViews[image.bufferView].byteLength, replacement.length);
  assert.ok(viewBytes(candidate, image.bufferView).equals(replacement));
  assert.ok(candidate.json.bufferViews.every(view => (view.byteOffset || 0) % 4 === 0));
  assert.equal(result.report.preserved_binary_views, original.json.bufferViews.length - 1);
});

test('a missing image and an incomplete input fail before producing a model', () => {
  assert.throws(() => replaceImages(originalBytes, new Map([[9999, {bytes: Buffer.from('x'), mimeType: 'image/png'}]])));
  assert.throws(() => parseGlb(originalBytes.subarray(0, originalBytes.length - 4)));
});
