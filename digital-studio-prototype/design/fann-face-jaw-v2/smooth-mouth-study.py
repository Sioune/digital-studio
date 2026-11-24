"""Local bounded depth smoothing below mouth, isolated editable candidate."""
from pathlib import Path
import json,math
import bpy
from mathutils import Vector

here=Path(__file__).resolve().parent
bpy.ops.wm.open_mainfile(filepath=str(here/'Fann-face-material-candidate.blend'))
rig=next(o for o in bpy.context.scene.objects if o.type=='ARMATURE')
obj=next(o for o in bpy.context.scene.objects if o.type=='MESH' and any(m.type=='ARMATURE' and m.object==rig for m in o.modifiers))
matrix=obj.matrix_world; inverse=matrix.inverted();verts=obj.data.vertices
original=[matrix@v.co for v in verts];coords=[v.copy() for v in original];neighbors=[set() for _ in verts]
for edge in obj.data.edges:
    a,b=edge.vertices;neighbors[a].add(b);neighbors[b].add(a)
max_move=.0015
for _ in range(4):
    new=[v.copy() for v in coords]
    for i,p in enumerate(coords):
        if not neighbors[i] or abs(p.x)>.010 or not .888<p.z<.904 or p.y>-.055:continue
        wx=max(0,1-(abs(p.x)/.010)**2);wz=max(0,1-((p.z-.896)/.008)**2)
        eligible=[coords[j].y for j in neighbors[i] if abs(coords[j].y-p.y)<.006]
        if not eligible:continue
        target=sum(eligible)/len(eligible)
        new[i].y=max(original[i].y-max_move,min(original[i].y+max_move,p.y+.45*wx*wz*(target-p.y)))
    coords=new
for v,world in zip(verts,coords):v.co=inverse@world
obj.data.update()
changes=[abs(a.y-b.y) for a,b in zip(original,coords)]
rig.animation_data.action=bpy.data.actions['Fann_Tech_Idle']
if rig.animation_data.action.slots:rig.animation_data.action_slot=rig.animation_data.action.slots[0]
scene=bpy.context.scene;scene.frame_set(0);scene.cycles.samples=16
camera=scene.camera
for name,position,target in [('front',(0,-3,.91),(0,0,.91)),('threequarter',(1.6,-3,.91),(0,0,.91)),('side',(3,0,.91),(0,0,.91))]:
    camera.location=position;camera.rotation_euler=(Vector(target)-camera.location).to_track_quat('-Z','Y').to_euler();camera.data.type='ORTHO';camera.data.ortho_scale=.25
    scene.render.resolution_x=scene.render.resolution_y=900;scene.render.filepath=str(here/f'mouth-smooth-{name}.png');bpy.ops.render.render(write_still=True)
report={'scope':'bounded local mesh depth smoothing below mouth; isolated prototype','changed_vertices':sum(x>1e-7 for x in changes),'max_world_displacement':max(changes),'max_allowed':max_move,'actions':'original'}
(here/'mouth-smooth-report.json').write_text(json.dumps(report,indent=2),encoding='utf8')
bpy.ops.wm.save_as_mainfile(filepath=str(here/'Fann-mouth-smooth-study.blend'))
print('MOUTH_SMOOTH',json.dumps(report),flush=True)
