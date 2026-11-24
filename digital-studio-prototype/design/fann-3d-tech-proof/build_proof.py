"""Independent rigged-character animation proof, not the approved Fann design."""
import bpy
import math
from pathlib import Path
from mathutils import Vector, Quaternion

HERE = Path(__file__).resolve().parent
SRC = Path(r'C:\Users\赵元章\Documents\3D游戏练手\tools\vendor-assets\quaternius\universal-base-characters\Universal Base Characters[Standard]\Base Characters\Unity\Superhero_Female_FullBody.fbx')
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.fbx(filepath=str(SRC))
rig = next(x for x in bpy.context.scene.objects if x.type == 'ARMATURE')
rig.name = 'TechnicalProof_Rig'
bpy.context.view_layer.objects.active = rig
rig.select_set(True)
# Neutral single-colour technical mannequin; this is not Fann's wardrobe.
body = bpy.data.objects.get('Superhero_Female')
mat = bpy.data.materials.new('TechnicalProof_Neutral_Matte')
mat.diffuse_color = (.08, .14, .19, 1)
mat.use_nodes = True
mat.node_tree.nodes.get('Principled BSDF').inputs['Base Color'].default_value = (.08, .14, .19, 1)
mat.node_tree.nodes.get('Principled BSDF').inputs['Roughness'].default_value = .65
if body:
    body.data.materials.clear()
    body.data.materials.append(mat)

def rotate_bone(name, axis, degrees):
    pose = rig.pose.bones[name]
    local_axis = pose.bone.matrix_local.to_3x3().inverted() @ Vector(axis)
    return Quaternion(local_axis.normalized(), math.radians(degrees))

def pose_frame(frame, walk=False):
    phase = 2 * math.pi * (frame - 1) / 24
    stride = math.cos(phase) if walk else 0
    for name in ('upperarm_l', 'upperarm_r', 'lowerarm_l', 'lowerarm_r', 'thigh_l', 'thigh_r', 'calf_l', 'calf_r', 'foot_l', 'foot_r', 'spine_02'):
        p = rig.pose.bones[name]
        p.rotation_mode = 'QUATERNION'
        q = Quaternion()
        if name.startswith('upperarm'):
            side = 1 if name.endswith('_l') else -1
            q = rotate_bone(name, (0, 1, 0), side * 68)
            if walk:
                q = rotate_bone(name, (1, 0, 0), -side * stride * 16) @ q
        elif name.startswith('lowerarm'):
            q = rotate_bone(name, (1, 0, 0), -8)
        elif name.startswith('thigh') and walk:
            side = 1 if name.endswith('_l') else -1
            q = rotate_bone(name, (1, 0, 0), side * stride * 23)
        elif name.startswith('calf') and walk:
            side = 1 if name.endswith('_l') else -1
            q = rotate_bone(name, (1, 0, 0), -max(0, -side * stride) * 27)
        elif name.startswith('foot') and walk:
            side = 1 if name.endswith('_l') else -1
            q = rotate_bone(name, (1, 0, 0), side * stride * -10)
        elif name == 'spine_02':
            q = rotate_bone(name, (0, 0, 1), (2 * math.sin(phase) if walk else .7 * math.sin(phase)))
        p.rotation_quaternion = q
        p.keyframe_insert(data_path='rotation_quaternion', frame=frame, group=name)

def make_action(name, walking):
    rig.animation_data_clear()
    for frame in (1, 4, 7, 10, 13, 16, 19, 22, 25):
        pose_frame(frame, walking)
    action = rig.animation_data.action
    action.name = name
    # Exportable strips retain independent actions as glTF animation clips.
    rig.animation_data.action = None
    return action

idle = make_action('TechnicalProof_Idle', False)
walk = make_action('TechnicalProof_Walk', True)
rig.animation_data_clear()
rig.animation_data_create()
for a in (idle, walk):
    t = rig.animation_data.nla_tracks.new()
    t.name = a.name
    t.strips.new(a.name, 1, a)
    t.mute = a != walk

scene = bpy.context.scene
scene.render.engine = 'BLENDER_WORKBENCH'
scene.display.shading.light = 'STUDIO'
scene.display.shading.color_type = 'MATERIAL'
scene.display.shading.show_shadows = True
scene.render.resolution_x = 700
scene.render.resolution_y = 700
scene.render.resolution_percentage = 100
scene.render.film_transparent = True
scene.render.image_settings.file_format = 'PNG'
scene.frame_start = 1
scene.frame_end = 25
scene.render.fps = 24

# Camera is a preview aid, excluded from the delivered model export.
bpy.ops.object.camera_add(location=(2.8, -4.2, 2.0))
camera = bpy.context.object
camera.name = 'PreviewCamera'
camera.rotation_euler = (Vector((0, 0, .9)) - camera.location).to_track_quat('-Z', 'Y').to_euler()
camera.data.type = 'ORTHO'
camera.data.ortho_scale = 2.2
scene.camera = camera

bpy.ops.object.select_all(action='DESELECT')
for obj in list(scene.objects):
    if obj.type in {'MESH', 'ARMATURE'}:
        obj.select_set(True)
bpy.context.view_layer.objects.active = rig
bpy.ops.wm.save_as_mainfile(filepath=str(HERE / 'rig-walk-proof.blend'))
bpy.ops.export_scene.gltf(filepath=str(HERE / 'rig-walk-proof.glb'), export_format='GLB', use_selection=True, export_animations=True, export_animation_mode='NLA_TRACKS')
for frame in (1, 7, 13):
    scene.frame_set(frame)
    scene.render.filepath = str(HERE / ('preview-frame-%02d.png' % frame))
    bpy.ops.render.render(write_still=True)
print('PROOF_COMPLETE')
