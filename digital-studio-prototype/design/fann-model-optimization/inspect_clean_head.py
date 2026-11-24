"""Inspect existing editable candidate object identities and bounds."""
import json
from pathlib import Path
import sys
import bpy
from mathutils import Vector

path = Path(sys.argv[sys.argv.index('--') + 1]).resolve()
bpy.ops.wm.open_mainfile(filepath=str(path))
for o in bpy.data.objects:
    if o.type != 'MESH':
        continue
    corners = [o.matrix_world @ Vector(c) for c in o.bound_box]
    low = [min(v[i] for v in corners) for i in range(3)]
    high = [max(v[i] for v in corners) for i in range(3)]
    print('OBJECT_INFO', json.dumps({'name': o.name, 'vertices': len(o.data.vertices), 'bounds': [low, high], 'materials': [m.name if m else None for m in o.data.materials]}), flush=True)
