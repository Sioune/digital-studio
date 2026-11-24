import bpy, json
from pathlib import Path
from mathutils import Vector

HERE=Path(__file__).resolve().parent
bpy.ops.wm.open_mainfile(filepath=str(HERE/'Fann-turn-right-v3-stability-trial.blend'))
scene=bpy.context.scene;rig=bpy.data.objects['Fann_Retarget_Trial'];cam=scene.camera
scene.frame_start=50;scene.frame_end=130
scene.render.resolution_x=480;scene.render.resolution_y=480;scene.render.resolution_percentage=100
scene.render.image_settings.file_format='PNG';scene.render.image_settings.color_mode='RGB'
bpy.ops.wm.save_as_mainfile(filepath=str(HERE/'Fann-right-turn-segment-v3.blend'))
out=HERE/'turn-segment-right-v3-frames';out.mkdir(exist_ok=True)
for index,frame in enumerate(range(scene.frame_start,scene.frame_end+1,2)):
    scene.frame_set(frame);bpy.context.view_layer.update()
    head=rig.matrix_world @ rig.pose.bones['mixamorig:Head'].head
    hips=rig.matrix_world @ rig.pose.bones['mixamorig:Hips'].head
    center=(head+hips)/2;cam.location=center+Vector((2,-2,1.1));cam.rotation_euler=(center-cam.location).to_track_quat('-Z','Y').to_euler()
    scene.render.filepath=str(out/f'frame-{index:03}.png');bpy.ops.render.render(write_still=True)
print(json.dumps({'first_source_frame':scene.frame_start,'last_source_frame':scene.frame_end,'rendered_frames':index+1,'preview_fps':15}))
