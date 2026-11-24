"""Inspect the clean character's head and hands before clothing work."""
import json
import argparse
from pathlib import Path
import sys

import bpy
import numpy as np
from mathutils import Vector


HERE = Path(__file__).resolve().parent
SOURCE = HERE / 'clean-base-v1/Fann-clean-base.blend'
OUTPUT = HERE / 'clean-base-v1/review'


def hand_center(rig, side):
    names = [bone for bone in rig.data.bones if side + 'Hand' in bone.name]
    points = [rig.matrix_world @ point for bone in names for point in [bone.head_local, bone.tail_local]]
    low = Vector(tuple(min(point[i] for point in points) for i in range(3)))
    high = Vector(tuple(max(point[i] for point in points) for i in range(3)))
    return (low + high) / 2, max(high - low) * 1.65


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--source', type=Path, default=SOURCE)
    parser.add_argument('--output', type=Path, default=OUTPUT)
    parser.add_argument('--keep-materials', action='store_true')
    arguments = parser.parse_args(sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else [])
    output = arguments.output
    output.mkdir(parents=True, exist_ok=True)
    bpy.ops.wm.open_mainfile(filepath=str(arguments.source))
    body = bpy.data.objects['Fann_Clean_Body']
    eyes = bpy.data.objects['Fann_Clean_Eyes']
    rig = bpy.data.objects['Fann_Clean_Mixamo_Rig']
    rig.data.pose_position = 'REST'
    if not arguments.keep_materials:
        body.data.materials[0].use_nodes = True
        skin_shader = body.data.materials[0].node_tree.nodes.get('Principled BSDF')
        skin_shader.inputs['Base Color'].default_value = (.56, .46, .39, 1)
        skin_shader.inputs['Roughness'].default_value = .67
    for obj in [body, eyes]:
        for polygon in obj.data.polygons:
            polygon.use_smooth = True
    dependency_graph = bpy.context.evaluated_depsgraph_get()
    evaluated = body.evaluated_get(dependency_graph).to_mesh()
    visible_geometry = {'vertices': len(evaluated.vertices), 'polygons': len(evaluated.polygons)}
    body.evaluated_get(dependency_graph).to_mesh_clear()
    subdiv = body.modifiers.new('Review surface smoothing', 'SUBSURF')
    subdiv.levels = 1
    subdiv.render_levels = 1
    scene = bpy.context.scene
    scene.render.engine = 'CYCLES'
    scene.cycles.device = 'CPU'
    scene.cycles.samples = 12
    scene.cycles.use_denoising = True
    scene.cycles.max_bounces = 3
    scene.render.resolution_x = 900
    scene.render.resolution_y = 900
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = 'PNG'
    scene.world = bpy.data.worlds.new('Neutral inspection world')
    scene.world.use_nodes = True
    scene.world.node_tree.nodes['Background'].inputs['Color'].default_value = (.05, .06, .07, 1)
    scene.world.node_tree.nodes['Background'].inputs['Strength'].default_value = .3
    scene.view_settings.view_transform = 'AgX'
    for name, location, energy, size in [('Key', (2, -3, 3), 55, 3), ('Fill', (-2, -2, 2), 25, 3)]:
        bpy.ops.object.light_add(type='AREA', location=location)
        light = bpy.context.object
        light.name = name
        light.data.energy = energy
        light.data.shape = 'DISK'
        light.data.size = size
        light.rotation_euler = (Vector((0, 0, 1.3)) - light.location).to_track_quat('-Z', 'Y').to_euler()
    bpy.ops.object.camera_add()
    camera = bpy.context.object
    camera.data.type = 'ORTHO'
    scene.camera = camera
    head = rig.matrix_world @ rig.data.bones['mixamorig:Head'].head_local
    face_target = head + Vector((0, -.025, .085))
    left, left_scale = hand_center(rig, 'Left')
    right, right_scale = hand_center(rig, 'Right')
    views = [
        ('head-front.png', face_target, Vector((0, -3, .01)), .36),
        ('head-threequarter.png', face_target, Vector((1.6, -3, .02)), .36),
        ('left-hand.png', left, Vector((.15, -3, .15)), max(.23, left_scale)),
        ('right-hand.png', right, Vector((-.15, -3, .15)), max(.23, right_scale)),
    ]
    rendered = []
    for name, target, offset, scale in views:
        camera.location = target + offset
        camera.rotation_euler = (target - camera.location).to_track_quat('-Z', 'Y').to_euler()
        camera.data.ortho_scale = scale
        scene.render.filepath = str((output / name).resolve())
        bpy.ops.render.render(write_still=True)
        rendered.append({'file': name, 'target': list(target), 'scale': scale})
    bpy.ops.wm.save_as_mainfile(filepath=str(output / 'Fann-clean-base-review.blend'))
    report = {'source': str(arguments.source), 'rendered': rendered,
              'visible_body_before_review_subdivision': visible_geometry,
              'review_subdivision': 1,
              'materials': [{'object': obj.name, 'materials': [mat.name for mat in obj.data.materials]}
                            for obj in [body, eyes]],
              'full_body_preview': 'deferred until clothing is fitted'}
    (output / 'render-report.json').write_text(json.dumps(report, indent=2), encoding='utf-8')
    print('CLEAN_BASE_HEAD_HANDS_RENDERED', json.dumps(report), flush=True)


if __name__ == '__main__':
    main()
