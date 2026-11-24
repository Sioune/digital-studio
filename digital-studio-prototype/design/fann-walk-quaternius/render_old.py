import bpy
from pathlib import Path
from mathutils import Vector
P=Path(__file__).resolve().parent
old=P.parent/'fann-tripo-test'/'walk-preview'/'Fann-walk-tech.blend'
bpy.ops.wm.open_mainfile(filepath=str(old));scene=bpy.context.scene;cam=scene.camera;cam.location=(2.1,-1.8,1.1);cam.rotation_euler=(Vector((0,0,.53))-cam.location).to_track_quat('-Z','Y').to_euler();cam.data.type='ORTHO';cam.data.ortho_scale=1.35;scene.render.resolution_x=600;scene.render.resolution_y=600;scene.render.resolution_percentage=100;scene.render.film_transparent=True
for i in range(8):
 scene.frame_set(1+i*3);scene.render.filepath=str(P/f'old-{i:02}.png');bpy.ops.render.render(write_still=True)
