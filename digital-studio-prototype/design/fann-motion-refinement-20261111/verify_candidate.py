"""Read exported GLBs back into Blender and measure actual posed feet."""
import bpy, math, json, hashlib
from pathlib import Path
from mathutils import Vector
HERE=Path(__file__).resolve().parent
ROOT=HERE.parent.parent
report={}

def load(path):
 bpy.ops.wm.read_factory_settings(use_empty=True);bpy.ops.import_scene.gltf(filepath=str(path))
 rig=next(o for o in bpy.data.objects if o.type=='ARMATURE');mesh=next(o for o in bpy.data.objects if o.type=='MESH' and any(m.type=='ARMATURE' and m.object==rig for m in o.modifiers))
 rig.animation_data_clear();rig.animation_data_create();return rig,mesh

def min_z(mesh):
 obj=mesh.evaluated_get(bpy.context.evaluated_depsgraph_get());evaluated=obj.to_mesh()
 z=min((obj.matrix_world@v.co).z for v in evaluated.vertices);obj.to_mesh_clear();return z

def camera():
 scene=bpy.context.scene;scene.render.engine='BLENDER_WORKBENCH';scene.display.shading.light='STUDIO';scene.display.shading.color_type='TEXTURE';scene.display.shading.show_shadows=True
 scene.render.resolution_x=900;scene.render.resolution_y=1000;scene.render.resolution_percentage=100;scene.render.film_transparent=True;scene.render.image_settings.file_format='PNG'
 bpy.ops.object.camera_add();cam=bpy.context.object;cam.data.type='ORTHO';cam.data.ortho_scale=1.25;scene.camera=cam;return cam

def render(cam,path,position):
 cam.location=position;cam.rotation_euler=(Vector((0,0,.56))-cam.location).to_track_quat('-Z','Y').to_euler()
 bpy.context.scene.render.filepath=str(HERE/path);bpy.ops.render.render(write_still=True)

for kind,path in [('official',ROOT/'dist'/'fann-3d.glb'),('candidate',HERE/'Fann-motion-candidate.glb')]:
 rig,mesh=load(path);scene=bpy.context.scene;cam=camera();details={'bytes':path.stat().st_size,'sha256':hashlib.sha256(path.read_bytes()).hexdigest(),'bones':len(rig.pose.bones),'vertices':len(mesh.data.vertices),'actions':{}}
 for name in ['Fann_Tech_Idle','Fann_Talk','Fann_Tech_Walk_InPlace']:
  action=bpy.data.actions.get(name);rig.animation_data.action=action;rig.animation_data.action_slot=action.slots[0]
  start,end=map(int,action.frame_range);samples=[]
  for frame in range(start,end+1):
   scene.frame_set(frame);bpy.context.view_layer.update()
   samples.append({'left':list(rig.matrix_world@rig.pose.bones['mixamorig:LeftFoot'].head),'right':list(rig.matrix_world@rig.pose.bones['mixamorig:RightFoot'].head),'ground':min_z(mesh)})
  values={'seconds':(end-start)/scene.render.fps,'left_max_drift':max(math.dist(s['left'],samples[0]['left']) for s in samples),'right_max_drift':max(math.dist(s['right'],samples[0]['right']) for s in samples),'left_loop_gap':math.dist(samples[0]['left'],samples[-1]['left']),'right_loop_gap':math.dist(samples[0]['right'],samples[-1]['right']),'min_ground':min(s['ground'] for s in samples),'max_ground':max(s['ground'] for s in samples)}
  details['actions'][name]=values
  if name=='Fann_Tech_Idle':
   scene.frame_set(start);render(cam,kind+'-idle-front.png',(0,-3,.75));render(cam,kind+'-idle-side.png',(3,0,.75))
  if kind=='candidate' and name=='Fann_Talk':
   scene.frame_set((start+end)//2);render(cam,'candidate-talk-mid.png',(0,-3,.75))
  rig.animation_data.action=None
 report[kind]=details
(HERE/'export-verification.json').write_text(json.dumps(report,indent=2),encoding='utf8')
print('VERIFICATION',json.dumps(report))
