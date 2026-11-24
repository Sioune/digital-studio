"""Export isolated walk research to inspectable GLB; never replace formal asset."""
from pathlib import Path
import os
import bpy
here = Path(__file__).resolve().parent
version=os.environ.get('FANN_WALK_EXPORT','v4')
if version not in ('v4','v6'): raise ValueError('Unknown candidate')
bpy.ops.wm.open_mainfile(filepath=str(here / f'Fann-formal-walk-research-{version}.blend'))
rig = next(o for o in bpy.context.scene.objects if o.type == 'ARMATURE' and 'mixamorig:Head' in o.data.bones)
for track in rig.animation_data.nla_tracks:
    track.mute = True
action = bpy.data.actions['Fann_CC0_FormalWalk_Research']
rig.animation_data.action = action
if action.slots:
    rig.animation_data.action_slot = action.slots[0]
bpy.ops.object.select_all(action='DESELECT')
rig.select_set(True)
bpy.context.view_layer.objects.active = rig
for obj in bpy.context.scene.objects:
    if obj.type == 'MESH' and any(m.type == 'ARMATURE' and m.object == rig for m in obj.modifiers):
        obj.select_set(True)
bpy.ops.export_scene.gltf(filepath=str(here / f'donor-{version}.glb'), export_format='GLB', use_selection=True,
                          export_animations=True, export_animation_mode='ACTIONS', export_frame_range=True)
print('FANN_WALK_DONOR_EXPORTED')
