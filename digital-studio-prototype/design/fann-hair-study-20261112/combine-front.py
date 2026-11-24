"""Isolated experiment combining the existing ponytail with a sourced front-hair section."""
from pathlib import Path
import bpy,bmesh,json

HERE=Path(__file__).resolve().parent
MODEL=HERE.parent/'fann-clean-face-study-20261112/Fann-clean-face-trial.blend'
HAIR=HERE.parent/'fann-clean-base-research/clean-pbr-v3/bob-comparison/Fann-side-part-comparison.blend'
bpy.ops.wm.open_mainfile(filepath=str(MODEL))
rig=bpy.data.objects['Fann_Clean_Mixamo_Rig']
rig.data.pose_position='REST';bpy.context.view_layer.update()
for obj in bpy.data.objects:
 if obj.type=='MESH' and ('Fringe' in obj.name or 'Side_Part' in obj.name):obj.hide_render=True;obj.hide_viewport=True
with bpy.data.libraries.load(str(HAIR),link=False) as (source,target):
 target.objects=['Fann_Side_Part_Bob_Comparison']
hair=target.objects[0];assert hair and hair.type=='MESH'
bpy.context.scene.collection.objects.link(hair)
matrix=hair.matrix_world.copy()
hair.parent=rig;hair.matrix_parent_inverse=rig.matrix_world.inverted();hair.matrix_world=matrix
for mod in list(hair.modifiers):
 if mod.type=='ARMATURE':hair.modifiers.remove(mod)
hair.vertex_groups.clear();group=hair.vertex_groups.new(name='mixamorig:Head');group.add(list(range(len(hair.data.vertices))),1.0,'REPLACE')
mod=hair.modifiers.new('Fann head binding','ARMATURE');mod.object=rig
# Keep only the upper frontal portion, avoiding the original bob's eye-covering
# length. This is a deliberately disposable trial, not an approved asset.
bm=bmesh.new();bm.from_mesh(hair.data)
remove=[v for v in bm.verts if (hair.matrix_world@v.co).z<1.438 or (hair.matrix_world@v.co).y>-.04]
bmesh.ops.delete(bm,geom=remove,context='VERTS');bm.to_mesh(hair.data);bm.free();hair.data.update()
hair.name='Fann_Sourced_Front_Hair_Trial'
for image in bpy.data.images:
 if image.source=='FILE' and image.size[0]>0:
  try:image.pack()
  except RuntimeError:pass
rig.data.pose_position='POSE'
output=HERE/'Fann-hair-combination-trial.blend';bpy.ops.wm.save_as_mainfile(filepath=str(output))
(HERE/'report.json').write_text(json.dumps({'input':str(MODEL),'front_hair_source':str(HAIR),'front_hair_vertices':len(hair.data.vertices),'status':'isolated visual experiment','license':'MakeHuman official assets CC0'},indent=2),encoding='utf8')
print('HAIR_TRIAL_SAVED',len(hair.data.vertices),flush=True)
