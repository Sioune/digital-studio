import bpy
p=r'C:\Users\赵元章\Documents\ChatGPT\数智化工作室\digital-studio-prototype\design\fann-walk-quaternius\source\Universal Animation Library[Standard]\Unreal-Godot\UAL1_Standard.glb'
bpy.ops.wm.read_factory_settings(use_empty=True);bpy.ops.import_scene.gltf(filepath=p);s=next(o for o in bpy.data.objects if o.type=='ARMATURE');a=bpy.data.actions['Walk_Loop'];print('SLOTS', [(x.identifier,x.target_id_type) for x in a.slots]);s.animation_data_clear();s.animation_data_create();s.animation_data.action=a;print('ACTIVE',s.animation_data.action_slot)
for f in [0,4,8,16,24,32]:
 bpy.context.scene.frame_set(f);bpy.context.view_layer.update();print('POSE',f,tuple(s.pose.bones['thigh_l'].rotation_quaternion),tuple(s.pose.bones['foot_l'].head))
