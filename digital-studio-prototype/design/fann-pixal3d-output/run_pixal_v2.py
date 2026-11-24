"""Pixal3D account test. Uses the official Gradio API and visible console input.

The token stays in memory and is not written to the status file. A prior run's
status is retained separately; unknown submission states are never repeated.
"""
from __future__ import annotations

import json
import os
import re
import struct
import sys
import uuid
from pathlib import Path, PurePosixPath
from urllib.parse import quote, urlsplit

os.environ['HF_HUB_DISABLE_IMPLICIT_TOKEN'] = '1'
HERE = Path(__file__).resolve().parent
SOURCE = HERE / 'preprocessed.png'
STATUS = HERE / 'account-v2-status.json'
OUTPUT = HERE / 'Fann-pixal3d-v2.glb'
HOST = 'tencentarc-pixal3d.hf.space'


def save_status(phase: str, **fields: object) -> None:
    tmp = STATUS.with_suffix('.json.tmp')
    tmp.write_text(json.dumps({'phase': phase, **fields}, ensure_ascii=False, indent=2), encoding='utf-8')
    os.replace(tmp, STATUS)


def safe_export_evidence(value: object, token: str, depth: int = 0) -> object:
    """Retain limited file metadata and wrappers, never URLs or credentials."""
    if depth > 5:
        return {'kind': 'depth_limit'}
    if isinstance(value, (list, tuple)):
        return {'kind': 'array', 'items': [safe_export_evidence(x, token, depth + 1) for x in value[:16]]}
    if isinstance(value, dict):
        fields = {}
        for name in ('path', 'orig_name', 'mime_type'):
            field = value.get(name)
            if isinstance(field, str):
                # Paths are useful for recovery, but signed URLs/query strings are not.
                field = field.replace(token, '[redacted]') if token else field
                if '://' in field or '?' in field or '#' in field or any(ord(c) < 32 for c in field):
                    field = '[value omitted]'
                if name == 'path' and not field.startswith('/'):
                    field = '[path omitted]'
                fields[name] = field[:1024]
        size = value.get('size')
        if isinstance(size, int) and not isinstance(size, bool) and size >= 0:
            fields['size'] = size
        children = {}
        for name in ('data', 'file', 'result', 'value', 'output'):
            if name in value and isinstance(value[name], (dict, list, tuple)):
                children[name] = safe_export_evidence(value[name], token, depth + 1)
        return {'kind': 'object', 'fields': fields, 'children': children}
    return {'kind': type(value).__name__}


def file_data_from_evidence(evidence: object) -> dict | None:
    if not isinstance(evidence, dict):
        return None
    if evidence.get('kind') == 'object':
        fields = evidence.get('fields')
        if isinstance(fields, dict) and isinstance(fields.get('path'), str):
            return fields
        children = evidence.get('children')
        if isinstance(children, dict):
            for child in children.values():
                found = file_data_from_evidence(child)
                if found:
                    return found
    if evidence.get('kind') == 'array':
        for child in evidence.get('items', []):
            found = file_data_from_evidence(child)
            if found:
                return found
    return None


def glb_filename(file_data: object) -> str:
    if not isinstance(file_data, dict):
        raise ValueError('导出结果不是预期的文件对象')
    path = file_data.get('path')
    if not isinstance(path, str):
        raise ValueError('导出结果缺少文件路径')
    name = PurePosixPath(path.replace('\\', '/')).name
    if not re.fullmatch(r'result_\d+\.glb', name):
        raise ValueError('导出文件名不符合官方格式')
    return name


def glb_valid(path: Path) -> bool:
    try:
        n = path.stat().st_size
        with path.open('rb') as f:
            header = f.read(20)
            if len(header) != 20:
                return False
            magic, version, total, chunk_len, chunk_type = struct.unpack('<4sIIII', header)
            if magic != b'glTF' or version != 2 or total != n or chunk_type != 0x4E4F534A or chunk_len > n - 20:
                return False
            doc = json.loads(f.read(chunk_len).decode('utf-8'))
            return isinstance(doc, dict) and bool(doc.get('meshes'))
    except (OSError, ValueError, UnicodeError, json.JSONDecodeError, struct.error):
        return False


def retrieve(name: str, remote_url: str | None, token: str) -> None:
    import requests
    # Only send the account token to the official Pixal3D host. The app itself
    # mounts /tmp/ and its frontend uses that route for failed render URLs.
    candidates = []
    if isinstance(remote_url, str):
        u = urlsplit(remote_url)
        if u.scheme == 'https' and u.hostname == HOST and not u.username and not u.password:
            candidates.append(remote_url)
    fallback = f'https://{HOST}/tmp/{quote(name)}'
    if fallback not in candidates:
        candidates.append(fallback)
    part = OUTPUT.with_suffix('.glb.part')
    for url in candidates:
        try:
            with requests.get(url, headers={'Authorization': 'Bearer ' + token}, stream=True,
                              timeout=(15, 120), allow_redirects=False) as r:
                if r.status_code in (403, 404) and url != fallback:
                    continue
                r.raise_for_status()
                with part.open('wb') as f:
                    for chunk in r.iter_content(1024 * 1024):
                        if chunk:
                            f.write(chunk)
            if not glb_valid(part):
                raise ValueError('模型文件不完整或不是有效的 GLB 网格')
            os.replace(part, OUTPUT)
            return
        finally:
            if part.exists():
                part.unlink()
    raise RuntimeError('导出文件下载失败')


def self_test() -> int:
    import tempfile
    assert glb_filename({'path': '/home/user/app/tmp/result_123456.glb'}) == 'result_123456.glb'
    try:
        glb_filename({'path': '/tmp/secret.txt'})
        raise AssertionError('bad name accepted')
    except ValueError:
        pass
    evidence = safe_export_evidence({'data': [{'path': '/tmp/result_123.glb', 'orig_name': 'result_123.glb',
                                                'url': 'https://example.invalid/?token=hf_secret'}]}, 'hf_secret')
    assert 'hf_secret' not in json.dumps(evidence) and 'https://' not in json.dumps(evidence)
    assert glb_filename(file_data_from_evidence(evidence)) == 'result_123.glb'
    with tempfile.TemporaryDirectory() as d:
        p = Path(d) / 'test.glb'
        doc = b'{"asset":{"version":"2.0"},"meshes":[{}]}'
        doc += b' ' * (-len(doc) % 4)
        p.write_bytes(struct.pack('<4sIIII', b'glTF', 2, 20 + len(doc), len(doc), 0x4E4F534A) + doc)
        assert glb_valid(p)
        p.write_bytes(b'not a model')
        assert not glb_valid(p)
    from gradio_client import Client
    import inspect
    assert 'download_files' in inspect.signature(Client).parameters
    assert SOURCE.is_file()
    print('本地自检通过（未联网，未提交任务）。')
    return 0


def main() -> int:
    if sys.argv[1:] == ['--self-test']:
        return self_test()
    if sys.argv[1:]:
        print('参数无效。')
        return 2
    if not sys.stdin.isatty():
        print('请在 PowerShell 窗口中运行。')
        return 2
    status = json.loads(STATUS.read_text(encoding='utf-8')) if STATUS.exists() else {}
    phase = status.get('phase', 'new')
    if phase in ('generation_submitting', 'export_submitting'):
        print(f'上次任务提交结果待核对（{phase}），未再次提交。请告诉助手。')
        return 1
    if phase == 'complete' and glb_valid(OUTPUT):
        print(f'模型已下载：{OUTPUT}')
        return 0
    if phase not in ('new', 'generated', 'export_result_received', 'exported'):
        print(f'当前记录不能自动继续（{phase}），请告诉助手。')
        return 1
    try:
        token = input('请输入 Hugging Face 只读令牌（输入可见，请勿发到聊天或截图）：').strip()
    except (EOFError, KeyboardInterrupt):
        print('\n已取消。')
        return 1
    if not token:
        print('未输入令牌。')
        return 1
    from gradio_client import Client, handle_file
    session = status.get('session_id') or ('fann_' + uuid.uuid4().hex)
    try:
        client = Client('TencentARC/Pixal3D', token=token, verbose=False, download_files=False, analytics_enabled=False)
        if phase == 'new':
            save_status('generation_submitting', session_id=session)
            print('正在提交三维生成；请保持窗口打开。', flush=True)
            result = client.predict(image=handle_file(str(SOURCE)), seed=42, resolution=1536,
                                    session_id=session, api_name='/generate_3d')
            state = result.get('state_path') if isinstance(result, dict) else None
            if not isinstance(state, str) or not state:
                raise ValueError('生成结果缺少状态路径')
            save_status('generated', session_id=session, state_path=state)
            status = {'state_path': state}
            phase = 'generated'
        if phase == 'generated':
            state = status.get('state_path')
            if not isinstance(state, str) or not state:
                raise ValueError('已生成记录缺少状态路径')
            save_status('export_submitting', session_id=session, state_path=state)
            print('三维生成完成，正在提取 GLB。', flush=True)
            result = client.predict(state_path=state, decimation_target=1000000, texture_size=4096,
                                    session_id=session, api_name='/extract_glb_api')
            evidence = safe_export_evidence(result, token)
            # Store the response evidence before inspecting or downloading it.
            save_status('export_result_received', session_id=session, state_path=state, export_evidence=evidence)
            file_data = file_data_from_evidence(evidence)
            name = glb_filename(file_data)
            save_status('exported', session_id=session, state_path=state, result_name=name)
            status = {'state_path': state, 'result_name': name}
            remote_url = result.get('url') if isinstance(result, dict) else None
        elif phase == 'export_result_received':
            file_data = file_data_from_evidence(status.get('export_evidence'))
            name = glb_filename(file_data)
            save_status('exported', session_id=session, state_path=status.get('state_path'), result_name=name)
            remote_url = None
        else:
            name = status.get('result_name')
            if not isinstance(name, str) or not re.fullmatch(r'result_\d+\.glb', name):
                raise ValueError('导出记录文件名无效')
            remote_url = None
        print('模型已导出，正在下载并检查文件。', flush=True)
        retrieve(name, remote_url, token)
        save_status('complete', session_id=session, output=str(OUTPUT), bytes=OUTPUT.stat().st_size)
        print(f'模型已下载：{OUTPUT}（{OUTPUT.stat().st_size} 字节）', flush=True)
        return 0
    except KeyboardInterrupt:
        print('\n任务中断，请告诉助手当前提示后再决定如何继续。')
        return 1
    except Exception as exc:
        # Only fixed types and numeric status are printed, not URLs or response text.
        response = getattr(exc, 'response', None)
        code = getattr(response, 'status_code', None)
        suffix = f'（HTTP {code}）' if isinstance(code, int) else ''
        print(f'任务未完成：{type(exc).__name__}{suffix}。请把此行发给助手检查。')
        return 1


if __name__ == '__main__':
    raise SystemExit(main())
