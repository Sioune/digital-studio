import bpy, json, math
from pathlib import Path
from mathutils import Vector

HERE=Path(__file__).resolve().parent
bpy.ops.wm.open_mainfile(filepath=str(HERE/'Fann-turn-left-v6-stability-trial.blend'))
scene=bpy.context.scene
target=bpy.data.objects['Fann_Retarget_Trial']
bpy.ops.import_anim.bvh(filepath=str(HERE/'turn-left.bvh'),global_scale=.01,frame_start=1,use_fps_scale=False,update_scene_fps=False)
source=next(o for o in scene.objects if o.type=='ARMATURE' and o!=target)
def position(rig,name):return rig.matrix_world @ rig.pose.bones[name].head
def sample(rig,hips,head,left_leg,right_leg,left_foot,right_foot):
    h=position(rig,hips);up=(position(rig,head)-h).normalized()
    lateral=position(rig,left_leg)-position(rig,right_leg);lateral=(lateral-up*lateral.dot(up)).normalized()
    forward=lateral.cross(up).normalized()
    return {'hip':list(h),'heading':math.degrees(math.atan2(forward.y,forward.x)),
            'foot_left':list(position(rig,left_foot)),'foot_right':list(position(rig,right_foot)),'up':list(up)}
frames=[]
for frame in range(1,160):
    scene.frame_set(frame);bpy.context.view_layer.update()
    frames.append({'frame':frame,
      'source':sample(source,'Hips','Head','UpperLeg_L','UpperLeg_R','Foot_L','Foot_R'),
      'fann':sample(target,'mixamorig:Hips','mixamorig:Head','mixamorig:LeftUpLeg','mixamorig:RightUpLeg','mixamorig:LeftFoot','mixamorig:RightFoot')})
for kind in ('source','fann'):
    unwrapped=frames[0][kind]['heading']
    frames[0][kind]['heading_unwrapped']=unwrapped
    for prev,row in zip(frames,frames[1:]):
        delta=(row[kind]['heading']-prev[kind]['heading']+180)%360-180
        unwrapped+=delta;row[kind]['heading_unwrapped']=unwrapped
(HERE/'turn-analysis-v6.json').write_text(json.dumps(frames,indent=2),encoding='utf8')
print(json.dumps([{'frame':f['frame'],'source_heading':round(f['source']['heading_unwrapped'],1),'target_heading':round(f['fann']['heading_unwrapped'],1),'target_hip':list(map(lambda n:round(n,3),f['fann']['hip']))} for f in frames if f['frame'] in (1,20,40,60,80,100,120,140,159)]))
