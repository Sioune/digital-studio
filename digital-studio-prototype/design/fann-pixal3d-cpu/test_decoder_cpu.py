import itertools
from pathlib import Path
import tempfile
import unittest

import numpy as np
from safetensors.torch import save_file
import torch
import torch.nn.functional as functional

from decoder_cpu import Budget, Checkpoint, Decoder, build_neighbor_map, channel_to_spatial


class InMemoryCheckpoint:
    def __init__(self, tensors):
        self.tensors = tensors

    def tensor(self, name):
        return self.tensors[name]


class DecoderTests(unittest.TestCase):
    def setUp(self):
        torch.manual_seed(19)
        self.budget = Budget(temporary_bytes=256, reserve_bytes=0)

    def test_sparse_convolution_matches_dense_active_sites_with_chunking(self):
        coords = np.array([[0, z, y, x] for z, y, x in itertools.product(range(3), repeat=3)
                           if (z + y + x) % 3 != 1], dtype=np.int32)
        neighbors = build_neighbor_map(coords, self.budget)
        for dtype in [torch.float32, torch.float16]:
            features = torch.randn(len(coords), 3, dtype=dtype)
            weight = torch.randn(5, 3, 3, 3, 3, dtype=torch.float16) * 0.1
            bias = torch.randn(5, dtype=torch.float16) * 0.01
            decoder = Decoder(InMemoryCheckpoint({"conv.weight": weight, "conv.bias": bias}), budget=self.budget)
            actual = decoder.sparse_conv(features, neighbors, "conv")
            dense = torch.zeros(1, 3, 3, 3, 3)
            for index, (_, z, y, x) in enumerate(coords):
                dense[0, :, z, y, x] = features[index].float()
            expected_volume = functional.conv3d(dense, weight.to(dtype).float().permute(0, 4, 1, 2, 3), bias.to(dtype).float(), padding=1)
            expected = torch.stack([expected_volume[0, :, z, y, x] for _, z, y, x in coords]).to(dtype)
            torch.testing.assert_close(actual, expected, rtol=0.002, atol=0.002)

    def test_neighbor_maps_handle_boundaries_and_reject_duplicate_sites(self):
        coords = np.array([[0, 0, 0, 0], [0, 0, 0, 1], [0, 1, 0, 0]], dtype=np.int32)
        neighbors = build_neighbor_map(coords, self.budget)
        for index, offset in enumerate(itertools.product(range(-1, 2), repeat=3)):
            source, target = neighbors[index]
            for left, right in zip(source, target):
                np.testing.assert_array_equal(coords[left, 1:], coords[right, 1:] + offset)
        with self.assertRaises(ValueError):
            build_neighbor_map(np.array([[0, 0, 0, 0], [0, 0, 0, 0]]), self.budget)

    def test_channel_to_spatial_uses_parent_major_slices_and_little_endian_children(self):
        features = torch.arange(32).reshape(2, 16).float()
        coords = np.array([[0, 1, 2, 3], [0, 4, 5, 6]], dtype=np.int32)
        mask = torch.zeros(2, 8, dtype=torch.bool)
        mask[0, [0, 3, 7]] = True
        mask[1, [1, 4]] = True
        actual_features, actual_coords = channel_to_spatial(features, coords, mask)
        torch.testing.assert_close(actual_features, torch.tensor([[0, 1], [6, 7], [14, 15], [18, 19], [24, 25]]).float())
        np.testing.assert_array_equal(actual_coords, [[0, 2, 4, 6], [0, 3, 5, 6], [0, 3, 5, 7], [0, 9, 10, 12], [0, 8, 10, 13]])
        skip = torch.repeat_interleave(actual_features, 4, dim=1)
        torch.testing.assert_close(skip[0], torch.tensor([0, 0, 0, 0, 1, 1, 1, 1]).float())

    def test_layer_norm_affine_is_applied_in_float32_before_half_rounding(self):
        features = torch.randn(9, 8).half()
        weight = torch.randn(8).half()
        bias = torch.randn(8).half()
        decoder = Decoder(InMemoryCheckpoint({"norm.weight": weight, "norm.bias": bias}), budget=self.budget)
        actual = decoder.norm(features, "norm")
        expected = functional.layer_norm(features.float(), (8,), weight.float(), bias.float(), 1e-6).half()
        torch.testing.assert_close(actual, expected, rtol=0, atol=0)
        terminal = decoder.norm(features.float(), eps=1e-5)
        torch.testing.assert_close(terminal, functional.layer_norm(features.float(), (8,), eps=1e-5))

    def test_checkpoint_mapping_preserves_float32_entry_and_half_torso(self):
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / "toy.safetensors"
            weight, bias = torch.randn(6, 4).half(), torch.randn(6).half()
            save_file({"from_latent.weight": weight, "from_latent.bias": bias}, str(path))
            checkpoint = Checkpoint(path)
            decoder = Decoder(checkpoint, budget=self.budget)
            features = torch.randn(3, 4).float()
            actual = decoder.linear(features, "from_latent")
            self.assertEqual(actual.dtype, torch.float32)
            torch.testing.assert_close(actual, functional.linear(features, weight.float(), bias.float()))
            self.assertEqual(checkpoint.used, {"from_latent.weight", "from_latent.bias"})
            with self.assertRaises(KeyError):
                checkpoint.tensor("missing")
            del checkpoint, decoder


if __name__ == "__main__":
    torch.set_num_threads(2)
    unittest.main()
