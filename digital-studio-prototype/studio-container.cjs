'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs/promises');
const path = require('node:path');
const { createStudioServer } = require('./studio-server.cjs');
const { createReplitReader } = require('./replit-read.cjs');
const { createDispatchReader, tokenOk, DEFAULT_BASE } = require('./dispatch-read.cjs');
const { createByokStore, normalize, ByokConfigError } = require('./assistant-byok-config.cjs');
const { requestByokAssistant } = require('./studio-assistant-byok.cjs');
const { createCoverCache } = require('./cover-cache.cjs');
const { resolveOrigin } = require('./studio-source.cjs');
const { createTts } = require('./studio-tts.cjs');
const { createTtsConfigStore } = require('./volc-tts-config.cjs');

const TOPIC_TOKEN = /^sr_[A-Za-z0-9_-]{12,}$/;

function takeEnv(env, name) {
  const value = Object.prototype.hasOwnProperty.call(env, name) ? env[name] : '';
  delete env[name];
  return typeof value === 'string' ? value.trim() : '';
}

function createAesCipher(secret) {
  const key = crypto.createHash('sha256').update(secret, 'utf8').digest();
  return {
    async encrypt(bytes) {
      const iv = crypto.randomBytes(12);
      const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
      const encrypted = Buffer.concat([cipher.update(bytes), cipher.final()]);
      return Buffer.concat([Buffer.from('v1'), iv, cipher.getAuthTag(), encrypted]);
    },
    async decrypt(bytes) {
      if (!Buffer.isBuffer(bytes) || bytes.length < 30 || bytes.subarray(0, 2).toString('ascii') !== 'v1') {
        throw new Error('invalid_ciphertext');
      }
      const iv = bytes.subarray(2, 14);
      const tag = bytes.subarray(14, 30);
      const body = bytes.subarray(30);
      const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
      decipher.setAuthTag(tag);
      return Buffer.concat([decipher.update(body), decipher.final()]);
    },
  };
}

function createMemoryByokStore({ apiKey = '', model = '', baseUrl = '' } = {}) {
  let config = null;
  let sessionKey = '';
  if (apiKey || model || baseUrl) {
    config = normalize({
      provider: baseUrl ? 'custom' : 'deepseek',
      model: model || undefined,
      base_url: baseUrl || undefined,
      enabled: true,
    });
    sessionKey = apiKey;
  }
  function publicStatus() {
    if (!config) {
      return {
        provider: 'deepseek',
        base_url: 'https://api.deepseek.com/v1',
        model: 'deepseek-chat',
        enabled: true,
        key_saved: false,
        configured: false,
        replit_ai_enabled: false,
        transport: 'byok',
        session_only: true,
      };
    }
    const keySaved = sessionKey.length > 0;
    return {
      ...config,
      key_saved: keySaved,
      configured: config.enabled === true && (config.local === true || keySaved),
      replit_ai_enabled: false,
      transport: 'byok',
      session_only: true,
    };
  }
  return {
    async status() { return publicStatus(); },
    async load() {
      if (!config || config.enabled !== true || (!config.local && !sessionKey)) {
        throw Object.assign(new Error('byok_not_configured'), { code: 'byok_not_configured' });
      }
      return { ...config, api_key: sessionKey };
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

async function createContainerByokStore({ dataDir, secret, apiKey = '', model = '', baseUrl = '' } = {}) {
  if (apiKey && (apiKey.length > 4096 || /[\r\n\0]/.test(apiKey))) {
    throw new Error('Invalid STUDIO_BYOK_KEY / DEEPSEEK_API_KEY');
  }
  if (!secret || !dataDir) {
    return { store: createMemoryByokStore({ apiKey, model, baseUrl }), persistent: false };
  }
  if (secret.length < 16) throw new Error('STUDIO_BYOK_SECRET must be at least 16 characters');
  const cipher = createAesCipher(secret);
  const file = path.join(dataDir, 'fann-byok.json');
  const store = createByokStore({ file, encrypt: cipher.encrypt, decrypt: cipher.decrypt });

  if (apiKey) {
    const target = normalize({
      provider: baseUrl ? 'custom' : 'deepseek',
      model: model || undefined,
      base_url: baseUrl || undefined,
      enabled: true,
    });
    const fpFile = path.join(dataDir, '.byok-env-fingerprint');
    const fp = crypto.createHash('sha256')
      .update([target.provider, target.base_url, target.model, apiKey].join('\0'))
      .digest('hex');
    const previousFp = await fs.readFile(fpFile, 'utf8').then(s => s.trim()).catch(() => '');
    const fileExists = await fs.access(file).then(() => true, () => false);
    // Sync env changes across redeploys while keeping manual UI tweaks when env is unchanged.
    if (!fileExists || previousFp !== fp) {
      await store.save({ ...target, api_key: apiKey, enabled: true });
      await fs.mkdir(dataDir, { recursive: true });
      await fs.writeFile(fpFile, fp + '\n', { encoding: 'utf8', mode: 0o600 });
    }
  }
  return { store, persistent: true };
}

async function buildContainerPlan(env, hooks = {}) {
  const host = String(env.STUDIO_HOST || '0.0.0.0').trim() || '0.0.0.0';
  const rawPort = env.STUDIO_PORT && String(env.STUDIO_PORT).trim() ? String(env.STUDIO_PORT).trim() : '18810';
  const port = Number(rawPort);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Invalid STUDIO_PORT');

  const readToken = takeEnv(env, 'STUDIO_READ_TOKEN');
  // The contract is unchanged when the read-only source moves off Replit.
  // Fail at startup rather than serving "unavailable" against a mistyped host.
  const readBase = String(env.STUDIO_READ_BASE || '').trim();
  const readOrigin = readBase ? resolveOrigin(readBase) : '';
  const dispatchToken = takeEnv(env, 'STUDIO_DISPATCH_TOKEN');
  const dispatchBase = String(env.STUDIO_DISPATCH_BASE || DEFAULT_BASE).trim() || DEFAULT_BASE;
  const byokKey = takeEnv(env, 'STUDIO_BYOK_KEY') || takeEnv(env, 'DEEPSEEK_API_KEY');
  const byokModel = String(env.STUDIO_BYOK_MODEL || '').trim();
  const byokBaseUrl = String(env.STUDIO_BYOK_BASE_URL || '').trim();
  const byokSecret = takeEnv(env, 'STUDIO_BYOK_SECRET');
  const dataDir = String(env.STUDIO_DATA_DIR || '').trim() ? path.resolve(env.STUDIO_DATA_DIR) : '';
  const coverCacheDir = String(env.STUDIO_COVER_CACHE_DIR || '').trim()
    ? path.resolve(env.STUDIO_COVER_CACHE_DIR)
    : (dataDir ? path.join(dataDir, 'covers-v1') : '');
  const allowedOrigins = String(env.STUDIO_PUBLIC_ORIGINS || '').trim();

  // Fann's answer voice: a local neural model baked into the image. Off by
  // request, and silently back to browser voices when the binary is absent.
  const ttsFlag = String(env.STUDIO_TTS_ENABLED || '').trim().toLowerCase();

  // Volcengine realtime voice settings live next to the model key, encrypted
  // with the same per-deployment secret. Without a secret the settings stay in
  // memory for this process only.
  const ttsFile = dataDir ? path.join(dataDir, 'fann-tts.json') : '';
  const ttsSettings = (() => {
    if (ttsFile && byokSecret) {
      const cipher = createAesCipher(byokSecret);
      return createTtsConfigStore({ file: ttsFile, encrypt: cipher.encrypt, decrypt: cipher.decrypt });
    }
    let memory = { enabled: false, app_id: '', resource_id: 'seed-tts-1.0', voice: 'zh_female_cancan_mars_bigtts', model: 'seed-tts-1.1', token: '' };
    return {
      async status() {
        return { enabled: memory.enabled, app_id: memory.app_id, resource_id: memory.resource_id, voice: memory.voice, model: memory.model, has_token: Boolean(memory.token), configured: memory.enabled && Boolean(memory.app_id && memory.token) };
      },
      async secret() {
        if (!memory.enabled || !memory.app_id || !memory.token) return null;
        return { ...memory, access_token: memory.token };
      },
      async save(value) {
        memory = { ...memory, ...value, token: typeof value?.access_token === 'string' && value.access_token.trim() ? value.access_token.trim() : (value?.clear_token ? '' : memory.token) };
        return this.status();
      },
    };
  })();
  const tts = createTts({
    volcConfig: () => ttsSettings.secret(),
    provider: ttsFlag === 'off' || ['false', '0', 'no'].includes(ttsFlag) ? 'off' : (String(env.STUDIO_TTS_PROVIDER || 'auto').trim() || 'auto'),
    voice: String(env.STUDIO_TTS_VOICE || '').trim() || undefined,
    python: String(env.STUDIO_TTS_PYTHON || '').trim() || undefined,
    bin: String(env.STUDIO_TTS_BIN || '').trim() || undefined,
    model: String(env.STUDIO_TTS_MODEL || '').trim() || undefined,
    enabled: true,
  });
  const ttsReady = await tts.available();

  if (readToken && !TOPIC_TOKEN.test(readToken)) throw new Error('Invalid STUDIO_READ_TOKEN format');
  if (dispatchToken && !tokenOk(dispatchToken)) throw new Error('Invalid STUDIO_DISPATCH_TOKEN format');

  const { store: byokStore, persistent: byokPersistent } = await createContainerByokStore({
    dataDir,
    secret: byokSecret,
    apiKey: byokKey,
    model: byokModel,
    baseUrl: byokBaseUrl,
  });

  const createTopic = hooks.createTopicReader || createReplitReader;
  const createDispatch = hooks.createDispatchReader || createDispatchReader;
  const askModel = (payload, options) => requestByokAssistant(payload, { ...options, configStore: byokStore });

  let reader = null;
  if (readToken) {
    const coverCache = coverCacheDir ? createCoverCache({ diskDir: coverCacheDir }) : undefined;
    reader = createTopic({ token: readToken, askModel, coverCache });
    if (typeof reader !== 'function') throw new Error('Failed to initialize topic reader');
  }

  let dispatch = null;
  if (dispatchToken) {
    dispatch = createDispatch({ token: dispatchToken, base: dispatchBase });
    if (typeof dispatch !== 'function') throw new Error('Failed to initialize dispatch reader');
  }

  const byokStatus = await byokStore.status();
  return {
    host,
    port,
    readOrigin,
    liveConfigured: Boolean(reader),
    ttsConfigured: ttsReady,
    ttsLabel: ttsReady ? `${tts.provider} (${tts.voice})` : '',
    dispatchConfigured: Boolean(dispatch),
    byokConfigured: Boolean(byokStatus.configured),
    byokPersistent,
    allowedOrigins,
    serverOptions: {
      getSnapshot: reader || undefined,
      getDispatch: dispatch || undefined,
      assistantSettings: byokStore,
      ttsSettings,
      tts,
      allowedOrigins: allowedOrigins || undefined,
      onAssistantTrace: record => console.log('FANN_QUERY ' + JSON.stringify(record)),
      onSnapshotTrace: record => console.log('STUDIO_READ ' + JSON.stringify(record)),
      onDispatchTrace: record => console.log('DISPATCH_READ ' + JSON.stringify(record)),
    },
  };
}

async function main() {
  const plan = await buildContainerPlan(process.env);
  const server = createStudioServer(plan.serverOptions);
  const shutdown = signal => {
    console.log(`Received ${signal}, shutting down...`);
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 5000).unref();
  };
  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));

  server.listen(plan.port, plan.host, () => {
    console.log(`Digital Studio listening on http://${plan.host}:${plan.port}`);
    console.log(`Allowed origins: ${plan.allowedOrigins || 'loopback only'}`);
    console.log(`Live reader: ${plan.liveConfigured ? 'configured' : 'not_configured'}${plan.readOrigin ? ' @ ' + plan.readOrigin : ''}`);
    console.log(`Fann voice: ${plan.ttsConfigured ? plan.ttsLabel : 'browser voices'}`);
    console.log(`Dispatch reader: ${plan.dispatchConfigured ? 'configured' : 'not_configured'}`);
    console.log(`BYOK: ${plan.byokConfigured ? 'configured' : 'not_configured'} (${plan.byokPersistent ? 'encrypted-file' : 'memory-only'})`);
  });
}

if (require.main === module) {
  main().catch(error => {
    console.error(error?.message || 'Digital Studio failed to start');
    process.exit(1);
  });
}

module.exports = { createAesCipher, createMemoryByokStore, createContainerByokStore, buildContainerPlan };
