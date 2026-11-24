"""User-run official Pixal3D test; an HF token is input visibly, never saved."""
from __future__ import annotations

import json
import os
import shutil
import sys
import uuid
from pathlib import Path

os.environ['HF_HUB_DISABLE_IMPLICIT_TOKEN'] = '1'
HERE = Path(__file__).resolve().parent
SOURCE = HERE / 'preprocessed.png'
STATUS = HERE / 'account-run-status.json'
OUTPUT = HERE / 'Fann-pixal3d-account.glb'


def write_status(phase: str, **fields: object) -> None:
    STATUS.write_text(json.dumps({'phase': phase, **fields}, ensure_ascii=False, indent=2), encoding='utf-8')


def main() -> int:
    if sys.argv[1:] == ['--self-test']:
        assert SOURCE.is_file() and SOURCE.stat().st_size > 8
        with SOURCE.open('rb') as f:
            assert f.read(8) == b'\x89PNG\r\n\x1a\n'
        from gradio_client import Client, handle_file
        import inspect
        assert 'token' in inspect.signature(Client).parameters
        assert callable(handle_file)
        print('本地准备检查通过（没有联网或发送图片）。')
        return 0
    if sys.argv[1:]:
        print('参数无效。')
        return 2
    if not sys.stdin.isatty():
        print('请在 PowerShell 窗口中交互运行。')
        return 2
    if STATUS.exists():
        try:
            old = json.loads(STATUS.read_text(encoding='utf-8'))
            phase = str(old.get('phase', 'unknown'))
        except Exception:
            phase = 'unknown'
        print(f'发现此前的账户生成记录（状态：{phase}）。为避免重复消耗额度，程序未再次提交；请把此提示发给助手检查。')
        return 1
    if not SOURCE.is_file() or SOURCE.stat().st_size < 8:
        print('未找到已完成预处理的 Fann 图片。')
        return 1
    with SOURCE.open('rb') as f:
        if f.read(8) != b'\x89PNG\r\n\x1a\n':
            print('预处理图片不是有效 PNG。')
            return 1
    from gradio_client import Client, handle_file
    from gradio_client.exceptions import AppError
    try:
        token = input('请输入 Hugging Face 只读令牌（内容可见，请勿发送到聊天）：').strip()
    except (EOFError, KeyboardInterrupt):
        print('\n已取消。')
        return 1
    if not token:
        print('没有输入令牌。')
        return 1
    session = 'fann_' + uuid.uuid4().hex
    phase = 'connecting'
    try:
        print('正在连接 Pixal3D，使用已完成的预处理图片……', flush=True)
        client = Client('TencentARC/Pixal3D', token=token, verbose=False,
                        download_files=str(HERE / 'downloads'), analytics_enabled=False)
        write_status('generation_submitting', session_id=session)
        phase = 'generation_submitting'
        print('正在提交一次三维生成（高质量 1536）；请保持窗口打开。', flush=True)
        result = client.predict(image=handle_file(str(SOURCE)), seed=42, resolution=1536,
                                session_id=session, api_name='/generate_3d')
        if not isinstance(result, dict) or not isinstance(result.get('state_path'), str) or not result['state_path']:
            raise RuntimeError('生成接口未返回模型状态路径。')
        state_path = result['state_path']
        write_status('generated', session_id=session, state_path=state_path)
        phase = 'generated'
        print('三维生成完成，正在提取 GLB（4096 纹理）。', flush=True)
        write_status('export_submitting', session_id=session, state_path=state_path)
        phase = 'export_submitting'
        glb = client.predict(state_path=state_path, decimation_target=1000000,
                             texture_size=4096, session_id=session, api_name='/extract_glb_api')
        if not glb or not Path(glb).is_file():
            raise RuntimeError('导出接口未返回本地模型文件。')
        shutil.copyfile(glb, OUTPUT)
        write_status('complete', session_id=session, output=str(OUTPUT), bytes=OUTPUT.stat().st_size)
        print(f'模型已下载：{OUTPUT}（{OUTPUT.stat().st_size} 字节）', flush=True)
        return 0
    except KeyboardInterrupt:
        print('\n操作被中断。请勿重复提交；先把提示发给助手检查任务状态。', flush=True)
        return 1
    except Exception as exc:
        # Do not print credentials or request headers, even if included by the library.
        message = str(exc).replace(token, '[已隐藏]')
        print(f'任务未完成（{type(exc).__name__}）：{message}', flush=True)
        if phase in ('generation_submitting', 'export_submitting'):
            print('如任务已提交，请勿重复运行；助手需要先检查状态。', flush=True)
        if isinstance(exc, AppError):
            print('服务返回了明确错误；未将其视作成功。', flush=True)
        return 1


if __name__ == '__main__':
    raise SystemExit(main())
