import json
import os
import shutil
import sys
import uuid
from pathlib import Path

os.environ['HF_HUB_DISABLE_IMPLICIT_TOKEN'] = '1'
from gradio_client import Client, handle_file

here = Path(__file__).resolve().parent
reference = here.parent / 'Fann-三维建模参考-A姿-v1.png'
session = 'fann_' + uuid.uuid4().hex

def emit(msg):
    print(msg, flush=True)

try:
    if not reference.is_file():
        raise FileNotFoundError('Fann source reference missing')
    emit('Connecting to official Pixal3D...')
    client = Client('https://tencentarc-pixal3d.hf.space/', verbose=False)
    emit('Uploading authorized reference and preprocessing...')
    processed = client.predict(image=handle_file(str(reference)), api_name='/preprocess')
    if not processed or not Path(processed).is_file():
        raise RuntimeError('Preprocess did not return a local file')
    shutil.copyfile(processed, here / 'preprocessed.png')
    emit('Preprocessing succeeded; generating one model at 1536...')
    result = client.predict(image=handle_file(processed), seed=42, resolution=1536,
                            session_id=session, api_name='/generate_3d')
    if not isinstance(result, dict):
        raise RuntimeError('Generation did not return a state dictionary')
    emit('Generation response keys: ' + ', '.join(sorted(result.keys())))
    state_path = result.get('state_path')
    if not isinstance(state_path, str) or not state_path:
        raise RuntimeError('Generation did not return a state path')
    (here / 'generation_state.json').write_text(json.dumps({'state_path':state_path, 'session_id':session}, ensure_ascii=False), encoding='utf-8')
    emit('Generation succeeded; extracting GLB at texture size 4096...')
    # Official front-end's default target and texture sizes.
    glb = client.predict(state_path=state_path, decimation_target=1000000,
                         texture_size=4096, session_id=session, api_name='/extract_glb_api')
    if not glb or not Path(glb).is_file():
        raise RuntimeError('Export did not return a local file')
    out = here / 'Fann-pixal3d.glb'
    shutil.copyfile(glb, out)
    emit('GLB downloaded: ' + str(out) + ' (' + str(out.stat().st_size) + ' bytes)')
except Exception as exc:
    emit('Run failed: ' + type(exc).__name__ + ': ' + str(exc))
    sys.exit(1)
