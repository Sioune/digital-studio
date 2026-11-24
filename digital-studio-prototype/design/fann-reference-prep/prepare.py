from pathlib import Path
import sys
from PIL import Image
import rembg

root = Path(__file__).resolve().parents[2]
runtime = root / 'design' / 'stable-fast-3d-windows' / 'runtime'
sys.path.insert(0, str(runtime))
from sf3d.utils import remove_background, resize_foreground

source = root / 'design' / 'Fann-三维建模参考-A姿-v1.png'
out = Path(__file__).resolve().parent
original = Image.open(source).convert('RGBA')
session = rembg.new_session('u2net', providers=['CPUExecutionProvider'])
transparent = remove_background(original, session)
transparent.save(out / 'Fann-reference-cutout.png')
prepared = resize_foreground(transparent, 0.85)
prepared.save(out / 'Fann-reference-prepared.png')
mask = transparent.getchannel('A')
print(f'source={original.size}; foreground={mask.getbbox()}; prepared={prepared.size}; alpha={mask.getextrema()}')
