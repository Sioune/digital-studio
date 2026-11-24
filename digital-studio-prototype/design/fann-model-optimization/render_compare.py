"""Render one independent GLB at identical poses for visual comparison."""
import argparse
from pathlib import Path
import sys

import bpy

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'fann-pixal3d-rig'))
from verify_rig import setup_pbr_scene, render_pose

parser = argparse.ArgumentParser()
parser.add_argument('--model', required=True, type=Path)
parser.add_argument('--output', required=True, type=Path)
parser.add_argument('--detail', action='store_true')
args = parser.parse_args(sys.argv[sys.argv.index('--') + 1:])
args.output.mkdir(parents=True, exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=str(args.model.resolve()))
rig = next(o for o in bpy.data.objects if o.type == 'ARMATURE')
camera = setup_pbr_scene()
bpy.context.scene.cycles.samples = 8
if args.detail:
    render_pose(rig, camera, 'Fann_Tech_Idle', 0, 'face.png', args.output.resolve(), (0, -3, 0), 'mixamorig:Head', .25, (600, 600))
    render_pose(rig, camera, 'Fann_Tech_Idle', 0, 'hand.png', args.output.resolve(), (.3, -3, .1), 'mixamorig:LeftHand', .18, (600, 600))
    render_pose(rig, camera, 'Fann_Tech_Idle', 0, 'side.png', args.output.resolve(), (3, 0, .72), None, 1.18, (480, 600))
else:
    render_pose(rig, camera, 'Fann_Tech_Idle', 0, 'front.png', args.output.resolve(), (0, -3, .72), None, 1.18, (480, 600))
    render_pose(rig, camera, 'Fann_Tech_Walk_InPlace', 16, 'walk.png', args.output.resolve(), (1.5, -3, .72), None, 1.18, (480, 600))
print('RENDER_COMPLETE', flush=True)
