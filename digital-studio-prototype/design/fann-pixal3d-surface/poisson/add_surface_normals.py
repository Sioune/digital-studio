"""Add explicit unit normals without welding or changing repaired topology."""

import argparse
import json
from pathlib import Path

import numpy as np
import trimesh

from raw_clean_qem import digest


HERE = Path(__file__).resolve().parent


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--source", type=Path, default=HERE / "raw-manifold-2m/surface.npz")
    parser.add_argument("--output", type=Path, default=HERE / "raw-manifold-2m/explicit-normals")
    args = parser.parse_args()
    args.output.mkdir(parents=True, exist_ok=True)
    with np.load(args.source, allow_pickle=False) as cache:
        vertices = np.asarray(cache["vertices"], dtype=np.float32)
        faces = np.asarray(cache["faces"], dtype=np.uint32)
    mesh = trimesh.Trimesh(vertices=vertices, faces=faces, process=False)
    normals = np.asarray(mesh.vertex_normals, dtype=np.float32)
    lengths = np.linalg.norm(normals, axis=1)
    zero = lengths < 1e-6
    fallback_count = int(zero.sum())
    if fallback_count:
        # An orientability conflict can cancel all angle-weighted incident
        # normals. Use the largest nonzero incident triangle in that case.
        incident = np.asarray(faces)[np.any(zero[faces], axis=1)]
        cross = np.cross(np.asarray(vertices[incident[:, 1]], dtype=np.float64) - vertices[incident[:, 0]],
                         np.asarray(vertices[incident[:, 2]], dtype=np.float64) - vertices[incident[:, 0]])
        magnitudes = np.linalg.norm(cross, axis=1)
        for index in np.argsort(magnitudes):
            if magnitudes[index] > 0:
                selected = incident[index][zero[incident[index]]]
                normals[selected] = cross[index] / magnitudes[index]
        lengths = np.linalg.norm(normals, axis=1)
    if not np.isfinite(normals).all():
        raise ValueError("Computed normals contain non-finite values")
    output = args.output / "surface.npz"
    np.savez_compressed(output, vertices=vertices, faces=faces, normals=normals,
                        source_vertex_ids=np.arange(len(vertices), dtype=np.uint32),
                        coordinate_frame="original decoder grid frame",
                        normal_strategy="trimesh angle-weighted normals on repaired split topology")
    rotation = np.array([-1., 1., -1.], dtype=np.float32)
    view = trimesh.Trimesh(vertices=vertices * rotation, faces=faces,
                           vertex_normals=normals * rotation, process=False)
    glb = args.output / "Fann-raw-preserved-normals.glb"
    view.export(glb, include_normals=True)
    report = {
        "source": str(args.source), "source_sha256": digest(args.source),
        "vertices": len(vertices), "faces": len(faces),
        "positions_moved": False, "faces_or_vertex_ids_reordered": False,
        "coincident_vertices_welded": False, "vertex_normals_finite": True,
        "zero_cancelled_normals_recovered_from_largest_incident_face": fallback_count,
        "zero_length_normals": int(np.count_nonzero(lengths < 1e-6)),
        "unit_length_minimum": float(lengths.min()), "unit_length_maximum": float(lengths.max()),
        "normal_strategy": "angle-weighted on canonical repaired split topology",
        "normal_frame": "same decoder grid frame as vertices",
        "glb_frame": "same Pixal (-x,y,-z) rotation for vertices and normals",
        "npz": str(output), "npz_sha256": digest(output),
        "glb": str(glb), "glb_sha256": digest(glb), "glb_bytes": glb.stat().st_size,
    }
    (args.output / "report.json").write_text(json.dumps(report, indent=2), encoding="utf-8")
    print(json.dumps(report), flush=True)


if __name__ == "__main__":
    main()
