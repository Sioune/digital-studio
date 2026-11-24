"""Compare actual GLB skin/animation streams before reusing measured gait."""

import argparse
import hashlib
import json
from pathlib import Path
import struct

import numpy as np


COMPONENT_TYPES = {5120: "i1", 5121: "u1", 5122: "<i2", 5123: "<u2", 5125: "<u4", 5126: "<f4"}
COMPONENT_COUNTS = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4, "MAT4": 16}


class Glb:
    def __init__(self, path):
        self.path = Path(path).resolve()
        self.data = self.path.read_bytes()
        magic, version, total = struct.unpack_from("<4sII", self.data)
        if magic != b"glTF" or version != 2 or total != len(self.data):
            raise ValueError("Expected a complete GLB2")
        length, kind = struct.unpack_from("<II", self.data, 12)
        if kind != 0x4E4F534A:
            raise ValueError("Missing GLB JSON")
        self.document = json.loads(self.data[20:20 + length])
        _, kind = struct.unpack_from("<II", self.data, 20 + length)
        if kind != 0x004E4942:
            raise ValueError("Missing GLB binary data")
        self.binary_start = 28 + length

    def accessor(self, index):
        accessor = self.document["accessors"][index]
        if "sparse" in accessor:
            raise ValueError("Sparse accessor comparison requires explicit decoding")
        view = self.document["bufferViews"][accessor["bufferView"]]
        dtype = np.dtype(COMPONENT_TYPES[accessor["componentType"]])
        components = COMPONENT_COUNTS[accessor["type"]]
        offset = self.binary_start + view.get("byteOffset", 0) + accessor.get("byteOffset", 0)
        stride = view.get("byteStride", dtype.itemsize * components)
        return np.ndarray((accessor["count"], components), dtype=dtype, buffer=self.data,
                          offset=offset, strides=(stride, dtype.itemsize))

    def signature(self, index):
        accessor = self.document["accessors"][index]
        values = np.ascontiguousarray(self.accessor(index))
        return {"count": accessor["count"], "type": accessor["type"],
                "componentType": accessor["componentType"], "normalized": accessor.get("normalized", False),
                "sha256": hashlib.sha256(values.tobytes()).hexdigest()}

    def body_streams(self, material_name):
        matches = [primitive for mesh in self.document["meshes"] for primitive in mesh["primitives"]
                   if self.document["materials"][primitive["material"]].get("name") == material_name]
        if len(matches) != 1:
            raise ValueError("Expected one body primitive for material " + material_name)
        primitive = matches[0]
        streams = {name: self.signature(index) for name, index in primitive["attributes"].items()
                   if name in {"POSITION", "NORMAL", "TEXCOORD_0", "JOINTS_0", "WEIGHTS_0"}}
        streams["indices"] = self.signature(primitive["indices"])
        return streams

    def skin_streams(self):
        return [{"joints": [self.document["nodes"][index].get("name", "") for index in skin["joints"]],
                 "inverse_bind_matrices": self.signature(skin["inverseBindMatrices"])}
                for skin in self.document["skins"]]

    def animation_streams(self):
        report = {}
        for animation in self.document["animations"]:
            channels = {}
            for channel in animation["channels"]:
                target = channel["target"]
                key = self.document["nodes"][target["node"]].get("name", "") + "/" + target["path"]
                sampler = animation["samplers"][channel["sampler"]]
                channels[key] = {"interpolation": sampler.get("interpolation", "LINEAR"),
                                 "input": self.signature(sampler["input"]),
                                 "output": self.signature(sampler["output"])}
            report[animation["name"]] = channels
        return report

    def default_matrices(self):
        parents = {child: index for index, node in enumerate(self.document["nodes"])
                   for child in node.get("children", [])}
        result = {}

        def visit(index):
            if index in result:
                return result[index]
            node = self.document["nodes"][index]
            if "matrix" in node:
                local = np.array(node["matrix"]).reshape(4, 4).T
            else:
                quaternion = np.array(node.get("rotation", [0, 0, 0, 1]), dtype=float)
                x, y, z, w = quaternion / np.linalg.norm(quaternion)
                rotation = np.array([
                    [1 - 2 * (y*y + z*z), 2 * (x*y - z*w), 2 * (x*z + y*w)],
                    [2 * (x*y + z*w), 1 - 2 * (x*x + z*z), 2 * (y*z - x*w)],
                    [2 * (x*z - y*w), 2 * (y*z + x*w), 1 - 2 * (x*x + y*y)],
                ])
                local = np.eye(4)
                local[:3, :3] = rotation * np.array(node.get("scale", [1, 1, 1]))[None, :]
                local[:3, 3] = node.get("translation", [0, 0, 0])
            result[index] = visit(parents[index]) @ local if index in parents else local
            return result[index]

        for index in range(len(self.document["nodes"])):
            visit(index)
        return result

    def native_default_bounds(self):
        matrices = self.default_matrices()
        low, high = np.full(3, np.inf), np.full(3, -np.inf)
        for node in self.document["nodes"]:
            if "mesh" not in node or "skin" not in node:
                continue
            skin = self.document["skins"][node["skin"]]
            inverse_bind = self.accessor(skin["inverseBindMatrices"]).reshape(-1, 4, 4).transpose(0, 2, 1)
            joints = np.array([matrices[index] for index in skin["joints"]]) @ inverse_bind
            for primitive in self.document["meshes"][node["mesh"]]["primitives"]:
                attributes = primitive["attributes"]
                points, bone_ids, weights = [self.accessor(attributes[name])
                                            for name in ["POSITION", "JOINTS_0", "WEIGHTS_0"]]
                for start in range(0, len(points), 65536):
                    stop = min(start + 65536, len(points))
                    homogeneous = np.ones((stop - start, 4))
                    homogeneous[:, :3] = points[start:stop]
                    output = np.zeros_like(homogeneous)
                    for influence in range(4):
                        transformed = np.einsum("nij,nj->ni", joints[bone_ids[start:stop, influence]], homogeneous)
                        output += transformed * weights[start:stop, influence, None]
                    low = np.minimum(low, output[:, :3].min(axis=0))
                    high = np.maximum(high, output[:, :3].max(axis=0))
        return np.array([low, high])


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--source", required=True, type=Path)
    parser.add_argument("--candidate", required=True, type=Path)
    parser.add_argument("--output", required=True, type=Path)
    parser.add_argument("--body-material", default="Material_0")
    args = parser.parse_args()
    source, candidate = Glb(args.source), Glb(args.candidate)
    source_body, candidate_body = source.body_streams(args.body_material), candidate.body_streams(args.body_material)
    body_equal = {name: source_body[name] == candidate_body.get(name) for name in source_body}
    skin_equal = source.skin_streams() == candidate.skin_streams()
    source_animations, candidate_animations = source.animation_streams(), candidate.animation_streams()
    animations_equal = {name: streams == candidate_animations.get(name) for name, streams in source_animations.items()}
    source_bounds, candidate_bounds = source.native_default_bounds(), candidate.native_default_bounds()
    bounds_equal = bool(np.array_equal(source_bounds, candidate_bounds))
    critical = ["POSITION", "JOINTS_0", "WEIGHTS_0", "indices"]
    report = {"source": str(source.path), "candidate": str(candidate.path),
              "source_sha256": hashlib.sha256(source.data).hexdigest(),
              "candidate_sha256": hashlib.sha256(candidate.data).hexdigest(),
              "body_streams_equal": body_equal, "source_body_streams": source_body,
              "candidate_body_streams": candidate_body, "skin_streams_equal": skin_equal,
              "animation_streams_equal": animations_equal,
              "source_native_default_bounds": source_bounds.tolist(),
              "candidate_native_default_bounds": candidate_bounds.tolist(),
              "native_default_bounds_equal": bounds_equal,
              "native_default_bounds_max_difference": float(np.abs(source_bounds - candidate_bounds).max()),
              "calibration_streams_identical": all(body_equal.get(name, False) for name in critical)
                                               and skin_equal and all(animations_equal.values()) and bounds_equal}
    args.output.resolve().parent.mkdir(parents=True, exist_ok=True)
    args.output.resolve().write_text(json.dumps(report, indent=2), encoding="utf-8")
    print(json.dumps({key: value for key, value in report.items() if "body_streams" not in key}, indent=2))


if __name__ == "__main__":
    main()
