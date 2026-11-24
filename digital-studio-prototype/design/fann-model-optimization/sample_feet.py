"""Save sampled evaluated foot-region vertices for comparison of two GLBs."""
import argparse
import json
from pathlib import Path
import sys

import bpy
import numpy as np

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'fann-pixal3d-rig'))
from rig_candidate import world_vertices

parser = argparse.ArgumentParser()
parser.add_argument('--model', required=True, type=Path)
parser.add_argument('--output', required=True, type=Path)
args = parser.parse_args(sys.argv[sys.argv.index('--') + 1:])
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=str(args.model.resolve()))
rig = next(obj for obj in bpy.data.objects if obj.type == 'ARMATURE')
meshes = [obj for obj in bpy.data.objects if obj.type == 'MESH' and any(m.type == 'ARMATURE' and m.object == rig for m in obj.modifiers)]
for track in rig.animation_data.nla_tracks:
    track.mute = True
action = bpy.data.actions['Fann_Tech_Walk_InPlace']
rig.animation_data.action = action
if action.slots:
    rig.animation_data.action_slot = action.slots[0]
result = {}
for frame in [0, 8, 16, 24, 32]:
    bpy.context.scene.frame_set(frame)
    bpy.context.view_layer.update()
    parts = []
    for mesh in meshes:
        pts = world_vertices(mesh, evaluated=True)
        if not np.isfinite(pts).all():
            raise ValueError('Non-finite geometry')
        parts.append(pts[pts[:, 2] < .20].astype(np.float32))
    result[f'frame_{frame}'] = np.concatenate(parts)
    print('SAMPLED_FRAME', frame, len(result[f'frame_{frame}']), flush=True)
args.output.parent.mkdir(parents=True, exist_ok=True)
np.savez_compressed(args.output, **result)
print('FOOT_SAMPLES_COMPLETE', flush=True)
