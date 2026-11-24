"""Shape Fann's high gathered ponytail and side fringe on the clean v2 body."""

import argparse
import hashlib
import json
import math
from pathlib import Path
import sys

import bpy
from mathutils import Vector
from mathutils.bvhtree import BVHTree
import numpy as np


HERE = Path(__file__).resolve().parent
ROOT = HERE.parent.parent.parent
RESEARCH = ROOT / 'design/fann-clean-base-research'
SOURCE_OBJ = RESEARCH / 'select-assets/hair/ponytail01/ponytail01.obj'
TEXTURE = RESEARCH / 'select-assets/hair/ponytail01/ponytail01_diffuse.png'
HEAD_GROUP = 'mixamorig:Head'
sys.path.insert(0,str(RESEARCH))
from add_clean_pbr import body_coordinates_digest


def points_of(obj):
    return np.array([obj.matrix_world @ vertex.co for vertex in obj.data.vertices],dtype=np.float64)


def source_tail_ids():
    vertices = []
    faces = []
    for line in SOURCE_OBJ.read_text(encoding='utf-8').splitlines():
        fields = line.split()
        if fields and fields[0] == 'v':
            vertices.append([float(value) for value in fields[1:4]])
        elif fields and fields[0] == 'f':
            faces.append([int(value.split('/')[0])-1 for value in fields[1:]])
    points = np.array(vertices)
    adjacency = [set() for _ in vertices]
    for face in faces:
        for index in face:
            adjacency[index].update(face)
    unvisited = set(range(len(vertices)))
    tail = []
    components = []
    while unvisited:
        pending = [unvisited.pop()]
        component = []
        while pending:
            index = pending.pop()
            component.append(index)
            neighbours = adjacency[index] & unvisited
            pending.extend(neighbours)
            unvisited.difference_update(neighbours)
        selected = points[component,1].min() < 5.8
        if selected:
            tail.extend(component)
        components.append({'vertices':len(component),'tail':bool(selected)})
    return np.array(sorted(tail),dtype=np.int32),len(vertices),components


def smoothstep(value):
    fraction = np.clip(value,0,1)
    return fraction*fraction*(3-2*fraction)


def bind_head(obj,rig):
    obj.vertex_groups.clear()
    group = obj.vertex_groups.new(name=HEAD_GROUP)
    group.add(list(range(len(obj.data.vertices))),1,'REPLACE')
    for modifier in list(obj.modifiers):
        if modifier.type == 'ARMATURE':
            obj.modifiers.remove(modifier)
    matrix = obj.matrix_world.copy()
    obj.parent = rig
    obj.matrix_parent_inverse = rig.matrix_world.inverted()
    obj.matrix_world = matrix
    modifier = obj.modifiers.new('Fann Head binding','ARMATURE')
    modifier.object = rig
    obj['bind_vertex_group'] = HEAD_GROUP


def catmull_rom(controls,samples):
    values = np.array(controls,dtype=np.float64)
    padded = np.vstack((values[0],values,values[-1]))
    times = np.linspace(0,len(values)-1,samples)
    output = []
    for time in times:
        segment = min(int(time),len(values)-2)
        fraction = time-segment
        a,b,c,d = padded[segment:segment+4]
        output.append(.5*((2*b)+(-a+c)*fraction+(2*a-5*b+4*c-d)*fraction**2
                           +(-a+3*b-3*c+d)*fraction**3))
    return np.array(output)


def hair_material():
    material = bpy.data.materials.new('Fann sculpted locks from official CC0 hair image')
    material.use_nodes = True
    shader = material.node_tree.nodes.get('Principled BSDF')
    shader.inputs['Roughness'].default_value = .7
    shader.inputs['IOR'].default_value = 1.45
    shader.inputs['Specular IOR Level'].default_value = .22
    texture = material.node_tree.nodes.new('ShaderNodeTexImage')
    texture.image = bpy.data.images.load(str(TEXTURE),check_existing=True)
    material.node_tree.links.new(texture.outputs['Color'],shader.inputs['Base Color'])
    material['asset_source'] = str(TEXTURE)
    material['asset_license'] = 'CC0-1.0'
    material['uv_patch'] = 'opaque dark strand patch x=236..332,y=150..406 in official 2048 atlas'
    return material


def loft(name,controls,widths,depths,material,rig,samples=64,section_count=12):
    path = catmull_rom(controls,samples)
    times = np.linspace(0,1,samples)
    width = np.interp(times,np.linspace(0,1,len(widths)),widths)
    depth = np.interp(times,np.linspace(0,1,len(depths)),depths)
    tangents = np.gradient(path,axis=0)
    tangents /= np.maximum(np.linalg.norm(tangents,axis=1,keepdims=True),1e-12)
    vertices = []
    previous_width = np.array([1.,0,0])
    for center,tangent,radius,thickness in zip(path,tangents,width,depth):
        side = previous_width-tangent*np.dot(previous_width,tangent)
        if np.linalg.norm(side)<1e-7:
            side = np.cross(tangent,[0,1,0])
        side /= np.linalg.norm(side)
        normal = np.cross(tangent,side)
        previous_width = side
        for index in range(section_count):
            theta = 2*math.pi*index/section_count
            ridge = 1+.045*math.cos(6*theta)
            vertices.append(center+side*math.cos(theta)*radius
                            +normal*math.sin(theta)*thickness*ridge)
    faces = []
    for row in range(samples-1):
        for column in range(section_count):
            next_column = (column+1)%section_count
            faces.append((row*section_count+column,row*section_count+next_column,
                          (row+1)*section_count+next_column,(row+1)*section_count+column))
    faces.extend([tuple(reversed(range(section_count))),
                  tuple((samples-1)*section_count+column for column in range(section_count))])
    mesh = bpy.data.meshes.new(name+' mesh')
    mesh.from_pydata(vertices,[],faces)
    mesh.update()
    obj = bpy.data.objects.new(name,mesh)
    bpy.context.scene.collection.objects.link(obj)
    uv = mesh.uv_layers.new(name='Official dark strand patch')
    for polygon in mesh.polygons:
        polygon.use_smooth = True
        for loop_index in polygon.loop_indices:
            vertex_index = mesh.loops[loop_index].vertex_index
            row,column = divmod(vertex_index,section_count)
            across = .5+.5*math.cos(2*math.pi*column/section_count)
            uv.data[loop_index].uv = ((236+96*across)/2048,1-(150+256*row/(samples-1))/2048)
    mesh.materials.append(material)
    obj['asset_source'] = 'Authored Fann reference-shaped swept lock using official CC0 ponytail texture'
    obj['asset_license'] = 'project-authored geometry with CC0-1.0 texture'
    bind_head(obj,rig)
    return obj


def rig_digest(rig):
    payload = [(bone.name,list(bone.head_local),list(bone.tail_local),
                [list(row) for row in bone.matrix_local]) for bone in rig.data.bones]
    return hashlib.sha256(json.dumps(payload).encode()).hexdigest()


def eye_visibility(hairs,eyes):
    vertices = []
    faces = []
    for obj in hairs:
        offset = len(vertices)
        vertices.extend([obj.matrix_world @ vertex.co for vertex in obj.data.vertices])
        faces.extend([[offset+index for index in poly.vertices] for poly in obj.data.polygons])
    bvh = BVHTree.FromPolygons(vertices,faces)
    points = points_of(eyes)
    result = []
    for sign in [-1,1]:
        selected = points[points[:,0]*sign>0]
        center = selected.mean(axis=0)
        rays = []
        for dx in [-.006,0,.006]:
            for dz in [-.005,0,.005]:
                hit = bvh.ray_cast(Vector((center[0]+dx,-1,center[2]+dz)),Vector((0,1,0)),2)[0]
                rays.append(hit is not None and hit.y < selected[:,1].min()-.002)
        result.append({'eye_side':sign,'center':center.tolist(),'front_hair_hits_of_nine':int(sum(rays))})
    return result


def write_hair_library(hairs,path):
    copies = []
    original_names = []
    for obj in hairs:
        name = obj.name
        original_names.append(name)
        obj.name = name+'__full_scene'
        copied = bpy.data.objects.new(name,obj.data.copy())
        copied.matrix_world = obj.matrix_world.copy()
        copied.vertex_groups.clear()
        group = copied.vertex_groups.new(name=HEAD_GROUP)
        group.add(list(range(len(copied.data.vertices))),1,'REPLACE')
        copied.modifiers.new('Fann target rig binding','ARMATURE')
        copied['bind_vertex_group'] = HEAD_GROUP
        copied['asset_source'] = obj.get('asset_source','')
        copied['asset_license'] = obj.get('asset_license','')
        copies.append(copied)
    bpy.data.libraries.write(str(path),set(copies),path_remap='RELATIVE_ALL',fake_user=True)
    for copied in copies:
        bpy.data.objects.remove(copied)
    for obj,name in zip(hairs,original_names):
        obj.name = name
    return original_names


def render_views(body,rig,output):
    scene = bpy.context.scene
    scene.render.engine = 'CYCLES'
    scene.cycles.device = 'CPU'
    scene.cycles.samples = 12
    scene.cycles.use_denoising = True
    scene.cycles.max_bounces = 3
    scene.render.resolution_x = 900
    scene.render.resolution_y = 900
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = 'PNG'
    scene.view_settings.view_transform = 'AgX'
    scene.world = bpy.data.worlds.new('Fann hair neutral inspection')
    scene.world.use_nodes = True
    scene.world.node_tree.nodes['Background'].inputs['Color'].default_value=(.05,.06,.07,1)
    scene.world.node_tree.nodes['Background'].inputs['Strength'].default_value=.3
    for location,energy in [((2,-3,3),55),((-2,-2,2),25)]:
        bpy.ops.object.light_add(type='AREA',location=location)
        light = bpy.context.object
        light.data.energy = energy
        light.data.shape = 'DISK'
        light.data.size = 3
        light.rotation_euler=(Vector((0,0,1.3))-light.location).to_track_quat('-Z','Y').to_euler()
    bpy.ops.object.camera_add()
    camera = bpy.context.object
    camera.data.type = 'ORTHO'
    camera.data.ortho_scale = .36
    scene.camera = camera
    target = rig.matrix_world @ rig.data.bones[HEAD_GROUP].head_local+Vector((0,-.025,.085))
    subdivision = body.modifiers.new('Temporary matched review subdivision','SUBSURF')
    subdivision.levels = 1
    subdivision.render_levels = 1
    rendered = []
    for name,direction in [('front',(0,-3,.01)),('threequarter',(1.6,-3,.02)),('back',(0,3,.02))]:
        camera.location = target+Vector(direction)
        camera.rotation_euler = (target-camera.location).to_track_quat('-Z','Y').to_euler()
        scene.render.filepath = str(output/('hair-'+name+'.png'))
        bpy.ops.render.render(write_still=True)
        rendered.append('hair-'+name+'.png')
    body.modifiers.remove(subdivision)
    return rendered


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--source',type=Path,default=RESEARCH/'clean-pbr-v2/Fann-clean-pbr-v2.blend')
    parser.add_argument('--output',type=Path,default=HERE)
    args = parser.parse_args(sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else [])
    source = args.source.resolve()
    output = args.output.resolve()
    output.mkdir(parents=True,exist_ok=True)
    bpy.ops.wm.open_mainfile(filepath=str(source))
    body = bpy.data.objects['Fann_Clean_Body']
    rig = bpy.data.objects['Fann_Clean_Mixamo_Rig']
    eyes = bpy.data.objects['Fann_Clean_Eyes']
    hair = bpy.data.objects['Fann_Clean_Hair']
    rig.data.pose_position='REST'
    before_body = body_coordinates_digest(body)
    before_rig = rig_digest(rig)
    before_materials = [material.name for material in body.data.materials]
    before_modifiers = [(modifier.name,modifier.type) for modifier in body.modifiers]
    original = points_of(hair)
    tail_ids,source_count,components = source_tail_ids()
    if len(original)!=source_count:
        raise ValueError('Fitted hair vertex order does not match the declared official source')
    scalp_ids = np.setdiff1d(np.arange(len(original)),tail_ids)
    top = float(original[scalp_ids,2].max())
    low = float(original[tail_ids,2].min())
    root = float(np.percentile(original[tail_ids,2],97))
    fraction = np.clip((root-original[tail_ids,2])/max(root-low,1e-8),0,1)
    moved = original.copy()
    # Keep the sourced scalp unchanged, gradually sweep the tail toward the
    # reference's side and broaden it only below the tie. Metres, world space.
    blend=smoothstep(fraction)
    tail_center=float(np.median(original[tail_ids,0]))
    moved[tail_ids,0] += -.005-.052*blend + (original[tail_ids,0]-tail_center)*.22*blend
    moved[tail_ids,1] += .003*np.sin(fraction*math.pi)
    moved[tail_ids,2] += .035-.055*blend
    inverse = hair.matrix_world.inverted()
    for index in tail_ids:
        hair.data.vertices[int(index)].co = inverse @ Vector(moved[index])
    hair.data.update()
    hair['asset_source'] = str(SOURCE_OBJ)
    hair['asset_license'] = 'CC0-1.0 derivative ponytail shape'
    bind_head(hair,rig)
    material = hair_material()
    eye_z = float(points_of(eyes)[:,2].mean())
    hairs = [hair]
    main_controls=[(.028,-.040,top-.018),(.022,-.082,top-.025),(.000,-.115,top-.049),
                   (-.025,-.131,eye_z+.058),(-.050,-.132,eye_z+.035),(-.060,-.120,eye_z+.012)]
    hairs.append(loft('Fann_Hair_Side_Part_Fringe',main_controls,
                      [.002,.006,.009,.008,.005,.0012],
                      [.0008,.0015,.002,.0018,.0014,.0006],material,rig))
    fine_controls=[(x-.002,y-.001,z+.001) for x,y,z in main_controls]
    hairs.append(loft('Fann_Hair_Fringe_Fine',fine_controls,
        [.0005,.001,.0013,.0012,.0008,.0004],
        [.0003,.0005,.0006,.0005,.0004,.0003],material,rig))
    clip = bpy.data.materials.new('Fann cyan hair clip')
    clip.use_nodes=True
    shader=clip.node_tree.nodes.get('Principled BSDF')
    shader.inputs['Base Color'].default_value=(.008,.22,.25,1)
    shader.inputs['Metallic'].default_value=.6
    shader.inputs['Roughness'].default_value=.25
    shader.inputs['Emission Color'].default_value=(0,.45,.7,1)
    shader.inputs['Emission Strength'].default_value=2
    scalp_faces=[list(poly.vertices) for poly in hair.data.polygons
                 if all(index in set(scalp_ids.tolist()) for index in poly.vertices)]
    scalp_bvh=BVHTree.FromPolygons([Vector(point) for point in points_of(hair)],scalp_faces)
    clip_controls=[]
    for x,z in [(-.048,eye_z+.069),(-.052,eye_z+.065),(-.055,eye_z+.059)]:
        hit=scalp_bvh.ray_cast(Vector((x,-1,z)),Vector((0,1,0)),2)[0]
        if hit is not None:
            clip_controls.append((hit.x,hit.y-.0015,hit.z))
    if len(clip_controls)==3:
        hairs.append(loft('Fann_Hair_Cyan_Clip',clip_controls,
            [.001,.0013,.0008],[.0007,.0008,.0006],clip,rig,samples=24,section_count=8))
    for image in bpy.data.images:
        if image.source=='FILE' and image.size[0]>0:
            image.pack()
    visibility=eye_visibility(hairs,eyes)
    rendered=render_views(body,rig,output)
    after_body=body_coordinates_digest(body)
    if before_body!=after_body or before_rig!=rig_digest(rig):
        raise RuntimeError('Hair editing changed body coordinates, morphs or bone rest data')
    if before_materials!=[material.name for material in body.data.materials] or before_modifiers!=[(m.name,m.type) for m in body.modifiers]:
        raise RuntimeError('Hair editing changed body material or modifier assignments')
    scalp_delta=float(np.max(np.abs(points_of(hair)[scalp_ids]-original[scalp_ids])))
    append_names=write_hair_library(hairs,output/'hair-only.blend')
    full=output/('Fann-clean-'+output.name+'.blend')
    bpy.context.preferences.filepaths.save_version=0
    bpy.ops.wm.save_as_mainfile(filepath=str(full))
    report={'source':str(source),'source_sha256':hashlib.sha256(source.read_bytes()).hexdigest(),
            'source_hair_obj':str(SOURCE_OBJ),'source_hair_sha256':hashlib.sha256(SOURCE_OBJ.read_bytes()).hexdigest(),
            'source_texture':str(TEXTURE),'source_hair_license':'CC0-1.0',
            'reference':str(ROOT/'design/Fann-三维建模参考-A姿-v1.png'),
            'tail_vertices':len(tail_ids),'scalp_vertices':len(scalp_ids),'scalp_maximum_coordinate_change':scalp_delta,
            'source_component_selection':'tail-only connected components with source MakeHuman Y minimum <5.8',
            'tail_root_vertical_lift':.035,
            'shape_choice':'research v3: side-swept, broadened and lengthened sourced ponytail; small forehead fringe',
            'body_and_shape_keys_unchanged':before_body==after_body,
            'body_and_shape_keys_sha256':after_body,'rig_rest_unchanged':before_rig==rig_digest(rig),
            'body_materials_modifiers_unchanged':True,
            'hair_bind_group':HEAD_GROUP,'all_hair_weights':1,'eye_visibility':visibility,
            'rendered':rendered,'review_only_body_subdivision':1,
            'geometry':[{'name':obj.name,'vertices':len(obj.data.vertices),
                         'triangles':sum(len(poly.vertices)-2 for poly in obj.data.polygons)} for obj in hairs],
            'merge_interface':{'hair_library':str(output/'hair-only.blend'),'append_objects':append_names,
                'replace_objects':['Fann_Clean_Hair'],'target_rig':'Fann_Clean_Mixamo_Rig',
                'binding':'append hair-only objects, preserve world coordinates, add Armature modifier targeting target rig; stored vertex group mixamorig:Head has weight 1',
                'body_and_rig_in_hair_only_library':False},
            'full_scene':str(full)}
    (output/'hair-report.json').write_text(json.dumps(report,indent=2),encoding='utf-8')
    print('FANN_HAIR_V1_READY',json.dumps({'output':str(full),'hair_objects':len(hairs),'eye_visibility':visibility}),flush=True)


if __name__=='__main__':
    main()
