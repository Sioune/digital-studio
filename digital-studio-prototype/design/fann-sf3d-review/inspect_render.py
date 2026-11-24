"""Inspect and render a GLB in an isolated review folder with Blender.

blender -b -t 2 --python inspect_render.py -- input.glb output_dir [resolution]
Camera labels are axes of Blender's import coordinate system; they do not
assert which side is the character's face.
"""
import bpy
import json
import sys
from pathlib import Path
from mathutils import Vector

args = sys.argv[sys.argv.index('--') + 1:]
if len(args) < 2:
    raise SystemExit('Usage: inspect_render.py -- input.glb output_dir [resolution]')
source = Path(args[0]).resolve(strict=True)
out = Path(args[1]).resolve()
res = int(args[2]) if len(args) > 2 else 768
out.mkdir(parents=True, exist_ok=True)

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=str(source))
meshes = [obj for obj in bpy.context.scene.objects if obj.type == 'MESH']
if not meshes:
    raise RuntimeError('Imported file has no meshes')
bpy.context.view_layer.update()
# Tiny helper meshes can distort framing by enclosing the character. Keep the
# full inventory, but frame and render meshes with at least 1% of max vertices.
largest_mesh = max(len(obj.data.vertices) for obj in meshes)
subject_meshes = [obj for obj in meshes if len(obj.data.vertices) >= max(3, largest_mesh * 0.01)]
omitted_meshes = [obj for obj in meshes if obj not in subject_meshes]
for obj in omitted_meshes:
    obj.hide_render = True
points = [obj.matrix_world @ Vector(corner) for obj in subject_meshes for corner in obj.bound_box]
lo = Vector(tuple(min(p[i] for p in points) for i in range(3)))
hi = Vector(tuple(max(p[i] for p in points) for i in range(3)))
center = (lo + hi) / 2
span = hi - lo
largest = max(span)
if largest <= 0:
    raise RuntimeError('Imported meshes have degenerate bounds')

report = {
    'source': str(source), 'mesh_count': len(meshes),
    'render_omitted_low_vertex_meshes': [obj.name for obj in omitted_meshes],
    'vertices': sum(len(obj.data.vertices) for obj in meshes),
    'polygons': sum(len(obj.data.polygons) for obj in meshes),
    'triangles': sum(sum(len(poly.vertices) - 2 for poly in obj.data.polygons) for obj in meshes),
    'mesh_objects': [{'name': obj.name, 'vertices': len(obj.data.vertices),
                      'polygons': len(obj.data.polygons),
                      'uv_layers': len(obj.data.uv_layers),
                      'materials': [m.name if m else None for m in obj.data.materials]}
                     for obj in meshes],
    'armatures': [{'name': obj.name, 'bones': len(obj.data.bones)}
                  for obj in bpy.context.scene.objects if obj.type == 'ARMATURE'],
    'animations': [a.name for a in bpy.data.actions],
    'images': [{'name': im.name, 'size': list(im.size), 'source': im.source,
                'packed': bool(im.packed_file)} for im in bpy.data.images if im.size[0]],
    'bounds_min': list(lo), 'bounds_max': list(hi), 'span': list(span),
}
(out / 'mesh-info.json').write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding='utf-8')

scene = bpy.context.scene
scene.render.engine = 'BLENDER_EEVEE'
scene.render.resolution_x = res
scene.render.resolution_y = res
scene.render.resolution_percentage = 100
scene.render.image_settings.file_format = 'PNG'
scene.render.film_transparent = False
scene.world = scene.world or bpy.data.worlds.new('Review world')
scene.world.color = (0.10, 0.10, 0.10)
scene.view_settings.view_transform = 'Standard'

def aim(obj, target):
    obj.rotation_euler = (target - obj.location).to_track_quat('-Z', 'Y').to_euler()

for name, offset, power, size in [
    ('Key', (-2, -3, 4), 600, 3),
    ('Fill', (3, -1, 2), 350, 4),
    ('Rim', (0, 4, 3), 500, 3),
]:
    light = bpy.data.lights.new(name, 'AREA')
    light.energy = power * largest * largest
    light.shape = 'DISK'
    light.size = size * largest
    ob = bpy.data.objects.new(name, light)
    scene.collection.objects.link(ob)
    ob.location = center + Vector(offset) * largest
    aim(ob, center)

cam_data = bpy.data.cameras.new('Review camera')
cam_data.type = 'ORTHO'
cam_data.ortho_scale = largest * 1.22
cam = bpy.data.objects.new('Review camera', cam_data)
scene.collection.objects.link(cam)
scene.camera = cam
for name, direction in [('minus-y', (0, -1, 0)), ('plus-x', (1, 0, 0)),
                        ('plus-y', (0, 1, 0)), ('minus-x', (-1, 0, 0))]:
    cam.location = center + Vector(direction) * largest * 4
    aim(cam, center)
    scene.render.filepath = str(out / (name + '.png'))
    bpy.ops.render.render(write_still=True)

print('REVIEW_COMPLETE', out)
