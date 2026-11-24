"""Download the approved SF3D files using a token supplied in the terminal.

The token is held only in this process and is not written to a login store.
Run with --self-test to check local integrity helpers without network access.
"""
from __future__ import annotations

import hashlib
import logging
import os
from pathlib import Path
import sys
import tempfile
from urllib.parse import urlsplit

os.environ["HF_HUB_DISABLE_TELEMETRY"] = "1"

REPO = "stabilityai/stable-fast-3d"
REVISION = "f0c9a8ffd62cb1bbc8a7a53c9f87a0be1b6be778"
DEST = Path(__file__).resolve().parent / "official-weights"
FILES = {
    "config.yaml": (2405, "git-sha1", "4a44aec5e6af76975afcaedae7e888b96412c832"),
    "model.safetensors": (4024289892, "sha256", "a3416e1cf654e7d4f5e75f116cec2c3f0a14501a77d30c2f6068bbda178de388"),
}


def digest_file(path: Path, kind: str) -> str:
    h = hashlib.sha1() if kind == "git-sha1" else hashlib.sha256()
    if kind == "git-sha1":
        h.update(f"blob {path.stat().st_size}\0".encode("ascii"))
    with path.open("rb") as src:
        for chunk in iter(lambda: src.read(8 * 1024 * 1024), b""):
            h.update(chunk)
    return h.hexdigest()


def check_file(path: Path, size: int, kind: str, expected: str) -> bool:
    return path.is_file() and path.stat().st_size == size and digest_file(path, kind) == expected


def describe_error(exc: BaseException) -> str:
    """Report types and HTTP codes only; exceptions can contain signed URLs or tokens."""
    seen = set()
    parts = []
    current = exc
    while current is not None and id(current) not in seen and len(parts) < 8:
        seen.add(id(current))
        name = type(current).__name__
        response = getattr(current, "response", None)
        status = getattr(response, "status_code", None)
        if not isinstance(status, int) or not 100 <= status <= 599:
            status = None
        parts.append(name + (f"（HTTP {status}）" if status is not None else ""))
        current = current.__cause__ or current.__context__
    return " → ".join(parts)


def classify_response(response) -> list[str]:
    """Return fixed labels only. Never return raw headers, body, URL or token."""
    if response is None:
        return []
    labels = []
    request = getattr(response, "request", None)
    try:
        host = urlsplit(getattr(request, "url", "") or "").hostname
    except ValueError:
        host = None
    if host == "huggingface.co":
        labels.append("失败请求目标：Hugging Face")
    elif host:
        labels.append("失败请求目标：其他服务器")
    headers = getattr(response, "headers", {})
    error_code = str(headers.get("X-Error-Code", "")).lower()
    msg = str(headers.get("X-Error-Message", "")).lower()
    try:
        # Bodies and headers can contain credentials or signed URLs. Use them
        # solely for matching against fixed labels and never print them.
        body = (getattr(response, "text", "") or "")[:65536].lower()
    except Exception:
        body = ""
    content_type = str(headers.get("Content-Type", "")).lower()
    if "application/json" in content_type:
        labels.append("响应类型：JSON")
    elif "text/html" in content_type:
        labels.append("响应类型：HTML")
    elif "text/plain" in content_type:
        labels.append("响应类型：文本")
    elif content_type:
        labels.append("响应类型：其他")
    source_hint = " ".join(str(headers.get(key, "")).lower() for key in ("Server", "Via", "X-Cache"))
    for marker, label in (("cloudfront", "CloudFront"), ("cloudflare", "Cloudflare"),
                          ("envoy", "Envoy"), ("squid", "Squid"), ("mitmproxy", "mitmproxy")):
        if marker in source_hint:
            labels.append("响应头含来源标识：" + label)
    if error_code == "gatedrepo":
        labels.append("服务提示：模型访问受限")
    error_text = msg + "\n" + body
    if any(phrase in error_text for phrase in ("invalid token", "invalid username or password", "invalid authorization", "invalid bearer")):
        labels.append("响应提示：认证信息无效")
    if any(phrase in error_text for phrase in ("token has expired", "token expired", "expired token")):
        labels.append("响应提示：令牌已过期")
    if any(phrase in error_text for phrase in ("insufficient permissions", "insufficient permission", "not enough permissions")):
        labels.append("响应提示：权限不足")
    if any(phrase in error_text for phrase in ("blocked by policy", "request blocked", "request is blocked", "access denied by proxy", "proxy access denied")):
        labels.append("响应提示：请求被拦截或代理拒绝")
    if any(phrase in error_text for phrase in ("malformed authorization", "invalid authorization header", "invalid authorization format")):
        labels.append("响应提示：认证请求格式有误")
    if any(phrase in error_text for phrase in ("bad request", "bad request syntax", "invalid request")):
        labels.append("响应提示：请求格式有误")
    return labels


def response_diagnostics(exc: BaseException) -> list[str]:
    current = exc
    seen = set()
    while current is not None and id(current) not in seen:
        seen.add(id(current))
        response = getattr(current, "response", None)
        if response is not None:
            return classify_response(response)
        current = current.__cause__ or current.__context__
    return []


def check_auth(token: str) -> str:
    """Check the token with the official endpoint without disclosing account info."""
    import requests
    try:
        response = requests.get(
            "https://huggingface.co/api/whoami-v2",
            headers={"Authorization": "Bearer " + token},
            timeout=(8, 12), allow_redirects=False,
        )
    except requests.exceptions.InvalidHeader:
        return "身份检查：输入包含无法用于认证的字符"
    except requests.exceptions.Timeout:
        return "身份检查：连接超时"
    except requests.exceptions.RequestException:
        return "身份检查：连接失败"
    except (ValueError, UnicodeError):
        return "身份检查：输入包含无法用于认证的字符"
    except Exception:
        return "身份检查：未能完成"
    status = response.status_code
    if status == 200:
        return "身份检查：令牌被 Hugging Face 接受（模型权限需另行确认）"
    if status in (401, 403):
        result = f"身份检查：认证未通过（HTTP {status}）"
    else:
        result = f"身份检查：返回 HTTP {status}"
    return "\n".join([result] + classify_response(response))


def is_common_token_format(token: str) -> bool:
    return token.startswith("hf_") and token[3:].isascii() and token[3:].isalnum() and len(token[3:]) >= 20


def token_format(token: str) -> str:
    # This is an informational shape check, not a validity or permission test.
    standard = is_common_token_format(token)
    return "令牌格式：" + ("符合常见格式（无法据此判断有效性）" if standard else "不符合常见格式（请检查是否完整复制）")


def prompt_token(read_text=input) -> str:
    """Ask locally until a common token is entered or a user explicitly proceeds."""
    while True:
        token = read_text("请输入 Hugging Face 只读令牌（输入可见，请勿发送到聊天或截图）：").strip()
        if is_common_token_format(token):
            return token
        print("输入内容不符合常见令牌格式，尚未发送网络请求。", flush=True)
        print("请从 Hugging Face 完整复制实际令牌；如果 Ctrl+V 无效，可试右键粘贴或 Shift+Insert。", flush=True)
        if not token:
            print("输入为空，请重新输入；按 Ctrl+C 可取消。", flush=True)
            continue
        print("按回车重新输入；如确认这是其他格式的令牌，输入 c 后回车继续。按 Ctrl+C 可取消。", flush=True)
        choice = read_text("选择：").strip().lower()
        if choice == "c":
            return token


def proxy_presence() -> str:
    names = ("HTTP_PROXY", "HTTPS_PROXY", "ALL_PROXY")
    shown = [name for name in names if os.environ.get(name) or os.environ.get(name.lower())]
    return "网络代理变量：" + ("、".join(shown) + " 已设置" if shown else "未设置")


def self_test() -> int:
    with tempfile.TemporaryDirectory() as tmp:
        p = Path(tmp) / "sample"
        p.write_bytes(b"hello\n")
        assert check_file(p, 6, "sha256", hashlib.sha256(b"hello\n").hexdigest())
        assert check_file(p, 6, "git-sha1", "ce013625030ba8dba906f756967f9e9ca394464a")
        assert not check_file(p, 7, "sha256", "bad")
        assert not check_file(p, 6, "sha256", "bad")
    try:
        try:
            raise TimeoutError("secret marker that must not be printed")
        except TimeoutError as cause:
            raise RuntimeError("signed URL must not be printed") from cause
    except RuntimeError as exc:
        report = describe_error(exc)
        assert report == "RuntimeError → TimeoutError"
        assert "secret" not in report and "URL" not in report
    class DummyRequest:
        url = "https://huggingface.co/path?token=secret"
    class DummyResponse:
        request = DummyRequest()
        headers = {"X-Error-Message": "invalid token secret marker"}
        text = ""
    assert classify_response(DummyResponse()) == ["失败请求目标：Hugging Face", "响应提示：认证信息无效"]
    DummyResponse.headers = {"X-Error-Message": "secret marker not on whitelist"}
    assert classify_response(DummyResponse()) == ["失败请求目标：Hugging Face"]
    DummyResponse.headers = {"Content-Type": "application/json", "Via": "CloudFront secret marker"}
    DummyResponse.text = '{"error":"request blocked, secret marker"}'
    fixed = classify_response(DummyResponse())
    assert fixed == ["失败请求目标：Hugging Face", "响应类型：JSON", "响应头含来源标识：CloudFront", "响应提示：请求被拦截或代理拒绝"]
    assert "secret" not in " ".join(fixed)
    assert "符合常见格式" in token_format("hf_" + "a" * 34)
    assert "不符合常见格式" in token_format("not-a-token")
    from contextlib import redirect_stdout
    from io import StringIO
    valid_example = "hf_" + "z" * 34
    entries = iter(["bad-secret-marker", "", valid_example])
    output = StringIO()
    with redirect_stdout(output):
        assert prompt_token(lambda _prompt: next(entries)) == valid_example
    assert "bad-secret-marker" not in output.getvalue() and valid_example not in output.getvalue()
    entries = iter(["another-secret-marker", "c"])
    output = StringIO()
    with redirect_stdout(output):
        assert prompt_token(lambda _prompt: next(entries)) == "another-secret-marker"
    assert "another-secret-marker" not in output.getvalue()
    try:
        prompt_token(lambda _prompt: (_ for _ in ()).throw(KeyboardInterrupt()))
        raise AssertionError("Ctrl+C should cancel")
    except KeyboardInterrupt:
        pass
    print("本地校验测试通过（未联网）。")
    return 0


def main() -> int:
    if sys.argv[1:] == ["--self-test"]:
        return self_test()
    if sys.argv[1:]:
        print("参数无效。")
        return 2
    if not sys.stdin.isatty():
        print("请在交互式 PowerShell 窗口运行，以便输入令牌。")
        return 2
    from huggingface_hub import hf_hub_download

    # Prevent library diagnostics from emitting URLs or request data.
    logging.disable(logging.CRITICAL)
    try:
        token = prompt_token()
    except (EOFError, KeyboardInterrupt):
        print("\n已取消。")
        return 1
    if not token:
        print("未输入令牌。")
        return 1
    DEST.mkdir(parents=True, exist_ok=True)
    for name, (size, kind, expected) in FILES.items():
        destination = DEST / name
        if check_file(destination, size, kind, expected):
            print(f"{name} 已存在且校验通过。", flush=True)
            continue
        print(f"正在下载 {name}；大文件约 4 GB，网络中断后可再次运行续传。", flush=True)
        try:
            downloaded = Path(hf_hub_download(
                repo_id=REPO, filename=name, revision=REVISION, token=token,
                local_dir=str(DEST),
            ))
        except KeyboardInterrupt:
            print("\n下载已中断，可重新运行续传。", flush=True)
            return 1
        except Exception as exc:
            print("下载未完成。诊断（不含令牌和网址）：" + describe_error(exc), flush=True)
            print(token_format(token), flush=True)
            print(proxy_presence(), flush=True)
            for line in response_diagnostics(exc):
                print(line, flush=True)
            print(check_auth(token), flush=True)
            return 1
        print(f"正在核验 {name} 的大小与官方摘要……", flush=True)
        if not check_file(downloaded, size, kind, expected):
            print(f"{name} 校验失败，文件未作为可用权重。", flush=True)
            return 1
        print(f"{name} 校验通过。", flush=True)
    print(f"两个官方文件均已就绪：{DEST}", flush=True)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
