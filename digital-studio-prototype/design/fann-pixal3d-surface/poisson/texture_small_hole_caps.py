"""Texture visible independent caps from their real boundary voxel attributes."""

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
from texture_forehead_patch import glb_counts


HERE = Path(__file__).resolve().parent
FOLDER = HERE / "small-hole-caps-v2"
DECODED = HERE.parents[1] / "fann-pixal3d-cpu/output/texture/decoded-texture.npz"
FOREHEAD = HERE / "forehead-patch-v2/Fann-forehead-patch-PBR.glb"


def all_mesh_counts(path):
    with path.open("rb") as stream:
        stream.read(12)
        length, kind = struct.unpack("<I4s", stream.read(8))
        if kind != b"JSON":
            raise ValueError("GLB JSON chunk is absent")
        data = json.loads(stream.read(length))
    counts = []
    for mesh in data["meshes"]:
        for primitive in mesh["primitives"]:
            accessors = data["accessors"]
            attributes = {name: accessors[index]["count"] for name, index in primitive["attributes"].items()}
            counts.append({"name": mesh.get("name", ""), **attributes,
                           "faces": accessors[primitive["indices"]]["count"]//3})
    return {"meshes": counts, "materials": len(data.get("materials", [])),
            "images": len(data.get("images", []))}


def main():
    with np.load(FOLDER / "surface.npz", allow_pickle=False) as cache:
        vertices, faces, normals = cache["vertices"], cache["faces"], cache["normals"]
        source_ids, loop_by_face = cache["source_vertex_ids"], cache["source_loop_ids_by_face"]
    with np.load(DECODED, allow_pickle=False) as decoded:
        coords = decoded["coords"][:, 1:]
        resolution = int(decoded["res"])
        grid_low = (vertices.min(axis=0) - .004 + .5)*resolution - .5
        grid_high = (vertices.max(axis=0) + .004 + .5)*resolution - .5
        selected = np.flatnonzero(np.all((coords >= grid_low) & (coords <= grid_high), axis=1))
        voxel_positions = (coords[selected].astype(np.float64)+.5)/resolution-.5
        local_attributes = decoded["attrs"][selected]
    distances, indices = cKDTree(voxel_positions).query(vertices, k=4, workers=1)
    weights = 1/np.maximum(distances, .00005)**2
    weights /= weights.sum(axis=1, keepdims=True)
    attributes = np.sum(local_attributes[indices] * weights[:, :, None], axis=1)
    loops = np.unique(loop_by_face)
    size, cell, padding = 512, 30, 3
    columns = size//cell
    if len(loops) > columns**2:
        raise ValueError("Cap atlas capacity exceeded")
    base_color = np.zeros((size, size, 4), dtype=np.uint8)
    base_color[:, :, 3] = 255
    metal_rough = np.zeros((size, size, 3), dtype=np.uint8)
    uvs = np.zeros((len(vertices), 2), dtype=np.float32)
    tile_records = []
    for tile, loop in enumerate(loops):
        vertex_ids = np.unique(faces[loop_by_face == loop])
        xy = vertices[vertex_ids, :2]
        low, high = xy.min(axis=0), xy.max(axis=0)
        extent = np.maximum(high-low, 1e-9)
        left, top = (tile % columns)*cell, (tile//columns)*cell
        pixels = np.arange(cell, dtype=np.float64)+.5
        px, py = np.meshgrid(pixels, pixels)
        query = low + (np.column_stack([px.ravel(), py.ravel()])-padding)/(cell-2*padding)*extent
        count = min(4, len(vertex_ids))
        distance, nearest = cKDTree(xy).query(query, k=count, workers=1)
        if count == 1:
            distance, nearest = distance[:, None], nearest[:, None]
        local_weights = 1/np.maximum(distance, max(float(extent.max())*.02, 1e-6))**2
        local_weights /= local_weights.sum(axis=1, keepdims=True)
        sampled = np.sum(attributes[vertex_ids][nearest]*local_weights[:, :, None], axis=1).reshape(cell, cell, 6)
        for channel in range(6):
            sampled[:, :, channel] = gaussian_filter(sampled[:, :, channel], sigma=.55, mode="nearest")
        base_color[top:top+cell, left:left+cell, :3] = np.rint(np.clip(sampled[:, :, :3], 0, 1)*255).astype(np.uint8)
        metal_rough[top:top+cell, left:left+cell, 1] = np.rint(np.clip(sampled[:, :, 4], 0, 1)*255).astype(np.uint8)
        metal_rough[top:top+cell, left:left+cell, 2] = np.rint(np.clip(sampled[:, :, 3], 0, 1)*255).astype(np.uint8)
        uvs[vertex_ids] = (np.array([left, top])+padding+(xy-low)/extent*(cell-2*padding))/size
        tile_records.append({"source_loop": int(loop), "tile": tile, "pixel_origin": [left, top],
                             "source_vertex_ids": source_ids[vertex_ids].tolist()})
    Image.fromarray(base_color).save(FOLDER / "caps-base-color.png")
    Image.fromarray(metal_rough).save(FOLDER / "caps-metallic-roughness.png")
    material = PBRMaterial(name="Fann source-boundary face-neck pinhole caps",
                           baseColorTexture=Image.fromarray(base_color),
                           metallicRoughnessTexture=Image.fromarray(metal_rough),
                           metallicFactor=1., roughnessFactor=1., alphaMode="OPAQUE", doubleSided=True)
    rotation = np.array([-1, 1, -1], dtype=np.float32)
    mesh = trimesh.Trimesh(vertices=vertices*rotation, faces=faces,
                           vertex_normals=normals*rotation, process=False)
    mesh.visual = TextureVisuals(uv=uvs, material=material)
    cap_glb = FOLDER / "Fann-face-neck-small-hole-caps-PBR.glb"
    mesh.export(cap_glb, include_normals=True)
    counts = glb_counts(cap_glb)
    if counts["POSITION"] != len(vertices) or counts["NORMAL"] != len(vertices) or counts["triangles"] != len(faces):
        raise ValueError("PBR export changed cap topology")
    np.savez_compressed(FOLDER / "textured-surface.npz", vertices=vertices, faces=faces,
                        normals=normals, uvs=uvs, source_vertex_ids=source_ids,
                        source_loop_ids_by_face=loop_by_face,
                        coordinate_frame="original decoder grid frame")
    np.savez_compressed(FOLDER / "material-source-samples.npz", positions=vertices,
                        source_base_vertex_ids=source_ids, source_voxel_ids=selected[indices],
                        source_voxel_distances=distances, source_interpolation_weights=weights,
                        attributes=attributes, attribute_layout="RGB, metallic, roughness, alpha")
    combined = trimesh.Scene()
    combined.add_geometry(mesh, node_name="Fann visible face-neck source-hole caps",
                          geom_name="Fann visible face-neck source-hole caps")
    forehead = trimesh.load(FOREHEAD, force="scene", process=False)
    for node in forehead.graph.nodes_geometry:
        transform, geometry_name = forehead.graph[node]
        combined.add_geometry(forehead.geometry[geometry_name], transform=transform,
                              node_name="Fann fitted forehead v2", geom_name="Fann fitted forehead v2")
    combined_path = FOLDER / "Fann-small-repairs-v2-PBR.glb"
    combined.export(combined_path, include_normals=True)
    report = {
        "geometry_source": str(FOLDER / "surface.npz"), "geometry_sha256": digest(FOLDER / "surface.npz"),
        "decoded_texture_source": str(DECODED), "decoded_texture_sha256": digest(DECODED),
        "sampling": "4 nearest real decoded voxels at retained boundary vertices, inverse-square XYZ weighting, then 4 boundary neighbors per tile texel in XY",
        "attribute_layout": "RGB, metallic, roughness, alpha",
        "nearest_voxel_distance_quantiles": np.quantile(distances[:, 0], [0, .5, .95, 1]).tolist(),
        "source_attribute_means": attributes.mean(axis=0).tolist(),
        "atlas_size": size, "loop_tiles": len(loops), "tile_size": cell,
        "padding_pixels": padding, "gaussian_sigma_per_tile": .55,
        "alpha_mode": "OPAQUE matching base export convention",
        "positions_faces_normals_and_source_ids_preserved": True, "base_modified": False,
        "coincident_vertices_welded": False, "decoder_to_glb_rotation": [-1, 1, -1],
        "review_yaw_baked_into_asset": False,
        "caps_glb": str(cap_glb), "caps_sha256": digest(cap_glb), "caps_bytes": cap_glb.stat().st_size,
        "caps_counts": counts,
        "forehead_source": str(FOREHEAD), "forehead_sha256": digest(FOREHEAD),
        "combined_glb": str(combined_path), "combined_sha256": digest(combined_path),
        "combined_bytes": combined_path.stat().st_size, "combined_counts": all_mesh_counts(combined_path),
        "tile_records": tile_records,
    }
    (FOLDER / "material-report.json").write_text(json.dumps(report, indent=2), encoding="utf-8")
    print(json.dumps({key:value for key,value in report.items() if key != "tile_records"}), flush=True)


if __name__ == "__main__":
    main()
