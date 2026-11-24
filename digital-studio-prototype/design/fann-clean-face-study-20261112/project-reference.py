"""Bake a reference-face color trial onto the editable clean character copy."""
from pathlib import Path
import bpy, math, json
import numpy as np
from mathutils import Vector

HERE=Path(__file__).resolve().parent
bpy.ops.wm.open_mainfile(filepath=str(HERE.parent/'fann-clean-character/candidate-v3/Fann-clean-assembled.blend'))
rig=bpy.data.objects['Fann_Clean_Mixamo_Rig']; body=bpy.data.objects['Fann_Clean_Body']
rig.data.pose_position='POSE'
rig.animation_data.action=bpy.data.actions['Fann_Tech_Idle']
if rig.animation_data.action.slots: rig.animation_data.action_slot=rig.animation_data.action.slots[0]
bpy.context.scene.frame_set(0); bpy.context.view_layer.update()
uv=body.data.uv_layers.active
ref_uv=body.data.uv_layers.new(name='ReferenceFaceTrial')
mask=body.data.attributes.new('ReferenceFaceMaskTrial','FLOAT','POINT')
mat=body.data.materials[0]; nodes=mat.node_tree.nodes
bsdf=next(n for n in nodes if n.type=='BSDF_PRINCIPLED')
base=bsdf.inputs['Base Color'].links[0].from_node.image
reference=bpy.data.images.load(str(HERE.parent/'fann-reference-prep/Fann-reference-alpha-clean.png'),check_existing=True)
def smooth(a,b,x):
 t=max(0,min(1,(x-a)/(b-a)));return t*t*(3-2*t)
def refz(z):
 anchors=[(1.30,230),(1.355,193),(1.418,141),(1.46,110)]
 for (z0,p0),(z1,p1) in zip(anchors,anchors[1:]):
  if z<=z1:return p0+(z-z0)/(z1-z0)*(p1-p0)
 return anchors[-1][1]+(z-anchors[-1][0])/.001*(-1)
evaluated=body.evaluated_get(bpy.context.evaluated_depsgraph_get());posed=evaluated.to_mesh()
assert len(posed.vertices)==len(body.data.vertices), 'pose changed vertex topology'
positions=[evaluated.matrix_world@v.co for v in posed.vertices]
normal_matrix=evaluated.matrix_world.to_3x3().inverted().transposed()
count=0
for vertex,p,pv in zip(body.data.vertices,positions,posed.vertices):
 n=(normal_matrix@pv.normal).normalized()
 r=math.sqrt((p.x/.052)**2+((p.z-1.385)/.078)**2)
 region=1-smooth(.75,1.0,r)
 front=smooth(.25,.75,-n.y)
 # Eye geometry and brows are separate objects; keep the native eye sockets
 # and transition to the reference around them rather than drawing double eyes.
 eye=min(math.sqrt(((p.x-s*.029)/.020)**2+((p.z-1.418)/.016)**2) for s in [-1,1])
 eye_keep=smooth(.75,1.35,eye)
 # The source eyebrow shadow sits above the eyes; leave the clean model's
 # existing brow and forehead untouched to avoid projecting a second brow.
 forehead_keep=1-smooth(1.426,1.437,p.z)
 amount=.72*region*front*eye_keep*forehead_keep
 mask.data[vertex.index].value=amount
 if amount>.01:count+=1
for loop in body.data.loops:
 p=positions[loop.vertex_index];ref_uv.data[loop.index].uv=((520+p.x/.0011)/1024,1-refz(p.z)/1536)
evaluated.to_mesh_clear()
rig.data.pose_position='REST'; bpy.context.view_layer.update()
body.data.uv_layers.active=uv;uv.active_render=True
candidate=bpy.data.materials.new('Fann clean face projection trial');candidate.use_nodes=True
n=candidate.node_tree.nodes;l=candidate.node_tree.links;n.clear()
out=n.new('ShaderNodeOutputMaterial');emit=n.new('ShaderNodeEmission');l.new(emit.outputs[0],out.inputs['Surface'])
old=n.new('ShaderNodeTexImage');old.image=base;uvnode=n.new('ShaderNodeUVMap');uvnode.uv_map=uv.name;l.new(uvnode.outputs[0],old.inputs['Vector'])
new=n.new('ShaderNodeTexImage');new.image=reference;new.extension='CLIP';newuv=n.new('ShaderNodeUVMap');newuv.uv_map=ref_uv.name;l.new(newuv.outputs[0],new.inputs['Vector'])
attribute=n.new('ShaderNodeAttribute');attribute.attribute_name=mask.name
mix=n.new('ShaderNodeMixRGB');l.new(attribute.outputs['Fac'],mix.inputs[0]);l.new(old.outputs['Color'],mix.inputs[1]);l.new(new.outputs['Color'],mix.inputs[2]);l.new(mix.outputs[0],emit.inputs['Color'])
img=bpy.data.images.new('Fann_clean_face_reference_trial',width=2048,height=2048,alpha=False)
texture=n.new('ShaderNodeTexImage');texture.image=img;n.active=texture;texture.select=True
body.data.materials[0]=candidate
bpy.context.view_layer.objects.active=body;bpy.ops.object.select_all(action='DESELECT');body.select_set(True)
scene=bpy.context.scene;scene.render.engine='CYCLES';scene.cycles.device='CPU';scene.cycles.samples=1;scene.render.bake.margin=12
print('BAKE_START',count,flush=True);bpy.ops.object.bake(type='EMIT')
img.filepath_raw=str(HERE/'face-color-trial.png');img.file_format='PNG';img.save();img.pack()
body.data.materials[0]=mat
base_node=bsdf.inputs['Base Color'].links[0].from_node;base_node.image=img
# Reduce the unusually red irises, preserving the original sclera and detail.
eyes=bpy.data.objects['Fann_Clean_Eyes'];eye_mat=eyes.data.materials[0]
eye_bsdf=next(q for q in eye_mat.node_tree.nodes if q.type=='BSDF_PRINCIPLED')
eye_color_node=eye_bsdf.inputs['Base Color'].links[0].from_node;eye_old=eye_color_node.image
w,h=eye_old.size; pix=np.empty(w*h*4,dtype=np.float32);eye_old.pixels.foreach_get(pix);pix=pix.reshape(h,w,4)
yy,xx=np.ogrid[:h,:w];weight=np.zeros((h,w),dtype=np.float32)
for cx,cy in [(720,722),(300,296)]:
 distance=np.sqrt(((xx-cx)/(w/1024))**2+((yy-cy)/(h/1024))**2)
 t=np.clip((120-distance)/18,0,1);weight=np.maximum(weight,t*t*(3-2*t))
for channel,factor in enumerate((.78,.90,.98)):
 pix[:,:,channel]*=1-weight*(1-factor)
eye_new=bpy.data.images.new('Fann_iris_trial',width=w,height=h,alpha=True)
eye_new.pixels.foreach_set(pix.ravel());eye_new.filepath_raw=str(HERE/'eye-color-trial.png');eye_new.file_format='PNG';eye_new.save();eye_new.pack();eye_color_node.image=eye_new
rig.data.pose_position='POSE'
bpy.ops.wm.save_as_mainfile(filepath=str(HERE/'Fann-clean-face-trial.blend'))
(HERE/'report.json').write_text(json.dumps({'source':'candidate-v3/Fann-clean-assembled.blend','face_vertices':count,'texture':'face-color-trial.png','status':'isolated experiment'},indent=2),encoding='utf8')
print('BAKE_COMPLETE',flush=True)
