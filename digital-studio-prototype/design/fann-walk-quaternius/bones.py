import bpy
p=[r'C:\Users\赵元章\Downloads\futuristic female 3d model.glb',r'C:\Users\赵元章\Documents\ChatGPT\数智化工作室\digital-studio-prototype\design\fann-walk-quaternius\source\Universal Animation Library[Standard]\Unreal-Godot\UAL1_Standard.glb']
for file in p:
 bpy.ops.wm.read_factory_settings(use_empty=True);bpy.ops.import_scene.gltf(filepath=file); rig=next(o for o in bpy.data.objects if o.type=='ARMATURE');print('FILE',file)
 for b in rig.data.bones:
  if any(x in b.name.lower() for x in ['hip','pelvis','spine','leg','thigh','calf','foot','ball','toe','arm','hand']): print(b.name, 'head',tuple(round(x,3) for x in b.head_local),'tail',tuple(round(x,3) for x in b.tail_local))
