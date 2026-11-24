"""Compare foot-weighted evaluated vertices before and after arm adjustment."""
import importlib.util
import json
from pathlib import Path
import bpy
import numpy as np

here=Path(__file__).resolve().parent
spec=importlib.util.spec_from_file_location('character_render',here.parents[1]/'design/fann-clean-character/render_character.py')
lib=importlib.util.module_from_spec(spec);spec.loader.exec_module(lib)
versions={}
for version in ('v4','v6'):
    bpy.ops.wm.open_mainfile(filepath=str(here/f'Fann-formal-walk-research-{version}.blend'))
    rig=next(o for o in bpy.context.scene.objects if o.type=='ARMATURE' and 'mixamorig:Head' in o.data.bones)
    rig.animation_data.action=bpy.data.actions['Fann_CC0_FormalWalk_Research']
    if rig.animation_data.action.slots:rig.animation_data.action_slot=rig.animation_data.action.slots[0]
    objects=lib.character_meshes(rig); chosen={}
    for obj in objects:
        groups={g.index for g in obj.vertex_groups if any(g.name=='mixamorig:'+side+suffix for side in ('Left','Right') for suffix in ('Foot','ToeBase','Toe_End'))}
        ids=[v.index for v in obj.data.vertices if sum(g.weight for g in v.groups if g.group in groups)>.5]
        if ids:chosen[obj.name]=(obj,np.array(ids))
    if not chosen:raise RuntimeError('No foot mesh vertices')
    rows=[]
    for half in range(64):
        bpy.context.scene.frame_set(half//2,subframe=(half%2)*.5);bpy.context.view_layer.update()
        rows.append({name:lib.mesh_points(obj)[ids] for name,(obj,ids) in chosen.items()})
    versions[version]=rows
if versions['v4'][0].keys()!=versions['v6'][0].keys():raise RuntimeError('Foot object mismatch')
maximum=0;count=0
for a,b in zip(versions['v4'],versions['v6']):
    for name in a:
        if a[name].shape!=b[name].shape:raise RuntimeError('Foot topology mismatch')
        maximum=max(maximum,float(np.linalg.norm(a[name]-b[name],axis=1).max()));count+=len(a[name])
result={'scope':'same mesh foot and toe weighted vertices, 32 integer plus 32 half-frame samples, local animation without CSS scene movement','sampled_vertex_positions':count,'max_position_difference':maximum}
(here/'feet-v6-comparison.json').write_text(json.dumps(result,indent=2),encoding='utf8')
print('FEET_V6_COMPARISON',json.dumps(result))
