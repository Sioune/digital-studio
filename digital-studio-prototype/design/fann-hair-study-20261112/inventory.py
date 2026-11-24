from pathlib import Path
import bpy,json,sys
from mathutils import Vector
H=Path(__file__).resolve().parent
source=Path(sys.argv[sys.argv.index('--')+1]);bpy.ops.wm.open_mainfile(filepath=str(source.resolve()))
objects=[]
for o in bpy.data.objects:
 if o.type=='MESH':
  pts=[o.matrix_world@Vector(corner) for corner in o.bound_box]
  objects.append({'name':o.name,'vertices':len(o.data.vertices),'low':[min(p[i] for p in pts) for i in range(3)],'high':[max(p[i] for p in pts) for i in range(3)],'materials':[m.name for m in o.data.materials if m],'groups':[g.name for g in o.vertex_groups]})
print('HAIR_OBJECTS',json.dumps(objects),flush=True)
