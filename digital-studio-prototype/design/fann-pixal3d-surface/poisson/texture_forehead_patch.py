"""Give the independent forehead patch local, source-backed skin PBR maps."""

import json
from pathlib import Path
import struct

import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter
from scipy.spatial import cKDTree
import trimesh
from trimesh.visual.material import PBRMaterial
from trimesh.visual.texture import TextureVisuals

from raw_clean_qem import digest


HERE = Path(__file__).resolve().parent
FOLDER = HERE / "forehead-patch-v2"
DECODED = HERE.parents[1] / "fann-pixal3d-cpu/output/texture/decoded-texture.npz"


def glb_counts(path):
    with path.open("rb") as stream:
        header = stream.read(12)
        length, kind = struct.unpack("<I4s", stream.read(8))
        if kind != b"JSON":
            raise ValueError("GLB JSON chunk is absent")
        tree = json.loads(stream.read(length))
    primitive = tree["meshes"][0]["primitives"][0]
    accessors = tree["accessors"]
    return {name: accessors[index]["count"] for name, index in primitive["attributes"].items()} | {
        "triangles": accessors[primitive["indices"]]["count"] // 3,
        "materials": len(tree.get("materials", [])), "images": len(tree.get("images", [])),
    }


def main():
    with np.load(FOLDER / "surface.npz", allow_pickle=False) as cache:
        vertices = cache["vertices"]
        faces = cache["faces"]
        normals = cache["normals"]
    with np.load(FOLDER / "fit-controls.npz", allow_pickle=False) as cache:
        controls = np.vstack([cache["positions"], cache["lower_positions"]])
        source_ids = np.r_[cache["source_vertex_ids"], cache["lower_source_vertex_ids"]]
    with np.load(DECODED, allow_pickle=False) as decoded:
        coords = decoded["coords"][:, 1:]
        resolution = int(decoded["res"])
        low = controls.min(axis=0) - .005
        high = controls.max(axis=0) + .005
        grid_low = (low + .5) * resolution - .5
        grid_high = (high + .5) * resolution - .5
        selected = np.flatnonzero(np.all((coords >= grid_low) & (coords <= grid_high), axis=1))
        local_positions = (coords[selected].astype(np.float64) + .5) / resolution - .5
        local_attributes = decoded["attrs"][selected]
    distances, indices = cKDTree(local_positions).query(controls, k=1, workers=1)
    attributes = local_attributes[indices]
    skin = (attributes[:, 0] > .45) & (attributes[:, 0] > attributes[:, 1]*1.12) & \
           (attributes[:, 1] > attributes[:, 2]*1.04) & (attributes[:, 1] > .2) & (distances < .003)
    controls, source_ids, attributes = controls[skin], source_ids[skin], attributes[skin]
    sampled_voxel_ids = selected[indices[skin]]
    distances = distances[skin]
    # Exact duplicate source positions contribute once to spatial interpolation.
    _, first = np.unique(controls, axis=0, return_index=True)
    controls, source_ids, attributes = controls[first], source_ids[first], attributes[first]
    sampled_voxel_ids, distances = sampled_voxel_ids[first], distances[first]
    if len(controls) < 8:
        raise ValueError("Too few source-backed local skin samples")
    size, padding = 256, 8
    margin = padding / size
    low_xy, high_xy = vertices[:, :2].min(axis=0), vertices[:, :2].max(axis=0)
    uv = margin + (vertices[:, :2] - low_xy) / (high_xy - low_xy) * (1-2*margin)
    pixels = (np.arange(size) + .5) / size
    u, v = np.meshgrid(pixels, pixels)
    xy = low_xy + (np.column_stack([u.ravel(), v.ravel()]) - margin) / (1-2*margin) * (high_xy-low_xy)
    near_distances, neighbors = cKDTree(controls[:, :2]).query(xy, k=8, workers=1)
    weights = 1 / np.maximum(near_distances, .0005)**2
    weights /= weights.sum(axis=1, keepdims=True)
    interpolated = np.sum(attributes[neighbors] * weights[:, :, None], axis=1).reshape(size, size, 6)
    # Mild map-space smoothing uses only interpolated source attributes.
    for channel in range(6):
        interpolated[:, :, channel] = gaussian_filter(interpolated[:, :, channel], sigma=1.25, mode="nearest")
    rgb = np.uint8(np.rint(np.clip(interpolated[:, :, :3], 0, 1) * 255))
    base_color = np.dstack([rgb, np.full((size, size), 255, dtype=np.uint8)])
    metal_rough = np.zeros((size, size, 3), dtype=np.uint8)
    metal_rough[:, :, 1] = np.rint(np.clip(interpolated[:, :, 4], 0, 1) * 255).astype(np.uint8)
    metal_rough[:, :, 2] = np.rint(np.clip(interpolated[:, :, 3], 0, 1) * 255).astype(np.uint8)
    Image.fromarray(base_color).save(FOLDER / "skin-base-color.png")
    Image.fromarray(metal_rough).save(FOLDER / "skin-metallic-roughness.png")
    material = PBRMaterial(name="Fann local source-skin forehead repair",
                           baseColorTexture=Image.fromarray(base_color),
                           metallicRoughnessTexture=Image.fromarray(metal_rough),
                           metallicFactor=1., roughnessFactor=1., alphaMode="OPAQUE", doubleSided=True)
    rotation = np.array([-1., 1., -1.], dtype=np.float32)
    mesh = trimesh.Trimesh(vertices=vertices * rotation, faces=faces,
                           vertex_normals=normals * rotation, process=False)
    mesh.visual = TextureVisuals(uv=uv, material=material)
    glb = FOLDER / "Fann-forehead-patch-PBR.glb"
    mesh.export(glb, include_normals=True)
    counts = glb_counts(glb)
    if counts.get("POSITION") != len(vertices) or counts.get("NORMAL") != len(vertices) or counts["triangles"] != len(faces):
        raise ValueError("PBR export changed the patch vertex/face contract")
    np.savez_compressed(FOLDER / "material-source-samples.npz", positions=controls,
                        source_base_vertex_ids=source_ids, source_voxel_ids=sampled_voxel_ids,
                        source_nearest_voxel_distances=distances, attributes=attributes,
                        attribute_layout="RGB, metallic, roughness, alpha")
    np.savez_compressed(FOLDER / "textured-surface.npz", vertices=vertices, faces=faces,
                        normals=normals, uvs=uv.astype(np.float32),
                        source_vertex_ids=np.full(len(vertices), -1, dtype=np.int64),
                        coordinate_frame="original decoder grid frame")
    report = {
        "geometry_source": str(FOLDER / "surface.npz"),
        "geometry_sha256": digest(FOLDER / "surface.npz"),
        "decoded_texture_source": str(DECODED), "decoded_texture_sha256": digest(DECODED),
        "local_controls_retained": len(controls),
        "sampling": "nearest real decoded PBR voxel at retained source-skin controls, then 8-neighbor inverse-square interpolation in XY",
        "attribute_layout": "RGB, metallic, roughness, alpha",
        "source_attribute_minima": attributes.min(axis=0).tolist(),
        "source_attribute_maxima": attributes.max(axis=0).tolist(),
        "source_attribute_means": attributes.mean(axis=0).tolist(),
        "maximum_control_to_voxel_distance": float(distances.max()),
        "texture_size": size, "uv_padding_pixels": padding,
        "padding": "inverse-distance interpolation extends into the entire padded image domain",
        "gaussian_sigma_pixels": 1.25, "alpha_mode": "OPAQUE matching the base export convention",
        "base_mesh_modified": False, "coincident_vertices_welded": False,
        "patch_positions_faces_and_analytic_normals_preserved": True,
        "decoder_to_glb_rotation": [-1, 1, -1], "review_yaw_baked_into_asset": False,
        "glb_counts": counts, "glb": str(glb), "glb_sha256": digest(glb),
        "glb_bytes": glb.stat().st_size,
    }
    (FOLDER / "material-report.json").write_text(json.dumps(report, indent=2), encoding="utf-8")
    print(json.dumps(report), flush=True)


if __name__ == "__main__":
    main()
