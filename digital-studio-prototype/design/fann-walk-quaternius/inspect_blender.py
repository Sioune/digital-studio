import bpy
from pathlib import Path
base=Path(r'C:\Users\赵元章\Documents\ChatGPT\数智化工作室\digital-studio-prototype\design\fann-walk-quaternius\source\Universal Animation Library[Standard]')
bpy.ops.wm.read_factory_settings(use_empty=True);bpy.ops.import_scene.gltf(filepath=str(base/'Unreal-Godot'/'UAL1_Standard.glb'))
for o in bpy.data.objects:
 if o.type=='ARMATURE':
  print('RIG',o.name,'matrix',o.matrix_world[:]);print('BONES',[(b.name,b.parent.name if b.parent else None) for b in o.data.bones])
for a in bpy.data.actions:print('ACTION',a.name,tuple(a.frame_range))
