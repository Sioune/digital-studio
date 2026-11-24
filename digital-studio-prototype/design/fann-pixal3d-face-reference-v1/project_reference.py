"""Project the approved face into existing GLB images without re-exporting geometry."""

import argparse
import hashlib
import importlib.util
import io
import json
from pathlib import Path
import struct
import subprocess
import time

import numpy as np
import open3d as o3d
from PIL import Image, ImageDraw


HERE = Path(__file__).resolve().parent
ROOT = HERE.parent.parent
REFERENCE = ROOT / 'design/Fann-三维建模参考-A姿-v1.png'
MATERIAL_TOOL = ROOT / 'design/fann-material-refinement-20261111/material-glb.cjs'

# Rest-world Y in glTF is Blender Z. The target measurements use the existing
# v2 rest/idle-frame-zero view, whose camera target is z=.9070480466, scale=.25.
VERTICAL_ANCHORS = np.array([
    [.825659, 230], [.836215, 218], [.844826, 207], [.857604, 193],
    [.869826, 173], [.882048, 160], [.887881, 151], [.891215, 141],
    [.894826, 132], [.900104, 125], [.912604, 110], [.924500, 95],
    [.936500, 75],
], dtype=np.float64)
EYE_CENTRES = np.array([[-.012495, .891215], [.024171, .891215]])
FACE_X_CENTRE = float(EYE_CENTRES[:, 0].mean())
WORLD_PER_REFERENCE_PIXEL = float(np.diff(EYE_CENTRES[:, 0])[0] / 52)


def digest(value):
    return hashlib.sha256(value).hexdigest()


def smoothstep(low, high, value):
    fraction = np.clip((value - low) / (high - low), 0, 1)
    return fraction * fraction * (3 - 2 * fraction)


def parse_glb(path):
    raw = path.read_bytes()
    magic, version, length = struct.unpack_from('<III', raw)
    if (magic, version, length) != (0x46546C67, 2, len(raw)):
        raise ValueError('Expected a complete GLB 2 asset')
    chunks = {}
    offset = 12
    while offset < len(raw):
        size, kind = struct.unpack_from('<II', raw, offset)
        chunks[kind] = memoryview(raw)[offset + 8:offset + 8 + size]
        offset += 8 + size
    return raw, json.loads(bytes(chunks[0x4E4F534A])), chunks[0x004E4942]


def accessor(document, binary, index):
    item = document['accessors'][index]
    view = document['bufferViews'][item['bufferView']]
    dtype = {5121:np.uint8, 5123:np.uint16, 5125:np.uint32, 5126:np.float32}[item['componentType']]
    columns = {'SCALAR':1, 'VEC2':2, 'VEC3':3, 'VEC4':4}[item['type']]
    item_size = np.dtype(dtype).itemsize
    stride = view.get('byteStride', columns * item_size)
    offset = view.get('byteOffset', 0) + item.get('byteOffset', 0)
    values = np.ndarray((item['count'], columns), dtype=dtype, buffer=binary,
                        offset=offset, strides=(stride, item_size))
    return values[:, 0] if columns == 1 else values


def embedded_image(document, binary, index):
    view = document['bufferViews'][document['images'][index]['bufferView']]
    start = view.get('byteOffset', 0)
    return Image.open(io.BytesIO(bytes(binary[start:start + view['byteLength']]))).convert('RGBA')


def image_index(document, texture):
    return document['textures'][texture['index']]['source']


def bilinear(image, x, y):
    height, width = image.shape[:2]
    x = np.clip(x, 0, width - 1)
    y = np.clip(y, 0, height - 1)
    left = np.floor(x).astype(np.int32)
    top = np.floor(y).astype(np.int32)
    right = np.minimum(left + 1, width - 1)
    bottom = np.minimum(top + 1, height - 1)
    horizontal = (x - left)[:, None]
    vertical = (y - top)[:, None]
    upper = image[top, left] * (1 - horizontal) + image[top, right] * horizontal
    lower = image[bottom, left] * (1 - horizontal) + image[bottom, right] * horizontal
    return upper * (1 - vertical) + lower * vertical


def reference_pixels(positions):
    x = (positions[:, 0] - FACE_X_CENTRE) / WORLD_PER_REFERENCE_PIXEL + 520
    y = np.interp(positions[:, 1], VERTICAL_ANCHORS[:, 0], VERTICAL_ANCHORS[:, 1])
    return x, y


def load_rasterizer():
    path = ROOT / 'design/pixal3d-mac-research/trellmlx/texture_bake.py'
    spec = importlib.util.spec_from_file_location('face_reference_rasterizer', path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module.rasterize_uv


def surface_mask(positions, normals, original, scene):
    ellipse = np.sqrt(((positions[:, 0] - FACE_X_CENTRE) / .051) ** 2
                      + ((positions[:, 1] - .8815) / .0615) ** 2)
    region = 1 - smoothstep(.88, 1.06, ellipse)
    # The preserved body has inward-facing triangles and doubleSided shading.
    # Visibility selects the front surface, so use the same two-sided normal
    # convention here without changing any geometric or custom normal data.
    facing = np.abs(normals[:, 2])
    frontness = smoothstep(.22, .7, facing)
    rays = np.zeros((len(positions), 6), dtype=np.float32)
    rays[:, :2] = positions[:, :2]
    rays[:, 2] = 1
    rays[:, 5] = -1
    depth = scene.cast_rays(o3d.core.Tensor(rays))['t_hit'].numpy()
    visible = 1 - smoothstep(.0005, .0025, np.abs(depth - (1 - positions[:, 2])))
    red, green, blue = original[:, :3].T / 255
    skin = (smoothstep(.20, .34, red)
            * smoothstep(1, 1.16, red / np.maximum(green, .001))
            * smoothstep(.9, 1.04, green / np.maximum(blue, .001)))
    central = (1 - smoothstep(.024, .034, np.abs(positions[:, 0] - FACE_X_CENTRE)))
    central *= smoothstep(.831, .84, positions[:, 1]) * (1 - smoothstep(.881, .887, positions[:, 1]))
    eyes = np.zeros(len(positions), dtype=np.float32)
    for x, y in EYE_CENTRES:
        distance = np.sqrt(((positions[:, 0] - x) / .012) ** 2
                           + ((positions[:, 1] - y) / .0095) ** 2)
        eyes = np.maximum(eyes, 1 - smoothstep(.78, 1.04, distance))
    # The separate eye mask includes the grey lids/iris which fail the warm-skin
    # gate. The narrow eye ellipses stop before the lateral overhanging hair.
    coverage = np.maximum.reduce([skin, central, eyes])
    frontness = np.maximum(frontness, eyes * smoothstep(.03, .4, facing))
    return region * frontness * visible * coverage, eyes


def landmark_diagnostic(output):
    model_path = ROOT / 'design/fann-pixal3d-rig/verification-v2-manifold/candidate-face.png'
    model = Image.open(model_path).convert('RGB')
    reference = Image.open(REFERENCE).convert('RGB')
    model_draw = ImageDraw.Draw(model)
    reference_draw = ImageDraw.Draw(reference)
    points = [('left eye', 494, 141), ('right eye', 546, 141),
              ('nose', 520, 173), ('lips', 520, 193), ('chin', 520, 218)]
    for name, reference_x, reference_y in points:
        world_x = FACE_X_CENTRE + (reference_x - 520) * WORLD_PER_REFERENCE_PIXEL
        world_y = np.interp(reference_y, VERTICAL_ANCHORS[::-1, 1], VERTICAL_ANCHORS[::-1, 0])
        x = 450 + (world_x - .0019492600113) / .25 * 900
        y = 450 - (world_y - .9070480465889) / .25 * 900
        for draw, px, py in [(model_draw, x, y), (reference_draw, reference_x, reference_y)]:
            radius = 5 if draw is model_draw else 2
            draw.ellipse((px-radius, py-radius, px+radius, py+radius), outline=(30, 255, 180), width=2)
        model_draw.text((x+7, y-7), name, fill=(30, 255, 180))
    reference = reference.crop((440, 90, 590, 235)).resize((450, 435))
    sheet = Image.new('RGB', (1350, 900), (18, 23, 30))
    sheet.paste(model, (0, 0))
    sheet.paste(reference, (900, 200))
    sheet.save(output / 'rest-landmark-alignment.png')


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--source', type=Path,
                        default=ROOT / 'design/fann-pixal3d-rig/candidate-v2-manifold/Fann-Pixal3D-rig-candidate.glb')
    parser.add_argument('--output', type=Path, default=HERE / 'candidate')
    args = parser.parse_args()
    source = args.source.resolve()
    output = args.output.resolve()
    output.mkdir(parents=True, exist_ok=True)
    candidate = output / 'Fann-reference-face.glb'
    if candidate.exists():
        raise FileExistsError('Choose a new output directory for a new independent candidate')
    started = time.monotonic()
    raw, document, binary = parse_glb(source)
    primitives = [primitive for mesh in document['meshes'] for primitive in mesh['primitives']]
    scene = o3d.t.geometry.RaycastingScene()
    reference = np.asarray(Image.open(REFERENCE).convert('RGBA'), dtype=np.float32)
    rasterize = load_rasterizer()
    report = {'source':str(source), 'source_sha256':digest(raw),
              'reference':str(REFERENCE), 'reference_sha256':digest(REFERENCE.read_bytes()),
              'vertical_anchors_world_y_reference_pixel':VERTICAL_ANCHORS.tolist(),
              'eye_centres_world_xy':EYE_CENTRES.tolist(),
              'world_x_center':FACE_X_CENTRE, 'world_per_reference_pixel':WORLD_PER_REFERENCE_PIXEL,
              'coordinate_frame':'glTF rest Y-up, front +Z; same world rest points as Blender x,-z,y',
              'normal_texture':'input has none; no normal map added', 'materials':[]}
    for primitive in primitives:
        attributes = primitive['attributes']
        positions = np.ascontiguousarray(accessor(document, binary, attributes['POSITION']))
        faces = np.ascontiguousarray(accessor(document, binary, primitive['indices']).reshape(-1, 3), dtype=np.uint32)
        scene.add_triangles(o3d.core.Tensor(positions), o3d.core.Tensor(faces))
    replacements = {}
    for primitive in primitives:
        material_index = primitive.get('material')
        if material_index is None or 'TEXCOORD_0' not in primitive['attributes']:
            continue
        material = document['materials'][material_index]
        pbr = material.get('pbrMetallicRoughness', {})
        if 'baseColorTexture' not in pbr:
            continue
        base_index = image_index(document, pbr['baseColorTexture'])
        mr_index = image_index(document, pbr['metallicRoughnessTexture']) if 'metallicRoughnessTexture' in pbr else None
        attributes = primitive['attributes']
        positions = accessor(document, binary, attributes['POSITION'])
        normals = accessor(document, binary, attributes['NORMAL'])
        uvs = accessor(document, binary, attributes['TEXCOORD_0'])
        faces = accessor(document, binary, primitive['indices']).reshape(-1, 3)
        centroids = positions[faces].mean(axis=1)
        selected = ((np.abs(centroids[:, 0] - FACE_X_CENTRE) < .059)
                    & (centroids[:, 1] > .819) & (centroids[:, 1] < .947)
                    & (centroids[:, 2] > .012))
        face_subset = faces[selected]
        if not len(face_subset):
            continue
        base = replacements.get(base_index)
        if base is None:
            base = np.asarray(embedded_image(document, binary, base_index)).copy()
        height, width = base.shape[:2]
        if height != width:
            raise ValueError('The selected source atlas is not square')
        print(json.dumps({'phase':'rasterizing_face_subset', 'material':material.get('name'),
                          'triangles':len(face_subset), 'texture_size':width}), flush=True)
        covered, face_ids, barycentric = rasterize(uvs, face_subset, width)
        rows, columns = np.where(covered)
        indices = face_subset[face_ids[rows, columns]]
        weights = barycentric[rows, columns, :, None]
        points = np.sum(positions[indices] * weights, axis=1)
        surface_normals = np.sum(normals[indices] * weights, axis=1)
        surface_normals /= np.maximum(np.linalg.norm(surface_normals, axis=1, keepdims=True), 1e-9)
        original = base[rows, columns].copy()
        mask, eyes = surface_mask(points, surface_normals, original, scene)
        reference_x, reference_y = reference_pixels(points)
        projected = bilinear(reference, reference_x, reference_y)
        mask *= projected[:, 3] / 255
        mask = mask[:, None]
        changed = np.clip(np.rint(original[:, :3] * (1-mask) + projected[:, :3] * mask), 0, 255).astype(np.uint8)
        base[rows, columns, :3] = changed
        replacements[base_index] = base
        if mr_index is not None:
            mr = replacements.get(mr_index)
            if mr is None:
                mr = np.asarray(embedded_image(document, binary, mr_index)).copy()
            if mr.shape[:2] != base.shape[:2]:
                raise ValueError('Current local MR adjustment expects matching atlas dimensions')
            old_mr = mr[rows, columns].copy()
            target = old_mr[:, :3].astype(np.float32)
            target[:, 2] = 0
            roughness_floor = (.70 * (1-eyes) + .40 * eyes) * 255
            target[:, 1] = np.maximum(target[:, 1], roughness_floor)
            mr[rows, columns, :3] = np.clip(np.rint(old_mr[:, :3] * (1-mask) + target * mask), 0, 255).astype(np.uint8)
            replacements[mr_index] = mr
        mask_image = np.zeros((height, width), dtype=np.uint8)
        mask_image[rows, columns] = np.rint(mask[:, 0] * 255).astype(np.uint8)
        Image.fromarray(mask_image).save(output / f'material-{material_index}-face-mask.png')
        item = {'material_index':material_index, 'material':material.get('name'),
                'base_image_index':base_index, 'mr_image_index':mr_index,
                'subset_triangles':len(face_subset), 'covered_pixels':len(rows),
                'nonzero_mask_pixels':int(np.count_nonzero(mask > .01)),
                'near_full_mask_pixels':int(np.count_nonzero(mask > .95)),
                'eye_covered_pixels':int(np.count_nonzero((eyes > .5) & (mask[:, 0] > .5))),
                'maximum_mask':float(mask.max(initial=0))}
        report['materials'].append(item)
        print(json.dumps({'phase':'face_material_projected', **item}), flush=True)
    image_arguments = []
    for index, pixels in sorted(replacements.items()):
        path = output / f'image-{index}-face.png'
        Image.fromarray(pixels).save(path)
        image_arguments.append(f'{index}={path}')
    if not image_arguments:
        raise ValueError('No visible face material was projected')
    subprocess.run(['node', str(MATERIAL_TOOL), str(source), str(candidate), *image_arguments], check=True)
    report['candidate'] = str(candidate)
    report['elapsed_seconds'] = time.monotonic() - started
    report['image_replacement'] = json.loads(candidate.with_suffix('.glb.json').read_text())
    (output / 'projection-report.json').write_text(json.dumps(report, indent=2), encoding='utf-8')
    landmark_diagnostic(output)
    print(json.dumps({'phase':'face_reference_candidate_ready', 'candidate':str(candidate),
                      'elapsed_seconds':report['elapsed_seconds']}), flush=True)


if __name__ == '__main__':
    main()
