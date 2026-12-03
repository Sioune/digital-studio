'use strict';

// Bridges one browser voice-call WebSocket to one Seeduplex process. The API
// key goes to the child over stdin, never to the browser.

const { spawn } = require('node:child_process');
const path = require('node:path');

const DEFAULT_SCRIPT = path.join(__dirname, 'volc_duplex.py');

function createVoiceBridge({ python = 'python3', script = DEFAULT_SCRIPT, spawnImpl = spawn } = {}) {
  return {
    start({ config, onEvent, onExit } = {}) {
      let child;
      try {
        child = spawnImpl(python, [script], { stdio: ['pipe', 'pipe', 'pipe'] });
      } catch (error) {
        onEvent?.({ type: 'bridge.error', code: 'voice_unavailable', message: String(error).slice(0, 160) });
        onExit?.();
        return null;
      }
      let closed = false;
      let buffer = '';
      const finish = () => {
        if (closed) return;
        closed = true;
        try { child.kill(); } catch {}
        onExit?.();
      };
      child.stdout?.on('data', (chunk) => {
        buffer += chunk.toString('utf8');
        let index;
        while ((index = buffer.indexOf('\n')) >= 0) {
          const line = buffer.slice(0, index).trim();
          buffer = buffer.slice(index + 1);
          if (!line) continue;
          let event;
          try { event = JSON.parse(line); } catch { continue; }
          try { onEvent?.(event); } catch {}
        }
      });
      child.stderr?.on('data', () => {});
      child.on('error', () => {
        onEvent?.({ type: 'bridge.error', code: 'voice_unavailable', message: 'helper failed to start' });
        finish();
      });
      child.on('close', () => finish());
      child.stdin?.on('error', () => {});
      child.stdin?.write(JSON.stringify({
        type: 'start',
        app_id: config.app_id,
        api_key: config.api_key,
        resource_id: config.resource_id,
        voice: config.voice,
        model: config.model,
        instructions: config.instructions || '',
        tools: Array.isArray(config.tools) ? config.tools : undefined,
      }) + '\n');

      return {
        send(message) {
          if (closed) return;
          try { child.stdin.write(JSON.stringify(message) + '\n'); } catch {}
        },
        close() {
          if (closed) return;
          try { child.stdin.write(JSON.stringify({ type: 'close' }) + '\n'); } catch {}
          setTimeout(finish, 600).unref?.();
        },
        kill() { finish(); },
      };
    },
  };
}

module.exports = { createVoiceBridge, DEFAULT_SCRIPT };
