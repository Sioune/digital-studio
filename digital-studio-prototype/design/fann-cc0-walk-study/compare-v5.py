"""Compare v4 and v5 joint locations; not a surface collision test."""
import json
from pathlib import Path
import bpy

here=Path(__file__).resolve().parent
samples={}
for version in ('v4','v5'):
    bpy.ops.wm.open_mainfile(filepath=str(here/f'Fann-formal-walk-research-{version}.blend'))
    rig=next(o for o in bpy.context.scene.objects if o.type=='ARMATURE' and 'mixamorig:Head' in o.data.bones)
    action=bpy.data.actions['Fann_CC0_FormalWalk_Research']
    rig.animation_data.action=action
    if action.slots: rig.animation_data.action_slot=action.slots[0]
    rows=[]
    for frame in range(32):
        bpy.context.scene.frame_set(frame);bpy.context.view_layer.update()
        def pt(name): return rig.matrix_world @ rig.pose.bones['mixamorig:'+name].head
        left,right=pt('LeftArm'),pt('RightArm'); lateral=(left-right).normalized(); center=(left+right)/2
        rows.append({'left_out':(pt('LeftHand')-center).dot(lateral),'right_out':(pt('RightHand')-center).dot(-lateral),
                     'feet':[list(pt('LeftFoot')),list(pt('RightFoot'))]})
    samples[version]=rows
change={side:[samples['v5'][i][side]-samples['v4'][i][side] for i in range(32)] for side in ('left_out','right_out')}
feet=max(sum((a-b)**2 for a,b in zip(samples['v4'][i]['feet'][s],samples['v5'][i]['feet'][s]))**.5 for i in range(32) for s in (0,1))
report={'scope':'joint centers only; not mesh collision, sleeve deformation or scene ground','wrist_outward_delta':{k:{'min':min(v),'max':max(v),'mean':sum(v)/len(v)} for k,v in change.items()},'foot_joint_max_delta':feet}
(here/'arm-v5-comparison.json').write_text(json.dumps(report,indent=2),encoding='utf8')
print(json.dumps(report))
