# Fann saved-state CPU geometry decoder

This independent prototype decoded the existing Fann Pixal3D state on the
current Windows computer using PyTorch CPU. It does not change `dist/` or the
running studio. The exported asset currently contains raw geometry. Texture,
UV processing, rigging, animation and studio integration are separate steps.

## Verified run

- PyTorch `2.4.1+cpu`, CPU capability AVX2, six execution threads.
- The original state has 6,365 rows of 32-channel shape features and coordinates
  in a 96-cell grid. Its original output resolution is 1536.
- Shape features and coordinates were read directly. No additional latent
  denormalization, coordinate requantization or resolution reduction was used.
- The 292 tensor names and shapes were checked against the complete decoder
  architecture. Export proceeds only after every checkpoint tensor was used.
- Five toy tests passed. They compare chunked sparse convolution with a dense
  convolution at active sites, test sparse boundaries, channel-to-spatial
  ordering, FP32 affine normalization and checkpoint mapping.
- Actual decode points were `6365 → 28663 → 132186 → 626040 → 2976007`.
- The shape decode and raw mesh export completed in 207.343 seconds on this run.
- Initial available physical memory was 9.556 GiB. Peak process working set was
  4.570 GiB, peak pagefile/private usage was 5.053 GiB. These measurements are
  total process peaks for this run.

The GLB header, declared length, mesh count and accessor counts were separately
read after export.

| Output | Actual result |
| --- | --- |
| File | `output/Fann-Pixal3D-CPU-geometry.glb` |
| Bytes | 119,833,940 |
| Vertices | 2,968,158 |
| Triangles | 7,017,936 |
| SHA256 | `10029b0a18fb98f2212485a53154aae94bb6b96350530269ca89ff72b3596e1a` |

`output/result.json` records source identities, precision, model parameters,
duration, output bounds and memory. `output/progress.json` records each decoder
level and memory observations. `output/decoded-shape.npz` contains the final
7-channel geometry features, coordinates, `res=1536`, and boolean
`subdivision_0` through `subdivision_3` masks for guided texture decoding.

## Commands on this computer

Run from the `digital-studio-prototype` directory in PowerShell.

```powershell
& "design/stable-fast-3d-env/Scripts/python.exe" "design/fann-pixal3d-cpu/test_decoder_cpu.py"
& "design/stable-fast-3d-env/Scripts/python.exe" "design/fann-pixal3d-cpu/download_shape.py"
& "design/stable-fast-3d-env/Scripts/python.exe" "design/fann-pixal3d-cpu/run_shape.py" --threads 6 --temporary-mib 64 --output "design/fann-pixal3d-cpu/output-new-run"
```

The downloader fetches only the public 948,490,494-byte shape decoder at fixed
TencentARC/Pixal3D-T revision `b0cb2e1b794cab9aa0ac38a95d794a4d9337437f`.
It verifies published size and SHA256, and can resume its own partial download.
It does not use an account token, upload the state or invoke cloud generation.

The executor accesses checkpoint tensors on demand, gathers convolution edges
in bounded chunks, processes MLP rows in chunks and checks large allocations
against current available memory with a two-GiB reserve. It never creates an
`N × 27 × channels` feature volume. The recorded chunk target was 64 MiB.

## Numerical and geometry scope

The entry/output projections and LayerNorm affine arithmetic use FP32. The
decoder torso uses FP16 boundaries. Sparse convolution accumulates in FP32,
adds bias in FP32 and casts once, corresponding to the mathematical ordering
of the selected official split-K path. CPU BLAS reduction ordering can differ
from CUDA. Bitwise identity with the original CUDA decode has not been proved.

Channel-to-spatial keeps parent-major continuous eight-child slices. The first
spatial coordinate uses child bit 0, then bit 1 and bit 2. Subdivision uses a
strict `logits > 0` threshold. Terminal normalization uses `eps=1e-5`, following
the official decoder. Block normalization uses `eps=1e-6` and applies affine
arithmetic before rounding back to the torso dtype.

Mesh extraction reuses the existing pure-NumPy flexible dual-grid extractor in
`design/pixal3d-mac-research/trellmlx/mesh_extract.py`. The Pixal export-frame
rotation composes to `(-x, y, -z)`, with no winding reversal. No CuMesh
`fill_holes`, remeshing, UV unwrapping, texture, skeleton or animation was
applied. This high-density geometry needs independent visual review and
preparation before use in the studio.

Per-level NPZ files retain decoded features, coordinates and accumulated
subdivision masks for inspection. The current shape executor has no
resume/start-level input. Rerunning it begins with the saved original latent.
If only downstream mesh processing needs a retry, the completed
`decoded-shape.npz` should be reused independently.

## Source contracts

- [Official shape decoder configuration](https://huggingface.co/TencentARC/Pixal3D-T/blob/b0cb2e1b794cab9aa0ac38a95d794a4d9337437f/ckpts/shape_dec_next_dc_f16c32_fp16.json)
- [Official sparse decoder implementation](https://huggingface.co/spaces/TencentARC/Pixal3D/blob/40a1519aadf70a82110a500997c19b626668a144/trellis2/models/sc_vaes/sparse_unet_vae.py)
- [Official channel-to-spatial operator](https://huggingface.co/spaces/TencentARC/Pixal3D/blob/40a1519aadf70a82110a500997c19b626668a144/trellis2/modules/sparse/spatial/spatial2channel.py)
- [Official LayerNorm32](https://huggingface.co/spaces/TencentARC/Pixal3D/blob/40a1519aadf70a82110a500997c19b626668a144/trellis2/modules/norm.py)
- [FlexGEMM split-K convolution](https://github.com/JeffreyXiang/FlexGEMM/blob/main/flex_gemm/kernels/triton/spconv/sparse_submanifold_conv_fwd_masked_implicit_gemm_splitk.py)
- [Existing Apple MLX implementation](https://github.com/lyonsno/pixal3d-mlx)
