"""Decode the retained Fann state to an independent, unrigged geometry asset."""

import argparse
import hashlib
import importlib.util
import json
from pathlib import Path
import time

import numpy as np
import torch
import trimesh

from decoder_cpu import Budget, Checkpoint, Decoder, available_memory, process_memory


HERE = Path(__file__).resolve().parent
ROOT = HERE.parent.parent


def digest(path):
    value = hashlib.sha256()
    with Path(path).open("rb") as stream:
        for chunk in iter(lambda: stream.read(4 * 1024 * 1024), b""):
            value.update(chunk)
    return value.hexdigest()


def expected_parameters():
    expected = {"from_latent.weight": (1024, 32), "from_latent.bias": (1024,),
                "output_layer.weight": (7, 64), "output_layer.bias": (7,)}
    channels = [1024, 512, 256, 128, 64]
    for level, blocks in enumerate([4, 16, 8, 4]):
        count, next_count = channels[level:level + 2]
        for block in range(blocks):
            prefix = f"blocks.{level}.{block}"
            expected[prefix + ".conv.weight"] = (count, 3, 3, 3, count)
            expected[prefix + ".conv.bias"] = (count,)
            for suffix in ["norm.weight", "norm.bias"]:
                expected[prefix + "." + suffix] = (count,)
            expected[prefix + ".mlp.0.weight"] = (count * 4, count)
            expected[prefix + ".mlp.0.bias"] = (count * 4,)
            expected[prefix + ".mlp.2.weight"] = (count, count * 4)
            expected[prefix + ".mlp.2.bias"] = (count,)
        prefix = f"blocks.{level}.{blocks}"
        expected[prefix + ".conv1.weight"] = (next_count * 8, 3, 3, 3, count)
        expected[prefix + ".conv1.bias"] = (next_count * 8,)
        expected[prefix + ".conv2.weight"] = (next_count, 3, 3, 3, next_count)
        expected[prefix + ".conv2.bias"] = (next_count,)
        expected[prefix + ".norm1.weight"] = (count,)
        expected[prefix + ".norm1.bias"] = (count,)
        expected[prefix + ".to_subdiv.weight"] = (8, count)
        expected[prefix + ".to_subdiv.bias"] = (8,)
    return expected


def check_parameters(checkpoint):
    expected = expected_parameters()
    if checkpoint.keys != set(expected):
        raise ValueError(f"Checkpoint keys differ, missing={set(expected)-checkpoint.keys}, unexpected={checkpoint.keys-set(expected)}")
    for name, shape in expected.items():
        actual = tuple(checkpoint.file.get_slice(name).get_shape())
        if actual != shape:
            raise ValueError(f"Checkpoint tensor {name} has {actual}, expected {shape}")


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--state", type=Path, default=HERE.parent / "fann-pixal3d-output" / "recovered-generated-state.npz")
    parser.add_argument("--weights", type=Path, default=HERE / "weights" / "shape_dec_next_dc_f16c32_fp16.safetensors")
    parser.add_argument("--output", type=Path, default=HERE / "output")
    parser.add_argument("--threads", type=int, default=6)
    parser.add_argument("--temporary-mib", type=int, default=64)
    args = parser.parse_args()
    if args.threads < 1 or args.temporary_mib < 1:
        raise ValueError("Threads and temporary MiB must be positive")
    torch.set_num_threads(args.threads)
    torch.set_num_interop_threads(1)
    args.output.mkdir(parents=True, exist_ok=True)
    glb_path = args.output / "Fann-Pixal3D-CPU-geometry.glb"
    if glb_path.exists():
        raise FileExistsError("Geometry output already exists, choose a different output directory")
    checkpoint = Checkpoint(args.weights)
    check_parameters(checkpoint)
    with np.load(args.state, allow_pickle=False) as state:
        features = np.asarray(state["shape_slat_feats"], dtype=np.float32)
        coords = np.asarray(state["coords"], dtype=np.int32)
        resolution = int(state["res"])
    if features.ndim != 2 or features.shape[1] != 32 or coords.shape != (len(features), 4):
        raise ValueError("Saved latent shape or coordinates do not match the decoder contract")
    if not np.isfinite(features).all() or resolution <= 0 or resolution % 16:
        raise ValueError("Saved features or resolution are invalid")
    if np.any(coords[:, 0] != 0) or np.any(coords[:, 1:] < 0) or np.any(coords[:, 1:] >= resolution // 16):
        raise ValueError("Saved coordinates do not fit the original resolution / 16 grid")
    metadata = {
        "state_sha256": digest(args.state), "weights_sha256": digest(args.weights),
        "state_resolution": resolution, "input_grid_size": resolution // 16,
        "input_voxels": len(coords), "input_coordinates_modified": False,
        "input_latents_denormalized_again": False, "checkpoint_parameters": len(checkpoint.keys),
        "torch": torch.__version__, "threads": args.threads,
        "available_physical_gib_at_start": available_memory() / 1024**3,
        "temporary_mib": args.temporary_mib,
        "precision": "FP32 entry/output/LayerNorm affine, FP16 torso boundaries, FP32 sparse-conv accumulation",
        "cuda_bitwise_equivalence": "unverified",
        "postprocessing": "raw flexible dual grid, original Pixal export frame rotation; no CuMesh fill_holes/remesh, no texture or rig",
    }
    events = []
    started = time.monotonic()

    def progress(event):
        event["memory"] = process_memory()
        events.append(event)
        print(json.dumps(event), flush=True)
        (args.output / "progress.json").write_text(json.dumps({**metadata, "events": events}, indent=2), encoding="utf-8")

    progress({"phase": "checkpoint_contract_verified", "parameters": len(checkpoint.keys)})
    decoder = Decoder(checkpoint, budget=Budget(temporary_bytes=args.temporary_mib * 1024**2), progress=progress)
    decoded, decoded_coords, subdivisions = decoder.decode(torch.from_numpy(features), coords, checkpoint_dir=args.output / "checkpoints")
    if not np.isfinite(decoded).all() or decoded.shape != (len(decoded_coords), 7):
        raise ValueError("Decoded geometry features are invalid")
    missing = checkpoint.keys - checkpoint.used
    if missing:
        raise ValueError(f"Decoder did not use all checkpoint parameters: {missing}")
    np.savez_compressed(args.output / "decoded-shape.npz", feats=decoded, coords=decoded_coords, res=resolution,
                        **{f"subdivision_{index}": value for index, value in enumerate(subdivisions)})
    progress({"phase": "shape_decoded", "voxels": len(decoded_coords), "elapsed_seconds": time.monotonic() - started})
    source = HERE.parent / "pixal3d-mac-research" / "trellmlx" / "mesh_extract.py"
    spec = importlib.util.spec_from_file_location("pixal_cpu_mesh_extract", source)
    extraction = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(extraction)
    vertices, faces = extraction.decoder_output_to_mesh(decoded, decoded_coords, resolution=resolution)
    if not len(vertices) or not len(faces) or not np.isfinite(vertices).all():
        raise ValueError("Flexible dual-grid extraction produced no valid mesh")
    # The reference to_glb transform followed by Pixal3D's final rotation
    # composes to (-x, y, -z). This is a proper rotation with no winding flip.
    vertices = vertices * np.array([-1, 1, -1], dtype=np.float32)
    mesh = trimesh.Trimesh(vertices=vertices, faces=faces, process=False)
    mesh.remove_unreferenced_vertices()
    mesh.export(glb_path)
    metadata.update({"output_vertices": len(mesh.vertices), "output_faces": len(mesh.faces),
                     "output_bounds": mesh.bounds.tolist(), "output_glb_sha256": digest(glb_path),
                     "output_glb_bytes": glb_path.stat().st_size, "elapsed_seconds": time.monotonic() - started,
                     "process_memory": process_memory()})
    (args.output / "result.json").write_text(json.dumps(metadata, indent=2), encoding="utf-8")
    progress({"phase": "geometry_exported", "vertices": len(mesh.vertices), "faces": len(mesh.faces), "output": str(glb_path)})


if __name__ == "__main__":
    main()
