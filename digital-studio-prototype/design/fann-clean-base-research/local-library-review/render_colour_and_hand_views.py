"""Add a disclosed dark-brown shader variant and clear palm/back close-ups."""

import json
from pathlib import Path
import sys

import bpy
from mathutils import Vector

HERE = Path(__file__).resolve().parent
sys.path.insert(0,str(HERE))
from render_library_parts import render


bpy.ops.wm.open_mainfile(filepath=str(HERE / 'quaternius-parts-review.blend'))
report = json.loads((HERE / 'library-review-report.json').read_text(encoding='utf-8'))
hair_tint = (.045, .025, .015, 1)
tinted = []
for material in bpy.data.materials:
    if not material.name.startswith('MI_Hair_2'):
        continue
    nodes = material.node_tree.nodes
    links = material.node_tree.links
    principled = next(node for node in nodes if node.type == 'BSDF_PRINCIPLED')
    colour = principled.inputs['Base Color']
    multiply = nodes.new('ShaderNodeMixRGB')
    multiply.blend_type = 'MULTIPLY'
    multiply.inputs[0].default_value = 1
    multiply.inputs[2].default_value = hair_tint
    if colour.is_linked:
        links.new(colour.links[0].from_socket,multiply.inputs[1])
    else:
        multiply.inputs[1].default_value = colour.default_value
    links.new(multiply.outputs[0],colour)
    tinted.append(material.name)
camera = bpy.context.scene.camera
target = report['rendered_views'][0]['target']
views = [render(camera,target,(0,-3,0),.245,'head-dark-brows-front.png')]
for name in ['Hair_Long','Hair_Buns']:
    hair = bpy.data.objects[name]
    hair.hide_render = False
    views.append(render(camera,target,(0,-3,0),.245,name+'-dark-front.png'))
    views.append(render(camera,target,(1.3,-3,0),.245,name+'-dark-threequarter.png'))
    hair.hide_render = True
for hand in report['hand_regions']:
    low, high = [Vector(point) for point in hand['weighted_hand_bounds']]
    center = (low+high)/2
    scale = max(high-low)*1.5
    views.append(render(camera,center,(0,-.4,3),scale,'hand-'+hand['side']+'-top.png'))
    views.append(render(camera,center,(0,.4,-3),scale,'hand-'+hand['side']+'-palm.png'))
(HERE / 'review-variant-report.json').write_text(json.dumps({
    'purpose':'same source geometry with a review-only dark-brown hair shader tint',
    'shader_linear_multiplier':hair_tint, 'tinted_materials':tinted,
    'source_images_changed':False, 'views':views,
},indent=2),encoding='utf-8')
bpy.ops.wm.save_as_mainfile(filepath=str(HERE / 'quaternius-dark-hair-parts-review.blend'))
print('LIBRARY_COLOUR_HAND_REVIEW_COMPLETE',len(views),flush=True)
