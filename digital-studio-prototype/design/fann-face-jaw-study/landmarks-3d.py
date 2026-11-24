"""Project detected screen landmarks onto each source's evaluated front surface."""
from pathlib import Path
import json
import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

here=Path(__file__).resolve().parent;design=here.parent
det=json.loads((here/'mediapipe-mouth-result.json').read_text(encoding='utf8'))['results']
specs={'current':(design/'fann-face-jaw-v2/Fann-face-material-candidate.blend',(0,0,.91)),
       'pixal':(design/'fann-pixal3d-face-reference-v1/candidate-v3/review/Fann-reference-face-review.blend',(.00194926,-.0155941,.907048))}
result={'scope':'front-facing raycast from estimated image landmarks to evaluated geometry at idle; unverified points may hit unrelated overlapping fragments','sources':{}}
for name,(file,target) in specs.items():
    bpy.ops.wm.open_mainfile(filepath=str(file));rig=next(o for o in bpy.context.scene.objects if o.type=='ARMATURE')
    rig.animation_data.action=bpy.data.actions['Fann_Tech_Idle']
    if rig.animation_data.action.slots:rig.animation_data.action_slot=rig.animation_data.action.slots[0]
    bpy.context.scene.frame_set(0);bpy.context.view_layer.update()
    obj=next(o for o in bpy.context.scene.objects if o.type=='MESH' and not o.hide_render and any(m.type=='ARMATURE' and m.object==rig for m in o.modifiers))
    ev=obj.evaluated_get(bpy.context.evaluated_depsgraph_get());mesh=ev.to_mesh();verts=[ev.matrix_world@v.co for v in mesh.vertices];tree=BVHTree.FromPolygons(verts,[tuple(p.vertices) for p in mesh.polygons]);hits={}
    for key,(x,y) in det[name]['landmarks'].items():
        origin=Vector((target[0]+(x-450)*.25/900,target[1]-3,target[2]+(450-y)*.25/900))
        point,normal,face,distance=tree.ray_cast(origin,Vector((0,1,0)),6)
        hits[key]={'point':list(point) if point else None,'normal':list(normal) if normal else None,'face':face}
    ev.to_mesh_clear();result['sources'][name]=hits
keys=list(det['current']['landmarks'])
if all(result['sources'][n][k]['point'] is not None for n in specs for k in keys):
    a=np.array([result['sources']['pixal'][k]['point'] for k in keys]);b=np.array([result['sources']['current'][k]['point'] for k in keys]);ac=a.mean(axis=0);bc=b.mean(axis=0);u,s,vt=np.linalg.svd((a-ac).T@(b-bc));sign=np.eye(3);sign[2,2]=np.linalg.det(u@vt);rotation=u@sign@vt;scale=float(np.trace(np.diag(s)@sign)/np.sum((a-ac)**2));mapped=(a-ac)@rotation*scale+bc;errors=np.linalg.norm(mapped-b,axis=1)
    result['fit']={'method':'3D similarity fit on the same six estimated points; no independent validation','scale':scale,'row_rotation':rotation.tolist(),'translation':(bc-ac@rotation*scale).tolist(),'singular_values':s.tolist(),'residuals':{key:float(errors[i]) for i,key in enumerate(keys)},'rms':float(np.sqrt(np.mean(errors**2)))}
(here/'mouth-3d-landmarks.json').write_text(json.dumps(result,indent=2),encoding='utf8')
print('MOUTH_3D',json.dumps(result),flush=True)
