"""Still-only experiment overlaying CC0 clean eye-region mesh on Pixal Fann."""
from pathlib import Path
import sys

import bmesh
import bpy
from mathutils import Matrix, Vector

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'fann-pixal3d-rig'))
from verify_rig import setup_pbr_scene, render_pose

output = Path(sys.argv[sys.argv.index('--') + 1]).resolve()
output.mkdir(parents=True, exist_ok=True)
pixal = ROOT / 'fann-pixal3d-face-reference-v1/candidate-v3/Fann-reference-face.glb'
clean = ROOT / 'fann-clean-character/candidate-v3/Fann-clean-assembled.blend'
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=str(pixal))
rig = next(obj for obj in bpy.data.objects if obj.type == 'ARMATURE')
# Experimental source-face concealment: only warm skin pixels within a
# conservative head-space box are made transparent; hair is left visible.
for mat in list(bpy.data.materials):
    if not mat.use_nodes or mat.name not in {'Material_0', 'Fann local source-skin forehead repair', 'Fann source-boundary face-neck pinhole caps'}:
        continue
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    surface = next(n for n in nodes if n.type == 'OUTPUT_MATERIAL').inputs['Surface']
    original = surface.links[0].from_socket
    links.remove(surface.links[0])
    position = nodes.new('ShaderNodeNewGeometry')
    xyz = nodes.new('ShaderNodeSeparateXYZ')
    links.new(position.outputs['Position'], xyz.inputs[0])
    color = nodes.new('ShaderNodeSeparateColor')
    links.new(nodes.get('Image Texture').outputs['Color'], color.inputs['Color'])
    def compare(socket, operation, threshold):
        node = nodes.new('ShaderNodeMath'); node.operation = operation
        links.new(socket, node.inputs[0]); node.inputs[1].default_value = threshold
        return node.outputs[0]
    def multiply(a, b):
        node = nodes.new('ShaderNodeMath'); node.operation = 'MULTIPLY'
        links.new(a, node.inputs[0]); links.new(b, node.inputs[1]); return node.outputs[0]
    checks = [compare(xyz.outputs['X'], 'GREATER_THAN', -.038), compare(xyz.outputs['X'], 'LESS_THAN', .050),
              compare(xyz.outputs['Z'], 'GREATER_THAN', .858), compare(xyz.outputs['Z'], 'LESS_THAN', .93),
              compare(xyz.outputs['Y'], 'LESS_THAN', -.04), compare(color.outputs['Red'], 'GREATER_THAN', .13)]
    diff = nodes.new('ShaderNodeMath'); diff.operation = 'SUBTRACT'
    links.new(color.outputs['Red'], diff.inputs[0]); links.new(color.outputs['Blue'], diff.inputs[1])
    checks.append(compare(diff.outputs[0], 'GREATER_THAN', .025))
    mask = checks[0]
    for check in checks[1:]: mask = multiply(mask, check)
    mix = nodes.new('ShaderNodeMixShader'); clear = nodes.new('ShaderNodeBsdfTransparent')
    links.new(mask, mix.inputs[0]); links.new(original, mix.inputs[1]); links.new(clear.outputs[0], mix.inputs[2]); links.new(mix.outputs[0], surface)
names = ['Fann_Clean_Body', 'Fann_Clean_Eyes', 'Fann_Clean_Eyelashes', 'Fann_Clean_Eyebrows']
with bpy.data.libraries.load(str(clean), link=False) as (source, target):
    target.objects = [name for name in names if name in source.objects]
objects = [obj for obj in target.objects if obj is not None]
if {obj.name for obj in objects} != set(names):
    raise ValueError('Expected clean candidate eye and face objects')
for obj in objects:
    bpy.context.scene.collection.objects.link(obj)
    for modifier in list(obj.modifiers):
        obj.modifiers.remove(modifier)
    if obj.name == 'Fann_Clean_Body':
        # Keep only two small eye regions; preserve existing UVs and material.
        bm = bmesh.new()
        bm.from_mesh(obj.data)
        remove = []
        for face in bm.faces:
            center = obj.matrix_world @ face.calc_center_median()
            if not (abs(center.x) < .073 and 1.350 < center.z < 1.478 and center.y < -.055):
                remove.append(face)
        bmesh.ops.delete(bm, geom=remove, context='FACES')
        bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context='VERTS')
        bm.to_mesh(obj.data)
        bm.free()
        # Fade a narrow perimeter instead of showing the cut mesh boundary.
        colors = obj.data.color_attributes.new(name='EyePatchFade', type='FLOAT_COLOR', domain='POINT')
        for vertex in obj.data.vertices:
            world = obj.matrix_world @ vertex.co
            distance = min(.073 - abs(world.x), world.z - 1.350, 1.478 - world.z)
            t = max(0, min(1, distance / .007))
            alpha = t*t*(3-2*t)
            colors.data[vertex.index].color = (alpha, alpha, alpha, 1)
        mat = obj.data.materials[0]
        nodes, links = mat.node_tree.nodes, mat.node_tree.links
        output_node = next(node for node in nodes if node.type == 'OUTPUT_MATERIAL')
        surface = output_node.inputs['Surface']
        old_link = surface.links[0]
        shader = old_link.from_socket
        links.remove(old_link)
        color_node = nodes.new('ShaderNodeVertexColor')
        color_node.layer_name = 'EyePatchFade'
        transparent = nodes.new('ShaderNodeBsdfTransparent')
        mix = nodes.new('ShaderNodeMixShader')
        links.new(color_node.outputs['Color'], mix.inputs[0])
        links.new(transparent.outputs['BSDF'], mix.inputs[1])
        links.new(shader, mix.inputs[2])
        links.new(mix.outputs['Shader'], surface)
    # Eye centers and vertical placement follow measured candidate landmarks.
    obj.matrix_world = Matrix.Translation(Vector((.00584, .003, .0145))) @ Matrix.Scale(.62, 4) @ obj.matrix_world
camera = setup_pbr_scene()
bpy.context.scene.cycles.samples = 12
render_pose(rig, camera, 'Fann_Tech_Idle', 0, 'replacement-mask-v2-front.png', output, (0, -3, 0), 'mixamorig:Head', .25, (600, 600))
render_pose(rig, camera, 'Fann_Tech_Idle', 0, 'replacement-mask-v2-threequarter.png', output, (1.5, -3, 0), 'mixamorig:Head', .25, (600, 600))
print('CLEAN_EYE_REGION_RENDERED', flush=True)
