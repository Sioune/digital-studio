'use strict';

const { createStudioServer } = require('./studio-server.cjs');
const { createReplitReader } = require('./replit-read.cjs');

// Capture only from a terminal in raw mode: input is never echoed or put in
// command arguments, environment variables, files, or logs.
function readHidden(input, output, prompt = '请输入工作室专用只读令牌（输入不显示，请勿发送到聊天）：') {
  return new Promise((resolve, reject) => {
    if (!input.isTTY || typeof input.setRawMode !== 'function') {
      reject(new Error('请在交互式终端中运行，不能通过管道输入令牌。'));
      return;
    }
    let secret = '';
    let finished = false;
    // A terminal can wrap pasted text in ESC[200~ / ESC[201~.  Consume
    // escape sequences across chunks; their digits are not token characters.
    let escapeState = 'normal';
    let escapeLength = 0;
    const priorRaw = !!input.isRaw;
    const finish = (error, value) => {
      if (finished) return;
      finished = true;
      input.removeListener('data', onData);
      input.removeListener('end', onEnd);
      input.removeListener('error', onError);
      try { input.setRawMode(priorRaw); } catch {}
      input.pause();
      secret = '';
      output.write('\n');
      error ? reject(error) : resolve(value);
    };
    const onEnd = () => finish(new Error('输入已结束。'));
    const onError = () => finish(new Error('无法读取输入。'));
    const onData = chunk => {
      for (const character of chunk.toString('utf8')) {
        if (character === '\u0003') return finish(new Error('已取消。'));
        if (escapeState === 'esc') {
          escapeState = character === '[' ? 'csi' : 'normal';
          escapeLength = 0;
          continue;
        }
        if (escapeState === 'csi') {
          escapeLength++;
          if ((character >= '@' && character <= '~') || escapeLength > 32) escapeState = 'normal';
          continue;
        }
        if (character === '\u001b') { escapeState = 'esc'; continue; }
        if (character === '\r' || character === '\n') return finish(null, secret);
        if (character === '\b' || character === '\u007f') { secret = secret.slice(0, -1); continue; }
        if (/^[A-Za-z0-9_-]$/.test(character) && secret.length < 128) secret += character;
      }
    };
    output.write(prompt);
    try {
      input.setRawMode(true);
      input.on('data', onData);
      input.once('end', onEnd);
      input.once('error', onError);
      input.resume();
    } catch { finish(new Error('无法启用隐藏输入。')); }
  });
}

async function readValidToken(input, output) {
  while (true) {
    const token = await readHidden(input, output);
    if (createReplitReader({ token })) return token;
    output.write(token ? '令牌格式不正确，请重新复制完整的工作室只读令牌，再次输入。\n' : '没有读取到令牌，请粘贴完整的工作室只读令牌，再按回车。\n');
  }
}

// 中央调度的只读令牌与选题来源的令牌分开，格式前缀也不同（sd_）。
async function readDispatchToken(input, output) {
  const { tokenOk } = require('./dispatch-read.cjs');
  while (true) {
    const token = await readHidden(input, output, '请输入项目簿（中央调度）只读令牌（输入不显示，请勿发送到聊天）：');
    if (tokenOk(token)) return token;
    output.write(token ? '令牌格式不正确（应以 sd_ 开头），请重新复制完整令牌。\n' : '没有读取到令牌，请粘贴完整令牌，再按回车。\n');
  }
}

async function main() {
  const token = await readValidToken(process.stdin, process.stdout);
  const reader = createReplitReader({ token });
  if (!reader) throw new Error('令牌格式不正确，请重新启动并输入工作室只读令牌。');
  const server = createStudioServer({getSnapshot: reader});
  server.on('error', error => {
    console.error(error.code === 'EADDRINUSE' ? '端口 8765 已被占用，请先关闭之前的工作室服务。' : '本机工作室服务启动失败。');
    process.exitCode = 1;
  });
  server.listen(8765, '127.0.0.1', () => console.log('工作室已启动：http://127.0.0.1:8765/。请保持此窗口打开；按 Ctrl+C 结束。'));
}

if (require.main === module) main().catch(error => { console.error(error.message); process.exitCode = 1; });
module.exports = { readHidden, readValidToken, readDispatchToken };
