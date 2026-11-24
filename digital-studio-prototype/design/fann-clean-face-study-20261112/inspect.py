from pathlib import Path
import bpy,json
H=Path(__file__).resolve().parent
bpy.ops.wm.open_mainfile(filepath=str(H.parent/'fann-clean-character/candidate-v3/Fann-clean-assembled.blend'))
out=[]
for o in bpy.data.objects:
 if o.type=='MESH':
  out.append({'name':o.name,'vertices':len(o.data.vertices),'uv':[u.name for u in o.data.uv_layers], 'materials':[{'name':m.name,'nodes':[(n.name,n.type,n.image.name if n.type=='TEX_IMAGE' and n.image else '') for n in m.node_tree.nodes] if m and m.use_nodes else []} for m in o.data.materials if m]})
elif_not_used=None
for o in bpy.data.objects:
 if o.type=='ARMATURE':
  for b in o.data.bones:
   if any(s in b.name.lower() for s in ['head','neck']):out.append({'rig':o.name,'bone':b.name,'head':list(o.matrix_world@b.head_local),'tail':list(o.matrix_world@b.tail_local)})
(H/'inspection.json').write_text(json.dumps(out,indent=2),encoding='utf8')
print('FACE_INSPECTION',json.dumps(out),flush=True)
