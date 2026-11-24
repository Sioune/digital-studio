from pathlib import Path
import os
import subprocess
import sys

here = Path(__file__).resolve().parent
project = here.parent.parent
runtime = here / 'runtime'
weights = here / 'official-weights'
reference = project / 'design' / 'fann-reference-prep' / 'Fann-reference-alpha-clean.png'
output = project / 'design' / 'fann-sf3d-output'
python = project / 'design' / 'stable-fast-3d-env' / 'Scripts' / 'python.exe'
if output.exists():
    raise SystemExit('Output directory already exists; refusing to overwrite')
output.mkdir()
env = os.environ.copy()
env.update({'HF_HUB_CACHE':str(here / 'hf-cache'), 'HF_HUB_OFFLINE':'1', 'TRANSFORMERS_OFFLINE':'1', 'OMP_NUM_THREADS':'4', 'MKL_NUM_THREADS':'4', 'PYTHONUTF8':'1', 'PYTHONUNBUFFERED':'1'})
command = [str(python), '-u', str(runtime / 'run.py'), str(reference), '--device','cpu','--pretrained-model',str(weights),'--output-dir',str(output),'--texture-resolution','1024','--remesh_option','none','--batch_size','1']
with (output/'stdout.log').open('w',encoding='utf-8') as out, (output/'stderr.log').open('w',encoding='utf-8') as err:
    process = subprocess.Popen(command, cwd=runtime, env=env, stdout=out, stderr=err, creationflags=subprocess.CREATE_NO_WINDOW)
(output/'process.pid').write_text(str(process.pid), encoding='ascii')
print(f'CPU inference started: PID {process.pid}')
