"""Inspect the retained Fann asset for a separate material-only candidate.

Run with Blender in background mode. This script imports the official asset
into an empty scene and writes JSON beside this script. It does not export or
modify a GLB, change the studio renderer, or save a Blender project.
"""

import hashlib
import json
from pathlib import Path

import bpy


HERE = Path(__file__).resolve().parent
ROOT = HERE.parent.parent
SOURCE = ROOT / "dist" / "fann-3d.glb"


def vector(value):
    return [float(component) for component in value]


def bounds(points):
    return {
        "min": [min(point[axis] for point in points) for axis in range(len(points[0]))],
        "max": [max(point[axis] for point in points) for axis in range(len(points[0]))],
    }


def socket_value(socket):
    value = socket.default_value
    if isinstance(value, (int, float, str, bool)):
        return value
    try:
        return vector(value)
    except TypeError:
        return str(value)


def material_info(material):
    result = {
        "name": material.name,
        "diffuse_color": vector(material.diffuse_color),
        "roughness": material.roughness,
        "metallic": material.metallic,
        "use_backface_culling": material.use_backface_culling,
        "nodes": [],
        "links": [],
    }
    if material.node_tree is None:
        return result
    for node in material.node_tree.nodes:
        item = {"name": node.name, "type": node.bl_idname}
        if node.type == "TEX_IMAGE" and node.image:
            item["image"] = {
                "name": node.image.name,
                "size": list(node.image.size),
                "colorspace": node.image.colorspace_settings.name,
                "alpha_mode": node.image.alpha_mode,
                "channels": node.image.channels,
                "packed": bool(node.image.packed_file),
            }
        if node.type in {"BSDF_PRINCIPLED", "NORMAL_MAP"}:
            item["inputs"] = {
                socket.name: {
                    "value": socket_value(socket),
                    "linked": socket.is_linked,
                }
                for socket in node.inputs
                if hasattr(socket, "default_value")
            }
        result["nodes"].append(item)
    for link in material.node_tree.links:
        result["links"].append({
            "from": [link.from_node.name, link.from_socket.name],
            "to": [link.to_node.name, link.to_socket.name],
        })
    return result


bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=str(SOURCE))
rigs = [obj for obj in bpy.data.objects if obj.type == "ARMATURE"]
for rig in rigs:
    rig.data.pose_position = "REST"
bpy.context.scene.frame_set(0)
bpy.context.view_layer.update()

report = {
    "source": str(SOURCE),
    "source_sha256": hashlib.sha256(SOURCE.read_bytes()).hexdigest(),
    "blender_version": bpy.app.version_string,
    "coordinate_note": (
        "Blender imported coordinates use Z-up and the original front is -Y. "
        "World-rest bounds below use object matrix_world with rest vertices."
    ),
    "meshes": [],
    "rigs": [],
    "materials": [material_info(material) for material in bpy.data.materials],
}

for obj in bpy.data.objects:
    if obj.type != "MESH":
        continue
    mesh = obj.data
    world_points = [obj.matrix_world @ vertex.co for vertex in mesh.vertices]
    normal_matrix = obj.matrix_world.to_3x3().inverted().transposed()
    world_normals = [
        (normal_matrix @ vertex.normal).normalized() for vertex in mesh.vertices
    ]
    uv_layer = mesh.uv_layers.active
    face_vertices = [
        index
        for index, point in enumerate(world_points)
        if point.z > 0.855
        and point.z < 0.95
        and abs(point.x) < 0.045
        and world_normals[index].y < -0.25
    ]
    report["meshes"].append({
        "name": obj.name,
        "hide_render": obj.hide_render,
        "hide_viewport": obj.hide_viewport,
        "hide_get": obj.hide_get(),
        "in_scene": obj.name in bpy.context.scene.objects,
        "collections": [collection.name for collection in obj.users_collection],
        "parent": obj.parent.name if obj.parent else None,
        "modifiers": [{"name": modifier.name, "type": modifier.type} for modifier in obj.modifiers],
        "vertices": len(mesh.vertices),
        "polygons": len(mesh.polygons),
        "loops": len(mesh.loops),
        "matrix_world": [vector(row) for row in obj.matrix_world],
        "bounds_local": bounds([vertex.co for vertex in mesh.vertices]),
        "bounds_world_rest": bounds(world_points),
        "uv_layer": uv_layer.name if uv_layer else None,
        "uv_bounds": bounds([loop.uv for loop in uv_layer.data]) if uv_layer else None,
        "materials": [slot.material.name if slot.material else None for slot in obj.material_slots],
        "shape_keys": list(mesh.shape_keys.key_blocks.keys()) if mesh.shape_keys else [],
        "vertex_groups": [group.name for group in obj.vertex_groups],
        "approx_front_face_vertices": len(face_vertices),
        "approx_front_face_bounds": bounds([world_points[index] for index in face_vertices]) if face_vertices else None,
    })

for rig in rigs:
    report["rigs"].append({
        "name": rig.name,
        "pose_position": rig.data.pose_position,
        "matrix_world": [vector(row) for row in rig.matrix_world],
        "bones": [
            {
                "name": bone.name,
                "parent": bone.parent.name if bone.parent else None,
                "head_local": vector(bone.head_local),
                "tail_local": vector(bone.tail_local),
                "head_world_rest": vector(rig.matrix_world @ bone.head_local),
                "tail_world_rest": vector(rig.matrix_world @ bone.tail_local),
            }
            for bone in rig.data.bones
        ],
    })

output = HERE / "material-inspection.json"
output.write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
print("FANN_MATERIAL_INSPECTION", output)
print(json.dumps({
    "source_sha256": report["source_sha256"],
    "meshes": [
        {key: mesh[key] for key in ["name", "vertices", "polygons", "bounds_world_rest", "approx_front_face_vertices"]}
        for mesh in report["meshes"]
    ],
    "rig_bones": [len(rig["bones"]) for rig in report["rigs"]],
}, ensure_ascii=False))
