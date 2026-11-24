"""Preserve the raw decoded geometry while testing a moderate QEM reduction.

All outputs stay under this experiment directory. The raw decoder asset,
neural caches, textures and studio assets are read-only inputs.
"""

import argparse
import gc
import hashlib
import json
from pathlib import Path
import time

import fast_simplification
import numpy as np
import trimesh


HERE = Path(__file__).resolve().parent
SOURCE = HERE.parents[1] / "fann-pixal3d-cpu/output/Fann-Pixal3D-CPU-geometry.glb"


def digest(path):
    value = hashlib.sha256()
    with Path(path).open("rb") as stream:
        for chunk in iter(lambda: stream.read(4 * 1024**2), b""):
            value.update(chunk)
    return value.hexdigest()


def topology(mesh):
    faces = np.asarray(mesh.faces, dtype=np.int64)
    edges = faces[:, [[0, 1], [1, 2], [2, 0]]].reshape(-1, 2)
    keys = np.minimum(edges[:, 0], edges[:, 1]) * len(mesh.vertices) + np.maximum(edges[:, 0], edges[:, 1])
    _, inverse, counts = np.unique(keys, return_inverse=True, return_counts=True)
    winding = np.bincount(inverse, weights=np.where(edges[:, 0] < edges[:, 1], 1., -1.))
    return {
        "vertices": len(mesh.vertices), "faces": len(faces),
        "boundary_edges": int(np.count_nonzero(counts == 1)),
        "nonmanifold_edges": int(np.count_nonzero(counts > 2)),
        "two_face_winding_conflicts": int(np.count_nonzero((counts == 2) & (np.abs(winding) > 1))),
        "bounds": mesh.bounds.tolist(),
    }


def clean(mesh):
    before = len(mesh.faces)
    canonical = np.sort(np.asarray(mesh.faces, dtype=np.uint32), axis=1)
    _, first = np.unique(canonical, axis=0, return_index=True)
    keep = np.zeros(before, dtype=bool)
    keep[first] = True
    del canonical, first
    duplicate_count = before - int(keep.sum())
    mesh.update_faces(keep)
    del keep
    # Chunking avoids caching multi-million-triangle normal/area arrays.
    faces = np.asarray(mesh.faces)
    vertices = np.asarray(mesh.vertices)
    keep = np.ones(len(faces), dtype=bool)
    for start in range(0, len(faces), 250000):
        block = faces[start:start + 250000]
        a = vertices[block[:, 1]] - vertices[block[:, 0]]
        b = vertices[block[:, 2]] - vertices[block[:, 0]]
        cross = np.cross(a, b)
        keep[start:start + len(block)] = np.einsum("ij,ij->i", cross, cross) > 1e-32
    degenerate_count = len(faces) - int(keep.sum())
    mesh.update_faces(keep)
    mesh.remove_unreferenced_vertices()
    mesh._cache.clear()
    gc.collect()
    return {"canonical_duplicates_removed": duplicate_count,
            "degenerate_faces_removed": degenerate_count,
            "degenerate_squared_double_area_threshold": 1e-32,
            "vertex_positions_moved": False}


def save(mesh, folder):
    folder.mkdir(parents=True, exist_ok=True)
    cache = folder / "surface.npz"
    glb = folder / "Fann-raw-preserved.glb"
    np.savez_compressed(cache, vertices=np.asarray(mesh.vertices, dtype=np.float32),
                        faces=np.asarray(mesh.faces, dtype=np.uint32),
                        coordinate_frame="original decoder grid frame")
    # The derived surface has no authored colors. Constructing a fresh visual
    # also avoids copying stale default face colors after component removal.
    view = trimesh.Trimesh(vertices=np.asarray(mesh.vertices) * np.array([-1., 1., -1.]),
                           faces=np.asarray(mesh.faces), process=False)
    view.export(glb)
    return {"npz": str(cache), "glb": str(glb), "npz_sha256": digest(cache),
            "glb_sha256": digest(glb), "glb_bytes": glb.stat().st_size}


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--source", type=Path, default=SOURCE)
    parser.add_argument("--target", type=int, default=2000000)
    parser.add_argument("--agg", type=float, default=3.)
    parser.add_argument("--output", type=Path, default=HERE / "raw-preserve-2m")
    args = parser.parse_args()
    if (args.output / "report.json").exists():
        raise FileExistsError("Choose a new experiment directory")
    args.output.mkdir(parents=True, exist_ok=True)
    started = time.monotonic()
    report = {"source": str(args.source), "source_sha256": digest(args.source),
              "backend": "fast_simplification 0.2.0 direct CPU QEM", "target_faces": args.target,
              "agg": args.agg, "preserve_border": True, "normal_repair_before_qem": False,
              "additional_geometry": False, "uv_or_texture_generation": False,
              "events": []}

    def progress(phase, **fields):
        event = {"phase": phase, "elapsed_seconds": time.monotonic() - started, **fields}
        report["events"].append(event)
        (args.output / "report.json").write_text(json.dumps(report, indent=2), encoding="utf-8")
        print(json.dumps(event), flush=True)

    mesh = trimesh.load(args.source, force="mesh", process=False)
    mesh.vertices *= np.array([-1., 1., -1.])
    progress("raw_loaded", vertices=len(mesh.vertices), faces=len(mesh.faces))
    report["raw_topology"] = topology(mesh)
    progress("raw_topology_recorded", **report["raw_topology"])
    report["raw_cleanup"] = clean(mesh)
    report["raw_clean_topology"] = topology(mesh)
    progress("raw_cleaned", **report["raw_cleanup"], **report["raw_clean_topology"])
    report["raw_clean_files"] = save(mesh, args.output / "raw-clean")
    progress("raw_clean_saved", **report["raw_clean_files"])
    qem_started = time.monotonic()
    vertices, faces = fast_simplification.simplify(
        np.asarray(mesh.vertices, dtype=np.float64), np.asarray(mesh.faces, dtype=np.int32),
        target_count=args.target, agg=args.agg, preserve_border=True)
    report["qem_seconds"] = time.monotonic() - qem_started
    progress("qem_returned", vertices=len(vertices), faces=len(faces), seconds=report["qem_seconds"])
    candidate = trimesh.Trimesh(vertices=vertices, faces=faces, process=False)
    report["qem_cleanup"] = clean(candidate)
    report["candidate_topology"] = topology(candidate)
    report["qem_target_reached"] = len(candidate.faces) <= args.target
    report["candidate_files"] = save(candidate, args.output)
    report["source_sha256_after"] = digest(args.source)
    report["source_unchanged"] = report["source_sha256_after"] == report["source_sha256"]
    progress("candidate_saved", **report["candidate_topology"], **report["candidate_files"])


if __name__ == "__main__":
    main()
