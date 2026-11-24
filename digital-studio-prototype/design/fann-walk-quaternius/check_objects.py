import bpy
from pathlib import Path
p=Path(__file__).resolve().parent/'Fann-quaternius-test.glb';bpy.ops.wm.read_factory_settings(use_empty=True);bpy.ops.import_scene.gltf(filepath=str(p));print('OBJECTS',[(x.name,x.type,len(x.data.vertices) if x.type=='MESH' else None,[(m.name,m.type) for m in x.modifiers]) for x in bpy.data.objects])
