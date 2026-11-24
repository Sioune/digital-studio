import importlib.util
from pathlib import Path
import bpy
import os
import numpy as np
from mathutils import Vector

here = Path(__file__).resolve().parent
root = here.parents[1]
spec = importlib.util.spec_from_file_location('character_render', root / 'design/fann-clean-character/render_character.py')
lib = importlib.util.module_from_spec(spec)
spec.loader.exec_module(lib)
variant = os.environ.get('FANN_WALK_REVIEW', 'v1')
if variant not in ('v1', 'v2', 'v3', 'v4', 'v5', 'v6'):
    raise ValueError('Unknown variant')
bpy.ops.wm.open_mainfile(filepath=str(here / ('Fann-formal-walk-research' + ('' if variant == 'v1' else '-' + variant) + '.blend')))
rig = next(o for o in bpy.context.scene.objects if o.type == 'ARMATURE' and 'mixamorig:Head' in o.data.bones)
meshes = lib.character_meshes(rig)
lib.set_pose(rig, 'Fann_Tech_Idle')
pts = np.concatenate([lib.mesh_points(o) for o in meshes])
low, high = pts.min(axis=0), pts.max(axis=0)
height = float(high[2] - low[2])
camera = lib.neutral_scene(height, Vector((low + high) / 2), 4)
scene = bpy.context.scene
scene.render.resolution_x, scene.render.resolution_y = 500, 650
scene.cycles.samples = 8
lib.body_camera(camera, pts, Vector((1.6, -3.5, .16)) * height, 500 / 650)
action = bpy.data.actions['Fann_CC0_FormalWalk_Research']
rig.animation_data.action = action
if action.slots:
    rig.animation_data.action_slot = action.slots[0]
folder = here / ('review' if variant == 'v1' else 'review-' + variant)
folder.mkdir(exist_ok=True)
for frame in (0, 8, 16, 24):
    scene.frame_set(frame)
    bpy.context.view_layer.update()
    scene.render.filepath = str(folder / f'formal-{frame:02}.png')
    bpy.ops.render.render(write_still=True)
print('FANN_CC0_RENDERS_SAVED')
