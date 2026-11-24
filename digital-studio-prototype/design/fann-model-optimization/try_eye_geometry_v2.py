"""Independent still-only eye geometry experiment; does not save a GLB."""
from pathlib import Path
import sys
import bpy

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'fann-pixal3d-rig'))
from verify_rig import setup_pbr_scene, render_pose

output = Path(sys.argv[sys.argv.index('--') + 1]).resolve()
output.mkdir(parents=True, exist_ok=True)
model = ROOT / 'fann-pixal3d-face-reference-v1/candidate-v3/Fann-reference-face.glb'
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=str(model))
rig = next(obj for obj in bpy.data.objects if obj.type == 'ARMATURE')

def material(name, color, roughness):
    m = bpy.data.materials.new(name)
    m.diffuse_color = (*color, 1)
    m.use_nodes = True
    bsdf = m.node_tree.nodes.get('Principled BSDF')
    bsdf.inputs['Base Color'].default_value = (*color, 1)
    bsdf.inputs['Roughness'].default_value = roughness
    return m

white = material('experimental sclera', (.42, .39, .35), .5)
iris = material('experimental iris', (.06, .025, .014), .3)
pupil = material('experimental pupil', (.004, .003, .002), .28)
for x, y in [(-.012495, -.0710), (.024171, -.0704)]:
    for label, offset, scale, mat in [
        ('sclera', 0, (.0062, .0017, .0019), white),
        ('iris', -.0018, (.0030, .0007, .0020), iris),
        ('pupil', -.0025, (.0013, .0004, .0013), pupil),
    ]:
        bpy.ops.mesh.primitive_uv_sphere_add(segments=32, ring_count=16, location=(x, y + offset, .891215))
        obj = bpy.context.object
        obj.name = 'experimental ' + label
        obj.scale = scale
        obj.data.materials.append(mat)
        for polygon in obj.data.polygons:
            polygon.use_smooth = True
camera = setup_pbr_scene()
bpy.context.scene.cycles.samples = 12
render_pose(rig, camera, 'Fann_Tech_Idle', 0, 'face-experiment-v2.png', output, (0, -3, 0), 'mixamorig:Head', .25, (600, 600))
print('EYE_EXPERIMENT_RENDERED', flush=True)
