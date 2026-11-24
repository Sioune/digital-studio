"""Render decoded geometry and the existing mesh under the same clay shading."""
import argparse
import hashlib
import json
import math
from pathlib import Path
import sys

import bpy
from mathutils import Vector


HERE = Path(__file__).resolve().parent
ROOT = HERE.parent.parent


def render_asset(source, prefix, output, alignment_yaw=0):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(source))
    meshes = [obj for obj in bpy.data.objects if obj.type == 'MESH' and len(obj.data.polygons) > 1000]
    if not meshes:
        raise ValueError('Imported asset has no character-sized mesh')
    for rig in [obj for obj in bpy.data.objects if obj.type == 'ARMATURE']:
        rig.data.pose_position = 'REST'
    for obj in bpy.data.objects:
        if obj.type == 'MESH' and obj not in meshes:
            obj.hide_render = True
    bpy.context.view_layer.update()
    points = [obj.matrix_world @ vertex.co for obj in meshes for vertex in obj.data.vertices]
    low = Vector(tuple(min(point[axis] for point in points) for axis in range(3)))
    high = Vector(tuple(max(point[axis] for point in points) for axis in range(3)))
    height = high.z - low.z
    if height <= 0:
        raise ValueError('Imported character has no height')
    roots = [obj for obj in bpy.data.objects if obj.parent is None]
    root = bpy.data.objects.new('Review normalization', None)
    bpy.context.scene.collection.objects.link(root)
    for obj in roots:
        obj.parent = root
    root.scale = (1 / height,) * 3
    center = (low + high) / 2
    root.rotation_euler.z = alignment_yaw
    offset = Vector((-center.x / height, -center.y / height, -low.z / height))
    offset.rotate(root.rotation_euler)
    root.location = offset
    clay = bpy.data.materials.new('Neutral geometry review')
    clay.diffuse_color = (.39, .45, .48, 1)
    for obj in meshes:
        obj.data.materials.clear()
        obj.data.materials.append(clay)
    scene = bpy.context.scene
    scene.render.engine = 'BLENDER_WORKBENCH'
    scene.display.shading.light = 'STUDIO'
    scene.display.shading.color_type = 'MATERIAL'
    scene.display.shading.show_shadows = True
    scene.display.shading.show_cavity = True
    scene.display.shading.cavity_type = 'BOTH'
    scene.display.shading.background_type = 'WORLD'
    scene.world = bpy.data.worlds.new('Review background')
    scene.world.color = (.035, .05, .06)
    scene.render.film_transparent = False
    scene.render.image_settings.file_format = 'PNG'
    scene.render.resolution_percentage = 100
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
        ('face-threequarter', (1.6, -3, .9), (0, 0, .9), .25, (900, 900)),
    ]
    files = []
    for name, position, target, scale, resolution in views:
        camera.location = position
        camera.rotation_euler = (Vector(target) - camera.location).to_track_quat('-Z', 'Y').to_euler()
        camera.data.ortho_scale = scale
        scene.render.resolution_x, scene.render.resolution_y = resolution
        file = output / f'{prefix}-{name}.png'
        scene.render.filepath = str(file)
        bpy.ops.render.render(write_still=True)
        files.append(file.name)
    bpy.ops.wm.save_as_mainfile(filepath=str(output / f'{prefix}-review.blend'))
    return {
        'source': str(source),
        'source_sha256': hashlib.sha256(source.read_bytes()).hexdigest(),
        'meshes': len(meshes),
        'vertices': sum(len(obj.data.vertices) for obj in meshes),
        'polygons': sum(len(obj.data.polygons) for obj in meshes),
        'source_blender_bounds': [list(low), list(high)],
        'normalized_height': 1,
        'display_alignment_yaw_radians': alignment_yaw,
        'shading': 'Same neutral clay, Workbench studio light, rest pose',
        'textures_applied': False,
        'rendered_files': files,
    }


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--candidate', type=Path, default=HERE / 'output/Fann-Pixal3D-CPU-geometry.glb')
    parser.add_argument('--output', type=Path, default=HERE / 'geometry-review')
    args = parser.parse_args(sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else [])
    args.candidate = args.candidate.resolve()
    args.output = args.output.resolve()
    if not args.candidate.is_file():
        raise FileNotFoundError('Decoded geometry GLB is not available yet')
    args.output.mkdir(parents=True, exist_ok=True)
    report = {
        'existing': render_asset(ROOT / 'dist/fann-3d.glb', 'existing', args.output),
        'decoded': render_asset(args.candidate, 'decoded', args.output, alignment_yaw=math.pi),
    }
    (args.output / 'render-report.json').write_text(json.dumps(report, indent=2), encoding='utf-8')
    print('GEOMETRY_REVIEW_RENDERED', json.dumps(report), flush=True)


if __name__ == '__main__':
    main()
