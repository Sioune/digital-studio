"""Fit a complete sourced hairstyle to an isolated editable Fann candidate."""
from pathlib import Path
import sys,json,shutil
import bpy

HERE=Path(__file__).resolve().parent
BASE=HERE.parent/'fann-clean-base-research'
sys.path.insert(0,str(BASE))
from generate_clean_base import load_mpfb

module=load_mpfb();service=module.MPFB_CONTEXTUAL_INFORMATION['SERVICES']['HumanService']
asset=next((HERE/'assets/hair/elvs_lara_hair').glob('*.mhclo'))
diffuse_only='--diffuse-only' in sys.argv
if diffuse_only:
 target_dir=HERE/'diffuse-only-fit';target_dir.mkdir(exist_ok=True)
 for name in ['elvs_lara_hair.mhclo','elvs_laracroft_hair1a.obj','larahairtexture1.png']:
  shutil.copy2(asset.parent/name,target_dir/name)
 material=(asset.parent/'elvs_laracroft_hair1a.mhmat').read_text()
 material='\n'.join(line for line in material.splitlines() if not line.startswith('normalmap'))
 material=material.replace('shaderConfig normal True','shaderConfig normal False')
 (target_dir/'elvs_laracroft_hair1a.mhmat').write_text(material)
 asset=target_dir/asset.name
bpy.ops.wm.open_mainfile(filepath=str(BASE/'clean-pbr-v3/Fann-clean-pbr-v3.blend'))
body=bpy.data.objects['Fann_Clean_Body']
hair=service.add_mhclo_asset(str(asset),body,asset_type='Hair',subdiv_levels=0,material_type='GAMEENGINE')
if hair is None:raise RuntimeError('Hair fitting returned no object')
hair.name='Fann_Elvaerwyn_Lara_Hair_Trial'
for face in hair.data.polygons:face.use_smooth=True
for image in bpy.data.images:
 if image.source=='FILE' and image.size[0]>0:image.pack()
standalone=HERE/'hair-fitted.blend'
bpy.data.libraries.write(str(standalone),{hair},fake_user=True)

bpy.ops.wm.open_mainfile(filepath=str(HERE.parent/'fann-clean-face-study-20261112/Fann-clean-face-trial.blend'))
rig=bpy.data.objects['Fann_Clean_Mixamo_Rig'];rig.data.pose_position='REST';bpy.context.view_layer.update()
hidden=[]
for obj in bpy.data.objects:
 if obj.type=='MESH' and any(term in obj.name for term in ['Hair','Fringe','Side_Part']):
  hidden.append(obj.name);obj.hide_render=True;obj.hide_viewport=True
with bpy.data.libraries.load(str(standalone),link=False) as (source,target):target.objects=['Fann_Elvaerwyn_Lara_Hair_Trial']
hair=target.objects[0];bpy.context.scene.collection.objects.link(hair)
matrix=hair.matrix_world.copy();hair.parent=rig;hair.matrix_parent_inverse=rig.matrix_world.inverted();hair.matrix_world=matrix
for mod in list(hair.modifiers):
 if mod.type=='ARMATURE':hair.modifiers.remove(mod)
hair.vertex_groups.clear();group=hair.vertex_groups.new(name='mixamorig:Head');group.add(list(range(len(hair.data.vertices))),1.,'REPLACE')
mod=hair.modifiers.new('Fann head binding','ARMATURE');mod.object=rig
for image in bpy.data.images:
 if image.source=='FILE' and image.size[0]>0:image.pack()
rig.data.pose_position='POSE';bpy.context.preferences.filepaths.save_version=0
output=HERE/'Fann-complete-hair-trial.blend';bpy.ops.wm.save_as_mainfile(filepath=str(output))
report={'source_asset':str(asset),'diffuse_only':diffuse_only,'author':'Elvaerwyn','source_page':'https://static.makehumancommunity.org/assets/assetpacks/hair02.html','license':'CC-BY; see original MHCLO header','vertices':len(hair.data.vertices),'faces':len(hair.data.polygons),'hidden_previous_hair':hidden,'output':str(output),'status':'isolated complete-hair trial; not installed in studio'}
(HERE/'fit-report.json').write_text(json.dumps(report,indent=2),encoding='utf8')
print('FANN_COMPLETE_HAIR_TRIAL_READY',report['vertices'],report['faces'],flush=True)
