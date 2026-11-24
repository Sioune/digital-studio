"""Bake a local, face-only reference projection into the existing UV atlas.

This script only writes its own candidate directory. Geometry, skin weights,
bones and animation actions remain the imported source. The final production
candidate is assembled by replacing image bufferViews in the original GLB.
"""
import bpy
import json
import math
from pathlib import Path
from mathutils import Vector
from mathutils.bvhtree import BVHTree

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent.parent
SOURCE = ROOT / 'design/releases/fann-material-20261111/fann-3d.glb'
REFERENCE = ROOT / 'design/fann-reference-prep/Fann-reference-alpha-clean.png'

def smoothstep(low, high, value):
    fraction = max(0.0, min(1.0, (value - low) / (high - low)))
    return fraction * fraction * (3.0 - 2.0 * fraction)

def reference_y(world_z):
    # Read from the calibrated rest-front image, at 4400 pixels/model metre.
    # Eyes, nose, lips and chin each have their own vertical anchor.
    anchors = [(.855, 230), (.866, 218), (.9020, 193), (.9139, 173), (.9377, 141), (.9577, 110), (.979, 75)]
    for (z0, pixel0), (z1, pixel1) in zip(anchors, anchors[1:]):
        if world_z <= z1:
            return pixel0 + (world_z - z0) / (z1 - z0) * (pixel1 - pixel0)
    return anchors[-1][1] + (world_z - anchors[-1][0]) / .00066 * -1

def projection(world):
    # Ref iris centres are approximately (494,141) and (546,141).
    # Current rest mesh iris centres are (476,428) and (626,428) in the
    # 1100-square, scale .25 camera centred at world (0,0,.91).
    return ((world.x - .0002273) / .0006556 + 520) / 1024, 1 - reference_y(world.z) / 1536

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=str(SOURCE))
rig = next(obj for obj in bpy.data.objects if obj.type == 'ARMATURE')
mesh = next(obj for obj in bpy.data.objects if obj.type == 'MESH' and any(mod.type == 'ARMATURE' and mod.object == rig for mod in obj.modifiers))
for obj in bpy.data.objects:
    if obj.type == 'MESH' and obj != mesh:
        obj.hide_render = True
# Shape and projection are revised together in this isolated candidate.
transform=mesh.matrix_world.copy(); inverse=transform.inverted()
original=[transform@v.co for v in mesh.data.vertices]; coords=[v.copy() for v in original]
neighbors=[set() for _ in mesh.data.vertices]
for edge in mesh.data.edges:
    a,b=edge.vertices;neighbors[a].add(b);neighbors[b].add(a)
for _ in range(4):
    updated=[p.copy() for p in coords]
    for i,p in enumerate(coords):
        if not neighbors[i] or abs(p.x)>.010 or not .888<p.z<.904 or p.y>-.055:continue
        wx=max(0,1-(abs(p.x)/.010)**2);wz=max(0,1-((p.z-.896)/.008)**2)
        depths=[coords[j].y for j in neighbors[i] if abs(coords[j].y-p.y)<.006]
        if depths:updated[i].y=max(original[i].y-.0015,min(original[i].y+.0015,p.y+.45*wx*wz*(sum(depths)/len(depths)-p.y)))
    coords=updated
for v,p in zip(mesh.data.vertices,coords):v.co=inverse@p
mesh.data.update()
scene = bpy.context.scene
scene.render.engine = 'CYCLES'
scene.cycles.device = 'CPU'
scene.cycles.samples = 16
scene.cycles.use_denoising = True
scene.cycles.max_bounces = 2
scene.render.fps = 24
scene.render.film_transparent = True
scene.render.image_settings.file_format = 'PNG'
scene.view_settings.view_transform = 'Standard'
scene.view_settings.look = 'Medium High Contrast'
scene.world = bpy.data.worlds.new('Fann material comparison world')
scene.world.use_nodes = True
scene.world.node_tree.nodes.get('Background').inputs['Color'].default_value = (.65, .72, .8, 1)
scene.world.node_tree.nodes.get('Background').inputs['Strength'].default_value = .5
for position, energy, color, size in [((0,-2,2), 100, (1,.94,.87), 3), ((-2,1,1.5), 50, (.64,.85,1), 2)]:
    bpy.ops.object.light_add(type='AREA', location=position)
    lamp = bpy.context.object
    lamp.data.energy = energy
    lamp.data.color = color
    lamp.data.shape = 'DISK'
    lamp.data.size = size
    lamp.rotation_euler = (Vector((0,0,.6))-lamp.location).to_track_quat('-Z','Y').to_euler()
bpy.ops.object.camera_add()
camera = bpy.context.object
camera.data.type = 'ORTHO'
scene.camera = camera

def idle_pose():
    rig.data.pose_position = 'POSE'
    if rig.animation_data:
        for track in rig.animation_data.nla_tracks:
            track.mute = True
        action = bpy.data.actions['Fann_Tech_Idle']
        rig.animation_data.action = action
        rig.animation_data.action_slot = action.slots[0]
    scene.frame_set(0)
    bpy.context.view_layer.update()

VIEWS = [
    
    
    
    
    ('front-face', (0,-3,.91), (0,0,.91), .25, (900,900)),
    ('threequarter-face', (1.6,-3,.91), (0,0,.91), .25, (900,900)),
    ('side-face', (3,0,.91), (0,0,.91), .25, (900,900)),
]

def render_views(prefix):
    for name, position, target, scale, resolution in VIEWS:
        camera.location = position
        camera.rotation_euler = (Vector(target)-camera.location).to_track_quat('-Z','Y').to_euler()
        camera.data.ortho_scale = scale
        scene.render.resolution_x, scene.render.resolution_y = resolution
        scene.render.resolution_percentage = 100
        scene.render.filepath = str(HERE / f'{prefix}-{name}.png')
        bpy.ops.render.render(write_still=True)

idle_pose()
# Original comparison is preserved in the prior material study.
rig.data.pose_position = 'REST'
bpy.context.view_layer.update()
material = mesh.data.materials[0]
original_tree = material.node_tree
original_images = {node.image.name: node.image for node in original_tree.nodes if node.type == 'TEX_IMAGE' and node.image}
principled = next(node for node in original_tree.nodes if node.type == 'BSDF_PRINCIPLED')
base_node = principled.inputs['Base Color'].links[0].from_node
base_image = base_node.image
normal_node = next(node for node in original_tree.nodes if node.type == 'NORMAL_MAP')
normal_image = normal_node.inputs['Color'].links[0].from_node.image
rough_node = principled.inputs['Roughness'].links[0].from_node
metal_image = rough_node.inputs['Color'].links[0].from_node.image
base_pixels = list(base_image.pixels)
base_width, base_height = base_image.size
uv = mesh.data.uv_layers.active
first_uv = {}
for loop in mesh.data.loops:
    first_uv.setdefault(loop.vertex_index, uv.data[loop.index].uv.copy())
world_positions = [mesh.matrix_world @ vertex.co for vertex in mesh.data.vertices]
world_normals = [(mesh.matrix_world.to_3x3().inverted().transposed() @ vertex.normal).normalized() for vertex in mesh.data.vertices]
bvh = BVHTree.FromPolygons(world_positions, [list(poly.vertices) for poly in mesh.data.polygons])
mask_attribute = mesh.data.attributes.new('FannFaceMask', 'FLOAT', 'POINT')
reference_uv = mesh.data.uv_layers.new(name='FannReferenceProjection')
mask_report = []
for vertex, world, normal in zip(mesh.data.vertices, world_positions, world_normals):
    ellipse = math.sqrt(((world.x-.00023)/.046)**2 + ((world.z-.914)/.061)**2)
    region = 1-smoothstep(.88,1.06,ellipse)
    frontness = smoothstep(.3,.75,-normal.y)
    jaw_side = (1-smoothstep(.025,.032,abs(world.x-.00023)))*smoothstep(.859,.87,world.z)*(1-smoothstep(.887,.897,world.z))*smoothstep(.02,.32,-normal.y)*smoothstep(-.005,.025,-world.y)
    frontness = max(frontness,jaw_side)
    visible = 0.0
    if region > 0 and frontness > 0:
        hit, _, _, _ = bvh.ray_cast(Vector((world.x,-1,world.z)), Vector((0,1,0)), 2)
        if hit is not None:
            visible = 1-smoothstep(.0005,.0025,abs(hit.y-world.y))
    coordinate = first_uv[vertex.index]
    px = min(base_width-1,max(0,int(coordinate.x*base_width)))
    py = min(base_height-1,max(0,int(coordinate.y*base_height)))
    offset = (py*base_width+px)*4
    red, green, blue = base_pixels[offset:offset+3]
    # Preserve overhanging hair strands. A warm, sufficiently bright original
    # surface is needed for skin transfer. Existing dark iris/lash details
    # can remain at the aligned eye landmarks instead of painting hair flesh.
    skin = smoothstep(.20,.34,red) * smoothstep(1.0,1.16,red/max(green,.001)) * smoothstep(.9,1.04,green/max(blue,.001))
    # The original lip/chin atlas contains grey and pink fragments. Its hue
    # cannot veto repair in the central lower face, which has no hair strand.
    # Keep that exception below the eye/overhanging-brow region.
    central_width = 1-smoothstep(.024,.032,abs(world.x-.00023))
    central_height = smoothstep(.862,.875,world.z)*(1-smoothstep(.919,.925,world.z))
    jaw_width = 1-smoothstep(.039,.046,abs(world.x-.00023))
    jaw_height = smoothstep(.862,.875,world.z)*(1-smoothstep(.892,.900,world.z))
    coverage = max(skin,central_width*central_height,jaw_width*jaw_height)
    value = region*frontness*visible*coverage
    mask_attribute.data[vertex.index].value = value
    if value>.01:
        mask_report.append({'index':vertex.index,'position':list(world),'mask':value})
for loop in mesh.data.loops:
    reference_uv.data[loop.index].uv = projection(world_positions[loop.vertex_index])
mesh.data.uv_layers.active = uv
uv.active_render = True
reference = bpy.data.images.load(str(REFERENCE), check_existing=True)
reference.colorspace_settings.name = 'sRGB'

def bake(role, source_image, resolution):
    candidate = bpy.data.materials.new('FannFaceBake_'+role)
    candidate.use_nodes = True
    nodes = candidate.node_tree.nodes
    links = candidate.node_tree.links
    nodes.clear()
    output = nodes.new('ShaderNodeOutputMaterial')
    emission = nodes.new('ShaderNodeEmission')
    links.new(emission.outputs[0],output.inputs['Surface'])
    old = nodes.new('ShaderNodeTexImage')
    old.image = source_image
    old.interpolation = 'Linear'
    old_uv = nodes.new('ShaderNodeUVMap')
    old_uv.uv_map = uv.name
    links.new(old_uv.outputs[0],old.inputs['Vector'])
    mask = nodes.new('ShaderNodeAttribute')
    mask.attribute_name = 'FannFaceMask'
    reference_texture = nodes.new('ShaderNodeTexImage')
    reference_texture.image = reference
    reference_texture.extension = 'CLIP'
    projection_uv = nodes.new('ShaderNodeUVMap')
    projection_uv.uv_map = reference_uv.name
    links.new(projection_uv.outputs[0],reference_texture.inputs['Vector'])
    multiply = nodes.new('ShaderNodeMath')
    multiply.operation = 'MULTIPLY'
    links.new(mask.outputs['Fac'],multiply.inputs[0])
    links.new(reference_texture.outputs['Alpha'],multiply.inputs[1])
    mix = nodes.new('ShaderNodeMixRGB')
    mix.blend_type = 'MIX'
    links.new(multiply.outputs[0],mix.inputs[0])
    links.new(old.outputs['Color'],mix.inputs[1])
    if role == 'basecolor':
        links.new(reference_texture.outputs['Color'],mix.inputs[2])
    elif role == 'normal':
        strength = nodes.new('ShaderNodeMath')
        strength.operation = 'MULTIPLY'
        strength.inputs[1].default_value = .75
        links.new(multiply.outputs[0],strength.inputs[0])
        links.new(strength.outputs[0],mix.inputs[0])
        mix.inputs[2].default_value = (.5,.5,1,1)
    else:
        separate = nodes.new('ShaderNodeSeparateColor')
        combine = nodes.new('ShaderNodeCombineColor')
        floor = nodes.new('ShaderNodeMath')
        floor.operation = 'MAXIMUM'
        floor.inputs[1].default_value = .73
        links.new(old.outputs['Color'],separate.inputs['Color'])
        links.new(separate.outputs['Red'],combine.inputs['Red'])
        links.new(separate.outputs['Green'],floor.inputs[0])
        links.new(floor.outputs[0],combine.inputs['Green'])
        combine.inputs['Blue'].default_value = 0
        links.new(combine.outputs['Color'],mix.inputs[2])
    links.new(mix.outputs[0],emission.inputs['Color'])
    target = bpy.data.images.new('Fann_face_'+role,width=resolution,height=resolution,alpha=False)
    target.colorspace_settings.name = 'sRGB' if role == 'basecolor' else 'Non-Color'
    texture = nodes.new('ShaderNodeTexImage')
    texture.image = target
    nodes.active = texture
    texture.select = True
    mesh.data.materials[0] = candidate
    bpy.context.view_layer.objects.active = mesh
    bpy.ops.object.select_all(action='DESELECT')
    mesh.select_set(True)
    scene.render.bake.use_clear = True
    scene.render.bake.margin = 12
    scene.cycles.samples = 1
    print('BAKE_START',role,flush=True)
    bpy.ops.object.bake(type='EMIT')
    target.filepath_raw = str(HERE / f'face-{role}.png')
    target.file_format = 'PNG'
    target.save()
    target.pack()
    mesh.data.materials[0] = material
    print('BAKE_DONE',role,flush=True)
    return target

baked_base = bake('basecolor',base_image,4096)
baked_normal = bake('normal',normal_image,2048)
baked_metal = bake('metalrough',metal_image,2048)
for node in original_tree.nodes:
    if node.type != 'TEX_IMAGE':
        continue
    if node.image == base_image:
        node.image = baked_base
    elif node.image == normal_image:
        node.image = baked_normal
    elif node.image == metal_image:
        node.image = baked_metal
idle_pose()
scene.cycles.samples = 16
render_views('candidate')
report = {
    'scope':'visible front skin of the head only',
    'source':str(SOURCE),
    'reference':str(REFERENCE),
    'calibration':{'reference_eye_centres':[[494,141],[546,141]],'rest_render_eye_centres':[[476,428],[626,428]],'rest_camera_target':[0,0,.91],'rest_camera_scale':.25,'rest_camera_pixels':[1100,1100],'world_x_center':.0002273,'world_x_per_reference_pixel':.0006556,'vertical_anchors':[[.855,230],[.866,218],[.9020,193],[.9139,173],[.9377,141],[.9577,110],[.979,75]]},
    'visibility':'world-rest -Y raycast frontmost visibility; .0005..0025 depth feather; frontness .3..75',
    'mask':'head ellipse times front visibility, reference alpha and original warm bright skin selection; central nose/lip/chin repair exception below the eye hair line',
    'changed_vertices':len(mask_report),
    'maximum_mask':max((entry['mask'] for entry in mask_report),default=0),
    'baked_images':{'image_0_normal':'face-normal.png','image_1_basecolor':'face-basecolor.png','image_2_metalrough':'face-metalrough.png'},
    'normal_skin_mix':.75,
    'roughness_skin_floor':.73,
    'metallic_skin_target':0,
    'geometry_vertices':len(mesh.data.vertices),
    'geometry_polygons':len(mesh.data.polygons),
    'bones':len(rig.data.bones),
    'actions':[action.name for action in bpy.data.actions],
    'mask_samples':mask_report,
}
(HERE / 'face-projection-report.json').write_text(json.dumps(report,indent=2),encoding='utf-8')
bpy.ops.wm.save_as_mainfile(filepath=str(HERE / 'Fann-face-material-candidate.blend'))
print('CANDIDATE_DONE',len(mask_report),flush=True)
