"""Estimate potential stop phases from left/right low-point crossings."""
import importlib.util,json
from pathlib import Path
import bpy
import numpy as np

here=Path(__file__).resolve().parent
spec=importlib.util.spec_from_file_location('character_render',here.parents[1]/'design/fann-clean-character/render_character.py')
lib=importlib.util.module_from_spec(spec);spec.loader.exec_module(lib)
bpy.ops.wm.open_mainfile(filepath=str(here/'Fann-formal-walk-research-v6.blend'))
rig=next(o for o in bpy.context.scene.objects if o.type=='ARMATURE' and 'mixamorig:Head' in o.data.bones)
objects=lib.character_meshes(rig); indices={}
for obj in objects:
    for side in ('Left','Right'):
        groups={g.index for g in obj.vertex_groups if g.name in ['mixamorig:'+side+s for s in ('Foot','ToeBase','Toe_End')]}
        chosen=np.array([v.index for v in obj.data.vertices if sum(g.weight for g in v.groups if g.group in groups)>.5],dtype=int)
        if len(chosen):indices[(obj.name,side)]=chosen
if not all(any(k[1]==side for k in indices) for side in ('Left','Right')):raise RuntimeError('Missing foot mesh')
rig.animation_data.action=bpy.data.actions['Fann_CC0_FormalWalk_Research']
if rig.animation_data.action.slots:rig.animation_data.action_slot=rig.animation_data.action.slots[0]
values=[]
for step in range(128):
    bpy.context.scene.frame_set(step//4,subframe=(step%4)/4);bpy.context.view_layer.update()
    points={o.name:lib.mesh_points(o) for o in objects}
    values.append({side:min(float(points[name][idx,2].min()) for (name,s),idx in indices.items() if s==side) for side in ('Left','Right')})
cross=[]
for i,a in enumerate(values):
    b=values[(i+1)%len(values)]; da=a['Left']-a['Right'];db=b['Left']-b['Right']
    if da*db<0:
        t=abs(da)/(abs(da)+abs(db));cross.append({'phase':((i+t)/128)%1,'height':a['Left']+(b['Left']-a['Left'])*t,'bracket':[i,(i+1)%128]})
report={'scope':'weighted shoe minimum-height crossings, 128 samples; heuristic only, not evidence of flat foot or natural stop','crossings':cross,'samples':values}
(here/'stop-phase-v6.json').write_text(json.dumps(report,indent=2),encoding='utf8')
print('STOP_PHASE_V6',json.dumps(cross))
