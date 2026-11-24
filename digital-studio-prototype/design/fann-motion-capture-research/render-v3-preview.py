import bpy
from pathlib import Path
from mathutils import Vector

HERE=Path(__file__).resolve().parent
bpy.ops.wm.open_mainfile(filepath=str(HERE/'Fann-turn-left-v3.blend'))
scene=bpy.context.scene;rig=bpy.data.objects['Fann_Retarget_Trial'];cam=scene.camera
for frame in range(scene.frame_start,scene.frame_end+1,2):
    scene.frame_set(frame);bpy.context.view_layer.update()
    head=rig.matrix_world @ rig.pose.bones['mixamorig:Head'].head
    hips=rig.matrix_world @ rig.pose.bones['mixamorig:Hips'].head
    center=(head+hips)/2;cam.location=center+Vector((2,-2,1.1));cam.rotation_euler=(center-cam.location).to_track_quat('-Z','Y').to_euler()
    cam.keyframe_insert(data_path='location',frame=frame);cam.keyframe_insert(data_path='rotation_euler',frame=frame)
scene.render.resolution_x=480;scene.render.resolution_y=480;scene.render.resolution_percentage=100
scene.render.image_settings.file_format='PNG';scene.render.image_settings.color_mode='RGB'
out=HERE/'v3-preview-frames';out.mkdir(exist_ok=True)
for index,frame in enumerate(range(scene.frame_start,scene.frame_end+1,2)):
    scene.frame_set(frame);scene.render.filepath=str(out/f'frame-{index:03}.png');bpy.ops.render.render(write_still=True)
