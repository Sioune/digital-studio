"""Read the rest mesh and render calibrated reference views locally."""
import bpy
import json
from pathlib import Path
from mathutils import Vector

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent.parent
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=str(ROOT / 'design/releases/fann-material-20261111/fann-3d.glb'))
rig = next(obj for obj in bpy.data.objects if obj.type == 'ARMATURE')
mesh = next(obj for obj in bpy.data.objects if obj.type == 'MESH' and any(mod.type == 'ARMATURE' and mod.object == rig for mod in obj.modifiers))
rig.data.pose_position = 'REST'
bpy.context.view_layer.update()
positions = [mesh.matrix_world @ vertex.co for vertex in mesh.data.vertices]
report = {
    'bounds': {axis: [min(point[i] for point in positions), max(point[i] for point in positions)] for i, axis in enumerate('xyz')},
    'bones': {name: {'head': list(rig.matrix_world @ rig.data.bones['mixamorig:' + name].head_local), 'tail': list(rig.matrix_world @ rig.data.bones['mixamorig:' + name].tail_local)} for name in ['Head', 'Neck', 'Spine2']},
    'camera': {'face_target': [0, 0, .91], 'face_scale': .25, 'face_pixels': [1100, 1100]},
}
(HERE / 'projection-geometry.json').write_text(json.dumps(report, indent=2), encoding='utf-8')
print('GEOMETRY', json.dumps(report), flush=True)
scene = bpy.context.scene
scene.render.engine = 'BLENDER_WORKBENCH'
scene.display.shading.light = 'STUDIO'
scene.display.shading.color_type = 'TEXTURE'
scene.render.resolution_x = 1100
scene.render.resolution_y = 1100
scene.render.resolution_percentage = 100
scene.render.film_transparent = True
scene.render.image_settings.file_format = 'PNG'
bpy.ops.object.camera_add(location=(0, -3, .91))
camera = bpy.context.object
camera.rotation_euler = (Vector((0, 0, .91)) - camera.location).to_track_quat('-Z', 'Y').to_euler()
camera.data.type = 'ORTHO'
camera.data.ortho_scale = .25
scene.camera = camera
scene.render.filepath = str(HERE / 'rest-face-calibration.png')
bpy.ops.render.render(write_still=True)
