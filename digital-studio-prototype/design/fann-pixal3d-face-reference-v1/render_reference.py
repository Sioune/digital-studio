"""Render the image-only face candidate with the established rig review lights."""

import argparse
import hashlib
import json
from pathlib import Path
import sys

import bpy


HERE = Path(__file__).resolve().parent
ROOT = HERE.parent.parent
sys.path.insert(0, str(ROOT / 'design/fann-pixal3d-rig'))
from verify_rig import render_pose, setup_pbr_scene


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--source', type=Path, default=HERE / 'candidate/Fann-reference-face.glb')
    parser.add_argument('--output', type=Path, default=HERE / 'candidate/review')
    args = parser.parse_args(sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else [])
    source = args.source.resolve()
    output = args.output.resolve()
    output.mkdir(parents=True, exist_ok=True)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(source))
    rig = next(obj for obj in bpy.data.objects if obj.type == 'ARMATURE')
    camera = setup_pbr_scene()
    views = []
    for name, position in [('face', (0, -3, 0)), ('threequarter-face', (1.1, -3, 0))]:
        views.append(render_pose(rig, camera, 'Fann_Tech_Idle', 0,
                                 'reference-' + name + '.png', output, position,
                                 'mixamorig:Head', .25, (900, 900)))
    bpy.ops.wm.save_as_mainfile(filepath=str(output / 'Fann-reference-face-review.blend'))
    report = {'source':str(source), 'source_sha256':hashlib.sha256(source.read_bytes()).hexdigest(),
              'views':views, 'engine':'CYCLES CPU', 'samples':12,
              'materials':[material.name for material in bpy.data.materials]}
    (output / 'render-report.json').write_text(json.dumps(report, indent=2), encoding='utf-8')
    print('FACE_REFERENCE_REVIEW_RENDERED', json.dumps(report), flush=True)


if __name__ == '__main__':
    main()
