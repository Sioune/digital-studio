"""Render a complete clean Fann blend or a reimported GLB in neutral lighting."""

import argparse
import hashlib
import json
import math
from pathlib import Path
import sys

import bpy
from mathutils import Vector
import numpy as np


VIEWS = ["idle-front", "idle-threequarter", "idle-side", "idle-back", "face", "walk-mid", "talk-mid", "left-hand", "right-hand"]
IDLE = "Fann_Tech_Idle"


def mesh_points(obj):
    evaluated = obj.evaluated_get(bpy.context.evaluated_depsgraph_get())
    mesh = evaluated.to_mesh()
    values = np.empty((len(mesh.vertices), 3), dtype=np.float32)
    mesh.vertices.foreach_get("co", values.ravel())
    matrix = np.array(evaluated.matrix_world)
    values = values @ matrix[:3, :3].T + matrix[:3, 3]
    evaluated.to_mesh_clear()
    return values


def character_meshes(rig):
    meshes = []
    for obj in bpy.context.scene.objects:
        if obj.type != "MESH" or obj.hide_render:
            continue
        parent = obj.parent
        while parent is not None and parent != rig:
            parent = parent.parent
        skinned = any(modifier.type == "ARMATURE" and modifier.object == rig for modifier in obj.modifiers)
        if parent == rig or skinned:
            meshes.append(obj)
    if not meshes:
        raise ValueError("No renderable character meshes belong to the selected native rig")
    return meshes


def set_pose(rig, name, midpoint=False):
    rig.animation_data_create()
    for track in rig.animation_data.nla_tracks:
        track.mute = True
    action = bpy.data.actions.get(name)
    if action is None:
        if name != IDLE:
            raise ValueError("Requested pose action is missing: " + name)
        rig.animation_data.action = None
        rig.data.pose_position = "REST"
        bpy.context.scene.frame_set(0)
        bpy.context.view_layer.update()
        return {"requested_action": name, "actual_pose": "native REST fallback", "frame": 0}
    rig.data.pose_position = "POSE"
    rig.animation_data.action = action
    if action.slots:
        rig.animation_data.action_slot = action.slots[0]
    start, end = action.frame_range
    frame = (start + end) / 2 if midpoint else start
    bpy.context.scene.frame_set(math.floor(frame), subframe=frame - math.floor(frame))
    bpy.context.view_layer.update()
    return {"requested_action": name, "actual_pose": name, "frame": float(frame),
            "frame_range": [float(start), float(end)], "duration_seconds": float((end - start) / 24)}


def bone_target(rig, aliases, include_children=False):
    bone = next((rig.pose.bones.get(name) for name in aliases if rig.pose.bones.get(name) is not None), None)
    if bone is None:
        raise ValueError("Close-up target is missing: " + repr(aliases))
    bones = [bone] + list(bone.children_recursive) if include_children else [bone]
    points = [rig.matrix_world @ point for item in bones for point in (item.head, item.tail)]
    center = sum(points, Vector()) / len(points)
    length = (rig.matrix_world @ bone.tail - rig.matrix_world @ bone.head).length
    return center, length, bone.name


def point_camera(camera, target, direction):
    camera.location = target + Vector(direction)
    camera.rotation_euler = (target - camera.location).to_track_quat("-Z", "Y").to_euler()


def body_camera(camera, values, direction, aspect):
    low, high = values.min(axis=0), values.max(axis=0)
    center = Vector((low + high) / 2)
    point_camera(camera, center, direction)
    rotation = camera.rotation_euler.to_matrix()
    right = np.array(rotation @ Vector((1, 0, 0)))
    up = np.array(rotation @ Vector((0, 1, 0)))
    relative = values - np.array(center)
    horizontal, vertical = relative @ right, relative @ up
    shift = Vector(right * (horizontal.min() + horizontal.max()) / 2
                   + up * (vertical.min() + vertical.max()) / 2)
    camera.location += shift
    center += shift
    camera.data.ortho_scale = max(float(np.ptp(vertical)), float(np.ptp(horizontal)) / aspect) * 1.12
    return center


def neutral_scene(height, center, threads):
    scene = bpy.context.scene
    for obj in scene.objects:
        if obj.type == "LIGHT":
            obj.hide_render = True
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = 12
    scene.cycles.max_bounces = 3
    scene.cycles.use_denoising = True
    scene.render.threads_mode = "FIXED"
    scene.render.threads = threads
    scene.render.fps = 24
    scene.render.resolution_percentage = 100
    scene.render.film_transparent = True
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGBA"
    scene.view_settings.view_transform = "AgX"
    scene.view_settings.exposure = 0
    scene.view_settings.gamma = 1
    scene.world = bpy.data.worlds.new("Fann independent neutral review")
    scene.world.use_nodes = True
    background = scene.world.node_tree.nodes.get("Background")
    background.inputs["Color"].default_value = (.7, .75, .8, 1)
    background.inputs["Strength"].default_value = .3
    scale = height / 1.6
    for label, offset, power, size in [
        ("Key", (1.8, -3, 2.3), 200, 2.5),
        ("Fill", (-2, -1.5, 1), 80, 2),
        ("Rim", (0, 2, 2), 140, 2),
    ]:
        bpy.ops.object.light_add(type="AREA", location=center + Vector(offset) * scale)
        light = bpy.context.object
        light.name = "Fann review " + label
        light.data.energy = power * scale * scale
        light.data.size = size * scale
        light.rotation_euler = (center - light.location).to_track_quat("-Z", "Y").to_euler()
    bpy.ops.object.camera_add()
    camera = bpy.context.object
    camera.name = "Fann independent review camera"
    camera.data.type = "ORTHO"
    scene.camera = camera
    return camera


def main():
    parser = argparse.ArgumentParser()
    source = parser.add_mutually_exclusive_group(required=True)
    source.add_argument("--source", type=Path)
    source.add_argument("--model", type=Path)
    parser.add_argument("--output", required=True, type=Path)
    parser.add_argument("--views", nargs="+", choices=VIEWS, default=VIEWS)
    parser.add_argument("--threads", type=int, default=4)
    args = parser.parse_args(sys.argv[sys.argv.index("--") + 1:])
    path = (args.source or args.model).resolve()
    args.output = args.output.resolve()
    args.output.mkdir(parents=True, exist_ok=True)
    if args.source is not None:
        bpy.ops.wm.open_mainfile(filepath=str(path))
    else:
        bpy.ops.wm.read_factory_settings(use_empty=True)
        bpy.ops.import_scene.gltf(filepath=str(path))
    rigs = [obj for obj in bpy.context.scene.objects if obj.type == "ARMATURE"]
    rig = next((obj for obj in rigs if obj.name == "Fann_Clean_Mixamo_Rig"), None)
    if rig is None:
        rig = next((obj for obj in rigs if any(name in obj.data.bones for name in ["mixamorig:Head", "Head", "head"])), None)
    if rig is None:
        raise ValueError("Character rig with a head bone was not found")
    meshes = character_meshes(rig)
    initial_pose = set_pose(rig, IDLE)
    initial_points = np.concatenate([mesh_points(obj) for obj in meshes])
    if not np.isfinite(initial_points).all():
        raise ValueError("Character has nonfinite evaluated points")
    low, high = initial_points.min(axis=0), initial_points.max(axis=0)
    height = float(high[2] - low[2])
    if height <= 0:
        raise ValueError("Character has no positive height")
    camera = neutral_scene(height, Vector((low + high) / 2), args.threads)
    scene = bpy.context.scene
    report = {"source": str(path), "source_sha256": hashlib.sha256(path.read_bytes()).hexdigest(),
              "input": "blend" if args.source is not None else "GLB reimport",
              "rig": rig.name, "bones": len(rig.data.bones), "fps": 24,
              "engine": "CYCLES", "device": "CPU", "samples": 12,
              "threads": args.threads,
              "transparent_background": True, "initial_pose": initial_pose,
              "initial_evaluated_bounds": [low.tolist(), high.tolist()],
              "character_meshes": [obj.name for obj in meshes], "views": []}
    for view in args.views:
        action = "Fann_Tech_Walk_InPlace" if view == "walk-mid" else "Fann_Talk" if view == "talk-mid" else IDLE
        pose = set_pose(rig, action, midpoint=view in {"walk-mid", "talk-mid"})
        values = np.concatenate([mesh_points(obj) for obj in meshes])
        if not np.isfinite(values).all():
            raise ValueError("Nonfinite geometry in view " + view)
        scene.render.resolution_x, scene.render.resolution_y = 900, 1100
        focus = None
        if view == "face":
            target, length, focus = bone_target(rig, ["mixamorig:Head", "Head", "head"])
            scene.render.resolution_y = 900
            point_camera(camera, target, (0, -3 * height, .015 * height))
            camera.data.ortho_scale = max(length * 1.75, height * .19)
        elif view in {"left-hand", "right-hand"}:
            side = "Left" if view == "left-hand" else "Right"
            target, length, focus = bone_target(rig, ["mixamorig:" + side + "Hand", side + "Hand",
                                                     "hand.L" if side == "Left" else "hand.R"], True)
            scene.render.resolution_y = 900
            point_camera(camera, target, (.2 * height if side == "Left" else -.2 * height, -3 * height, .05 * height))
            camera.data.ortho_scale = max(length * 2.7, height * .115)
        else:
            direction = (3.5, 0, .12) if view == 'idle-side' else (1.6, -3.5, .16) if view in {"idle-threequarter", "walk-mid"} else (0, 3.5, .12) if view == "idle-back" else (0, -3.5, .12)
            target = body_camera(camera, values, Vector(direction) * height,
                                 scene.render.resolution_x / scene.render.resolution_y)
        scene.render.filepath = str(args.output / (view + ".png"))
        print("FANN_CHARACTER_VIEW_START", view, pose, flush=True)
        bpy.ops.render.render(write_still=True)
        report["views"].append({"view": view, "file": str(args.output / (view + ".png")), "pose": pose,
                                "focus_bone": focus, "target_world": list(target),
                                "camera_world": list(camera.location), "ortho_scale": camera.data.ortho_scale,
                                "evaluated_bounds": [values.min(axis=0).tolist(), values.max(axis=0).tolist()]})
        (args.output / "render-report.json").write_text(json.dumps(report, indent=2), encoding="utf-8")
    print("FANN_CHARACTER_REVIEW_RENDERED", json.dumps({"bones": len(rig.data.bones), "views": args.views,
                                                       "output": str(args.output)}), flush=True)


if __name__ == "__main__":
    main()
