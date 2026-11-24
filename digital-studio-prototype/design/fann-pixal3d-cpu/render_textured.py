"""Inspect the actual decoded PBR asset in a common neutral studio camera."""
import argparse
import hashlib
import json
import math
from pathlib import Path
import sys

import bpy
from mathutils import Vector


HERE = Path(__file__).resolve().parent


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--model', type=Path, required=True)
    parser.add_argument('--output', type=Path, default=HERE / 'texture-review')
    parser.add_argument('--yaw-degrees', type=float, default=180)
    args = parser.parse_args(sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else [])
    args.model = args.model.resolve()
    args.output = args.output.resolve()
    args.output.mkdir(parents=True, exist_ok=True)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(args.model))
    meshes = [obj for obj in bpy.data.objects if obj.type == 'MESH' and len(obj.data.polygons) > 1000]
    if not meshes:
        raise ValueError('The PBR asset contains no character mesh')
    points = [obj.matrix_world @ vertex.co for obj in meshes for vertex in obj.data.vertices]
    low = Vector(tuple(min(point[axis] for point in points) for axis in range(3)))
    high = Vector(tuple(max(point[axis] for point in points) for axis in range(3)))
    height = high.z - low.z
    if height <= 0:
        raise ValueError('The PBR asset has no vertical extent')
    objects = [obj for obj in bpy.data.objects if obj.parent is None]
    root = bpy.data.objects.new('Review alignment', None)
    bpy.context.scene.collection.objects.link(root)
    for obj in objects:
        obj.parent = root
    root.scale = (1 / height,) * 3
    root.rotation_euler.z = math.radians(args.yaw_degrees)
    center = (low + high) / 2
    offset = Vector((-center.x / height, -center.y / height, -low.z / height))
    offset.rotate(root.rotation_euler)
    root.location = offset
    scene = bpy.context.scene
    scene.render.engine = 'CYCLES'
    scene.cycles.device = 'CPU'
    scene.cycles.samples = 12
    scene.cycles.max_bounces = 2
    scene.cycles.use_denoising = True
    scene.render.film_transparent = True
    scene.render.image_settings.file_format = 'PNG'
    scene.render.resolution_percentage = 100
    scene.view_settings.view_transform = 'Standard'
    scene.view_settings.look = 'Medium High Contrast'
    scene.world = bpy.data.worlds.new('Neutral PBR review')
    scene.world.use_nodes = True
    background = scene.world.node_tree.nodes.get('Background')
    background.inputs['Color'].default_value = (.65, .72, .8, 1)
    background.inputs['Strength'].default_value = .5
    for position, energy, color, size in [((0, -2, 2), 100, (1, .94, .87), 3), ((-2, 1, 1.5), 50, (.64, .85, 1), 2)]:
        bpy.ops.object.light_add(type='AREA', location=position)
        light = bpy.context.object
        light.data.energy = energy
        light.data.color = color
        light.data.shape = 'DISK'
        light.data.size = size
        light.rotation_euler = (Vector((0, 0, .6)) - light.location).to_track_quat('-Z', 'Y').to_euler()
    bpy.ops.object.camera_add()
    camera = bpy.context.object
    camera.data.type = 'ORTHO'
    scene.camera = camera
    views = [
        ('front', (0, -3, .53), (0, 0, .53), 1.14, (720, 1000)),
        ('threequarter', (1.6, -3, .62), (0, 0, .53), 1.14, (720, 1000)),
        ('side', (3, 0, .53), (0, 0, .53), 1.14, (720, 1000)),
        ('back', (0, 3, .53), (0, 0, .53), 1.14, (720, 1000)),
        ('face', (0, -3, .9), (0, 0, .9), .25, (900, 900)),
    ]
    rendered = []
    for name, position, target, scale, resolution in views:
        camera.location = position
        camera.rotation_euler = (Vector(target) - camera.location).to_track_quat('-Z', 'Y').to_euler()
        camera.data.ortho_scale = scale
        scene.render.resolution_x, scene.render.resolution_y = resolution
        path = args.output / f'pbr-{name}.png'
        scene.render.filepath = str(path)
        bpy.ops.render.render(write_still=True)
        rendered.append(path.name)
    bpy.ops.wm.save_as_mainfile(filepath=str(args.output / 'Fann-Pixal3D-PBR-review.blend'))
    report = {
        'model': str(args.model),
        'sha256': hashlib.sha256(args.model.read_bytes()).hexdigest(),
        'display_alignment_yaw_degrees': args.yaw_degrees,
        'source_blender_bounds': [list(low), list(high)],
        'rendered_files': rendered,
        'materials': [material.name for obj in meshes for material in obj.data.materials],
    }
    (args.output / 'render-report.json').write_text(json.dumps(report, indent=2), encoding='utf-8')
    print('TEXTURED_REVIEW_RENDERED', json.dumps(report), flush=True)


if __name__ == '__main__':
    main()
