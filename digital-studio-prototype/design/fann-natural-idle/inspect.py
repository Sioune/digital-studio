import bpy
from pathlib import Path
s=Path(r'C:\Users\赵元章\Documents\ChatGPT\数智化工作室\digital-studio-prototype\design\fann-walk-quaternius\source\Universal Animation Library[Standard]\Unreal-Godot\UAL1_Standard.glb')
bpy.ops.import_scene.gltf(filepath=str(s))
for name in ['Idle_Loop','Idle_Talking_Loop','Interact']:
 a=bpy.data.actions[name];print('ACTION',name,a.frame_range[:],a.slots[0].identifier)
