"""Keep complete sourced side locks; no plane cuts through frontal hair."""
from pathlib import Path
import bpy,bmesh,json

HERE=Path(__file__).resolve().parent
source=HERE/'assets/hair/elvs_lara_hair/elvs_laracroft_hair1a.obj'
vertices=[];faces=[]
for line in source.read_text().splitlines():
 if line.startswith('v '):vertices.append([float(v) for v in line.split()[1:4]])
 elif line.startswith('f '):faces.append([int(v.split('/')[0])-1 for v in line.split()[1:]])
parent=list(range(len(vertices)))
def root(i):
 while parent[i]!=i:parent[i]=parent[parent[i]];i=parent[i]
 return i
for face in faces:
 first=root(face[0])
 for v in face[1:]:parent[root(v)]=first
groups={}
for i in range(len(vertices)):groups.setdefault(root(i),[]).append(i)
keep=set();selected=[]
for group in groups.values():
 low=min(vertices[i][1] for i in group);high=max(vertices[i][1] for i in group);front=max(vertices[i][2] for i in group)
 if len(group)<1000 and low<6.4 and high>6.5 and front>.45:
  keep.update(group);selected.append({'count':len(group),'min_y':low,'max_y':high,'front':front})
assert len(selected)==3 and len(keep)==135
bpy.ops.wm.open_mainfile(filepath=str(HERE/'Fann-complete-hair-trial.blend'))
hair=bpy.data.objects['Fann_Elvaerwyn_Lara_Hair_Trial'];assert len(hair.data.vertices)==len(vertices)
bm=bmesh.new();bm.from_mesh(hair.data);bm.verts.ensure_lookup_table()
bmesh.ops.delete(bm,geom=[v for v in bm.verts if v.index not in keep],context='VERTS');bm.to_mesh(hair.data);bm.free();hair.data.update()
hair.name='Fann_Elvaerwyn_Complete_Side_Locks'
for name in ['Fann_Clean_Hair','Fann_Hair_Cyan_Clip']:
 obj=bpy.data.objects[name];obj.hide_render=False;obj.hide_viewport=False

for material in hair.data.materials:
 if not material or not material.use_nodes:continue
 nodes=material.node_tree.nodes;links=material.node_tree.links;bsdf=next(n for n in nodes if n.type=='BSDF_PRINCIPLED')
 bsdf.inputs['Roughness'].default_value=.62;bsdf.inputs['Specular IOR Level'].default_value=.25
 # Keep original texture and alpha, tone only the new locks toward the ponytail.
 socket=bsdf.inputs['Base Color'];old=socket.links[0].from_socket if socket.is_linked else None
 if old:
  multiply=nodes.new('ShaderNodeMixRGB');multiply.blend_type='MULTIPLY';multiply.inputs[0].default_value=1.;multiply.inputs[2].default_value=(.45,.35,.28,1.)
  links.new(old,multiply.inputs[1]);links.new(multiply.outputs[0],socket)
 normal=nodes.new('ShaderNodeTexImage');normal.image=bpy.data.images.load(str(HERE/'assets/hair/elvs_lara_hair/normals2.png'),check_existing=True);normal.image.colorspace_settings.name='Non-Color'
 node=nodes.new('ShaderNodeNormalMap');node.inputs['Strength'].default_value=.35;links.new(normal.outputs['Color'],node.inputs['Color']);links.new(node.outputs['Normal'],bsdf.inputs['Normal'])
for image in bpy.data.images:
 if image.source=='FILE' and image.size[0]>0:image.pack()
output=HERE/'Fann-side-locks-trial.blend';bpy.ops.wm.save_as_mainfile(filepath=str(output))
(HERE/'side-locks-report.json').write_text(json.dumps({'selected_complete_components':selected,'vertices':len(hair.data.vertices),'faces':len(hair.data.polygons),'retained_ponytail':'Fann_Clean_Hair','removed_frontal_cut':True,'source':str(source),'author':'Elvaerwyn','license':'CC-BY','status':'isolated test, not installed'},indent=2),encoding='utf8')
print('FANN_SIDE_LOCKS_READY',len(hair.data.vertices),len(hair.data.polygons),flush=True)
