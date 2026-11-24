"""Offline idle/walk pose blend experiment; not a Three.js runtime test."""
import json, math, os, sys
from pathlib import Path
import bpy
import numpy as np
from mathutils import Matrix

HERE=Path(__file__).resolve().parent
sys.path.insert(0,str(HERE.parent/'fann-pixal3d-rig'))
from measure_stride import sample_pose, foot_vertices, gltf_points
from rig_candidate import world_vertices, file_hash

model=HERE/'fann-leg-study.glb'
cal=json.loads((HERE/'leg-selected-calibration.json').read_text(encoding='utf8'))
if file_hash(model)!=cal['source_model_sha256']:raise ValueError('Calibration does not match model')
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=str(model))
rig=next(o for o in bpy.data.objects if o.type=='ARMATURE')
mesh=next(o for o in bpy.data.objects if o.type=='MESH' and any(m.type=='ARMATURE' and m.object==rig for m in o.modifiers))
rig.data.pose_position='REST';bpy.context.view_layer.update()
ground=float(gltf_points(world_vertices(mesh,evaluated=True))[:,1].min())
rig.data.pose_position='POSE';ids={s:foot_vertices(mesh,s) for s in ('Left','Right')}
idle=bpy.data.actions['Fann_Tech_Idle'];walk=bpy.data.actions['Fann_Tech_Walk_InPlace']
def capture(action,phase):
    points=sample_pose(rig,mesh,action,phase)
    values={b.name:b.matrix_basis.decompose() for b in rig.pose.bones}
    return values,float(min(points[indices,1].min() for indices in ids.values())-ground)
def apply_mix(a,b,weight):
    rig.animation_data.action=None
    for bone in rig.pose.bones:
        pa,qa,sa=a[bone.name];pb,qb,sb=b[bone.name]
        bone.matrix_basis=Matrix.LocRotScale(pa.lerp(pb,weight),qa.slerp(qb,weight),sa.lerp(sb,weight))
    bpy.context.view_layer.update()
    points=gltf_points(world_vertices(mesh,evaluated=True))
    return float(min(points[indices,1].min() for indices in ids.values())-ground)
def correction(phase):
    p=phase*64;i=math.floor(p);f=p-i;values=cal['ground_correction']
    return values[i%64]*(1-f)+values[(i+1)%64]*f
idle_phase=float(os.environ.get('FANN_IDLE_PHASE','0'))
if not 0<=idle_phase<1:raise ValueError('Idle phase must be in [0,1)')
idle_pose,idle_height=capture(idle,idle_phase)
rows=[];end_error=[]
samples=int(os.environ.get('FANN_BLEND_SAMPLES','32'))
weights=tuple(float(w) for w in os.environ.get('FANN_BLEND_WEIGHTS','0,.25,.5,.75,1').split(','))
if samples<8 or not weights or any(w<0 or w>1 for w in weights):raise ValueError('Invalid sample settings')
for i in range(samples):
    phase=i/samples;walk_pose,walk_height=capture(walk,phase)
    for w in weights:
        y=apply_mix(idle_pose,walk_pose,w);lift=correction(phase)*w
        rows.append({'phase':phase,'weight':w,'raw':y,'corrected':y+lift,'lift':lift})
        if w==0:end_error.append(abs(y-idle_height))
        if w==1:end_error.append(abs(y-walk_height))
if end_error and max(end_error)>1e-5:raise ValueError('Pose mixing endpoints differ from source actions: '+str(max(end_error)))
def stats(vals):return {'min':min(vals),'max':max(vals),'mean_abs':sum(abs(x) for x in vals)/len(vals)}
summary={str(w):{'raw':stats([r['raw'] for r in rows if r['weight']==w]),'corrected':stats([r['corrected'] for r in rows if r['weight']==w])} for w in weights}
result={'scope':'Blender local bone interpolation; not actual browser mixer or visible-ground proof','model_sha256':file_hash(model),'idle_phase':idle_phase,'idle_height':idle_height,'samples':samples,'weights':weights,'endpoint_max_error':max(end_error) if end_error else None,'summary':summary,'rows':rows}
output=os.environ.get('FANN_BLEND_OUTPUT','blend-ground-result.json')
(HERE/output).write_text(json.dumps(result,indent=2),encoding='utf8')
print('FANN_BLEND_GROUND',json.dumps({'endpoint_max_error':result['endpoint_max_error'],'summary':summary}),flush=True)
