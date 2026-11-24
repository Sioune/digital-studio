"""CPU face-corner splitting corresponding to CuMesh non-manifold repair.

Only exact-two-face edges connect face corners. Positions and all faces are
retained by the splitting step. Coincident vertices are deliberately kept
separate afterwards. Small-component removal and QEM have separate saved
intermediates so their effect can be inspected independently.
"""

import argparse
import gc
import json
from pathlib import Path
import time

import fast_simplification
import numpy as np
from scipy.sparse import csr_matrix
from scipy.sparse.csgraph import breadth_first_order, connected_components
import trimesh

from raw_clean_qem import clean, digest, save, topology


HERE = Path(__file__).resolve().parent
SOURCE = HERE / "raw-preserve-2m/raw-clean/surface.npz"
REFERENCES = {
    "repair_and_orientation": "https://github.com/JeffreyXiang/CuMesh/blob/main/src/clean_up.cu",
    "manifold_face_adjacency": "https://github.com/JeffreyXiang/CuMesh/blob/main/src/connectivity.cu",
    "reference_export_pipeline": "https://github.com/microsoft/TRELLIS.2/blob/main/o-voxel/o_voxel/postprocess.py",
}


def exact_two_edges(mesh):
    faces = np.asarray(mesh.faces, dtype=np.int64)
    flat = faces.reshape(-1)
    edge_ids = np.arange(len(flat), dtype=np.int64)
    end_ids = (edge_ids // 3) * 3 + (edge_ids % 3 + 1) % 3
    starts = flat
    ends = flat[end_ids]
    keys = np.minimum(starts, ends) * len(mesh.vertices) + np.maximum(starts, ends)
    order = np.argsort(keys, kind="stable")
    sorted_keys = keys[order]
    group_starts = np.flatnonzero(np.r_[True, sorted_keys[1:] != sorted_keys[:-1]])
    counts = np.diff(np.r_[group_starts, len(sorted_keys)])
    exact_starts = group_starts[counts == 2]
    first = order[exact_starts]
    second = order[exact_starts + 1]
    statistics = {"boundary_edges": int(np.count_nonzero(counts == 1)),
                  "exact_two_face_edges": len(first),
                  "nonmanifold_edges": int(np.count_nonzero(counts > 2))}
    return first, second, statistics


def split_nonmanifold_vertices(mesh, first, second):
    faces = np.asarray(mesh.faces, dtype=np.int64)
    flat = faces.reshape(-1)
    first_end = (first // 3) * 3 + (first % 3 + 1) % 3
    second_end = (second // 3) * 3 + (second % 3 + 1) % 3
    first_low = flat[first] < flat[first_end]
    second_low = flat[second] < flat[second_end]
    rows = np.concatenate([np.where(first_low, first, first_end),
                           np.where(first_low, first_end, first)])
    columns = np.concatenate([np.where(second_low, second, second_end),
                              np.where(second_low, second_end, second)])
    graph = csr_matrix((np.ones(len(rows), dtype=np.uint8), (rows, columns)),
                       shape=(len(flat), len(flat)))
    del rows, columns
    vertex_count, labels = connected_components(graph, directed=False, return_labels=True)
    del graph
    first_corner = np.full(vertex_count, len(flat), dtype=np.int64)
    np.minimum.at(first_corner, labels, np.arange(len(flat), dtype=np.int64))
    vertices = np.asarray(mesh.vertices)[flat[first_corner]]
    result = trimesh.Trimesh(vertices=vertices, faces=labels.reshape(-1, 3), process=False)
    return result, {"vertices_before": len(mesh.vertices), "vertices_after": len(result.vertices),
                    "faces_before": len(faces), "faces_after": len(result.faces),
                    "faces_removed": 0, "positions_moved": False,
                    "coincident_vertices_merged": False}


def component_cleanup(mesh, first, second, minimum_area):
    rows, columns = first // 3, second // 3
    graph = csr_matrix((np.ones(len(rows), dtype=np.uint8), (rows, columns)),
                       shape=(len(mesh.faces), len(mesh.faces)))
    component_count, labels = connected_components(graph, directed=False, return_labels=True)
    areas = np.zeros(len(mesh.faces), dtype=np.float64)
    faces, vertices = np.asarray(mesh.faces), np.asarray(mesh.vertices)
    for start in range(0, len(faces), 250000):
        block = faces[start:start + 250000]
        cross = np.cross(vertices[block[:, 1]] - vertices[block[:, 0]],
                         vertices[block[:, 2]] - vertices[block[:, 0]])
        areas[start:start + len(block)] = .5 * np.linalg.norm(cross, axis=1)
    component_areas = np.bincount(labels, weights=areas, minlength=component_count)
    keep = component_areas[labels] >= minimum_area
    stats = {"components_before": int(component_count),
             "components_retained": int(np.count_nonzero(component_areas >= minimum_area)),
             "faces_removed": int(np.count_nonzero(~keep)),
             "surface_area_removed": float(areas[~keep].sum()),
             "surface_area_retained": float(areas[keep].sum()),
             "minimum_component_area": minimum_area,
             "largest_component_area": float(component_areas.max())}
    mesh.update_faces(keep)
    mesh.remove_unreferenced_vertices()
    return stats


def orient_by_shared_edges(mesh):
    first, second, edge_stats = exact_two_edges(mesh)
    faces = np.asarray(mesh.faces, dtype=np.int64)
    flat = faces.reshape(-1)
    first_end = first // 3 * 3 + (first % 3 + 1) % 3
    second_end = second // 3 * 3 + (second % 3 + 1) % 3
    first_low = flat[first] < flat[first_end]
    second_low = flat[second] < flat[second_end]
    weights = np.where(first_low == second_low, -1, 1).astype(np.int8)
    rows, columns = first // 3, second // 3
    # Symmetric weights encode the relative orientation between face pairs.
    graph = csr_matrix((np.r_[weights, weights],
                        (np.r_[rows, columns], np.r_[columns, rows])),
                       shape=(len(faces), len(faces)))
    count, labels = connected_components(graph, directed=False, return_labels=True)
    grouped = np.argsort(labels, kind="stable")
    boundaries = np.r_[0, np.cumsum(np.bincount(labels, minlength=count))]
    flip = np.zeros(len(faces), dtype=bool)
    for component in range(count):
        nodes = grouped[boundaries[component]:boundaries[component + 1]]
        if len(nodes) < 2:
            continue
        local = graph[nodes][:, nodes]
        order, predecessor = breadth_first_order(local, i_start=0, directed=False, return_predecessors=True)
        valid = predecessor >= 0
        relative = np.ones(len(nodes), dtype=np.int8)
        relative[valid] = np.asarray(local[np.flatnonzero(valid), predecessor[valid]]).reshape(-1)
        signs = np.ones(len(nodes), dtype=np.int8)
        for node in order[1:]:
            signs[node] = signs[predecessor[node]] * relative[node]
        flip[nodes] = signs < 0
    faces[flip] = faces[flip][:, [0, 2, 1]]
    mesh.faces = faces
    conflicts = np.count_nonzero((flip[rows] == flip[columns]) != (weights > 0))
    return {"components": int(count), "faces_flipped": int(flip.sum()),
            "remaining_shared_edge_orientation_conflicts": int(conflicts),
            "outward_volume_orientation_forced": False, **edge_stats}


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--source", type=Path, default=SOURCE)
    parser.add_argument("--target", type=int, default=2000000)
    parser.add_argument("--agg", type=float, default=3.)
    parser.add_argument("--minimum-component-area", type=float, default=1e-5)
    parser.add_argument("--output", type=Path, default=HERE / "raw-manifold-2m")
    parser.add_argument("--resume-saved-before-qem", action="store_true")
    args = parser.parse_args()
    if (args.output / "report.json").exists() and not args.resume_saved_before_qem:
        raise FileExistsError("Choose a new output directory")
    args.output.mkdir(parents=True, exist_ok=True)
    started = time.monotonic()
    report = {"source": str(args.source), "source_sha256": digest(args.source),
              "source_references": REFERENCES,
              "repair_semantics": "face-corner components connected only across exact-two-face edges",
              "target_faces": args.target, "agg": args.agg, "preserve_border": True,
              "holes_filled": False, "texture_or_uv_generation": False, "events": []}
    if args.resume_saved_before_qem:
        report = json.loads((args.output / "report.json").read_text(encoding="utf-8"))
        report["recovery"] = {
            "reused": "saved before-qem/surface.npz",
            "prior_failure": "Trimesh copied stale default face-color cache during GLB export",
            "raw_split_recomputed": False, "prior_qem_calls": 0,
            "elapsed_times_after_recovery": "relative to this recovery process start",
        }

    def progress(phase, **fields):
        event = {"phase": phase, "elapsed_seconds": time.monotonic() - started, **fields}
        report["events"].append(event)
        (args.output / "report.json").write_text(json.dumps(report, indent=2), encoding="utf-8")
        print(json.dumps(event), flush=True)

    if args.resume_saved_before_qem:
        with np.load(args.output / "before-qem/surface.npz", allow_pickle=False) as cache:
            repaired = trimesh.Trimesh(vertices=np.asarray(cache["vertices"], dtype=np.float64),
                                      faces=np.asarray(cache["faces"], dtype=np.int64), process=False)
        report["component_cleanup"] = {
            "faces_before": report["split_repair"]["faces_after"],
            "faces_retained": len(repaired.faces),
            "faces_removed": report["split_repair"]["faces_after"] - len(repaired.faces),
            "minimum_component_area": args.minimum_component_area,
            "component_area_details": "not retained before the GLB export failure",
        }
        progress("before_qem_cache_recovered", vertices=len(repaired.vertices), faces=len(repaired.faces))
    else:
        with np.load(args.source, allow_pickle=False) as cache:
            mesh = trimesh.Trimesh(vertices=np.asarray(cache["vertices"], dtype=np.float64),
                                   faces=np.asarray(cache["faces"], dtype=np.int64), process=False)
        progress("source_loaded", vertices=len(mesh.vertices), faces=len(mesh.faces))
        first, second, stats = exact_two_edges(mesh)
        progress("exact_two_edges_found", **stats)
        repaired, repair_stats = split_nonmanifold_vertices(mesh, first, second)
        del mesh
        gc.collect()
        report["split_repair"] = repair_stats
        report["split_only_files"] = save(repaired, args.output / "split-only")
        progress("split_repair_saved", **repair_stats, **report["split_only_files"])
        report["component_cleanup"] = component_cleanup(repaired, first, second, args.minimum_component_area)
        del first, second
        gc.collect()
        progress("component_cleanup_completed", **report["component_cleanup"])
    report["before_qem_topology"] = topology(repaired)
    report["before_qem_files"] = save(repaired, args.output / "before-qem")
    progress("small_components_removed", **report["component_cleanup"], **report["before_qem_topology"])
    if len(repaired.faces) > args.target:
        vertices, faces = fast_simplification.simplify(
            np.asarray(repaired.vertices, dtype=np.float64), np.asarray(repaired.faces, dtype=np.int32),
            target_count=args.target, agg=args.agg, preserve_border=True)
        candidate = trimesh.Trimesh(vertices=vertices, faces=faces, process=False)
        report["qem_calls"] = 1
    else:
        candidate = repaired.copy()
        report["qem_calls"] = 0
    del repaired
    gc.collect()
    progress("qem_returned", vertices=len(candidate.vertices), faces=len(candidate.faces))
    report["post_qem_cleanup"] = clean(candidate)
    first, second, stats = exact_two_edges(candidate)
    candidate, report["post_qem_split"] = split_nonmanifold_vertices(candidate, first, second)
    report["post_qem_component_cleanup"] = component_cleanup(candidate, first, second, args.minimum_component_area)
    del first, second
    gc.collect()
    report["orientation"] = orient_by_shared_edges(candidate)
    report["candidate_topology"] = topology(candidate)
    report["candidate_files"] = save(candidate, args.output)
    report["source_sha256_after"] = digest(args.source)
    report["source_unchanged"] = report["source_sha256"] == report["source_sha256_after"]
    progress("candidate_saved", **report["candidate_topology"], **report["candidate_files"])


if __name__ == "__main__":
    main()
