"""Resume GLB export from the already-generated Pixal3D state.

The prior generation record stays unchanged. The Hugging Face token is read
visibly as requested and is used only in the current process.
"""
from __future__ import annotations

import json
import os
from pathlib import Path
import re
import sys

os.environ['HF_HUB_DISABLE_IMPLICIT_TOKEN'] = '1'
import run_pixal_v2 as common

HERE = Path(__file__).resolve().parent
PREVIOUS = HERE / 'account-v2-status.json'
STATUS = HERE / 'account-export-resume-status.json'


def save(phase: str, **fields: object) -> None:
    tmp = STATUS.with_suffix('.json.tmp')
    tmp.write_text(json.dumps({'phase': phase, **fields}, ensure_ascii=False, indent=2), encoding='utf-8')
    os.replace(tmp, STATUS)


def safe_error(exc: BaseException, token: str) -> str:
    # Preserve useful service diagnostics but remove the credential and URLs.
    message = str(exc)
    if token:
        message = message.replace(token, '[令牌已隐藏]')
    message = re.sub(r'https?://[^\s<>"\']+', '[网址已省略]', message)
    message = ''.join(c if c in '\n\t' or ord(c) >= 32 else ' ' for c in message)
    return message[:3000]


def source_state() -> tuple[str, str]:
    state = json.loads(PREVIOUS.read_text(encoding='utf-8'))
    if state.get('phase') not in ('generated', 'export_submitting'):
        raise ValueError('原任务没有可恢复的生成状态')
    state_path = state.get('state_path')
    session_id = state.get('session_id')
    if not isinstance(state_path, str) or not state_path.startswith('/home/user/app/tmp/state_') or not state_path.endswith('.npz'):
        raise ValueError('原任务的模型状态路径缺失或格式不符')
    if not isinstance(session_id, str) or not session_id.startswith('fann_'):
        raise ValueError('原任务的会话记录缺失')
    return state_path, session_id


def self_test() -> int:
    token = 'hf_example_secret'
    msg = safe_error(ValueError(f'bad {token} https://example.invalid/?token={token}'), token)
    assert token not in msg and 'https://' not in msg and 'bad' in msg
    state_path, session_id = source_state()
    assert state_path.endswith('.npz') and session_id.startswith('fann_')
    assert common.glb_filename({'path': '/home/user/app/tmp/result_123.glb'}) == 'result_123.glb'
    print('本地恢复准备检查通过；未联网、未提交任务。')
    return 0


def main() -> int:
    if sys.argv[1:] == ['--self-test']:
        return self_test()
    if sys.argv[1:] or not sys.stdin.isatty():
        print('请在 PowerShell 交互窗口运行。')
        return 2
    try:
        state_path, session_id = source_state()
        previous = json.loads(STATUS.read_text(encoding='utf-8')) if STATUS.exists() else {}
    except (OSError, ValueError, json.JSONDecodeError) as exc:
        print(f'无法读取已生成模型的记录：{type(exc).__name__}')
        return 1
    phase = previous.get('phase', 'new')
    if phase == 'complete' and common.glb_valid(common.OUTPUT):
        print(f'模型已下载：{common.OUTPUT}')
        return 0
    if phase == 'export_submitting':
        print('上次导出状态未知，请先告诉助手检查。')
        return 1
    if phase not in ('new', 'export_failed', 'export_result_received', 'exported'):
        print(f'当前状态无法自动继续：{phase}')
        return 1
    try:
        token = input('请输入 Hugging Face 只读令牌（输入可见，请勿发到聊天或截图）：').strip()
    except (EOFError, KeyboardInterrupt):
        print('\n已取消。')
        return 1
    if not token:
        print('未输入令牌。')
        return 1
    from gradio_client import Client
    from gradio_client.exceptions import AppError
    try:
        client = Client('TencentARC/Pixal3D', token=token, verbose=False, download_files=False, analytics_enabled=False)
        if phase in ('new', 'export_failed'):
            save('export_submitting', state_path=state_path, session_id=session_id)
            print('复用已生成的三维模型，正在提取 GLB；不会重新生成。', flush=True)
            try:
                result = client.predict(state_path=state_path, decimation_target=1000000, texture_size=4096,
                                        session_id=session_id, api_name='/extract_glb_api')
            except AppError as exc:
                diagnostic = safe_error(exc, token)
                save('export_failed', state_path=state_path, session_id=session_id, error_type='AppError', diagnostic=diagnostic)
                print('服务明确返回导出失败：' + (diagnostic or '未说明具体原因'), flush=True)
                return 1
            evidence = common.safe_export_evidence(result, token)
            save('export_result_received', state_path=state_path, session_id=session_id, export_evidence=evidence)
            remote_url = result.get('url') if isinstance(result, dict) else None
        elif phase == 'export_result_received':
            evidence = previous.get('export_evidence')
            remote_url = None
        else:
            evidence = None
            remote_url = None
        if phase != 'exported':
            name = common.glb_filename(common.file_data_from_evidence(evidence))
            save('exported', state_path=state_path, session_id=session_id, result_name=name)
        else:
            name = previous.get('result_name')
            if not isinstance(name, str) or not re.fullmatch(r'result_\d+\.glb', name):
                raise ValueError('导出记录文件名无效')
        print('模型已导出，正在下载并检查文件。', flush=True)
        common.retrieve(name, remote_url, token)
        save('complete', state_path=state_path, session_id=session_id, output=str(common.OUTPUT), bytes=common.OUTPUT.stat().st_size)
        print(f'模型已下载：{common.OUTPUT}（{common.OUTPUT.stat().st_size} 字节）', flush=True)
        return 0
    except KeyboardInterrupt:
        print('\n任务中断，请告知助手当前提示。')
        return 1
    except Exception as exc:
        print(f'任务未完成（{type(exc).__name__}）：{safe_error(exc, token)}')
        return 1


if __name__ == '__main__':
    raise SystemExit(main())
