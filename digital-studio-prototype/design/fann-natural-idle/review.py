import bpy,json,math
from pathlib import Path
P=Path(__file__).resolve().parent
bpy.ops.wm.open_mainfile(filepath=str(P/'Fann-natural-idle.blend'))
t=bpy.data.objects['Fann_Rig'];mesh=next(o for o in bpy.data.objects if o.type=='MESH')
s=bpy.context.scene
for tr in t.animation_data.nla_tracks:tr.mute=True
metrics={}
for action,end in [('Fann_Tech_Idle',60),('Fann_Talk',70)]:
 tr=next(tr for tr in t.animation_data.nla_tracks if tr.name==action)
 a=tr.strips[0].action;t.animation_data.action=a;t.animation_data.action_slot=a.slots[0];samples=[]
 for f in range(end+1):
  s.frame_set(f);bpy.context.view_layer.update(); dg=bpy.context.evaluated_depsgraph_get();eo=mesh.evaluated_get(dg);em=eo.to_mesh();z=min((eo.matrix_world@v.co).z for v in em.vertices);eo.to_mesh_clear()
  samples.append({'frame':f,'ground':z,'left':list(t.pose.bones['mixamorig:LeftToeBase'].head),'right':list(t.pose.bones['mixamorig:RightToeBase'].head),'leftHand':list(t.pose.bones['mixamorig:LeftHand'].head),'rightHand':list(t.pose.bones['mixamorig:RightHand'].head)})
  if f%5==0:
   s.render.filepath=str(P/f'{action}-seq-{f:02d}.png');bpy.ops.render.render(write_still=True)
 metrics[action]=samples;t.animation_data.action=None
(P/'measure.json').write_text(json.dumps(metrics,indent=2),encoding='utf8')
for name,ss in metrics.items():
 print(name,'min/max ground',min(a['ground'] for a in ss),max(a['ground'] for a in ss))
 for key in ['left','right','leftHand','rightHand']:
  dist=math.dist(ss[0][key],ss[-1][key]);span=max(math.dist(a[key],ss[0][key]) for a in ss);print(key,'loop gap',dist,'max delta',span)
