"""Inspect actual boundary components near the raw-decoded forehead."""

import argparse
import json
from pathlib import Path

import numpy as np
from scipy.sparse import csr_matrix
from scipy.sparse.csgraph import connected_components


HERE = Path(__file__).resolve().parent


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--source", type=Path, default=HERE / "raw-manifold-2m/surface.npz")
    parser.add_argument("--output", type=Path, default=HERE / "raw-manifold-2m/boundary-analysis")
    args = parser.parse_args()
    args.output.mkdir(parents=True, exist_ok=True)
    with np.load(args.source, allow_pickle=False) as cache:
        vertices = np.asarray(cache["vertices"], dtype=np.float64)
        faces = np.asarray(cache["faces"], dtype=np.int64)
    edges = faces[:, [[0, 1], [1, 2], [2, 0]]].reshape(-1, 2)
    keys = np.minimum(edges[:, 0], edges[:, 1]) * len(vertices) + np.maximum(edges[:, 0], edges[:, 1])
    order = np.argsort(keys, kind="stable")
    sorted_keys = keys[order]
    starts = np.flatnonzero(np.r_[True, sorted_keys[1:] != sorted_keys[:-1]])
    counts = np.diff(np.r_[starts, len(sorted_keys)])
    boundary = edges[order[starts[counts == 1]]]
    del edges, keys, order, sorted_keys, starts, counts
    active, remap = np.unique(boundary, return_inverse=True)
    local_edges = remap.reshape(-1, 2)
    graph = csr_matrix((np.ones(len(local_edges), dtype=np.uint8),
                        (local_edges[:, 0], local_edges[:, 1])), shape=(len(active), len(active)))
    component_count, labels = connected_components(graph, directed=False, return_labels=True)
    edge_labels = labels[local_edges[:, 0]]
    edge_lengths = np.linalg.norm(vertices[boundary[:, 1]] - vertices[boundary[:, 0]], axis=1)
    perimeters = np.bincount(edge_labels, weights=edge_lengths, minlength=component_count)
    edge_counts = np.bincount(edge_labels, minlength=component_count)
    vertex_counts = np.bincount(labels, minlength=component_count)
    degree = np.bincount(local_edges.reshape(-1), minlength=len(active))
    non_loop_vertices = np.bincount(labels[degree != 2], minlength=component_count)
    low = np.full((component_count, 3), np.inf)
    high = np.full((component_count, 3), -np.inf)
    for axis in range(3):
        np.minimum.at(low[:, axis], labels, vertices[active, axis])
        np.maximum.at(high[:, axis], labels, vertices[active, axis])
    # Coordinates remain in the decoder frame. Y is height, positive Z is
    # the front surface after the existing review alignment.
    region_low = np.array([-.065, .30, .015])
    region_high = np.array([.065, .43, .11])
    intersects = np.all(high >= region_low, axis=1) & np.all(low <= region_high, axis=1)
    selected_ids = np.flatnonzero(intersects)
    selected_ids = selected_ids[np.argsort(perimeters[selected_ids])[::-1]]
    records = []
    for component in selected_ids:
        record = {"component": int(component), "vertices": int(vertex_counts[component]),
                  "edges": int(edge_counts[component]), "perimeter": float(perimeters[component]),
                  "closed_degree_two_loop": bool(non_loop_vertices[component] == 0),
                  "non_degree_two_vertices": int(non_loop_vertices[component]),
                  "bbox": [low[component].tolist(), high[component].tolist()]}
        records.append(record)
    selected_edge_mask = np.isin(edge_labels, selected_ids)
    np.savez_compressed(args.output / "forehead-boundary-components.npz",
                        vertices=vertices, boundary_edges=boundary[selected_edge_mask],
                        component_ids=edge_labels[selected_edge_mask],
                        region_low=region_low, region_high=region_high)
    report = {"source": str(args.source), "coordinate_frame": "original decoder grid",
              "surface_vertices_or_faces_modified": False, "coincident_vertices_welded": False,
              "boundary_edges": len(boundary), "boundary_components": component_count,
              "forehead_search_region": [region_low.tolist(), region_high.tolist()],
              "intersecting_components": len(records), "components": records}
    (args.output / "report.json").write_text(json.dumps(report, indent=2), encoding="utf-8")
    print(json.dumps({**report, "components": records[:15]}), flush=True)


if __name__ == "__main__":
    main()
