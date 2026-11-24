import torch
import trimesh
from texture_baker import TextureBaker
from uv_unwrapper import Unwrapper

uv = torch.tensor([[0.1, 0.1], [0.9, 0.1], [0.1, 0.9]], dtype=torch.float32)
tri = torch.tensor([[0, 1, 2]], dtype=torch.int32)
colors = torch.tensor([[0.2, 0.4, 0.8]] * 3, dtype=torch.float32)
baker = TextureBaker()
rast = baker.rasterize(uv, tri, 32)
mask = baker.get_mask(rast)
out = baker.interpolate(colors, rast, tri)
assert rast.shape == (32, 32, 4) and mask.sum().item() > 0
assert torch.allclose(out[mask], colors[0].expand_as(out[mask]), atol=1e-4)
box = trimesh.creation.box()
vertices = torch.tensor(box.vertices.copy(), dtype=torch.float32)
normals = torch.tensor(box.vertex_normals.copy(), dtype=torch.float32)
faces = torch.tensor(box.faces.copy(), dtype=torch.int64)
unwrapped, indices = Unwrapper()(vertices, normals, faces, 0.01)
assert torch.isfinite(unwrapped).all() and unwrapped.numel() > 0 and indices.numel() > 0
print('texture_raster_pixels=', mask.sum().item(), 'UV=', tuple(unwrapped.shape), 'indices=', tuple(indices.shape))
