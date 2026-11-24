import bpy
from pathlib import Path
p=Path(__file__).resolve().parent/'Fann-walk-candidate.glb';bpy.ops.wm.read_factory_settings(use_empty=True);bpy.ops.import_scene.gltf(filepath=str(p));mesh=next(o for o in bpy.data.objects if o.type=='MESH' and len(o.data.vertices)>1000)
for f in [0,4,8,12,16,20,24,28]:
 bpy.context.scene.frame_set(f);dg=bpy.context.evaluated_depsgraph_get();obj=mesh.evaluated_get(dg);em=obj.to_mesh();idx=min(range(len(em.vertices)),key=lambda i:(obj.matrix_world@em.vertices[i].co).z);base=mesh.data.vertices[idx];weights=sorted([(mesh.vertex_groups[g.group].name,round(g.weight,3)) for g in base.groups],key=lambda x:-x[1])[:3];print(f,weights);obj.to_mesh_clear()
