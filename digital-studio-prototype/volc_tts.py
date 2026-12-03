#!/usr/bin/env python3
"""Volcengine (Doubao) realtime TTS — v3 bidirectional WebSocket client.

Reads one JSON request from stdin:
  {"app_id", "access_token", "resource_id", "voice", "model", "text", "output"}

Writes MP3 bytes to `output` and prints one JSON line to stdout:
  {"ok": true, "bytes": N, "sample_rate": 24000}
or {"ok": false, "code": "...", "message": "..."}

Protocol: openspeech binary framing (4-byte header, big-endian ints), events
StartConnection(1) → StartSession(100) → TaskRequest(200) → FinishSession(102)
→ FinishConnection(2). Audio arrives as audio-only frames on event 352.
"""

import asyncio
import json
import sys
import uuid

PROTOCOL_VERSION = 0b0001
HEADER_SIZE = 0b0001

MSG_FULL_CLIENT = 0b0001
MSG_FULL_SERVER = 0b1001
MSG_AUDIO_ONLY_SERVER = 0b1011
MSG_ERROR = 0b1111

FLAG_WITH_EVENT = 0b0100
SER_JSON = 0b0001
SER_RAW = 0b0000
COMP_NONE = 0b0000

EV_START_CONNECTION = 1
EV_FINISH_CONNECTION = 2
EV_CONNECTION_STARTED = 50
EV_CONNECTION_FAILED = 51
EV_START_SESSION = 100
EV_FINISH_SESSION = 102
EV_SESSION_STARTED = 150
EV_SESSION_FINISHED = 152
EV_SESSION_FAILED = 153
EV_TASK_REQUEST = 200
EV_TTS_RESPONSE = 352


def build_frame(message_type, event, payload, session_id=None):
    header = bytes([
        (PROTOCOL_VERSION << 4) | HEADER_SIZE,
        (message_type << 4) | FLAG_WITH_EVENT,
        (SER_JSON << 4) | COMP_NONE,
        0x00,
    ])
    parts = [header, event.to_bytes(4, "big")]
    if session_id is not None:
        sid = session_id.encode("utf-8")
        parts.append(len(sid).to_bytes(4, "big"))
        parts.append(sid)
    parts.append(len(payload).to_bytes(4, "big"))
    parts.append(payload)
    return b"".join(parts)


def parse_frame(data):
    if len(data) < 8:
        raise RuntimeError("short frame")
    header_size = (data[0] & 0x0F) * 4
    message_type = data[1] >> 4
    flags = data[1] & 0x0F
    offset = header_size
    event = None
    error_code = None
    if message_type == MSG_ERROR:
        error_code = int.from_bytes(data[offset:offset + 4], "big")
        offset += 4
        payload = data[offset:]
        return {"type": "error", "code": error_code, "payload": payload}
    if flags & FLAG_WITH_EVENT:
        event = int.from_bytes(data[offset:offset + 4], "big")
        offset += 4
    session_id = None
    if message_type == MSG_FULL_SERVER and event in (
        EV_SESSION_STARTED, EV_SESSION_FINISHED, EV_SESSION_FAILED,
    ):
        size = int.from_bytes(data[offset:offset + 4], "big")
        offset += 4
        session_id = data[offset:offset + size].decode("utf-8", "replace")
        offset += size
    if message_type == MSG_AUDIO_ONLY_SERVER:
        # Audio frames may carry the session id before the payload; detect it by
        # comparing the declared length with the remaining bytes.
        if len(data) >= offset + 8:
            size = int.from_bytes(data[offset:offset + 4], "big")
            if size and offset + 4 + size <= len(data) and data[offset + 4:offset + 4 + size].decode("utf-8", "replace").isprintable() and size < 64:
                session_id = data[offset + 4:offset + 4 + size].decode("utf-8", "replace")
                offset += 4 + size
    payload_size = int.from_bytes(data[offset:offset + 4], "big")
    offset += 4
    payload = data[offset:offset + payload_size]
    return {"type": "frame", "message_type": message_type, "event": event, "session_id": session_id, "payload": payload}


async def synthesize(request):
    try:
        import websockets
    except Exception:
        return {"ok": False, "code": "tts_unavailable", "message": "python websockets module missing"}

    app_id = request["app_id"]
    token = request["access_token"]
    resource = request.get("resource_id") or "seed-tts-1.0"
    voice = request.get("voice") or "zh_female_cancan_mars_bigtts"
    model = request.get("model") or "seed-tts-1.1"
    text = request["text"]
    output = request["output"]
    session_id = str(uuid.uuid4())
    connect_id = str(uuid.uuid4())

    headers = {
        "X-Api-App-Key": app_id,
        "X-Api-Access-Key": token,
        "X-Api-Resource-Id": resource,
        "X-Api-Connect-Id": connect_id,
    }
    url = "wss://openspeech.bytedance.com/api/v3/tts/bidirection"

    async def open_socket():
        # websockets < 14 uses extra_headers, newer releases use additional_headers.
        try:
            return await websockets.connect(url, additional_headers=headers, max_size=None, open_timeout=15)
        except TypeError:
            return await websockets.connect(url, extra_headers=headers, max_size=None, open_timeout=15)

    try:
        socket = await open_socket()
        try:
            await socket.send(build_frame(MSG_FULL_CLIENT, EV_START_CONNECTION, b"{}"))
            audio = bytearray()
            started = False
            finished = False
            while True:
                message = await asyncio.wait_for(socket.recv(), timeout=30)
                if isinstance(message, str):
                    continue
                frame = parse_frame(message)
                if frame["type"] == "error":
                    return {"ok": False, "code": "tts_provider_error", "message": "upstream error %s" % frame["code"]}
                event = frame["event"]
                if event == EV_CONNECTION_FAILED:
                    return {"ok": False, "code": "tts_auth_failed", "message": "connection failed"}
                if event == EV_CONNECTION_STARTED and not started:
                    started = True
                    meta = {
                        "user": {"uid": "digital-studio"},
                        "req_params": {
                            "speaker": voice,
                            "audio_params": {"format": "mp3", "sample_rate": 24000},
                            "model": model,
                        },
                    }
                    await socket.send(build_frame(MSG_FULL_CLIENT, EV_START_SESSION, json.dumps(meta).encode("utf-8"), session_id))
                    continue
                if event == EV_SESSION_FAILED:
                    return {"ok": False, "code": "tts_session_failed", "message": "session failed"}
                if event == EV_SESSION_STARTED:
                    body = {"user": {"uid": "digital-studio"}, "req_params": {"text": text}}
                    await socket.send(build_frame(MSG_FULL_CLIENT, EV_TASK_REQUEST, json.dumps(body).encode("utf-8"), session_id))
                    await socket.send(build_frame(MSG_FULL_CLIENT, EV_FINISH_SESSION, b"{}", session_id))
                    continue
                if event == EV_TTS_RESPONSE and frame["payload"]:
                    audio.extend(frame["payload"])
                    continue
                if event == EV_SESSION_FINISHED:
                    finished = True
                    break
            try:
                await socket.send(build_frame(MSG_FULL_CLIENT, EV_FINISH_CONNECTION, b"{}"))
            except Exception:
                pass
        finally:
            try:
                await socket.close()
            except Exception:
                pass
        if not finished or not audio:
            return {"ok": False, "code": "tts_empty", "message": "no audio returned"}
        with open(output, "wb") as handle:
            handle.write(bytes(audio))
        return {"ok": True, "bytes": len(audio), "sample_rate": 24000, "voice": voice}
    except asyncio.TimeoutError:
        return {"ok": False, "code": "tts_timeout", "message": "provider timeout"}
    except Exception as error:  # network/auth/serialization
        message = str(error)
        code = "tts_auth_failed" if "401" in message or "403" in message or "Unauthorized" in message else "tts_provider_unreachable"
        return {"ok": False, "code": code, "message": message[:300]}


def main():
    raw = sys.stdin.read()
    try:
        request = json.loads(raw)
    except Exception:
        print(json.dumps({"ok": False, "code": "tts_invalid_request", "message": "bad json"}))
        return
    result = asyncio.run(synthesize(request))
    print(json.dumps(result, ensure_ascii=False))


if __name__ == "__main__":
    main()
