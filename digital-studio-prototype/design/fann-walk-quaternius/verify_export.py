import bpy,json,math
from pathlib import Path
P=Path(__file__).resolve().parent
bpy.ops.wm.read_factory_settings(use_empty=True);bpy.ops.import_scene.gltf(filepath=str(P/'Fann-walk-candidate.glb'))
t=next(o for o in bpy.data.objects if o.type=='ARMATURE');mesh=next(o for o in bpy.data.objects if o.type=='MESH' and len(o.data.vertices)>1000);print('ACTIONS',[(a.name,tuple(a.frame_range)) for a in bpy.data.actions]);print('BONES',len(t.data.bones));print('MESH',len(mesh.data.vertices))
scene=bpy.context.scene;scene.render.fps=24
samples={}
for f in range(33):
 scene.frame_set(f);bpy.context.view_layer.update();dg=bpy.context.evaluated_depsgraph_get();obj=mesh.evaluated_get(dg);em=obj.to_mesh();v=[(obj.matrix_world@x.co) for x in em.vertices];zmin=min(x.z for x in v);obj.to_mesh_clear();
 pts={side:tuple(round(x,5) for x in (t.matrix_world @ t.pose.bones['mixamorig:'+side+'ToeBase'].head)) for side in ['Left','Right']};samples[f]={'min_z':round(zmin,5),'toe':pts}
print('SAMPLES',json.dumps(samples,ensure_ascii=False));(P/'measurement.json').write_text(json.dumps(samples,indent=2),encoding='utf8')
