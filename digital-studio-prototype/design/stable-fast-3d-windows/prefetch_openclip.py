from pathlib import Path
from huggingface_hub import hf_hub_download
import hashlib
cache = Path(__file__).resolve().parent / 'hf-cache'
p = Path(hf_hub_download(repo_id='laion/CLIP-ViT-B-32-laion2B-s34B-b79K', filename='open_clip_pytorch_model.bin', cache_dir=str(cache), token=False))
h = hashlib.sha256()
with p.open('rb') as f:
    for b in iter(lambda: f.read(8*1024*1024), b''):
        h.update(b)
expected = '1bd3c7172de5b207ceac554f5ab5266166f3b9baccc9af5989bc801016d080ad'
if p.stat().st_size != 605219813 or h.hexdigest() != expected:
    raise RuntimeError('CLIP weights integrity mismatch')
print('Public OpenCLIP weights verified')
