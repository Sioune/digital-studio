'use strict';

// Fann 的实时语音通话：浏览器采集 16k PCM → 本地服务 WebSocket → 火山 Seeduplex。
// 服务端负责凭据与协议；这里只做音频采集、播放、打断和界面。

(() => {
  const BUTTON_ID = 'fann-voice-call';
  const SAMPLE_RATE = 16000;
  const FRAME_SAMPLES = 320; // 20ms @16k

  let panel = null;
  let state = null;

  function voiceBase() {
    return (location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/api/studio/voice';
  }

  function el(tag, cls, text) {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text) node.textContent = text;
    return node;
  }

  function style() {
    const css = document.createElement('style');
    css.textContent = `
.fann-voice-call{position:fixed;z-index:60;right:24px;bottom:24px;display:flex;align-items:center;gap:8px;padding:10px 14px;border:1px solid #7ec9bc88;border-radius:999px;background:#062027e6;color:#e7fff8;font:13px/1.2 "Microsoft YaHei",system-ui,sans-serif;cursor:pointer;box-shadow:0 8px 24px #0018}
.fann-voice-call[data-state="live"]{background:#124a44;border-color:#b6fff0}
.fann-voice-call .dot{width:8px;height:8px;border-radius:50%;background:#8fd8c8}
.fann-voice-call[data-state="live"] .dot{background:#ff8f7a;animation:fann-pulse 1.4s infinite}
@keyframes fann-pulse{50%{opacity:.35}}
.fann-voice-panel{position:fixed;z-index:61;left:50%;bottom:84px;transform:translateX(-50%);width:min(360px,calc(100vw - 32px));padding:14px;border:1px solid #6eaea466;border-radius:14px;background:#071c22f2;color:#dff6ef;font:13px/1.55 "Microsoft YaHei",system-ui,sans-serif;box-shadow:0 14px 40px #000c}
.fann-voice-panel[hidden]{display:none}
.fann-voice-panel h4{margin:0 0 6px;font-size:14px;color:#eafff7}
.fann-voice-panel .row{display:flex;gap:8px;margin-top:10px}
.fann-voice-panel button{flex:1;padding:7px 10px;border:1px solid #7ec9bc66;border-radius:6px;background:#12343b;color:#e7fff8;cursor:pointer;font:inherit}
.fann-voice-panel button:disabled{opacity:.5;cursor:default}
.fann-voice-line{min-height:20px;margin-top:6px;color:#bcd6cd;white-space:pre-wrap;word-break:break-word}
.fann-voice-line b{color:#f3e4ba;font-weight:600}
.fann-voice-status{font-size:11px;color:#8fb3a9;margin-top:2px}
`;
    document.head.append(css);
  }

  function panelHtml() {
    const wrap = el('div', 'fann-voice-panel');
    wrap.hidden = true;
    wrap.innerHTML = `
      <h4>与 Fann 语音对话</h4>
      <div class="fann-voice-status" data-role="status">正在连接…</div>
      <div class="fann-voice-line" data-role="user"><b>你：</b></div>
      <div class="fann-voice-line" data-role="fann"><b>Fann：</b></div>
      <div class="row"><button type="button" data-role="mute">静音</button><button type="button" data-role="end">结束通话</button></div>
    `;
    return wrap;
  }

  function setStatus(text) {
    if (!panel) return;
    const node = panel.querySelector('[data-role=status]');
    if (node) node.textContent = text;
  }

  function setLine(role, text) {
    if (!panel) return;
    const node = panel.querySelector('[data-role=' + role + ']');
    if (node) node.textContent = (role === 'user' ? '你：' : 'Fann：') + text;
  }

  function downsample(input, fromRate, toRate) {
    if (toRate >= fromRate) return input;
    const ratio = fromRate / toRate;
    const length = Math.floor(input.length / ratio);
    const output = new Float32Array(length);
    for (let i = 0; i < length; i += 1) {
      const start = Math.floor(i * ratio);
      const end = Math.min(input.length, Math.floor((i + 1) * ratio));
      let sum = 0;
      for (let j = start; j < end; j += 1) sum += input[j];
      output[i] = sum / Math.max(1, end - start);
    }
    return output;
  }

  function toBase64(int16) {
    const bytes = new Uint8Array(int16.buffer, int16.byteOffset, int16.byteLength);
    let binary = '';
    for (let i = 0; i < bytes.length; i += 0x8000) {
      binary += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    }
    return btoa(binary);
  }

  async function start() {
    if (state) return;
    let config;
    try {
      config = await (await fetch('/api/studio/tts/config', { cache: 'no-store' })).json();
    } catch {
      setStatus('读取语音配置失败，请稍后重试。');
      panel.hidden = false;
      return;
    }
    if (!config || config.dialog_configured !== true) {
      panel.hidden = false;
      setStatus('还没有配置火山实时语音：打开「模型」→「实时语音对话（Seeduplex）」填写 App ID 与 API Key。');
      return;
    }

    panel.hidden = false;
    setStatus('正在连接语音服务…');
    const ws = new WebSocket(voiceBase());
    const audio = new AudioContext();
    let stream = null;
    let node = null;
    let source = null;
    let nextTime = 0;
    let muted = false;
    let closed = false;
    let speaking = false;
    let silenceMs = 0;

    state = { ws, audio, stop };

    function stop() {
      if (closed) return;
      closed = true;
      try { ws.send(JSON.stringify({ type: 'close' })); } catch {}
      try { ws.close(); } catch {}
      try { source?.disconnect(); } catch {}
      try { node?.disconnect(); } catch {}
      try { stream?.getTracks().forEach((track) => track.stop()); } catch {}
      try { audio.close(); } catch {}
      state = null;
      const button = document.getElementById(BUTTON_ID);
      if (button) button.dataset.state = 'idle';
      setStatus('通话已结束。');
      panel.querySelector('[data-role=mute]').textContent = '静音';
      // Do not keep the panel over the answer once the call is over.
      setTimeout(() => { if (!state) panel.hidden = true; }, 1200);
    }

    function stopPlayback() {
      nextTime = 0;
      try {
        ws.send(JSON.stringify({ type: 'cancel' }));
      } catch {}
    }

    function playPcm(base64) {
      if (!base64) return;
      const binary = atob(base64);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
      if (bytes.length < 2) return;
      const view = new Int16Array(bytes.buffer, 0, Math.floor(bytes.length / 2));
      const floats = new Float32Array(view.length);
      for (let i = 0; i < view.length; i += 1) floats[i] = view[i] / 32768;
      const buffer = audio.createBuffer(1, floats.length, 24000);
      buffer.copyToChannel(floats, 0);
      const src = audio.createBufferSource();
      src.buffer = buffer;
      src.connect(audio.destination);
      const startAt = Math.max(audio.currentTime + 0.06, nextTime);
      src.start(startAt);
      nextTime = startAt + buffer.duration;
    }

    ws.onopen = async () => {
      setStatus('已连接，正在听你说话…');
      try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
      } catch (error) {
        setStatus('没有拿到麦克风权限：' + (error && error.name === 'NotAllowedError' ? '请在浏览器允许麦克风。' : String(error).slice(0, 80)));
        stop();
        return;
      }
      source = audio.createMediaStreamSource(stream);
      node = audio.createScriptProcessor(4096, 1, 1);
      const silent = audio.createGain();
      silent.gain.value = 0;
      let carry = new Int16Array(0);
      node.onaudioprocess = (event) => {
        if (muted || ws.readyState !== 1) return;
        try {
        const input = event.inputBuffer.getChannelData(0);
        const down = downsample(input, audio.sampleRate, SAMPLE_RATE);
        const merged = new Int16Array(carry.length + down.length);
        merged.set(carry);
        for (let i = 0; i < down.length; i += 1) {
          const sample = Math.max(-1, Math.min(1, down[i]));
          merged[carry.length + i] = sample < 0 ? sample * 0x8000 : sample * 0x7fff;
        }
        // Energy VAD: after ~0.9s of silence following speech, tell the service
        // the turn ended (input_audio_buffer.commit). Without it the model keeps
        // waiting and never answers.
        let energy = 0;
        for (let i = 0; i < down.length; i += 1) energy += down[i] * down[i];
        const rms = Math.sqrt(energy / Math.max(1, down.length));
        if (rms > 0.012) { speaking = true; silenceMs = 0; }
        else if (speaking) {
          silenceMs += (down.length / SAMPLE_RATE) * 1000;
          if (silenceMs > 900) {
            speaking = false;
            silenceMs = 0;
            try { ws.send(JSON.stringify({ type: 'commit' })); } catch {}
          }
        }
        let offset = 0;
        while (merged.length - offset >= FRAME_SAMPLES) {
          const frame = merged.subarray(offset, offset + FRAME_SAMPLES);
          offset += FRAME_SAMPLES;
          try { ws.send(JSON.stringify({ type: 'audio', data: toBase64(frame) })); } catch {}
        }
        carry = merged.slice(offset);
        } catch (error) {
          if (!window.__fannVoiceCaptureError) {
            window.__fannVoiceCaptureError = String(error);
            setStatus('麦克风处理出错：' + String(error).slice(0, 60));
          }
        }
      };
      source.connect(node);
      node.connect(silent);
      silent.connect(audio.destination);
    };

    ws.onmessage = (event) => {
      let message;
      try { message = JSON.parse(event.data); } catch { return; }
      const type = message.type || '';
      if (type === 'session.created') { setStatus('通话中 · 直接说话即可'); return; }
      if (type === 'conversation.item.input_audio_transcription.started') { stopPlayback(); return; }
      if (type === 'conversation.item.input_audio_transcription.delta' || type === 'conversation.item.input_audio_transcription.completed') {
        setLine('user', message.transcript || message.delta || '');
        return;
      }
      if (type === 'response.output_text.delta') { setLine('fann', message.text || message.delta || ''); return; }
      if (type === 'response.output_text.done') { setLine('fann', message.text || ''); return; }
      if (type === 'response.output_audio.delta') { playPcm(message.delta || message.audio); return; }
      if (type === 'response.output_audio.done') { return; }
      if (type === 'error' || type === 'bridge.error') {
        const code = message.code || message.error?.code || '';
        setStatus('语音出错：' + (code || message.message || '未知错误'));
        if (String(code).includes('auth') || String(code).includes('401')) setStatus('语音鉴权失败：检查设置里的 App ID 与 API Key。');
        return;
      }
      if (type === 'session.closed') { setStatus('会话已关闭'); }
    };

    ws.onerror = () => setStatus('语音连接失败：检查网络或服务端日志。');
    ws.onclose = () => { if (!closed) { setStatus('连接已断开。'); stop(); } };

    panel.querySelector('[data-role=mute]').onclick = (event) => {
      muted = !muted;
      event.currentTarget.textContent = muted ? '取消静音' : '静音';
      try { ws.send(JSON.stringify({ type: muted ? 'commit' : 'unmute' })); if (muted) ws.send(JSON.stringify({ type: 'mute' })); } catch {}
      setStatus(muted ? '已静音，Fann 会等待你继续说话。' : '通话中 · 直接说话即可');
    };
    panel.querySelector('[data-role=end]').onclick = () => stop();
  }

  function mount() {
    if (document.getElementById(BUTTON_ID)) return;
    style();
    const button = el('button', 'fann-voice-call');
    button.id = BUTTON_ID;
    button.type = 'button';
    button.dataset.state = 'idle';
    button.innerHTML = '<span class="dot"></span><span>语音通话</span>';
    button.title = '和 Fann 实时语音对话（需要配置火山实时语音）';
    button.onclick = () => {
      if (state) { state.stop(); return; }
      button.dataset.state = 'live';
      start().catch(() => setStatus('语音通话启动失败。'));
    };
    document.body.append(button);
    panel = panelHtml();
    document.body.append(panel);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mount);
  else mount();
})();
