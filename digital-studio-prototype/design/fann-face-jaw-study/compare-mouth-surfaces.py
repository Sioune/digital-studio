"""Inspect visible mouth regions from two independently rendered models."""
from pathlib import Path
import json
import bpy
from mathutils import Vector
from mathutils.bvhtree import BVHTree

here=Path(__file__).resolve().parent
design=here.parent
targets=[('current',design/'fann-face-jaw-v2/Fann-face-material-candidate.blend',(0,0,.91),[(450,475),(440,475),(460,475),(450,490),(450,505)]),('pixal',design/'fann-pixal3d-face-reference-v1/candidate-v3/review/Fann-reference-face-review.blend',(.00194926,-.0155941,.907048),[(450,625),(440,625),(460,625),(450,640),(450,655)])]
results={}
for label,file,target,pixels in targets:
    bpy.ops.wm.open_mainfile(filepath=str(file))
    rig=next(o for o in bpy.context.scene.objects if o.type=='ARMATURE')
    rig.animation_data.action=bpy.data.actions['Fann_Tech_Idle']
    if rig.animation_data.action.slots:rig.animation_data.action_slot=rig.animation_data.action.slots[0]
    bpy.context.scene.frame_set(0);bpy.context.view_layer.update()
    meshes=[o for o in bpy.context.scene.objects if o.type=='MESH' and not o.hide_render and any(m.type=='ARMATURE' and m.object==rig for m in o.modifiers)]
    rows=[]
    for obj in meshes:
        ev=obj.evaluated_get(bpy.context.evaluated_depsgraph_get());mesh=ev.to_mesh()
        verts=[ev.matrix_world@v.co for v in mesh.vertices];faces=[tuple(p.vertices) for p in mesh.polygons]
        if not faces:ev.to_mesh_clear();continue
        tree=BVHTree.FromPolygons(verts,faces)
        hits=[]
        for x,y in pixels:
            wx=target[0]+(x-450)*.25/900;wz=target[2]+(450-y)*.25/900
            hit,normal,face,distance=tree.ray_cast(Vector((wx,target[1]-3,wz)),Vector((0,1,0)),6)
            hits.append({'pixel':[x,y],'position':list(hit) if hit else None,'normal':list(normal) if normal else None,'face':face,'distance':distance})
        rows.append({'object':obj.name,'vertices':len(verts),'faces':len(faces),'hits':hits});ev.to_mesh_clear()
    results[label]=rows
    print('MOUTH_SOURCE',label,json.dumps([{'object':r['object'],'vertices':r['vertices'],'faces':r['faces'],'hit_count':sum(h['position'] is not None for h in r['hits'])} for r in rows]),flush=True)
(here/'mouth-surface-comparison.json').write_text(json.dumps(results,indent=2),encoding='utf8')
print('MOUTH_SURFACE_COMPARISON_COMPLETE',flush=True)
