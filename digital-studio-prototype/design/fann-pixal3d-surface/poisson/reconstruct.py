"""Independent screened-Poisson surface from retained Fann point positions.

The original triangle normals are deliberately unused. The point cloud gets
PCA normals and consistent tangent-plane orientation before reconstruction.
No studio asset, latent, decoder, texture, VDB file, or source cache is edited.
"""

import argparse
import ctypes
import hashlib
import json
import os
from pathlib import Path
import time

os.environ.setdefault("OMP_NUM_THREADS", "6")

import fast_simplification
import numpy as np
import open3d as o3d
import trimesh


HERE = Path(__file__).resolve().parent
SOURCE = HERE.parent.parent / "fann-pixal3d-cpu/mesh-clean-candidate/cleaned-prepared.npz"


def available_memory():
    class Status(ctypes.Structure):
        _fields_ = [("length", ctypes.c_ulong), ("load", ctypes.c_ulong)] + [
            (name, ctypes.c_ulonglong) for name in [
                "total_phys", "avail_phys", "total_page", "avail_page",
                "total_virtual", "avail_virtual", "avail_ext",
            ]
        ]
    status = Status()
    status.length = ctypes.sizeof(status)
    if not ctypes.windll.kernel32.GlobalMemoryStatusEx(ctypes.byref(status)):
        raise OSError("Cannot read physical memory")
    return status.avail_phys


def digest(path):
    return hashlib.sha256(Path(path).read_bytes()).hexdigest()


def topology(mesh):
    faces = np.asarray(mesh.faces, dtype=np.int64)
    edges = faces[:, [[0, 1], [1, 2], [2, 0]]].reshape(-1, 2)
    keys = np.minimum(edges[:, 0], edges[:, 1]) * len(mesh.vertices) + np.maximum(edges[:, 0], edges[:, 1])
    _, inverse, counts = np.unique(keys, return_inverse=True, return_counts=True)
    winding = np.bincount(inverse, weights=np.where(edges[:, 0] < edges[:, 1], 1., -1.))
    return {
        "vertices": len(mesh.vertices), "faces": len(faces),
        "canonical_duplicate_faces": int(len(faces) - len(np.unique(np.sort(faces, axis=1), axis=0))),
        "degenerate_faces": int(np.count_nonzero(mesh.area_faces <= 5e-17)),
        "boundary_edges": int(np.count_nonzero(counts == 1)),
        "nonmanifold_edges": int(np.count_nonzero(counts > 2)),
        "two_face_winding_conflicts": int(np.count_nonzero((counts == 2) & (np.abs(winding) > 1))),
        "winding_consistent": bool(mesh.is_winding_consistent),
        "watertight": bool(mesh.is_watertight), "bounds": mesh.bounds.tolist(),
    }


def distance_statistics(values):
    return {"samples": len(values), "mean": float(np.mean(values)),
            "median": float(np.median(values)), "p95": float(np.quantile(values, .95)),
            "p99": float(np.quantile(values, .99)), "maximum": float(np.max(values))}


def save_candidate(mesh, folder):
    folder.mkdir(parents=True, exist_ok=True)
    npz = folder / "surface.npz"
    glb = folder / "Fann-Poisson-surface.glb"
    np.savez_compressed(npz, vertices=np.asarray(mesh.vertices, dtype=np.float32),
                        faces=np.asarray(mesh.faces, dtype=np.uint32),
                        coordinate_frame="original decoder grid frame")
    view = mesh.copy()
    view.vertices *= np.array([-1, 1, -1])
    view.export(glb)
    return {"npz": str(npz), "glb": str(glb), "npz_sha256": digest(npz),
            "glb_sha256": digest(glb), "glb_frame": "same Pixal (-x,y,-z) export rotation"}


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--source", type=Path, default=SOURCE)
    parser.add_argument("--depth", type=int, choices=[9, 10], default=9)
    parser.add_argument("--normal-neighbors", type=int, default=20)
    parser.add_argument("--orient-neighbors", type=int, default=30)
    parser.add_argument("--density-quantile", type=float, default=.01)
    parser.add_argument("--face-budget", type=int, default=250000)
    parser.add_argument("--threads", type=int, default=6)
    parser.add_argument("--output", type=Path)
    args = parser.parse_args()
    if not 0 <= args.density_quantile < .1 or min(args.normal_neighbors, args.orient_neighbors, args.face_budget, args.threads) < 1:
        raise ValueError("Invalid reconstruction parameters")
    folder = args.output or HERE / f"depth-{args.depth}"
    folder.mkdir(parents=True, exist_ok=True)
    if (folder / "surface.npz").exists():
        raise FileExistsError("Candidate already exists; choose a new output folder")
    free_gib = available_memory() / 1024**3
    minimum = 4 if args.depth == 9 else 6
    if free_gib < minimum:
        raise RuntimeError(f"Depth {args.depth} requires at least {minimum} GiB free before this experiment, observed {free_gib:.3f}")
    started = time.monotonic()
    metadata = {
        "source": str(args.source), "source_sha256": digest(args.source),
        "open3d": o3d.__version__, "input_triangle_normals_used": False,
        "algorithm": "Open3D screened Poisson from independently estimated PCA normals",
        "depth": args.depth, "normal_neighbors": args.normal_neighbors,
        "orientation": {"method": "orient_normals_consistent_tangent_plane", "k": args.orient_neighbors,
                        "lambda_penalty": 10., "cos_alpha_tol": .5},
        "density_quantile": args.density_quantile, "poisson_scale": 1.05,
        "main_surface_uses_density_trim": False,
        "density_trim_is_separate_derivative": True,
        "crop_bbox_expansion": .0025, "requested_face_budget": args.face_budget,
        "threads": args.threads, "available_physical_gib_at_start": free_gib,
        "connected_components_forced_removed": False,
        "additional_primitive_geometry": False, "texture_or_uv_generation": False,
        "events": [],
    }

    def progress(phase, **fields):
        event = {"phase": phase, "elapsed_seconds": time.monotonic() - started, **fields}
        metadata["events"].append(event)
        (folder / "report.json").write_text(json.dumps(metadata, indent=2), encoding="utf-8")
        print(json.dumps(event), flush=True)

    with np.load(args.source, allow_pickle=False) as source:
        points = np.asarray(source["vertices"], dtype=np.float64)
    if not np.isfinite(points).all() or points.ndim != 2 or points.shape[1] != 3:
        raise ValueError("Source point positions are invalid")
    original_count = len(points)
    points = np.unique(points, axis=0)
    cloud = o3d.geometry.PointCloud(o3d.utility.Vector3dVector(points))
    tree = o3d.geometry.KDTreeFlann(cloud)
    sample = points[np.linspace(0, len(points) - 1, min(3000, len(points))).astype(int)]
    radii = []
    for point in sample:
        _, _, squared_distances = tree.search_knn_vector_3d(point, args.normal_neighbors)
        radii.append(np.sqrt(squared_distances[-1]))
    metadata["normal_neighborhood_radius_statistics"] = distance_statistics(np.asarray(radii))
    progress("points_loaded", original_points=original_count, unique_points=len(points))
    cloud.estimate_normals(search_param=o3d.geometry.KDTreeSearchParamKNN(knn=args.normal_neighbors),
                           fast_normal_computation=False)
    progress("pca_normals_estimated")
    cloud.orient_normals_consistent_tangent_plane(args.orient_neighbors, lambda_penalty=10., cos_alpha_tol=.5)
    normals = np.asarray(cloud.normals)
    radial = points - np.median(points, axis=0)
    orientation_score = float(np.median(np.sum(radial * normals, axis=1)))
    flipped = orientation_score < 0
    if flipped:
        normals[:] *= -1
    metadata["radial_normal_orientation"] = {"median_dot_before": orientation_score, "global_flip": flipped}
    o3d.io.write_point_cloud(str(folder / "pca-oriented-points.ply"), cloud)
    progress("normals_oriented", global_flip=flipped)
    surface, densities = o3d.geometry.TriangleMesh.create_from_point_cloud_poisson(
        cloud, depth=args.depth, width=0, scale=1.05, linear_fit=False, n_threads=args.threads)
    densities = np.asarray(densities)
    raw = trimesh.Trimesh(vertices=np.asarray(surface.vertices), faces=np.asarray(surface.triangles), process=False)
    metadata["raw_poisson"] = topology(raw)
    metadata["raw_poisson_files"] = save_candidate(raw, folder / "untrimmed")
    progress("poisson_completed", vertices=len(surface.vertices), faces=len(surface.triangles))
    bbox = o3d.geometry.AxisAlignedBoundingBox(points.min(axis=0) - .0025, points.max(axis=0) + .0025)
    cropped = surface.crop(bbox)
    cropped.remove_duplicated_triangles()
    cropped.remove_degenerate_triangles()
    cropped.remove_unreferenced_vertices()
    prepared = trimesh.Trimesh(vertices=np.asarray(cropped.vertices), faces=np.asarray(cropped.triangles), process=False)
    metadata["bbox_cropped_surface"] = topology(prepared)
    metadata["bbox_cropped_files"] = save_candidate(prepared, folder / "bbox-cropped")
    threshold = float(np.quantile(densities, args.density_quantile))
    removed = densities < threshold
    density_surface = o3d.geometry.TriangleMesh(surface)
    density_surface.remove_vertices_by_mask(removed)
    density_surface = density_surface.crop(bbox)
    density_surface.remove_duplicated_triangles()
    density_surface.remove_degenerate_triangles()
    density_surface.remove_unreferenced_vertices()
    trimmed = trimesh.Trimesh(vertices=np.asarray(density_surface.vertices), faces=np.asarray(density_surface.triangles), process=False)
    metadata["density_trim"] = {"threshold": threshold, "vertices_removed_by_density": int(removed.sum()),
                                "densities_min": float(densities.min()), "densities_max": float(densities.max())}
    metadata["trimmed_surface"] = topology(trimmed)
    metadata["density_trimmed_files"] = save_candidate(trimmed, folder / "density-trimmed")
    progress("density_derivative_saved", vertices=len(trimmed.vertices), faces=len(trimmed.faces))
    # The main candidate keeps low-density reconstructed face/forehead patches.
    # Density clipping remains a separate viewable derivative.
    np.savez_compressed(folder / "before-qem.npz", vertices=np.asarray(prepared.vertices, dtype=np.float32),
                        faces=np.asarray(prepared.faces, dtype=np.uint32))
    qem_calls = 0
    if len(prepared.faces) > args.face_budget:
        qem_calls = 1
        reduced_vertices, reduced_faces = fast_simplification.simplify(
            np.asarray(prepared.vertices, dtype=np.float64), np.asarray(prepared.faces, dtype=np.int32),
            target_count=args.face_budget, agg=7., preserve_border=True)
        final = trimesh.Trimesh(vertices=reduced_vertices, faces=reduced_faces, process=False)
    else:
        final = prepared.copy()
    final.update_faces(final.unique_faces())
    final.update_faces(final.nondegenerate_faces(height=1e-9))
    final.remove_unreferenced_vertices()
    trimesh.repair.fix_normals(final, multibody=True)
    metadata["final_surface"] = topology(final)
    metadata["qem"] = {"calls": qem_calls, "backend": "fast_simplification 0.2.0 direct",
                       "target_count": args.face_budget, "agg": 7., "preserve_border": True,
                       "target_reached": len(final.faces) <= args.face_budget}
    candidate_points = o3d.geometry.PointCloud(o3d.utility.Vector3dVector(np.asarray(final.vertices)))
    distances = np.asarray(cloud.compute_point_cloud_distance(candidate_points))
    metadata["input_point_to_surface_vertex_distance"] = {
        "metric": "nearest-vertex distances, not exact surface distances",
        **distance_statistics(distances),
    }
    metadata["files"] = save_candidate(final, folder)
    metadata["source_sha256_after"] = digest(args.source)
    metadata["source_unchanged"] = metadata["source_sha256_after"] == metadata["source_sha256"]
    progress("candidate_exported", vertices=len(final.vertices), faces=len(final.faces))


if __name__ == "__main__":
    main()
