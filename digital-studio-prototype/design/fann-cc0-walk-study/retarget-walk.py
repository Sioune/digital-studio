"""Create an isolated rotation-only retarget for visual research, not production."""
import json
import os
from pathlib import Path
import bpy
import numpy as np
from mathutils import Quaternion

root = Path(__file__).resolve().parents[2]
out = Path(__file__).resolve().parent
version = os.environ.get('FANN_WALK_VERSION', 'v2')
if version not in ('v1', 'v2', 'v3'):
    raise ValueError('Unknown version')
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=str(out / 'UAL1_Standard.glb'))
source = next(o for o in bpy.data.objects if o.type == 'ARMATURE')
source_objects = set(bpy.data.objects)
walk = bpy.data.actions['Walk_Formal_Loop']
walk.name = 'SOURCE_Walk_Formal_Loop'
bpy.ops.import_scene.gltf(filepath=str(root / 'dist/fann-3d.glb'))
target = next(o for o in bpy.data.objects if o.type == 'ARMATURE' and o not in source_objects)

mapping = {'pelvis': 'Hips', 'spine_01': 'Spine', 'spine_02': 'Spine1', 'spine_03': 'Spine2', 'neck_01': 'Neck', 'Head': 'Head'}
for short, side in [('l', 'Left'), ('r', 'Right')]:
    for src, dst in [('clavicle', 'Shoulder'), ('upperarm', 'Arm'), ('lowerarm', 'ForeArm'), ('hand', 'Hand'), ('thigh', 'UpLeg'), ('calf', 'Leg'), ('foot', 'Foot'), ('ball', 'ToeBase')]:
        mapping[f'{src}_{short}'] = side + dst
    for finger in ('index', 'middle', 'pinky', 'ring', 'thumb'):
        for i in range(1, 4):
            mapping[f'{finger}_{i:02d}_{short}'] = f'{side}Hand{finger.title()}{i}'
mapping = {s: 'mixamorig:' + d for s, d in mapping.items()}
assert all(s in source.data.bones and d in target.data.bones for s, d in mapping.items())
source.animation_data_create()
for tr in source.animation_data.nla_tracks:
    tr.mute = True
source.animation_data.action = walk
if walk.slots:
    source.animation_data.action_slot = walk.slots[0]
target.animation_data_create()
for tr in target.animation_data.nla_tracks:
    tr.mute = True
source_rest = {s: (source.matrix_world @ source.data.bones[s].matrix_local).to_quaternion() for s in mapping}
target_rest = {d: (target.matrix_world @ target.data.bones[d].matrix_local).to_quaternion() for d in mapping.values()}
target_world_inverse = target.matrix_world.to_quaternion().inverted()
idle = bpy.data.actions['Fann_Tech_Idle']
target.animation_data.action = idle
if idle.slots:
    target.animation_data.action_slot = idle.slots[0]
bpy.context.scene.frame_set(0)
bpy.context.view_layer.update()
upper = {s: d for s, d in mapping.items() if s.startswith(('clavicle_', 'upperarm_', 'lowerarm_', 'hand_', 'index_', 'middle_', 'pinky_', 'ring_', 'thumb_'))}
idle_world = {d: (target.matrix_world @ target.pose.bones[d].matrix).to_quaternion() for d in mapping.values()}
samples = {s: [] for s in upper}
for frame in range(32):
    bpy.context.scene.frame_set(frame)
    bpy.context.view_layer.update()
    for name in upper:
        samples[name].append(np.array((source.matrix_world @ source.pose.bones[name].matrix).to_quaternion()))
neutral = {}
for name, quats in samples.items():
    values = np.asarray(quats)
    _, vectors = np.linalg.eigh(values.T @ values)
    neutral[name] = Quaternion(vectors[:, -1].tolist())
target.animation_data.action = None
action = bpy.data.actions.new('Fann_CC0_FormalWalk_Research')
target.animation_data.action = action
last = {}
for frame in range(33):
    bpy.context.scene.frame_set(frame)
    bpy.context.view_layer.update()
    desired = {}
    for s, d in mapping.items():
        source_pose = (source.matrix_world @ source.pose.bones[s].matrix).to_quaternion()
        calibrated = version in ('v2', 'v3') and s in upper
        desired_world = source_pose @ (neutral[s].inverted() if calibrated else source_rest[s].inverted()) @ (idle_world[d] if calibrated else target_rest[d])
        if version == 'v3' and s.startswith(('thigh_', 'calf_', 'foot_', 'ball_')):
            desired_world = desired_world.slerp(idle_world[d], .30)
        desired[d] = target_world_inverse @ desired_world
    for name, world_pose in desired.items():
        bone = target.pose.bones[name]
        rest = target.data.bones[name].matrix_local.to_quaternion()
        if bone.parent:
            parent = bone.parent.name
            if parent not in desired:
                raise RuntimeError('Parent mapping missing: ' + parent)
            parent_rest = target.data.bones[parent].matrix_local.to_quaternion()
            rotation = (parent_rest.inverted() @ rest).inverted() @ (desired[parent].inverted() @ world_pose)
        else:
            rotation = rest.inverted() @ world_pose
        rotation.normalize()
        if name in last and rotation.dot(last[name]) < 0:
            rotation.negate()
        last[name] = rotation.copy()
        bone.rotation_mode = 'QUATERNION'
        bone.rotation_quaternion = rotation
        bone.keyframe_insert(data_path='rotation_quaternion', frame=frame, group=name)
for obj in source_objects:
    bpy.data.objects.remove(obj, do_unlink=True)
bpy.context.scene.frame_start, bpy.context.scene.frame_end = 0, 32
bpy.context.scene.render.fps = 24
bpy.context.scene.frame_set(0)
suffix = '' if version == 'v1' else '-' + version
bpy.ops.wm.save_as_mainfile(filepath=str(out / ('Fann-formal-walk-research' + suffix + '.blend')))
(out / ('retarget-report' + suffix + '.json')).write_text(json.dumps({'source_action': walk.name, 'target_action': action.name, 'frames': [0, 32], 'bones': len(mapping), 'upper_body': 'source motion around mean applied to original Fann idle orientation' if version in ('v2', 'v3') else 'rest-space mapping', 'lower_body': '30 percent blend toward Fann idle world orientation' if version == 'v3' else 'rest-space mapping', 'root_translation': 'not adapted', 'status': 'experimental; visual and contact checks required'}, indent=2), encoding='utf8')
print('FANN_CC0_RETARGET_SAVED')
