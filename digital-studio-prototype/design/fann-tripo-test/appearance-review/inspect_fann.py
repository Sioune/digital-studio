import bpy
from pathlib import Path
from mathutils import Vector

base=Path(__file__).resolve().parent
src=base.parent/'Fann-H25-静态模型.glb'
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=str(src))
for o in bpy.data.objects:
    if o.type in {'MESH','ARMATURE'}:
        print('OBJECT', o.name, o.type, tuple(round(x,4) for x in o.location), tuple(round(x,4) for x in o.dimensions), flush=True)
rig=next(o for o in bpy.data.objects if o.type=='ARMATURE')
rig.data.pose_position='REST'
scene=bpy.context.scene
scene.render.engine='BLENDER_WORKBENCH'
scene.display.shading.light='STUDIO'
scene.display.shading.color_type='TEXTURE'
scene.render.resolution_x=1100
scene.render.resolution_y=1100
scene.render.resolution_percentage=100
scene.render.film_transparent=True
scene.render.image_settings.file_format='PNG'
bpy.ops.object.camera_add(location=(3,0,0.8))
cam=bpy.context.object
scene.camera=cam
cam.data.type='ORTHO'
def render(name,target,scale):
    cam.location=(target[0],-3,target[2])
    cam.rotation_euler=(Vector(target)-cam.location).to_track_quat('-Z','Y').to_euler()
    cam.data.ortho_scale=scale
    scene.render.filepath=str(base/name)
    bpy.ops.render.render(write_still=True)
render('front-full.png',(0,0,0.50),1.15)
render('front-face.png',(0,0,0.91),0.25)
render('front-hands.png',(0,0,0.53),0.75)
