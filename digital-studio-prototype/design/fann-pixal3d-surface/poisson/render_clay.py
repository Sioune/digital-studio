"""Render independent reconstructed geometry for visual review in Blender."""

import argparse
import hashlib
import json
import math
from pathlib import Path
import sys

import bpy
from mathutils import Vector


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--candidate", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--extra", type=Path, action="append", default=[])
    parser.add_argument("--views", nargs="+")
    args = parser.parse_args(sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else [])
    # Blender resolves relative render paths against its own working context.
    # Resolve before setting scene.render.filepath so reviews stay in the
    # requested experiment directory.
    args.candidate = args.candidate.resolve()
    args.output = args.output.resolve()
    args.extra = [path.resolve() for path in args.extra]
    args.output.mkdir(parents=True, exist_ok=True)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(args.candidate))
    for extra in args.extra:
        bpy.ops.import_scene.gltf(filepath=str(extra))
    meshes = [obj for obj in bpy.data.objects if obj.type == "MESH" and len(obj.data.polygons) > 0]
    if not meshes:
        raise ValueError("No character-sized reconstructed mesh found")
    points = [obj.matrix_world @ vertex.co for obj in meshes for vertex in obj.data.vertices]
    low = Vector([min(point[axis] for point in points) for axis in range(3)])
    high = Vector([max(point[axis] for point in points) for axis in range(3)])
    height = high.z - low.z
    root = bpy.data.objects.new("Review normalization", None)
    bpy.context.scene.collection.objects.link(root)
    for obj in meshes:
        obj.parent = root
    root.scale = (1 / height,) * 3
    root.rotation_euler.z = math.pi
    center = (low + high) / 2
    offset = Vector((-center.x / height, -center.y / height, -low.z / height))
    offset.rotate(root.rotation_euler)
    root.location = offset
    clay = bpy.data.materials.new("Neutral reconstruction review clay")
    clay.diffuse_color = (.39, .45, .48, 1)
    for obj in meshes:
        obj.data.materials.clear()
        obj.data.materials.append(clay)
    scene = bpy.context.scene
    scene.render.engine = "BLENDER_WORKBENCH"
    scene.display.shading.light = "STUDIO"
    scene.display.shading.color_type = "MATERIAL"
    scene.display.shading.show_shadows = True
    scene.display.shading.show_cavity = True
    scene.display.shading.cavity_type = "BOTH"
    scene.display.shading.background_type = "WORLD"
    scene.world = bpy.data.worlds.new("Review background")
    scene.world.color = (.035, .05, .06)
    scene.render.image_settings.file_format = "PNG"
    scene.render.resolution_percentage = 100
    bpy.ops.object.camera_add()
    camera = bpy.context.object
    camera.data.type = "ORTHO"
    scene.camera = camera
    views = [
        ("front", (0, -3, .53), (0, 0, .53), 1.14, (720, 1000)),
        ("threequarter", (1.6, -3, .62), (0, 0, .53), 1.14, (720, 1000)),
        ("side", (3, 0, .53), (0, 0, .53), 1.14, (720, 1000)),
        ("back", (0, 3, .53), (0, 0, .53), 1.14, (720, 1000)),
        ("face", (0, -3, .9), (0, 0, .9), .25, (900, 900)),
        ("face-threequarter", (1.6, -3, .9), (0, 0, .9), .25, (900, 900)),
        ("left-hand", (-.26, -3, .5), (-.26, 0, .5), .25, (900, 900)),
        ("right-hand", (.26, -3, .5), (.26, 0, .5), .25, (900, 900)),
    ]
    rendered = []
    if args.views:
        known = {view[0] for view in views}
        if set(args.views) - known:
            raise ValueError("Unknown requested review view")
        views = [view for view in views if view[0] in args.views]
    for name, position, target, scale, resolution in views:
        camera.location = position
        camera.rotation_euler = (Vector(target) - camera.location).to_track_quat("-Z", "Y").to_euler()
        camera.data.ortho_scale = scale
        scene.render.resolution_x, scene.render.resolution_y = resolution
        path = args.output / f"{name}.png"
        scene.render.filepath = str(path)
        bpy.ops.render.render(write_still=True)
        rendered.append(str(path))
    bpy.ops.wm.save_as_mainfile(filepath=str(args.output / "review.blend"))
    report = {
        "source": str(args.candidate),
        "source_sha256": hashlib.sha256(args.candidate.read_bytes()).hexdigest(),
        "extra_geometry": [{"source": str(path), "sha256": hashlib.sha256(path.read_bytes()).hexdigest()} for path in args.extra],
        "source_blender_bounds": [list(low), list(high)],
        "normalized_review_height": 1,
        "review_alignment_yaw_radians": math.pi,
        "shading": "same neutral clay, Workbench studio light and cavity",
        "textures_used": False, "rendered_files": rendered,
    }
    (args.output / "render-report.json").write_text(json.dumps(report, indent=2), encoding="utf-8")
    print("POISSON_CLAY_RENDERED", json.dumps(report), flush=True)


if __name__ == "__main__":
    main()
