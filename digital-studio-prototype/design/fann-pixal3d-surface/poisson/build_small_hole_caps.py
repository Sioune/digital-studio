"""Select source-topology face/neck pinholes and save independent cap geometry."""

import gc
import json
from pathlib import Path
import time

import numpy as np
import open3d as o3d
import mapbox_earcut
from scipy.sparse import csr_matrix
from scipy.sparse.csgraph import connected_components
from shapely.geometry import Polygon
import trimesh

from raw_clean_qem import digest


HERE = Path(__file__).resolve().parent
SOURCE = HERE / "raw-manifold-2m/explicit-normals/surface.npz"
OUTPUT = HERE / "small-hole-caps-v2"


def triangle_records(faces):
    canonical = np.ascontiguousarray(np.sort(np.asarray(faces, dtype=np.uint32), axis=1))
    return canonical.view(np.dtype([("a", "<u4"), ("b", "<u4"), ("c", "<u4")])).reshape(-1)


def ordered_loop(edges):
    adjacency = {}
    for a, b in edges:
        adjacency.setdefault(int(a), []).append(int(b))
        adjacency.setdefault(int(b), []).append(int(a))
    start = min(adjacency)
    loop = [start, min(adjacency[start])]
    while len(loop) < len(adjacency):
        neighbors = adjacency[loop[-1]]
        loop.append(neighbors[0] if neighbors[0] != loop[-2] else neighbors[1])
    return np.asarray(loop, dtype=np.int64)


def main():
    if (OUTPUT / "surface.npz").exists():
        raise FileExistsError("This cap version already exists")
    OUTPUT.mkdir(parents=True, exist_ok=True)
    started = time.monotonic()
    report = {"source": str(SOURCE), "source_sha256": digest(SOURCE),
              "source_is_uv_split": False, "base_modified": False,
              "selection": {"minimum_edges": 3, "maximum_edges": 128, "maximum_perimeter": .03,
                            "maximum_bbox_extent": .012, "minimum_triangle_area": 2e-9,
                            "maximum_plane_deviation": .00075,
                            "face_neck_roi_low": [-.052, .22, .025],
                            "face_neck_roi_high": [.052, .376, .105]},
              "events": []}

    def progress(phase, **fields):
        event = {"phase": phase, "elapsed_seconds": time.monotonic() - started, **fields}
        report["events"].append(event)
        (OUTPUT / "report.json").write_text(json.dumps(report, indent=2), encoding="utf-8")
        print(json.dumps(event), flush=True)

    with np.load(SOURCE, allow_pickle=False) as cache:
        vertices = cache["vertices"]
        faces = cache["faces"]
        base_normals = cache["normals"]
    edges = faces[:, [[0, 1], [1, 2], [2, 0]]].reshape(-1, 2)
    keys = np.minimum(edges[:, 0], edges[:, 1]).astype(np.int64) * len(vertices) + np.maximum(edges[:, 0], edges[:, 1])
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
    lengths = np.linalg.norm(vertices[boundary[:, 1]] - vertices[boundary[:, 0]], axis=1)
    perimeters = np.bincount(edge_labels, weights=lengths, minlength=component_count)
    edge_counts = np.bincount(edge_labels, minlength=component_count)
    degree = np.bincount(local_edges.reshape(-1), minlength=len(active))
    non_loop = np.bincount(labels[degree != 2], minlength=component_count)
    low = np.full((component_count, 3), np.inf)
    high = np.full((component_count, 3), -np.inf)
    for axis in range(3):
        np.minimum.at(low[:, axis], labels, vertices[active, axis])
        np.maximum.at(high[:, axis], labels, vertices[active, axis])
    small = (non_loop == 0) & (perimeters <= .03) & (np.max(high-low, axis=1) <= .012)
    face_neck = np.all(low >= [-.052, .22, .025], axis=1) & np.all(high <= [.052, .376, .105], axis=1)
    triangular = small & (edge_counts == 3)
    quadrilateral = small & (edge_counts == 4)
    chosen = small & face_neck & (edge_counts >= 3) & (edge_counts <= 128)
    report["loop_statistics"] = {
        "all_boundary_loops": int(component_count), "all_boundary_edges": len(boundary),
        "degree_two_closed_loops": int(np.count_nonzero(non_loop == 0)),
        "bounded_perimeter_03_loops": int(np.count_nonzero(small)),
        "bounded_triangular_loops": int(triangular.sum()),
        "bounded_quadrilateral_loops": int(quadrilateral.sum()),
        "bounded_longer_loops": int(np.count_nonzero(small & (edge_counts > 4))),
        "face_neck_triangular_loops": int(np.count_nonzero(triangular & face_neck)),
        "face_neck_quadrilateral_loops": int(np.count_nonzero(quadrilateral & face_neck)),
        "face_neck_bounded_longer_loops": int(np.count_nonzero(small & face_neck & (edge_counts > 4))),
    }
    progress("boundary_statistics", **report["loop_statistics"])
    by_component = np.argsort(edge_labels, kind="stable")
    component_starts = np.r_[0, np.cumsum(edge_counts)]
    candidate_faces, candidate_components, loop_records = [], [], []
    polygon_rejected, nonplanar_rejected = 0, 0
    for component in np.flatnonzero(chosen):
        indices = by_component[component_starts[component]:component_starts[component+1]]
        loop = ordered_loop(boundary[indices])
        if len(loop) == 3:
            triangles = loop.reshape(1, 3)
        elif len(loop) == 4:
            alternatives = [loop[[0, 1, 2, 0, 2, 3]].reshape(2, 3),
                            loop[[0, 1, 3, 1, 2, 3]].reshape(2, 3)]
            minimum_areas = []
            for alternative in alternatives:
                points = vertices[alternative]
                minimum_areas.append(np.linalg.norm(np.cross(points[:, 1]-points[:, 0], points[:, 2]-points[:, 0]), axis=1).min())
            triangles = alternatives[int(np.argmax(minimum_areas))]
        else:
            positions = np.asarray(vertices[loop], dtype=np.float64)
            centered = positions - positions.mean(axis=0)
            _, _, directions = np.linalg.svd(centered, full_matrices=False)
            if np.max(np.abs(centered @ directions[-1])) > .00075:
                nonplanar_rejected += 1
                continue
            polygon = Polygon(positions[:, :2])
            if not polygon.is_valid or polygon.area < 2e-9:
                polygon_rejected += 1
                continue
            triangulation = mapbox_earcut.triangulate_float64(
                np.ascontiguousarray(positions[:, :2]), np.array([len(loop)], dtype=np.uint32))
            triangles = loop[triangulation.reshape(-1, 3)]
        candidate_faces.extend(triangles)
        candidate_components.extend([component] * len(triangles))
        loop_records.append({"component": int(component), "edge_count": len(loop),
                             "perimeter": float(perimeters[component]),
                             "bbox": [low[component].tolist(), high[component].tolist()],
                             "source_vertex_ids": loop.tolist()})
    report["loop_triangulation"] = {"selected_bounded_roi_loops": int(chosen.sum()),
                                     "nonplanar_loops_rejected": nonplanar_rejected,
                                     "invalid_or_tiny_projected_polygons_rejected": polygon_rejected,
                                     "loops_triangulated": len(loop_records),
                                     "method_for_longer_loops": "valid simple XY polygon, planarity check, mapbox earcut"}
    candidate_faces = np.asarray(candidate_faces, dtype=np.uint32).reshape(-1, 3)
    candidate_components = np.asarray(candidate_components, dtype=np.int32)
    # Position IDs are used for overlap analysis only. Source topology and
    # output vertices continue to retain the original split vertex IDs.
    _, position_ids = np.unique(vertices, axis=0, return_inverse=True)
    existing = np.unique(triangle_records(position_ids[faces]))
    candidates = triangle_records(position_ids[candidate_faces])
    lookup = np.searchsorted(existing, candidates)
    duplicate = lookup < len(existing)
    matched = np.flatnonzero(duplicate)
    duplicate[matched] = existing[lookup[matched]] == candidates[matched]
    points = vertices[candidate_faces]
    crosses = np.cross(points[:, 1]-points[:, 0], points[:, 2]-points[:, 0])
    area = np.linalg.norm(crosses, axis=1) * .5
    eligible = (~duplicate) & (area >= 2e-9)
    report["candidate_filter"] = {"initial_triangles": len(candidate_faces),
                                  "already_existing_geometric_triangles": int(duplicate.sum()),
                                  "below_minimum_area_triangles": int(np.count_nonzero(area < 2e-9)),
                                  "after_duplicate_and_area_filter": int(eligible.sum())}
    candidate_faces = candidate_faces[eligible]
    candidate_components = candidate_components[eligible]
    del existing, candidates, position_ids, points, crosses
    gc.collect()
    progress("geometric_overlap_filter", **report["candidate_filter"])
    scene = o3d.t.geometry.RaycastingScene()
    scene.add_triangles(o3d.core.Tensor(vertices, dtype=o3d.core.Dtype.Float32),
                        o3d.core.Tensor(faces, dtype=o3d.core.Dtype.UInt32))
    triangle_points = vertices[candidate_faces]
    barycentric = np.array([[1/3, 1/3, 1/3], [.6, .2, .2], [.2, .6, .2], [.2, .2, .6]], dtype=np.float32)
    queries = np.einsum("qi,tij->tqj", barycentric, triangle_points).reshape(-1, 3)
    closest = scene.compute_closest_points(o3d.core.Tensor(queries, dtype=o3d.core.Dtype.Float32))["points"].numpy()
    distances = np.linalg.norm(closest-queries, axis=1).reshape(-1, 4)
    edge_lengths = np.linalg.norm(triangle_points[:, [1, 2, 0]]-triangle_points[:, [0, 1, 2]], axis=2)
    double_area = np.linalg.norm(np.cross(triangle_points[:, 1]-triangle_points[:, 0],
                                         triangle_points[:, 2]-triangle_points[:, 0]), axis=1)
    inradius = double_area / edge_lengths.sum(axis=1)
    thresholds = np.maximum(1e-6, .05*inradius)
    actual_gap = (distances[:, 0] > thresholds) & (np.count_nonzero(distances > thresholds[:, None], axis=1) >= 3)
    origins = queries.copy()
    origins[:, 2] = .2
    ray_directions = np.zeros_like(origins)
    ray_directions[:, 2] = -1
    rays = np.column_stack([origins, ray_directions]).astype(np.float32)
    hit = scene.cast_rays(o3d.core.Tensor(rays, dtype=o3d.core.Dtype.Float32))["t_hit"].numpy()
    front_z = (.2-hit).reshape(-1, 4)
    query_z = queries[:, 2].reshape(-1, 4)
    visible = np.count_nonzero(front_z < query_z-2e-6, axis=1) >= 3
    previously_gap = int(actual_gap.sum())
    actual_gap &= visible
    report["interior_surface_check"] = {
        "method": "four interior closest-surface queries per cap triangle on original canonical base BVH",
        "minimum_distance_threshold": 1e-6, "relative_inradius_threshold": .05,
        "required_uncovered_interior_samples": 3,
        "triangles_rejected_by_closest_surface_check": int(len(actual_gap)-previously_gap),
        "gap_triangles_before_front_visibility": previously_gap,
        "front_occluded_gap_triangles_rejected": previously_gap-int(actual_gap.sum()),
        "total_triangles_rejected_by_surface_and_visibility": int(np.count_nonzero(~actual_gap)),
        "front_visibility": "three of four +Z camera rays put the cap in front of the base by >2e-6",
        "triangles_retained": int(actual_gap.sum()),
        "retained_centroid_distance_quantiles": np.quantile(distances[actual_gap, 0], [0, .5, .95, 1]).tolist() if actual_gap.any() else [],
    }
    cap_faces = candidate_faces[actual_gap]
    cap_components = candidate_components[actual_gap]
    cap_points = vertices[cap_faces]
    cross = np.cross(cap_points[:, 1]-cap_points[:, 0], cap_points[:, 2]-cap_points[:, 0])
    reverse = cross[:, 2] < 0
    cap_faces[reverse] = cap_faces[reverse][:, [0, 2, 1]]
    source_ids, remapping = np.unique(cap_faces, return_inverse=True)
    cap_vertices = vertices[source_ids]
    cap_normals = base_normals[source_ids].copy()
    cap_normals[cap_normals[:, 2] < 0] *= -1
    cap_faces = remapping.reshape(-1, 3).astype(np.uint32)
    np.savez_compressed(OUTPUT / "surface.npz", vertices=cap_vertices, faces=cap_faces,
                        normals=cap_normals, source_vertex_ids=source_ids,
                        source_loop_ids_by_face=cap_components,
                        coordinate_frame="original decoder grid frame")
    rotation = np.array([-1, 1, -1], dtype=np.float32)
    mesh = trimesh.Trimesh(vertices=cap_vertices*rotation, faces=cap_faces,
                           vertex_normals=cap_normals*rotation, process=False)
    glb = OUTPUT / "Fann-face-neck-small-hole-caps.glb"
    mesh.export(glb, include_normals=True)
    retained_components = set(int(value) for value in cap_components)
    report["retained_loops"] = [record for record in loop_records if record["component"] in retained_components]
    report["output"] = {"vertices": len(cap_vertices), "faces": len(cap_faces),
                         "distinct_source_loops": len(retained_components),
                         "npz": str(OUTPUT / "surface.npz"), "npz_sha256": digest(OUTPUT / "surface.npz"),
                         "glb": str(glb), "glb_sha256": digest(glb), "glb_bytes": glb.stat().st_size,
                         "material_created": False, "source_vertex_ids_preserved": True,
                         "source_unchanged": digest(SOURCE) == report["source_sha256"]}
    progress("independent_caps_saved", **report["interior_surface_check"], **report["output"])


if __name__ == "__main__":
    main()
