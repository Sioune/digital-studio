import bpy,json,math
from pathlib import Path
from mathutils import Vector

HERE=Path(__file__).resolve().parent
rows=json.loads((HERE/'turn-analysis-right-v2.json').read_text(encoding='utf8'))
windows=json.loads((HERE/'foot-windows-right.json').read_text(encoding='utf8'))['windows']
byframe={r['frame']:r for r in rows}
groups=[]
for side in ('foot_left','foot_right'):
    for w in sorted((w for w in windows if w['side']==side),key=lambda w:w['start']):
        if groups and groups[-1]['side']==side and w['start']-groups[-1]['end']<=4:groups[-1]['end']=w['end']
        else:groups.append({'side':side,'start':w['start'],'end':w['end']})
groups.sort(key=lambda w:w['start'])
angle=math.radians(byframe[1]['fann']['heading_unwrapped']-byframe[1]['source']['heading_unwrapped']);c,s=math.cos(angle),math.sin(angle);scale=json.loads((HERE/'right-v2-metadata.json').read_text(encoding='utf8'))['scale']
def rotated(v):return Vector(((c*v[0]-s*v[1])*scale,(s*v[0]+c*v[1])*scale,0))
offsets={}
for g in groups:
    side=g['side'];start,end=g['start'],g['end'];anchor=byframe[start];anchor_s=anchor['source'][side];anchor_t=anchor['fann'][side]
    for frame in range(start,end+1):
        src=byframe[frame]['source'][side];dst=byframe[frame]['fann'][side]
        desired=Vector((anchor_t[0],anchor_t[1],0))+rotated((src[0]-anchor_s[0],src[1]-anchor_s[1]))
        if frame in offsets:raise RuntimeError('Support windows overlap')
        offsets[frame]=desired-Vector((dst[0],dst[1],0))
    tail=offsets[end].copy()
    for n in range(1,5):
        frame=end+n
        if frame>130 or frame in offsets:continue
        t=n/4;fade=1-(3*t*t-2*t*t*t);offsets[frame]=tail*fade

bpy.ops.wm.open_mainfile(filepath=str(HERE/'Fann-turn-right-v2.blend'))
scene=bpy.context.scene;rig=bpy.data.objects['Fann_Retarget_Trial'];hip=rig.pose.bones['mixamorig:Hips']
for frame,offset in sorted(offsets.items()):
    scene.frame_set(frame);bpy.context.view_layer.update();world=rig.matrix_world @ hip.matrix;world.translation+=offset;hip.matrix=rig.matrix_world.inverted() @ world;hip.keyframe_insert(data_path='location',frame=frame,group=hip.name)
scene.frame_start=50;scene.frame_end=130
bpy.ops.wm.save_as_mainfile(filepath=str(HERE/'Fann-turn-right-v3-stability-trial.blend'))
report={'method':'source ankle low-and-slow windows; hip horizontal offset follows scaled source ankle displacement, with 4-frame smooth release; not sole contact or production-ready','windows':groups,'max_hip_offset':max(v.length for v in offsets.values()),'offsets':{str(k):list(v) for k,v in offsets.items()}}
(HERE/'right-v3-stability-plan.json').write_text(json.dumps(report,indent=2),encoding='utf8')
print(json.dumps({'windows':groups,'max_hip_offset':report['max_hip_offset'],'frames_adjusted':len(offsets)}))
