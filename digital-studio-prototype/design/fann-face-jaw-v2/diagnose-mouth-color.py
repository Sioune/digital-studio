"""Render base color without scene light to separate texture from shading."""
from pathlib import Path
import bpy
from mathutils import Vector

here=Path(__file__).resolve().parent
bpy.ops.wm.open_mainfile(filepath=str(here/'Fann-face-material-candidate.blend'))
rig=next(o for o in bpy.context.scene.objects if o.type=='ARMATURE')
mesh=next(o for o in bpy.context.scene.objects if o.type=='MESH' and any(m.type=='ARMATURE' and m.object==rig for m in o.modifiers))
rig.animation_data.action=bpy.data.actions['Fann_Tech_Idle']
if rig.animation_data.action.slots:rig.animation_data.action_slot=rig.animation_data.action.slots[0]
scene=bpy.context.scene;scene.frame_set(0);bpy.context.view_layer.update()
material=mesh.data.materials[0].copy();mesh.data.materials[0]=material
nodes=material.node_tree.nodes;links=material.node_tree.links
surface=next(n for n in nodes if n.type=='BSDF_PRINCIPLED')
base=surface.inputs['Base Color']
if not base.is_linked:raise RuntimeError('Base color is not textured')
source=base.links[0].from_socket
out=next(n for n in nodes if n.type=='OUTPUT_MATERIAL')
emission=nodes.new('ShaderNodeEmission');links.new(source,emission.inputs['Color']);links.new(emission.outputs[0],out.inputs['Surface'])
camera=scene.camera;camera.location=(0,-3,.91);camera.rotation_euler=(Vector((0,0,.91))-camera.location).to_track_quat('-Z','Y').to_euler();camera.data.type='ORTHO';camera.data.ortho_scale=.25
scene.render.resolution_x=scene.render.resolution_y=900;scene.cycles.samples=8;scene.render.filepath=str(here/'mouth-unlit-diagnostic.png');bpy.ops.render.render(write_still=True)
print('MOUTH_UNLIT_DIAGNOSTIC_DONE',flush=True)
