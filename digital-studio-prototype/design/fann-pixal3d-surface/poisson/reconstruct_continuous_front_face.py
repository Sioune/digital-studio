"""One bounded, source-depth-driven continuous front-face surface trial."""

import gc
import json
from pathlib import Path
import time

import numpy as np
import open3d as o3d
from scipy.interpolate import griddata
from scipy.ndimage import distance_transform_edt, gaussian_filter, median_filter
from scipy.optimize import least_squares
from scipy.spatial import cKDTree
from shapely import contains_xy
from shapely.geometry import Polygon
import trimesh

from raw_clean_qem import digest


HERE = Path(__file__).resolve().parent
DESIGN = HERE.parents[1]
RAW = DESIGN / "fann-pixal3d-cpu/output/Fann-Pixal3D-CPU-geometry.glb"
BASE = HERE / "raw-manifold-2m/explicit-normals/surface.npz"
TEXTURE = DESIGN / "fann-pixal3d-cpu/output/texture/decoded-texture.npz"
FOREHEAD_FIT = HERE / "forehead-patch-v2/report.json"
OUTPUT = HERE / "continuous-front-face-v1"
OUTLINE = np.array([
    [-.012, .292], [.017, .292], [.036, .306], [.050, .334],
    [.054, .366], [.047, .405], [-.039, .405], [-.048, .374],
    [-.049, .345], [-.039, .319], [-.026, .303],
], dtype=np.float64)


def ray_depth(vertices, faces, xy):
    scene = o3d.t.geometry.RaycastingScene()
    scene.add_triangles(o3d.core.Tensor(np.asarray(vertices, dtype=np.float32)),
                        o3d.core.Tensor(np.asarray(faces, dtype=np.uint32)))
    origins = np.column_stack([xy, np.full(len(xy), .2)]).astype(np.float32)
    directions = np.zeros_like(origins)
    directions[:, 2] = -1
    hit = scene.cast_rays(o3d.core.Tensor(np.column_stack([origins, directions])))
    distances = hit["t_hit"].numpy()
    depth = .2-distances
    depth[~np.isfinite(depth)] = np.nan
    del scene
    gc.collect()
    return depth


def quadratic(points, center_y=.38, scale_y=.025):
    x = points[:, 0]/.025
    y = (points[:, 1]-center_y)/scale_y
    return np.column_stack([np.ones(len(x)), x, y, x*x, x*y, y*y])


def main():
    if (OUTPUT / "surface.npz").exists():
        raise FileExistsError("The bounded trial already exists")
    OUTPUT.mkdir(parents=True, exist_ok=True)
    started = time.monotonic()
    report = {
        "raw_source": str(RAW), "raw_sha256": digest(RAW),
        "base_source": str(BASE), "base_sha256": digest(BASE),
        "decoded_texture_source": str(TEXTURE), "decoded_texture_sha256": digest(TEXTURE),
        "forehead_fit_source": str(FOREHEAD_FIT), "forehead_fit_sha256": digest(FOREHEAD_FIT),
        "grid_dimensions": [128, 192], "source_frame": "original decoder grid",
        "ray_camera": "orthographic +Z, origin z=.2, direction -Z",
        "manual_outline_xy": OUTLINE.tolist(), "base_modified": False,
        "neural_generation": False, "whole_body_remesh": False,
        "uv_atlas_rebaked": False, "new_external_upload": False, "events": [],
    }

    def progress(phase, **fields):
        event = {"phase": phase, "elapsed_seconds": time.monotonic()-started, **fields}
        report["events"].append(event)
        (OUTPUT / "report.json").write_text(json.dumps(report, indent=2), encoding="utf-8")
        print(json.dumps(event), flush=True)

    xs = np.linspace(-.055, .055, 128)
    ys = np.linspace(.292, .405, 192)
    gx, gy = np.meshgrid(xs, ys)
    xy = np.column_stack([gx.ravel(), gy.ravel()])
    mask = contains_xy(Polygon(OUTLINE), gx, gy)
    raw_mesh = trimesh.load(RAW, force="mesh", process=False)
    raw_vertices = np.asarray(raw_mesh.vertices, dtype=np.float32)*np.array([-1, 1, -1], dtype=np.float32)
    raw_depth = ray_depth(raw_vertices, np.asarray(raw_mesh.faces), xy).reshape(gy.shape)
    del raw_mesh, raw_vertices
    gc.collect()
    with np.load(BASE, allow_pickle=False) as source:
        body_depth = ray_depth(source["vertices"], source["faces"], xy).reshape(gy.shape)
    finite = mask & np.isfinite(raw_depth) & (raw_depth > .025) & (raw_depth < .12)
    progress("raw_and_base_depth_sampled", grid_points=len(xy), outline_points=int(mask.sum()),
             initial_valid_raw_points=int(finite.sum()), missing_raw_outline_points=int(np.count_nonzero(mask & ~finite)))

    positions = np.column_stack([xy[finite.ravel()], raw_depth[finite]])
    with np.load(TEXTURE, allow_pickle=False) as decoded:
        coords = decoded["coords"][:, 1:]
        resolution = int(decoded["res"])
        lo = (np.array([-.065, .28, .015])+.5)*resolution-.5
        hi = (np.array([.065, .415, .13])+.5)*resolution-.5
        local = np.flatnonzero(np.all((coords >= lo) & (coords <= hi), axis=1))
        voxels = (coords[local].astype(np.float64)+.5)/resolution-.5
        attrs = decoded["attrs"][local]
    distance, nearest = cKDTree(voxels).query(positions, k=1, workers=1)
    colors = np.zeros((*gy.shape, 3), dtype=np.float32)
    colors[finite] = attrs[nearest, :3]
    valid_skin = finite & (colors[:, :, 0] > .35) & (colors[:, :, 0] > colors[:, :, 1]*1.08) & \
                 (colors[:, :, 1] > colors[:, :, 2]*1.02)
    outer_hair_zone = (gy > .372) | ((np.abs(gx-.004) > .034) & (gy > .33))
    hair_rejected = finite & outer_hair_zone & ~valid_skin
    valid = finite & ~hair_rejected
    protected_nose_lips = (np.abs(gx-.004) < .023) & (gy > .303) & (gy < .353)
    median = median_filter(np.where(finite, raw_depth, 0), size=3)
    outlier = valid & ~protected_nose_lips & (np.abs(raw_depth-median) > .0025)
    sample_depth = raw_depth.copy()
    sample_depth[outlier] = median[outlier]
    interpolated = griddata(xy[valid.ravel()], sample_depth[valid], xy, method="linear").reshape(gy.shape)
    nearest_depth = griddata(xy[valid.ravel()], sample_depth[valid], xy, method="nearest").reshape(gy.shape)
    interpolated[~np.isfinite(interpolated)] = nearest_depth[~np.isfinite(interpolated)]
    filled = ~valid
    height = sample_depth.copy()
    height[filled] = interpolated[filled]
    smoothed = gaussian_filter(height, sigma=.65)
    height[filled] = smoothed[filled]
    forehead = json.loads(FOREHEAD_FIT.read_text(encoding="utf-8"))
    forehead_coefficients = np.asarray(forehead["coefficients"])
    forehead_depth = (quadratic(xy) @ forehead_coefficients).reshape(gy.shape)
    forehead_fill = mask & (gy > .375) & (~valid_skin | ~finite)
    height[forehead_fill] = forehead_depth[forehead_fill]
    report["depth_filling"] = {
        "valid_raw_samples_retained": int(valid.sum()),
        "hair_or_non_skin_forehead_side_samples_rejected": int(hair_rejected.sum()),
        "unprotected_raw_outliers_over_0025_replaced_by_3x3_median": int(outlier.sum()),
        "linear_interpolation_outline_cells": int(np.count_nonzero(mask & filled)),
        "forehead_missing_or_hair_cells_using_existing_real_skin_fit": int(forehead_fill.sum()),
        "missing_fill_smoothing_sigma_grid_cells": .65,
        "protected_nose_lips_xy": [[-.019, .303], [.027, .353]],
        "valid_protected_nose_lip_samples_replaced_by_filter": 0,
        "skin_classification": "nearest decoded voxel RGB, R>.35, R>1.08G, G>1.02B",
        "control_to_voxel_distance_maximum": float(distance.max()),
    }
    progress("local_depth_filled", **report["depth_filling"])

    eye_records = []
    for center_x in [-.014, .022]:
        center_y, radius_x, radius_y = .359, .017, .010
        radius = np.sqrt(((gx-center_x)/radius_x)**2+((gy-center_y)/radius_y)**2)
        ring = mask & valid_skin & (radius >= 1.05) & (radius < 1.8) & (np.abs(gx-.004) > .009)
        controls = xy[ring.ravel()]
        matrix = quadratic(controls, center_y=center_y, scale_y=radius_y)
        initial = np.linalg.lstsq(matrix, height[ring], rcond=None)[0]
        result = least_squares(lambda values: matrix@values-height[ring], initial,
                               loss="soft_l1", f_scale=.0015)
        baseline = (quadratic(xy, center_y=center_y, scale_y=radius_y)@result.x).reshape(gy.shape)
        target = np.maximum(height, baseline-.0020)
        weight = np.clip((1.3-radius)/.5, 0, 1)
        weight = weight*weight*(3-2*weight)
        weight[~mask] = 0
        correction = (target-height)*weight
        height += correction
        eye_records.append({"center_xy": [center_x, center_y], "radii_xy": [radius_x, radius_y],
                            "fit_annulus": [1.05, 1.8], "real_skin_ring_samples": int(ring.sum()),
                            "baseline_coefficients": result.x.tolist(),
                            "maximum_recess_from_baseline": .0020,
                            "full_adjustment_radius": .8, "outer_feather_radius": 1.3,
                            "grid_cells_raised_over_0001": int(np.count_nonzero(correction > .0001)),
                            "maximum_depth_raise": float(correction.max())})
    report["eye_transition"] = eye_records
    progress("eye_depth_transition_applied", eyes=eye_records)

    comparison = mask & valid_skin & np.isfinite(body_depth) & (gy < .375)
    differences = np.maximum(body_depth[comparison]-height[comparison], 0)
    bias = float(np.clip(np.quantile(differences, .995)+.00015, .0002, .0012))
    distance_to_rim = distance_transform_edt(mask, sampling=[ys[1]-ys[0], xs[1]-xs[0]])
    feather = np.clip(distance_to_rim/.004, 0, 1)
    feather = feather*feather*(3-2*feather)
    unbiased_height = height.copy()
    height += bias*feather
    report["overlay_clearance"] = {
        "body_minus_rebuilt_before_bias_quantiles": np.quantile(differences, [0, .5, .95, .995, 1]).tolist(),
        "uniform_core_positive_z_clearance": bias, "rim_feather_world_width": .004,
        "remaining_core_skin_grid_points_with_body_in_front": int(np.count_nonzero(comparison & (feather > .999) & (body_depth > height+1e-5))),
        "protected_valid_nose_lip_shape_changes_before_uniform_clearance": float(np.max(np.abs(
            unbiased_height[valid & protected_nose_lips]-raw_depth[valid & protected_nose_lips]))),
    }
    derivative_y, derivative_x = np.gradient(height, ys[1]-ys[0], xs[1]-xs[0])
    normals = np.stack([-derivative_x, -derivative_y, np.ones_like(height)], axis=-1)
    normals /= np.linalg.norm(normals, axis=-1, keepdims=True)
    all_vertices = np.column_stack([xy, height.ravel()])
    indices = np.arange(len(xy)).reshape(gy.shape)
    cells = mask[:-1, :-1] & mask[:-1, 1:] & mask[1:, :-1] & mask[1:, 1:]
    a, b, c, d = indices[:-1, :-1][cells], indices[:-1, 1:][cells], indices[1:, 1:][cells], indices[1:, :-1][cells]
    triangles = np.vstack([np.column_stack([a, b, c]), np.column_stack([a, c, d])])
    used, remap = np.unique(triangles, return_inverse=True)
    vertices = all_vertices[used].astype(np.float32)
    faces = remap.reshape(-1, 3).astype(np.uint32)
    unit_normals = normals.reshape(-1, 3)[used].astype(np.float32)
    uvs = ((xy[used]-[xs[0], ys[0]])/[xs[-1]-xs[0], ys[-1]-ys[0]]).astype(np.float32)
    np.savez_compressed(OUTPUT / "surface.npz", vertices=vertices, faces=faces,
                        normals=unit_normals, uvs=uvs,
                        source_vertex_ids=np.full(len(vertices), -1, dtype=np.int64),
                        source_grid_indices=used.astype(np.uint32),
                        coordinate_frame="original decoder grid frame")
    np.savez_compressed(OUTPUT / "depth-evidence.npz", xs=xs, ys=ys, outline_mask=mask,
                        raw_depth=raw_depth, body_depth=body_depth, valid_raw_mask=valid,
                        valid_skin_mask=valid_skin, hair_rejected_mask=hair_rejected,
                        interpolated_depth=interpolated, reconstructed_before_clearance=unbiased_height,
                        final_depth=height, protected_nose_lips_mask=protected_nose_lips)
    rotation = np.array([-1, 1, -1], dtype=np.float32)
    mesh = trimesh.Trimesh(vertices=vertices*rotation, faces=faces,
                           vertex_normals=unit_normals*rotation, process=False)
    glb = OUTPUT / "Fann-continuous-front-face.glb"
    mesh.export(glb, include_normals=True)
    report["output"] = {"vertices": len(vertices), "faces": len(faces),
                         "bounds": [vertices.min(axis=0).tolist(), vertices.max(axis=0).tolist()],
                         "npz": str(OUTPUT / "surface.npz"), "npz_sha256": digest(OUTPUT / "surface.npz"),
                         "glb": str(glb), "glb_sha256": digest(glb), "glb_bytes": glb.stat().st_size,
                         "new_texture_or_material": False, "explicit_normals": True,
                         "decoder_to_glb_rotation": [-1, 1, -1], "review_yaw_baked_into_asset": False,
                         "source_raw_unchanged": digest(RAW) == report["raw_sha256"],
                         "source_base_unchanged": digest(BASE) == report["base_sha256"]}
    progress("continuous_front_face_saved", **report["overlay_clearance"], **report["output"])


if __name__ == "__main__":
    main()
