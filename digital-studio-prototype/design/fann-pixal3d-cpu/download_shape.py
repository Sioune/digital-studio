"""Download only the public, fixed-revision Pixal3D-T shape decoder."""

import hashlib
from pathlib import Path
import time

import requests


HERE = Path(__file__).resolve().parent
REVISION = "b0cb2e1b794cab9aa0ac38a95d794a4d9337437f"
NAME = "shape_dec_next_dc_f16c32_fp16.safetensors"
URL = f"https://huggingface.co/TencentARC/Pixal3D-T/resolve/{REVISION}/ckpts/{NAME}?download=true"
EXPECTED_BYTES = 948490494
EXPECTED_SHA256 = "e3b718d3e43e4f8780e9a24ac6fff231811a67e3b058e336e10fe654c911d581"


def sha256(path):
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(4 * 1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def main():
    folder = HERE / "weights"
    folder.mkdir(parents=True, exist_ok=True)
    target = folder / NAME
    partial = folder / (NAME + ".part")
    if target.exists():
        if target.stat().st_size == EXPECTED_BYTES and sha256(target) == EXPECTED_SHA256:
            print("SHAPE_WEIGHTS_READY", target, flush=True)
            return
        raise ValueError("Existing shape checkpoint does not match the published file")

    offset = partial.stat().st_size if partial.exists() else 0
    headers = {"Range": f"bytes={offset}-"} if offset else {}
    started = time.monotonic()
    with requests.get(URL, headers=headers, stream=True, timeout=(30, 60)) as response:
        response.raise_for_status()
        if offset and response.status_code != 206:
            offset = 0
        if offset and not response.headers.get("Content-Range", "").startswith(f"bytes {offset}-"):
            raise ValueError("Download resume range does not match the partial checkpoint")
        written = offset
        reported = offset
        with partial.open("ab" if offset else "wb") as handle:
            for chunk in response.iter_content(chunk_size=4 * 1024 * 1024):
                handle.write(chunk)
                written += len(chunk)
                if written > EXPECTED_BYTES:
                    raise ValueError("Remote response is larger than the published checkpoint")
                if written - reported >= 64 * 1024 * 1024:
                    print("SHAPE_DOWNLOAD", written, EXPECTED_BYTES, round(time.monotonic() - started, 1), flush=True)
                    reported = written
    if partial.stat().st_size != EXPECTED_BYTES or sha256(partial) != EXPECTED_SHA256:
        raise ValueError("Downloaded checkpoint size or SHA256 does not match the published file")
    partial.replace(target)
    print("SHAPE_WEIGHTS_READY", target, flush=True)


if __name__ == "__main__":
    main()
