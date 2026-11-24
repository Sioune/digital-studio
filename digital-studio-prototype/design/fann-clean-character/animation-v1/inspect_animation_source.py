"""Read source and target rest orientations before retargeting the local clips."""
import json
from pathlib import Path

import bpy

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[2]


def rig_info(rig):
    return {'name': rig.name, 'matrix_world': [list(row) for row in rig.matrix_world],
            'bones': [{'name': bone.name, 'parent': bone.parent.name if bone.parent else None,
                       'head': list(bone.head_local), 'tail': list(bone.tail_local),
                       'quaternion': list(bone.matrix_local.to_quaternion())}
                      for bone in rig.data.bones]}


def main():
    bpy.ops.wm.open_mainfile(filepath=str(ROOT / 'design/fann-clean-base-research/clean-pbr-v2/Fann-clean-pbr-v2.blend'))
    target = bpy.data.objects['Fann_Clean_Mixamo_Rig']
    target_info = rig_info(target)
    bpy.ops.import_scene.gltf(filepath=str(ROOT / 'design/fann-pixal3d-rig/source/Fann-existing-rig.glb'))
    source = next(obj for obj in bpy.data.objects if obj.type == 'ARMATURE' and obj != target)
    report = {'source': rig_info(source), 'target': target_info,
              'actions': [{'name': action.name, 'range': list(action.frame_range),
                           'slots': [{'name': slot.identifier, 'type': slot.target_id_type} for slot in action.slots]}
                          for action in bpy.data.actions]}
    (HERE / 'source-inspection.json').write_text(json.dumps(report, indent=2), encoding='utf-8')
    for prefix, data in [('SOURCE', report['source']), ('TARGET', report['target'])]:
        print(prefix, data['name'], len(data['bones']), data['matrix_world'])
        for bone in data['bones']:
            if 'Hand' not in bone['name']:
                print(json.dumps(bone))
    print('ACTIONS', json.dumps(report['actions']), flush=True)


if __name__ == '__main__':
    main()
