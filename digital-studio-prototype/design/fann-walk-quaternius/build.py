import bpy, math
from pathlib import Path
from mathutils import Matrix,Vector
HERE=Path(__file__).resolve().parent
SRC=HERE/'source'/'Universal Animation Library[Standard]'/'Unreal-Godot'/'UAL1_Standard.glb'
TARGET=Path(r'C:\Users\赵元章\Downloads\futuristic female 3d model.glb')
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=str(SRC))
s=next(o for o in bpy.data.objects if o.type=='ARMATURE');s.name='SourceRig'
act=bpy.data.actions['Walk_Loop']
# Imported GLB uses NLA tracks; clear them before applying the selected action.
s.animation_data_clear();s.animation_data_create();s.animation_data.action=act;s.animation_data.action_slot=act.slots[0]
bpy.ops.import_scene.gltf(filepath=str(TARGET))
t=next(o for o in bpy.data.objects if o.type=='ARMATURE' and o!=s);t.name='Fann_Rig'
mesh=next(o for o in bpy.data.objects if o.type=='MESH' and any(m.type=='ARMATURE' and m.object==t for m in o.modifiers))
# Source forward -Y / left +X mapped to Fann forward +X / left +Y.
R=Matrix.Rotation(math.pi/2,3,'Z')
map_bones={'mixamorig:Hips':'pelvis','mixamorig:Spine':'spine_01','mixamorig:Spine1':'spine_02','mixamorig:Spine2':'spine_03','mixamorig:Neck':'neck_01','mixamorig:Head':'Head'}
for side,ss in [('Left','l'),('Right','r')]:
 for target,source in [('UpLeg','thigh'),('Leg','calf'),('Foot','foot'),('ToeBase','ball'),('Shoulder','clavicle'),('Arm','upperarm'),('ForeArm','lowerarm'),('Hand','hand')]:map_bones['mixamorig:'+side+target]=source+'_'+ss
scene=bpy.context.scene;scene.frame_set(0);bpy.context.view_layer.update()
# Arm rotations are relative to first walk frame, because Fann has an A-pose and source a T-pose.
ref={v:s.pose.bones[v].matrix.to_3x3().copy() for k,v in map_bones.items() if any(x in k for x in ['Shoulder','Arm','Hand'])}
resthip=s.pose.bones['pelvis'].head.copy()
t.animation_data_clear();t.animation_data_create()
# parents before children (dict already ordered)
for f in range(33):
 scene.frame_set(f);bpy.context.view_layer.update()
 if f in (0,8,16): print('DEBUG SOURCE',f,tuple(s.pose.bones['thigh_l'].rotation_quaternion),tuple(s.pose.bones['foot_l'].head), 'action',s.animation_data.action)
 for tn,sn in map_bones.items():
  if tn not in t.pose.bones:continue
  tb=t.pose.bones[tn];sb=s.pose.bones[sn]
  base=ref.get(sn,sb.bone.matrix_local.to_3x3())
  delta=sb.matrix.to_3x3() @ base.inverted()
  targetrot=R @ delta @ R.inverted() @ tb.bone.matrix_local.to_3x3()
  # Preserve hierarchical position; replace world rotation only.
  m=tb.matrix.copy();m=targetrot.to_4x4();m.translation=tb.matrix.translation
  tb.rotation_mode='QUATERNION';tb.matrix=m;bpy.context.view_layer.update()
  if tn.endswith('LeftUpLeg') and f in (0,8,16): print('DEBUG TARGET',f,tuple(tb.rotation_quaternion),tuple(targetrot[0]))
  tb.keyframe_insert(data_path='rotation_quaternion',frame=f,group=tn)
 # pelvis vertical bob, preserving target stature and initial position
 hip=t.pose.bones['mixamorig:Hips'];hip.location.z=(s.pose.bones['pelvis'].head.z-resthip.z)*0.65;hip.keyframe_insert(data_path='location',frame=f,group=hip.name)
a=t.animation_data.action;a.name='Fann_Tech_Walk_InPlace'
# Ground correction: place the lowest point of the deformed character on z=0.
# This is a vertical correction, not horizontal foot locking.
for f in range(33):
 scene.frame_set(f);bpy.context.view_layer.update()
 dg=bpy.context.evaluated_depsgraph_get();eo=mesh.evaluated_get(dg);em=eo.to_mesh()
 minz=min((eo.matrix_world@v.co).z for v in em.vertices);eo.to_mesh_clear()
 hip=t.pose.bones['mixamorig:Hips'];m=hip.matrix.copy();m.translation.z-=minz;hip.matrix=m
 hip.keyframe_insert(data_path='location',frame=f,group=hip.name)
t.animation_data.action=None
tr=t.animation_data.nla_tracks.new();tr.name=a.name;strip=tr.strips.new(a.name,0,a);strip.action_slot=a.slots[0]
# Retain the existing idle action unchanged.
old=Path(r'C:\Users\赵元章\Documents\ChatGPT\数智化工作室\digital-studio-prototype\design\fann-tripo-test\walk-preview\Fann-walk-tech.blend')
with bpy.data.libraries.load(str(old),link=False) as (src,dst): dst.actions=[x for x in src.actions if x=='Fann_Tech_Idle']
idle=dst.actions[0];ti=t.animation_data.nla_tracks.new();ti.name=idle.name;si=ti.strips.new(idle.name,1,idle);si.action_slot=idle.slots[0];ti.mute=True

# Remove source from output and preview.
for o in list(bpy.data.objects):
 if o!=t and o!=mesh and (o.type=='ARMATURE' or o.type=='MESH'):bpy.data.objects.remove(o,do_unlink=True)
scene.frame_start=0;scene.frame_end=32;scene.render.fps=24
scene.render.engine='BLENDER_WORKBENCH';scene.display.shading.light='STUDIO';scene.display.shading.color_type='TEXTURE';scene.display.shading.show_shadows=True
scene.render.resolution_x=600;scene.render.resolution_y=600;scene.render.resolution_percentage=100;scene.render.film_transparent=True;scene.render.image_settings.file_format='PNG'
bpy.ops.object.camera_add(location=(2.1,-1.8,1.1));cam=bpy.context.object;cam.rotation_euler=(Vector((0,0,.53))-cam.location).to_track_quat('-Z','Y').to_euler();cam.data.type='ORTHO';cam.data.ortho_scale=1.35;scene.camera=cam
bpy.ops.object.select_all(action='DESELECT');t.select_set(True);mesh.select_set(True);bpy.context.view_layer.objects.active=t
bpy.ops.wm.save_as_mainfile(filepath=str(HERE/'Fann-walk-candidate.blend'))
bpy.ops.export_scene.gltf(filepath=str(HERE/'Fann-walk-candidate.glb'),export_format='GLB',use_selection=True,export_animations=True,export_animation_mode='NLA_TRACKS')
for f in [0,4,8,12,16,20,24,28,32]:
 scene.frame_set(f);scene.render.filepath=str(HERE/f'frame-{f:02d}.png');bpy.ops.render.render(write_still=True)
print('DONE')
