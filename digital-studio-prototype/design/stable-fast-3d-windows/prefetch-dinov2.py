"""Prefetch official public DINOv2 dependencies for the isolated SF3D trial."""
import os
from pathlib import Path
from huggingface_hub import snapshot_download

base = Path(__file__).resolve().parent
cache = base / "hf-cache"
os.environ["HF_HUB_DISABLE_IMPLICIT_TOKEN"] = "1"
print("Downloading official public facebook/dinov2-large files into", cache, flush=True)
path = snapshot_download(
    repo_id="facebook/dinov2-large",
    allow_patterns=["config.json", "model.safetensors"],
    cache_dir=str(cache),
    token=False,
)
print("Download completed:", path, flush=True)
