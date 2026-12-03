#!/usr/bin/env python3
"""Seeduplex (Volcengine realtime speech-to-speech) bridge.

Line protocol on stdin (JSON, one object per line):
  {"type":"start","app_id","api_key","resource_id","voice","model","instructions"}
  {"type":"audio","data":"<base64 pcm16 mono 16k>"}
  {"type":"mute"} | {"type":"unmute"} | {"type":"cancel"} | {"type":"close"}

Every upstream JSON event is echoed to stdout as one line. Bridge notices use
{"type":"bridge.ready"} / {"type":"bridge.error","code","message"}.

The browser never sees the API key: Node spawns this process and pipes frames.
"""

import asyncio
import json
import sys
import uuid

URL = "wss://openspeech.bytedance.com/api/v3/duplex/realtime/dialogue"


def emit(payload):
    sys.stdout.write(json.dumps(payload, ensure_ascii=False) + "\n")
    sys.stdout.flush()


def emit_raw(text):
    sys.stdout.write(text.rstrip("\n") + "\n")
    sys.stdout.flush()


async def read_command(loop):
    return await loop.run_in_executor(None, sys.stdin.readline)


async def run(config):
    try:
        import websockets
    except Exception:
        emit({"type": "bridge.error", "code": "voice_unavailable", "message": "python websockets module missing"})
        return

    # Matches the official SDK: Seeduplex authenticates with the app id and the
    # API key only. An API Key ID pasted into the app id field would 401.
    app_id = str(config.get("app_id") or "").strip()
    headers = {
        "X-Api-App-Id": app_id,
        "X-Api-Key": config["api_key"],
    }
    headers = {k: v for k, v in headers.items() if v}

    async def open_socket():
        try:
            return await websockets.connect(URL, additional_headers=headers, max_size=None, open_timeout=15)
        except TypeError:
            return await websockets.connect(URL, extra_headers=headers, max_size=None, open_timeout=15)

    try:
        socket = await open_socket()
    except Exception as error:
        message = str(error)
        code = "voice_auth_failed" if ("401" in message or "403" in message) else "voice_unreachable"
        emit({"type": "bridge.error", "code": code, "message": message[:300]})
        return

    session = {
        "model": config.get("model") or "1.2.6.1",
        "instructions": config.get("instructions") or (
            "你是数智工作室的数字员工 Fann。用简洁自然的中文口语回答，通常一两句话，"
            "不要自称豆包或字节跳动的助手，也不要介绍自己是 AI 模型。"
            "工作室数据只能依据对话中提供的读取结果；没有数据就说“数据未接入”，不要编造。"
        ),
        "audio": {
            "input": {"format": {"type": "pcm", "rate": 16000}},
            "output": {
                "format": {"type": "pcm_s16le", "rate": 24000},
                "voice": config.get("voice") or "zh_female_vv_jupiter_bigtts",
                "speed": 0,
            },
        },
    }
    tools = config.get("tools")
    if isinstance(tools, list) and tools:
        session["tools"] = tools
    body = {"type": "session.create", "event_id": str(uuid.uuid4()), "session": session}

    async def sender(loop):
        await socket.send(json.dumps(body, ensure_ascii=False))
        while True:
            line = await read_command(loop)
            if not line:
                break
            line = line.strip()
            if not line:
                continue
            try:
                command = json.loads(line)
            except Exception:
                continue
            kind = command.get("type")
            try:
                if kind == "audio":
                    await socket.send(json.dumps({"type": "input_audio_buffer.append", "event_id": str(uuid.uuid4()), "audio": command["data"]}))
                elif kind == "commit":
                    await socket.send(json.dumps({"type": "input_audio_buffer.commit", "event_id": str(uuid.uuid4())}))
                elif kind == "mute":
                    await socket.send(json.dumps({"type": "input_audio_mute.commit", "event_id": str(uuid.uuid4())}))
                elif kind == "unmute":
                    await socket.send(json.dumps({"type": "input_audio_unmute.commit", "event_id": str(uuid.uuid4())}))
                elif kind == "tool_result":
                    items = []
                    for item in command.get("items") or []:
                        call_id = item.get("call_id") or ""
                        text = item.get("output") or ""
                        if not call_id:
                            continue
                        items.append({
                            "type": "message",
                            "role": "tool",
                            "call_id": call_id,
                            "content": [{"type": "input_text", "text": text}],
                        })
                    if items:
                        await socket.send(json.dumps({
                            "type": "conversation.item.create",
                            "event_id": str(uuid.uuid4()),
                            "items": items,
                        }, ensure_ascii=False))
                elif kind == "cancel":
                    await socket.send(json.dumps({"type": "response.cancel", "event_id": str(uuid.uuid4())}))
                elif kind == "close":
                    await socket.send(json.dumps({"type": "session.close", "event_id": str(uuid.uuid4())}))
                    await asyncio.sleep(0.4)
                    break
            except Exception as error:
                emit({"type": "bridge.error", "code": "voice_send_failed", "message": str(error)[:200]})
                break

    async def receiver():
        try:
            async for raw in socket:
                if isinstance(raw, str):
                    emit_raw(raw)
        except Exception as error:
            emit({"type": "bridge.error", "code": "voice_stream_failed", "message": str(error)[:200]})

    emit({"type": "bridge.ready"})
    loop = asyncio.get_running_loop()
    try:
        await asyncio.gather(sender(loop), receiver())
    finally:
        try:
            await socket.close()
        except Exception:
            pass


def main():
    first = sys.stdin.readline()
    try:
        config = json.loads(first)
    except Exception:
        emit({"type": "bridge.error", "code": "voice_invalid_config", "message": "bad start line"})
        return
    asyncio.run(run(config))


if __name__ == "__main__":
    main()
