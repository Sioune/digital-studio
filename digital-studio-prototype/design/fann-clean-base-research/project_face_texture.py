"""Bake a feathered reference complexion into the native character UV atlas."""

import importlib.util
import json
from pathlib import Path

import numpy as np
from PIL import Image

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent.parent
OUTPUT = HERE / 'clean-pbr-v3/reference-texture'
REFERENCE = ROOT / 'design/Fann-三维建模参考-A姿-v1.png'
SKIN = HERE / 'select-assets/skins/young_asian_female/young_lightskinned_female_diffuse3.png'


def smoothstep(low, high, value):
    t = np.clip((value - low) / (high - low), 0, 1)
    return t * t * (3 - 2 * t)


def sample(image, x, y):
    height, width = image.shape[:2]
    x, y = np.clip(x, 0, width - 1), np.clip(y, 0, height - 1)
    left, top = np.floor(x).astype(int), np.floor(y).astype(int)
    right, bottom = np.minimum(left + 1, width - 1), np.minimum(top + 1, height - 1)
    dx, dy = (x - left)[:, None], (y - top)[:, None]
    return ((image[top, left] * (1 - dx) + image[top, right] * dx) * (1 - dy)
            + (image[bottom, left] * (1 - dx) + image[bottom, right] * dx) * dy)


def main():
    spec = importlib.util.spec_from_file_location('uv_bake', ROOT / 'design/pixal3d-mac-research/trellmlx/texture_bake.py')
    bake = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(bake)
    surface = np.load(OUTPUT / 'face-surface.npz')
    positions, normals, uvs = surface['positions'], surface['normals'], surface['uvs'].copy()
    # Blender UVs use a bottom-left origin; PNG rows begin at the top.
    uvs[:, 1] = 1 - uvs[:, 1]
    faces = np.arange(len(positions), dtype=np.uint32).reshape(-1, 3)
    original = np.asarray(Image.open(SKIN).convert('RGB')).copy()
    reference = np.asarray(Image.open(REFERENCE).convert('RGBA'), dtype=np.float32)
    mask, face_ids, barycentric = bake.rasterize_uv(uvs, faces, original.shape[0])
    rows, columns = np.where(mask)
    indices = faces[face_ids[rows, columns]]
    weights = barycentric[rows, columns, :, None]
    points = np.sum(positions[indices] * weights, axis=1)
    directions = np.sum(normals[indices] * weights, axis=1)
    directions /= np.maximum(np.linalg.norm(directions, axis=1, keepdims=True), 1e-9)
    # The horizontal and vertical anchors correspond to eyes, nose, lips and chin.
    reference_x = 520 + points[:, 0] * (52 / .056)
    reference_y = np.interp(points[:, 2], [1.315, 1.345, 1.376, 1.414, 1.465],
                            [218, 193, 173, 141, 100])
    projected = sample(reference, reference_x, reference_y)
    ellipse = np.sqrt((points[:, 0] / .071) ** 2 + ((points[:, 2] - 1.383) / .085) ** 2)
    weight = .36 * (1 - smoothstep(.75, 1.0, ellipse)) * smoothstep(.20, .65, -directions[:, 1])
    # Eye and eyebrow geometry remains supplied by the separately fitted assets.
    for eye_x in [-.028, .028]:
        eye_distance = np.sqrt(((points[:, 0] - eye_x) / .022) ** 2
                               + ((points[:, 2] - 1.416) / .019) ** 2)
        weight *= smoothstep(.8, 1.2, eye_distance)
    weight *= projected[:, 3] / 255
    weight = weight[:, None]
    current = original[rows, columns].astype(np.float32)
    original[rows, columns] = np.clip(np.rint(current * (1 - weight) + projected[:, :3] * weight), 0, 255).astype(np.uint8)
    Image.fromarray(original).save(OUTPUT / 'Fann-reference-complexion.png')
    report = {'reference': str(REFERENCE), 'source_skin': str(SKIN), 'triangles': len(faces),
              'covered_pixels': len(rows), 'modified_pixels': int(np.count_nonzero(weight > .01)),
              'max_blend': float(weight.max(initial=0)), 'eye_regions_excluded': True}
    (OUTPUT / 'texture-report.json').write_text(json.dumps(report, indent=2), encoding='utf-8')
    print('FANN_REFERENCE_COMPLEXION_READY', json.dumps(report), flush=True)


if __name__ == '__main__':
    main()
