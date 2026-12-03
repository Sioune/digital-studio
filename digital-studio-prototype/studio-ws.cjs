'use strict';

// Minimal RFC 6455 server side, text frames only. The project has no npm
// runtime dependencies and the voice bridge only needs JSON events, so this
// covers the handshake, masking, fragmentation, ping/pong and close.

const crypto = require('node:crypto');
const { EventEmitter } = require('node:events');

const GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';
const MAX_MESSAGE = 2 * 1024 * 1024;

function acceptKey(key) {
  return crypto.createHash('sha1').update(String(key) + GUID, 'utf8').digest('base64');
}

function encodeFrame(opcode, payload) {
  const body = Buffer.isBuffer(payload) ? payload : Buffer.from(String(payload), 'utf8');
  const length = body.length;
  let header;
  if (length < 126) {
    header = Buffer.from([0x80 | opcode, length]);
  } else if (length < 65536) {
    header = Buffer.alloc(4);
    header[0] = 0x80 | opcode;
    header[1] = 126;
    header.writeUInt16BE(length, 2);
  } else {
    header = Buffer.alloc(10);
    header[0] = 0x80 | opcode;
    header[1] = 127;
    header.writeBigUInt64BE(BigInt(length), 2);
  }
  return Buffer.concat([header, body]);
}

function attach(req, socket, head, { onMessage, onClose } = {}) {
  const key = req.headers['sec-websocket-key'];
  if (!key || String(req.headers.upgrade || '').toLowerCase() !== 'websocket') {
    socket.destroy();
    return null;
  }
  const headers = [
    'HTTP/1.1 101 Switching Protocols',
    'Upgrade: websocket',
    'Connection: Upgrade',
    `Sec-WebSocket-Accept: ${acceptKey(key)}`,
    '\r\n',
  ];
  socket.write(headers.join('\r\n'));

  const emitter = new EventEmitter();
  emitter.sendText = (text) => {
    if (socket.destroyed) return false;
    try {
      socket.write(encodeFrame(0x1, text));
      return true;
    } catch {
      return false;
    }
  };
  emitter.sendClose = (code = 1000, reason = '') => {
    if (socket.destroyed) return;
    try {
      const body = Buffer.alloc(2 + Buffer.byteLength(reason));
      body.writeUInt16BE(code, 0);
      body.write(reason, 2, 'utf8');
      socket.write(encodeFrame(0x8, body));
    } catch {}
    socket.end();
  };
  emitter.destroy = () => {
    if (!socket.destroyed) socket.destroy();
  };

  let buffer = Buffer.alloc(0);
  let fragments = [];
  let fragmentBytes = 0;

  function handleFrame(frame) {
    const fin = (frame[0] & 0x80) !== 0;
    const opcode = frame[0] & 0x0f;
    const masked = (frame[1] & 0x80) !== 0;
    let length = frame[1] & 0x7f;
    let offset = 2;
    if (length === 126) {
      if (frame.length < 4) return false;
      length = frame.readUInt16BE(2);
      offset = 4;
    } else if (length === 127) {
      if (frame.length < 10) return false;
      length = Number(frame.readBigUInt64BE(2));
      offset = 10;
    }
    let mask = null;
    if (masked) {
      if (frame.length < offset + 4) return false;
      mask = frame.subarray(offset, offset + 4);
      offset += 4;
    }
    if (frame.length < offset + length) return false;
    let payload = frame.subarray(offset, offset + length);
    if (mask) {
      const copy = Buffer.from(payload);
      for (let i = 0; i < copy.length; i += 1) copy[i] ^= mask[i % 4];
      payload = copy;
    }
    if (opcode === 0x8) {
      emitter.sendClose(1000);
      socket.end();
      return true;
    }
    if (opcode === 0x9) {
      socket.write(encodeFrame(0xa, payload));
      return true;
    }
    if (opcode === 0xa) return true;
    if (opcode === 0x1 || opcode === 0x0) {
      fragments.push(payload);
      fragmentBytes += payload.length;
      if (fragmentBytes > MAX_MESSAGE) {
        emitter.sendClose(1009, 'too_large');
        return true;
      }
      if (fin) {
        const text = Buffer.concat(fragments).toString('utf8');
        fragments = [];
        fragmentBytes = 0;
        try { onMessage?.(text); } catch {}
      }
      return true;
    }
    return true;
  }

  function pump() {
    while (buffer.length >= 2) {
      let length = buffer[1] & 0x7f;
      let headerLength = 2;
      if (length === 126) headerLength = 4;
      else if (length === 127) headerLength = 10;
      if ((buffer[1] & 0x80) !== 0) headerLength += 4;
      if (buffer.length < headerLength) return;
      if (length === 126) length = buffer.readUInt16BE(2);
      else if (length === 127) length = Number(buffer.readBigUInt64BE(2));
      const total = headerLength + length;
      if (buffer.length < total) return;
      const frame = buffer.subarray(0, total);
      buffer = buffer.subarray(total);
      handleFrame(frame);
      if (socket.destroyed) return;
    }
  }

  socket.on('data', (chunk) => {
    buffer = Buffer.concat([buffer, chunk]);
    pump();
  });
  socket.on('error', () => {});
  socket.on('close', () => { try { onClose?.(); } catch {} });
  if (head && head.length) {
    buffer = Buffer.concat([buffer, head]);
    pump();
  }
  return emitter;
}

module.exports = { attach, acceptKey, encodeFrame };
