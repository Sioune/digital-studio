"""Download the public fixed-revision Pixal3D texture decoder and config."""
import hashlib
import json
from pathlib import Path
import time

import requests


HERE = Path(__file__).resolve().parent
REVISION = 'b0cb2e1b794cab9aa0ac38a95d794a4d9337437f'
NAME = 'tex_dec_next_dc_f16c32_fp16.safetensors'
CONFIG_NAME = 'tex_dec_next_dc_f16c32_fp16.json'
BASE_URL = f'https://huggingface.co/TencentARC/Pixal3D/resolve/{REVISION}/ckpts/'
EXPECTED_BYTES = 948458812
EXPECTED_SHA256 = '97ea69addea2ecd9312910f5f548234665eef51c088386180b7cd5b258645e3c'
CONFIG_GIT_BLOB_SHA1 = 'e17107bef522e2aded7b3bc22ef421b57e16e779'


def sha256(path):
    digest = hashlib.sha256()
    with path.open('rb') as stream:
        for chunk in iter(lambda: stream.read(4 * 1024 * 1024), b''):
            digest.update(chunk)
    return digest.hexdigest()


def main():
    folder = HERE / 'weights'
    folder.mkdir(parents=True, exist_ok=True)
    response = requests.get(BASE_URL + CONFIG_NAME, timeout=30)
    response.raise_for_status()
    config_bytes = response.content
    blob = hashlib.sha1(f'blob {len(config_bytes)}\0'.encode() + config_bytes).hexdigest()
    if blob != CONFIG_GIT_BLOB_SHA1:
        raise ValueError('Fixed-revision texture config differs from the published Git blob')
    config = response.json()
    args = config['args']
    if config['name'] != 'SparseUnetVaeDecoder' or args['out_channels'] != 6 or args['pred_subdiv'] is not False or args['use_fp16'] is not True:
        raise ValueError('Texture decoder config does not match the guided six-channel contract')
    if args['model_channels'] != [1024,512,256,128,64] or args['num_blocks'] != [4,16,8,4,0] or args['latent_channels'] != 32:
        raise ValueError('Texture decoder architecture differs from the retained latent contract')
    (folder / CONFIG_NAME).write_bytes(config_bytes)
    target = folder / NAME
    partial = folder / (NAME + '.part')
    if target.exists():
        if target.stat().st_size == EXPECTED_BYTES and sha256(target) == EXPECTED_SHA256:
            print('TEXTURE_WEIGHTS_READY', target, flush=True)
            return
        raise ValueError('Existing texture decoder does not match the published file')
    offset = partial.stat().st_size if partial.exists() else 0
    headers = {'Range':f'bytes={offset}-'} if offset else {}
    started = time.monotonic()
    with requests.get(BASE_URL+NAME+'?download=true', headers=headers, stream=True, timeout=(30,60)) as download:
        download.raise_for_status()
        if offset and download.status_code != 206:
            offset = 0
        if offset and not download.headers.get('Content-Range','').startswith(f'bytes {offset}-'):
            raise ValueError('Texture resume range does not match the partial checkpoint')
        written = offset
        reported = offset
        with partial.open('ab' if offset else 'wb') as stream:
            for chunk in download.iter_content(chunk_size=4*1024*1024):
                stream.write(chunk)
                written += len(chunk)
                if written > EXPECTED_BYTES:
                    raise ValueError('Texture response exceeds the published checkpoint size')
                if written-reported >= 64*1024*1024:
                    print('TEXTURE_DOWNLOAD',written,EXPECTED_BYTES,round(time.monotonic()-started,1),flush=True)
                    reported = written
    if partial.stat().st_size != EXPECTED_BYTES or sha256(partial) != EXPECTED_SHA256:
        raise ValueError('Texture decoder size or SHA256 differs from the published file')
    partial.replace(target)
    (folder / 'texture-source.json').write_text(json.dumps({
        'repository':'TencentARC/Pixal3D', 'revision':REVISION,
        'weights_file':NAME, 'bytes':EXPECTED_BYTES, 'sha256':EXPECTED_SHA256,
        'config_file':CONFIG_NAME, 'config_git_blob_sha1':blob,
        'public_download':True, 'account_or_upload_used':False,
    },indent=2),encoding='utf-8')
    print('TEXTURE_WEIGHTS_READY',target,flush=True)


if __name__ == '__main__':
    main()
