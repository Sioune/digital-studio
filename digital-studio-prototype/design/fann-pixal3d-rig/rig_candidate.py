"""Bind a completed Pixal3D material asset to the retained Fann rig.

Blender CLI uses --model for the finished, textured static asset. --self-test
only checks the weight-transfer method on a tiny synthetic mesh. This script
never writes studio files or silently substitutes an unrigged asset.
"""

import argparse
from array import array
import hashlib
import json
import math
from pathlib import Path
import struct
import sys

import bpy
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree
import numpy as np


HERE = Path(__file__).resolve().parent
CLIPS = {"Fann_Tech_Idle": 5.0, "Fann_Tech_Walk_InPlace": 4 / 3, "Fann_Talk": 5.0}


def file_hash(path):
    digest = hashlib.sha256()
    with Path(path).open("rb") as stream:
        for chunk in iter(lambda: stream.read(4 * 1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def glb_info(path):
    with Path(path).open("rb") as stream:
        header = stream.read(12)
        magic, version, total = struct.unpack("<4sII", header)
        if magic != b"glTF" or version != 2 or total != Path(path).stat().st_size:
            raise ValueError("Input must be a complete GLB2 file")
        length, kind = struct.unpack("<II", stream.read(8))
        if kind != 0x4E4F534A:
            raise ValueError("GLB JSON chunk is missing")
        document = json.loads(stream.read(length))
    triangles = 0
    primitive_vertices = 0
    position_accessors = set()
    for mesh in document.get("meshes", []):
        for primitive in mesh["primitives"]:
            if primitive.get("mode", 4) != 4:
                raise ValueError("Candidate must use triangle primitives")
            position_accessor = primitive["attributes"]["POSITION"]
            position_accessors.add(position_accessor)
            primitive_vertices += document["accessors"][position_accessor]["count"]
            accessor = primitive.get("indices", position_accessor)
            corners = document["accessors"][accessor]["count"]
            if corners % 3:
                raise ValueError("Triangle primitive has an incomplete triangle")
            triangles += corners // 3
    animations = {}
    for animation in document.get("animations", []):
        accessors = [document["accessors"][sampler["input"]] for sampler in animation["samplers"]]
        animations[animation["name"]] = max(value["max"][0] for value in accessors) - min(value["min"][0] for value in accessors)
    return {"triangles": triangles, "loops": triangles * 3,
            "vertices": sum(document["accessors"][index]["count"] for index in position_accessors),
            "primitive_vertices": primitive_vertices,
            "mesh_count": len(document.get("meshes", [])),
            "mesh_names": [mesh.get("name", "") for mesh in document.get("meshes", [])],
            "primitive_count": sum(len(mesh["primitives"]) for mesh in document.get("meshes", [])),
            "bones": [len(skin["joints"]) for skin in document.get("skins", [])],
            "animations": animations, "materials": len(document.get("materials", [])),
            "material_names": [material.get("name", "") for material in document.get("materials", [])],
            "images": len(document.get("images", []))}


def world_vertices(obj, evaluated=False):
    dependency_graph = bpy.context.evaluated_depsgraph_get()
    source = obj.evaluated_get(dependency_graph) if evaluated else obj
    mesh = source.to_mesh() if evaluated else source.data
    points = np.empty((len(mesh.vertices), 3), dtype=np.float32)
    mesh.vertices.foreach_get("co", points.ravel())
    matrix = np.array(source.matrix_world, dtype=np.float64)
    points = points @ matrix[:3, :3].T + matrix[:3, 3]
    if evaluated:
        source.to_mesh_clear()
    return points


def bounds(points):
    return [points.min(axis=0).tolist(), points.max(axis=0).tolist()]


def transfer_groups(source, target):
    for group in source.vertex_groups:
        target.vertex_groups.new(name=group.name)
    modifier = target.modifiers.new("Fann_Rest_Weight_Transfer", "DATA_TRANSFER")
    modifier.object = source
    modifier.use_vert_data = True
    modifier.data_types_verts = {"VGROUP_WEIGHTS"}
    modifier.vert_mapping = "POLYINTERP_NEAREST"
    modifier.layers_vgroup_select_src = "ALL"
    modifier.layers_vgroup_select_dst = "NAME"
    modifier.mix_mode = "REPLACE"
    modifier.mix_factor = 1.0
    bpy.context.view_layer.objects.active = target
    bpy.ops.object.select_all(action="DESELECT")
    target.select_set(True)
    bpy.ops.object.modifier_apply(modifier=modifier.name)


def normalize_weights(mesh, allowed_bones, maximum=4):
    allowed = {group.index for group in mesh.vertex_groups if group.name in allowed_bones}
    if not allowed:
        raise ValueError("Weight transfer did not create any matching bone groups")
    unbound_count = 0
    first_unbound = []
    removed_mass_sum = 0.0
    removed_mass_max = 0.0
    bound_count = 0
    changed_count = 0
    maximum_before = 0
    maximum_after = 0
    sum_min = math.inf
    sum_max = -math.inf
    for vertex in mesh.data.vertices:
        original = [(group.group, group.weight) for group in vertex.groups]
        values = sorted(((index, weight) for index, weight in original
                         if index in allowed and math.isfinite(weight) and weight > 1e-8),
                        key=lambda item: (-item[1], item[0]))
        maximum_before = max(maximum_before, len(values))
        original_sum = sum(weight for _, weight in values)
        kept = values[:maximum]
        kept_sum = sum(weight for _, weight in kept)
        if kept_sum <= 0:
            unbound_count += 1
            if len(first_unbound) < 12:
                first_unbound.append(vertex.index)
            continue
        removed_mass = (original_sum - kept_sum) / original_sum
        removed_mass_sum += removed_mass
        removed_mass_max = max(removed_mass_max, removed_mass)
        bound_count += 1
        if len(original) != len(kept) or abs(kept_sum - 1.0) > 1e-6:
            kept_indices = {index for index, _ in kept}
            for index, _ in original:
                if index not in kept_indices:
                    mesh.vertex_groups[index].remove([vertex.index])
            for index, weight in kept:
                mesh.vertex_groups[index].add([vertex.index], weight / kept_sum, "REPLACE")
            changed_count += 1
        actual_sum = sum(group.weight for group in vertex.groups)
        sum_min = min(sum_min, actual_sum)
        sum_max = max(sum_max, actual_sum)
        maximum_after = max(maximum_after, len(vertex.groups))
    if unbound_count:
        raise ValueError(f"Weight transfer left {unbound_count} vertices unbound, first IDs {first_unbound}")
    if not bound_count:
        raise ValueError("Candidate has no vertices to normalize")
    return {"unbound_vertices": 0, "maximum_influences_before": maximum_before,
            "maximum_influences_after": maximum_after, "changed_vertices": changed_count,
            "weight_sum_min": sum_min, "weight_sum_max": sum_max,
            "removed_weight_mass_max": removed_mass_max,
            "removed_weight_mass_mean": removed_mass_sum / bound_count}


def region_report(mesh, source):
    groups = {group.index: group.name for group in mesh.vertex_groups}
    source_points = [source.matrix_world @ vertex.co for vertex in source.data.vertices]
    tree = BVHTree.FromPolygons(source_points, [tuple(polygon.vertices) for polygon in source.data.polygons])
    regions = {}
    for vertex in mesh.data.vertices:
        position = mesh.matrix_world @ vertex.co
        distance = tree.find_nearest(position)[3]
        dominant = max(vertex.groups, key=lambda group: group.weight)
        name = groups[dominant.group]
        if "Hand" in name:
            region = "left_hand_and_fingers" if "Left" in name else "right_hand_and_fingers"
        elif "ForeArm" in name:
            region = "left_forearm" if "Left" in name else "right_forearm"
        elif "Foot" in name or "ToeBase" in name:
            region = "left_shoe" if "Left" in name else "right_shoe"
        elif "Leg" in name:
            region = "left_leg" if "Left" in name else "right_leg"
        elif "Head" in name or "Neck" in name:
            region = "head_and_neck"
        else:
            region = "torso_and_upper_arms"
        if region not in regions:
            regions[region] = {"vertices": 0, "minimum": [math.inf] * 3,
                               "maximum": [-math.inf] * 3, "distances": array("f")}
        item = regions[region]
        item["vertices"] += 1
        for axis in range(3):
            item["minimum"][axis] = min(item["minimum"][axis], position[axis])
            item["maximum"][axis] = max(item["maximum"][axis], position[axis])
        item["distances"].append(distance)
    report = {}
    for name, item in regions.items():
        distances = np.frombuffer(item["distances"], dtype=np.float32)
        report[name] = {"vertices": item["vertices"],
                        "bounds_world_rest": [item["minimum"], item["maximum"]],
                        "distance_to_source_median": float(np.median(distances)),
                        "distance_to_source_p95": float(np.quantile(distances, 0.95)),
                        "distance_to_source_max": float(distances.max())}
    return report


def shoe_indices(mesh, side):
    indices = {mesh.vertex_groups[name].index for name in ["mixamorig:" + side + "Foot", "mixamorig:" + side + "ToeBase"]
               if name in mesh.vertex_groups}
    return [vertex.index for vertex in mesh.data.vertices if sum(group.weight for group in vertex.groups if group.group in indices) > 0.35]


def measure_clips(rig, mesh):
    rig.data.pose_position = "POSE"
    for track in rig.animation_data.nla_tracks:
        track.mute = True
    scene = bpy.context.scene
    left, right = shoe_indices(mesh, "Left"), shoe_indices(mesh, "Right")
    if not left or not right:
        raise ValueError("Candidate has no weighted shoe vertices on one side")
    report = {"left_shoe_vertices": len(left), "right_shoe_vertices": len(right), "clips": {}}
    for name in CLIPS:
        print("FANN_MEASURE_CLIP_START", name, flush=True)
        action = bpy.data.actions.get(name)
        if action is None:
            raise ValueError("Required animation is missing: " + name)
        rig.animation_data.action = action
        if action.slots:
            rig.animation_data.action_slot = action.slots[0]
        start, end = (int(round(value)) for value in action.frame_range)
        samples = []
        for frame in range(start, end + 1):
            scene.frame_set(frame)
            bpy.context.view_layer.update()
            points = world_vertices(mesh, evaluated=True)
            if not np.isfinite(points).all():
                raise ValueError(f"Nonfinite skinned geometry in {name} frame {frame}")
            samples.append({"frame": frame, "global_min_z": float(points[:, 2].min()),
                            "left_sole_min_z": float(points[left, 2].min()),
                            "right_sole_min_z": float(points[right, 2].min()),
                            "left_shoe_center": points[left].mean(axis=0).tolist(),
                            "right_shoe_center": points[right].mean(axis=0).tolist()})
        report["clips"][name] = {"duration_seconds": (end - start) / scene.render.fps,
                                 "frame_start": start, "frame_end": end, "samples": samples}
        rig.animation_data.action = None
        print("FANN_MEASURE_CLIP_DONE", name, len(samples), flush=True)
    return report


def rebuild_tracks(rig):
    rig.animation_data_clear()
    rig.animation_data_create()
    for name in CLIPS:
        action = bpy.data.actions.get(name)
        if action is None:
            raise ValueError("Source rig action is missing: " + name)
        track = rig.animation_data.nla_tracks.new()
        track.name = name
        strip = track.strips.new(name, int(round(action.frame_range[0])), action)
        if action.slots:
            strip.action_slot = action.slots[0]


def self_test():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    source_data = bpy.data.meshes.new("TransferMethodSource")
    source_data.from_pydata([(0, 0, 0), (1, 0, 0), (1, 1, 0), (0, 1, 0)], [], [(0, 1, 2), (0, 2, 3)])
    source = bpy.data.objects.new("TransferMethodSource", source_data)
    bpy.context.collection.objects.link(source)
    left = source.vertex_groups.new(name="Left")
    right = source.vertex_groups.new(name="Right")
    left.add([0, 3], 1.0, "REPLACE")
    right.add([1, 2], 1.0, "REPLACE")
    target_data = bpy.data.meshes.new("TransferMethodTarget")
    target_data.from_pydata([(0.2, 0.2, 0.01), (0.8, 0.2, 0.01), (0.2, 0.8, 0.01)], [], [(0, 1, 2)])
    target = bpy.data.objects.new("TransferMethodTarget", target_data)
    bpy.context.collection.objects.link(target)
    uv_layer = target_data.uv_layers.new(name="PreservedUV")
    for loop, uv in zip(uv_layer.data, [(0.125, 0.25), (0.875, 0.25), (0.125, 0.75)]):
        loop.uv = uv
    target_data.polygons[0].use_smooth = True
    custom_normals = [Vector(value).normalized() for value in [(0, 0, 1), (0.2, 0, 1), (0, 0.3, 1)]]
    target_data.normals_split_custom_set(custom_normals)
    target_data.update()

    def surface_snapshot():
        return {"vertices": np.array([vertex.co[:] for vertex in target_data.vertices]),
                "loops": np.array([loop.vertex_index for loop in target_data.loops]),
                "polygons": np.array([polygon.vertices[:] for polygon in target_data.polygons]),
                "uv": np.array([loop.uv[:] for loop in target_data.uv_layers["PreservedUV"].data]),
                "corner_normals": np.array([normal.vector[:] for normal in target_data.corner_normals]),
                "has_custom_normals": target_data.has_custom_normals}

    before_surface = surface_snapshot()
    if not before_surface["has_custom_normals"]:
        raise AssertionError("Synthetic target did not acquire custom corner normals")
    transfer_groups(source, target)
    actual = []
    for vertex in target.data.vertices:
        weights = {target.vertex_groups[group.group].name: group.weight for group in vertex.groups}
        expected = {"Left": 1 - vertex.co.x, "Right": vertex.co.x}
        if any(abs(weights.get(name, 0) - value) > 1e-5 for name, value in expected.items()):
            raise AssertionError((weights, expected))
        actual.append(weights)
    normalized = normalize_weights(target, {"Left", "Right"})
    extra = [target.vertex_groups.new(name="Extra" + str(index)) for index in range(4)]
    for group, weight in zip(extra, [0.05, 0.15, 0.3, 0.4]):
        group.add([0], weight, "REPLACE")
    rejected = target.vertex_groups.new(name="NonBone")
    rejected.add([0], 0.7, "REPLACE")
    pruned = normalize_weights(target, {"Left", "Right", *(group.name for group in extra)})
    first_weights = {target.vertex_groups[group.group].name: group.weight for group in target_data.vertices[0].groups}
    expected_pruned = {"Left": 0.8 / 1.7, "Right": 0.2 / 1.7,
                       "Extra2": 0.3 / 1.7, "Extra3": 0.4 / 1.7}
    if set(first_weights) != set(expected_pruned):
        raise AssertionError((first_weights, expected_pruned))
    if any(abs(first_weights[name] - weight) > 1e-6 for name, weight in expected_pruned.items()):
        raise AssertionError((first_weights, expected_pruned))
    after_surface = surface_snapshot()
    for name, value in before_surface.items():
        if not np.array_equal(value, after_surface[name]):
            raise AssertionError("Weight-only processing changed surface attribute: " + name)
    regions = region_report(target, source)
    region = regions["torso_and_upper_arms"]
    if region["vertices"] != 3 or abs(region["distance_to_source_median"] - 0.01) > 1e-6:
        raise AssertionError(regions)
    report = {"method": "POLYINTERP_NEAREST", "synthetic_vertices": 3, "interpolated_weights": actual,
              "normalization": normalized, "pruning": pruned, "pruned_first_vertex": first_weights,
              "surface_attributes_unchanged": list(before_surface), "region_statistics": regions,
              "scope": "method-only; no final Pixal rig or deformation acceptance"}
    (HERE / "method-self-test.json").write_text(json.dumps(report, indent=2), encoding="utf-8")
    print("FANN_RIG_METHOD_TEST_PASSED", json.dumps(report), flush=True)


def main():
    arguments = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    parser = argparse.ArgumentParser()
    parser.add_argument("--model", type=Path)
    parser.add_argument("--patch-model", type=Path,
                        help="Optional independent static textured patch in the same frame as --model.")
    parser.add_argument("--rig", type=Path, default=HERE / "source" / "Fann-existing-rig.glb")
    parser.add_argument("--output", type=Path, default=HERE / "candidate")
    parser.add_argument("--yaw-degrees", type=float, default=180)
    parser.add_argument("--max-input-triangles", type=int, default=None,
                        help="Optional explicit triangle limit. The default does not impose a face budget.")
    parser.add_argument("--self-test", action="store_true")
    args = parser.parse_args(arguments)
    args.rig = args.rig.resolve()
    args.output = args.output.resolve()
    if args.model is not None:
        args.model = args.model.resolve()
    if args.patch_model is not None:
        args.patch_model = args.patch_model.resolve()
    if args.self_test:
        self_test()
        return
    if args.model is None:
        raise ValueError("--model must point to the completed textured asset")
    source_info, target_info = glb_info(args.rig), glb_info(args.model)
    patch_info = glb_info(args.patch_model) if args.patch_model is not None else None
    if source_info["bones"] != [53] or set(source_info["animations"]) != set(CLIPS):
        raise ValueError("Stable source must have 53 bones and all three named clips")
    input_triangles = target_info["triangles"] + (patch_info["triangles"] if patch_info is not None else 0)
    if args.max_input_triangles is not None and input_triangles > args.max_input_triangles:
        raise ValueError("Candidate exceeds the explicitly requested --max-input-triangles limit")
    if target_info["bones"] or target_info["images"] == 0:
        raise ValueError("Target must be a static material asset with real images")
    if patch_info is not None and (patch_info["bones"] or patch_info["animations"] or patch_info["images"] == 0):
        raise ValueError("Patch must be a static material asset with real images")
    args.output.mkdir(parents=True, exist_ok=True)
    exported = args.output / "Fann-Pixal3D-rig-candidate.glb"
    if exported.exists():
        raise FileExistsError("Candidate already exists; choose another --output directory")
    bpy.ops.wm.read_factory_settings(use_empty=True)
    print("FANN_RIG_IMPORT_SOURCE", args.rig, flush=True)
    bpy.ops.import_scene.gltf(filepath=str(args.rig))
    rig = next(obj for obj in bpy.data.objects if obj.type == "ARMATURE")
    source = next(obj for obj in bpy.data.objects if obj.type == "MESH"
                  and any(modifier.type == "ARMATURE" and modifier.object == rig for modifier in obj.modifiers))
    rig.data.pose_position = "REST"
    before = set(bpy.data.objects)
    print("FANN_RIG_IMPORT_BODY", args.model, flush=True)
    bpy.ops.import_scene.gltf(filepath=str(args.model))
    if args.patch_model is not None:
        print("FANN_RIG_IMPORT_PATCH", args.patch_model, flush=True)
        bpy.ops.import_scene.gltf(filepath=str(args.patch_model))
    targets = [obj for obj in bpy.data.objects if obj not in before and obj.type == "MESH"]
    if not targets:
        raise ValueError("Target asset has no mesh")
    bpy.ops.object.select_all(action="DESELECT")
    for obj in targets:
        obj.select_set(True)
    bpy.context.view_layer.objects.active = targets[0]
    if len(targets) > 1:
        bpy.ops.object.join()
    target = bpy.context.view_layer.objects.active
    target.name = "Fann_Pixal3D_Skinned_Candidate"
    imported_geometry = {"vertices": len(target.data.vertices), "loops": len(target.data.loops),
                         "polygons": len(target.data.polygons), "uv_layers": len(target.data.uv_layers),
                         "has_custom_normals": target.data.has_custom_normals,
                         "material_names": [material.name if material is not None else None
                                            for material in target.data.materials]}
    target.data.transform(target.matrix_world)
    target.parent = None
    target.matrix_world = Matrix.Identity(4)
    target.data.transform(Matrix.Rotation(math.radians(args.yaw_degrees), 4, "Z"))
    source_points, target_points = world_vertices(source), world_vertices(target)
    source_min, source_max = source_points.min(axis=0), source_points.max(axis=0)
    target_min, target_max = target_points.min(axis=0), target_points.max(axis=0)
    scale = (source_max[2] - source_min[2]) / (target_max[2] - target_min[2])
    source_center = (source_min + source_max) / 2
    target_center = (target_min + target_max) / 2
    offset = Vector((source_center[0] - scale * target_center[0], source_center[1] - scale * target_center[1],
                     source_min[2] - scale * target_min[2]))
    target.data.transform(Matrix.Translation(offset) @ Matrix.Scale(scale, 4))
    target.data.update()
    bpy.context.view_layer.update()
    print("FANN_RIG_TRANSFER_START", imported_geometry, flush=True)
    transfer_groups(source, target)
    print("FANN_RIG_NORMALIZE_START", flush=True)
    normalized = normalize_weights(target, set(rig.data.bones.keys()))
    print("FANN_RIG_NORMALIZE_DONE", normalized, flush=True)
    regions = region_report(target, source)
    print("FANN_RIG_REGIONS_DONE", {name: item["vertices"] for name, item in regions.items()}, flush=True)
    target.parent = rig
    target.matrix_parent_inverse = rig.matrix_world.inverted()
    target.matrix_world = Matrix.Identity(4)
    modifier = target.modifiers.new("Fann_Rig", "ARMATURE")
    modifier.object = rig
    modifier.use_vertex_groups = True
    report = {"source_rig_sha256": file_hash(args.rig), "static_model_sha256": file_hash(args.model),
              "source_info": source_info, "static_info": target_info,
              "patch_model": {"path": str(args.patch_model), "sha256": file_hash(args.patch_model),
                              "info": patch_info} if args.patch_model is not None else None,
              "imported_geometry": imported_geometry,
              "input_triangles_total": input_triangles,
              "export_objects": {"target_object": target.name, "target_mesh": target.data.name,
                                 "retained_rig_object": rig.name, "source_object": source.name,
                                 "source_mesh": source.data.name},
              "alignment": {"world_vertical_yaw_degrees": args.yaw_degrees, "uniform_scale": float(scale),
                            "world_offset": list(offset), "source_rest_bounds": bounds(source_points),
                            "target_aligned_rest_bounds": bounds(world_vertices(target))},
              "weights": normalized, "regions": regions,
              "scope": "independent skin-transfer candidate; new sole/stride and visual acceptance required"}
    report["poses_before_export"] = measure_clips(rig, target)
    rebuild_tracks(rig)
    rig.data.pose_position = "POSE"
    bpy.ops.object.select_all(action="DESELECT")
    rig.select_set(True)
    target.select_set(True)
    bpy.context.view_layer.objects.active = rig
    print("FANN_RIG_EXPORT_START", exported, flush=True)
    bpy.ops.export_scene.gltf(filepath=str(exported), export_format="GLB", use_selection=True,
                             export_animations=True, export_animation_mode="NLA_TRACKS")
    report["exported_info"] = glb_info(exported)
    if report["exported_info"]["bones"] != [53] or set(report["exported_info"]["animations"]) != set(CLIPS):
        raise ValueError("Export did not retain the complete rig and clips")
    for name, duration in CLIPS.items():
        if abs(report["exported_info"]["animations"][name] - duration) > 1 / bpy.context.scene.render.fps:
            raise ValueError("Exported animation duration changed: " + name)
    source.hide_render = True
    source.hide_set(True)
    for track in rig.animation_data.nla_tracks:
        track.mute = track.name != "Fann_Tech_Idle"
    bpy.context.scene.frame_set(0)
    bpy.ops.wm.save_as_mainfile(filepath=str(args.output / "Fann-Pixal3D-rig-candidate.blend"))
    report["exported_sha256"] = file_hash(exported)
    report["exported_bytes"] = exported.stat().st_size
    (args.output / "rig-report.json").write_text(json.dumps(report, indent=2), encoding="utf-8")
    print("FANN_RIG_CANDIDATE_EXPORTED", exported, flush=True)


if __name__ == "__main__":
    main()
