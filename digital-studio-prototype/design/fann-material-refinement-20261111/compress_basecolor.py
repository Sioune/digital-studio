"""Create a high-quality 4:4:4 display texture beside the lossless bake."""
import hashlib
import json
import math
from pathlib import Path
import numpy as np
from PIL import Image

HERE = Path(__file__).resolve().parent
source = HERE / 'face-basecolor.png'
target = HERE / 'face-basecolor-q96.jpg'
original = Image.open(source).convert('RGB')
original.save(target,quality=96,subsampling=0,optimize=True)
decoded = Image.open(target).convert('RGB')
difference = np.asarray(original,dtype=np.float32)-np.asarray(decoded,dtype=np.float32)
mse = float(np.mean(difference*difference))
report = {
    'source':source.name,
    'output':target.name,
    'size':list(original.size),
    'jpeg_quality':96,
    'chroma_subsampling':'4:4:4',
    'source_bytes':source.stat().st_size,
    'output_bytes':target.stat().st_size,
    'sha256':hashlib.sha256(target.read_bytes()).hexdigest(),
    'full_atlas_psnr_db':10*math.log10(255*255/mse) if mse else None,
    'full_atlas_absolute_error_p95':float(np.percentile(np.abs(difference),95)),
    'full_atlas_absolute_error_p99':float(np.percentile(np.abs(difference),99)),
    'note':'The lossless PNG and original bake remain available. These atlas metrics do not establish facial identity or runtime visual acceptance.',
}
(HERE / 'basecolor-compression.json').write_text(json.dumps(report,indent=2),encoding='utf-8')
print(json.dumps(report))
