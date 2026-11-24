"""Sample repeated front-to-back hits through candidate mouth landmarks."""
from pathlib import Path
import json
import bpy
from mathutils import Vector
from mathutils.bvhtree import BVHTree

here=Path(__file__).resolve().parent;design=here.parent
landmarks=json.loads((here/'mediapipe-mouth-result.json').read_text(encoding='utf8'))['results']['pixal']['landmarks']
file=design/'fann-pixal3d-face-reference-v1/candidate-v3/review/Fann-reference-face-review.blend'
bpy.ops.wm.open_mainfile(filepath=str(file));rig=next(o for o in bpy.context.scene.objects if o.type=='ARMATURE')
rig.animation_data.action=bpy.data.actions['Fann_Tech_Idle']
if rig.animation_data.action.slots:rig.animation_data.action_slot=rig.animation_data.action.slots[0]
bpy.context.scene.frame_set(0);bpy.context.view_layer.update()
obj=next(o for o in bpy.context.scene.objects if o.type=='MESH' and not o.hide_render and any(m.type=='ARMATURE' and m.object==rig for m in o.modifiers))
ev=obj.evaluated_get(bpy.context.evaluated_depsgraph_get());mesh=ev.to_mesh();verts=[ev.matrix_world@v.co for v in mesh.vertices];tree=BVHTree.FromPolygons(verts,[tuple(p.vertices) for p in mesh.polygons]);target=(.00194926,-.0155941,.907048);rows={}
for key,(x,y) in landmarks.items():
    origin=Vector((target[0]+(x-450)*.25/900,-.2,target[2]+(450-y)*.25/900));direction=Vector((0,1,0));hits=[]
    for _ in range(32):
        point,normal,face,distance=tree.ray_cast(origin,direction,.4)
        if point is None:break
        hits.append({'y':float(point.y),'normal':list(normal),'face':int(face)})
        origin=point+direction*.0001
    rows[key]=hits
ev.to_mesh_clear()
report={'scope':'repeated orthographic ray intersections through estimated 2D landmarks, offset 0.0001 model units between hits; not automatic anatomical classification','hits':rows}
(here/'mouth-ray-layers.json').write_text(json.dumps(report,indent=2),encoding='utf8')
print('MOUTH_RAY_LAYERS',json.dumps({k:{'count':len(v),'first_y':v[0]['y'] if v else None,'first_normal_y':v[0]['normal'][1] if v else None,'first_four_y':[round(x['y'],6) for x in v[:4]]} for k,v in rows.items()}),flush=True)
