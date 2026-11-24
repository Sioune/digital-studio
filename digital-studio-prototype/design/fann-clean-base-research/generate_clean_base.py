"""Create the independent Fann body from MPFB's CC0 mesh and macro targets."""
import json
import importlib
from pathlib import Path
import sys

import addon_utils
import bpy
import numpy as np
from mathutils import Vector


HERE = Path(__file__).resolve().parent
REPOSITORY = HERE / 'extension-repo'
OUTPUT = HERE / 'clean-base-v1'


def load_mpfb():
    preferences = bpy.context.preferences
    repository = preferences.extensions.repos.new(name='Fann Local', module='fann_local',
                                                 custom_directory=str(REPOSITORY))
    repository.use_custom_directory = True
    repository.use_remote_url = False
    package = 'bl_ext.fann_local.mpfb'
    addon_utils.extensions_refresh(addon_modules_pending=[package])
    preference_class = importlib.import_module(package + '._preferences').MpfbPreferences
    bpy.utils.register_class(preference_class)
    addon_entry = preferences.addons.new()
    addon_entry.module = package
    addon_entry.preferences.mpfb_user_data = str(HERE / 'mpfb-user-data')
    module = addon_utils.enable(package, default_set=True)
    if module is None:
        raise RuntimeError('MPFB could not be enabled in the temporary Blender session')
    return module


def main():
    OUTPUT.mkdir(parents=True, exist_ok=True)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    module = load_mpfb()
    services = module.MPFB_CONTEXTUAL_INFORMATION['SERVICES']
    HumanService = services['HumanService']
    TargetService = services['TargetService']
    macro = TargetService.get_default_macro_info_dict()
    macro.update(gender=0.0, age=0.5, muscle=0.4, weight=0.38, proportions=0.5,
                 height=0.53, cupsize=0.45, firmness=0.65)
    macro['race'] = {'asian': 1.0, 'african': 0.0, 'caucasian': 0.0}
    human = HumanService.create_human(mask_helpers=True, detailed_helpers=True,
        extra_vertex_groups=True, feet_on_ground=True, scale=0.1, macro_detail_dict=macro)
    human.name = 'Fann_Clean_Body'
    human.data.name = 'Fann_Clean_Body_Mesh'
    original_id = human.data.attributes.new('mpfb_source_vertex_id', 'INT', 'POINT')
    original_id.data.foreach_set('value', np.arange(len(human.data.vertices), dtype=np.int32))
    human['asset_source'] = 'MakeHuman Community MPFB 2.0.18 bundled base.obj and macro targets'
    human['asset_license'] = 'CC0-1.0'
    rig = HumanService.add_builtin_rig(human, 'mixamo', import_weights=True)
    rig.name = 'Fann_Clean_Mixamo_Rig'
    rig.data.pose_position = 'REST'
    eyes_file = HERE / 'select-assets/eyes/high-poly/high-poly.mhclo'
    eyes = HumanService.add_mhclo_asset(str(eyes_file), human, asset_type='Eyes',
                                      subdiv_levels=0, material_type='GAMEENGINE')
    if eyes is None:
        raise RuntimeError('The official fitted eye asset was not created')
    eyes.name = 'Fann_Clean_Eyes'
    skin = bpy.data.materials.new('Fann_Clean_Clay')
    skin.diffuse_color = (.56, .46, .39, 1)
    human.data.materials.clear()
    human.data.materials.append(skin)
    points = np.empty((len(human.data.vertices), 3), dtype=np.float32)
    human.data.vertices.foreach_get('co', points.ravel())
    report = {'addon_version': list(module.VERSION), 'macro': macro,
              'source_license': 'CC0-1.0', 'vertices': len(human.data.vertices),
              'polygons': len(human.data.polygons), 'uv_layers': list(human.data.uv_layers.keys()),
              'vertex_groups': list(human.vertex_groups.keys()), 'bones': len(rig.data.bones),
              'bone_names': list(rig.data.bones.keys()), 'eyes_vertices': len(eyes.data.vertices),
              'eyes_faces': len(eyes.data.polygons),
              'rest_bounds': [points.min(axis=0).tolist(), points.max(axis=0).tolist()],
              'body_object': human.name, 'eyes_object': eyes.name,
              'source_ids_attribute': original_id.name,
              'full_body_preview': 'deferred until clothing is fitted'}
    bpy.ops.wm.save_as_mainfile(filepath=str(OUTPUT / 'Fann-clean-base.blend'))
    (OUTPUT / 'generation-report.json').write_text(json.dumps(report, indent=2), encoding='utf-8')
    print('FANN_CLEAN_BASE_CREATED', json.dumps({'vertices': report['vertices'],
          'polygons': report['polygons'], 'bones': report['bones']}), flush=True)


if __name__ == '__main__':
    main()
