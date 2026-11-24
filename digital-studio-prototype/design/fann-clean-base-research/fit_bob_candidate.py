"""Fit the official side-part hair for comparison on the refined Fann face."""

from pathlib import Path
import json
import sys

import bpy

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
from generate_clean_base import load_mpfb

SOURCE = HERE / 'clean-pbr-v3/Fann-clean-pbr-v3.blend'
OUTPUT = HERE / 'clean-pbr-v3/bob-comparison'


def main():
    OUTPUT.mkdir(parents=True, exist_ok=True)
    module = load_mpfb()
    service = module.MPFB_CONTEXTUAL_INFORMATION['SERVICES']['HumanService']
    bpy.ops.wm.open_mainfile(filepath=str(SOURCE))
    body = bpy.data.objects['Fann_Clean_Body']
    original_hair = bpy.data.objects['Fann_Clean_Hair']
    original_hair.hide_render = True
    original_hair.hide_viewport = True
    source = HERE / 'select-assets/hair/bob01/bob01.mhclo'
    hair = service.add_mhclo_asset(str(source), body, asset_type='Hair',
                                   subdiv_levels=0, material_type='GAMEENGINE')
    if hair is None:
        raise ValueError('Fitting the official hair asset failed')
    hair.name = 'Fann_Side_Part_Bob_Comparison'
    for face in hair.data.polygons:
        face.use_smooth = True
    for image in bpy.data.images:
        if image.source == 'FILE' and image.size[0] > 0:
            image.pack()
    bpy.context.preferences.filepaths.save_version = 0
    destination = OUTPUT / 'Fann-side-part-comparison.blend'
    bpy.ops.wm.save_as_mainfile(filepath=str(destination))
    print('FANN_BOB_COMPARISON_READY', json.dumps({'source': str(source),
          'vertices': len(hair.data.vertices), 'faces': len(hair.data.polygons),
          'output': str(destination)}), flush=True)


if __name__ == '__main__':
    main()
