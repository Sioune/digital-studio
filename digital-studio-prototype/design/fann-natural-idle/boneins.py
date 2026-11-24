import bpy
p=r'C:\Users\赵元章\Documents\ChatGPT\数智化工作室\digital-studio-prototype\design\fann-walk-quaternius\Fann-walk-candidate.blend';bpy.ops.wm.open_mainfile(filepath=p);t=bpy.data.objects['Fann_Rig'];t.data.pose_position='REST'
for n in ['mixamorig:LeftShoulder','mixamorig:LeftArm','mixamorig:LeftForeArm','mixamorig:LeftHand','mixamorig:RightShoulder','mixamorig:RightArm','mixamorig:RightForeArm','mixamorig:RightHand']:
 b=t.data.bones[n];print(n,'head',tuple(round(x,3) for x in b.head_local),'tail',tuple(round(x,3) for x in b.tail_local))
