"""Inspect the imported candidate material graph without altering the asset."""
import json
from pathlib import Path
import sys
import bpy

model = Path(sys.argv[sys.argv.index('--') + 1]).resolve()
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=str(model))
for mat in bpy.data.materials:
    if not mat.use_nodes:
        continue
    print('MATERIAL_GRAPH', json.dumps({'name': mat.name, 'nodes': [{'name': n.name, 'type': n.type, 'image': n.image.name if n.type == 'TEX_IMAGE' and n.image else None} for n in mat.node_tree.nodes], 'links': [(l.from_node.name, l.from_socket.name, l.to_node.name, l.to_socket.name) for l in mat.node_tree.links]}), flush=True)
