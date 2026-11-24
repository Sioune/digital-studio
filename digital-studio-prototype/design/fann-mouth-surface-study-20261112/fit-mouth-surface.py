"""Test a bounded smooth surface below the mouth on a disposable Blender copy."""
from pathlib import Path
import json
import bpy
import numpy as np
from mathutils import Vector

HERE = Path(__file__).resolve().parent
SOURCE = HERE.parent / 'fann-face-jaw-v2' / 'Fann-face-material-candidate.blend'
bpy.ops.wm.open_mainfile(filepath=str(SOURCE))
rig = next(o for o in bpy.context.scene.objects if o.type == 'ARMATURE')
obj = next(o for o in bpy.context.scene.objects if o.type == 'MESH' and any(m.type == 'ARMATURE' and m.object == rig for m in o.modifiers))
matrix, inverse = obj.matrix_world.copy(), obj.matrix_world.inverted()
world = np.array([tuple(matrix @ v.co) for v in obj.data.vertices])
x, y, z = world.T
# Fit the nearby visible lower-face surface, excluding the central artifact.
# Normalized coordinates keep this small least-squares problem well conditioned.
u, v = x / .009, (z - .8945) / .0055
r = np.sqrt(u*u + v*v)
boundary = (r > 1.18) & (r < 2.0) & (np.abs(u) < 1.75) & (y < -.055) & (z < .903)
A = np.column_stack((np.ones(len(x)), u, v, u*u, u*v, v*v))
assert boundary.sum() >= 20, 'insufficient neighboring vertices for fit'
coeff, *_ = np.linalg.lstsq(A[boundary], y[boundary], rcond=None)
target = A @ coeff
inside = (r < 1) & (y < -.055)
weight = np.zeros(len(x))
t = np.clip((1-r[inside])/.55, 0, 1)
weight[inside] = t*t*(3-2*t)
# Limit the deformation and leave lip vertices above the selected region intact.
delta = np.clip(target-y, -.003, .003) * weight
for vertex, p, d in zip(obj.data.vertices, world, delta):
    if abs(d) > 1e-9:
        vertex.co = inverse @ Vector((p[0], p[1]+d, p[2]))
obj.data.update()
rig.animation_data.action = bpy.data.actions['Fann_Tech_Idle']
if rig.animation_data.action.slots:
    rig.animation_data.action_slot = rig.animation_data.action.slots[0]
scene = bpy.context.scene
scene.frame_set(0)
scene.cycles.samples = 16
camera = scene.camera
for name, position in [('front',(0,-3,.91)),('threequarter',(1.6,-3,.91)),('side',(3,0,.91))]:
    camera.location=position
    camera.rotation_euler=(Vector((0,0,.91))-camera.location).to_track_quat('-Z','Y').to_euler()
    camera.data.type='ORTHO'; camera.data.ortho_scale=.25
    scene.render.resolution_x=scene.render.resolution_y=900
    scene.render.filepath=str(HERE / (name+'.png'))
    bpy.ops.render.render(write_still=True)
report={'source':str(SOURCE),'boundary_vertices':int(boundary.sum()),'changed_vertices':int((abs(delta)>1e-9).sum()),'max_displacement':float(abs(delta).max()),'fit_coefficients':coeff.tolist(),'purpose':'isolated visual experiment; not production'}
(HERE/'report.json').write_text(json.dumps(report,indent=2),encoding='utf8')
bpy.ops.wm.save_as_mainfile(filepath=str(HERE/'Fann-mouth-fit-study.blend'))
print('MOUTH_SURFACE_STUDY',json.dumps(report),flush=True)
