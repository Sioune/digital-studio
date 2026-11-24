"""Fit selected official hair strands onto the ponytail for visual comparison."""

import json
from pathlib import Path
import sys

import bmesh
import bpy
from mathutils import Vector
from mathutils.bvhtree import BVHTree

HERE = Path(__file__).resolve().parent
SOURCE = HERE / 'clean-pbr-v3/Fann-clean-pbr-v3.blend'
STRANDS = HERE / 'clean-pbr-v3/swept40/Fann-swept-hair.blend'
OUTPUT = HERE / 'clean-pbr-v3/fringe-comparison'
sys.path.insert(0, str(HERE.parent / 'fann-clean-character/hair-v1'))
from build_hair import eye_visibility, render_views


def components(mesh):
    adjacent = [set() for _ in mesh.vertices]
    for edge in mesh.edges:
        left, right = edge.vertices
        adjacent[left].add(right)
        adjacent[right].add(left)
    remaining = set(range(len(adjacent)))
    groups = []
    while remaining:
        first = remaining.pop()
        stack = [first]
        group = [first]
        while stack:
            neighbours = adjacent[stack.pop()] & remaining
            remaining.difference_update(neighbours)
            stack.extend(neighbours)
            group.extend(neighbours)
        groups.append(group)
    return groups


def main():
    OUTPUT.mkdir(parents=True, exist_ok=True)
    bpy.ops.wm.open_mainfile(filepath=str(SOURCE))
    body = bpy.data.objects['Fann_Clean_Body']
    rig = bpy.data.objects['Fann_Clean_Mixamo_Rig']
    scalp = bpy.data.objects['Fann_Clean_Hair']
    eyes = bpy.data.objects['Fann_Clean_Eyes']
    with bpy.data.libraries.load(str(STRANDS), link=False) as (available, requested):
        requested.objects = ['Fann_Side_Part_Bob_Comparison']
    fringe = requested.objects[0]
    if fringe is None:
        raise ValueError('The comparison strand mesh is unavailable')
    bpy.context.scene.collection.objects.link(fringe)
    fringe.name = 'Fann_Official_Side_Fringe'
    points = [fringe.matrix_world @ vertex.co for vertex in fringe.data.vertices]
    groups = components(fringe.data)
    selected = [group for group in groups if 55 <= len(group) <= 70
                and min(points[index].y for index in group) < -.14
                and min(points[index].z for index in group) > 1.43]
    if not selected:
        raise ValueError('No matching front hair strands were found')
    keep = {index for group in selected for index in group}
    mesh = bmesh.new()
    mesh.from_mesh(fringe.data)
    mesh.verts.ensure_lookup_table()
    bmesh.ops.delete(mesh, geom=[v for v in mesh.verts if v.index not in keep], context='VERTS')
    mesh.to_mesh(fringe.data)
    mesh.free()
    scalp_points = [scalp.matrix_world @ vertex.co for vertex in scalp.data.vertices]
    scalp_tree = BVHTree.FromPolygons(scalp_points, [tuple(p.vertices) for p in scalp.data.polygons])
    inverse = fringe.matrix_world.inverted()
    moved = []
    for vertex in fringe.data.vertices:
        original = fringe.matrix_world @ vertex.co
        position, normal, _, distance = scalp_tree.find_nearest(original)
        if position is None or distance > .06:
            raise ValueError('A selected fringe strand is too far from the scalp')
        fitted = position + normal.normalized() * .003
        vertex.co = inverse @ fitted
        moved.append(distance)
    fringe.data.update()
    matrix = fringe.matrix_world.copy()
    fringe.parent = rig
    fringe.matrix_parent_inverse = rig.matrix_world.inverted()
    fringe.matrix_world = matrix
    fringe.vertex_groups.clear()
    fringe.vertex_groups.new(name='mixamorig:Head').add(list(range(len(fringe.data.vertices))), 1, 'REPLACE')
    for modifier in list(fringe.modifiers):
        if modifier.type == 'ARMATURE':
            fringe.modifiers.remove(modifier)
    fringe.modifiers.new('Head binding', 'ARMATURE').object = rig
    for image in bpy.data.images:
        if image.source == 'FILE' and image.size[0] > 0:
            image.pack()
    report = {'source': str(STRANDS), 'selected_components': [len(g) for g in selected],
              'max_fitting_distance_m': max(moved), 'eye_visibility': eye_visibility([scalp, fringe], eyes)}
    bpy.context.preferences.filepaths.save_version = 0
    bpy.ops.wm.save_as_mainfile(filepath=str(OUTPUT / 'Fann-fringe-comparison.blend'))
    (OUTPUT / 'fit-report.json').write_text(json.dumps(report, indent=2), encoding='utf-8')
    print('FANN_OFFICIAL_FRINGE_FITTED', json.dumps(report), flush=True)
    render_views(body, rig, OUTPUT)


if __name__ == '__main__':
    main()
