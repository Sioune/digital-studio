import importlib.util
import json
from pathlib import Path
import bpy
import numpy as np

here = Path(__file__).resolve().parent
root = here.parents[1]
spec = importlib.util.spec_from_file_location('character_render', root / 'design/fann-clean-character/render_character.py')
lib = importlib.util.module_from_spec(spec)
spec.loader.exec_module(lib)
report = {}
for version in ('v2', 'v3'):
    bpy.ops.wm.open_mainfile(filepath=str(here / f'Fann-formal-walk-research-{version}.blend'))
    rig = next(o for o in bpy.context.scene.objects if o.type == 'ARMATURE' and 'mixamorig:Head' in o.data.bones)
    meshes = lib.character_meshes(rig)
    lib.set_pose(rig, 'Fann_Tech_Idle')
    floor = min(float(lib.mesh_points(o)[:, 2].min()) for o in meshes)
    action = bpy.data.actions['Fann_CC0_FormalWalk_Research']
    rig.animation_data.action = action
    if action.slots:
        rig.animation_data.action_slot = action.slots[0]
    samples = []
    for frame in range(33):
        bpy.context.scene.frame_set(frame)
        bpy.context.view_layer.update()
        low = min(float(lib.mesh_points(o)[:, 2].min()) for o in meshes)
        l = rig.matrix_world @ rig.pose.bones['mixamorig:LeftFoot'].head
        r = rig.matrix_world @ rig.pose.bones['mixamorig:RightFoot'].head
        samples.append({'frame': frame, 'lowest_minus_idle_floor': low - floor, 'ankle_separation': (l-r).length})
    report[version] = {'idle_floor': floor, 'lowest_range': [min(s['lowest_minus_idle_floor'] for s in samples), max(s['lowest_minus_idle_floor'] for s in samples)], 'ankle_separation_range': [min(s['ankle_separation'] for s in samples), max(s['ankle_separation'] for s in samples)], 'samples': samples}
(here / 'walk-measurements.json').write_text(json.dumps(report, indent=2), encoding='utf8')
print('FANN_WALK_MEASURE', json.dumps({k: {x:v[x] for x in ('lowest_range','ankle_separation_range')} for k,v in report.items()}))
