"""Attempt anatomical mouth landmarks on two rendered candidate faces."""
from pathlib import Path
import json
import cv2
import numpy as np
import mediapipe as mp
from mediapipe.tasks.python import BaseOptions,vision

here=Path(__file__).resolve().parent;design=here.parent
model=design/'facefit-research/testdata/face_landmarker.task'
sources={'current':design/'fann-face-jaw-v2/candidate-front-face.png','pixal':design/'fann-pixal3d-face-reference-v1/candidate-v3/review/reference-face.png'}
indices={'left_corner':61,'right_corner':291,'upper_lip':13,'lower_lip':14,'upper_border':0,'lower_border':17}
options=vision.FaceLandmarkerOptions(base_options=BaseOptions(model_asset_buffer=model.read_bytes(),delegate=BaseOptions.Delegate.CPU),num_faces=1)
report={'scope':'single-view image-space model estimates; not manually validated anatomical or 3D correspondences','results':{}}
with vision.FaceLandmarker.create_from_options(options) as detector:
    for name,path in sources.items():
        image=cv2.imdecode(np.fromfile(str(path),dtype=np.uint8),cv2.IMREAD_COLOR)
        if image is None:raise RuntimeError('Unable to read '+name)
        rgb=cv2.cvtColor(image,cv2.COLOR_BGR2RGB);result=detector.detect(mp.Image(image_format=mp.ImageFormat.SRGB,data=rgb))
        if not result.face_landmarks:report['results'][name]={'detected':False};continue
        points=result.face_landmarks[0];height,width=image.shape[:2]
        report['results'][name]={'detected':True,'landmarks':{key:[points[i].x*width,points[i].y*height] for key,i in indices.items()}}
if all(report['results'][key].get('detected') for key in sources):
    keys=list(indices)
    src=np.array([report['results']['pixal']['landmarks'][key] for key in keys],dtype=np.float64)
    dst=np.array([report['results']['current']['landmarks'][key] for key in keys],dtype=np.float64)
    matrix,_=cv2.estimateAffinePartial2D(src,dst,method=cv2.LMEDS)
    if matrix is not None:
        delta=(src@matrix[:,:2].T+matrix[:,2])-dst
        report['image_space_fit']={'method':'2D similarity only, estimated on same six points','matrix':matrix.tolist(),'residuals_px':{key:float(np.linalg.norm(delta[i])) for i,key in enumerate(keys)},'warning':'in-sample image alignment only; does not establish 3D alignment, stitching, surface orientation or identity'}
(here/'mediapipe-mouth-result.json').write_text(json.dumps(report,indent=2),encoding='utf8')
print(json.dumps(report,ensure_ascii=False))
