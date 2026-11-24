"""Exploratory lip-color bounds, not a facial landmark detector or registration."""
from pathlib import Path
import json
import cv2
import numpy as np

here=Path(__file__).resolve().parent
design=here.parent
sources={
 'current':(design/'fann-face-jaw-v2/candidate-front-face.png',(390,440,510,515)),
 'pixal':(design/'fann-pixal3d-face-reference-v1/candidate-v3/review/reference-face.png',(390,590,510,665)),
}
report={'scope':'Heuristic warm/red image pixels within manually selected mouth ROIs; not verified anatomical landmarks','sources':{}}
for name,(path,(x0,y0,x1,y1)) in sources.items():
    image=cv2.imdecode(np.fromfile(str(path),dtype=np.uint8),cv2.IMREAD_COLOR)
    if image is None:raise RuntimeError(f'Cannot read {name}')
    roi=image[y0:y1,x0:x1];b,g,r=cv2.split(roi.astype(np.int16))
    lab=cv2.cvtColor(roi,cv2.COLOR_BGR2LAB)
    mask=((r>90)&(lab[:,:,1]>=160)&((r-g)>35)).astype(np.uint8)
    count,labels,stats,centers=cv2.connectedComponentsWithStats(mask,8)
    components=[]
    for i in range(1,count):
        x,y,w,h,area=map(int,stats[i])
        if area>=15:components.append({'bounds':[x+x0,y+y0,x+x0+w,y+y0+h],'area':area,'center':[float(centers[i][0]+x0),float(centers[i][1]+y0)]})
    components.sort(key=lambda c:c['area'],reverse=True)
    substantial=[component for component in components if component['area']>=200]
    report['sources'][name]={'image':str(path),'roi':[x0,y0,x1,y1],'components':components[:8],
      'interpretation':'fragmented candidates; not safe for alignment' if len(substantial)>1 else 'single candidate may include nearby skin or shadows; not safe for alignment'}
(here/'mouth-color-regions.json').write_text(json.dumps(report,indent=2),encoding='utf8')
print(json.dumps(report,ensure_ascii=False))
