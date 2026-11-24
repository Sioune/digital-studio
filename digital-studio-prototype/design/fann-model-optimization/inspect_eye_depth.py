"""Inspect front-facing surface depth near reference-aligned eye positions."""
import json
from pathlib import Path
import sys
import bpy
from mathutils import Vector

model = Path(sys.argv[sys.argv.index('--') + 1]).resolve()
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=str(model))
graph = bpy.context.evaluated_depsgraph_get()
for x in [-.012495, .024171]:
    for z in [.884, .891215, .898]:
        ok, loc, normal, face, obj, _ = bpy.context.scene.ray_cast(graph, Vector((x, -2, z)), Vector((0, 1, 0)), distance=4)
        print('EYE_RAY', json.dumps({'x': x, 'z': z, 'hit': ok, 'position': list(loc) if ok else None, 'object': obj.name if ok else None}), flush=True)
