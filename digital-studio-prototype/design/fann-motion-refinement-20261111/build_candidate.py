"""Local animation experiment only; retains the existing Fann mesh/materials.

Replaces idle/talk poses in a separate candidate. Never writes dist assets.
The old walk clip remains unchanged. Facial likeness is outside this test.
"""
import bpy, json, math
from pathlib import Path
from mathutils import Vector, Quaternion

HERE=Path(__file__).resolve().parent
ROOT=HERE.parent.parent
SRC=ROOT/'dist'/'fann-3d.glb'
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=str(SRC))
rig=next(o for o in bpy.data.objects if o.type=='ARMATURE')
mesh=next(o for o in bpy.data.objects if o.type=='MESH' and any(m.type=='ARMATURE' and m.object==rig for m in o.modifiers))
rig.animation_data_clear()
scene=bpy.context.scene
# The imported walk is keyed at 24 fps. Preserve its original timing.
scene.render.fps=24
FOOT_LEVEL={'Left':0.0,'Right':0.0}
FOOT_Z={'Left':.083,'Right':.083}

def bone(name):return rig.pose.bones['mixamorig:'+name]
def reset():
 for p in rig.pose.bones:p.matrix_basis.identity()
 rig.location.z=0
 bpy.context.view_layer.update()

def aim(name,direction):
 p=bone(name);matrix=p.matrix.copy()
 delta=(p.tail-p.head).normalized().rotation_difference(Vector(direction).normalized())
 rotation=delta.to_matrix()@matrix.to_3x3()
 replacement=rotation.to_4x4();replacement.translation=matrix.translation
 p.rotation_mode='QUATERNION';p.matrix=replacement
 bpy.context.view_layer.update()

def turn(name,axis,angle):
 p=bone(name);m=p.matrix.copy();rotation=Quaternion(Vector(axis),angle).to_matrix()@m.to_3x3()
 replacement=rotation.to_4x4();replacement.translation=m.translation;p.matrix=replacement
 bpy.context.view_layer.update()

def leg(side,target):
 upper=bone(side+'UpLeg');lower=bone(side+'Leg')
 head=upper.head.copy();target=Vector(target);direction=target-head;distance=direction.length
 a=upper.bone.length;b=lower.bone.length
 distance=min(max(distance,abs(a-b)+0.0001),a+b-0.0001);direction.normalize()
 along=(a*a-b*b+distance*distance)/(2*distance)
 height=math.sqrt(max(0,a*a-along*along))
 pole=Vector((1,0,0));pole=(pole-direction*pole.dot(direction)).normalized()
 knee=head+direction*along+pole*height
 aim(side+'UpLeg',knee-head);aim(side+'Leg',target-bone(side+'Leg').head)
 sign=1 if side=='Left' else -1
 aim(side+'Foot',(1,sign*.04,-.25));aim(side+'ToeBase',(1,sign*.04,.02))
 turn(side+'Foot',(0,1,0),FOOT_LEVEL[side])

def pose(t,talking=False):
 reset()
 phase=2*math.pi*t/5.0
 hips=bone('Hips');m=hips.matrix.copy();m.translation.x+=.0015*math.sin(phase);m.translation.y+=.002*math.sin(phase);m.translation.z+=.001*(1-math.cos(phase));hips.matrix=m
 bpy.context.view_layer.update()
 turn('Spine2',(0,1,0),math.radians(.5)*math.sin(phase))
 turn('Head',(0,0,1),math.radians(1.5)*math.sin(phase))
 for side,sign in [('Left',1),('Right',-1)]:
  aim(side+'Arm',(.04,sign*.20,-.98))
  aim(side+'ForeArm',(.07,sign*.04,-.995))
  aim(side+'Hand',(.05,sign*.02,-1))
 if talking:
  gesture=.5-.5*math.cos(phase)
  turn('RightArm',(0,1,0),math.radians(-7)*gesture)
  turn('RightForeArm',(0,1,0),math.radians(-24)*gesture)
  turn('Head',(0,1,0),math.radians(1.5)*math.sin(phase))
 leg('Left',(.018,.083,FOOT_Z['Left']));leg('Right',(-.004,-.075,FOOT_Z['Right']))

def shoe_points(side):
 groups={mesh.vertex_groups[name].index for name in ['mixamorig:'+side+'Foot','mixamorig:'+side+'ToeBase'] if name in mesh.vertex_groups}
 indices=[v.index for v in mesh.data.vertices if sum(g.weight for g in v.groups if g.group in groups)>.5]
 obj=mesh.evaluated_get(bpy.context.evaluated_depsgraph_get());evaluated=obj.to_mesh();transform=rig.matrix_world.inverted()@obj.matrix_world
 points=[transform@evaluated.vertices[i].co for i in indices];obj.to_mesh_clear();return points

def shoe_slope(side):
 points=sorted(shoe_points(side),key=lambda p:p.x);quarter=max(1,len(points)//4)
 heel=min(points[:quarter],key=lambda p:p.z);toe=min(points[-quarter:],key=lambda p:p.z)
 return math.atan2(toe.z-heel.z,toe.x-heel.x)

def min_z():
 obj=mesh.evaluated_get(bpy.context.evaluated_depsgraph_get());evaluated=obj.to_mesh()
 z=min((obj.matrix_world@v.co).z for v in evaluated.vertices);obj.to_mesh_clear();return z

pose(0)
for _ in range(3):
 for side in ['Left','Right']:
  FOOT_LEVEL[side]+=shoe_slope(side);pose(0)
for side in ['Left','Right']:FOOT_Z[side]-=min(p.z for p in shoe_points(side))
pose(0);floor=min_z();rig.location.z=-floor
print('SHOE_CALIBRATION',json.dumps({'angles':FOOT_LEVEL,'ankle_z':FOOT_Z,'residual_slope':{side:shoe_slope(side) for side in ['Left','Right']}}))
scene.render.engine='BLENDER_WORKBENCH';scene.display.shading.light='STUDIO';scene.display.shading.color_type='TEXTURE';scene.display.shading.show_shadows=True
scene.render.resolution_x=900;scene.render.resolution_y=1000;scene.render.resolution_percentage=100;scene.render.film_transparent=True;scene.render.image_settings.file_format='PNG'
bpy.ops.object.camera_add();camera=bpy.context.object;camera.data.type='ORTHO';camera.data.ortho_scale=1.25;scene.camera=camera
def render(name,position):
 camera.location=position;camera.rotation_euler=(Vector((0,0,.56))-camera.location).to_track_quat('-Z','Y').to_euler()
 scene.render.filepath=str(HERE/name);bpy.ops.render.render(write_still=True)

render('candidate-idle-front.png',(0,-3,.75))
render('candidate-idle-side.png',(3,0,.75))
render('candidate-idle-threequarter.png',(1.6,-2.5,.8))

# Bake into fresh independent actions; retain the original walk action.
walk=bpy.data.actions.get('Fann_Tech_Walk_InPlace')
for action in list(bpy.data.actions):
 if action.name in ['Fann_Tech_Idle','Fann_Talk']:bpy.data.actions.remove(action)
rig.animation_data_create();actions=[];report={}
for name,talking in [('Fann_Tech_Idle',False),('Fann_Talk',True)]:
 rig.animation_data.action=None;frames=120;measure=[]
 for frame in range(frames+1):
  scene.frame_set(frame);pose(frame/24,talking);rig.location.z=-floor
  for p in rig.pose.bones:
   p.rotation_mode='QUATERNION';p.keyframe_insert(data_path='rotation_quaternion',frame=frame,group=p.name)
   if p.name=='mixamorig:Hips':p.keyframe_insert(data_path='location',frame=frame,group=p.name)
  measure.append({'frame':frame,'left_ankle':list(bone('LeftFoot').head),'right_ankle':list(bone('RightFoot').head)})
 action=rig.animation_data.action;action.name=name;actions.append(action);report[name]=measure
rig.animation_data.action=None
for action in [walk]+actions:
 if action is None:continue
 track=rig.animation_data.nla_tracks.new();track.name=action.name;strip=track.strips.new(action.name,0,action);strip.action_slot=action.slots[0]
bpy.ops.object.select_all(action='DESELECT');rig.select_set(True);mesh.select_set(True);bpy.context.view_layer.objects.active=rig
bpy.ops.export_scene.gltf(filepath=str(HERE/'Fann-motion-candidate.glb'),export_format='GLB',use_selection=True,export_animations=True,export_animation_mode='NLA_TRACKS')
for track in rig.animation_data.nla_tracks:track.mute=track.name!='Fann_Tech_Idle'
scene.frame_set(0)
bpy.ops.wm.save_as_mainfile(filepath=str(HERE/'Fann-motion-candidate.blend'))
(HERE/'candidate-measure.json').write_text(json.dumps(report),encoding='utf8')
print('CANDIDATE_EXPORTED',str(HERE/'Fann-motion-candidate.glb'))
