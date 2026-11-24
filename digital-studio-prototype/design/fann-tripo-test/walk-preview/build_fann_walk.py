"""Experimental Fann locomotion: manually keyed on Tripo rig. In-place test only."""
import bpy, math
from mathutils import Vector, Quaternion
from pathlib import Path
HERE=Path(__file__).resolve().parent
SRC=Path(r'C:\Users\赵元章\Downloads\futuristic female 3d model.glb')
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=str(SRC))
rig=next(o for o in bpy.data.objects if o.type=='ARMATURE')
mesh=next(o for o in bpy.data.objects if o.type=='MESH' and len(o.vertex_groups)>0)
rig.name='Fann_Tripo_Rig'
# Model faces +X in armature space; transverse +Y is the swing axis.
def qrot(b,axis,deg):
    local=b.bone.matrix_local.to_3x3().inverted() @ Vector(axis)
    return Quaternion(local.normalized(),math.radians(deg))

def key_pose(frame,walk):
    phase=2*math.pi*(frame-1)/24
    stride=math.cos(phase)
    names=['mixamorig:LeftUpLeg','mixamorig:RightUpLeg','mixamorig:LeftLeg','mixamorig:RightLeg','mixamorig:LeftFoot','mixamorig:RightFoot','mixamorig:LeftArm','mixamorig:RightArm','mixamorig:LeftForeArm','mixamorig:RightForeArm','mixamorig:Spine2']
    for name in names:
        p=rig.pose.bones[name]; p.rotation_mode='QUATERNION';q=Quaternion()
        side=1 if 'Left' in name else -1
        if walk and 'UpLeg' in name:q=qrot(p,(0,1,0),side*stride*18)
        elif walk and name.endswith(':LeftLeg') or walk and name.endswith(':RightLeg'):q=qrot(p,(0,1,0),-max(0,-side*stride)*24)
        elif walk and name.endswith('Foot'):q=qrot(p,(0,1,0),-side*stride*7)
        elif name.endswith('Arm') and not name.endswith('ForeArm'):q=qrot(p,(0,1,0),(-side*stride*12 if walk else 0)) @ qrot(p,(1,0,0),-side*18)
        elif name.endswith('Spine2'):q=qrot(p,(0,0,1),(1.5 if walk else .6)*math.sin(phase))
        p.rotation_quaternion=q;p.keyframe_insert(data_path='rotation_quaternion',frame=frame,group=name)

def make_action(name,walking):
    rig.animation_data_clear()
    for f in [1,4,7,10,13,16,19,22,25]:key_pose(f,walking)
    a=rig.animation_data.action;a.name=name;rig.animation_data.action=None
    return a
idle=make_action('Fann_Tech_Idle',False);walk=make_action('Fann_Tech_Walk_InPlace',True)
rig.animation_data_clear();rig.animation_data_create()
for a in (idle,walk):
    t=rig.animation_data.nla_tracks.new();t.name=a.name;t.strips.new(a.name,1,a);t.mute=a!=walk
scene=bpy.context.scene;scene.frame_start=1;scene.frame_end=25;scene.render.fps=24
scene.render.engine='BLENDER_WORKBENCH';scene.display.shading.light='STUDIO';scene.display.shading.color_type='TEXTURE';scene.display.shading.show_shadows=True
scene.render.resolution_x=700;scene.render.resolution_y=700;scene.render.resolution_percentage=100;scene.render.film_transparent=True;scene.render.image_settings.file_format='PNG'
bpy.ops.object.camera_add(location=(1.2,-2.5,1.1));camera=bpy.context.object;camera.name='PreviewCamera';camera.rotation_euler=(Vector((0,0,.5))-camera.location).to_track_quat('-Z','Y').to_euler();camera.data.type='ORTHO';camera.data.ortho_scale=1.35;scene.camera=camera
bpy.ops.object.select_all(action='DESELECT')
rig.select_set(True);mesh.select_set(True);bpy.context.view_layer.objects.active=rig
bpy.ops.wm.save_as_mainfile(filepath=str(HERE/'Fann-walk-tech.blend'))
bpy.ops.export_scene.gltf(filepath=str(HERE/'Fann-walk-tech.glb'),export_format='GLB',use_selection=True,export_animations=True,export_animation_mode='NLA_TRACKS')
for f in [1,7,13]:
    scene.frame_set(f);scene.render.filepath=str(HERE/f'walk-frame-{f:02d}.png');bpy.ops.render.render(write_still=True)
print('FANN_PREVIEW_COMPLETE')

