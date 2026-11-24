"""Sample imported bone world transforms without modifying either GLB."""
import argparse
import json
from pathlib import Path
import sys

import bpy

parser = argparse.ArgumentParser()
parser.add_argument('--model', required=True, type=Path)
parser.add_argument('--output', required=True, type=Path)
args = parser.parse_args(sys.argv[sys.argv.index('--') + 1:])
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=str(args.model.resolve()))
rig = next(obj for obj in bpy.data.objects if obj.type == 'ARMATURE')
tracks = rig.animation_data.nla_tracks
for track in tracks:
    track.mute = True
result = {'model': str(args.model.resolve()), 'clips': {}}
for name in ['Fann_Tech_Idle', 'Fann_Tech_Walk_InPlace', 'Fann_Talk']:
    action = bpy.data.actions[name]
    rig.animation_data.action = action
    if action.slots:
        rig.animation_data.action_slot = action.slots[0]
    start, end = action.frame_range
    samples = []
    for i in range(9):
        frame = start + (end - start) * i / 8
        integer = int(frame)
        bpy.context.scene.frame_set(integer, subframe=frame - integer)
        bpy.context.view_layer.update()
        bones = {bone.name: list(rig.matrix_world @ bone.head) for bone in rig.pose.bones}
        samples.append({'frame': frame, 'bones': bones})
    result['clips'][name] = samples
    rig.animation_data.action = None
args.output.parent.mkdir(parents=True, exist_ok=True)
args.output.write_text(json.dumps(result, ensure_ascii=False, indent=2), encoding='utf-8')
print('POSE_SAMPLES_COMPLETE', flush=True)
