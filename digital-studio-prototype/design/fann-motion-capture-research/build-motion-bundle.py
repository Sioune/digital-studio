import bpy,json,hashlib
from pathlib import Path

HERE=Path(__file__).resolve().parent
ROOT=HERE.parent.parent
bpy.ops.wm.open_mainfile(filepath=str(HERE/'Fann-left-turn-segment-v6.blend'))
scene=bpy.context.scene;rig=bpy.data.objects['Fann_Retarget_Trial']
left=rig.animation_data.action
if not left or left.name!='Fann_Mocap_Left_Trial':raise RuntimeError('Left source action missing')
with bpy.data.libraries.load(str(HERE/'Fann-right-turn-segment-v3.blend'),link=False) as (src,dst):
    if 'Fann_Mocap_Right_V2_Trial' not in src.actions:raise RuntimeError('Right source action missing')
    dst.actions=['Fann_Mocap_Right_V2_Trial']
right=dst.actions[0]
existing=set(o.name for o in bpy.data.objects)
bpy.ops.import_scene.gltf(filepath=str(ROOT/'dist'/'fann-3d.glb'))
new=[o for o in bpy.data.objects if o.name not in existing]
originals={name:bpy.data.actions.get(name) for name in ['Fann_Tech_Idle','Fann_Tech_Walk_InPlace','Fann_Talk']}
if any(a is None for a in originals.values()):raise RuntimeError('Formal action unavailable')
for obj in new:bpy.data.objects.remove(obj,do_unlink=True)
rig.animation_data_clear();rig.animation_data_create()
def track(name,action,begin,end):
    t=rig.animation_data.nla_tracks.new();t.name=name
    strip=t.strips.new(name,0,action);strip.action_slot=action.slots[0]
    strip.action_frame_start=begin;strip.action_frame_end=end
    strip.frame_end=strip.frame_start+(end-begin)
    return strip
for name,action in originals.items():track(name,action,*action.frame_range)
track('Fann_Mocap_Turn_Left_Trial',left,58,122)
track('Fann_Mocap_Turn_Right_Trial',right,50,130)
meshes=[o for o in scene.objects if o.type=='MESH' and any(m.type=='ARMATURE' and m.object==rig for m in o.modifiers)]
if not meshes:raise RuntimeError('Target mesh missing')
bpy.ops.object.select_all(action='DESELECT');rig.select_set(True)
for mesh in meshes:mesh.select_set(True)
bpy.context.view_layer.objects.active=rig
bpy.ops.wm.save_as_mainfile(filepath=str(HERE/'Fann-motion-bundle-research.blend'))
out=HERE/'Fann-motion-bundle-research.glb'
bpy.ops.export_scene.gltf(filepath=str(out),export_format='GLB',use_selection=True,export_animations=True,export_animation_mode='NLA_TRACKS')
print('BUNDLE',json.dumps({'path':str(out),'bytes':out.stat().st_size,'sha256':hashlib.sha256(out.read_bytes()).hexdigest(),'fps':scene.render.fps/scene.render.fps_base,'tracks':[t.name for t in rig.animation_data.nla_tracks]}))
