# Stable Fast 3D CPU Python dependencies

2026-11-09. Installed in `stable-fast-3d-env` only. torch 2.4.1+cpu, torchvision 0.19.1+cpu and numpy 1.26.4 preserved. Pinned main dependencies including rembg 2.0.57 plus onnxruntime 1.19.2 (CPU) installed; pip check and module import passed.

Not installed: gpytoolbox 0.2.0, texture_baker, uv_unwrapper. The official gpytoolbox version does not have a CPython 3.12 Windows wheel on the configured index; source build needs a compatible compiler. Current `run.py --help` exits with `ModuleNotFoundError: No module named 'gpytoolbox'`. The two project-native extensions also require building. Re-run dependency checks and perform real mesh/texture bake after compilation.

No restricted weights were downloaded, no license accepted, and no generation or model-quality validation was done.
