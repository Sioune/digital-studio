'use strict';

// macOS observe entry. Loopback only. It does not read or write the Windows
// DPAPI token files or the BYOK file, and it does not call upstream until a
// browser or curl request asks for a read.
const fs = require('node:fs/promises');
const path = require('node:path');
const {createHash} = require('node:crypto');
const {createStudioServer, staticAssets} = require('./studio-server.cjs');
const {createReplitReader} = require('./replit-read.cjs');
const {createDispatchReader} = require('./dispatch-read.cjs');
const {normalize, ByokConfigError} = require('./assistant-byok-config.cjs');
const {requestByokAssistant} = require('./studio-assistant-byok.cjs');

const COLORED_GLB_SHA256 = '79bf224ec6de696ca3aa7b13ea80e22d48056a95d4795c2213f1aae9c0e38bc4';
const TOPIC_TOKEN = /^sr_[A-Za-z0-9_-]{12,}$/;
const DISPATCH_TOKEN = /^sd_[A-Za-z0-9_-]{12,}$/;
const RESERVED_PORTS = new Set([8765, 18810]);

class ObserveError extends Error {
  constructor(message) { super(message); this.code = 'observe_refused'; }
}

function take(env, name) {
  const value = Object.prototype.hasOwnProperty.call(env, name) ? env[name] : '';
  delete env[name];
  return typeof value === 'string' ? value.trim() : '';
}

function observePort(env) {
  const raw = env.STUDIO_PORT && String(env.STUDIO_PORT).trim() ? String(env.STUDIO_PORT).trim() : '18820';
  const port = Number(raw);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new ObserveError('STUDIO_PORT 不是 1 到 65535 的整数。未监听，未访问上游。');
  if (RESERVED_PORTS.has(port)) throw new ObserveError('8765 与 18810 不用于这个观察服务。8765 上可能已有其它程序，18810 是离线预览。请使用 18820。未监听，未访问上游。');
  return port;
}

function createSessionByok({apiKey = '', model = '', baseUrl = ''} = {}) {
  let config = null;
  let sessionKey = '';
  if (apiKey) {
    try {
      config = normalize({provider: baseUrl ? 'custom' : 'deepseek', model: model || undefined, base_url: baseUrl || undefined, enabled: true});
      sessionKey = apiKey;
    } catch (error) {
      if (error instanceof ByokConfigError) throw new ObserveError('STUDIO_BYOK_BASE_URL 或 STUDIO_BYOK_MODEL 不能用于这次观察。未保存，未监听，未访问上游。');
      throw error;
    }
  }
  function publicStatus() {
    if (!config) return {provider:'deepseek', base_url:'https://api.deepseek.com/v1', model:'deepseek-chat', enabled:true, key_saved:false, configured:false, replit_ai_enabled:false, transport:'byok', session_only:true};
    const keySaved = sessionKey.length > 0;
    return {...config, key_saved:keySaved, configured:config.enabled === true && (config.local === true || keySaved), replit_ai_enabled:false, transport:'byok', session_only:true};
  }
  return {
    async status() {
      return publicStatus();
    },
    async load() {
      if (!config || config.enabled !== true || (!config.local && !sessionKey)) throw Object.assign(new Error('byok_not_configured'), {code:'byok_not_configured'});
      return {...config, api_key:sessionKey};
    },
    async save(value) {
      const next = normalize(value);
      let key = sessionKey;
      if (value?.clear_key === true) key = '';
      else if (typeof value?.api_key === 'string' && value.api_key.trim()) {
        const trimmed = value.api_key.trim();
        if (trimmed.length > 4096 || /[\r\n\0]/.test(trimmed)) throw new ByokConfigError('byok_invalid_key');
        key = trimmed;
      } else if (!config || config.base_url !== next.base_url) key = '';
      config = next;
      sessionKey = key;
      return publicStatus();
    },
  };
}

async function resolveStatic({codeRoot, distRoot, overlay}) {
  const found = new Map();
  const missing = [];
  for (const [, [relative]] of staticAssets) {
    if (relative === 'data.json') continue;
    const choices = [];
    if (overlay && relative.startsWith('candidates/daza-g/')) choices.push(path.join(overlay, path.basename(relative)));
    if (codeRoot) choices.push(path.join(codeRoot, relative));
    choices.push(path.join(distRoot, relative));
    let selected = '';
    for (const file of choices) {
      try { await fs.access(file); selected = file; break; }
      catch (error) { if (error.code !== 'ENOENT') throw error; }
    }
    if (!selected) missing.push(relative);
    else found.set(relative, selected);
  }
  if (missing.length) throw new ObserveError('静态文件缺失：' + missing.join(', ') + '。未监听，未访问上游。');
  const glb = await fs.readFile(found.get('candidates/daza-g/daza-g.glb'));
  const sha = createHash('sha256').update(glb).digest('hex');
  if (sha !== COLORED_GLB_SHA256) throw new ObserveError('候选模型不是已核对的 Female_Adult_01。未监听，未改离线目录。');
  return found;
}

async function planObserve(env, hooks = {}) {
  const topicToken = take(env, 'STUDIO_READ_TOKEN');
  const dispatchToken = take(env, 'STUDIO_DISPATCH_TOKEN');
  const apiKey = take(env, 'STUDIO_BYOK_KEY');
  const model = take(env, 'STUDIO_BYOK_MODEL');
  const baseUrl = take(env, 'STUDIO_BYOK_BASE_URL');
  const port = observePort(env);
  if (!env.STUDIO_DIST) throw new ObserveError('需要 STUDIO_DIST，指向现有离线预览的 dist。不需要第二份完整 dist。未监听，未访问上游。');
  const distRoot = path.resolve(env.STUDIO_DIST);
  const codeRoot = path.resolve(env.STUDIO_CODE_ROOT || path.join(__dirname, 'dist'));
  const overlay = env.STUDIO_CANDIDATE_OVERLAY ? path.resolve(env.STUDIO_CANDIDATE_OVERLAY) : '';
  await resolveStatic({codeRoot, distRoot, overlay});
  if (apiKey && (apiKey.length > 4096 || /[\r\n\0]/.test(apiKey))) throw new ObserveError('STUDIO_BYOK_KEY 不能用于这次观察。未保存，未监听。');
  if (!TOPIC_TOKEN.test(topicToken)) throw new ObserveError('STUDIO_READ_TOKEN 缺失或格式不符。需要选题站只读令牌。未监听，未访问选题站。');
  if (dispatchToken && !DISPATCH_TOKEN.test(dispatchToken)) throw new ObserveError('STUDIO_DISPATCH_TOKEN 格式不符。未监听，未访问项目簿。');
  const session = createSessionByok({apiKey, model, baseUrl});
  const createTopic = hooks.createTopicReader || createReplitReader;
  const createDispatch = hooks.createDispatchReader || createDispatchReader;
  const askModel = (payload, options) => requestByokAssistant(payload, {...options, configStore:session});
  const reader = createTopic({token:topicToken, askModel});
  if (typeof reader !== 'function') throw new ObserveError('选题只读来源没有建立。未监听，未访问选题站。');
  let dispatch = null;
  if (dispatchToken) {
    dispatch = createDispatch({token:dispatchToken});
    if (typeof dispatch !== 'function') throw new ObserveError('项目簿只读来源没有建立。未监听，未访问项目簿。');
  }
  return {
    port,
    distRoot,
    codeRoot,
    overlay,
    dispatchConfigured: Boolean(dispatch),
    byokConfigured: Boolean(apiKey),
    serverOptions: {
      getSnapshot: reader,
      getDispatch: dispatch || undefined,
      assistantSettings: session,
      distRoot,
      codeRoot,
      candidateOverlay: overlay || undefined,
      omitHistoricalSnapshot: true,
    },
  };
}

function createObserveServer(options) {
  return createStudioServer(options);
}

async function main() {
  let plan;
  try { plan = await planObserve(process.env); }
  catch (error) {
    console.error(error instanceof ObserveError ? error.message : '观察服务没有启动。');
    process.exit(1);
  }
  const server = createObserveServer(plan.serverOptions);
  server.listen(plan.port, '127.0.0.1', () => {
    console.log('Observe listening on http://127.0.0.1:' + plan.port);
    console.log('Studio http://127.0.0.1:' + plan.port + '/');
    console.log('Alias http://127.0.0.1:' + plan.port + '/preview/daza-g');
    console.log('Topic reader: configured');
    console.log('Dispatch reader: ' + (plan.dispatchConfigured ? 'configured' : 'not_configured'));
    console.log('BYOK: ' + (plan.byokConfigured ? 'session key present, memory only' : 'session key absent'));
    console.log('Historical data.json: not served');
    console.log('Startup did not contact upstream.');
  });
}

if (require.main === module) main();

module.exports = {COLORED_GLB_SHA256, ObserveError, createSessionByok, observePort, planObserve, resolveStatic, createObserveServer};
