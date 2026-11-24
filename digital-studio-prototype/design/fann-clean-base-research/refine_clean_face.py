"""Inspect and apply restrained native head targets without changing Fann's body."""
import argparse
import gzip
import importlib
import json
from pathlib import Path
import sys

import bpy
import numpy as np

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
from generate_clean_base import load_mpfb

SOURCE = HERE / 'clean-pbr-v1/Fann-clean-pbr.blend'
OUTPUT = HERE / 'clean-pbr-v2'
TARGETS = HERE / 'extension-repo/mpfb/data/targets'
CANDIDATES = [
    'eyes/l-eye-scale-incr', 'eyes/r-eye-scale-incr',
    'eyes/l-eye-height1-incr', 'eyes/r-eye-height1-incr',
    'eyes/l-eye-height2-incr', 'eyes/r-eye-height2-incr',
    'eyes/l-eye-height3-incr', 'eyes/r-eye-height3-incr',
    'nose/nose-flaring-decr', 'nose/nose-nostrils-width-decr',
    'chin/chin-bones-decr', 'chin/chin-width-decr', 'chin/chin-jaw-drop-decr',
    'mouth/mouth-upperlip-middle-down', 'mouth/mouth-lowerlip-middle-up',
    'mouth/mouth-angles-up',
]
WEIGHTS = {
    'eyes/l-eye-scale-incr': .48,
    'eyes/r-eye-scale-incr': .48,
    'eyes/l-eye-height1-incr': .08,
    'eyes/r-eye-height1-incr': .08,
    'eyes/l-eye-height2-incr': .30,
    'eyes/r-eye-height2-incr': .30,
    'eyes/l-eye-height3-incr': .08,
    'eyes/r-eye-height3-incr': .08,
    'nose/nose-flaring-decr': .16,
    'nose/nose-nostrils-width-decr': .12,
    'chin/chin-bones-decr': .10,
    'chin/chin-width-decr': .08,
    'mouth/mouth-upperlip-middle-down': .12,
    'mouth/mouth-lowerlip-middle-up': .16,
    'mouth/mouth-angles-up': .08,
}


def current_coordinates(body):
    key = body.shape_key_add(name='Fann coordinate measurement', from_mix=True)
    points = np.empty((len(key.data), 3), dtype=np.float32)
    key.data.foreach_get('co', points.ravel())
    body.shape_key_remove(key)
    return points


def target_information(name, points, cutoff):
    path = TARGETS / (name + '.target.gz')
    indices = []
    deltas = []
    with gzip.open(path, 'rt', encoding='utf-8') as stream:
        for raw in stream:
            line = raw.strip()
            if not line or line.startswith(('#', '"')):
                continue
            index, x, z, y = line.split()
            indices.append(int(index))
            deltas.append((float(x) * .1, -float(y) * .1, float(z) * .1))
    indices = np.asarray(indices, dtype=np.int32)
    deltas = np.asarray(deltas)
    norms = np.linalg.norm(deltas, axis=1)
    nonzero = norms > 1e-9
    return {'name': name, 'vertices': len(indices),
            'nonzero_vertices': int(np.count_nonzero(nonzero)),
            'max_displacement_mm_at_weight_1': float(norms.max() * 1000),
            'mean_displacement_mm_at_weight_1': float(norms.mean() * 1000),
            'min_current_z_m': float(points[indices, 2].min()),
            'max_current_z_m': float(points[indices, 2].max()),
            'affected_below_head_cutoff': int(np.count_nonzero(
                nonzero & (points[indices, 2] < cutoff)))}


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--inspect-only', action='store_true')
    args = parser.parse_args(sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else [])
    OUTPUT.mkdir(parents=True, exist_ok=True)
    module = load_mpfb()
    services = module.MPFB_CONTEXTUAL_INFORMATION['SERVICES']
    bpy.ops.wm.open_mainfile(filepath=str(SOURCE))
    body = bpy.data.objects['Fann_Clean_Body']
    rig = bpy.data.objects['Fann_Clean_Mixamo_Rig']
    before = current_coordinates(body)
    cutoff = float(rig.data.bones['mixamorig:Head'].head_local.z) - .025
    inventory = [target_information(name, before, cutoff) for name in CANDIDATES]
    (OUTPUT / 'face-target-inventory.json').write_text(json.dumps(
        {'head_cutoff_m': cutoff, 'targets': inventory}, indent=2), encoding='utf-8')
    print('FACE_TARGET_INVENTORY', json.dumps(inventory), flush=True)
    if args.inspect_only:
        return
    below_head = before[:, 2] < cutoff
    basis = np.empty_like(before)
    body.data.shape_keys.key_blocks[0].data.foreach_get('co', basis.ravel())
    applied = []
    for name, weight in WEIGHTS.items():
        target = services['TargetService'].load_target(body, str(TARGETS / (name + '.target.gz')),
                                                      weight=weight)
        points = np.empty_like(before)
        target.data.foreach_get('co', points.ravel())
        points[below_head] = basis[below_head]
        target.data.foreach_set('co', points.ravel())
        applied.append({'target': name, 'shape_key': target.name, 'weight': weight,
                        'max_weighted_displacement_mm': float(np.max(
                            np.linalg.norm(points - basis, axis=1)) * weight * 1000)})
    bpy.context.view_layer.update()
    after = current_coordinates(body)
    displacement = np.linalg.norm(after - before, axis=1)
    if not np.array_equal(after[below_head], before[below_head]):
        raise RuntimeError('Head refinement changed coordinates below the head cutoff')
    mhclo_class = importlib.import_module(module.__name__ + '.entities.clothes.mhclo').Mhclo
    for object_name, relative in [
        ('Fann_Clean_Eyes', 'eyes/high-poly/high-poly.mhclo'),
        ('Fann_Clean_Hair', 'hair/ponytail01/ponytail01.mhclo'),
        ('Fann_Clean_Eyebrows', 'eyebrows/eyebrow004/eyebrow004.mhclo'),
        ('Fann_Clean_Eyelashes', 'eyelashes/eyelashes02/eyelashes02.mhclo'),
    ]:
        obj = bpy.data.objects[object_name]
        definition = mhclo_class()
        definition.load(str(HERE / 'select-assets' / relative))
        definition.clothes = obj
        services['ClothesService'].fit_clothes_to_human(obj, body, definition, set_parent=False)
    report = {
        'source': str(SOURCE), 'head_cutoff_m': cutoff,
        'lower_body_exactly_unchanged': True,
        'lower_body_vertices_compared': int(np.count_nonzero(below_head)),
        'max_combined_displacement_mm': float(displacement.max() * 1000),
        'changed_vertices': int(np.count_nonzero(displacement > 1e-8)),
        'applied_targets': applied,
        'refit_objects': ['Fann_Clean_Eyes', 'Fann_Clean_Hair', 'Fann_Clean_Eyebrows', 'Fann_Clean_Eyelashes'],
        'notes': ['Head-only morph keys remain editable', 'Official skin and hair textures are packed',
                  'Torso and limbs preserve the v1 clothing interface'],
    }
    bpy.ops.wm.save_as_mainfile(filepath=str(OUTPUT / 'Fann-clean-pbr-v2.blend'))
    (OUTPUT / 'generation-report.json').write_text(json.dumps(report, indent=2), encoding='utf-8')
    print('FANN_FACE_REFINED', json.dumps(report), flush=True)


if __name__ == '__main__':
    main()
