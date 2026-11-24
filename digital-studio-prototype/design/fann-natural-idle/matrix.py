import bpy
p=r'C:\Users\赵元章\Documents\ChatGPT\数智化工作室\digital-studio-prototype\design\fann-walk-quaternius\Fann-walk-candidate.blend';bpy.ops.wm.open_mainfile(filepath=p);t=bpy.data.objects['Fann_Rig'];print('MATRIX',t.matrix_world)
