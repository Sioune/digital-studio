"""Render the exact selected white shoe OBJ and its official material image."""

import hashlib
import json
from pathlib import Path
import sys

import bpy
from mathutils import Vector


HERE = Path(__file__).resolve().parent
ROOT = HERE.parent.parent.parent
SOURCE = HERE / 'clothes/shoes05/shoes05.obj'
TEXTURE = HERE / 'clothes/shoes05/shoes05_diffuse.png'
OUTPUT = HERE / 'shoes05-review'
sys.path.insert(0,str(ROOT / 'design/fann-pixal3d-rig'))
from verify_rig import setup_pbr_scene


bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.wm.obj_import(filepath=str(SOURCE),forward_axis='NEGATIVE_Z',up_axis='Y')
meshes = [obj for obj in bpy.data.objects if obj.type == 'MESH']
points = [obj.matrix_world @ vertex.co for obj in meshes for vertex in obj.data.vertices]
low = Vector(tuple(min(point[axis] for point in points) for axis in range(3)))
high = Vector(tuple(max(point[axis] for point in points) for axis in range(3)))
factor = 1/max(high-low)
alignment = bpy.data.objects.new('Shoe review normalization',None)
bpy.context.scene.collection.objects.link(alignment)
alignment.scale = (factor,)*3
alignment.location = -(low+high)*factor/2
for obj in meshes:
    obj.parent = alignment
material = bpy.data.materials.new('Official shoes05 diffuse material')
material.use_nodes = True
shader = material.node_tree.nodes.get('Principled BSDF')
shader.inputs['Roughness'].default_value = .7
image = bpy.data.images.load(str(TEXTURE))
texture = material.node_tree.nodes.new('ShaderNodeTexImage')
texture.image = image
material.node_tree.links.new(texture.outputs['Color'],shader.inputs['Base Color'])
for obj in meshes:
    obj.data.materials.clear()
    obj.data.materials.append(material)
camera = setup_pbr_scene()
scene = bpy.context.scene
scene.render.resolution_x = 900
scene.render.resolution_y = 900
camera.location = (1.4,-3,2)
camera.rotation_euler = (-camera.location).to_track_quat('-Z','Y').to_euler()
camera.data.ortho_scale = 1.25
OUTPUT.mkdir(parents=True,exist_ok=True)
scene.render.filepath = str(OUTPUT/'shoes05-source-PBR.png')
bpy.ops.render.render(write_still=True)
bpy.context.preferences.filepaths.save_version = 0
bpy.ops.wm.save_as_mainfile(filepath=str(OUTPUT/'shoes05-source-review.blend'))
clay = bpy.data.materials.new('Shoe clay audit')
clay.use_nodes = True
clay.node_tree.nodes.get('Principled BSDF').inputs['Base Color'].default_value=(.55,.55,.55,1)
clay.node_tree.nodes.get('Principled BSDF').inputs['Roughness'].default_value=.75
scene.view_layers[0].material_override = clay
scene.render.filepath = str(OUTPUT/'shoes05-source-clay.png')
bpy.ops.render.render(write_still=True)
report = {'source':str(SOURCE),'source_sha256':hashlib.sha256(SOURCE.read_bytes()).hexdigest(),
          'official_texture':str(TEXTURE),'texture_sha256':hashlib.sha256(TEXTURE.read_bytes()).hexdigest(),
          'source_bounds_before_normalization':[list(low),list(high)],
          'geometry':[{'name':obj.name,'vertices':len(obj.data.vertices),
                       'polygons':len(obj.data.polygons),
                       'triangles':sum(len(poly.vertices)-2 for poly in obj.data.polygons),
                       'uv_layers':len(obj.data.uv_layers)} for obj in meshes],
          'material_choice':'official shoes05 diffuse image; neutral roughness .7',
          'source_geometry_modified':False,
          'rendered':['shoes05-source-PBR.png','shoes05-source-clay.png']}
(OUTPUT/'source-mesh-review.json').write_text(json.dumps(report,indent=2),encoding='utf-8')
print('SHOES05_SOURCE_REVIEW_COMPLETE',json.dumps(report),flush=True)
