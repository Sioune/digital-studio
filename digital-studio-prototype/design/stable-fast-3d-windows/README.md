# Stable Fast 3D Windows CPU candidate

This is an isolated experimental adaptation. The original official source and
the studio's `dist` files are not modified. This does not include the gated
model weights and does not prove end-to-end generation or visual quality.

- `runtime/` copies `run.py` and `sf3d/` from the official local source. Its
  sole change is to import `gpytoolbox` only when optional triangle remeshing
  is selected. Use the default `--remesh_option none`; triangle remeshing is
  unavailable until that optional dependency is separately built.
- `runtime/load/tets/160_tets.npz` is copied from the pinned official source;
  both copies have SHA-256 `1f4be37efc604d28d55a1a78c2aabefeeab7e63149f541aa45f9dd858ee35bb9`.
  This grid is required at runtime and was missing from the initial copy.
- `texture_baker/` and `uv_unwrapper/` are copies with Windows MSVC compiler
  flags (`/O2 /openmp`) substituted in their setup files. Both were built and
  installed into `../stable-fast-3d-env` with CPU torch 2.4.1.
- `build-extension.cmd` activates the VS 2022 x64 compiler environment, uses
  the isolated venv, disables CUDA/native-architecture flags, and selects two
  compiler jobs. `smoke_extensions.py` rasterizes/interpolates one triangle
  and unwraps a cube; both tests passed on CPU. `pip check` passed and
  `runtime/run.py --help` completed without loading weights.
- The upstream PyPI gpytoolbox 0.2.0 source archive lacks its CMake source;
  the upstream tagged git source is retained separately for future optional
  triangle-remeshing work. No claim is made that this feature works.
- For later inference use the official approved model directory containing
  `config.yaml` and `model.safetensors`, `--device cpu`, and
  `--remesh_option none`. The upstream script also creates a rembg session,
  which may download a separate background-removal model. Real generation,
  runtime, visual quality, model ownership and bones remain unverified.
- The image tokenizer defaults to `facebook/dinov2-large`, which is not in the
  local Hugging Face cache. The actual configuration may override this; verify
  that model's availability before relying on an offline run.
