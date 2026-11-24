import bpy, math, json
from pathlib import Path
from mathutils import Matrix, Vector, Quaternion
HERE=Path(__file__).resolve().parent
ROOT=HERE.parent
SRC=ROOT/'fann-walk-quaternius'/'source'/'Universal Animation Library[Standard]'/'Unreal-Godot'/'UAL1_Standard.glb'
TARGET=ROOT/'fann-walk-quaternius'/'Fann-walk-candidate.glb'
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=str(SRC))
s=next(o for o in bpy.data.objects if o.type=='ARMATURE');s.name='SourceRig'
source_actions={name:bpy.data.actions[name] for name in ('Idle_Loop','Idle_Talking_Loop')}
s.animation_data_clear();s.animation_data_create()
bpy.ops.import_scene.gltf(filepath=str(TARGET))
t=next(o for o in bpy.data.objects if o.type=='ARMATURE' and o!=s);t.name='Fann_Rig'
mesh=next(o for o in bpy.data.objects if o.type=='MESH' and any(m.type=='ARMATURE' and m.object==t for m in o.modifiers))
for tr in list(t.animation_data.nla_tracks):
 if 'Idle' in tr.name:t.animation_data.nla_tracks.remove(tr)
oldidle=bpy.data.actions.get('Fann_Tech_Idle')
if oldidle:bpy.data.actions.remove(oldidle)
walk=next(tr for tr in t.animation_data.nla_tracks if 'Walk' in tr.name)
walk.strips[0].frame_start=0
walk.strips[0].frame_end=32
walk.mute=True
R=Matrix.Rotation(math.pi/2,3,'Z')
mapping={'mixamorig:Hips':'pelvis','mixamorig:Spine':'spine_01','mixamorig:Spine1':'spine_02','mixamorig:Spine2':'spine_03','mixamorig:Neck':'neck_01','mixamorig:Head':'Head'}
for side,ss in [('Left','l'),('Right','r')]:
 for target,source in [('UpLeg','thigh'),('Leg','calf'),('Foot','foot'),('ToeBase','ball'),('Shoulder','clavicle'),('Arm','upperarm'),('ForeArm','lowerarm'),('Hand','hand')]:mapping['mixamorig:'+side+target]=source+'_'+ss
scene=bpy.context.scene
def target_reset():
 for p in t.pose.bones:p.matrix_basis.identity()
 bpy.context.view_layer.update()
def ground():
 dg=bpy.context.evaluated_depsgraph_get();eo=mesh.evaluated_get(dg);em=eo.to_mesh();z=min((eo.matrix_world@v.co).z for v in em.vertices);eo.to_mesh_clear();return z
for sourcename,targetname,end in [('Idle_Loop','Fann_Tech_Idle',60),('Idle_Talking_Loop','Fann_Talk',70)]:
 s.animation_data.action=source_actions[sourcename];s.animation_data.action_slot=source_actions[sourcename].slots[0]
 scene.frame_set(0);bpy.context.view_layer.update();resthip=s.pose.bones['pelvis'].head.copy()
 reference={sn:s.pose.bones[sn].matrix.to_3x3().copy() for sn in mapping.values()}
 t.animation_data.action=None;target_reset()
 for f in range(end+1):
  sf=f*(70.4/70 if sourcename=='Idle_Talking_Loop' else 1)
  scene.frame_set(int(sf),subframe=sf-int(sf));bpy.context.view_layer.update();target_reset()
  for tn,sn in mapping.items():
   if tn not in t.pose.bones:continue
   tb=t.pose.bones[tn];sb=s.pose.bones[sn]
   # Preserve Fann's rest pose as the baseline; apply changes from the
   # animation's initial frame instead of mapping mismatched bind poses.
   delta=sb.matrix.to_3x3() @ reference[sn].inverted()
   if any(x in tn for x in ['Arm','Hand']):delta=Quaternion().slerp(delta.to_quaternion(),0.4).to_matrix()
   targetrot=R @ delta @ R.inverted() @ tb.bone.matrix_local.to_3x3()
   # A small shoulder correction lowers arms from the original A-pose.
   if any(x in tn for x in ['Arm','Hand']):
    angle=math.radians(-19 if 'Left' in tn else 19)
    targetrot=Matrix.Rotation(angle,3,'X') @ targetrot
    if sourcename=='Idle_Talking_Loop' and 'Right' in tn and any(x in tn for x in ['ForeArm','Hand']):
     gesture=math.radians(-15)*(0.5-0.5*math.cos(2*math.pi*f/end))
     targetrot=Matrix.Rotation(gesture,3,'Y') @ targetrot
   m=targetrot.to_4x4();m.translation=tb.matrix.translation
   tb.rotation_mode='QUATERNION';tb.matrix=m;bpy.context.view_layer.update();tb.keyframe_insert(data_path='rotation_quaternion',frame=f,group=tn)
  hip=t.pose.bones['mixamorig:Hips'];hip.location.z=(s.pose.bones['pelvis'].head.z-resthip.z)*0.65;hip.keyframe_insert(data_path='location',frame=f,group=hip.name)
 a=t.animation_data.action;a.name=targetname
 for f in range(end+1):
  scene.frame_set(f);bpy.context.view_layer.update();minz=ground();hip=t.pose.bones['mixamorig:Hips'];m=hip.matrix.copy();m.translation.z-=minz;hip.matrix=m;hip.keyframe_insert(data_path='location',frame=f,group=hip.name)
 t.animation_data.action=None
 tr=t.animation_data.nla_tracks.new();tr.name=a.name;strip=tr.strips.new(a.name,0,a);strip.action_slot=a.slots[0];tr.mute=True
 print('BAKED',targetname,a.frame_range[:])
for o in list(bpy.data.objects):
 if o not in (t,mesh) and o.type in ('ARMATURE','MESH'):bpy.data.objects.remove(o,do_unlink=True)
scene.render.engine='BLENDER_WORKBENCH';scene.display.shading.light='STUDIO';scene.display.shading.color_type='TEXTURE';scene.display.shading.show_shadows=True
scene.render.resolution_x=600;scene.render.resolution_y=600;scene.render.resolution_percentage=100;scene.render.film_transparent=True;scene.render.image_settings.file_format='PNG'
bpy.ops.object.camera_add(location=(0,-3,0.8));cam=bpy.context.object;cam.rotation_euler=(Vector((0,0,.53))-cam.location).to_track_quat('-Z','Y').to_euler();cam.data.type='ORTHO';cam.data.ortho_scale=1.35;scene.camera=cam
bpy.ops.object.select_all(action='DESELECT');t.select_set(True);mesh.select_set(True);bpy.context.view_layer.objects.active=t
bpy.ops.wm.save_as_mainfile(filepath=str(HERE/'Fann-natural-idle.blend'))
# NLA export processes the muted animation tracks as long as at least one
# track is active; activate each for the export and keep actions independent.
for tr in t.animation_data.nla_tracks:tr.mute=False
bpy.ops.export_scene.gltf(filepath=str(HERE/'Fann-natural-idle.glb'),export_format='GLB',use_selection=True,export_animations=True,export_animation_mode='NLA_TRACKS')
for tr in t.animation_data.nla_tracks:tr.mute=True
for action in ('Fann_Tech_Idle','Fann_Talk'):
 tr=next(tr for tr in t.animation_data.nla_tracks if tr.name==action);tr.mute=False
 for f in (0,15,30,45,60):
  scene.frame_set(f);scene.render.filepath=str(HERE/f'{action}-{f:02d}.png');bpy.ops.render.render(write_still=True)
 tr.mute=True
print('DONE')
