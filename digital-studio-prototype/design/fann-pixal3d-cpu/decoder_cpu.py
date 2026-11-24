"""A bounded CPU execution path for the published Pixal3D-T SLat decoder.

This implements only latent decoding. It does not implement image conditioning,
flow sampling, camera estimation, or training. Checkpoint tensors are accessed
from safetensors as needed. Sparse convolution accumulates features and bias in
float32, then rounds once to the reference torso dtype, as in split-K execution.
"""

import ctypes
import gc
import itertools
import json
import os
from pathlib import Path
import time

import numpy as np
from safetensors import safe_open
import torch
import torch.nn.functional as functional


class MemoryBudgetError(RuntimeError):
    pass


def available_memory():
    if os.name == "nt":
        class MemoryStatus(ctypes.Structure):
            _fields_ = [
                ("length", ctypes.c_ulong), ("load", ctypes.c_ulong),
                ("total_phys", ctypes.c_ulonglong), ("avail_phys", ctypes.c_ulonglong),
                ("total_page", ctypes.c_ulonglong), ("avail_page", ctypes.c_ulonglong),
                ("total_virtual", ctypes.c_ulonglong), ("avail_virtual", ctypes.c_ulonglong),
                ("avail_ext", ctypes.c_ulonglong),
            ]

        status = MemoryStatus()
        status.length = ctypes.sizeof(status)
        if not ctypes.windll.kernel32.GlobalMemoryStatusEx(ctypes.byref(status)):
            raise OSError("Cannot read available physical memory")
        return status.avail_phys
    return os.sysconf("SC_AVPHYS_PAGES") * os.sysconf("SC_PAGE_SIZE")


def process_memory():
    if os.name != "nt":
        return {}
    class ProcessMemoryCounters(ctypes.Structure):
        _fields_ = [("cb", ctypes.c_ulong), ("faults", ctypes.c_ulong)] + [
            (name, ctypes.c_size_t) for name in [
                "peak_working_set", "working_set", "peak_paged_pool", "paged_pool",
                "peak_nonpaged_pool", "nonpaged_pool", "pagefile", "peak_pagefile",
            ]
        ]
    counters = ProcessMemoryCounters()
    counters.cb = ctypes.sizeof(counters)
    kernel = ctypes.windll.kernel32
    kernel.GetCurrentProcess.restype = ctypes.c_void_p
    process = kernel.GetCurrentProcess()
    read_memory = ctypes.windll.psapi.GetProcessMemoryInfo
    read_memory.argtypes = [ctypes.c_void_p, ctypes.POINTER(ProcessMemoryCounters), ctypes.c_ulong]
    if not read_memory(process, ctypes.byref(counters), counters.cb):
        raise OSError("Cannot read decoder process memory")
    return {key + "_gib": getattr(counters, key) / 1024**3
            for key in ["working_set", "peak_working_set", "pagefile", "peak_pagefile"]}


class Budget:
    def __init__(self, temporary_bytes=64 * 1024 * 1024, reserve_bytes=2 * 1024**3):
        self.temporary_bytes = temporary_bytes
        self.reserve_bytes = reserve_bytes

    def check(self, size, purpose):
        available = available_memory()
        if size + self.reserve_bytes > available:
            raise MemoryBudgetError(
                f"{purpose} needs {size / 1024**3:.3f} GiB with "
                f"{available / 1024**3:.3f} GiB currently available"
            )

    def rows(self, channels):
        return max(1, min(8192, self.temporary_bytes // (4 * channels)))


def pack_coordinates(coords):
    values = np.asarray(coords, dtype=np.int64)
    if values.ndim != 2 or values.shape[1] != 4:
        raise ValueError("Expected coordinates shaped [N,4]")
    if np.any(values < 0) or np.any(values > 65535):
        raise ValueError("Coordinate packing requires values in [0,65535]")
    return (values[:, 0] << 48) | (values[:, 1] << 32) | (values[:, 2] << 16) | values[:, 3]


def build_neighbor_map(coords, budget):
    """Return 27 sorted target/source lists without a Python edge dictionary."""
    coords = np.asarray(coords, dtype=np.int32)
    count = len(coords)
    budget.check(count * 27 * 8 + count * 48, "sparse neighbor index upper bound")
    keys = pack_coordinates(coords)
    order = np.argsort(keys, kind="stable")
    ordered_keys = keys[order]
    if count > 1 and np.any(ordered_keys[1:] == ordered_keys[:-1]):
        raise ValueError("Sparse decoder coordinates must be unique")
    neighbors = []
    for dz, dy, dx in itertools.product(range(-1, 2), repeat=3):
        valid = np.ones(count, dtype=bool)
        for axis, offset in enumerate((dz, dy, dx), start=1):
            if offset < 0:
                valid &= coords[:, axis] > 0
            if offset > 0:
                valid &= coords[:, axis] < 65535
        neighbor_keys = keys + (dz << 32) + (dy << 16) + dx
        positions = np.searchsorted(ordered_keys, neighbor_keys)
        within = positions < count
        matches = np.zeros(count, dtype=bool)
        indices = np.flatnonzero(valid & within)
        matches[indices] = ordered_keys[positions[indices]] == neighbor_keys[indices]
        target = np.flatnonzero(matches).astype(np.int32)
        source = order[positions[matches]].astype(np.int32)
        neighbors.append((source, target))
    return neighbors


class Checkpoint:
    def __init__(self, path):
        self.path = Path(path)
        self.file = safe_open(str(self.path), framework="pt", device="cpu")
        self.keys = set(self.file.keys())
        self.used = set()

    def tensor(self, name):
        if name not in self.keys:
            raise KeyError(f"Missing decoder checkpoint tensor {name}")
        self.used.add(name)
        return self.file.get_tensor(name)


class Decoder:
    def __init__(self, checkpoint, budget=None, torso_dtype=torch.float16, progress=None):
        self.checkpoint = checkpoint
        self.budget = budget or Budget()
        self.torso_dtype = torso_dtype
        self.progress = progress or (lambda event: print(json.dumps(event), flush=True))
        self.channels = [1024, 512, 256, 128, 64]
        self.blocks = [4, 16, 8, 4, 0]

    def linear(self, features, prefix, output_dtype=None):
        weight = self.checkpoint.tensor(prefix + ".weight")
        bias = self.checkpoint.tensor(prefix + ".bias")
        if weight.ndim != 2 or weight.shape[1] != features.shape[1] or bias.shape != weight.shape[:1]:
            raise ValueError(f"Linear shape mismatch at {prefix}")
        dtype = output_dtype or features.dtype
        count, output_channels = len(features), weight.shape[0]
        self.budget.check(count * output_channels * torch.empty((), dtype=dtype).element_size(), prefix)
        output = torch.empty((count, output_channels), dtype=dtype)
        weight = weight.to(features.dtype).float()
        bias = bias.to(features.dtype).float()
        rows = self.budget.rows(features.shape[1] + output_channels)
        for start in range(0, count, rows):
            stop = min(start + rows, count)
            output[start:stop] = functional.linear(features[start:stop].float(), weight, bias).to(dtype)
        return output

    def norm(self, features, prefix=None, eps=1e-6):
        weight = self.checkpoint.tensor(prefix + ".weight").float() if prefix else None
        bias = self.checkpoint.tensor(prefix + ".bias").float() if prefix else None
        self.budget.check(features.numel() * features.element_size(), prefix or "terminal norm")
        output = torch.empty_like(features)
        rows = self.budget.rows(features.shape[1] * 3)
        for start in range(0, len(features), rows):
            stop = min(start + rows, len(features))
            output[start:stop] = functional.layer_norm(
                features[start:stop].float(), (features.shape[1],), weight, bias, eps
            ).to(features.dtype)
        return output

    def sparse_conv(self, features, neighbors, prefix):
        weight = self.checkpoint.tensor(prefix + ".weight")
        bias = self.checkpoint.tensor(prefix + ".bias")
        if weight.ndim != 5 or tuple(weight.shape[1:4]) != (3, 3, 3) or weight.shape[4] != features.shape[1]:
            raise ValueError(f"Expected [out,3,3,3,in] sparse weight at {prefix}, got {tuple(weight.shape)}")
        count, output_channels = len(features), weight.shape[0]
        self.budget.check(count * output_channels * 4, prefix + " float32 accumulator")
        output = torch.zeros((count, output_channels), dtype=torch.float32)
        rows = self.budget.rows(features.shape[1] + output_channels)
        for index, (source, target) in enumerate(neighbors):
            if not len(source):
                continue
            dz, dy, dx = np.unravel_index(index, (3, 3, 3))
            kernel = weight[:, dz, dy, dx, :].to(features.dtype).float().contiguous()
            for start in range(0, len(source), rows):
                stop = min(start + rows, len(source))
                source_rows = torch.from_numpy(source[start:stop].astype(np.int64))
                target_rows = torch.from_numpy(target[start:stop].astype(np.int64))
                values = functional.linear(features.index_select(0, source_rows).float(), kernel)
                output.index_add_(0, target_rows, values)
        # The default split-K FlexGEMM path keeps partials and bias in FP32,
        # then casts its final sum. CPU reduction order can still differ.
        output += bias.to(features.dtype).float()
        return output.to(features.dtype)

    def convnext(self, features, neighbors, prefix):
        hidden = self.sparse_conv(features, neighbors, prefix + ".conv")
        hidden = self.norm(hidden, prefix + ".norm")
        weight0 = self.checkpoint.tensor(prefix + ".mlp.0.weight").to(features.dtype).float()
        bias0 = self.checkpoint.tensor(prefix + ".mlp.0.bias").to(features.dtype).float()
        weight2 = self.checkpoint.tensor(prefix + ".mlp.2.weight").to(features.dtype).float()
        bias2 = self.checkpoint.tensor(prefix + ".mlp.2.bias").to(features.dtype).float()
        output = torch.empty_like(features)
        rows = self.budget.rows(features.shape[1] + weight0.shape[0])
        for start in range(0, len(features), rows):
            stop = min(start + rows, len(features))
            expanded = functional.linear(hidden[start:stop].float(), weight0, bias0).to(features.dtype)
            expanded = functional.silu(expanded)
            projected = functional.linear(expanded.float(), weight2, bias2).to(features.dtype)
            output[start:stop] = projected + features[start:stop]
        return output

    def upsample(self, features, coords, mask):
        return channel_to_spatial(features, coords, mask)

    def up_block(self, features, coords, neighbors, prefix):
        logits = self.linear(features, prefix + ".to_subdiv")
        mask = logits > 0
        count = int(mask.sum())
        if count == 0:
            raise ValueError(f"No shape voxels survived {prefix}")
        output_channels = features.shape[1] // 2
        self.budget.check(count * (output_channels * 4 + 32), prefix + " child voxels")
        hidden = functional.silu(self.norm(features, prefix + ".norm1"))
        hidden = self.sparse_conv(hidden, neighbors, prefix + ".conv1")
        hidden, next_coords = self.upsample(hidden, coords, mask)
        skip, _ = self.upsample(features, coords, mask)
        repeat = output_channels // skip.shape[1]
        skip = torch.repeat_interleave(skip, repeat, dim=1)
        next_neighbors = build_neighbor_map(next_coords, self.budget)
        hidden = functional.silu(self.norm(hidden))
        hidden = self.sparse_conv(hidden, next_neighbors, prefix + ".conv2")
        hidden += skip
        del next_neighbors
        return hidden, next_coords, mask.numpy()

    @torch.inference_mode()
    def decode(self, features, coords, checkpoint_dir=None):
        source_dtype = features.dtype
        features = self.linear(features, "from_latent", output_dtype=source_dtype).to(self.torso_dtype)
        subdivisions = []
        started = time.monotonic()
        for level, block_count in enumerate(self.blocks):
            if block_count == 0:
                break
            self.progress({"phase": "neighbors", "level": level, "voxels": len(coords), "available_gib": available_memory() / 1024**3})
            neighbors = build_neighbor_map(coords, self.budget)
            for block in range(block_count):
                features = self.convnext(features, neighbors, f"blocks.{level}.{block}")
                self.progress({"phase": "block", "level": level, "block": block, "voxels": len(coords), "elapsed_seconds": time.monotonic() - started})
            features, coords, subdivision = self.up_block(features, coords, neighbors, f"blocks.{level}.{block_count}")
            subdivisions.append(subdivision)
            del neighbors
            gc.collect()
            self.progress({"phase": "upsampled", "level": level, "voxels": len(coords), "channels": features.shape[1], "elapsed_seconds": time.monotonic() - started})
            if checkpoint_dir:
                folder = Path(checkpoint_dir)
                folder.mkdir(parents=True, exist_ok=True)
                np.savez_compressed(folder / f"shape-level-{level + 1}.npz", features=features.numpy(), coords=coords,
                                    **{f"subdivision_{i}": value for i, value in enumerate(subdivisions)})
        features = features.to(source_dtype)
        features = self.norm(features, eps=1e-5)
        output = self.linear(features, "output_layer", output_dtype=source_dtype)
        return output.numpy(), coords, subdivisions


def channel_to_spatial(features, coords, mask):
    """Sparse channel-to-space with parent-major, little-endian child order."""
    if features.shape[1] % 8:
        raise ValueError("Channel-to-space requires a multiple of eight channels")
    parent, child = torch.nonzero(mask, as_tuple=True)
    channels = features.shape[1] // 8
    # Explicitly validated against the published sparse spatial operator in
    # the accompanying contract tests before real checkpoint execution.
    children = features.reshape(len(features), 8, channels)
    next_features = children[parent, child].contiguous()
    child_np = child.numpy()
    offsets = np.column_stack((child_np & 1, (child_np >> 1) & 1, (child_np >> 2) & 1)).astype(np.int32)
    next_coords = np.asarray(coords, dtype=np.int32)[parent.numpy()].copy()
    next_coords[:, 1:4] = next_coords[:, 1:4] * 2 + offsets
    return next_features, next_coords
