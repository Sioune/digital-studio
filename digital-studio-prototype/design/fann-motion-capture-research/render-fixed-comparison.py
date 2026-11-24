import bpy,json
from pathlib import Path
from mathutils import Vector

HERE=Path(__file__).resolve().parent
data=json.loads((HERE/'turn-analysis-v5.json').read_text(encoding='utf8'))
start=data[57]['fann']['hip'];end=data[121]['fann']['hip']
center=Vector(((start[0]+end[0])/2,(start[1]+end[1])/2,.65))
for name,filename in [('v5','Fann-turn-left-v5.blend'),('v6','Fann-turn-left-v6-stability-trial.blend')]:
    bpy.ops.wm.open_mainfile(filepath=str(HERE/filename));scene=bpy.context.scene
    scene.render.engine='BLENDER_WORKBENCH';scene.display.shading.light='STUDIO';scene.display.shading.color_type='MATERIAL';scene.display.shading.show_shadows=True
    scene.render.resolution_x=480;scene.render.resolution_y=480;scene.render.resolution_percentage=100;scene.render.image_settings.file_format='PNG';scene.render.image_settings.color_mode='RGB';scene.render.film_transparent=False
    ground=bpy.data.objects['Ground_Reference'];floor=ground.location.z
    groundmat=bpy.data.materials.new('Experiment Floor');groundmat.diffuse_color=(.12,.17,.19,1);ground.data.materials.clear();ground.data.materials.append(groundmat)
    gridmat=bpy.data.materials.new('Experiment Grid');gridmat.diffuse_color=(.36,.52,.51,1)
    for axis in ('x','y'):
        for i in range(-8,9):
            x=i*.25 if axis=='x' else center.x;y=center.y if axis=='x' else i*.25
            bpy.ops.mesh.primitive_cube_add(size=1,location=(x,y,floor+.001));line=bpy.context.object
            line.scale=(.006,5,.001) if axis=='x' else (5,.006,.001);line.data.materials.append(gridmat)
    cam=scene.camera;cam.location=center+Vector((2.7,-4,2.8));cam.rotation_euler=(center-cam.location).to_track_quat('-Z','Y').to_euler();cam.data.type='ORTHO';cam.data.ortho_scale=3.4
    out=HERE/('fixed-comparison-'+name);out.mkdir(exist_ok=True)
    for index,frame in enumerate(range(58,123,2)):
        scene.frame_set(frame);scene.render.filepath=str(out/f'frame-{index:03}.png');bpy.ops.render.render(write_still=True)
print('Rendered fixed camera comparison for v5 and v6.')
