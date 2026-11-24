"""Fit the official CC0 hair and skin to Fann's untouched clean body."""
import json
import hashlib
from pathlib import Path
import sys

import bpy
import numpy as np


HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
from generate_clean_base import load_mpfb

SOURCE = HERE / 'clean-base-v1/Fann-clean-base.blend'
OUTPUT = HERE / 'clean-pbr-v1'


def body_coordinates_digest(body):
    digest = hashlib.sha256()
    points = np.empty(len(body.data.vertices) * 3, dtype=np.float32)
    body.data.vertices.foreach_get('co', points)
    digest.update(points.tobytes())
    for key in body.data.shape_keys.key_blocks:
        key.data.foreach_get('co', points)
        digest.update(key.name.encode('utf-8'))
        digest.update(points.tobytes())
        digest.update(np.float32(key.value).tobytes())
    return digest.hexdigest()


def skin_material(body):
    """Use the official UV texture through a portable Principled material."""
    texture_path = HERE / 'select-assets/skins/young_asian_female/young_lightskinned_female_diffuse3.png'
    material = bpy.data.materials.new('Fann_Skin_PBR_CC0')
    material.use_nodes = True
    material.diffuse_color = (.6, .39, .29, 1)
    shader = material.node_tree.nodes.get('Principled BSDF')
    shader.inputs['Roughness'].default_value = .52
    shader.inputs['IOR'].default_value = 1.4
    shader.inputs['Subsurface Weight'].default_value = .065
    shader.inputs['Subsurface Radius'].default_value = (1.0, .45, .2)
    texture = material.node_tree.nodes.new('ShaderNodeTexImage')
    texture.name = 'Official CC0 young Asian female diffuse'
    texture.image = bpy.data.images.load(str(texture_path), check_existing=True)
    material.node_tree.links.new(texture.outputs['Color'], shader.inputs['Base Color'])
    material['asset_license'] = 'CC0-1.0'
    material['asset_source'] = str(texture_path)
    body.data.materials.clear()
    body.data.materials.append(material)


def main():
    OUTPUT.mkdir(parents=True, exist_ok=True)
    module = load_mpfb()
    human_service = module.MPFB_CONTEXTUAL_INFORMATION['SERVICES']['HumanService']
    bpy.ops.wm.open_mainfile(filepath=str(SOURCE))
    body = bpy.data.objects['Fann_Clean_Body']
    original_geometry_digest = body_coordinates_digest(body)
    rig = bpy.data.objects['Fann_Clean_Mixamo_Rig']
    rig.data.pose_position = 'REST'
    skin_material(body)
    added = []
    for name, asset_type, relative in [
        ('Fann_Clean_Hair', 'Hair', 'hair/ponytail01/ponytail01.mhclo'),
        ('Fann_Clean_Eyebrows', 'Eyebrows', 'eyebrows/eyebrow004/eyebrow004.mhclo'),
        ('Fann_Clean_Eyelashes', 'Eyelashes', 'eyelashes/eyelashes02/eyelashes02.mhclo'),
    ]:
        path = HERE / 'select-assets' / relative
        if not path.exists():
            continue
        obj = human_service.add_mhclo_asset(str(path), body, asset_type=asset_type,
                                          subdiv_levels=0, material_type='GAMEENGINE')
        obj.name = name
        obj['asset_source'] = str(path)
        obj['asset_license'] = 'CC0-1.0'
        for polygon in obj.data.polygons:
            polygon.use_smooth = True
        added.append({'object': name, 'source': str(path), 'vertices': len(obj.data.vertices),
                      'faces': len(obj.data.polygons), 'materials': [m.name for m in obj.data.materials]})
    for image in bpy.data.images:
        if image.source == 'FILE' and image.size[0] > 0:
            image.pack()
    final_geometry_digest = body_coordinates_digest(body)
    if original_geometry_digest != final_geometry_digest:
        raise RuntimeError('Asset fitting changed the base body coordinates or morphs')
    report = {'source': str(SOURCE), 'body_unchanged': True,
              'body_and_shape_keys_sha256': final_geometry_digest, 'rig_bones': len(rig.data.bones),
              'added': added, 'source_license': 'CC0-1.0', 'skin': 'official young_asian_female diffuse',
              'full_body_preview': 'deferred until clothing is fitted'}
    bpy.ops.wm.save_as_mainfile(filepath=str(OUTPUT / 'Fann-clean-pbr.blend'))
    (OUTPUT / 'generation-report.json').write_text(json.dumps(report, indent=2), encoding='utf-8')
    print('FANN_CLEAN_PBR_CREATED', json.dumps(report), flush=True)


if __name__ == '__main__':
    main()
