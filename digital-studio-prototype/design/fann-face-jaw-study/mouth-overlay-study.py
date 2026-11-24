"""Static visual overlay experiment. Not a seam, rig, or production model."""
from pathlib import Path
import json
import bpy
import numpy as np
from mathutils import Vector

here=Path(__file__).resolve().parent;design=here.parent
fit=json.loads((here/'mouth-3d-landmarks.json').read_text(encoding='utf8'))
src=np.array([v['point'] for v in fit['sources']['pixal'].values()]);center=src.mean(axis=0)
rotation=np.array(fit['fit']['row_rotation']);translation=np.array(fit['fit']['translation']);scale=fit['fit']['scale']
bpy.ops.wm.open_mainfile(filepath=str(design/'fann-pixal3d-face-reference-v1/candidate-v3/review/Fann-reference-face-review.blend'))
rig=next(o for o in bpy.context.scene.objects if o.type=='ARMATURE');rig.animation_data.action=bpy.data.actions['Fann_Tech_Idle']
if rig.animation_data.action.slots:rig.animation_data.action_slot=rig.animation_data.action.slots[0]
bpy.context.scene.frame_set(0);bpy.context.view_layer.update()
obj=next(o for o in bpy.context.scene.objects if o.type=='MESH' and not o.hide_render and any(m.type=='ARMATURE' and m.object==rig for m in o.modifiers))
ev=obj.evaluated_get(bpy.context.evaluated_depsgraph_get());mesh=ev.to_mesh(preserve_all_data_layers=True,depsgraph=bpy.context.evaluated_depsgraph_get())
coords=np.empty(len(mesh.vertices)*3,dtype=np.float32);mesh.vertices.foreach_get('co',coords);coords=coords.reshape(-1,3);m=np.array(ev.matrix_world);world=coords@m[:3,:3].T+m[:3,3]
# Retain only a compact forward ellipse around the detected mouth. The cut is
# intentionally unstitched: this test exposes how well the surfaces align.
keep=((world[:,0]-center[0])/.019)**2+((world[:,2]-center[2])/.011)**2<1
keep &= world[:,1]<-.045
loops=np.empty(len(mesh.loops),dtype=np.int32);mesh.loops.foreach_get('vertex_index',loops)
starts=np.empty(len(mesh.polygons),dtype=np.int32);mesh.polygons.foreach_get('loop_start',starts)
counts=np.empty(len(mesh.polygons),dtype=np.int32);mesh.polygons.foreach_get('loop_total',counts)
indices=np.flatnonzero(counts==3);tri=loops[starts[indices,None]+np.arange(3)]
chosen=indices[keep[tri].all(axis=1)];tri=loops[starts[chosen,None]+np.arange(3)]
used,reverse=np.unique(tri,return_inverse=True);mapped=world[used]@rotation*scale+translation
if not len(chosen):raise RuntimeError('No mouth faces in selected region')
uv=np.empty(len(mesh.loops)*2,dtype=np.float32);mesh.uv_layers.active.data.foreach_get('uv',uv);uv=uv.reshape(-1,2)
faceuv=uv[starts[chosen,None]+np.arange(3)].reshape(-1,2)
matidx=np.empty(len(mesh.polygons),dtype=np.int32);mesh.polygons.foreach_get('material_index',matidx)
newmesh=bpy.data.meshes.new('Mouth overlay research');newmesh.from_pydata(mapped.tolist(),[],reverse.reshape(-1,3).tolist());newmesh.update()
newuv=newmesh.uv_layers.new(name='UVMap');newuv.data.foreach_set('uv',faceuv.ravel());
for mat in obj.data.materials:newmesh.materials.append(mat)
for polygon,idx in zip(newmesh.polygons,matidx[chosen]):polygon.material_index=int(idx);polygon.use_smooth=True
patch=bpy.data.objects.new('Mouth overlay STATIC study',newmesh);bpy.context.scene.collection.objects.link(patch);ev.to_mesh_clear()
patchfile=here/'pixal-mouth-overlay-only.blend';bpy.ops.wm.save_as_mainfile(filepath=str(patchfile))
bpy.ops.wm.open_mainfile(filepath=str(design/'fann-face-jaw-v2/Fann-face-material-candidate.blend'))
with bpy.data.libraries.load(str(patchfile),link=False) as (source,dest):dest.objects=['Mouth overlay STATIC study']
patch=dest.objects[0];bpy.context.scene.collection.objects.link(patch)
rig=next(o for o in bpy.context.scene.objects if o.type=='ARMATURE');rig.animation_data.action=bpy.data.actions['Fann_Tech_Idle']
if rig.animation_data.action.slots:rig.animation_data.action_slot=rig.animation_data.action.slots[0]
scene=bpy.context.scene;scene.frame_set(0);scene.cycles.samples=16;camera=scene.camera
for name,pos in [('front',(0,-3,.91)),('threequarter',(1.6,-3,.91))]:
    camera.location=pos;camera.rotation_euler=(Vector((0,0,.91))-camera.location).to_track_quat('-Z','Y').to_euler();camera.data.type='ORTHO';camera.data.ortho_scale=.25
    scene.render.resolution_x=scene.render.resolution_y=900;scene.render.filepath=str(here/f'overlay-mouth-{name}.png');bpy.ops.render.render(write_still=True)
report={'scope':'static unstitched overlay at idle; six point in-sample fit; not animation ready','vertices':len(used),'triangles':len(chosen),'front_facing_bias':False}
(here/'overlay-mouth-report.json').write_text(json.dumps(report,indent=2),encoding='utf8')
bpy.ops.wm.save_as_mainfile(filepath=str(here/'mouth-overlay-study.blend'));print('MOUTH_OVERLAY',json.dumps(report),flush=True)
