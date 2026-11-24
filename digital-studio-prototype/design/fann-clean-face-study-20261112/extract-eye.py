from pathlib import Path
import bpy
H=Path(__file__).resolve().parent
bpy.ops.wm.open_mainfile(filepath=str(H/'Fann-clean-face-trial.blend'))
o=bpy.data.objects['Fann_Clean_Eyes'];m=o.data.materials[0]
image=next(n.image for n in m.node_tree.nodes if n.type=='TEX_IMAGE' and n.image)
image.filepath_raw=str(H/'eye-original.png');image.file_format='PNG';image.save()
print('EYE',image.name,list(image.size),flush=True)
