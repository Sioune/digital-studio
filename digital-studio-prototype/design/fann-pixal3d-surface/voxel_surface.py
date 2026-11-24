"""Independent OpenVDB surface repair experiment on decoded Fann geometry."""

import argparse
import hashlib
import json
from pathlib import Path
import sys
import time

import bpy
from mathutils import Matrix, Vector
import numpy as np


HERE = Path(__file__).resolve().parent
DEFAULT_SOURCE = HERE.parent / "fann-pixal3d-cpu" / "mesh-clean-candidate" / "cleaned-prepared.glb"


def file_hash(path):
    return hashlib.sha256(Path(path).read_bytes()).hexdigest()


def coordinates(obj):
    points = np.empty((len(obj.data.vertices), 3), dtype=np.float32)
    obj.data.vertices.foreach_get("co", points.ravel())
    transform = np.array(obj.matrix_world)
    return points @ transform[:3, :3].T + transform[:3, 3]


def topology(obj):
    mesh = obj.data
    mesh.calc_loop_triangles()
    faces = np.empty((len(mesh.loop_triangles), 3), dtype=np.int32)
    mesh.loop_triangles.foreach_get("vertices", faces.ravel())
    edges = np.concatenate((faces[:, [0, 1]], faces[:, [1, 2]], faces[:, [2, 0]]))
    direction = np.where(edges[:, 0] < edges[:, 1], 1, -1).astype(np.int8)
    edge_min, edge_max = edges.min(axis=1).astype(np.uint64), edges.max(axis=1).astype(np.uint64)
    packed = (edge_min << np.uint64(32)) | edge_max
    order = np.argsort(packed)
    unique_edges, starts, counts = np.unique(packed[order], return_index=True, return_counts=True)
    winding_sum = np.add.reduceat(direction[order].astype(np.int32), starts)
    conflicts = int(np.sum((counts == 2) & (np.abs(winding_sum) == 2)))
    canonical = np.sort(faces, axis=1)
    duplicates = len(faces) - len(np.unique(canonical, axis=0))
    points = coordinates(obj)
    return {"vertices": len(mesh.vertices), "polygons": len(mesh.polygons), "triangles": len(faces),
            "canonical_duplicate_faces": duplicates, "edges": len(unique_edges),
            "boundary_edges": int(np.sum(counts == 1)), "nonmanifold_edges": int(np.sum(counts > 2)),
            "two_face_winding_conflict_edges": conflicts,
            "winding_consistent": bool(conflicts == 0 and np.all(counts <= 2)),
            "watertight": bool(np.all(counts == 2)),
            "bounds_world_blender": [points.min(axis=0).tolist(), points.max(axis=0).tolist()]}


def export_geometry(obj, path):
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    bpy.ops.export_scene.gltf(filepath=str(path), export_format="GLB", use_selection=True,
                             export_animations=False, export_apply=True)


def render_views(obj, prefix, output, reference_bounds):
    scene = bpy.context.scene
    obj.hide_set(False)
    for other in scene.objects:
        if other.type == "MESH":
            other.hide_render = other != obj
    scene.render.engine = "BLENDER_WORKBENCH"
    scene.display.shading.light = "STUDIO"
    scene.display.shading.color_type = "MATERIAL"
    scene.display.shading.show_shadows = True
    scene.display.shading.show_cavity = True
    scene.display.shading.cavity_type = "BOTH"
    scene.display.shading.background_type = "WORLD"
    if scene.world is None:
        scene.world = bpy.data.worlds.new("Surface review background")
    scene.world.color = (0.035, 0.05, 0.06)
    scene.render.film_transparent = False
    scene.render.image_settings.file_format = "PNG"
    scene.render.resolution_percentage = 100
    clay = bpy.data.materials.get("Neutral surface clay") or bpy.data.materials.new("Neutral surface clay")
    clay.diffuse_color = (0.39, 0.45, 0.48, 1)
    obj.data.materials.clear()
    obj.data.materials.append(clay)
    camera = scene.camera
    if camera is None:
        bpy.ops.object.camera_add()
        camera = bpy.context.object
        scene.camera = camera
    camera.data.type = "ORTHO"
    low, high = np.array(reference_bounds[0]), np.array(reference_bounds[1])
    height = high[2] - low[2]
    center = (low + high) / 2

    def original_frame(point):
        # The raw Pixal asset faces opposite the retained studio avatar. Review
        # from the equivalent camera of a PI vertical rotation, without changing
        # geometry coordinates, so later texture sampling can reuse the grid.
        return Vector((center[0] - point[0] * height,
                       center[1] - point[1] * height, low[2] + point[2] * height))

    views = [
        ("front", (0, -3, .53), (0, 0, .53), 1.14, (720, 1000)),
        ("threequarter", (1.6, -3, .62), (0, 0, .53), 1.14, (720, 1000)),
        ("side", (3, 0, .53), (0, 0, .53), 1.14, (720, 1000)),
        ("back", (0, 3, .53), (0, 0, .53), 1.14, (720, 1000)),
        ("face", (0, -3, .9), (0, 0, .9), .25, (900, 900)),
        ("face-threequarter", (1.6, -3, .9), (0, 0, .9), .25, (900, 900)),
        ("left-hand", (.285, -3, .52), (.285, 0, .52), .21, (800, 800)),
        ("right-hand", (-.285, -3, .52), (-.285, 0, .52), .21, (800, 800)),
    ]
    files = []
    for label, position, target, scale, resolution in views:
        camera.location = original_frame(position)
        camera.rotation_euler = (original_frame(target) - camera.location).to_track_quat("-Z", "Y").to_euler()
        camera.data.ortho_scale = scale * height
        scene.render.resolution_x, scene.render.resolution_y = resolution
        file = output / f"{prefix}-{label}.png"
        scene.render.filepath = str(file)
        bpy.ops.render.render(write_still=True)
        files.append(file.name)
    return files


def main():
    arguments = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    parser = argparse.ArgumentParser()
    parser.add_argument("--source", type=Path, default=DEFAULT_SOURCE)
    parser.add_argument("--output", type=Path, default=HERE / "voxel-0014")
    parser.add_argument("--voxel-size", type=float, default=0.0014)
    parser.add_argument("--target-faces", type=int, default=250000)
    args = parser.parse_args(arguments)
    args.source = args.source.resolve()
    args.output = args.output.resolve()
    if args.voxel_size <= 0 or args.target_faces < 1:
        raise ValueError("Voxel size and requested face count must be positive")
    args.output.mkdir(parents=True, exist_ok=True)
    exported = args.output / "Fann-Pixal3D-surface.glb"
    if exported.exists():
        raise FileExistsError("Experiment output exists; choose another --output directory")
    started = time.monotonic()
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(args.source))
    source = max((obj for obj in bpy.data.objects if obj.type == "MESH"), key=lambda obj: len(obj.data.polygons))
    source.data.transform(source.matrix_world)
    source.parent = None
    source.matrix_world = Matrix.Identity(4)
    source.name = "Source_Decoded_Surface"
    source.data.materials.clear()
    source_report = topology(source)
    remeshed = source.copy()
    remeshed.data = source.data.copy()
    bpy.context.collection.objects.link(remeshed)
    remeshed.name = "OpenVDB_Surface_Before_Decimation"
    bpy.ops.object.select_all(action="DESELECT")
    remeshed.select_set(True)
    bpy.context.view_layer.objects.active = remeshed
    remeshed.data.remesh_voxel_size = args.voxel_size
    remeshed.data.remesh_voxel_adaptivity = 0
    remeshed.data.use_remesh_fix_poles = True
    remeshed.data.use_remesh_preserve_volume = True
    remeshed.data.use_remesh_preserve_attributes = False
    print("FANN_VDB_BEGIN", args.voxel_size, flush=True)
    bpy.ops.object.voxel_remesh()
    remeshed_report = topology(remeshed)
    export_geometry(remeshed, args.output / "Fann-Pixal3D-surface-before-decimation.glb")
    candidate = remeshed.copy()
    candidate.data = remeshed.data.copy()
    bpy.context.collection.objects.link(candidate)
    candidate.name = "Fann_OpenVDB_Surface_Candidate"
    bpy.context.view_layer.objects.active = candidate
    triangulate = candidate.modifiers.new("Triangulate_surface", "TRIANGULATE")
    bpy.ops.object.modifier_apply(modifier=triangulate.name)
    triangle_count = len(candidate.data.polygons)
    decimation_ratio = min(1.0, args.target_faces / triangle_count)
    if decimation_ratio < 1:
        decimate = candidate.modifiers.new("Independent_face_budget", "DECIMATE")
        decimate.decimate_type = "COLLAPSE"
        decimate.ratio = decimation_ratio
        decimate.use_collapse_triangulate = True
        bpy.ops.object.modifier_apply(modifier=decimate.name)
    for polygon in candidate.data.polygons:
        polygon.use_smooth = True
    candidate_report = topology(candidate)
    export_geometry(candidate, exported)
    report = {"source_path": str(args.source.resolve()), "source_sha256": file_hash(args.source),
              "blender_version": bpy.app.version_string,
              "voxel_size_original_normalized_units": args.voxel_size,
              "preserve_volume": True, "fix_poles": True, "adaptivity": 0,
              "requested_faces": args.target_faces, "decimation_ratio": decimation_ratio,
              "coordinate_frame": "original official Pixal GLB frame; PI alignment is review camera only",
              "uv_or_material_bake": False, "source": source_report, "openvdb": remeshed_report,
              "decimated": candidate_report, "exported_sha256": file_hash(exported),
              "exported_bytes": exported.stat().st_size}
    report["source_rendered"] = render_views(source, "source", args.output, source_report["bounds_world_blender"])
    report["openvdb_rendered"] = render_views(remeshed, "openvdb", args.output, source_report["bounds_world_blender"])
    report["candidate_rendered"] = render_views(candidate, "candidate", args.output, source_report["bounds_world_blender"])
    source.hide_render = True
    remeshed.hide_render = True
    source.hide_set(True)
    remeshed.hide_set(True)
    bpy.ops.wm.save_as_mainfile(filepath=str(args.output / "Fann-Pixal3D-surface.blend"))
    report["elapsed_seconds"] = time.monotonic() - started
    (args.output / "surface-report.json").write_text(json.dumps(report, indent=2), encoding="utf-8")
    print("FANN_SURFACE_EXPORTED", json.dumps({"voxel": args.voxel_size, "topology": candidate_report,
                                               "seconds": report["elapsed_seconds"], "output": str(exported)}), flush=True)


if __name__ == "__main__":
    main()
