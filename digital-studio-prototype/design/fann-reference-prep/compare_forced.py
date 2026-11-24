from pathlib import Path
from PIL import Image
import numpy as np
import rembg

root = Path(__file__).resolve().parents[2]
out = Path(__file__).resolve().parent
source = Image.open(root / 'design' / 'Fann-三维建模参考-A姿-v1.png').convert('RGB')
session = rembg.new_session('u2net', providers=['CPUExecutionProvider'])
result = rembg.remove(source, session=session)
result.save(out / 'Fann-reference-forced-rembg.png')
base = Image.new('RGBA', result.size, (210,210,210,255))
Image.alpha_composite(base,result).convert('RGB').save(out/'Fann-forced-on-light.jpg', quality=90)
a=np.asarray(result.getchannel('A'))
print('bbox=',result.getchannel('A').getbbox(),'alpha quantiles=',np.quantile(a,[0,.01,.1,.5,.75,.9,.99,1]).tolist(),'opaque ratio=',float(np.mean(a>=128)))
