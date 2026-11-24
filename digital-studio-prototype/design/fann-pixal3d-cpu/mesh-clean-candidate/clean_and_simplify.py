"""Review a derived cleanup of the prepared mesh without touching its source.

The source cache already came from a direct fast_simplification 250k request
that retained 922,038 faces. This experiment deduplicates that cache, removes
degenerate triangles, fixes winding where supported, and makes one further
direct fast_simplification request. It does not load the original raw mesh,
generate UVs or textures, or replace any studio asset.
"""

import ctypes
import gc
import hashlib
import json
import os
from pathlib import Path
import time

os.environ.setdefault("OMP_NUM_THREADS", "1")

import fast_simplification
import numpy as np
from scipy.spatial import cKDTree
import trimesh


HERE = Path(__file__).resolve().parent
SOURCE = HERE.parent / "output" / "texture" / "prepared-mesh.npz"
MINIMUM_FREE = 3 * 1024**3


class MemoryStatus(ctypes.Structure):
    _fields_ = [
        ("length", ctypes.c_ulong), ("load", ctypes.c_ulong),
        ("total_phys", ctypes.c_ulonglong), ("avail_phys", ctypes.c_ulonglong),
        ("total_page", ctypes.c_ulonglong), ("avail_page", ctypes.c_ulonglong),
        ("total_virtual", ctypes.c_ulonglong), ("avail_virtual", ctypes.c_ulonglong),
        ("avail_ext", ctypes.c_ulonglong),
    ]


def free_memory():
    status = MemoryStatus()
    status.length = ctypes.sizeof(status)
    if not ctypes.windll.kernel32.GlobalMemoryStatusEx(ctypes.byref(status)):
        raise OSError("Could not read available physical memory")
    return status.avail_phys


def require_memory(phase):
    available = free_memory()
    if available < MINIMUM_FREE:
        raise RuntimeError(f"{phase}: available memory {available / 1024**3:.3f} GiB is below 3 GiB")
    return available / 1024**3


def digest(path):
    return hashlib.sha256(Path(path).read_bytes()).hexdigest()


def topology(mesh):
    faces = np.asarray(mesh.faces, dtype=np.int64)
    canonical = np.sort(faces, axis=1)
    duplicate_count = len(faces) - len(np.unique(canonical, axis=0))
    edges = faces[:, [[0, 1], [1, 2], [2, 0]]].reshape(-1, 2)
    edge_keys = np.minimum(edges[:, 0], edges[:, 1]) * len(mesh.vertices) + np.maximum(edges[:, 0], edges[:, 1])
    _, inverse, counts = np.unique(edge_keys, return_inverse=True, return_counts=True)
    direction = np.where(edges[:, 0] < edges[:, 1], 1.0, -1.0)
    orientation_sum = np.bincount(inverse, weights=direction)
    result = {
        "vertices": len(mesh.vertices),
        "faces": len(faces),
        "canonical_duplicate_faces": int(duplicate_count),
        "degenerate_faces": int(np.count_nonzero(mesh.area_faces <= 5e-17)),
        "boundary_edges": int(np.count_nonzero(counts == 1)),
        "nonmanifold_edges": int(np.count_nonzero(counts > 2)),
        "two_face_winding_conflict_edges": int(np.count_nonzero((counts == 2) & (np.abs(orientation_sum) > 1))),
        "winding_consistent": bool(mesh.is_winding_consistent),
        "watertight": bool(mesh.is_watertight),
        "bounds": mesh.bounds.tolist(),
    }
    return result


def remove_duplicate_and_degenerate(mesh):
    faces = np.asarray(mesh.faces)
    _, first = np.unique(np.sort(faces, axis=1), axis=0, return_index=True)
    keep = np.zeros(len(faces), dtype=bool)
    keep[first] = True
    mesh.update_faces(keep)
    mesh.update_faces(mesh.area_faces > 5e-17)
    mesh.remove_unreferenced_vertices()


def nearest_vertex_error(before, after):
    """Bidirectional vertex distances, not a surface Hausdorff measurement."""
    result = {
        "metric": "bidirectional nearest-vertex distance in the normalized decoder frame",
        "surface_hausdorff": "not measured; nearest vertices give an upper bound to target-surface distance",
    }
    for label, query, target in [
        ("source_to_candidate", before, after),
        ("candidate_to_source", after, before),
    ]:
        distances, _ = cKDTree(target).query(query, k=1, workers=1)
        result[label] = {
            "samples": len(distances),
            "mean": float(distances.mean()),
            "rms": float(np.sqrt(np.mean(distances**2))),
            "median": float(np.median(distances)),
            "p95": float(np.quantile(distances, .95)),
            "p99": float(np.quantile(distances, .99)),
            "maximum": float(distances.max()),
        }
    return result


def save_mesh(mesh, name):
    cache_path = HERE / f"{name}.npz"
    if cache_path.exists():
        raise FileExistsError(f"Derived output already exists: {cache_path.name}")
    np.savez_compressed(cache_path, vertices=np.asarray(mesh.vertices, dtype=np.float32),
                        faces=np.asarray(mesh.faces, dtype=np.uint32),
                        coordinate_frame="decoder grid frame; unrotated")
    exported = mesh.copy()
    exported.vertices *= np.array([-1, 1, -1])
    glb_path = HERE / f"{name}.glb"
    exported.export(glb_path)
    return {"npz": str(cache_path), "glb": str(glb_path),
            "glb_frame": "original Pixal export rotation (-x,y,-z)",
            "npz_sha256": digest(cache_path), "glb_sha256": digest(glb_path)}


def main():
    started = time.monotonic()
    initial_free = require_memory("before loading prepared cache")
    source_hash = digest(SOURCE)
    with np.load(SOURCE, allow_pickle=False) as cache:
        vertices = np.asarray(cache["vertices"], dtype=np.float64)
        faces = np.asarray(cache["faces"], dtype=np.int64)
        source_details = json.loads(str(cache["details"]))
        original_budget = int(cache["face_budget"])
    original_vertices = vertices.copy()
    mesh = trimesh.Trimesh(vertices=vertices, faces=faces, process=False)
    report = {
        "source": str(SOURCE), "source_sha256": source_hash,
        "source_backend": "fast_simplification 0.2.0 direct CPU QEM, confirmed by prepared-cache details",
        "source_requested_face_budget": original_budget,
        "source_details": source_details,
        "available_physical_gib_at_start": initial_free,
        "degenerate_area_threshold": 5e-17,
        "connected_components_removed": False,
        "uv_or_texture_generation": False,
        "stages": {},
    }

    def record(phase, values):
        report["stages"][phase] = values
        (HERE / "report.json").write_text(json.dumps(report, indent=2), encoding="utf-8")
        print(json.dumps({"phase": phase, **values}), flush=True)

    record("original_prepared", topology(mesh))
    remove_duplicate_and_degenerate(mesh)
    record("deduplicated", topology(mesh))
    require_memory("before fixing normals")
    trimesh.repair.fix_normals(mesh, multibody=True)
    record("normals_fixed", topology(mesh))
    report["cleanup_position_error"] = nearest_vertex_error(original_vertices, np.asarray(mesh.vertices))
    report["cleanup_files"] = save_mesh(mesh, "cleaned-prepared")
    cleaned_vertices = np.asarray(mesh.vertices).copy()
    gc.collect()
    available_before_qem = require_memory("before direct QEM")
    qem_started = time.monotonic()
    out_vertices, out_faces = fast_simplification.simplify(
        np.asarray(mesh.vertices, dtype=np.float64),
        np.asarray(mesh.faces, dtype=np.int32),
        target_count=250000, agg=7.0, preserve_border=False,
    )
    simplified = trimesh.Trimesh(vertices=out_vertices, faces=out_faces, process=False)
    record("direct_qem_raw", topology(simplified))
    remove_duplicate_and_degenerate(simplified)
    trimesh.repair.fix_normals(simplified, multibody=True)
    record("direct_qem_cleaned", topology(simplified))
    report["qem"] = {
        "requested_target_faces": 250000, "aggressiveness": 7.0,
        "preserve_border": False, "calls": 1,
        "actual_faces": len(simplified.faces),
        "target_reached": len(simplified.faces) <= 250000,
        "elapsed_seconds": time.monotonic() - qem_started,
        "available_physical_gib_before": available_before_qem,
    }
    report["qem_position_error_from_cleaned"] = nearest_vertex_error(cleaned_vertices, np.asarray(simplified.vertices))
    report["qem_position_error_from_original"] = nearest_vertex_error(original_vertices, np.asarray(simplified.vertices))
    report["qem_files"] = save_mesh(simplified, "cleaned-qem-250k")
    report["source_sha256_after"] = digest(SOURCE)
    report["source_unchanged"] = report["source_sha256_after"] == source_hash
    report["elapsed_seconds"] = time.monotonic() - started
    (HERE / "report.json").write_text(json.dumps(report, indent=2), encoding="utf-8")
    print(json.dumps({"phase": "complete", "source_unchanged": report["source_unchanged"],
                      "qem": report["qem"], "report": str(HERE / "report.json")}), flush=True)


if __name__ == "__main__":
    main()
