"""CPU texture SLat decoding on the exact subdivision path of the shape.

Only latent decoding is implemented here. The retained texture latent is
already denormalized. The published model's output is mapped by x*.5+.5.
"""
import gc
import json
import struct

import numpy as np
import torch
import torch.nn.functional as functional

from decoder_cpu import Decoder, build_neighbor_map
from run_shape import expected_parameters


REFERENCE_SOURCES = {
    'model_repository':'TencentARC/Pixal3D',
    'model_revision':'b0cb2e1b794cab9aa0ac38a95d794a4d9337437f',
    'official_space_revision':'40a1519aadf70a82110a500997c19b626668a144',
    'decoder_path':'trellis2/models/sc_vaes/sparse_unet_vae.py',
    'child_operator_path':'trellis2/modules/sparse/spatial/spatial2channel.py',
    'grid_sampler_repository':'JeffreyXiang/FlexGEMM',
    'grid_sampler_revision':'6dd94a859c26ee8246888502eada3dd8ad85532e',
    'grid_sampler_path':'flex_gemm/ops/grid_sample/grid_sample_torch.py',
    'grid_sampler_source_sha256':'8ceb447d3acd484d26edd459ba0abdc470c089d25ca4727a75a5e95aad528a43',
}


def expected_texture_parameters():
    expected = {name: shape for name, shape in expected_parameters().items()
                if '.to_subdiv.' not in name}
    expected['output_layer.weight'] = (6, 64)
    expected['output_layer.bias'] = (6,)
    return expected


def check_texture_checkpoint(checkpoint):
    expected = expected_texture_parameters()
    if checkpoint.keys != set(expected):
        raise ValueError(f'Texture checkpoint keys differ, missing={set(expected)-checkpoint.keys}, '
                         f'unexpected={checkpoint.keys-set(expected)}')
    with checkpoint.path.open('rb') as stream:
        header_length = struct.unpack('<Q', stream.read(8))[0]
        if header_length > 1024 * 1024:
            raise ValueError('Texture checkpoint header is unexpectedly large')
        header = json.loads(stream.read(header_length))
    for name, shape in expected.items():
        actual = tuple(checkpoint.file.get_slice(name).get_shape())
        if actual != shape or header[name]['dtype'] != 'F16':
            raise ValueError(f'Texture checkpoint tensor {name} is {actual}/{header[name]["dtype"]}, '
                             f'expected {shape}/F16 storage')
    return {'parameters': len(expected), 'storage_dtype': 'F16',
            'entry_output_norm_execution': 'FP32', 'torso_execution': 'FP16 boundaries'}


def subdivision_coordinates(coords, mask, budget=None):
    """Official parent-major child order, bits 0/1/2 in coord dims 1/2/3."""
    coords = np.asarray(coords)
    mask = np.asarray(mask)
    if coords.ndim != 2 or coords.shape[1] != 4 or not np.issubdtype(coords.dtype, np.integer):
        raise ValueError('Subdivision parents must be integer [N,4] coordinates')
    if mask.dtype != np.bool_ or mask.shape != (len(coords), 8):
        raise ValueError('Shape subdivision guide must be bool [Nparent,8]')
    count = int(mask.sum())
    if count == 0:
        raise ValueError('Shape subdivision guide has no retained children')
    if budget:
        budget.check(count * 64, 'texture guide coordinate validation')
    parent, child = np.nonzero(mask)
    offsets = np.column_stack((child & 1, (child >> 1) & 1, (child >> 2) & 1)).astype(np.int32)
    result = np.asarray(coords, dtype=np.int32)[parent].copy()
    result[:, 1:4] = result[:, 1:4] * 2 + offsets
    return result


def validate_guides(coords, subdivisions, shape_coords, levels=4, budget=None):
    """Validate every parent/child cardinality and the final shape ordering."""
    if len(subdivisions) != levels:
        raise ValueError(f'Texture decoding requires {levels} shape subdivision guides')
    expected = [np.asarray(coords, dtype=np.int32)]
    for mask in subdivisions:
        expected.append(subdivision_coordinates(expected[-1], mask, budget))
    if not np.array_equal(expected[-1], shape_coords):
        raise ValueError('Shape guides do not reproduce the saved final coordinates in exact order')
    # Reuse the saved final array after checking it, instead of retaining two
    # copies of the largest coordinate level throughout neural decoding.
    expected[-1] = np.asarray(shape_coords, dtype=np.int32)
    return expected


class TextureDecoder(Decoder):
    """Reuse the tested CPU operations; texture never predicts subdivision."""
    def up_block(self, features, coords, neighbors, prefix):
        level = self._guide_index
        if not np.array_equal(coords, self._guide_coordinates[level]):
            raise ValueError(f'Texture parent coordinates differ from shape at level {level}')
        guide = self._guides[level]
        mask = torch.from_numpy(guide)
        output_channels = features.shape[1] // 2
        count = int(guide.sum())
        self.budget.check(count * (output_channels * 4 + 32), prefix + ' guided child voxels')
        hidden = functional.silu(self.norm(features, prefix + '.norm1'))
        hidden = self.sparse_conv(hidden, neighbors, prefix + '.conv1')
        hidden, next_coords = self.upsample(hidden, coords, mask)
        skip, skip_coords = self.upsample(features, coords, mask)
        if not np.array_equal(next_coords, self._guide_coordinates[level + 1]) or not np.array_equal(next_coords, skip_coords):
            raise ValueError(f'Texture child coordinates differ from shape at level {level}')
        repeat = output_channels // skip.shape[1]
        skip = torch.repeat_interleave(skip, repeat, dim=1)
        next_neighbors = build_neighbor_map(next_coords, self.budget)
        hidden = functional.silu(self.norm(hidden))
        hidden = self.sparse_conv(hidden, next_neighbors, prefix + '.conv2')
        hidden += skip
        del next_neighbors
        self._guide_index += 1
        return hidden, next_coords, guide

    @torch.inference_mode()
    def decode(self, features, coords, subdivisions, shape_coords):
        if features.dtype != torch.float32 or features.ndim != 2 or not torch.isfinite(features).all():
            raise ValueError('Retained texture features must be finite FP32 [N,C]')
        if len(features) != len(coords):
            raise ValueError('Texture latent and original coordinate counts differ')
        self._guides = [np.asarray(mask) for mask in subdivisions]
        self._guide_coordinates = validate_guides(coords, self._guides, shape_coords,
                                                  levels=len(self.channels)-1, budget=self.budget)
        self._guide_index = 0
        decoded, output_coords, _ = super().decode(features, coords)
        if self._guide_index != len(self._guides) or not np.array_equal(output_coords, shape_coords):
            raise ValueError('Texture decoder did not finish on the exact shape coordinate path')
        if decoded.shape != (len(output_coords), 6) or not np.isfinite(decoded).all():
            raise ValueError('Texture decoder output must be finite [N,6]')
        # The official decoder output transform is deliberately not clamped.
        # Clamping belongs to image baking, after real PBR attrs are sampled.
        decoded *= .5
        decoded += .5
        self._guide_coordinates = None
        gc.collect()
        return decoded, output_coords


def sample_texture_attributes(positions, voxel_coords, voxel_attrs, grid_size,
                              statistics=None, temporary_bytes=64*1024*1024):
    """Chunked sparse trilinear sampling with the official zero-missing rule.

    Existing corners are renormalized by their total weight. Queries with
    no weighted corner return zero, matching GridSample3dTorch._trilinear.
    """
    positions = np.asarray(positions,dtype=np.float32)
    coords = np.asarray(voxel_coords,dtype=np.int32)
    attrs = np.asarray(voxel_attrs,dtype=np.float32)
    if positions.ndim != 2 or positions.shape[1] != 3 or coords.ndim != 2 or coords.shape[1] != 3:
        raise ValueError('Texture sampling expects [N,3] positions and [M,3] voxel coordinates')
    if attrs.ndim != 2 or len(attrs) != len(coords) or not len(coords) or grid_size <= 0:
        raise ValueError('Texture sampling attributes and grid are invalid')
    if np.any(coords < 0) or np.any(coords >= grid_size) or not np.isfinite(positions).all() or not np.isfinite(attrs).all():
        raise ValueError('Texture sampling coordinates, positions or attributes are invalid')
    packed = (coords[:,0].astype(np.int64)<<42) | (coords[:,1].astype(np.int64)<<21) | coords[:,2].astype(np.int64)
    order = np.argsort(packed,kind='stable')
    keys = packed[order]
    if len(keys)>1 and np.any(keys[1:]==keys[:-1]):
        raise ValueError('Texture voxel coordinates must be unique')
    channels = attrs.shape[1]
    rows = max(1,min(65536,temporary_bytes//(8*(3*4+8+8+4)+channels*12)))
    offsets = np.array([[a,b,c] for a in range(2) for b in range(2) for c in range(2)],dtype=np.int32)
    output = np.zeros((len(positions),channels),dtype=np.float32)
    all_missing = 0
    zero_weight = 0
    partial = 0
    corners_present = 0
    for start in range(0,len(positions),rows):
        stop = min(start+rows,len(positions))
        query = (positions[start:stop]+.5)*grid_size-.5
        base = np.floor(query).astype(np.int32)
        fraction = query-base.astype(np.float32)
        neighbors = base[:,None,:]+offsets[None,:,:]
        in_grid = np.all((neighbors>=0)&(neighbors<grid_size),axis=2)
        neighbor_keys = (neighbors[:,:,0].astype(np.int64)<<42) | (neighbors[:,:,1].astype(np.int64)<<21) | neighbors[:,:,2].astype(np.int64)
        lookup = np.searchsorted(keys,neighbor_keys)
        matched = in_grid&(lookup<len(keys))
        test_rows,test_corners = np.nonzero(matched)
        matched[test_rows,test_corners] &= keys[lookup[test_rows,test_corners]]==neighbor_keys[test_rows,test_corners]
        weights = np.prod(np.where(offsets[None,:,:]>0,fraction[:,None,:],1-fraction[:,None,:]),axis=2)
        weights *= matched
        weight_sum = weights.sum(axis=1)
        sampled = output[start:stop]
        for corner in range(8):
            valid = matched[:,corner]
            sampled[valid] += weights[valid,corner,None]*attrs[order[lookup[valid,corner]]]
        sampled /= np.maximum(weight_sum[:,None],1e-12)
        present_count = matched.sum(axis=1)
        all_missing += int(np.count_nonzero(present_count==0))
        zero_weight += int(np.count_nonzero(weight_sum<=1e-12))
        partial += int(np.count_nonzero((present_count>0)&(present_count<8)))
        corners_present += int(present_count.sum())
    if statistics is not None:
        statistics.update({'queries':len(positions),'all_corners_missing_queries':all_missing,
                           'zero_weight_queries':zero_weight,'partially_missing_queries':partial,
                           'all_corners_missing_fraction':all_missing/max(1,len(positions)),
                           'zero_weight_fraction':zero_weight/max(1,len(positions)),
                           'present_corner_fraction':corners_present/max(1,len(positions)*8),
                           'query_rows_per_chunk':rows,'all_missing_rule':'zero; no nearest-neighbor replacement',
                           'existing_corner_rule':'weighted sum / clamp_min(total present weight,1e-12)'})
    return output
