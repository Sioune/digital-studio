"""Independently reimport the assembled GLB and verify its portable data."""

import argparse
import hashlib
import json
import math
from pathlib import Path
import sys

import bpy
import numpy as np


HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent / "fann-pixal3d-rig"))
sys.path.insert(0, str(HERE))
from compare_calibration_sources import Glb
from render_character import character_meshes, mesh_points, set_pose


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--model", required=True, type=Path)
    parser.add_argument("--assembly-report", required=True, type=Path)
    parser.add_argument("--assembled", required=True, type=Path)
    parser.add_argument("--output", required=True, type=Path)
    args = parser.parse_args(sys.argv[sys.argv.index("--") + 1:])
    args.model, args.output = args.model.resolve(), args.output.resolve()
    assembly = json.loads(args.assembly_report.read_text(encoding="utf-8"))
    model = Glb(args.model)
    document = model.document
    expected = {item["name"] for item in assembly["surfaces"]}
    actual = {node["name"] for node in document["nodes"] if "mesh" in node}
    if expected != actual:
        raise ValueError("Exported mesh inventory differs: " + repr(expected.symmetric_difference(actual)))
    streams = []
    for mesh in document["meshes"]:
        for primitive in mesh["primitives"]:
            attributes = primitive["attributes"]
            positions = model.accessor(attributes["POSITION"])
            weights = model.accessor(attributes["WEIGHTS_0"])
            joints = model.accessor(attributes["JOINTS_0"])
            sums = weights.sum(axis=1)
            if not np.isfinite(positions).all() or not np.isfinite(weights).all():
                raise ValueError("Nonfinite GLB position or skin weight in " + mesh["name"])
            if weights.min() < 0 or np.any(np.abs(sums - 1) > 1e-5) or joints.max() >= assembly["bones"]:
                raise ValueError("Invalid GLB skin weights or joints in " + mesh["name"])
            streams.append({"mesh": mesh["name"], "vertices": len(positions),
                            "triangles": len(model.accessor(primitive["indices"])) // 3,
                            "weight_sum_min": float(sums.min()), "weight_sum_max": float(sums.max()),
                            "maximum_positive_influences": int((weights > 0).sum(axis=1).max())})
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(args.model))
    rig = next(obj for obj in bpy.context.scene.objects if obj.type == "ARMATURE")
    if len(rig.data.bones) != assembly["bones"]:
        raise ValueError("Reimported native skeleton differs")
    meshes = character_meshes(rig)
    if {obj.name for obj in meshes} != expected:
        raise ValueError("Reimported mesh inventory differs")
    imported = []
    for obj in meshes:
        allowed = {group.index for group in obj.vertex_groups if group.name in rig.data.bones}
        minimum, maximum, influences = math.inf, -math.inf, 0
        for vertex in obj.data.vertices:
            values = [entry.weight for entry in vertex.groups if entry.group in allowed]
            total = sum(values)
            if not values or any(not math.isfinite(value) or value < 0 for value in values) or abs(total - 1) > 1e-5 or len(values) > 4:
                raise ValueError(f"Invalid reimported skin at {obj.name} vertex {vertex.index}")
            minimum, maximum = min(minimum, total), max(maximum, total)
            influences = max(influences, len(values))
        imported.append({"mesh": obj.name, "vertices": len(obj.data.vertices),
                         "weight_sum_min": minimum, "weight_sum_max": maximum,
                         "maximum_influences": influences})
    poses = {}
    for name in ["Fann_Tech_Idle", "Fann_Tech_Walk_InPlace", "Fann_Talk"]:
        action = bpy.data.actions.get(name)
        if action is None:
            raise ValueError("GLB action missing after reimport: " + name)
        set_pose(rig, name)
        start, end = [int(round(value)) for value in action.frame_range]
        minimum, maximum = np.full(3, np.inf), np.full(3, -np.inf)
        for frame in range(start, end + 1):
            bpy.context.scene.frame_set(frame)
            for obj in meshes:
                points = mesh_points(obj)
                if not np.isfinite(points).all():
                    raise ValueError(f"Nonfinite evaluated geometry at {name} frame {frame}, {obj.name}")
                minimum, maximum = np.minimum(minimum, points.min(axis=0)), np.maximum(maximum, points.max(axis=0))
        poses[name] = {"frames": end - start + 1, "duration_seconds": (end - start) / 24,
                       "all_evaluated_vertices_finite": True,
                       "bounds_over_clip": [minimum.tolist(), maximum.tolist()]}
        print("FANN_FINAL_POSE_VERIFIED", name, end - start + 1, flush=True)
    wearable = Path(assembly["sources"]["wearable"]["file"])
    bpy.ops.wm.open_mainfile(filepath=str(wearable))
    source_body = bpy.data.objects["Fann_Clean_Body"]
    body_group = source_body.vertex_groups["body"].index
    body_ids = {vertex.index for vertex in source_body.data.vertices
                if any(entry.group == body_group and entry.weight > .5 for entry in vertex.groups)}
    bpy.ops.wm.open_mainfile(filepath=str(args.assembled.resolve()))
    frozen_body = bpy.data.objects["Fann_Clean_Body"]
    attribute = frozen_body.data.attributes.get("mpfb_source_vertex_id")
    if attribute is None:
        raise ValueError("Assembly lost physical-body source vertex provenance")
    frozen_ids = {item.value for item in attribute.data}
    helper_ids = frozen_ids - body_ids
    if helper_ids:
        raise ValueError("Physical body retains helper source IDs: " + repr(sorted(helper_ids)[:12]))
    source_triangles = {}
    for obj in bpy.context.scene.objects:
        if obj.type == "MESH" and not obj.hide_render:
            obj.data.calc_loop_triangles()
            source_triangles[obj.name] = len(obj.data.loop_triangles)
    glb_triangles = {node["name"]: sum(len(model.accessor(primitive["indices"])) // 3
                                     for primitive in document["meshes"][node["mesh"]]["primitives"])
                     for node in document["nodes"] if "mesh" in node}
    if source_triangles != glb_triangles:
        raise ValueError("Per-object triangle totals differ between frozen assembly and exported GLB")
    report = {"source": str(args.model), "source_sha256": hashlib.sha256(model.data).hexdigest(),
              "bones": assembly["bones"], "mesh_inventory_matches": True,
              "mesh_objects": sorted(actual), "glb_streams": streams, "imported_weights": imported,
              "poses": poses, "sampled_frames_total": sum(item["frames"] for item in poses.values()),
              "physical_body": {"frozen_vertices": len(frozen_body.data.vertices),
                                "native_body_ids": len(body_ids), "source_helpers_in_frozen_body": 0,
                                "all_frozen_ids_belong_to_native_body": True},
              "per_object_triangle_totals_match": True, "triangles": sum(glb_triangles.values()),
              "scope": "all actual skin streams, all reimported mesh weights, complete clip frames and physical-body helper provenance"}
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(report, indent=2), encoding="utf-8")
    print("FANN_FINAL_GLB_VERIFIED", json.dumps({"bones": report["bones"], "meshes": len(actual),
                                                "frames": report["sampled_frames_total"], "triangles": report["triangles"]}), flush=True)


if __name__ == "__main__":
    main()
