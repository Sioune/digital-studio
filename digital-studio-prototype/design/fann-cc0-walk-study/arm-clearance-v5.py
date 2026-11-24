"""Create a small outward shoulder adjustment in an isolated action copy."""
from pathlib import Path
import math
import os
import bpy
from mathutils import Matrix, Vector

here = Path(__file__).resolve().parent
version = os.environ.get('FANN_ARM_VERSION', 'v5')
if version not in ('v5', 'v6'): raise ValueError('Unknown arm study version')
angle = 4 if version == 'v5' else 7
bpy.ops.wm.open_mainfile(filepath=str(here / 'Fann-formal-walk-research-v4.blend'))
rig = next(o for o in bpy.context.scene.objects if o.type == 'ARMATURE' and 'mixamorig:Head' in o.data.bones)
action = bpy.data.actions['Fann_CC0_FormalWalk_Research']
rig.animation_data.action = action
if action.slots:
    rig.animation_data.action_slot = action.slots[0]

# Rotate each shoulder around the character's front/back direction. Determine
# sign geometrically so the wrist moves away from the body on both sides.
scene = bpy.context.scene
samples = {}
for frame in range(33):
    scene.frame_set(frame)
    bpy.context.view_layer.update()
    left = rig.matrix_world @ rig.pose.bones['mixamorig:LeftArm'].head
    right = rig.matrix_world @ rig.pose.bones['mixamorig:RightArm'].head
    lateral = (left-right).normalized()
    up = (rig.matrix_world.to_3x3() @ Vector((0,0,1))).normalized()
    forward = lateral.cross(up).normalized()
    for side, outward in [('Left', lateral), ('Right', -lateral)]:
        bone = rig.pose.bones['mixamorig:'+side+'Arm']
        wrist = rig.matrix_world @ rig.pose.bones['mixamorig:'+side+'Hand'].head
        pivot = rig.matrix_world @ bone.head
        sign = 1 if forward.cross(wrist-pivot).dot(outward) > 0 else -1
        rotation = Matrix.Rotation(sign*math.radians(angle), 4, forward)
        original = rig.matrix_world @ bone.matrix
        desired = Matrix.Translation(pivot) @ rotation @ Matrix.Translation(-pivot) @ original
        samples[(frame,side)] = rig.matrix_world.inverted() @ desired
for frame in range(33):
    scene.frame_set(frame)
    for side in ('Left','Right'):
        bone = rig.pose.bones['mixamorig:'+side+'Arm']
        bone.matrix = samples[(frame,side)]
        bone.rotation_mode = 'QUATERNION'
        bone.keyframe_insert(data_path='rotation_quaternion', frame=frame, group=bone.name)
    bpy.context.view_layer.update()
scene.frame_set(0)
bpy.ops.wm.save_as_mainfile(filepath=str(here / f'Fann-formal-walk-research-{version}.blend'))
print(f'{version.upper()}_SAVED')
