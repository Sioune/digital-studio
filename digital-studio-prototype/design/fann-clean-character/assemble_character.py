"""Assemble the fitted Fann branches and export a skinned, portable GLB."""

import argparse
import hashlib
import json
from pathlib import Path
import sys

import bpy
import numpy as np


HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent / "fann-pixal3d-rig"))
from rig_candidate import CLIPS, glb_info, normalize_weights


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def append_hair(path, rig):
    with bpy.data.libraries.load(str(path), link=False) as (available, loaded):
        loaded.objects = [name for name in available.objects
                          if "Hair" in name or "Fringe" in name or "Hairband" in name]
    meshes = [obj for obj in loaded.objects if obj is not None and obj.type == "MESH"]
    if not meshes:
        raise ValueError("The hair branch contains no hair mesh")
    for obj in meshes:
        bpy.context.scene.collection.objects.link(obj)
        matrix = obj.matrix_world.copy()
        obj.parent = rig
        obj.matrix_parent_inverse = rig.matrix_world.inverted()
        obj.matrix_world = matrix
        for modifier in obj.modifiers:
            if modifier.type == "ARMATURE":
                modifier.object = rig
    return [obj.name for obj in meshes]


def append_actions(path, rig):
    with bpy.data.libraries.load(str(path), link=False) as (available, loaded):
        loaded.actions = [name for name in available.actions if name in CLIPS]
    actions = {action.name: action for action in loaded.actions if action is not None}
    if set(actions) != set(CLIPS):
        raise ValueError("The animation branch must provide all three runtime clips")
    rig.animation_data_clear()
    rig.animation_data_create()
    for bone in rig.pose.bones:
        bone.rotation_mode = "QUATERNION"
    for name in CLIPS:
        action = actions[name]
        track = rig.animation_data.nla_tracks.new()
        track.name = name
        strip = track.strips.new(name, int(round(action.frame_range[0])), action)
        if action.slots:
            strip.action_slot = action.slots[0]
        track.mute = True
    return actions


def freeze_surface(obj, rig):
    """Bake visible rest geometry, UVs and weights, including MPFB helper masks."""
    for modifier in obj.modifiers:
        if modifier.type == "ARMATURE":
            modifier.object = rig
    bpy.context.view_layer.update()
    graph = bpy.context.evaluated_depsgraph_get()
    evaluated = obj.evaluated_get(graph)
    mesh = bpy.data.meshes.new_from_object(evaluated, preserve_all_data_layers=True,
                                          depsgraph=graph)
    obj.modifiers.clear()
    obj.data = mesh
    modifier = obj.modifiers.new("Fann portable native skin", "ARMATURE")
    modifier.object = rig
    matrix = obj.matrix_world.copy()
    obj.parent = rig
    obj.matrix_parent_inverse = rig.matrix_world.inverted()
    obj.matrix_world = matrix
    for polygon in mesh.polygons:
        polygon.use_smooth = True
    report = normalize_weights(obj, set(rig.data.bones.keys()))
    return {"name": obj.name, "vertices": len(mesh.vertices),
            "polygons": len(mesh.polygons), **report}


def check_poses(rig, objects, actions):
    scene = bpy.context.scene
    rig.data.pose_position = "POSE"
    report = {}
    for name, action in actions.items():
        rig.animation_data.action = action
        if action.slots:
            rig.animation_data.action_slot = action.slots[0]
        start, end = (int(round(value)) for value in action.frame_range)
        samples = []
        for frame in sorted({start, end, *(round(start + (end - start) * n / 8) for n in range(9))}):
            scene.frame_set(frame)
            graph = bpy.context.evaluated_depsgraph_get()
            low = np.full(3, np.inf)
            high = np.full(3, -np.inf)
            for obj in objects:
                evaluated = obj.evaluated_get(graph)
                mesh = evaluated.to_mesh()
                points = np.empty((len(mesh.vertices), 3), dtype=np.float32)
                mesh.vertices.foreach_get("co", points.ravel())
                evaluated.to_mesh_clear()
                if not np.isfinite(points).all():
                    raise ValueError(f"Nonfinite geometry in {obj.name}, {name}, frame {frame}")
                matrix = np.array(obj.matrix_world)
                points = points @ matrix[:3, :3].T + matrix[:3, 3]
                low = np.minimum(low, points.min(axis=0))
                high = np.maximum(high, points.max(axis=0))
            samples.append({"frame": frame, "bounds": [low.tolist(), high.tolist()]})
        report[name] = {"duration": (end - start) / scene.render.fps, "samples": samples}
        rig.animation_data.action = None
    return report


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--wearable", required=True, type=Path)
    parser.add_argument("--hair", required=True, type=Path)
    parser.add_argument("--animations", required=True, type=Path)
    parser.add_argument("--output", required=True, type=Path)
    parser.add_argument("--fps", type=int, default=24)
    args = parser.parse_args(sys.argv[sys.argv.index("--") + 1:])
    sources = {name: getattr(args, name).resolve() for name in ["wearable", "hair", "animations"]}
    output = args.output.resolve()
    output.mkdir(parents=True, exist_ok=True)
    bpy.ops.wm.open_mainfile(filepath=str(sources["wearable"]))
    rig = bpy.data.objects["Fann_Clean_Mixamo_Rig"]
    rig.data.pose_position = "REST"
    report = {"sources": {name: {"file": str(path), "sha256": digest(path)}
                          for name, path in sources.items()}, "bones": len(rig.data.bones)}
    report["hair_objects"] = append_hair(sources["hair"], rig)
    actions = append_actions(sources["animations"], rig)
    bpy.context.scene.render.fps = args.fps
    for obj in list(bpy.context.scene.objects):
        if obj.type not in {"MESH", "ARMATURE"}:
            bpy.data.objects.remove(obj, do_unlink=True)
        elif obj.type == "ARMATURE" and obj != rig:
            bpy.data.objects.remove(obj, do_unlink=True)
    objects = [obj for obj in bpy.context.scene.objects if obj.type == "MESH" and not obj.hide_render]
    report["surfaces"] = [freeze_surface(obj, rig) for obj in objects]
    for image in bpy.data.images:
        if image.source == "FILE" and image.size[0] > 0:
            image.pack()
    # Preserve this editable assembly before creating the export animation state.
    bpy.ops.wm.save_as_mainfile(filepath=str(output / "Fann-clean-assembled.blend"))
    report["poses"] = check_poses(rig, objects, actions)
    bpy.context.scene.frame_set(0)
    rig.animation_data.action = None
    rig.data.pose_position = "POSE"
    for bone in rig.pose.bones:
        bone.matrix_basis.identity()
    for track in rig.animation_data.nla_tracks:
        track.mute = False
    bpy.ops.object.select_all(action="DESELECT")
    for obj in [rig, *objects]:
        obj.select_set(True)
    bpy.context.view_layer.objects.active = rig
    model = output / "Fann-clean-character.glb"
    bpy.ops.export_scene.gltf(filepath=str(model), export_format="GLB", use_selection=True,
                             export_animations=True, export_animation_mode="NLA_TRACKS",
                             export_morph=False, export_image_format="AUTO")
    report["glb"] = {"file": str(model), "bytes": model.stat().st_size,
                     "sha256": digest(model), **glb_info(model)}
    if set(report["glb"]["animations"]) != set(CLIPS):
        raise ValueError("Exported GLB lost a required animation")
    for name, duration in CLIPS.items():
        if abs(report["glb"]["animations"][name] - duration) > .001:
            raise ValueError("Exported clip duration differs: " + name)
    (output / "assembly-report.json").write_text(json.dumps(report, indent=2), encoding="utf-8")
    print("FANN_CLEAN_CHARACTER_EXPORTED", json.dumps(report["glb"]), flush=True)


if __name__ == "__main__":
    main()
