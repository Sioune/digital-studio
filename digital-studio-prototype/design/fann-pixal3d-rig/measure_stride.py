"""Offline fixed-sole-vertex calibration for an exported skinned candidate.

No browser is used. Camera/normalization parameters are read from the current
renderer. Runtime WebGL/CSS verification remains a separate acceptance step.
"""

import argparse
import json
import math
from pathlib import Path
import re
import sys

import bpy
import numpy as np


HERE = Path(__file__).resolve().parent
ROOT = HERE.parent.parent
sys.path.insert(0, str(HERE))
from rig_candidate import file_hash, glb_info, world_vertices


def renderer_configuration():
    path = ROOT / "dist" / "fann-3d.js"
    source = path.read_text(encoding="utf-8")
    arguments = re.search(r"new THREE\.OrthographicCamera\(([^)]+)\)", source)
    position = re.search(r"camera\.position\.set\(([^)]+)\)", source)
    look_at = re.search(r"camera\.lookAt\(([^)]+)\)", source)
    actor = re.search(r"actor\.scale\.setScalar\(([0-9.]+)/size\.y\)", source)
    if not all([arguments, position, look_at, actor]):
        raise ValueError("Renderer camera configuration cannot be read explicitly")
    camera = [float(value) for value in arguments.group(1).split(",")]
    top, bottom = camera[2:4]
    overrides = re.findall(r"camera\.top=([-0-9.]+);camera\.bottom=([-0-9.]+)", source)
    if overrides:
        top, bottom = map(float, overrides[-1])
    return {"source": str(path), "source_sha256": file_hash(path),
            "actor_height": float(actor.group(1)), "camera_top": top, "camera_bottom": bottom,
            "camera_vertical_span": top - bottom,
            "camera_position": [float(value) for value in position.group(1).split(",")],
            "camera_look_at": [float(value) for value in look_at.group(1).split(",")]}


def gltf_points(points):
    # Blender Z-up world to the GLB/Three Y-up world.
    return points[:, [0, 2, 1]] * np.array([1, 1, -1])


def select_action(rig, action):
    for track in rig.animation_data.nla_tracks:
        track.mute = True
    rig.animation_data.action = action
    if action.slots:
        rig.animation_data.action_slot = action.slots[0]


def sample_pose(rig, mesh, action, phase):
    select_action(rig, action)
    start, end = action.frame_range
    frame = start + phase * (end - start)
    integer = math.floor(frame)
    bpy.context.scene.frame_set(integer, subframe=frame - integer)
    bpy.context.view_layer.update()
    return gltf_points(world_vertices(mesh, evaluated=True))


def foot_vertices(mesh, side):
    groups = {mesh.vertex_groups[name].index for name in ["mixamorig:" + side + "Foot", "mixamorig:" + side + "ToeBase"]
              if name in mesh.vertex_groups}
    return np.array([vertex.index for vertex in mesh.data.vertices
                     if sum(group.weight for group in vertex.groups if group.group in groups) > 0.5], dtype=np.int32)


def support_windows(foot_samples, vertex_ids, times, model_height, duration):
    """Find physically low, fixed-material-vertex windows before fitting stride."""
    minima = foot_samples[:, :, 1].min(axis=1)
    cycle_ground = float(minima.min())
    seed_band, retained_band, ground_band = 0.001 * model_height, 0.003 * model_height, 0.008 * model_height
    candidates, uncertain = [], []
    # One full period is sampled again at the endpoint for loop diagnostics.
    # Fit windows exclude that duplicate and do not bridge a cycle boundary.
    frame_count = len(times) - 1
    maximum_length = max(3, int(round(frame_count / 4)))
    for length in range(maximum_length, 2, -1):
        for start in range(frame_count - length + 1):
            stop = start + length
            if np.any(minima[start:stop] > cycle_ground + ground_band):
                continue
            reference = start + length // 2
            fixed = foot_samples[reference, :, 1] < minima[reference] + seed_band
            fixed &= np.all(foot_samples[start:stop, :, 1] < minima[start:stop, None] + retained_band, axis=0)
            if not fixed.any():
                continue
            centers = foot_samples[start:stop, fixed].mean(axis=1)
            if np.ptp(centers[:, 1]) > retained_band:
                continue
            # At actor yaw PI/2, model-forward GLTF Z becomes screen/world X.
            x = centers[:, 2]
            t = times[start:stop]
            slope = float(np.sum((t - t.mean()) * (x - x.mean())) / np.sum((t - t.mean())**2))
            if slope >= -1e-6:
                continue
            fitted = x.mean() + slope * (t - t.mean())
            variance = float(np.sum((x - x.mean())**2))
            residual = float(np.sum((x - fitted)**2))
            r_squared = 1 - residual / variance if variance > 0 else None
            entry = {"frames": list(range(start, stop)), "phases": (t / duration).tolist(),
                     "fixed_material_vertices": vertex_ids[fixed].tolist(), "fixed_vertex_count": int(fixed.sum()),
                     "center_samples_gltf": centers.tolist(), "times_seconds": t.tolist(),
                     "backward_speed_model_per_second": slope, "model_forward_stride": -slope * duration,
                     "height_range_model": float(np.ptp(centers[:, 1])), "r_squared": r_squared}
            if r_squared is None or r_squared < 0.99:
                uncertain.append(entry)
            else:
                candidates.append(entry)
    selected, occupied = [], set()
    for entry in candidates:
        frames = set(entry["frames"])
        if frames & occupied:
            continue
        selected.append(entry)
        occupied |= frames
    return {"cycle_minimum_model_y": cycle_ground, "minimum_y_samples": minima.tolist(),
            "selection_thresholds_model_units": {"seed_band": seed_band, "retained_band": retained_band, "ground_band": ground_band},
            "accepted_windows": selected, "uncertain_windows": uncertain,
            "accepted_candidate_windows_before_overlap_selection": len(candidates)}


def contact_intervals(left_minimum, right_minimum, samples, model_height):
    left = np.asarray(left_minimum[:-1])
    right = np.asarray(right_minimum[:-1])
    ground = min(float(left.min()), float(right.min()))
    mask = (left <= ground + 0.008 * model_height) & (right <= ground + 0.008 * model_height)
    runs = []
    for index in range(samples):
        if not mask[index] or mask[(index - 1) % samples]:
            continue
        run = [index]
        while len(run) < samples and mask[(run[-1] + 1) % samples]:
            run.append((run[-1] + 1) % samples)
        runs.append(run)
    if mask.all():
        runs = [list(range(samples))]
    centers = [((run[0] + (len(run) - 1) / 2) / samples) % 1 for run in runs]
    return {"ground_model_y": ground, "height_threshold_model_units": 0.008 * model_height,
            "both_soles_low_intervals": [{"sample_frames": run, "center_phase": center} for run, center in zip(runs, centers)],
            "contact_phases": centers if len(centers) == 2 else None,
            "classification": "two low-sole intervals" if len(centers) == 2 else "ambiguous; no two-phase contact calibration emitted"}


def stopping_phases(left_minimum, right_minimum, samples, model_height):
    """Estimate support-exchange stopping poses from sole-height crossings."""
    left = np.asarray(left_minimum)
    right = np.asarray(right_minimum)
    difference = left - right
    ground = float(min(left.min(), right.min()))
    candidates = []
    for index in range(samples):
        before, after = difference[index:index + 2]
        if before == 0:
            fraction = 0.0
        elif before * after < 0:
            fraction = float(-before / (after - before))
        else:
            continue
        left_y = float(left[index] + fraction * (left[index + 1] - left[index]))
        right_y = float(right[index] + fraction * (right[index + 1] - right[index]))
        candidates.append({"phase": (index + fraction) / samples,
                           "sample_bracket": [index, index + 1],
                           "interpolation_fraction": fraction,
                           "left_sole_minimum_y": left_y, "right_sole_minimum_y": right_y,
                           "height_above_cycle_ground": (left_y + right_y) / 2 - ground})
    support = {}
    for side, values in [("Left", left[:-1]), ("Right", right[:-1])]:
        low = values <= values.min() + 0.008 * model_height
        support[side] = {"own_cycle_minimum_y": float(values.min()),
                         "height_band_model_units": 0.008 * model_height,
                         "low_support_sample_frames": np.flatnonzero(low).tolist(),
                         "low_support_phases": (np.flatnonzero(low) / samples).tolist()}
    return {"method": "linear interpolation of left/right sole-minimum height crossings",
            "semantics": "measured stopping-pose candidates at support exchange. Grounded contact has a separate measurement.",
            "phase_sample_spacing": 1 / samples, "candidates": candidates,
            "stop_phases": [item["phase"] for item in candidates] if len(candidates) == 2 else None,
            "individual_low_support": support}


def main():
    arguments = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    parser = argparse.ArgumentParser()
    parser.add_argument("--model", required=True, type=Path)
    parser.add_argument("--output", type=Path, default=HERE / "stride-measurement.json")
    parser.add_argument("--samples", type=int, default=32)
    parser.add_argument("--join-character-meshes", action="store_true",
                        help="Measure the full multi-mesh character, including its fitted shoes.")
    parser.add_argument("--normalization-bounds", type=Path,
                        help="Native GLB default-pose bounds JSON, before animation playback.")
    args = parser.parse_args(arguments)
    args.model, args.output = args.model.resolve(), args.output.resolve()
    if args.samples < 12:
        raise ValueError("Use at least twelve samples per walking period")
    info = glb_info(args.model)
    config = renderer_configuration()
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(args.model))
    rig = next(obj for obj in bpy.data.objects if obj.type == "ARMATURE")
    if args.join_character_meshes:
        skinned = [obj for obj in bpy.data.objects if obj.type == "MESH"
                   and any(modifier.type == "ARMATURE" and modifier.object == rig
                           for modifier in obj.modifiers)]
        if not skinned:
            raise ValueError("Character contains no skinned meshes")
        bpy.ops.object.select_all(action="DESELECT")
        for obj in skinned:
            obj.select_set(True)
        bpy.context.view_layer.objects.active = skinned[0]
        bpy.ops.object.join()
    mesh = next(obj for obj in bpy.data.objects if obj.type == "MESH"
                and any(modifier.type == "ARMATURE" and modifier.object == rig for modifier in obj.modifiers))
    if args.normalization_bounds is not None:
        args.normalization_bounds = args.normalization_bounds.resolve()
        native = json.loads(args.normalization_bounds.read_text(encoding="utf-8"))
        if native["source_model_sha256"] != file_hash(args.model):
            raise ValueError("Normalization bounds refer to a different source model")
        low, high = np.asarray(native["glb_default"]["gltf_world_bounds"], dtype=np.float64)
        normalization = {"method": "native GLB default joint matrices, inverse-bind matrices and skin weights",
                         "source": str(args.normalization_bounds), "sha256": file_hash(args.normalization_bounds)}
    else:
        rig.data.pose_position = "REST"
        bpy.context.view_layer.update()
        initial = gltf_points(world_vertices(mesh, evaluated=True))
        low, high = initial.min(axis=0), initial.max(axis=0)
        normalization = {"method": "Blender armature REST geometry"}
    rig.data.pose_position = "POSE"
    normalization["bounds_gltf_world"] = [low.tolist(), high.tolist()]
    model_height = float(high[1] - low[1])
    actor_scale = config["actor_height"] / model_height
    translation = np.array([-(low[0] + high[0]) / 2, -low[1], -(low[2] + high[2]) / 2])
    idle = sample_pose(rig, mesh, bpy.data.actions["Fann_Tech_Idle"], 0)
    camera_forward = np.array(config["camera_look_at"]) - np.array(config["camera_position"])
    camera_forward /= np.linalg.norm(camera_forward)
    camera_right = np.cross(camera_forward, [0, 1, 0])
    camera_right /= np.linalg.norm(camera_right)
    camera_up = np.cross(camera_right, camera_forward)
    ratios = {}
    for name, yaw in [("front", 0), ("side", math.pi / 2), ("back", math.pi)]:
        rotation = np.array([[math.cos(yaw), 0, math.sin(yaw)], [0, 1, 0], [-math.sin(yaw), 0, math.cos(yaw)]])
        projected = ((idle + translation) * actor_scale) @ rotation.T @ camera_up
        ratios[name] = float(np.ptp(projected) / config["camera_vertical_span"])
    walk = bpy.data.actions["Fann_Tech_Walk_InPlace"]
    duration = info["animations"]["Fann_Tech_Walk_InPlace"]
    ids = {side: foot_vertices(mesh, side) for side in ["Left", "Right"]}
    if any(not len(indices) for indices in ids.values()):
        raise ValueError("Skinned candidate is missing one foot's weighted vertices")
    samples = {side: [] for side in ids}
    for index in range(args.samples + 1):
        points = sample_pose(rig, mesh, walk, index / args.samples) + translation
        for side, indices in ids.items():
            samples[side].append(points[indices])
    times = np.linspace(0, duration, args.samples + 1)
    windows = {side: support_windows(np.asarray(values), ids[side], times, model_height, duration) for side, values in samples.items()}
    accepted = [window["model_forward_stride"] for side in windows.values() for window in side["accepted_windows"]]
    stride = float(np.mean(accepted)) if accepted and all(side["accepted_windows"] for side in windows.values()) else None
    contacts = contact_intervals(windows["Left"]["minimum_y_samples"], windows["Right"]["minimum_y_samples"], args.samples, model_height)
    stops = stopping_phases(windows["Left"]["minimum_y_samples"], windows["Right"]["minimum_y_samples"], args.samples, model_height)
    report = {"source_model": str(args.model), "source_model_sha256": file_hash(args.model),
              "method": "offline Blender evaluated fixed material vertices plus analytical current Three orthographic projection",
              "runtime_webgl_css_verification": "pending", "source_renderer": config,
              "normalization_reference": normalization,
              "model_height": model_height, "actor_scale": actor_scale,
              "camera_vertical_span": config["camera_vertical_span"], "body_to_host": ratios,
              "walk_duration": duration, "samples_per_period": args.samples,
              "measured_model_forward_stride": stride,
              "recommended_stride_host": stride * actor_scale / config["camera_vertical_span"] if stride else None,
              "recommended_stride_body_front": stride * actor_scale / config["camera_vertical_span"] / ratios["front"] if stride else None,
              "flat_stance": windows, "contacts": contacts,
              "contact_phases": contacts["contact_phases"],
              "stopping": stops,
              "uncertainty": "Window thresholds are explicit. Ambiguous windows and missing two-phase contacts remain unknown. No old vertex IDs or measured decimals are copied."}
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(report, indent=2), encoding="utf-8")
    print("FANN_OFFLINE_STRIDE_MEASURED", json.dumps({"model_height": model_height, "body_to_host": ratios,
                                                   "model_forward_stride": stride, "contact_phases": contacts["contact_phases"]}), flush=True)


if __name__ == "__main__":
    main()
