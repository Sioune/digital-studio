"""Test a swept-back version of the fitted side-part hair in an independent file."""

import argparse
import math
from pathlib import Path
import sys

import bpy
from mathutils import Matrix, Vector

HERE = Path(__file__).resolve().parent
SOURCE = HERE / 'clean-pbr-v3/bob-comparison/Fann-side-part-comparison.blend'
sys.path.insert(0, str(HERE.parent / 'fann-clean-character/hair-v1'))
from build_hair import eye_visibility, render_views


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--angle', type=float, required=True)
    parser.add_argument('--output', type=Path, required=True)
    args = parser.parse_args(sys.argv[sys.argv.index('--') + 1:])
    output = args.output.resolve()
    output.mkdir(parents=True, exist_ok=True)
    bpy.ops.wm.open_mainfile(filepath=str(SOURCE))
    hair = bpy.data.objects['Fann_Side_Part_Bob_Comparison']
    body = bpy.data.objects['Fann_Clean_Body']
    rig = bpy.data.objects['Fann_Clean_Mixamo_Rig']
    eyes = bpy.data.objects['Fann_Clean_Eyes']
    pivot = Vector((0, 0, 1.42))
    turn = Matrix.Rotation(math.radians(-args.angle), 4, 'X')
    world, inverse = hair.matrix_world.copy(), hair.matrix_world.inverted()
    for vertex in hair.data.vertices:
        position = world @ vertex.co
        vertex.co = inverse @ (pivot + turn @ (position - pivot))
    hair.data.update()
    print('EYE_VISIBILITY', eye_visibility([hair], eyes), flush=True)
    bpy.context.preferences.filepaths.save_version = 0
    bpy.ops.wm.save_as_mainfile(filepath=str(output / 'Fann-swept-hair.blend'))
    render_views(body, rig, output)


if __name__ == '__main__':
    main()
