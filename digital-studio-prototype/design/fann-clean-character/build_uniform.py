"""Derive an independent Fann uniform from the evaluated native MPFB cage."""

import argparse
import hashlib
import json
import math
from pathlib import Path
import struct
import sys
import zlib

import bmesh
import bpy
from mathutils import Matrix, Vector
import numpy as np


HERE = Path(__file__).resolve().parent


def linear_hex(value):
    rgb = np.array([int(value[index:index + 2], 16) / 255 for index in (0, 2, 4)])
    return np.where(rgb <= .04045, rgb / 12.92, ((rgb + .055) / 1.055) ** 2.4)


def material(name, color, metallic=0.0, roughness=.62, emission=0.0):
    item = bpy.data.materials.new(name)
    item.diffuse_color = (*color, 1)
    item.use_nodes = True
    shader = item.node_tree.nodes.get("Principled BSDF")
    shader.inputs["Base Color"].default_value = (*color, 1)
    shader.inputs["Metallic"].default_value = metallic
    shader.inputs["Roughness"].default_value = roughness
    shader.inputs["Emission Color"].default_value = (*color, 1)
    shader.inputs["Emission Strength"].default_value = emission
    return item


def skin_object(obj, rig, weights):
    for bone in rig.data.bones:
        obj.vertex_groups.new(name=bone.name)
    for index, values in enumerate(weights):
        kept = sorted(((name, value) for name, value in values.items() if value > 1e-8),
                      key=lambda row: -row[1])[:4]
        total = sum(value for _, value in kept)
        if total <= 0:
            raise ValueError(f"Uniform vertex {index} has no native bone weights")
        for name, value in kept:
            obj.vertex_groups[name].add([index], value / total, "REPLACE")
    obj.parent = rig
    obj.matrix_parent_inverse = rig.matrix_world.inverted()
    obj.matrix_world = Matrix.Identity(4)
    modifier = obj.modifiers.new("Fann native body rig", "ARMATURE")
    modifier.object = rig


def new_mesh(name, points, faces, rig, weights, materials):
    data = bpy.data.meshes.new(name + "_Mesh")
    data.from_pydata(points, [], faces)
    data.update()
    obj = bpy.data.objects.new(name, data)
    bpy.context.scene.collection.objects.link(obj)
    for item in materials:
        data.materials.append(item)
    for face in data.polygons:
        face.use_smooth = True
    skin_object(obj, rig, weights)
    obj["fann_uniform"] = True
    return obj


def weights_at(obj, vertex_index):
    return {obj.vertex_groups[entry.group].name: entry.weight for entry in obj.data.vertices[vertex_index].groups}


def cage_object(body, points, rig, name, materials):
    group_index = body.vertex_groups["helper-tights"].index
    native_indices = {vertex.index for vertex in body.data.vertices
                      if any(group.group == group_index and group.weight > .5 for group in vertex.groups)}
    polygons = [face for face in body.data.polygons if all(index in native_indices for index in face.vertices)]
    used = sorted({index for face in polygons for index in face.vertices})
    remap = {index: local for local, index in enumerate(used)}
    faces = [[remap[index] for index in face.vertices] for face in polygons]
    bone_groups = {group.index: group.name for group in body.vertex_groups if group.name in rig.data.bones}
    weights = [{bone_groups[entry.group]: entry.weight for entry in body.data.vertices[index].groups
                if entry.group in bone_groups} for index in used]
    obj = new_mesh(name, points[used].tolist(), faces, rig, weights, materials)
    source_ids = obj.data.attributes.new("mpfb_source_vertex_id", "INT", "POINT")
    source_ids.data.foreach_set("value", used)
    uv = obj.data.uv_layers.new(name="UVMap")
    for source_face, target_face in zip(polygons, obj.data.polygons):
        for source_loop, target_loop in zip(source_face.loop_indices, target_face.loop_indices):
            uv.data[target_loop].uv = body.data.uv_layers.active.data[source_loop].uv
    return obj


def trim_plane(obj, position, normal, keep_above):
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    old_vertices = set(bm.verts)
    bmesh.ops.bisect_plane(bm, geom=list(bm.verts) + list(bm.edges) + list(bm.faces),
                          dist=1e-6, plane_co=position, plane_no=normal,
                          clear_inner=keep_above, clear_outer=not keep_above)
    source_layer = bm.verts.layers.int.get("mpfb_source_vertex_id")
    if source_layer is not None:
        for vertex in bm.verts:
            if vertex not in old_vertices:
                vertex[source_layer] = -1
    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    bm.to_mesh(obj.data)
    bm.free()
    obj.data.update()


def boundary_loops(obj):
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bm.verts.ensure_lookup_table()
    adjacency = {}
    for edge in bm.edges:
        if edge.is_boundary:
            a, b = (vertex.index for vertex in edge.verts)
            adjacency.setdefault(a, []).append(b)
            adjacency.setdefault(b, []).append(a)
    if any(len(neighbors) != 2 for neighbors in adjacency.values()):
        bm.free()
        raise ValueError("Uniform boundary contains a branched or open vertex chain")
    unseen, loops = set(adjacency), []
    while unseen:
        first = min(unseen)
        ordered, previous, current = [], None, first
        while current not in ordered:
            ordered.append(current)
            unseen.discard(current)
            following = next(index for index in adjacency[current] if index != previous)
            previous, current = current, following
        if current != first:
            raise ValueError("Uniform boundary ring did not close")
        loops.append(ordered)
    bm.free()
    return loops


def keep_main_component(obj):
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    unseen, components = set(bm.verts), []
    while unseen:
        seed = unseen.pop()
        component, stack = {seed}, [seed]
        while stack:
            current = stack.pop()
            for edge in current.link_edges:
                neighbor = edge.other_vert(current)
                if neighbor in unseen:
                    unseen.remove(neighbor)
                    component.add(neighbor)
                    stack.append(neighbor)
        components.append(component)
    main = max(components, key=len)
    remove = [vertex for vertex in bm.verts if vertex not in main]
    bmesh.ops.delete(bm, geom=remove, context="VERTS")
    bm.to_mesh(obj.data)
    bm.free()
    obj.data.update()
    return len(remove)


def add_band(name, source, indices, axis, length, rig, materials, scale=1.06):
    points = [source.data.vertices[index].co.copy() for index in indices]
    center = sum(points, Vector()) / len(points)
    axis = Vector(axis).normalized()
    ring0 = [center + (point - center) * scale for point in points]
    ring1 = [point + axis * length for point in ring0]
    count = len(points)
    faces = [(i, (i + 1) % count, (i + 1) % count + count, i + count) for i in range(count)]
    weights = [weights_at(source, index) for index in indices] * 2
    obj = new_mesh(name, [list(point) for point in ring0 + ring1], faces, rig, weights, materials)
    thickness = obj.modifiers.new("Tailored edge thickness", "SOLIDIFY")
    thickness.thickness = .0022
    thickness.offset = 0
    return obj


def add_edge_trim(name, source, edges, rig, gold, radius=.0014):
    points, faces, weights = [], [], []
    for a, b in edges:
        start = source.data.vertices[a].co + source.data.vertices[a].normal * .001
        end = source.data.vertices[b].co + source.data.vertices[b].normal * .001
        axis = (end - start).normalized()
        reference = Vector((0, 0, 1)) if abs(axis.z) < .9 else Vector((0, 1, 0))
        u, v = axis.cross(reference).normalized(), axis.cross(axis.cross(reference)).normalized()
        offset = len(points)
        for vertex_index, center in [(a, start), (b, end)]:
            for side in range(6):
                angle = side * math.tau / 6
                points.append(list(center + radius * (u * math.cos(angle) + v * math.sin(angle))))
                weights.append(weights_at(source, vertex_index))
        for side in range(6):
            faces.append((offset + side, offset + (side + 1) % 6,
                          offset + (side + 1) % 6 + 6, offset + side + 6))
    return new_mesh(name, points, faces, rig, weights, [gold]) if faces else None


def shape_uniform(shirt, pants, rig, waist):
    for vertex in shirt.data.vertices:
        point = vertex.co
        if point.y < -.035 and abs(point.x) < .14 and 1.025 < point.z < 1.205:
            t = (point.z - 1.025) / .18
            front = -.12 - .027 * math.sin(math.pi * t)
            blend = math.exp(-((point.x / .09) ** 4)) * math.sin(math.pi * t)
            point.y += min(0, front - point.y) * blend
        if point.z > 1.26 and point.y < -.035 and abs(point.x) < .04:
            point.z -= .028 * (1 - abs(point.x) / .04)
    shirt.data.update()
    for vertex in pants.data.vertices:
        point = vertex.co
        if point.z < .55:
            side = "Left" if point.x > 0 else "Right"
            ankle = rig.matrix_world @ rig.data.bones["mixamorig:" + side + "Foot"].head_local
            knee = rig.matrix_world @ rig.data.bones["mixamorig:" + side + "Leg"].head_local
            t = min(1, max(0, (point.z - ankle.z) / (knee.z - ankle.z)))
            center = ankle.lerp(knee, t)
            dx, dy = point.x - center.x, point.y - center.y
            angle = math.atan2(dy, dx)
            radius_x = .055 + .012 * (1 - t)
            radius_y = .05 + .01 * (1 - t)
            original_radius = math.hypot(dx, dy)
            target_radius = 1 / math.sqrt((math.cos(angle) / radius_x) ** 2 + (math.sin(angle) / radius_y) ** 2)
            radius = max(original_radius + .003, target_radius)
            point.x = center.x + math.cos(angle) * radius
            point.y = center.y + math.sin(angle) * radius
    pants.data.update()
    for obj in [shirt, pants]:
        for vertex in obj.data.vertices:
            vertex.co += vertex.normal * .004
        obj.data.update()
        subdivision = obj.modifiers.new("Clean cloth subdivision", "SUBSURF")
        subdivision.levels = 1
        subdivision.render_levels = 1
        thickness = obj.modifiers.new("Tailored cloth thickness", "SOLIDIFY")
        thickness.thickness = .002
        thickness.offset = 0
    for face in shirt.data.polygons:
        center = face.center
        chest_width = .043 + .075 * min(1, max(0, (center.z - waist) / .29))
        white_chest = center.y < -.04 and abs(center.x) < chest_width
        white_shoulder = center.z > 1.18 and .08 < abs(center.x) < .22 and face.normal.z > .35
        face.material_index = 1 if white_chest or white_shoulder else 0
    for face in pants.data.polygons:
        face.material_index = 1 if abs(face.normal.x) > .88 and face.center.z < .77 else 0


def write_png(path, pixels, srgb):
    values = np.clip(pixels, 0, 1)
    if srgb:
        values = np.where(values <= .0031308, values * 12.92, 1.055 * values ** (1 / 2.4) - .055)
    values = np.round(values[::-1] * 255).astype(np.uint8)
    height, width, _ = values.shape
    raw = b"".join(b"\0" + row.tobytes() for row in values)

    def chunk(kind, data):
        return struct.pack(">I", len(data)) + kind + data + struct.pack(">I", zlib.crc32(kind + data) & 0xffffffff)

    path.write_bytes(b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", width, height, 8, 2, 0, 0, 0))
                     + chunk(b"IDAT", zlib.compress(raw, 6)) + chunk(b"IEND", b""))


def uniform_colors(points, normals, kind, rig, waist):
    x, y, z = points.T
    navy = linear_hex("1d253d")
    ivory = linear_hex("ded4bf")
    gold = linear_hex("bc8c48")
    cyan = np.array([.015, .65, .8])
    colors = np.tile(navy, (len(points), 1))
    packed = np.tile([1, .62, 0], (len(points), 1))
    emit = np.zeros_like(colors)
    if kind == "shirt":
        width = .043 + .075 * np.clip((z - waist) / .29, 0, 1)
        front = y < -.035
        panel_distance = np.abs(x) - width
        panel_top = 1.29 - .5 * np.abs(x)
        shoulder_distance = ((np.abs(x) - .165) / .09) ** 2 + ((z - 1.25) / .055) ** 2
        shoulders = (shoulder_distance < 1) & (np.abs(x) > .115) & (np.abs(y) < .085)
        white = (front & (panel_distance < 0) & (z < panel_top)) | shoulders
        gold_line = front & (((np.abs(panel_distance) < .0018) & (z < panel_top))
                             | ((np.abs(z - panel_top) < .0018) & (panel_distance < 0)))
        gold_line |= (np.abs(shoulder_distance - 1) < .045) & (np.abs(x) > .115) & (np.abs(y) < .085)
        accent = front & (np.abs(z - 1.181) < .0028) & (np.abs(x) > .075) & (np.abs(x) < .123)
    else:
        centers = np.zeros_like(points)
        for side, mask in [("Left", x >= 0), ("Right", x < 0)]:
            ankle = rig.matrix_world @ rig.data.bones["mixamorig:" + side + "Foot"].head_local
            knee = rig.matrix_world @ rig.data.bones["mixamorig:" + side + "Leg"].head_local
            t = np.clip((z[mask] - ankle.z) / (knee.z - ankle.z), 0, 1)
            centers[mask] = np.array(ankle)[None, :] + t[:, None] * (np.array(knee) - np.array(ankle))[None, :]
        outer = np.sign(x) * (x - centers[:, 0])
        angle = np.abs(np.arctan2(y - centers[:, 1], outer))
        stripe = (z < .83) & (outer > 0)
        white = stripe & (angle < .3)
        gold_line = stripe & (np.abs(angle - .3) < .035)
        accent = stripe & (angle < .07) & (z > .17) & (z < .24)
    colors[white] = ivory
    colors[gold_line] = gold
    packed[gold_line] = [1, .32, .8]
    colors[accent] = cyan
    packed[accent] = [1, .3, .15]
    emit[accent] = cyan
    return colors, packed, emit


def bake_design_mask(obj, kind, rig, waist, output, size=1024):
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.smart_project(angle_limit=math.radians(66), island_margin=.015)
    bpy.ops.object.mode_set(mode="OBJECT")
    obj.data.calc_loop_triangles()
    base = np.tile(linear_hex("1d253d"), (size, size, 1)).astype(np.float32)
    packed = np.tile([1, .62, 0], (size, size, 1)).astype(np.float32)
    emission = np.zeros_like(base)
    filled = np.zeros((size, size), dtype=bool)
    for triangle in obj.data.loop_triangles:
        uv = np.array([obj.data.uv_layers.active.data[index].uv[:] for index in triangle.loops])
        low = np.maximum(0, np.floor(uv.min(axis=0) * size).astype(int))
        high = np.minimum(size - 1, np.ceil(uv.max(axis=0) * size).astype(int))
        grid_x, grid_y = np.meshgrid(np.arange(low[0], high[0] + 1), np.arange(low[1], high[1] + 1))
        coords = np.stack([(grid_x.ravel() + .5) / size, (grid_y.ravel() + .5) / size], axis=1)
        first, second = uv[1] - uv[0], uv[2] - uv[0]
        determinant = first[0] * second[1] - first[1] * second[0]
        if abs(determinant) < 1e-12:
            continue
        delta = coords - uv[0]
        b = (delta[:, 0] * second[1] - delta[:, 1] * second[0]) / determinant
        c = (first[0] * delta[:, 1] - first[1] * delta[:, 0]) / determinant
        a = 1 - b - c
        inside = (a >= 0) & (b >= 0) & (c >= 0)
        if not inside.any():
            continue
        bary = np.stack([a[inside], b[inside], c[inside]], axis=1)
        positions = bary @ np.array([obj.data.vertices[index].co[:] for index in triangle.vertices])
        normals = bary @ np.array([obj.data.vertices[index].normal[:] for index in triangle.vertices])
        color, data, glow = uniform_colors(positions, normals, kind, rig, waist)
        rows, columns = grid_y.ravel()[inside], grid_x.ravel()[inside]
        base[rows, columns], packed[rows, columns], emission[rows, columns] = color, data, glow
        filled[rows, columns] = True
    for _ in range(6):
        for axis, direction in [(0, 1), (0, -1), (1, 1), (1, -1)]:
            neighbor = np.roll(filled, direction, axis=axis)
            border = neighbor & ~filled
            for pixels in [base, packed, emission]:
                pixels[border] = np.roll(pixels, direction, axis=axis)[border]
            filled |= border
    textures = []
    for suffix, values, srgb in [("base-color", base, True), ("metallic-roughness", packed, False), ("emission", emission, True)]:
        path = output / (kind + "-" + suffix + ".png")
        write_png(path, values, srgb)
        image = bpy.data.images.load(str(path), check_existing=False)
        image.colorspace_settings.name = "sRGB" if srgb else "Non-Color"
        image.pack()
        textures.append(image)
    item = material("Fann uniform " + kind + " continuous design", (.018, .029, .06))
    nodes, links = item.node_tree.nodes, item.node_tree.links
    shader = nodes.get("Principled BSDF")
    color_node, packed_node, emission_node = [nodes.new("ShaderNodeTexImage") for _ in range(3)]
    for node, image in zip([color_node, packed_node, emission_node], textures):
        node.image = image
    split = nodes.new("ShaderNodeSeparateColor")
    links.new(color_node.outputs["Color"], shader.inputs["Base Color"])
    links.new(packed_node.outputs["Color"], split.inputs["Color"])
    links.new(split.outputs["Green"], shader.inputs["Roughness"])
    links.new(split.outputs["Blue"], shader.inputs["Metallic"])
    links.new(emission_node.outputs["Color"], shader.inputs["Emission Color"])
    shader.inputs["Emission Strength"].default_value = 2
    obj.data.materials.clear()
    obj.data.materials.append(item)
    for face in obj.data.polygons:
        face.material_index = 0


def rounded_buckle(rig, materials, waist, front):
    bpy.ops.mesh.primitive_cube_add(size=1, location=(0, front - .012, waist))
    buckle = bpy.context.object
    buckle.name = "Fann_Uniform_Buckle"
    buckle.scale = (.058, .012, .035)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    matrix = buckle.matrix_world.copy()
    buckle.data.transform(matrix)
    buckle.matrix_world = Matrix.Identity(4)
    buckle.data.materials.append(materials[0])
    skin_object(buckle, rig, [{"mixamorig:Spine": .8, "mixamorig:Hips": .2}] * len(buckle.data.vertices))
    bevel = buckle.modifiers.new("Rounded buckle corners", "BEVEL")
    bevel.width = .004
    bevel.segments = 3
    buckle["fann_uniform"] = True
    points = [(-.019, front - .019, waist - .004), (.019, front - .019, waist - .004),
              (.019, front - .019, waist + .004), (-.019, front - .019, waist + .004)]
    new_mesh("Fann_Uniform_Buckle_Cyan", points, [(0, 1, 2, 3)], rig,
             [{"mixamorig:Spine": .8, "mixamorig:Hips": .2}] * 4, [materials[1]])


def render_views(output):
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = 16
    scene.cycles.max_bounces = 3
    scene.cycles.use_denoising = True
    scene.render.film_transparent = True
    scene.render.image_settings.file_format = "PNG"
    scene.render.resolution_percentage = 100
    scene.render.resolution_x, scene.render.resolution_y = 900, 1100
    scene.view_settings.view_transform = "AgX"
    scene.world = bpy.data.worlds.new("Fann uniform review")
    scene.world.use_nodes = True
    scene.world.node_tree.nodes["Background"].inputs["Strength"].default_value = .5
    for position, energy, size in [((1, -3, 3), 450, 3), ((-2, -1, 1.7), 250, 2), ((0, 2, 2.4), 350, 2)]:
        bpy.ops.object.light_add(type="AREA", location=position)
        light = bpy.context.object
        light.data.energy, light.data.size = energy, size
        light.rotation_euler = (Vector((0, 0, .9)) - light.location).to_track_quat("-Z", "Y").to_euler()
    bpy.ops.object.camera_add()
    camera = bpy.context.object
    camera.data.type = "ORTHO"
    camera.data.ortho_scale = 1.73
    scene.camera = camera
    for name, location in [("front", (0, -4, .94)), ("threequarter", (2, -4, .98)),
                            ("side", (4, 0, .94)), ("back", (0, 4, .94))]:
        camera.location = location
        camera.rotation_euler = (Vector((0, -.02, .76)) - camera.location).to_track_quat("-Z", "Y").to_euler()
        scene.render.filepath = str(output / ("uniform-" + name + ".png"))
        bpy.ops.render.render(write_still=True)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--source", required=True, type=Path)
    parser.add_argument("--output", type=Path, default=HERE / "uniform-v1")
    parser.add_argument("--render", action="store_true")
    args = parser.parse_args(sys.argv[sys.argv.index("--") + 1:])
    args.source, args.output = args.source.resolve(), args.output.resolve()
    args.output.mkdir(parents=True, exist_ok=True)
    bpy.ops.wm.open_mainfile(filepath=str(args.source))
    body = bpy.data.objects["Fann_Clean_Body"]
    rig = bpy.data.objects["Fann_Clean_Mixamo_Rig"]
    rig.data.pose_position = "REST"
    states = [(modifier, modifier.show_viewport) for modifier in body.modifiers]
    for modifier, _ in states:
        modifier.show_viewport = False
    bpy.context.view_layer.update()
    evaluated = body.evaluated_get(bpy.context.evaluated_depsgraph_get())
    mesh = evaluated.to_mesh()
    if len(mesh.vertices) != len(body.data.vertices):
        raise ValueError("Native source IDs lost before uniform construction")
    points = np.array([body.matrix_world @ vertex.co for vertex in mesh.vertices])
    evaluated.to_mesh_clear()
    for modifier, state in states:
        modifier.show_viewport = state
    navy = material("Fann uniform navy", linear_hex("1d253d"))
    ivory = material("Fann uniform ivory", linear_hex("ded4bf"))
    gold = material("Fann uniform champagne trim", linear_hex("bc8c48"), .8, .32)
    cyan = material("Fann uniform cyan", (.015, .65, .8), .15, .3, 2)
    shirt = cage_object(body, points, rig, "Fann_Uniform_Jacket", [navy, ivory])
    pants = cage_object(body, points, rig, "Fann_Uniform_Trousers", [navy, ivory])
    waist = float((rig.matrix_world @ rig.data.bones["mixamorig:Spine"].head_local).z) - .01
    trim_plane(shirt, (0, 0, waist - .016), (0, 0, 1), True)
    trim_plane(pants, (0, 0, waist + .006), (0, 0, 1), False)
    trim_plane(pants, (0, 0, .084), (0, 0, 1), True)
    arm_axes = {}
    for side in ["Left", "Right"]:
        bone = rig.data.bones["mixamorig:" + side + "ForeArm"]
        elbow, wrist = rig.matrix_world @ bone.head_local, rig.matrix_world @ bone.tail_local
        axis = (wrist - elbow).normalized()
        arm_axes[side] = axis
        trim_plane(shirt, elbow.lerp(wrist, .56), axis, False)
    removed_islands = {obj.name: keep_main_component(obj) for obj in [shirt, pants]}
    shape_uniform(shirt, pants, rig, waist)
    for loop in boundary_loops(pants):
        if max(pants.data.vertices[index].co.z for index in loop) < .2:
            for index in loop:
                pants.data.vertices[index].co.z = .084
    pants.data.update()
    shirt_loops, pant_loops = boundary_loops(shirt), boundary_loops(pants)
    for loop in shirt_loops:
        center = sum((shirt.data.vertices[index].co for index in loop), Vector()) / len(loop)
        if center.z > 1.25:
            collar = add_band("Fann_Uniform_Stand_Collar", shirt, loop, (0, 0, 1), .023, rig, [navy], 1.025)
            # The front opening follows the native neck arc.
            bm = bmesh.new()
            bm.from_mesh(collar.data)
            remove = [face for face in bm.faces if abs(face.calc_center_median().x) < .018 and face.calc_center_median().y < -.04]
            bmesh.ops.delete(bm, geom=remove, context="FACES")
            bm.to_mesh(collar.data)
            bm.free()
            collar.data.update()
            collar_edges = [(ring[i], ring[(i + 1) % len(ring)])
                            for ring in boundary_loops(collar) for i in range(len(ring))]
            add_edge_trim("Fann_Uniform_Collar_Trim", collar, collar_edges, rig, gold)
        elif abs(center.x) > .25:
            side = "Left" if center.x > 0 else "Right"
            cuff = add_band("Fann_Uniform_" + side + "_Rolled_Cuff", shirt, loop, -arm_axes[side], .037,
                            rig, [ivory], 1.09)
            cuff_edges = [(ring[i], ring[(i + 1) % len(ring)]) for ring in boundary_loops(cuff) for i in range(len(ring))]
            add_edge_trim("Fann_Uniform_" + side + "_Cuff_Trim", cuff, cuff_edges, rig, gold)
        else:
            belt = add_band("Fann_Uniform_Belt", shirt, loop, (0, 0, 1), .032, rig, [navy], 1.025)
            belt_edges = [(ring[i], ring[(i + 1) % len(ring)]) for ring in boundary_loops(belt) for i in range(len(ring))]
            add_edge_trim("Fann_Uniform_Belt_Trim", belt, belt_edges, rig, gold)
            front = min(vertex.co.y for vertex in belt.data.vertices)
            rounded_buckle(rig, [gold, cyan], waist, front)
    for loop in pant_loops:
        center = sum((pants.data.vertices[index].co for index in loop), Vector()) / len(loop)
        if center.z < .2:
            side = "Left" if center.x > 0 else "Right"
            add_band("Fann_Uniform_" + side + "_Hem", pants, loop, (0, 0, 1), .016, rig, [navy], 1)
    bake_design_mask(shirt, "shirt", rig, waist, args.output)
    bake_design_mask(pants, "pants", rig, waist, args.output)
    objects = [obj for obj in bpy.data.objects if obj.get("fann_uniform")]
    report = {"source": str(args.source), "source_sha256": hashlib.sha256(args.source.read_bytes()).hexdigest(),
              "cage_group": "helper-tights", "source_macro_body_height": float(points[:13380, 2].max() - points[:13380, 2].min()),
              "waist_z": waist, "native_rig": rig.name, "native_bones": len(rig.data.bones),
              "removed_disconnected_vertices": removed_islands,
              "objects": [{"name": obj.name, "vertices": len(obj.data.vertices), "faces": len(obj.data.polygons),
                           "materials": [item.name for item in obj.data.materials]} for obj in objects],
              "merge_instruction": "Append only Fann_Uniform_* objects. Link their Armature modifiers and parent to the final native rig.",
              "review": "independent uniform clay and material blocks. Skin, hair, shoe integration and motion review remain pending."}
    (args.output / "uniform-metadata.json").write_text(json.dumps(report, indent=2), encoding="utf-8")
    bpy.ops.wm.save_as_mainfile(filepath=str(args.output / "Fann-clean-uniform-clay.blend"))
    print("FANN_UNIFORM_SAVED", json.dumps(report), flush=True)
    if args.render:
        render_views(args.output)


if __name__ == "__main__":
    main()
