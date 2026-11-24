"""Bounded central-face patch from the previously measured depth evidence."""
import json
from pathlib import Path

import numpy as np
from scipy.ndimage import distance_transform_edt
import trimesh

HERE = Path(__file__).resolve().parent
SOURCE = HERE / 'continuous-front-face-v1' / 'depth-evidence.npz'
OUT = HERE / 'central-face-v2'
OUT.mkdir(exist_ok=True)
target = OUT / 'central-patch.glb'
if target.exists():
    raise FileExistsError(target)

with np.load(SOURCE, allow_pickle=False) as data:
    xs, ys = data['xs'], data['ys']
    previous = data['final_depth'].copy()
    body = data['body_depth'].copy()
    old_mask = data['outline_mask'].copy()
gx, gy = np.meshgrid(xs, ys)
# Deliberately exclude the forehead, outer cheeks and eyes that made the
# previous broad reconstruction protrude. This is a geometry experiment.
radius = np.sqrt(((gx - .004) / .028) ** 2 + ((gy - .328) / .022) ** 2)
mask = (radius < 1) & old_mask & np.isfinite(previous)
edge_distance = distance_transform_edt(mask, sampling=(ys[1] - ys[0], xs[1] - xs[0]))
weight = np.clip(edge_distance / .004, 0, 1)
weight = weight * weight * (3 - 2 * weight)
height = previous.copy()
blend = mask & np.isfinite(body)
height[blend] = body[blend] + weight[blend] * (previous[blend] - body[blend] + .00015)
dy, dx = np.gradient(height, ys[1] - ys[0], xs[1] - xs[0])
normals = np.stack([-dx, -dy, np.ones_like(height)], axis=-1)
normals /= np.linalg.norm(normals, axis=-1, keepdims=True)
indices = np.arange(mask.size).reshape(mask.shape)
cells = mask[:-1, :-1] & mask[:-1, 1:] & mask[1:, 1:] & mask[1:, :-1]
a, b, c, d = indices[:-1, :-1][cells], indices[:-1, 1:][cells], indices[1:, 1:][cells], indices[1:, :-1][cells]
triangles = np.vstack([np.column_stack([a, b, c]), np.column_stack([a, c, d])])
used, remap = np.unique(triangles, return_inverse=True)
verts = np.column_stack([gx.ravel(), gy.ravel(), height.ravel()])[used].astype(np.float32)
faces = remap.reshape(-1, 3).astype(np.uint32)
unit_normals = normals.reshape(-1, 3)[used].astype(np.float32)
np.savez_compressed(OUT / 'surface.npz', vertices=verts, faces=faces, normals=unit_normals, source_grid_indices=used)
rotation = np.array([-1, 1, -1], dtype=np.float32)
trimesh.Trimesh(vertices=verts * rotation, faces=faces, vertex_normals=unit_normals * rotation, process=False).export(target, include_normals=True)
(OUT / 'report.json').write_text(json.dumps({'vertices': len(verts), 'triangles': len(faces), 'center_xy': [.004, .328], 'radii_xy': [.028, .022], 'feather_width': .004, 'source': str(SOURCE), 'material': False, 'base_modified': False}, indent=2), encoding='utf-8')
print('central patch:', len(verts), 'vertices,', len(faces), 'triangles')
