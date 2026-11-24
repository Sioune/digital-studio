"""Create a separate, editable facial refinement from the native Fann base."""

import importlib
import json
from pathlib import Path
import sys

import bpy
import numpy as np

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
from generate_clean_base import load_mpfb
from refine_clean_face import current_coordinates

SOURCE = HERE / 'clean-pbr-v2/Fann-clean-pbr-v2.blend'
OUTPUT = HERE / 'clean-pbr-v3'

# Existing native head-only targets keep the torso and clothing interface intact.
WEIGHTS = {
    'l-eye-scale-incr': .8,
    'r-eye-scale-incr': .8,
    'l-eye-height2-incr': .4,
    'r-eye-height2-incr': .4,
    'chin-bones-decr': .18,
    'chin-width-decr': .15,
    'mouth-upperlip-middle-down': .2,
    'mouth-lowerlip-middle-up': .36,
    'mouth-angles-up': .23,
}


def main():
    OUTPUT.mkdir(parents=True, exist_ok=True)
    module = load_mpfb()
    services = module.MPFB_CONTEXTUAL_INFORMATION['SERVICES']
    bpy.ops.wm.open_mainfile(filepath=str(SOURCE))
    body = bpy.data.objects['Fann_Clean_Body']
    rig = bpy.data.objects['Fann_Clean_Mixamo_Rig']
    before = current_coordinates(body)
    cutoff = float(rig.data.bones['mixamorig:Head'].head_local.z) - .025
    below = before[:, 2] < cutoff
    changes = []
    for name, value in WEIGHTS.items():
        shape = body.data.shape_keys.key_blocks.get(name)
        if shape is None:
            raise ValueError('Missing native face target: ' + name)
        changes.append({'name': name, 'from': shape.value, 'to': value})
        shape.value = value
    bpy.context.view_layer.update()
    after = current_coordinates(body)
    if not np.array_equal(before[below], after[below]):
        raise ValueError('The facial adjustment changed the body below the head')
    mhclo = importlib.import_module(module.__name__ + '.entities.clothes.mhclo').Mhclo
    for name, relative in [
        ('Fann_Clean_Eyes', 'eyes/high-poly/high-poly.mhclo'),
        ('Fann_Clean_Hair', 'hair/ponytail01/ponytail01.mhclo'),
        ('Fann_Clean_Eyebrows', 'eyebrows/eyebrow004/eyebrow004.mhclo'),
        ('Fann_Clean_Eyelashes', 'eyelashes/eyelashes02/eyelashes02.mhclo'),
    ]:
        obj = bpy.data.objects[name]
        definition = mhclo()
        definition.load(str(HERE / 'select-assets' / relative))
        definition.clothes = obj
        services['ClothesService'].fit_clothes_to_human(obj, body, definition, set_parent=False)
    for image in bpy.data.images:
        if image.source == 'FILE' and image.size[0] > 0:
            image.pack()
    report = {'source': str(SOURCE), 'adjustments': changes,
              'below_head_vertices_unchanged': int(np.count_nonzero(below)),
              'maximum_delta_mm': float(np.linalg.norm(after - before, axis=1).max() * 1000),
              'refitted': ['eyes', 'hair', 'eyebrows', 'eyelashes']}
    bpy.context.preferences.filepaths.save_version = 0
    bpy.ops.wm.save_as_mainfile(filepath=str(OUTPUT / 'Fann-clean-pbr-v3.blend'))
    (OUTPUT / 'refinement-report.json').write_text(json.dumps(report, indent=2), encoding='utf-8')
    print('FANN_FACE_CANDIDATE_READY', json.dumps(report), flush=True)


if __name__ == '__main__':
    main()
