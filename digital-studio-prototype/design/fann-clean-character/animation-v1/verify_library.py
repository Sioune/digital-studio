"""Append the delivered actions to a fresh native rig and inspect actual poses."""
import json
from pathlib import Path
import sys

import bpy
import numpy as np

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
from retarget_native import BODY, CLIPS, append_uniform, posed_points, select_action


def main():
    bpy.ops.wm.open_mainfile(filepath=str(BODY))
    target = bpy.data.objects['Fann_Clean_Mixamo_Rig']
    body = bpy.data.objects['Fann_Clean_Body']
    for bone in target.pose.bones:
        bone.rotation_mode = 'QUATERNION'
        bone.location = (0, 0, 0)
        bone.scale = (1, 1, 1)
    with bpy.data.libraries.load(str(HERE / 'Fann-native-actions-rig-only.blend'), link=False) as (available, requested):
        inventory = {'objects': available.objects, 'actions': available.actions}
        requested.actions = [name for name in available.actions if name in CLIPS]
    bpy.context.scene.render.fps = 24
    target.data.pose_position = 'POSE'
    append_uniform(target)
    shoes = bpy.data.objects['Fann_Uniform_Official_Sneakers']
    report = {'library': inventory, 'fps': 24, 'rotation_mode': 'QUATERNION', 'clips': {}}
    for action in requested.actions:
        select_action(target, action)
        samples = []
        for frame in [action.frame_range[0], sum(action.frame_range) / 2, action.frame_range[1]]:
            bpy.context.scene.frame_set(round(frame))
            bpy.context.view_layer.update()
            points = posed_points(body)
            if not np.isfinite(points).all():
                raise RuntimeError('Appended action creates non-finite native body geometry')
            samples.append({'frame': frame, 'bounds': [points.min(axis=0).tolist(), points.max(axis=0).tolist()]})
            samples[-1]['right_hand_world'] = list(target.matrix_world @ target.pose.bones['mixamorig:RightHand'].head)
        duration = (action.frame_range[1] - action.frame_range[0]) / bpy.context.scene.render.fps
        if abs(duration - CLIPS[action.name]) > 1e-6:
            raise RuntimeError('Appended action duration differs')
        report['clips'][action.name] = {'duration_seconds': duration, 'samples': samples,
                                      'slot': target.animation_data.action_slot.identifier}
        soles = []
        for frame in range(round(action.frame_range[1]) + 1):
            bpy.context.scene.frame_set(frame)
            bpy.context.view_layer.update()
            points = posed_points(body)
            if not np.isfinite(points).all():
                raise RuntimeError('Appended action geometry failed during full-cycle evaluation')
            soles.append(float(posed_points(shoes)[:, 2].min()))
        report['clips'][action.name]['fresh_sole_range_m'] = [min(soles), max(soles)]
        if min(soles) < -.001:
            raise RuntimeError(f'Appended action shoe grounding differs from the generated clip: {action.name}')
        if action.name == 'Fann_Talk' and np.linalg.norm(
                np.asarray(samples[1]['right_hand_world']) - np.asarray(samples[0]['right_hand_world'])) < .05:
            raise RuntimeError('The appended talk action did not move the native hand')
    if set(report['clips']) != set(CLIPS):
        raise RuntimeError('An expected action was missing from the delivered library')
    (HERE / 'library-verification.json').write_text(json.dumps(report, indent=2), encoding='utf-8')
    print('ACTION_LIBRARY_VERIFIED', json.dumps(report), flush=True)


if __name__ == '__main__':
    main()
