import bpy,json,math
from pathlib import Path

HERE=Path(__file__).resolve().parent
def inspect(name):
    bpy.ops.wm.open_mainfile(filepath=str(HERE/name));scene=bpy.context.scene;rig=bpy.data.objects['Fann_Retarget_Trial'];result=[]
    def point(n):return rig.matrix_world @ rig.pose.bones['mixamorig:'+n].head
    for frame in range(50,131):
        scene.frame_set(frame);bpy.context.view_layer.update();down=(point('Hips')-point('Head')).normalized()
        row={'frame':frame}
        for side in ('Left','Right'):
            arm=(point(side+'Hand')-point(side+'Arm')).normalized();row[side]=math.degrees(arm.angle(down))
        result.append(row)
    return result
before=inspect('Fann-turn-right-v1.blend');after=inspect('Fann-turn-right-v2.blend')
report={'scope':'angle between shoulder-to-hand vector and head-to-hip down direction; 50–130 frames; geometric proxy for arm openness, not a collision or naturalness test','v1':before,'v2':after}
(HERE/'right-arm-comparison.json').write_text(json.dumps(report,indent=2),encoding='utf8')
for side in ('Left','Right'):
    x=[r[side] for r in before];y=[r[side] for r in after];print(side,json.dumps({'v1_mean':sum(x)/len(x),'v2_mean':sum(y)/len(y),'v1_max':max(x),'v2_max':max(y)}))
