'use strict';

// Replace embedded images while retaining the original mesh, skin and motion
// streams byte for byte. The candidate never needs a geometry re-export.
const fs = require('node:fs/promises');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');

function parseGlb(bytes) {
  assert.equal(bytes.readUInt32LE(0), 0x46546c67, 'Expected a GLB file');
  assert.equal(bytes.readUInt32LE(4), 2, 'Expected GLB version 2');
  assert.equal(bytes.readUInt32LE(8), bytes.length, 'Incomplete GLB file');
  const chunks = new Map();
  for (let offset = 12; offset < bytes.length;) {
    const length = bytes.readUInt32LE(offset);
    const type = bytes.readUInt32LE(offset + 4);
    assert.ok(offset + 8 + length <= bytes.length, 'Incomplete GLB chunk');
    chunks.set(type, bytes.subarray(offset + 8, offset + 8 + length));
    offset += 8 + length;
  }
  const json = JSON.parse(chunks.get(0x4e4f534a).toString('utf8').trim());
  const binary = chunks.get(0x004e4942);
  assert.ok(binary, 'Expected an embedded binary chunk');
  assert.equal(json.buffers.length, 1, 'Expected one embedded buffer');
  assert.equal(json.buffers[0].uri, undefined);
  return {json, binary};
}

function viewBytes(asset, index) {
  const view = asset.json.bufferViews[index];
  assert.equal(view.buffer, 0);
  const offset = view.byteOffset || 0;
  assert.ok(offset + view.byteLength <= asset.binary.length);
  return asset.binary.subarray(offset, offset + view.byteLength);
}

function encodeGlb(json, binary) {
  const jsonBytes = Buffer.from(JSON.stringify(json));
  const jsonChunk = Buffer.alloc(Math.ceil(jsonBytes.length / 4) * 4, 0x20);
  jsonBytes.copy(jsonChunk);
  const binaryChunk = Buffer.alloc(Math.ceil(binary.length / 4) * 4);
  binary.copy(binaryChunk);
  const result = Buffer.alloc(12 + 8 + jsonChunk.length + 8 + binaryChunk.length);
  result.writeUInt32LE(0x46546c67, 0);
  result.writeUInt32LE(2, 4);
  result.writeUInt32LE(result.length, 8);
  result.writeUInt32LE(jsonChunk.length, 12);
  result.writeUInt32LE(0x4e4f534a, 16);
  jsonChunk.copy(result, 20);
  const binaryHeader = 20 + jsonChunk.length;
  result.writeUInt32LE(binaryChunk.length, binaryHeader);
  result.writeUInt32LE(0x004e4942, binaryHeader + 4);
  binaryChunk.copy(result, binaryHeader + 8);
  return result;
}

function replaceImages(originalBytes, replacements) {
  const original = parseGlb(originalBytes);
  const json = structuredClone(original.json);
  const replacementViews = new Map();
  for (const [index, image] of replacements) {
    const target = json.images[index];
    assert.ok(target && Number.isInteger(target.bufferView), 'Expected an embedded image');
    assert.ok(Buffer.isBuffer(image.bytes) && image.bytes.length, 'Expected image bytes');
    assert.ok(!replacementViews.has(target.bufferView), 'Image buffer view is shared');
    replacementViews.set(target.bufferView, image.bytes);
    target.mimeType = image.mimeType;
  }
  // Geometry and animation views must never share a replaced image view.
  for (const accessor of json.accessors) {
    assert.ok(!replacementViews.has(accessor.bufferView));
    if (accessor.sparse) {
      assert.ok(!replacementViews.has(accessor.sparse.indices.bufferView));
      assert.ok(!replacementViews.has(accessor.sparse.values.bufferView));
    }
  }
  const pieces = [];
  let offset = 0;
  for (const [index, view] of json.bufferViews.entries()) {
    const padding = (4 - offset % 4) % 4;
    if (padding) pieces.push(Buffer.alloc(padding));
    offset += padding;
    const bytes = replacementViews.get(index) || viewBytes(original, index);
    view.byteOffset = offset;
    view.byteLength = bytes.length;
    pieces.push(bytes);
    offset += bytes.length;
  }
  json.buffers[0].byteLength = offset;
  const candidate = encodeGlb(json, Buffer.concat(pieces));
  const parsed = parseGlb(candidate);
  for (const field of ['accessors', 'meshes', 'nodes', 'skins', 'animations', 'scenes', 'scene']) {
    assert.deepEqual(parsed.json[field], original.json[field], field + ' changed');
  }
  let preservedViews = 0;
  for (let index = 0; index < json.bufferViews.length; index++) {
    if (replacementViews.has(index)) continue;
    assert.ok(viewBytes(parsed, index).equals(viewBytes(original, index)), 'Binary view changed');
    preservedViews++;
  }
  return {bytes: candidate, report: {
    source_sha256: crypto.createHash('sha256').update(originalBytes).digest('hex'),
    candidate_sha256: crypto.createHash('sha256').update(candidate).digest('hex'),
    source_bytes: originalBytes.length,
    candidate_bytes: candidate.length,
    replaced_image_indices: [...replacements.keys()],
    preserved_binary_views: preservedViews,
    geometry_skin_animation_metadata_equal: true,
    other_binary_views_byte_identical: true,
  }};
}

async function main(args) {
  const [sourcePath, outputPath, ...imageArguments] = args;
  assert.ok(sourcePath && outputPath && imageArguments.length, 'Use source.glb candidate.glb imageIndex=texture.png');
  const replacements = new Map();
  for (const entry of imageArguments) {
    const separator = entry.indexOf('=');
    const index = Number(entry.slice(0, separator));
    assert.ok(separator > 0 && Number.isInteger(index) && index >= 0);
    const imagePath = entry.slice(separator + 1);
    const mimeType = /\.jpe?g$/i.test(imagePath) ? 'image/jpeg' : 'image/png';
    replacements.set(index, {bytes: await fs.readFile(imagePath), mimeType});
  }
  const result = replaceImages(await fs.readFile(sourcePath), replacements);
  await fs.writeFile(outputPath, result.bytes);
  await fs.writeFile(outputPath + '.json', JSON.stringify(result.report, null, 2) + '\n');
  console.log(JSON.stringify(result.report));
}

if (require.main === module) main(process.argv.slice(2)).catch(error => {console.error(error.message); process.exitCode = 1;});
module.exports = {parseGlb, viewBytes, replaceImages};
