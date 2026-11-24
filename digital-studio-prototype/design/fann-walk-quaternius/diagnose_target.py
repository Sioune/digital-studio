import bpy
p=r'C:\Users\赵元章\Documents\ChatGPT\数智化工作室\digital-studio-prototype\design\fann-walk-quaternius\Fann-quaternius-test.blend';bpy.ops.wm.open_mainfile(filepath=p);t=bpy.data.objects['Fann_Rig'];print('actions',[(a.name,tuple(a.frame_range)) for a in bpy.data.actions]);print('nla',[(x.name,x.mute,[(s.frame_start,s.frame_end) for s in x.strips]) for x in t.animation_data.nla_tracks]);
for f in [0,4,8,16,24,32]:
 bpy.context.scene.frame_set(f);bpy.context.view_layer.update();print('POSE',f,tuple(round(x,3) for x in t.pose.bones['mixamorig:LeftUpLeg'].rotation_quaternion),tuple(round(x,3) for x in t.pose.bones['mixamorig:LeftFoot'].head))
