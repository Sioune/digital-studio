"""Inspect cached Quaternius head, hand and hairstyle parts without deployment."""

import hashlib
import json
from pathlib import Path
import sys

import bpy
from mathutils import Vector


HERE = Path(__file__).resolve().parent
ROOT = HERE.parent.parent.parent
LIBRARY = Path('C:/Users/赵元章/Documents/3D游戏练手/tools/vendor-assets/quaternius/universal-base-characters/Universal Base Characters[Standard]')
BODY = LIBRARY / 'Base Characters/Godot - UE/Superhero_Female_FullBody.gltf'
HAIR = LIBRARY / 'Hairstyles/Origin at 0/glTF (Godot)'
sys.path.insert(0, str(ROOT / 'design/fann-pixal3d-rig'))
from verify_rig import setup_pbr_scene


def world_points(mesh):
    return [mesh.matrix_world @ vertex.co for vertex in mesh.data.vertices]


def bounds(points):
    return [[min(point[axis] for point in points) for axis in range(3)],
            [max(point[axis] for point in points) for axis in range(3)]]


def load(path):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=str(path))
    return [obj for obj in bpy.data.objects if obj not in before]


def source_record(path):
    document = json.loads(path.read_text(encoding='utf-8'))
    records = []
    for mesh in document['meshes']:
        primitives = mesh['primitives']
        records.append({'name':mesh.get('name'),
                        'vertices':sum(document['accessors'][part['attributes']['POSITION']]['count'] for part in primitives),
                        'triangles':sum(document['accessors'][part['indices']]['count']//3 for part in primitives),
                        'morph_targets':sum(len(part.get('targets',[])) for part in primitives),
                        'attributes':[list(part['attributes']) for part in primitives]})
    related = [path] + [path.parent / buffer['uri'] for buffer in document.get('buffers',[]) if 'uri' in buffer]
    return {'path':str(path), 'files':[{'path':str(item),'bytes':item.stat().st_size,
                                       'sha256':hashlib.sha256(item.read_bytes()).hexdigest()} for item in related],
            'meshes':records, 'bones':[len(skin['joints']) for skin in document.get('skins',[])],
            'animations':[animation.get('name') for animation in document.get('animations',[])],
            'image_files':[image.get('uri') for image in document.get('images',[])]}


def render(camera, target, direction, scale, filename):
    target = Vector(target)
    camera.location = target + Vector(direction)
    camera.rotation_euler = (target-camera.location).to_track_quat('-Z','Y').to_euler()
    camera.data.ortho_scale = scale
    scene = bpy.context.scene
    scene.render.resolution_x = 900
    scene.render.resolution_y = 900
    scene.render.filepath = str(HERE / filename)
    bpy.ops.render.render(write_still=True)
    return {'file':filename, 'target':list(target), 'direction':list(direction), 'scale':scale}


def main():
    HERE.mkdir(parents=True,exist_ok=True)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    original = load(BODY)
    rig = next(obj for obj in original if obj.type == 'ARMATURE')
    rig.data.pose_position = 'REST'
    body = next(obj for obj in original if obj.type == 'MESH' and obj.name.startswith('Superhero_Female'))
    eyes = next(obj for obj in original if obj.type == 'MESH' and obj.name.startswith('Eyes'))
    original_brows = next(obj for obj in original if obj.type == 'MESH' and obj.name.startswith('Eyebrows'))
    parts = {}
    for name in ['Hair_Long','Hair_Buns','Eyebrows_Female']:
        parts[name] = load(HAIR / (name+'.gltf'))
    all_imports = original + [obj for objects in parts.values() for obj in objects]
    helpers = [obj for obj in all_imports if obj.type == 'MESH'
               and any(collection.name == 'glTF_not_exported' for collection in obj.users_collection)]
    for obj in helpers:
        obj.hide_render = True
    all_imports = [obj for obj in all_imports if obj not in helpers]
    for obj in all_imports:
        if obj.type == 'MESH' and not any(material and material.use_nodes for material in obj.data.materials):
            raise ValueError('An imported mesh has no usable source material')
    low, high = [Vector(value) for value in bounds(world_points(body))]
    alignment = bpy.data.objects.new('Library review height normalization',None)
    bpy.context.scene.collection.objects.link(alignment)
    for obj in all_imports:
        if obj.parent is None:
            obj.parent = alignment
    factor = 1/(high.z-low.z)
    alignment.scale = (factor,)*3
    alignment.location = (-(low.x+high.x)*factor/2, -(low.y+high.y)*factor/2, -low.z*factor)
    bpy.context.view_layer.update()
    for objects in parts.values():
        for obj in objects:
            obj.hide_render = True
    camera = setup_pbr_scene()
    eye_points = world_points(eyes)
    eye_center = sum(eye_points,Vector())/len(eye_points)
    target = eye_center + Vector((0,0,.004))
    views = [render(camera,target,(0,-3,0),.245,'head-original-front.png'),
             render(camera,target,(1.3,-3,0),.245,'head-original-threequarter.png')]
    original_brows.hide_render = True
    for obj in parts['Eyebrows_Female']:
        obj.hide_render = False
    for name in ['Hair_Long','Hair_Buns']:
        for obj in parts[name]:
            obj.hide_render = False
        views.append(render(camera,target,(0,-3,0),.245,name+'-front.png'))
        views.append(render(camera,target,(1.3,-3,0),.245,name+'-threequarter.png'))
        for obj in parts[name]:
            obj.hide_render = True
    hand_records = []
    for suffix in ['l','r']:
        group_ids = {group.index for group in body.vertex_groups
                     if group.name.endswith('_'+suffix) and any(term in group.name for term in
                         ['hand','index','middle','ring','pinky','thumb'])}
        points = [body.matrix_world @ vertex.co for vertex in body.data.vertices
                  if sum(group.weight for group in vertex.groups if group.group in group_ids) > .5]
        hand_low, hand_high = [Vector(value) for value in bounds(points)]
        hand_center = (hand_low+hand_high)/2
        scale = max(hand_high-hand_low)*1.5
        hand_records.append({'side':suffix,'selected_vertices':len(points),
                             'weighted_hand_bounds':bounds(points)})
        views.append(render(camera,hand_center,(0,-3,1),scale,'hand-'+suffix+'-front.png'))
        views.append(render(camera,hand_center,(0,3,1),scale,'hand-'+suffix+'-back.png'))
    report = {'scene_brief':'Fann source review of cached head, eyes, hands, and hair in neutral studio close-ups',
              'source_license':'CC0 1.0 Universal', 'source_url':'https://quaternius.com/packs/universalbasecharacters.html',
              'source_assets':[source_record(BODY)]+[source_record(HAIR/(name+'.gltf')) for name in parts],
              'source_body_bounds':[[float(value) for value in low],[float(value) for value in high]],
              'normalization_scale':factor,
              'hand_regions':hand_records,
              'imported_meshes':[{'name':obj.name,'vertices':len(obj.data.vertices),
                                  'polygons':len(obj.data.polygons),'uv_layers':len(obj.data.uv_layers),
                                  'shape_keys':list(obj.data.shape_keys.key_blocks.keys()) if obj.data.shape_keys else [],
                                  'materials':[material.name for material in obj.data.materials]}
                                 for obj in all_imports if obj.type=='MESH'],
              'rendered_views':views,
              'source_files_modified':False, 'fann_deployed':False,
              'render_engine':'Cycles CPU, 12 samples, established Fann review lights'}
    (HERE/'library-review-report.json').write_text(json.dumps(report,indent=2),encoding='utf-8')
    bpy.ops.wm.save_as_mainfile(filepath=str(HERE/'quaternius-parts-review.blend'))
    print('QUATERNIUS_PARTS_REVIEW_COMPLETE',json.dumps({'views':len(views),'output':str(HERE)}),flush=True)


if __name__ == '__main__':
    main()
