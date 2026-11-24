"""Compare half-frame samples, excluded from the v4 height fit."""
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
for version in ('v3', 'v4'):
    bpy.ops.wm.open_mainfile(filepath=str(here / f'Fann-formal-walk-research-{version}.blend'))
    rig = next(o for o in bpy.context.scene.objects if o.type == 'ARMATURE' and 'mixamorig:Head' in o.data.bones)
    meshes = lib.character_meshes(rig)
    indices = {}
    for obj in meshes:
        groups = {g.index for g in obj.vertex_groups if any(g.name == 'mixamorig:' + side + suffix for side in ('Left', 'Right') for suffix in ('Foot', 'ToeBase', 'Toe_End'))}
        chosen = [v.index for v in obj.data.vertices if sum(g.weight for g in v.groups if g.group in groups) > .5]
        if chosen:
            indices[obj.name] = np.asarray(chosen, dtype=int)
    if not indices:
        raise RuntimeError('No foot vertices')
    def low():
        return min(float(lib.mesh_points(o)[indices[o.name], 2].min()) for o in meshes if o.name in indices)
    lib.set_pose(rig, 'Fann_Tech_Idle')
    floor = low()
    action = bpy.data.actions['Fann_CC0_FormalWalk_Research']
    rig.animation_data.action = action
    if action.slots:
        rig.animation_data.action_slot = action.slots[0]
    errors = []
    for frame in range(32):
        bpy.context.scene.frame_set(frame, subframe=.5)
        bpy.context.view_layer.update()
        errors.append(low()-floor)
    report[version] = {'min':min(errors), 'max':max(errors), 'mean_abs':float(np.mean(np.abs(errors))), 'errors':errors}
(here / 'ground-holdout-report.json').write_text(json.dumps(report, indent=2), encoding='utf8')
print('FANN_GROUND_HOLDOUT', json.dumps({k:{x:v[x] for x in ('min','max','mean_abs')} for k,v in report.items()}))
