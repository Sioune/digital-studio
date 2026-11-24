"""Reimport the image-patched GLB and render it with the comparison setup."""
import bpy
import hashlib
import json
import struct
import sys
from pathlib import Path
from mathutils import Vector

HERE = Path(__file__).resolve().parent
COMPACT = '--compact' in sys.argv
SOURCE = HERE / ('Fann-face-material-compact.glb' if COMPACT else 'Fann-face-material-candidate.glb')
PREFIX = 'compact' if COMPACT else 'reimport'
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=str(SOURCE))
rig = next(obj for obj in bpy.data.objects if obj.type == 'ARMATURE')
mesh = next(obj for obj in bpy.data.objects if obj.type == 'MESH' and any(mod.type == 'ARMATURE' and mod.object == rig for mod in obj.modifiers))
for obj in bpy.data.objects:
    if obj.type == 'MESH' and obj != mesh:
        obj.hide_render = True
scene = bpy.context.scene
scene.render.engine = 'CYCLES'
scene.cycles.device = 'CPU'
scene.cycles.samples = 16
scene.cycles.use_denoising = True
scene.cycles.max_bounces = 2
scene.render.fps = 24
scene.render.film_transparent = True
scene.render.image_settings.file_format = 'PNG'
scene.view_settings.view_transform = 'Standard'
scene.view_settings.look = 'Medium High Contrast'
scene.world = bpy.data.worlds.new('Fann material comparison world')
scene.world.use_nodes = True
scene.world.node_tree.nodes.get('Background').inputs['Color'].default_value = (.65, .72, .8, 1)
scene.world.node_tree.nodes.get('Background').inputs['Strength'].default_value = .5
for position, energy, color, size in [((0,-2,2),100,(1,.94,.87),3),((-2,1,1.5),50,(.64,.85,1),2)]:
    bpy.ops.object.light_add(type='AREA',location=position)
    lamp = bpy.context.object
    lamp.data.energy = energy
    lamp.data.color = color
    lamp.data.shape = 'DISK'
    lamp.data.size = size
    lamp.rotation_euler = (Vector((0,0,.6))-lamp.location).to_track_quat('-Z','Y').to_euler()
bpy.ops.object.camera_add()
camera = bpy.context.object
camera.data.type = 'ORTHO'
scene.camera = camera
rig.data.pose_position = 'POSE'
for track in rig.animation_data.nla_tracks:
    track.mute = True
idle = bpy.data.actions['Fann_Tech_Idle']
rig.animation_data.action = idle
rig.animation_data.action_slot = idle.slots[0]
scene.frame_set(0)
bpy.context.view_layer.update()
report = {
    'file':str(SOURCE),
    'sha256':hashlib.sha256(SOURCE.read_bytes()).hexdigest(),
    'bytes':SOURCE.stat().st_size,
    'blender_version':bpy.app.version_string,
    'vertices':len(mesh.data.vertices),
    'polygons':len(mesh.data.polygons),
    'bones':len(rig.data.bones),
    'uv_layers':len(mesh.data.uv_layers),
    'actions':{action.name:{'frame_range':list(action.frame_range),'seconds':(action.frame_range[1]-action.frame_range[0])/scene.render.fps} for action in bpy.data.actions},
    'images':[{'name':image.name,'size':list(image.size),'colorspace':image.colorspace_settings.name} for image in bpy.data.images if image.type=='IMAGE'],
    'render':'Cycles CPU 16 samples, Standard / Medium High Contrast; same cameras, world and area lights as original comparisons',
}
container = SOURCE.read_bytes()
json_length = struct.unpack_from('<I',container,12)[0]
gltf = json.loads(container[20:20+json_length])
report['image_mime_types'] = {str(index):image.get('mimeType') for index,image in enumerate(gltf['images'])}
views = [
    ('front-full',(0,-3,.56),(0,0,.56),1.18,(720,1000)),
    ('threequarter-full',(1.6,-2.5,.75),(0,0,.56),1.18,(720,1000)),
    ('side-full',(3,0,.56),(0,0,.56),1.18,(720,1000)),
    ('back-full',(0,3,.56),(0,0,.56),1.18,(720,1000)),
    ('front-face',(0,-3,.91),(0,0,.91),.25,(900,900)),
    ('threequarter-face',(1.6,-3,.91),(0,0,.91),.25,(900,900)),
    ('side-face',(3,0,.91),(0,0,.91),.25,(900,900)),
]
if COMPACT:
    views = [view for view in views if view[0] == 'front-face']
for name,position,target,scale,resolution in views:
    camera.location = position
    camera.rotation_euler = (Vector(target)-camera.location).to_track_quat('-Z','Y').to_euler()
    camera.data.ortho_scale = scale
    scene.render.resolution_x,scene.render.resolution_y = resolution
    scene.render.resolution_percentage = 100
    scene.render.filepath = str(HERE / f'{PREFIX}-{name}.png')
    bpy.ops.render.render(write_still=True)
report['rendered_files'] = [f'{PREFIX}-{view[0]}.png' for view in views]
(HERE / f'{PREFIX}-verification.json').write_text(json.dumps(report,indent=2),encoding='utf-8')
if not COMPACT:
    bpy.ops.wm.save_as_mainfile(filepath=str(HERE / 'Fann-face-material-reimport.blend'))
print('REIMPORT_VERIFIED',json.dumps(report),flush=True)
