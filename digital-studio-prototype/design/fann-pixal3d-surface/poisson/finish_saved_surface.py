"""Finish an already reconstructed Poisson surface from its before-QEM cache."""

import argparse
import json
from pathlib import Path
import time

import fast_simplification
import numpy as np
import open3d as o3d
import trimesh

from reconstruct import digest, distance_statistics, save_candidate, topology


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("folder", type=Path)
    args = parser.parse_args()
    started = time.monotonic()
    report_path = args.folder / "report.json"
    report = json.loads(report_path.read_text(encoding="utf-8"))
    if digest(report["source"]) != report["source_sha256"]:
        raise ValueError("Point-position source changed after reconstruction")
    with np.load(args.folder / "before-qem.npz", allow_pickle=False) as cached:
        vertices = np.asarray(cached["vertices"], dtype=np.float64)
        faces = np.asarray(cached["faces"], dtype=np.int32)
    prepared = trimesh.Trimesh(vertices=vertices, faces=faces, process=False)
    target = report["requested_face_budget"]
    calls = 0
    if len(faces) > target:
        calls = 1
        vertices, faces = fast_simplification.simplify(vertices, faces, target_count=target,
                                                      agg=7., preserve_border=True)
    final = trimesh.Trimesh(vertices=vertices, faces=faces, process=False)
    final.update_faces(final.unique_faces())
    final.update_faces(final.nondegenerate_faces(height=1e-9))
    final.remove_unreferenced_vertices()
    trimesh.repair.fix_normals(final, multibody=True)
    with np.load(report["source"], allow_pickle=False) as source:
        points = np.unique(np.asarray(source["vertices"], dtype=np.float64), axis=0)
    cloud = o3d.geometry.PointCloud(o3d.utility.Vector3dVector(points))
    candidate = o3d.geometry.PointCloud(o3d.utility.Vector3dVector(np.asarray(final.vertices)))
    distances = np.asarray(cloud.compute_point_cloud_distance(candidate))
    report["final_surface"] = topology(final)
    report["qem"] = {"calls_in_this_finalization": calls, "target_count": target, "agg": 7.,
                     "preserve_border": True, "target_reached": len(final.faces) <= target}
    report["input_point_to_surface_vertex_distance"] = {
        "metric": "nearest-vertex distance, not exact surface distance", **distance_statistics(distances),
    }
    report["finalization_recovery"] = {
        "reused": "before-qem.npz; PCA normals and Poisson were not recomputed",
        "previous_failure": "networkx absent during normal repair after an unsaved QEM result",
        "prior_qem_calls": 1, "recovery_qem_calls": calls,
    }
    report["files"] = save_candidate(final, args.folder)
    report["source_sha256_after"] = digest(report["source"])
    report["source_unchanged"] = report["source_sha256_after"] == report["source_sha256"]
    event = {"phase": "candidate_exported_from_saved_surface", "vertices": len(final.vertices),
             "faces": len(final.faces), "finalization_seconds": time.monotonic() - started}
    report["events"].append(event)
    report_path.write_text(json.dumps(report, indent=2), encoding="utf-8")
    print(json.dumps(event), flush=True)


if __name__ == "__main__":
    main()
