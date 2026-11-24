from pathlib import Path
import sys
import numpy as np
from PIL import Image

root = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(root / 'design' / 'stable-fast-3d-windows' / 'runtime'))
from sf3d.utils import resize_foreground

out=Path(__file__).resolve().parent
image=Image.open(root / 'design' / 'Fann-三维建模参考-A姿-v1.png').convert('RGBA')
rgba=np.array(image)
alpha=rgba[:,:,3]
alpha[alpha<=1]=0
clean=Image.fromarray(rgba,'RGBA')
clean.save(out / 'Fann-reference-alpha-clean.png')
resize_foreground(clean,.85).save(out / 'Fann-reference-alpha-clean-sf3d.png')
print('before bbox',image.getchannel('A').getbbox(),'after bbox',clean.getchannel('A').getbbox())
