"""Render one entire candidate cycle in an isolated, fixed-camera study."""
import importlib.util
import os
from pathlib import Path
import bpy
import numpy as np
from mathutils import Vector

here = Path(__file__).resolve().parent
version = os.environ.get('FANN_WALK_REVIEW', 'v4')
if version not in ('v4', 'v6'): raise ValueError('Unknown candidate')
spec = importlib.util.spec_from_file_location('character_render', here.parents[1] / 'design/fann-clean-character/render_character.py')
lib = importlib.util.module_from_spec(spec)
spec.loader.exec_module(lib)
bpy.ops.wm.open_mainfile(filepath=str(here / f'Fann-formal-walk-research-{version}.blend'))
rig = next(o for o in bpy.context.scene.objects if o.type == 'ARMATURE' and 'mixamorig:Head' in o.data.bones)
lib.set_pose(rig, 'Fann_Tech_Idle')
points = np.concatenate([lib.mesh_points(o) for o in lib.character_meshes(rig)])
low, high = points.min(axis=0), points.max(axis=0)
height = float(high[2] - low[2])
camera = lib.neutral_scene(height, Vector((low + high) / 2), 4)
scene = bpy.context.scene
scene.render.resolution_x, scene.render.resolution_y = 300, 390
scene.cycles.samples = 4
lib.body_camera(camera, points, Vector((1.6, -3.5, .16)) * height, 300 / 390)
rig.animation_data.action = bpy.data.actions['Fann_CC0_FormalWalk_Research']
if rig.animation_data.action.slots:
    rig.animation_data.action_slot = rig.animation_data.action.slots[0]
folder = here / f'cycle-{version}'
folder.mkdir(exist_ok=True)
for frame in range(32):
    scene.frame_set(frame)
    scene.render.filepath = str(folder / f'{frame:02}.png')
    bpy.ops.render.render(write_still=True)
    print(f'CYCLE_FRAME {frame}', flush=True)
print('CYCLE_FINISHED', flush=True)
