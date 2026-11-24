"""Read an exported independent Fann rig candidate back into Blender."""

import argparse
import json
import math
from pathlib import Path
import sys

import bpy
from mathutils import Vector


HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
from rig_candidate import CLIPS, bounds, file_hash, glb_info, measure_clips, world_vertices


def posed_bone_center(rig, prefix):
    bones = [bone for bone in rig.pose.bones if bone.name.startswith(prefix)]
    if not bones:
        raise ValueError("Close-up focus bones are missing: " + prefix)
    points = [rig.matrix_world @ point for bone in bones for point in (bone.head, bone.tail)]
    return sum(points, Vector()) / len(points)


def setup_pbr_scene():
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = 12
    scene.cycles.max_bounces = 2
    scene.cycles.use_denoising = True
    scene.render.resolution_percentage = 100
    scene.render.film_transparent = True
    scene.render.image_settings.file_format = "PNG"
    scene.view_settings.view_transform = "Standard"
    scene.view_settings.look = "Medium High Contrast"
    scene.world = bpy.data.worlds.new("Fann neutral PBR review")
    scene.world.use_nodes = True
    background = scene.world.node_tree.nodes.get("Background")
    background.inputs["Color"].default_value = (.65, .72, .8, 1)
    background.inputs["Strength"].default_value = .5
    for location, energy, color, size in [((0, -2, 2), 100, (1, .94, .87), 3),
                                          ((-2, 1, 1.5), 50, (.64, .85, 1), 2)]:
        bpy.ops.object.light_add(type="AREA", location=location)
        light = bpy.context.object
        light.data.energy = energy
        light.data.color = color
        light.data.shape = "DISK"
        light.data.size = size
        light.rotation_euler = (Vector((0, 0, .6)) - light.location).to_track_quat("-Z", "Y").to_euler()
    bpy.ops.object.camera_add()
    camera = bpy.context.object
    camera.data.type = "ORTHO"
    scene.camera = camera
    return camera


def inspect_materials(mesh):
    report = []
    for material in mesh.data.materials:
        if material is None:
            raise ValueError("Candidate contains an empty material slot")
        nodes = material.node_tree.nodes if material.use_nodes else []
        images = [node.image for node in nodes if node.type == "TEX_IMAGE" and node.image is not None]
        if any(image.size[0] < 1 or image.size[1] < 1 for image in images):
            raise ValueError("Candidate material has an unloaded image: " + material.name)
        principled = [node for node in nodes if node.type == "BSDF_PRINCIPLED"]
        report.append({"name": material.name, "principled_bsdf_nodes": len(principled),
                       "principled_linked_inputs": {node.name: [socket.name for socket in node.inputs if socket.is_linked]
                                                    for node in principled},
                       "images": [{"name": image.name, "size": list(image.size),
                                   "color_space": image.colorspace_settings.name} for image in images]})
    if not report or not any(item["principled_bsdf_nodes"] and item["images"] for item in report):
        raise ValueError("Candidate has no textured Principled PBR material")
    return report


def render_pose(rig, camera, action_name, frame, name, output, location,
                focus_bones=None, scale=1.18, resolution=(900, 1100)):
    for track in rig.animation_data.nla_tracks:
        track.mute = True
    action = bpy.data.actions[action_name]
    rig.animation_data.action = action
    if action.slots:
        rig.animation_data.action_slot = action.slots[0]
    scene = bpy.context.scene
    scene.frame_set(frame)
    bpy.context.view_layer.update()
    target = posed_bone_center(rig, focus_bones) if focus_bones else Vector((0, 0, .54))
    camera.location = target + Vector(location) if focus_bones else location
    camera.rotation_euler = (target - camera.location).to_track_quat("-Z", "Y").to_euler()
    camera.data.ortho_scale = scale
    scene.render.resolution_x, scene.render.resolution_y = resolution
    scene.render.filepath = str(output / name)
    bpy.ops.render.render(write_still=True)
    rig.animation_data.action = None
    return {"file": name, "action": action_name, "frame": frame, "target_world": list(target),
            "focus_bones": focus_bones, "camera_world": list(camera.location), "ortho_scale": scale,
            "resolution": list(resolution)}


def main():
    arguments = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    parser = argparse.ArgumentParser()
    parser.add_argument("--model", required=True, type=Path)
    parser.add_argument("--output", type=Path, default=HERE / "verification")
    parser.add_argument("--render", action="store_true")
    parser.add_argument("--render-views", nargs="+",
                        choices=["idle-front", "idle-side", "idle-back", "walk-mid", "talk-mid", "face",
                                 "left-hand", "right-hand", "talk-left-hand", "talk-right-hand"],
                        help="Optional render subset. Weight and full posed-geometry checks still run.")
    args = parser.parse_args(arguments)
    args.model = args.model.resolve()
    args.output = args.output.resolve()
    info = glb_info(args.model)
    if info["bones"] != [53] or set(info["animations"]) != set(CLIPS):
        raise ValueError("Candidate does not retain the required skeleton and clips")
    if not info["materials"] or not info["images"]:
        raise ValueError("Candidate has no image-based material")
    for name, duration in CLIPS.items():
        if abs(info["animations"][name] - duration) > 1e-4:
            raise ValueError("Candidate clip duration differs: " + name)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(args.model))
    rig = next(obj for obj in bpy.data.objects if obj.type == "ARMATURE")
    mesh = next(obj for obj in bpy.data.objects if obj.type == "MESH"
                and any(modifier.type == "ARMATURE" and modifier.object == rig for modifier in obj.modifiers))
    if len(rig.data.bones) != 53:
        raise ValueError("Imported skeleton bone count differs")
    bone_names = set(rig.data.bones.keys())
    group_names = {group.index: group.name for group in mesh.vertex_groups}
    minimum_sum = math.inf
    maximum_sum = -math.inf
    invalid_count = 0
    first_invalid = []
    for vertex in mesh.data.vertices:
        weights = [group.weight for group in vertex.groups if group_names[group.group] in bone_names]
        total = sum(weights)
        if (not weights or any(not math.isfinite(weight) or weight < 0 for weight in weights)
                or not math.isfinite(total) or abs(total - 1.0) > 1e-5 or len(weights) > 4):
            invalid_count += 1
            if len(first_invalid) < 12:
                first_invalid.append(vertex.index)
        minimum_sum = min(minimum_sum, total)
        maximum_sum = max(maximum_sum, total)
    if invalid_count:
        raise ValueError(f"Invalid imported skin weights at {invalid_count} vertices, first {first_invalid}")
    args.output.mkdir(parents=True, exist_ok=True)
    report = {"source": str(args.model.resolve()), "source_sha256": file_hash(args.model), "glb": info,
              "imported_vertices": len(mesh.data.vertices), "imported_loops": len(mesh.data.loops),
              "imported_bones": len(rig.data.bones), "materials": inspect_materials(mesh),
              "unbound_vertices": 0, "weight_sum_min": minimum_sum, "weight_sum_max": maximum_sum,
              "scope": "exported candidate reimport and posed geometry; new measured gait and studio acceptance remain separate"}
    report["initial_import_pose"] = {
        "frame": bpy.context.scene.frame_current,
        "evaluated_bounds_world": bounds(world_vertices(mesh, evaluated=True)),
        "active_action": rig.animation_data.action.name if rig.animation_data and rig.animation_data.action else None,
        "nla_tracks": [{"name": track.name, "mute": track.mute}
                       for track in rig.animation_data.nla_tracks] if rig.animation_data else [],
    }
    report["posed_geometry"] = measure_clips(rig, mesh)
    if args.render:
        camera = setup_pbr_scene()
        walk = bpy.data.actions["Fann_Tech_Walk_InPlace"]
        talk = bpy.data.actions["Fann_Talk"]
        views = [
            ("Fann_Tech_Idle", 0, "candidate-idle-front.png", (0, -3, .72), None, 1.18, (900, 1100)),
            ("Fann_Tech_Idle", 0, "candidate-idle-side.png", (3, 0, .72), None, 1.18, (900, 1100)),
            ("Fann_Tech_Idle", 0, "candidate-idle-back.png", (0, 3, .72), None, 1.18, (900, 1100)),
            ("Fann_Tech_Walk_InPlace", int(sum(walk.frame_range) / 2), "candidate-walk-mid.png",
             (1.5, -3, .72), None, 1.18, (900, 1100)),
            ("Fann_Talk", int(sum(talk.frame_range) / 2), "candidate-talk-mid.png", (0, -3, .72), None, 1.18, (900, 1100)),
            ("Fann_Tech_Idle", 0, "candidate-face.png", (0, -3, 0), "mixamorig:Head", .25, (900, 900)),
            ("Fann_Tech_Idle", 0, "candidate-left-hand.png", (.3, -3, .1), "mixamorig:LeftHand", .18, (900, 900)),
            ("Fann_Tech_Idle", 0, "candidate-right-hand.png", (-.3, -3, .1), "mixamorig:RightHand", .18, (900, 900)),
            ("Fann_Talk", int(sum(talk.frame_range) / 2), "candidate-talk-left-hand.png",
             (.3, -3, .1), "mixamorig:LeftHand", .18, (900, 900)),
            ("Fann_Talk", int(sum(talk.frame_range) / 2), "candidate-talk-right-hand.png",
             (-.3, -3, .1), "mixamorig:RightHand", .18, (900, 900)),
        ]
        if args.render_views:
            views = [view for view in views if Path(view[2]).stem.removeprefix("candidate-") in args.render_views]
        report["rendered_views"] = [render_pose(rig, camera, action, frame, name, args.output, location,
                                                 focus_bones=focus, scale=scale, resolution=resolution)
                                    for action, frame, name, location, focus, scale, resolution in views]
        report["rendered"] = [view["file"] for view in report["rendered_views"]]
        report["render_settings"] = {"engine": "CYCLES", "device": "CPU", "samples": 12,
                                      "max_bounces": 2, "denoising": True, "view_transform": "Standard",
                                      "material_override": False}
    (args.output / "export-verification.json").write_text(json.dumps(report, indent=2), encoding="utf-8")
    print("FANN_RIG_REIMPORT_VERIFIED", json.dumps({"bones": len(rig.data.bones), "vertices": len(mesh.data.vertices),
                                                 "unbound": 0, "clips": info["animations"]}), flush=True)


if __name__ == "__main__":
    main()
