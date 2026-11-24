import bpy, math
from mathutils import Vector
from pathlib import Path
out=Path(r'C:\Users\赵元章\Documents\ChatGPT\数智化工作室\digital-studio-prototype\design\fann-sf3d-output-r097')
bpy.ops.object.select_all(action='SELECT'); bpy.ops.object.delete(use_global=False)
bpy.ops.import_scene.gltf(filepath=str(out/'0'/'mesh.glb'))
meshes=[o for o in bpy.context.scene.objects if o.type=='MESH']
coords=[o.matrix_world @ Vector(c) for o in meshes for c in o.bound_box]
lo=Vector([min(v[i] for v in coords) for i in range(3)]); hi=Vector([max(v[i] for v in coords) for i in range(3)]); center=(lo+hi)/2; dims=hi-lo
print('BOUNDS',tuple(lo),tuple(hi),'DIMS',tuple(dims), flush=True)
scene=bpy.context.scene
scene.render.engine='CYCLES'; scene.cycles.samples=16
scene.render.resolution_x=768; scene.render.resolution_y=768; scene.render.resolution_percentage=100
scene.world.color=(0.12,0.12,0.12)
scene.view_settings.view_transform='Standard'
camdata=bpy.data.cameras.new('ReviewCamera'); cam=bpy.data.objects.new('ReviewCamera',camdata); scene.collection.objects.link(cam); scene.camera=cam
camdata.type='ORTHO'; camdata.ortho_scale=max(dims.z,dims.x,dims.y)*1.25
for pos,power,size in [((3,-4,5),1100,5),((-4,-3,4),800,5),((0,4,5),1000,4)]:
 ld=bpy.data.lights.new('ReviewLight','AREA'); lo_=bpy.data.objects.new('ReviewLight',ld); scene.collection.objects.link(lo_); lo_.location=center+Vector(pos); lo_.rotation_euler=(center-lo_.location).to_track_quat('-Z','Y').to_euler(); ld.energy=power; ld.shape='DISK'; ld.size=size
for n,v in [('front',Vector((0,-1,0))),('right',Vector((1,0,0))),('back',Vector((0,1,0))),('left',Vector((-1,0,0)))]:
 cam.location=center+v*max(dims)*3; cam.rotation_euler=(center-cam.location).to_track_quat('-Z','Y').to_euler(); scene.render.filepath=str(out/('review-'+n+'.png')); bpy.ops.render.render(write_still=True)

