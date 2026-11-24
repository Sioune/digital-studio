"""Locate visible front-face pixels on evaluated mesh; no asset mutation."""
from pathlib import Path
import bpy,json
from mathutils import Vector
from mathutils.bvhtree import BVHTree

here=Path(__file__).resolve().parent
bpy.ops.wm.open_mainfile(filepath=str(here/'Fann-face-material-candidate.blend'))
rig=next(o for o in bpy.context.scene.objects if o.type=='ARMATURE')
obj=next(o for o in bpy.context.scene.objects if o.type=='MESH' and any(m.type=='ARMATURE' and m.object==rig for m in o.modifiers))
rig.animation_data.action=bpy.data.actions['Fann_Tech_Idle']
if rig.animation_data.action.slots:rig.animation_data.action_slot=rig.animation_data.action.slots[0]
bpy.context.scene.frame_set(0);bpy.context.view_layer.update()
ev=obj.evaluated_get(bpy.context.evaluated_depsgraph_get());mesh=ev.to_mesh()
verts=[ev.matrix_world@v.co for v in mesh.vertices];bvh=BVHTree.FromPolygons(verts,[tuple(p.vertices) for p in mesh.polygons])
result=[]
for x,y in [(392,575),(508,575),(390,590),(510,590),(450,590),(450,510),(350,590),(550,590)]:
    world_x=(x-450)*.25/900; world_z=.91+(450-y)*.25/900
    hit,normal,poly,distance=bvh.ray_cast(Vector((world_x,-1,world_z)),Vector((0,1,0)),2)
    result.append({'pixel':[x,y],'hit':list(hit) if hit else None,'normal':list(normal) if normal else None,'face':poly})
ev.to_mesh_clear()
(here/'jaw-raycast.json').write_text(json.dumps(result,indent=2),encoding='utf8')
print('JAW_RAYCAST',json.dumps(result))
