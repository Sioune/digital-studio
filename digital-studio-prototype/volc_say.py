#!/usr/bin/env python3
"""Text-to-speech through the Seeduplex endpoint (API-key auth).

Reads {"api_key","app_id","voice","text","output"} from stdin, writes a 24kHz
mono WAV to `output` and prints {"ok": true, "bytes": N}.
"""
import asyncio
import base64
import json
import struct
import sys
import uuid

import websockets

URL = "wss://openspeech.bytedance.com/api/v3/duplex/realtime/dialogue"


def wav_bytes(pcm: bytes, rate: int = 24000) -> bytes:
    header = b"RIFF" + struct.pack("<I", 36 + len(pcm)) + b"WAVE"
    header += b"fmt " + struct.pack("<IHHIIHH", 16, 1, 1, rate, rate * 2, 2, 16)
    header += b"data" + struct.pack("<I", len(pcm))
    return header + pcm


async def main():
    conf = json.loads(sys.stdin.readline())
    headers = {"X-Api-Key": conf["api_key"]}
    if str(conf.get("app_id") or "").isdigit():
        headers["X-Api-App-Id"] = str(conf["app_id"])
    try:
        ws = await websockets.connect(URL, additional_headers=headers, max_size=None, open_timeout=15)
    except TypeError:
        ws = await websockets.connect(URL, extra_headers=headers, max_size=None, open_timeout=15)

    await ws.send(json.dumps({
        "type": "session.create",
        "event_id": str(uuid.uuid4()),
        "session": {
            "model": conf.get("model") or "1.2.6.1",
            "instructions": "你是数智工作室的数字员工 Fann，用自然口语朗读下面的内容。",
            "audio": {
                "input": {"format": {"type": "pcm", "rate": 16000}},
                "output": {"format": {"type": "pcm_s16le", "rate": 24000}, "voice": conf.get("voice") or "zh_female_xiaohe_uranus_bigtts"},
            },
        },
    }))
    await asyncio.sleep(1.0)
    await ws.send(json.dumps({"type": "speech_text_buffer.append", "event_id": str(uuid.uuid4()), "text": conf["text"]}))
    await ws.send(json.dumps({"type": "speech_text_buffer.commit", "event_id": str(uuid.uuid4())}))

    pcm = bytearray()
    done = False
    deadline = asyncio.get_running_loop().time() + 30
    try:
        while not done and asyncio.get_running_loop().time() < deadline:
            raw = await asyncio.wait_for(ws.recv(), timeout=deadline - asyncio.get_running_loop().time())
            if not isinstance(raw, str):
                continue
            event = json.loads(raw)
            kind = event.get("type")
            if kind == "response.output_audio.delta":
                pcm.extend(base64.b64decode(event.get("delta") or ""))
            elif kind == "error":
                print(json.dumps({"ok": False, "code": "tts_provider_error", "message": json.dumps(event)[:200]}))
                await ws.close()
                return
            elif kind in ("response.done", "response.output_audio.done"):
                done = kind == "response.done"
    except asyncio.TimeoutError:
        pass
    await ws.close()

    if not pcm:
        print(json.dumps({"ok": False, "code": "tts_empty", "message": "no audio"}))
        return
    with open(conf["output"], "wb") as handle:
        handle.write(wav_bytes(bytes(pcm)))
    print(json.dumps({"ok": True, "bytes": len(pcm), "rate": 24000}))


asyncio.run(main())
