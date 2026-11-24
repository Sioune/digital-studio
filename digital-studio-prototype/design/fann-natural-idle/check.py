import bpy
bpy.ops.wm.open_mainfile(filepath=r'C:\Users\赵元章\Documents\ChatGPT\数智化工作室\digital-studio-prototype\design\fann-natural-idle\Fann-natural-idle.blend');t=bpy.data.objects['Fann_Rig'];print('USE NLA',t.animation_data.use_nla,'ACT',t.animation_data.action)
for tr in t.animation_data.nla_tracks: print('TRACK',tr.name,'mute',tr.mute,'solo',tr.is_solo,[(x.name,x.frame_start,x.frame_end,x.mute,x.influence) for x in tr.strips]);print('ACTIONS',[(a.name,tuple(a.frame_range)) for a in bpy.data.actions if a.name.startswith('Fann')])
