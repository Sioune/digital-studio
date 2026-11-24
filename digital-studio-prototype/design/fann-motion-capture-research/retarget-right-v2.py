import bpy, json, math
from pathlib import Path
from mathutils import Matrix, Vector, Quaternion

HERE=Path(__file__).resolve().parent
ROOT=HERE.parent.parent
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_anim.bvh(filepath=str(HERE/'turn-right.bvh'),global_scale=.01,frame_start=1,use_fps_scale=False,update_scene_fps=True)
source=next(o for o in bpy.context.scene.objects if o.type=='ARMATURE')
source.name='Source_Mocap'
source_action=source.animation_data.action
bpy.ops.import_scene.gltf(filepath=str(ROOT/'dist'/'fann-3d.glb'))
target=next(o for o in bpy.context.scene.objects if o.type=='ARMATURE' and o!=source)
target.name='Fann_Retarget_Trial'
meshes=[o for o in bpy.context.scene.objects if o.type=='MESH' and any(m.type=='ARMATURE' and m.object==target for m in o.modifiers)]
if not meshes: raise RuntimeError('Target mesh not found')
scene=bpy.context.scene
target.animation_data_clear();target.animation_data_create()
for bone in target.pose.bones:bone.rotation_mode='QUATERNION'
idle=bpy.data.actions['Fann_Tech_Idle'];target.animation_data.action=idle
if idle.slots:target.animation_data.action_slot=idle.slots[0]
scene.frame_set(0);bpy.context.view_layer.update()
idle_reference={b.name:(target.matrix_world @ b.matrix).to_3x3().copy() for b in target.pose.bones}
target.animation_data_clear();target.animation_data_create()

def rest(rig,name):return (rig.matrix_world @ rig.data.bones[name].matrix_local).translation
def basis(rig,hips,head,left,right):
    up=(rest(rig,head)-rest(rig,hips)).normalized()
    axis=rest(rig,left)-rest(rig,right);left=(axis-up*axis.dot(up)).normalized()
    forward=left.cross(up).normalized()
    return Matrix((left,forward,up)).transposed()
scene.frame_set(1);bpy.context.view_layer.update()
def pose_basis(rig,hips,head,left,right):
    def head_pos(name):return rig.matrix_world @ rig.pose.bones[name].head
    up=(head_pos(head)-head_pos(hips)).normalized()
    axis=head_pos(left)-head_pos(right);left=(axis-up*axis.dot(up)).normalized()
    return Matrix((left,left.cross(up).normalized(),up)).transposed()
src_basis=pose_basis(source,'Hips','Head','UpperLeg_L','UpperLeg_R')
dst_basis=basis(target,'mixamorig:Hips','mixamorig:Head','mixamorig:LeftUpLeg','mixamorig:RightUpLeg')
rotation=dst_basis @ src_basis.transposed()
src_height=((source.matrix_world @ source.pose.bones['Head'].head)-(source.matrix_world @ source.pose.bones['Hips'].head)).length
dst_height=(rest(target,'mixamorig:Head')-rest(target,'mixamorig:Hips')).length
scale=dst_height/src_height
mapping=[('mixamorig:Hips','Hips'),('mixamorig:Spine','Spine'),('mixamorig:Spine1','Chest'),('mixamorig:Neck','Neck'),('mixamorig:Head','Head')]
for side,src in [('Left','L'),('Right','R')]:
    mapping.extend([('mixamorig:'+side+a,b+'_'+src) for a,b in [('Shoulder','Shoulder'),('Arm','UpperArm'),('ForeArm','LowerArm'),('Hand','Hand'),('UpLeg','UpperLeg'),('Leg','LowerLeg'),('Foot','Foot'),('ToeBase','Toes')]])
mapping=[(a,b) for a,b in mapping if a in target.pose.bones and b in source.pose.bones]
scene.frame_set(1);bpy.context.view_layer.update()
source_origin=(source.matrix_world @ source.pose.bones['Hips'].matrix).translation.copy()
target_origin=(target.matrix_world @ target.data.bones['mixamorig:Hips'].matrix_local).translation.copy()
source_reference={name:(source.matrix_world @ source.pose.bones[name].matrix).to_3x3().copy() for _,name in mapping}
start,end=map(int,source_action.frame_range)
for frame in range(start,end+1):
    scene.frame_set(frame);bpy.context.view_layer.update()
    src_hips=(source.matrix_world @ source.pose.bones['Hips'].matrix).translation
    displacement=rotation @ (src_hips-source_origin)*scale
    for target_name,source_name in mapping:
        if any(part in target_name for part in ('UpLeg','Leg','Foot','ToeBase')):continue
        sb=source.pose.bones[source_name];tb=target.pose.bones[target_name]
        src_pose=(source.matrix_world @ sb.matrix).to_3x3()
        src_rest=source_reference[source_name]
        dst_rest=idle_reference[target_name] if any(s in target_name for s in ('Shoulder','Arm','Hand')) else (target.matrix_world @ tb.bone.matrix_local).to_3x3()
        delta=src_pose @ src_rest.inverted()
        if any(part in target_name for part in ('Shoulder','Arm','Hand')):
            hip_delta=(source.matrix_world @ source.pose.bones['Hips'].matrix).to_3x3() @ source_reference['Hips'].inverted()
            relative=(hip_delta.inverted() @ delta).to_quaternion()
            delta=hip_delta @ Quaternion().slerp(relative,.55).to_matrix()
        desired=rotation @ delta @ rotation.transposed() @ dst_rest
        world_pos=(target.matrix_world @ tb.matrix).translation
        if target_name=='mixamorig:Hips':world_pos=target_origin+displacement
        desired_world=desired.to_4x4();desired_world.translation=world_pos
        tb.matrix=target.matrix_world.inverted() @ desired_world
        bpy.context.view_layer.update()
        tb.keyframe_insert(data_path='rotation_quaternion',frame=frame,group=tb.name)
        if target_name=='mixamorig:Hips':tb.keyframe_insert(data_path='location',frame=frame,group=tb.name)
    for side,src in [('Left','L'),('Right','R')]:
        for part in ('UpLeg','Leg','Foot','ToeBase'):
            bone=target.pose.bones['mixamorig:'+side+part];bone.rotation_quaternion.identity()
        bpy.context.view_layer.update()
        for a,b,sa,sb in [('UpLeg','Leg','UpperLeg','LowerLeg'),('Leg','Foot','LowerLeg','Foot'),('Foot','ToeBase','Foot','Toes')]:
            bone=target.pose.bones['mixamorig:'+side+a];child=target.pose.bones['mixamorig:'+side+b]
            p0=target.matrix_world @ bone.head;p1=target.matrix_world @ child.head
            s0=source.matrix_world @ source.pose.bones[sa+'_'+src].head;s1=source.matrix_world @ source.pose.bones[sb+'_'+src].head
            desired=rotation @ (s1-s0);current=p1-p0
            if desired.length<1e-8 or current.length<1e-8:continue
            turn=current.normalized().rotation_difference(desired.normalized())
            world=target.matrix_world @ bone.matrix;new=(turn.to_matrix() @ world.to_3x3()).to_4x4();new.translation=world.translation
            bone.matrix=target.matrix_world.inverted() @ new;bpy.context.view_layer.update()
            bone.keyframe_insert(data_path='rotation_quaternion',frame=frame,group=bone.name)
action=target.animation_data.action;action.name='Fann_Mocap_Right_V2_Trial'
scene.frame_start=start;scene.frame_end=end
for o in list(bpy.data.objects):
    if o==source or (o.type=='ARMATURE' and o!=target):bpy.data.objects.remove(o,do_unlink=True)
scene.render.engine='BLENDER_WORKBENCH';scene.display.shading.light='STUDIO';scene.display.shading.color_type='TEXTURE';scene.render.resolution_x=480;scene.render.resolution_y=480;scene.render.resolution_percentage=100;scene.render.film_transparent=True
scene.frame_set(start);bpy.context.view_layer.update()
def minimum_height():
    dg=bpy.context.evaluated_depsgraph_get();heights=[]
    for mesh in meshes:
        obj=mesh.evaluated_get(dg);data=obj.to_mesh();heights.extend((obj.matrix_world @ v.co).z for v in data.vertices);obj.to_mesh_clear()
    return min(heights)
floor_height=minimum_height()
raw_heights=[]
for frame in range(start,end+1):
    scene.frame_set(frame);bpy.context.view_layer.update();raw_heights.append(minimum_height()-floor_height)
corrections=[]
for i,height in enumerate(raw_heights):
    nearby=raw_heights[max(0,i-1):min(len(raw_heights),i+2)]
    correction=max(-sum(nearby)/len(nearby),-height)
    corrections.append(correction)
    scene.frame_set(start+i);bpy.context.view_layer.update()
    hip=target.pose.bones['mixamorig:Hips'];world=target.matrix_world @ hip.matrix;world.translation.z+=correction;hip.matrix=target.matrix_world.inverted() @ world;hip.keyframe_insert(data_path='location',frame=start+i,group=hip.name)
bpy.ops.mesh.primitive_plane_add(size=20,location=(0,0,floor_height));floor=bpy.context.object;floor.name='Ground_Reference';floor.color=(.15,.22,.23,1)
head=(target.matrix_world @ target.pose.bones['mixamorig:Head'].head);hips=(target.matrix_world @ target.pose.bones['mixamorig:Hips'].head);center=(head+hips)/2
bpy.ops.object.camera_add(location=center+Vector((2,-2,1.1)));cam=bpy.context.object;cam.rotation_euler=(center-cam.location).to_track_quat('-Z','Y').to_euler();cam.data.type='ORTHO';cam.data.ortho_scale=2.3;scene.camera=cam
sample_heights=[]
bpy.ops.wm.save_as_mainfile(filepath=str(HERE/'Fann-turn-right-v2.blend'))
for frame in [1,35,70,105,140,175]:
    scene.frame_set(frame);bpy.context.view_layer.update();height=minimum_height();sample_heights.append({'frame':frame,'lowest_vertex_above_reference_ground':height-floor_height});head=(target.matrix_world @ target.pose.bones['mixamorig:Head'].head);hips=(target.matrix_world @ target.pose.bones['mixamorig:Hips'].head);center=(head+hips)/2;cam.location=center+Vector((2,-2,1.1));cam.rotation_euler=(center-cam.location).to_track_quat('-Z','Y').to_euler();scene.render.filepath=str(HERE/f'trial-right-v2-{frame:03}.png');bpy.ops.render.render(write_still=True)
ground_report={'raw_heights':raw_heights,'applied_hip_height_corrections':corrections,'corrected_samples':sample_heights,'note':'lowest whole-body vertex, vertical-only trial, not an estimate of ground contact or horizontal foot slip'}
(HERE/'right-v2-ground-samples.json').write_text(json.dumps(ground_report,indent=2),encoding='utf8')
(HERE/'right-v2-metadata.json').write_text(json.dumps({'scale':scale,'frames':[start,end],'mapped_bones':len(mapping),'arm_relative_factor':.55},indent=2),encoding='utf8')
print('TRIAL',json.dumps({'frames':[start,end],'scale':scale,'mapped_bones':len(mapping),'ground_samples':sample_heights,'blend':str(HERE/'Fann-turn-right-v2.blend')}))
