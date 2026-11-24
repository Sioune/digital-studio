import bpy, json
from pathlib import Path

root = Path(__file__).resolve().parents[2]
for label, name in [('source', 'design/fann-cc0-walk-study/UAL1_Standard.glb'), ('target', 'dist/fann-3d.glb')]:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(root / name))
    rigs = [x for x in bpy.data.objects if x.type == 'ARMATURE']
    print('FANN_ASSET_INFO', json.dumps({'asset': label, 'rigs': [(x.name, len(x.data.bones)) for x in rigs], 'fps': bpy.context.scene.render.fps, 'actions': [(x.name, list(x.frame_range)) for x in bpy.data.actions]}, ensure_ascii=False))
