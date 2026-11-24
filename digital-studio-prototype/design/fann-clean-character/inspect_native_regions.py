"""Inspect the delivered MPFB topology without changing its source blend."""

import argparse
import json
from pathlib import Path
import sys

import bpy
import numpy as np


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--source", required=True, type=Path)
    parser.add_argument("--output", required=True, type=Path)
    args = parser.parse_args(sys.argv[sys.argv.index("--") + 1:])
    bpy.ops.wm.open_mainfile(filepath=str(args.source.resolve()))
    body = bpy.data.objects["Fann_Clean_Body"]
    rig = bpy.data.objects["Fann_Clean_Mixamo_Rig"]
    rig.data.pose_position = "REST"
    modifiers = [{"name": mod.name, "type": mod.type, "viewport": mod.show_viewport,
                  "render": mod.show_render} for mod in body.modifiers]
    for modifier in body.modifiers:
        modifier.show_viewport = False
        modifier.show_render = False
    bpy.context.view_layer.update()
    evaluated = body.evaluated_get(bpy.context.evaluated_depsgraph_get())
    mesh = evaluated.to_mesh()
    if len(mesh.vertices) != len(body.data.vertices):
        raise ValueError("Final macro geometry lost native source vertex correspondence")
    points = np.array([body.matrix_world @ vertex.co for vertex in mesh.vertices])
    groups = {}
    wanted = {"body", "helper-tights", "helper-skirt", "nipple", "nippleTip", "HelperGeometry"}
    wanted |= {group.name for group in body.vertex_groups if group.name.startswith("joint-")}
    for group in body.vertex_groups:
        if group.name not in wanted:
            continue
        selected = {vertex.index for vertex in body.data.vertices
                    if any(entry.group == group.index and entry.weight > .5 for entry in vertex.groups)}
        faces = [polygon for polygon in body.data.polygons if all(index in selected for index in polygon.vertices)]
        edges = {}
        for face in faces:
            indices = list(face.vertices)
            for first, second in zip(indices, indices[1:] + indices[:1]):
                edge = tuple(sorted((first, second)))
                edges[edge] = edges.get(edge, 0) + 1
        boundary = [edge for edge, count in edges.items() if count == 1]
        adjacency = {}
        for first, second in boundary:
            adjacency.setdefault(first, set()).add(second)
            adjacency.setdefault(second, set()).add(first)
        components = []
        unseen = set(adjacency)
        while unseen:
            stack = [unseen.pop()]
            component = set(stack)
            while stack:
                for neighbor in adjacency[stack.pop()]:
                    if neighbor in unseen:
                        unseen.remove(neighbor)
                        component.add(neighbor)
                        stack.append(neighbor)
            region = points[list(component)]
            components.append({"vertices": len(component), "bounds": [region.min(axis=0).tolist(), region.max(axis=0).tolist()],
                               "closed_ring": all(len(adjacency[index]) == 2 for index in component),
                               "source_vertex_ids": sorted(component)})
        values = points[list(selected)] if selected else None
        groups[group.name] = {"vertices": len(selected), "faces": len(faces),
                              "bounds": [values.min(axis=0).tolist(), values.max(axis=0).tolist()] if selected else None,
                              "nonmanifold_edges": sum(count > 2 for count in edges.values()),
                              "boundary_rings": components}
    report = {"source": str(args.source.resolve()), "modifiers": modifiers,
              "body_matrix_world": [list(row) for row in body.matrix_world],
              "shape_key_values": {key.name: key.value for key in body.data.shape_keys.key_blocks},
              "attributes": [{"name": item.name, "domain": item.domain, "type": item.data_type}
                             for item in body.data.attributes], "groups": groups,
              "bones": {bone.name: {"head": list(rig.matrix_world @ bone.head_local),
                                     "tail": list(rig.matrix_world @ bone.tail_local)} for bone in rig.data.bones}}
    evaluated.to_mesh_clear()
    args.output.resolve().parent.mkdir(parents=True, exist_ok=True)
    args.output.resolve().write_text(json.dumps(report, indent=2), encoding="utf-8")
    print("FANN_NATIVE_REGIONS_INSPECTED", json.dumps({name: {key: value for key, value in item.items()
                                                            if key != "boundary_rings"}
                                                      for name, item in groups.items() if not name.startswith("joint-")}), flush=True)


if __name__ == "__main__":
    main()
