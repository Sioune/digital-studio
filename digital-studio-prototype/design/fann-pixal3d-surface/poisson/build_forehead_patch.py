"""Fit a small convex forehead patch to retained, locally sampled skin.

This creates independent repair geometry. The base surface and its vertex
IDs stay untouched. The boundary is an explicit manual modeling choice.
"""

import json
from pathlib import Path

import numpy as np
from scipy.optimize import least_squares
from scipy.spatial import Delaunay
import trimesh

from raw_clean_qem import digest


HERE = Path(__file__).resolve().parent
SAMPLES = HERE / "raw-manifold-2m/boundary-analysis/skin-control-samples.npz"
BASE = HERE / "raw-manifold-2m/explicit-normals/surface.npz"
OUTPUT = HERE / "forehead-patch-v2"
POLYGON = np.array([
    [-.026, .3700], [-.006, .3655], [.017, .3665], [.028, .3740],
    [.025, .4030], [-.015, .4030], [-.028, .3920],
], dtype=np.float64)


def inside_polygon(points):
    inside = np.zeros(len(points), dtype=bool)
    x, y = points[:, 0], points[:, 1]
    for a, b in zip(POLYGON, np.roll(POLYGON, -1, axis=0)):
        if b[1] != a[1]:
            crosses = (a[1] > y) != (b[1] > y)
            intersection = (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) + a[0]
            inside ^= crosses & (x < intersection)
    return inside


def basis(points):
    x = points[:, 0] / .025
    y = (points[:, 1] - .38) / .025
    return np.column_stack([np.ones(len(points)), x, y, x*x, x*y, y*y])


def lower_basis(points):
    x = points[:, 0] / .025
    y = (points[:, 1] - .366) / .01
    return np.column_stack([np.ones(len(points)), x, y, x*x, x*y, y*y])


def main():
    if (OUTPUT / "surface.npz").exists():
        raise FileExistsError("This version already exists")
    OUTPUT.mkdir(parents=True, exist_ok=True)
    with np.load(SAMPLES, allow_pickle=False) as source:
        points = source["positions"]
        mask = (np.abs(points[:, 0]) < .035) & (points[:, 1] > .365) & (points[:, 1] < .392) & (points[:, 2] > .06)
        controls = points[mask]
        source_ids = source["source_vertex_ids"][mask]
        colors = source["rgb"][mask]
        lower_mask = (np.abs(points[:, 0]) < .025) & (points[:, 1] > .359) & (points[:, 1] < .3695) & (points[:, 2] > .065)
        lower_controls = points[lower_mask]
        lower_ids = source["source_vertex_ids"][lower_mask]
        lower_colors = source["rgb"][lower_mask]
    matrix = basis(controls[:, :2])
    result = least_squares(
        lambda values: matrix @ values - controls[:, 2],
        [.078, 0, 0, -.005, 0, -.002], loss="soft_l1", f_scale=.0015,
        bounds=([-np.inf] * 6, [np.inf, np.inf, np.inf, -.00001, np.inf, -.00001]))
    coefficients = result.x
    lower_matrix = lower_basis(lower_controls[:, :2])
    lower_result = least_squares(
        lambda values: lower_matrix @ values - lower_controls[:, 2],
        [.080, 0, .005, -.01, 0, -.002], loss="soft_l1", f_scale=.001,
        bounds=([-np.inf] * 6, [np.inf, np.inf, np.inf, -.00001, np.inf, -.00001]))
    lower_coefficients = lower_result.x
    spacing = .0025
    xs = np.arange(POLYGON[:, 0].min(), POLYGON[:, 0].max() + spacing, spacing)
    ys = np.arange(POLYGON[:, 1].min(), POLYGON[:, 1].max() + spacing, spacing)
    grid = np.stack(np.meshgrid(xs, ys), axis=-1).reshape(-1, 2)
    grid = grid[inside_polygon(grid)]
    rim = []
    for a, b in zip(POLYGON, np.roll(POLYGON, -1, axis=0)):
        count = max(1, int(np.ceil(np.linalg.norm(b-a) / spacing)))
        rim.extend(a + np.arange(count)[:, None] / count * (b-a))
    xy = np.unique(np.round(np.vstack([grid, rim]), 10), axis=0)
    faces = Delaunay(xy).simplices
    faces = faces[inside_polygon(xy[faces].mean(axis=1))]
    upper_z = basis(xy) @ coefficients
    lower_z = lower_basis(xy) @ lower_coefficients
    transition = np.clip((xy[:, 1] - .3655) / .0095, 0, 1)
    blend = transition**2 * (3 - 2*transition)
    blend_derivative = np.where((transition > 0) & (transition < 1),
                                6*transition*(1-transition)/.0095, 0.)
    z = lower_z * (1-blend) + upper_z * blend
    vertices = np.column_stack([xy, z])
    cross = np.cross(vertices[faces[:, 1]] - vertices[faces[:, 0]],
                     vertices[faces[:, 2]] - vertices[faces[:, 0]])
    reverse = cross[:, 2] < 0
    faces[reverse] = faces[reverse][:, [0, 2, 1]]
    x = xy[:, 0] / .025
    y = (xy[:, 1] - .38) / .025
    derivative_x = (coefficients[1] + 2*coefficients[3]*x + coefficients[4]*y) / .025
    derivative_y = (coefficients[2] + coefficients[4]*x + 2*coefficients[5]*y) / .025
    lower_y = (xy[:, 1] - .366) / .01
    lower_dx = (lower_coefficients[1] + 2*lower_coefficients[3]*x + lower_coefficients[4]*lower_y) / .025
    lower_dy = (lower_coefficients[2] + lower_coefficients[4]*x + 2*lower_coefficients[5]*lower_y) / .01
    derivative_x = lower_dx * (1-blend) + derivative_x * blend
    derivative_y = lower_dy * (1-blend) + derivative_y * blend + blend_derivative * (upper_z-lower_z)
    normals = np.column_stack([-derivative_x, -derivative_y, np.ones(len(xy))])
    normals /= np.linalg.norm(normals, axis=1, keepdims=True)
    output = OUTPUT / "surface.npz"
    np.savez_compressed(output, vertices=vertices.astype(np.float32), faces=faces.astype(np.uint32),
                        normals=normals.astype(np.float32),
                        source_vertex_ids=np.full(len(vertices), -1, dtype=np.int64),
                        coordinate_frame="original decoder grid frame",
                        provenance="new local quadratic forehead repair geometry")
    np.savez_compressed(OUTPUT / "fit-controls.npz", positions=controls,
                        source_vertex_ids=source_ids, sampled_nearest_voxel_rgb=colors,
                        lower_positions=lower_controls, lower_source_vertex_ids=lower_ids,
                        lower_sampled_nearest_voxel_rgb=lower_colors)
    rotation = np.array([-1., 1., -1.])
    view = trimesh.Trimesh(vertices=vertices * rotation, faces=faces,
                           vertex_normals=normals * rotation, process=False)
    glb = OUTPUT / "Fann-forehead-patch.glb"
    view.export(glb, include_normals=True)
    hessian = np.array([[2*coefficients[3], coefficients[4]],
                        [coefficients[4], 2*coefficients[5]]]) / .025**2
    report = {
        "base_surface": str(BASE), "base_sha256": digest(BASE), "base_modified": False,
        "control_samples": str(SAMPLES), "control_samples_sha256": digest(SAMPLES),
        "control_vertices": len(controls), "control_source_vertex_ids_preserved": True,
        "control_color_selection": "nearest decoded voxel RGB, R>.45, R>1.12G, G>1.04B, G>.20, distance<.003",
        "control_geometry_selection": "abs(x)<.035, .365<y<.392, z>.06 in decoder frame",
        "skin_color_reference_rgb_median": np.median(colors, axis=0).tolist(),
        "control_colors_are_final_material": False,
        "geometry_method": "robust convex quadratic fit to retained local skin positions",
        "basis": "1, x/.025, (y-.38)/.025, (x/.025)^2, (x/.025)*(y-.38)/.025, ((y-.38)/.025)^2",
        "coefficients": coefficients.tolist(), "soft_l1_scale": .0015,
        "control_rmse": float(np.sqrt(np.mean((matrix @ coefficients - controls[:, 2])**2))),
        "hessian_eigenvalues": np.linalg.eigvalsh(hessian).tolist(),
        "lower_control_vertices": len(lower_controls),
        "lower_basis": "same quadratic terms, X=x/.025, Y=(y-.366)/.01",
        "lower_coefficients": lower_coefficients.tolist(),
        "lower_control_rmse": float(np.sqrt(np.mean((lower_matrix @ lower_coefficients - lower_controls[:, 2])**2))),
        "lower_transition": "smoothstep from lower skin fit at y=.3655 to upper forehead fit at y=.375",
        "manual_boundary_xy": POLYGON.tolist(), "grid_spacing": spacing,
        "new_vertices": len(vertices), "new_faces": len(faces),
        "patch_bounds": [vertices.min(axis=0).tolist(), vertices.max(axis=0).tolist()],
        "base_vertices_moved": 0, "base_faces_deleted": 0, "topology_welded": False,
        "normal_method": "analytic front-positive-Z derivative of fitted local surface",
        "final_texture_or_material_assigned": False,
        "npz": str(output), "npz_sha256": digest(output),
        "glb": str(glb), "glb_sha256": digest(glb),
        "base_sha256_after": digest(BASE),
    }
    (OUTPUT / "report.json").write_text(json.dumps(report, indent=2), encoding="utf-8")
    print(json.dumps(report), flush=True)


if __name__ == "__main__":
    main()
