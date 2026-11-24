"""Experimental Pixal3D saved-state -> GLB adapter for Apple MLX.

Run from a checkout of lyonsno/pixal3d-mlx; this adapter has not been tested on
Mac. It uses Tencent's two public Pixal3D-T decoder checkpoints. It does not
run image generation. The result still needs visual and rigging checks.
"""
import argparse
import gc
from pathlib import Path

import numpy as np


def load_state(path):
    with np.load(path, allow_pickle=False) as data:
        required = {'shape_slat_feats', 'tex_slat_feats', 'coords', 'res'}
        if not required.issubset(data.files):
            raise ValueError('NPZ 缺少形体、纹理、坐标或分辨率')
        shape = np.asarray(data['shape_slat_feats'], dtype=np.float32)
        tex = np.asarray(data['tex_slat_feats'], dtype=np.float32)
        coords = np.asarray(data['coords'], dtype=np.int32)
        res = int(data['res'])
    if shape.ndim != 2 or shape.shape[1] != 32 or tex.shape != shape.shape:
        raise ValueError('形体或纹理潜变量尺寸不正确')
    if coords.shape != (len(shape), 4) or res <= 0:
        raise ValueError('坐标或分辨率不正确')
    if not np.isfinite(shape).all() or not np.isfinite(tex).all():
        raise ValueError('潜变量包含非有限数值')
    return shape, tex, coords, res


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--state', required=True)
    parser.add_argument('--output', default='Fann-mac-experimental.glb')
    parser.add_argument('--texture-size', type=int, default=1024, choices=[512, 1024, 2048, 4096])
    parser.add_argument('--target-faces', type=int, default=150000)
    parser.add_argument('--inspect-only', action='store_true')
    args = parser.parse_args()
    shape, tex, coords, res = load_state(args.state)
    print(f'状态文件已读取：{len(coords)} 个坐标，分辨率 {res}', flush=True)
    if args.inspect_only:
        return
    out = Path(args.output)
    if out.exists():
        raise FileExistsError('输出已存在，请指定新路径，避免覆盖')

    import mlx.core as mx
    import trimesh
    from PIL import Image
    from huggingface_hub import hf_hub_download
    from trimesh.visual.material import PBRMaterial
    from trellmlx.weight_loader import load_weights
    from trellmlx.cleanup import cleanup_model
    from trellmlx.models.shape_slat_decoder import SLatDecoder
    from trellmlx.mesh_extract import decoder_output_to_mesh
    from trellmlx.texture_bake import uv_unwrap, bake_texture
    from generate import _cleanup_and_simplify_mesh
    from generate_pixal3d import to_pixal3d_glb_frame

    print('下载或读取 Pixal3D-T 的两个解码器；不下载完整生成模型。', flush=True)
    revision = 'b0cb2e1b794cab9aa0ac38a95d794a4d9337437f'
    shape_weights = hf_hub_download('TencentARC/Pixal3D-T', filename='ckpts/shape_dec_next_dc_f16c32_fp16.safetensors', revision=revision)
    tex_weights = hf_hub_download('TencentARC/Pixal3D-T', filename='ckpts/tex_dec_next_dc_f16c32_fp16.safetensors', revision=revision)
    coords_mx = mx.array(coords)
    print('解码形体……', flush=True)
    shape_decoder = SLatDecoder(out_channels=7, pred_subdiv=True)
    load_weights(shape_decoder, shape_weights, verbose=False)
    feats, decoded_coords, subs = shape_decoder(mx.array(shape), coords_mx, return_subs=True)
    mx.eval(feats, decoded_coords, *subs)
    feats_np, coords_np = np.array(feats), np.array(decoded_coords)
    cleanup_model(shape_decoder)
    del shape_decoder, feats, decoded_coords
    gc.collect()
    mx.metal.clear_cache()
    vertices, faces = decoder_output_to_mesh(feats_np, coords_np, resolution=res)
    del feats_np, coords_np
    vertices, faces = _cleanup_and_simplify_mesh(vertices, faces, target_faces=args.target_faces,
                                                  no_cleanup=False, keep_largest=False)
    if not len(vertices) or not len(faces):
        raise ValueError('形体解码没有得到网格')
    print(f'解码纹理：{len(vertices)} 顶点，{len(faces)} 面……', flush=True)
    tex_decoder = SLatDecoder(out_channels=6, pred_subdiv=False)
    load_weights(tex_decoder, tex_weights, verbose=False)
    tex_out, tex_coords = tex_decoder(mx.array(tex), coords_mx, guide_subs=subs)
    tex_out = tex_out * 0.5 + 0.5
    mx.eval(tex_out, tex_coords)
    tex_np, tex_coords_np = np.array(tex_out), np.array(tex_coords)[:, 1:4]
    cleanup_model(tex_decoder)
    del tex_decoder, tex_out, tex_coords, subs
    gc.collect()
    mx.metal.clear_cache()
    uv_verts, uv_faces, uvs, mapping = uv_unwrap(vertices, faces)
    base, metal_rough, alpha = bake_texture(uv_verts, uv_faces, uvs, mapping,
                                            tex_coords_np, tex_np, res,
                                            texture_size=args.texture_size, backend='gpu')
    export_verts = to_pixal3d_glb_frame(uv_verts)
    export_uvs = uvs.copy()
    export_uvs[:, 1] = 1 - export_uvs[:, 1]
    mesh = trimesh.Trimesh(vertices=export_verts, faces=uv_faces, process=False)
    material = PBRMaterial(baseColorTexture=Image.fromarray(base),
                           baseColorFactor=np.array([255, 255, 255, 255], dtype=np.uint8),
                           metallicRoughnessTexture=Image.fromarray(metal_rough),
                           metallicFactor=1.0, roughnessFactor=1.0,
                           alphaMode=alpha, doubleSided=True)
    result = trimesh.Trimesh(vertices=export_verts, faces=uv_faces, vertex_normals=mesh.vertex_normals,
                             process=False,
                             visual=trimesh.visual.TextureVisuals(uv=export_uvs, material=material))
    out.parent.mkdir(parents=True, exist_ok=True)
    result.export(str(out))
    print(f'已导出候选：{out}。需要检查外观、材质和骨骼。', flush=True)


if __name__ == '__main__':
    main()
