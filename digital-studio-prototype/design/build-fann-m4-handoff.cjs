const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const root = path.resolve(__dirname, '..');
const dest = path.join(__dirname, 'Fann-M4-免费制作交接-20261114');
const files = [
 ['design/Fann-人物设计概念-v1.png', 'references/Fann-人物设计概念-v1.png'],
 ['design/Fann-三维建模参考-A姿-v1.png', 'references/Fann-三维建模参考-A姿-v1.png'],
 ['design/工作室-真实五屏与Fann-20261111.jpg', 'references/工作室场景上下文-历史截图.jpg'],
 ['dist/fann-3d.glb', 'baseline/fann-3d.glb'],
 ['dist/fann-3d.js', 'baseline/fann-3d.js'],
 ['dist/fann-motion-controller.js', 'baseline/fann-motion-controller.js'],
 ['dist/fann-travel-timing.js', 'baseline/fann-travel-timing.js'],
 ['design/fann-clean-character/candidate-v2/Fann-clean-assembled.blend', 'editable-source/Fann-clean-assembled.blend'],
 ['design/fann-clean-base-research/clean-pbr-v2/Fann-clean-pbr-v2.blend', 'editable-source/Fann-clean-pbr-v2.blend'],
 ['design/fann-clean-character/asset-contract.json', 'provenance/existing-candidate-asset-contract.json'],
 ['design/fann-clean-character/garment-plan.md', 'provenance/existing-garment-plan.md'],
 ['design/fann-clean-base-research/README.md', 'provenance/existing-body-source.md'],
 ['design/fann-clean-base-research/LICENSE.md', 'provenance/MPFB-LICENSE.md'],
 ['design/fann-clean-base-research/LICENSE.ASSETS.md', 'provenance/MPFB-LICENSE.ASSETS.md'],
 ['design/fann-clean-base-research/LICENSE.CODE.md', 'provenance/MPFB-LICENSE.CODE.md'],
 ['design/fann-clean-base-research/select-assets/selected-assets-contract.json', 'provenance/existing-selected-assets.json'],
];
for (const [src, target] of files) {
 const out = path.join(dest, target);
 fs.mkdirSync(path.dirname(out), { recursive: true });
 fs.copyFileSync(path.join(root, src), out);
}
const digest = b => crypto.createHash('sha256').update(b).digest('hex');
const b = fs.readFileSync(path.join(dest, 'baseline/fann-3d.glb'));
if (b.readUInt32LE(0) !== 0x46546c67) throw Error('Invalid GLB header');
const j = JSON.parse(b.subarray(20, 20 + b.readUInt32LE(12)).toString());
const snapshot = {
 captured_date: '2026-11-14', source: 'dist/fann-3d.glb', bytes: b.length, sha256: digest(b),
 generator: j.asset.generator, meshes: j.meshes.length,
 skins: j.skins.map(s => ({name: s.name, joints: s.joints.length})),
 morph_targets: j.meshes.reduce((a, m) => a + Math.max(0, ...m.primitives.map(p => p.targets?.length || 0)), 0),
 clips: j.animations.map(a => ({name: a.name, channels: a.channels.length})),
 existing_three_revision: '183',
 source_inspection: {host: 'Windows', blender: '5.1.2', files: [
  {file: 'editable-source/Fann-clean-assembled.blend', objects: 24, file_images: 13, packed_file_images: 13},
  {file: 'editable-source/Fann-clean-pbr-v2.blend', file_images: 5, packed_file_images: 5}
 ], saved_or_modified: false},
 mac_validation: 'pending', user_visual_approval: 'pending'
};
fs.writeFileSync(path.join(dest, 'baseline/结构与打包检查.json'), JSON.stringify(snapshot, null, 2) + '\n');
const inventory = [];
function walk(dir) {
 for (const entry of fs.readdirSync(dir, {withFileTypes: true})) {
  const full = path.join(dir, entry.name);
  if (entry.isDirectory()) walk(full);
  else {
   const rel = path.relative(dest, full).split(path.sep).join('/');
   if (rel === '文件清单.json') continue;
   const data = fs.readFileSync(full);
   inventory.push({path: rel, bytes: data.length, sha256: digest(data)});
  }
 }
}
walk(dest);
inventory.sort((a,b) => a.path.localeCompare(b.path));
const manifest = {format: 1, date: '2026-11-14', note: 'One-time transfer inventory; excludes this manifest itself. No credentials or runtime environment included.', file_count_excluding_manifest: inventory.length, total_bytes_excluding_manifest: inventory.reduce((a, f) => a + f.bytes, 0), files: inventory};
fs.writeFileSync(path.join(dest, '文件清单.json'), JSON.stringify(manifest, null, 2) + '\n');
console.log(JSON.stringify({folder: dest, files: inventory.length + 1, size_mb: manifest.total_bytes_excluding_manifest / 1e6, current_model: snapshot.sha256}, null, 2));
