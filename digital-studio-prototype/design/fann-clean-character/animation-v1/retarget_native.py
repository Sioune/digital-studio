"""Retarget retained local Fann motions onto the clean native MakeHuman rig."""
import argparse
import hashlib
import json
import math
from pathlib import Path
import sys

import bpy
from mathutils import Matrix, Quaternion, Vector
import numpy as np

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[2]
BODY = ROOT / 'design/fann-clean-base-research/clean-pbr-v2/Fann-clean-pbr-v2.blend'
SOURCE = ROOT / 'design/fann-pixal3d-rig/source/Fann-existing-rig.glb'
UNIFORM = ROOT / 'design/fann-clean-character/uniform-v2-final/wearable-combined.blend'
CLIPS = {'Fann_Tech_Idle': 5., 'Fann_Tech_Walk_InPlace': 4 / 3, 'Fann_Talk': 5.}


def geometry_digest(body):
    digest = hashlib.sha256()
    points = np.empty(len(body.data.vertices) * 3, dtype=np.float32)
    body.data.vertices.foreach_get('co', points)
    digest.update(points.tobytes())
    for key in body.data.shape_keys.key_blocks:
        key.data.foreach_get('co', points)
        digest.update(key.name.encode('utf-8'))
        digest.update(points.tobytes())
        digest.update(np.float32(key.value).tobytes())
    for group in body.vertex_groups:
        digest.update(group.name.encode('utf-8'))
    for vertex in body.data.vertices:
        for group in vertex.groups:
            digest.update(np.int32(group.group).tobytes())
            digest.update(np.float32(group.weight).tobytes())
    return digest.hexdigest()


def select_action(rig, action):
    rig.animation_data_create()
    for track in rig.animation_data.nla_tracks:
        track.mute = True
    rig.animation_data.action = action
    if action and action.slots:
        rig.animation_data.action_slot = action.slots[0]


def action_curves(action):
    for layer in action.layers:
        for strip in layer.strips:
            for slot in action.slots:
                bag = strip.channelbag(slot)
                if bag:
                    yield from bag.fcurves


def posed_points(obj):
    dependency_graph = bpy.context.evaluated_depsgraph_get()
    evaluated = obj.evaluated_get(dependency_graph)
    mesh = evaluated.to_mesh()
    points = np.empty((len(mesh.vertices), 3), dtype=np.float32)
    mesh.vertices.foreach_get('co', points.ravel())
    transform = np.asarray(obj.matrix_world)
    points = points @ transform[:3, :3].T + transform[:3, 3]
    evaluated.to_mesh_clear()
    return points


def retarget(source, target):
    source_rest = {bone.name: (source.matrix_world @ bone.matrix_local).to_quaternion()
                   for bone in source.data.bones}
    target_rest = {bone.name: bone.matrix_local.to_quaternion() for bone in target.data.bones}
    source_root = source.matrix_world @ source.data.bones['mixamorig:Hips'].head_local
    target_root = target.matrix_world @ target.data.bones['mixamorig:Hips'].head_local
    height_ratio = target_root.z / source_root.z
    source_actions = {name: bpy.data.actions[name] for name in CLIPS}
    for name, action in source_actions.items():
        action.name = 'SOURCE_' + name
    mapping = [bone.name for bone in target.data.bones if bone.name in source.data.bones]
    if len(mapping) != len(target.data.bones):
        raise RuntimeError('A native bone has no named source joint')
    target.data.pose_position = 'POSE'
    source.data.pose_position = 'POSE'
    select_action(source, source_actions['Fann_Tech_Idle'])
    bpy.context.scene.frame_set(0)
    bpy.context.view_layer.update()
    idle_orientations = {name: (source.matrix_world @ source.pose.bones[name].matrix).to_quaternion()
                         for name in mapping}
    upper_limbs = [name for name in mapping if any(part in name for part in ['Arm', 'Hand'])]
    select_action(source, source_actions['Fann_Tech_Walk_InPlace'])
    walk_orientations = {name: [] for name in upper_limbs}
    walk_frames = round(CLIPS['Fann_Tech_Walk_InPlace'] * bpy.context.scene.render.fps)
    for frame in range(walk_frames):
        bpy.context.scene.frame_set(frame)
        bpy.context.view_layer.update()
        for name in upper_limbs:
            walk_orientations[name].append(np.asarray(
                (source.matrix_world @ source.pose.bones[name].matrix).to_quaternion()))
    walk_neutral = {}
    for name, orientations in walk_orientations.items():
        values = np.asarray(orientations)
        _, vectors = np.linalg.eigh(values.T @ values)
        walk_neutral[name] = Quaternion(vectors[:, -1].tolist())
    results = {}
    for name, duration in CLIPS.items():
        source_action = source_actions[name]
        select_action(source, source_action)
        action = bpy.data.actions.new(name)
        action.use_fake_user = True
        select_action(target, action)
        previous = {}
        frame_end = round(duration * bpy.context.scene.render.fps)
        for frame in range(frame_end + 1):
            bpy.context.scene.frame_set(frame)
            bpy.context.view_layer.update()
            desired = {}
            for bone_name in mapping:
                source_pose = (source.matrix_world @ source.pose.bones[bone_name].matrix).to_quaternion()
                if name == 'Fann_Tech_Walk_InPlace' and bone_name in walk_neutral:
                    variation = source_pose @ walk_neutral[bone_name].inverted()
                    idle_pose = idle_orientations[bone_name] @ source_rest[bone_name].inverted()
                    desired[bone_name] = variation @ idle_pose @ target_rest[bone_name]
                else:
                    delta = source_pose @ source_rest[bone_name].inverted()
                    desired[bone_name] = delta @ target_rest[bone_name]
            for bone_name in mapping:
                pose = target.pose.bones[bone_name]
                rest = target_rest[bone_name]
                if pose.parent:
                    parent_name = pose.parent.name
                    relative_rest = target_rest[parent_name].inverted() @ rest
                    relative_pose = desired[parent_name].inverted() @ desired[bone_name]
                    rotation = relative_rest.inverted() @ relative_pose
                else:
                    rotation = rest.inverted() @ desired[bone_name]
                rotation.normalize()
                if bone_name in previous and rotation.dot(previous[bone_name]) < 0:
                    rotation.negate()
                previous[bone_name] = rotation.copy()
                pose.rotation_mode = 'QUATERNION'
                pose.rotation_quaternion = rotation
                pose.location = (0, 0, 0)
                pose.scale = (1, 1, 1)
                if bone_name == 'mixamorig:Hips':
                    movement = ((source.matrix_world @ source.pose.bones[bone_name].head) - source_root) * height_ratio
                    pose.location = rest.inverted() @ movement
                    pose.keyframe_insert('location', frame=frame, group=bone_name)
                pose.keyframe_insert('rotation_quaternion', frame=frame, group=bone_name)
            bpy.context.view_layer.update()
        for curve in action_curves(action):
            for key in curve.keyframe_points:
                key.interpolation = 'LINEAR'
        results[name] = {'duration_seconds': duration, 'frames': [0, frame_end],
                         'frame_samples': frame_end + 1, 'curves': sum(1 for _ in action_curves(action))}
    return results, height_ratio, mapping


def append_uniform(target):
    if not UNIFORM.exists():
        return []
    before = set(bpy.data.objects)
    with bpy.data.libraries.load(str(UNIFORM), link=False) as (available, requested):
        requested.objects = [name for name in available.objects if name.startswith('Fann_Uniform_')]
    added = list(requested.objects)
    for obj in added:
        bpy.context.collection.objects.link(obj)
        world = obj.matrix_world.copy()
        obj.parent = target
        obj.matrix_world = world
        for modifier in obj.modifiers:
            if modifier.type == 'ARMATURE':
                modifier.object = target
    for obj in list(set(bpy.data.objects) - before - set(added)):
        bpy.data.objects.remove(obj, do_unlink=True)
    return added


def ground_shoe_soles(target):
    """Smooth a periodic vertical hip offset from the fitted shoe geometry."""
    shoes = bpy.data.objects.get('Fann_Uniform_Official_Sneakers')
    if shoes is None:
        raise RuntimeError('The fitted official sneakers are required for sole grounding')
    hips = target.pose.bones['mixamorig:Hips']
    inverse_rest = hips.bone.matrix_local.to_quaternion().inverted()
    reports = {}
    for name, duration in CLIPS.items():
        action = bpy.data.actions[name]
        select_action(target, action)
        frame_end = round(duration * bpy.context.scene.render.fps)
        raw_soles = []
        locations = []
        for frame in range(frame_end):
            bpy.context.scene.frame_set(frame)
            bpy.context.view_layer.update()
            raw_soles.append(float(posed_points(shoes)[:, 2].min()))
            locations.append(hips.location.copy())
        raw = -np.asarray(raw_soles)
        smooth = .075 * np.roll(raw, 1) + .85 * raw + .075 * np.roll(raw, -1)
        # Keep the periodic smoothing while lifting its largest penetration.
        smooth += max(0., float(np.max(raw - smooth)))
        for frame in range(frame_end + 1):
            index = frame % frame_end
            bpy.context.scene.frame_set(frame)
            hips.location = locations[index] + inverse_rest @ Vector((0, 0, float(smooth[index])))
            hips.keyframe_insert('location', frame=frame, group=hips.name)
        corrected = []
        for frame in range(frame_end + 1):
            bpy.context.scene.frame_set(frame)
            bpy.context.view_layer.update()
            corrected.append(float(posed_points(shoes)[:, 2].min()))
        reports[name] = {'method': 'cyclic 0.075/0.85/0.075 smoothing of measured sole correction; hip world Z only',
                         'raw_sole_min_m': min(raw_soles), 'raw_sole_max_m': max(raw_soles),
                         'hip_correction_min_m': float(smooth.min()),
                         'hip_correction_max_m': float(smooth.max()),
                         'corrected_sole_min_m': min(corrected), 'corrected_sole_max_m': max(corrected),
                         'samples': corrected}
    return reports


def validate(target, body, actions, meshes):
    report = {}
    for name, data in actions.items():
        select_action(target, bpy.data.actions[name])
        bounds = []
        samples = []
        first = last = None
        for frame in range(data['frames'][1] + 1):
            bpy.context.scene.frame_set(frame)
            bpy.context.view_layer.update()
            points = posed_points(body)
            if not np.isfinite(points).all():
                raise RuntimeError(f'Non-finite native body geometry at {name} frame {frame}')
            for obj in meshes:
                if not np.isfinite(posed_points(obj)).all():
                    raise RuntimeError(f'Non-finite fitted asset at {name} frame {frame}: {obj.name}')
            joints = {part: list(target.matrix_world @ target.pose.bones['mixamorig:' + part].head)
                      for part in ['Head', 'LeftHand', 'RightHand', 'LeftFoot', 'RightFoot']}
            samples.append({'frame': frame, 'joints': joints,
                            'min_z': float(points[:, 2].min()), 'max_z': float(points[:, 2].max())})
            bounds.append([points.min(axis=0), points.max(axis=0)])
            if frame == 0:
                first = points.copy()
            last = points
        bounds = np.asarray(bounds)
        report[name] = {'sampled_frames': len(samples), 'bounds_minimum': bounds[:, 0].min(axis=0).tolist(),
                        'bounds_maximum': bounds[:, 1].max(axis=0).tolist(),
                        'loop_position_error_max_m': float(np.linalg.norm(last - first, axis=1).max()),
                        'all_geometry_finite': True, 'samples': samples}
    return report


def render_previews(target, uniform):
    if not uniform:
        return {'status': 'waiting_for_uniform'}
    scene = bpy.context.scene
    scene.render.engine = 'CYCLES'
    scene.cycles.device = 'CPU'
    scene.cycles.samples = 12
    scene.cycles.max_bounces = 3
    scene.cycles.use_denoising = True
    scene.render.resolution_x = 750
    scene.render.resolution_y = 1000
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = 'PNG'
    scene.view_settings.view_transform = 'AgX'
    scene.world = bpy.data.worlds.new('Native motion review')
    scene.world.use_nodes = True
    scene.world.node_tree.nodes['Background'].inputs['Color'].default_value = (.05, .06, .07, 1)
    scene.world.node_tree.nodes['Background'].inputs['Strength'].default_value = .3
    for location, energy, size in [((2, -3, 3), 170, 3), ((-2, -2, 2), 85, 3)]:
        bpy.ops.object.light_add(type='AREA', location=location)
        light = bpy.context.object
        light.data.energy = energy
        light.data.shape = 'DISK'
        light.data.size = size
        light.rotation_euler = (Vector((0, 0, .9)) - light.location).to_track_quat('-Z', 'Y').to_euler()
    bpy.ops.object.camera_add()
    camera = bpy.context.object
    camera.data.type = 'ORTHO'
    camera.data.ortho_scale = 1.78
    scene.camera = camera
    review = HERE / 'review'
    review.mkdir(exist_ok=True)
    outputs = []
    for name, frame, offset, file in [
        ('Fann_Tech_Idle', 35, Vector((1.1, -3, .05)), 'idle-clothed.png'),
        ('Fann_Tech_Walk_InPlace', 8, Vector((3, -.3, .05)), 'walk-clothed.png'),
        ('Fann_Tech_Walk_InPlace', 0, Vector((1.1, -3, .05)), 'walk-contact-front.png'),
        ('Fann_Tech_Walk_InPlace', 16, Vector((1.1, -3, .05)), 'walk-opposite-front.png'),
        ('Fann_Talk', 42, Vector((1.1, -3, .05)), 'talk-clothed.png'),
    ]:
        select_action(target, bpy.data.actions[name])
        scene.frame_set(frame)
        target_point = Vector((0, 0, .76))
        camera.location = target_point + offset
        camera.rotation_euler = (target_point - camera.location).to_track_quat('-Z', 'Y').to_euler()
        scene.render.filepath = str(review / file)
        bpy.ops.render.render(write_still=True)
        outputs.append({'file': file, 'action': name, 'frame': frame})
    return {'status': 'rendered', 'uniform_source': str(UNIFORM), 'images': outputs}


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--render', action='store_true')
    args = parser.parse_args(sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else [])
    bpy.ops.wm.open_mainfile(filepath=str(BODY))
    scene = bpy.context.scene
    scene.render.fps = 24
    target = bpy.data.objects['Fann_Clean_Mixamo_Rig']
    body = bpy.data.objects['Fann_Clean_Body']
    initial_digest = geometry_digest(body)
    target_bones = {bone.name: bone.matrix_local.copy() for bone in target.data.bones}
    native_objects = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=str(SOURCE))
    source = next(obj for obj in bpy.data.objects if obj.type == 'ARMATURE' and obj != target)
    source_objects = set(bpy.data.objects) - native_objects
    clips, height_ratio, mapping = retarget(source, target)
    for obj in source_objects:
        bpy.data.objects.remove(obj, do_unlink=True)
    uniform = append_uniform(target)
    sole_grounding = ground_shoe_soles(target)
    fitted = [obj for obj in bpy.data.objects if obj.type == 'MESH' and obj != body]
    report = {'body_source': str(BODY), 'motion_source': str(SOURCE),
              'source_sha256': hashlib.sha256(SOURCE.read_bytes()).hexdigest(),
              'method': 'world-space rotation delta conjugated through each rig rest basis; native offsets and weights',
              'walk_upper_limbs': 'Source cyclic variation around quaternion mean applied to source idle neutral pose',
              'native_bones': len(target.data.bones), 'mapped_bones': mapping,
              'hips_translation_scale': height_ratio, 'fps': 24, 'clips': clips,
              'sole_grounding': sole_grounding}
    report['posed_geometry'] = validate(target, body, clips, fitted)
    report['body_coordinates_morphs_and_weights_sha256'] = geometry_digest(body)
    if initial_digest != report['body_coordinates_morphs_and_weights_sha256']:
        raise RuntimeError('Native body coordinates, morphs or weights changed during animation adaptation')
    if any(target_bones[bone.name] != bone.matrix_local for bone in target.data.bones):
        raise RuntimeError('Native rest skeleton changed')
    report['native_body_and_rest_rig_preserved'] = True
    select_action(target, None)
    for name in CLIPS:
        action = bpy.data.actions[name]
        track = target.animation_data.nla_tracks.new()
        track.name = name
        strip = track.strips.new(name, 0, action)
        strip.action_frame_start, strip.action_frame_end = action.frame_range
        track.mute = True
    bpy.data.libraries.write(str(HERE / 'Fann-native-actions-rig-only.blend'),
                             {target, *(bpy.data.actions[name] for name in CLIPS)}, fake_user=True)
    if args.render:
        report['previews'] = render_previews(target, uniform)
    (HERE / 'animation-report.json').write_text(json.dumps(report, indent=2), encoding='utf-8')
    print('NATIVE_ANIMATIONS_CREATED', json.dumps({name: {k: v for k, v in value.items() if k != 'samples'}
            for name, value in report['posed_geometry'].items()}), flush=True)


if __name__ == '__main__':
    main()
