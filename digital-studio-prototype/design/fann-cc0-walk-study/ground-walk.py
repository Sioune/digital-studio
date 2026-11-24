"""Bake an experimental periodic vertical hip offset from Fann foot vertices."""
import importlib.util
import json
from pathlib import Path
import bpy
import numpy as np
from mathutils import Vector

here = Path(__file__).resolve().parent
root = here.parents[1]
spec = importlib.util.spec_from_file_location('character_render', root / 'design/fann-clean-character/render_character.py')
lib = importlib.util.module_from_spec(spec)
spec.loader.exec_module(lib)
bpy.ops.wm.open_mainfile(filepath=str(here / 'Fann-formal-walk-research-v3.blend'))
rig = next(o for o in bpy.context.scene.objects if o.type == 'ARMATURE' and 'mixamorig:Head' in o.data.bones)
meshes = lib.character_meshes(rig)
indices = {}
for obj in meshes:
    foot_groups = {g.index for g in obj.vertex_groups if any(g.name == 'mixamorig:' + side + suffix for side in ('Left', 'Right') for suffix in ('Foot', 'ToeBase', 'Toe_End'))}
    chosen = [v.index for v in obj.data.vertices if sum(g.weight for g in v.groups if g.group in foot_groups) > .5]
    if chosen:
        indices[obj.name] = np.asarray(chosen, dtype=int)
if not indices:
    raise RuntimeError('No weighted foot vertices')
def low():
    return min(float(lib.mesh_points(o)[indices[o.name], 2].min()) for o in meshes if o.name in indices)
lib.set_pose(rig, 'Fann_Tech_Idle')
floor = low()
action = bpy.data.actions['Fann_CC0_FormalWalk_Research']
rig.animation_data.action = action
if action.slots:
    rig.animation_data.action_slot = action.slots[0]
raw = []
for frame in range(32):
    bpy.context.scene.frame_set(frame)
    bpy.context.view_layer.update()
    raw.append(floor - low())
# Symmetric smoothing avoids fitting a single outlier or a sharp cycle seam.
smoothed = [(raw[(i-1)%32] + 2*raw[i] + raw[(i+1)%32]) / 4 for i in range(32)]
hip = rig.pose.bones['mixamorig:Hips']
armature_inverse = rig.matrix_world.inverted().to_3x3()
rest_inverse = hip.bone.matrix_local.to_quaternion().inverted()
for frame in range(33):
    bpy.context.scene.frame_set(frame)
    correction = smoothed[frame % 32]
    hip.location = rest_inverse @ (armature_inverse @ Vector((0, 0, correction)))
    hip.keyframe_insert(data_path='location', frame=frame, group=hip.name)
errors = []
for frame in range(32):
    bpy.context.scene.frame_set(frame)
    bpy.context.view_layer.update()
    errors.append(low()-floor)
report = {'method':'32 phase periodic smoothed foot vertex low-point, not physical contact', 'foot_vertices':{k:len(v) for k,v in indices.items()}, 'idle_floor':floor, 'raw_offset_range':[min(raw),max(raw)], 'fitted_error_range':[min(errors),max(errors)], 'corrections':smoothed}
(here / 'ground-v4-report.json').write_text(json.dumps(report, indent=2), encoding='utf8')
bpy.ops.wm.save_as_mainfile(filepath=str(here / 'Fann-formal-walk-research-v4.blend'))
print('FANN_GROUND_V4', json.dumps(report))
