'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { createStudioServer } = require('../studio-server.cjs');
const { createAesCipher, createContainerByokStore, buildContainerPlan } = require('../studio-container.cjs');

async function withServer(options, fn) {
  const server = createStudioServer(options);
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const port = server.address().port;
  const request = (urlPath, { method = 'GET', headers = {}, body } = {}) => new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port, path: urlPath, method, headers }, res => {
      const chunks = [];
      res.on('data', c => chunks.push(c));
      res.on('end', () => {
        const bytes = Buffer.concat(chunks);
        resolve({ status: res.statusCode, headers: res.headers, body: bytes.toString('utf8') });
      });
    });
    req.on('error', reject);
    if (body !== undefined) req.write(body);
    req.end();
  });
  try { await fn(request, port); } finally { await new Promise(resolve => server.close(resolve)); }
}

test('health endpoint returns source configuration flags and respects host checks', async () => {
  await withServer({ allowedOrigins: 'https://hq.siounexzhao.com,https://hq.siounexzhao.com:8444' }, async (request, port) => {
    const local = await request('/api/health');
    assert.equal(local.status, 200);
    assert.deepEqual(JSON.parse(local.body), { status: 'ok', sources: { live: false, dispatch: false } });

    const viaProxy = await request('/api/health', { headers: { host: 'hq.siounexzhao.com' } });
    assert.equal(viaProxy.status, 200);

    const head = await request('/api/health', { method: 'HEAD', headers: { host: 'hq.siounexzhao.com' } });
    assert.equal(head.status, 200);
    assert.equal(head.body, '');

    assert.equal((await request('/api/health', { method: 'POST', headers: { host: 'hq.siounexzhao.com' } })).status, 405);
    assert.equal((await request('/api/health', { headers: { host: 'attacker.example' } })).status, 403);
    assert.equal((await request('/api/health', { headers: { host: `127.0.0.1:${port}`, origin: 'https://hq.siounexzhao.com' } })).status, 403);
  });
});

test('allowedOrigins accepts configured HTTPS domain and local rehearsal port while blocking others', async () => {
  await withServer({ allowedOrigins: 'https://hq.siounexzhao.com,https://hq.siounexzhao.com:8444' }, async request => {
    assert.equal((await request('/', { headers: { host: 'hq.siounexzhao.com' } })).status, 200);
    assert.equal((await request('/api/studio/assistant/provider', { headers: { host: 'hq.siounexzhao.com', origin: 'https://hq.siounexzhao.com' } })).status, 200);
    assert.equal((await request('/api/studio/assistant/provider', { headers: { host: 'hq.siounexzhao.com', origin: 'https://hq.siounexzhao.com:8444' } })).status, 200);
    assert.equal((await request('/api/studio/assistant/provider', { headers: { host: 'hq.siounexzhao.com', origin: 'http://hq.siounexzhao.com' } })).status, 403);
    assert.equal((await request('/api/studio/assistant/provider', { headers: { host: 'hq.siounexzhao.com', origin: 'https://evil.example' } })).status, 403);
    assert.equal((await request('/', { headers: { host: 'other.siounexzhao.com' } })).status, 403);
  });
});

test('AES-256-GCM cipher round-trips and detects tampering or wrong key', async () => {
  const cipher = createAesCipher('super-secret-passphrase-12345');
  const other = createAesCipher('different-passphrase-67890');
  const encrypted = await cipher.encrypt(Buffer.from('sk-live-secret-token', 'utf8'));
  assert.ok(!encrypted.toString('utf8').includes('sk-live-secret-token'));
  assert.equal((await cipher.decrypt(encrypted)).toString('utf8'), 'sk-live-secret-token');
  await assert.rejects(() => other.decrypt(encrypted));
  const tampered = Buffer.from(encrypted);
  tampered[tampered.length - 1] ^= 0xff;
  await assert.rejects(() => cipher.decrypt(tampered));
});

test('persistent container BYOK store encrypts at rest, keeps UI edits, and resyncs when env changes', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'digital-studio-byok-'));
  const secret = '0123456789abcdef0123456789abcdef';
  try {
    const first = await createContainerByokStore({ dataDir: dir, secret, apiKey: 'sk-first-key', model: 'deepseek-chat' });
    assert.equal(first.persistent, true);
    const rawFile = await fs.readFile(path.join(dir, 'fann-byok.json'), 'utf8');
    assert.ok(!rawFile.includes('sk-first-key'));
    assert.equal((await first.store.load()).api_key, 'sk-first-key');

    await first.store.save({ provider: 'deepseek', model: 'deepseek-flash', enabled: true });

    const restartSameEnv = await createContainerByokStore({ dataDir: dir, secret, apiKey: 'sk-first-key', model: 'deepseek-chat' });
    assert.equal((await restartSameEnv.store.status()).model, 'deepseek-flash');
    assert.equal((await restartSameEnv.store.load()).api_key, 'sk-first-key');

    const restartNewEnv = await createContainerByokStore({ dataDir: dir, secret, apiKey: 'sk-rotated-key', model: 'deepseek-v4-pro' });
    assert.equal((await restartNewEnv.store.status()).model, 'deepseek-v4-pro');
    assert.equal((await restartNewEnv.store.load()).api_key, 'sk-rotated-key');
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

test('buildContainerPlan strips secrets from env and falls back to memory-only BYOK without secret', async () => {
  const env = {
    STUDIO_HOST: '0.0.0.0',
    STUDIO_PORT: '18810',
    STUDIO_PUBLIC_ORIGINS: 'https://hq.siounexzhao.com',
    STUDIO_READ_TOKEN: 'sr_1234567890abcdef',
    STUDIO_DISPATCH_TOKEN: 'sd_1234567890abcdef',
    DEEPSEEK_API_KEY: 'sk-memory-only-key',
  };
  const plan = await buildContainerPlan(env);
  assert.equal(env.STUDIO_READ_TOKEN, undefined);
  assert.equal(env.STUDIO_DISPATCH_TOKEN, undefined);
  assert.equal(env.DEEPSEEK_API_KEY, undefined);
  assert.equal(plan.liveConfigured, true);
  assert.equal(plan.dispatchConfigured, true);
  assert.equal(plan.byokConfigured, true);
  assert.equal(plan.byokPersistent, false);
  assert.equal((await plan.serverOptions.assistantSettings.status()).session_only, true);
  assert.equal((await plan.serverOptions.assistantSettings.load()).api_key, 'sk-memory-only-key');
});

test('buildContainerPlan rejects malformed tokens and starts cleanly when optional tokens are empty', async () => {
  await assert.rejects(() => buildContainerPlan({ STUDIO_READ_TOKEN: 'bad-token' }), /STUDIO_READ_TOKEN/);
  await assert.rejects(() => buildContainerPlan({ STUDIO_DISPATCH_TOKEN: 'bad-token' }), /STUDIO_DISPATCH_TOKEN/);
  const bare = await buildContainerPlan({});
  assert.equal(bare.liveConfigured, false);
  assert.equal(bare.dispatchConfigured, false);
  assert.equal(bare.byokConfigured, false);
});
