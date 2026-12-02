'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const {createReplitReader} = require('../replit-read.cjs');
const {createDispatchReader} = require('../dispatch-read.cjs');
const {requestByokAssistant} = require('../studio-assistant-byok.cjs');
const {COLORED_GLB_SHA256, createObserveServer, createSessionByok, planObserve, resolveStatic} = require('../observe-mac.cjs');

const DIST = path.join(__dirname, '..', 'dist');
const TOKEN = 'sr_observe_test_token';

function listen(server) {
  return new Promise(resolve => server.listen(0, '127.0.0.1', () => resolve(server.address().port)));
}
function close(server) {
  return new Promise(resolve => server.close(resolve));
}
function sources() {
  const stamp = new Date().toISOString();
  return {version:1, status:'ok', observed_at:stamp, topics_status:'ok', topics_observed_at:stamp, topics:[], production_status:'ok', production_observed_at:stamp, production:[], pipeline_status:'ok', pipeline_observed_at:stamp, works:[]};
}

test('planning removes the session values and does not read upstream', async () => {
  let topicBuilds = 0, dispatchBuilds = 0, reads = 0;
  const env = {STUDIO_PORT:'18820', STUDIO_DIST:DIST, STUDIO_READ_TOKEN:TOKEN, STUDIO_DISPATCH_TOKEN:'sd_observe_test_token', STUDIO_BYOK_KEY:'session-key'};
  const plan = await planObserve(env, {
    createTopicReader: () => { topicBuilds += 1; return async () => { reads += 1; }; },
    createDispatchReader: () => { dispatchBuilds += 1; return async () => { reads += 1; }; },
  });
  assert.equal(topicBuilds, 1);
  assert.equal(dispatchBuilds, 1);
  assert.equal(reads, 0);
  assert.equal(plan.port, 18820);
  assert.equal(plan.dispatchConfigured, true);
  assert.equal(plan.byokConfigured, true);
  const startup = await plan.serverOptions.assistantSettings.status();
  assert.equal(startup.key_saved, true);
  assert.equal(startup.configured, true);
  assert.equal(startup.session_only, true);
  assert.equal(JSON.stringify(startup).includes('session-key'), false);
  assert.equal((await plan.serverOptions.assistantSettings.load()).api_key, 'session-key');
  assert.equal(env.STUDIO_READ_TOKEN, undefined);
  assert.equal(env.STUDIO_DISPATCH_TOKEN, undefined);
  assert.equal(env.STUDIO_BYOK_KEY, undefined);
  assert.equal(COLORED_GLB_SHA256.startsWith('79bf22'), true);
});

test('a missing or malformed read token never listens or contacts the topic site', async () => {
  let built = 0;
  const fetched = () => { throw new Error('fetched'); };
  assert.equal(createReplitReader({token:'bad', getPage:fetched, getCover:fetched, getTopicThumbnail:fetched}), null);
  assert.equal(createDispatchReader({token:'bad', getPage:fetched}), null);
  await assert.rejects(() => planObserve({STUDIO_PORT:'18820', STUDIO_DIST:DIST, STUDIO_READ_TOKEN:'not-a-token'}, {createTopicReader:() => { built += 1; return async () => {}; }}), /STUDIO_READ_TOKEN/);
  assert.equal(built, 0);
  await assert.rejects(() => planObserve({STUDIO_PORT:'18810', STUDIO_DIST:DIST, STUDIO_READ_TOKEN:TOKEN}), /18810/);
  await assert.rejects(() => planObserve({STUDIO_PORT:'8765', STUDIO_DIST:DIST, STUDIO_READ_TOKEN:TOKEN}), /8765/);
  await assert.rejects(() => planObserve({STUDIO_PORT:'18820', STUDIO_READ_TOKEN:TOKEN}), /STUDIO_DIST/);
});

test('the colored model is required and a candidate file in the package wins', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'observe-static-'));
  const glbDir = path.join(root, 'candidates', 'daza-g');
  await fs.mkdir(glbDir, {recursive:true});
  await fs.writeFile(path.join(glbDir, 'daza-g.glb'), 'not-the-colored-model');
  await assert.rejects(() => resolveStatic({codeRoot:root, distRoot:DIST, overlay:''}), /Female_Adult_01/);
  const preview = path.join(glbDir, 'daza-preview.js');
  await fs.writeFile(preview, 'window.previewMarker="package-copy";\n');
  await fs.rm(path.join(glbDir, 'daza-g.glb'));
  const found = await resolveStatic({codeRoot:root, distRoot:DIST, overlay:''});
  assert.equal(found.get('candidates/daza-g/daza-preview.js'), preview);
  assert.equal(found.get('candidates/daza-g/daza-g.glb'), path.join(DIST, 'candidates', 'daza-g', 'daza-g.glb'));
});

test('observe / is the Female_Adult_01 page and a BYOK key stays only in memory', async () => {
  const marker = await fs.mkdtemp(path.join(os.tmpdir(), 'observe-code-'));
  const markerDir = path.join(marker, 'candidates', 'daza-g');
  await fs.mkdir(markerDir, {recursive:true});
  await fs.writeFile(path.join(markerDir, 'daza-preview.js'), 'window.previewMarker="package-copy";\n');
  const storeDir = await fs.mkdtemp(path.join(os.tmpdir(), 'observe-byok-'));
  const previous = process.env.LOCALAPPDATA;
  process.env.LOCALAPPDATA = storeDir;
  let reads = 0;
  const getSnapshot = async () => { reads += 1; return sources(); };
  getSnapshot.askAssistant = async () => { throw new Error('model called'); };
  const session = createSessionByok();
  const server = createObserveServer({
    getSnapshot,
    assistantSettings: session,
    distRoot: DIST,
    codeRoot: marker,
    omitHistoricalSnapshot: true,
  });
  const port = await listen(server);
  const base = 'http://127.0.0.1:' + port;
  try {
    assert.equal(reads, 0);
    const official = await fetch(base + '/');
    assert.equal(official.status, 200);
    const officialHtml = await official.text();
    assert.match(officialHtml, /data-candidate="daza-g"/);
    assert.match(officialHtml, /daza-supervision\.js/);
    const preview = await fetch(base + '/preview/daza-g');
    const previewHtml = await preview.text();
    assert.equal(preview.status, 200);
    assert.equal(previewHtml, officialHtml);
    assert.match(previewHtml, /data-candidate="daza-g"/);
    assert.match(previewHtml, /\/candidates\/daza-g\/daza-preview\.js/);
    const script = await fetch(base + '/candidates/daza-g/daza-preview.js');
    assert.equal(await script.text(), 'window.previewMarker="package-copy";\n');
    const avatar = await fetch(base + '/candidates/daza-g/daza-avatar.png');
    assert.equal(avatar.status, 200);
    assert.equal(avatar.headers.get('content-type'), 'image/png');
    const historical = await fetch(base + '/data.json');
    assert.equal(historical.status, 404);
    const live = await fetch(base + '/api/studio/live');
    assert.equal(live.status, 200);
    assert.match(live.headers.get('cache-control'), /no-store/);
    const body = await live.json();
    assert.equal(body.status, 'ok');
    assert.equal(Array.isArray(body.works), true);
    assert.equal(reads, 1);
    const dispatch = await fetch(base + '/api/studio/dispatch');
    assert.equal(dispatch.status, 503);
    assert.equal((await dispatch.json()).code, 'not_configured');
    const question = await fetch(base + '/api/studio/assistant', {method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({question:'现在有多少个在制作？', history:[], stage:null, screen:null})});
    assert.equal(question.status, 200);
    const answer = await question.json();
    assert.equal(answer.model_invoked, false);
    assert.equal(answer.answer_origin, 'source_statistics');
    assert.equal(reads, 2);
    const provider = await fetch(base + '/api/studio/assistant/provider');
    const status = await provider.json();
    assert.equal(status.transport, 'byok');
    assert.equal(status.replit_ai_enabled, false);
    assert.equal(status.configured, false);
    assert.equal(status.key_saved, false);
    const secret = 'synthetic-session-key';
    const saved = await fetch(base + '/api/studio/assistant/provider', {method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({provider:'deepseek', model:'deepseek-flash', api_key:secret, enabled:true})});
    assert.equal(saved.status, 200);
    const savedBody = await saved.json();
    assert.equal(savedBody.configured, true);
    assert.equal(savedBody.key_saved, true);
    assert.equal(savedBody.session_only, true);
    assert.equal(savedBody.replit_ai_enabled, false);
    assert.equal(savedBody.model, 'deepseek-flash');
    assert.equal(JSON.stringify(savedBody).includes(secret), false);
    const kept = await fetch(base + '/api/studio/assistant/provider', {method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({provider:'deepseek', model:'deepseek-v4-pro', api_key:'', enabled:true})});
    const keptBody = await kept.json();
    assert.equal(kept.status, 200);
    assert.equal(keptBody.model, 'deepseek-v4-pro');
    assert.equal(keptBody.key_saved, true);
    assert.equal(JSON.stringify(keptBody).includes(secret), false);
    assert.equal((await session.load()).api_key, secret);
    const disabled = await fetch(base + '/api/studio/assistant/provider', {method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({provider:'deepseek', base_url:'https://api.deepseek.com/v1', model:'deepseek-v4-pro', enabled:false})});
    const disabledBody = await disabled.json();
    assert.equal(disabled.status, 200);
    assert.equal(disabledBody.enabled, false);
    assert.equal(disabledBody.configured, false);
    assert.equal(disabledBody.session_only, true);
    await assert.rejects(session.load(), error => error.code === 'byok_not_configured');
    const blocked = await fetch(base + '/api/studio/assistant/provider/test', {method:'POST', headers:{'Content-Type':'application/json'}, body:'{}'});
    assert.equal(blocked.status, 503);
    assert.equal((await blocked.json()).code, 'byok_not_configured');
    assert.deepEqual(await fs.readdir(storeDir), []);
    const write = await fetch(base + '/api/studio/live', {method:'POST'});
    assert.equal(write.status, 405);
  } finally {
    if (previous === undefined) delete process.env.LOCALAPPDATA;
    else process.env.LOCALAPPDATA = previous;
    await close(server);
  }
});

test('a session key is sent only to the saved endpoint and a disabled model does not call it', async (t) => {
  const secret = 'synthetic-session-key';
  const session = createSessionByok();
  const saved = await session.save({provider:'deepseek', model:'deepseek-flash', api_key:secret, enabled:true});
  assert.equal(saved.session_only, true);
  assert.equal(saved.key_saved, true);
  assert.equal(JSON.stringify(await session.status()).includes(secret), false);
  await assert.rejects(session.save({provider:'deepseek', model:'deepseek-flash', api_key:'bad\nkey', enabled:true}), error => error.code === 'byok_invalid_key');
  assert.equal((await session.load()).api_key, secret);
  await session.save({provider:'deepseek', model:'deepseek-v4-pro', enabled:true});
  assert.equal((await session.load()).api_key, secret);
  assert.equal((await session.load()).model, 'deepseek-v4-pro');
  const dropped = await session.save({provider:'custom', base_url:'https://example.com/v1', model:'other', enabled:true});
  assert.equal(dropped.key_saved, false);
  assert.equal(dropped.configured, false);
  await assert.rejects(session.load(), error => error.code === 'byok_not_configured');
  let calls = 0;
  let authorization = '';
  const server = http.createServer(async (req, res) => {
    calls += 1;
    authorization = req.headers.authorization || '';
    let text = '';
    for await (const chunk of req) text += chunk;
    assert.equal(text.includes(secret), false);
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify({model:'direct-model', choices:[{finish_reason:'stop', message:{content:JSON.stringify({answer:'连接成功', refs:[]})}}], usage:{prompt_tokens:1, completion_tokens:1, total_tokens:2}}));
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(async () => { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); });
  const endpoint = 'http://127.0.0.1:' + server.address().port + '/v1';
  await session.save({provider:'custom', base_url:endpoint, model:'direct-model', api_key:secret, enabled:true});
  const result = await requestByokAssistant({question:'连接测试', history:[], context:{records:[]}, connection_test:true}, {configStore:session, timeoutMs:2000});
  assert.equal(authorization, 'Bearer ' + secret);
  assert.equal(calls, 1);
  assert.equal(result.model_info.configured_model, 'direct-model');
  assert.equal(result.model_info.provider, 'custom');
  await session.save({provider:'custom', base_url:endpoint, model:'direct-model', enabled:false});
  await assert.rejects(requestByokAssistant({question:'为什么还在？', history:[], context:{records:[]}}, {configStore:session, timeoutMs:2000}), error => error.code === 'byok_not_configured');
  assert.equal(calls, 1);
});

test('an open question uses the session key, and disabling the model stops later questions', async () => {
  const secret = 'synthetic-session-key';
  const session = createSessionByok();
  let calls = 0;
  let authorization = '';
  const model = http.createServer(async (req, res) => {
    calls += 1;
    authorization = req.headers.authorization || '';
    let text = '';
    for await (const chunk of req) text += chunk;
    assert.equal(text.includes(secret), false);
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify({model:'direct-model', choices:[{finish_reason:'stop', message:{content:JSON.stringify({answer:'这条仍在当前制作。', refs:[]})}}], usage:{prompt_tokens:2, completion_tokens:2, total_tokens:4}}));
  });
  const port = await listen(model);
  const endpoint = 'http://127.0.0.1:' + port + '/v1';
  const storeDir = await fs.mkdtemp(path.join(os.tmpdir(), 'observe-byok-'));
  const previous = process.env.LOCALAPPDATA;
  process.env.LOCALAPPDATA = storeDir;
  const getSnapshot = async () => sources();
  getSnapshot.askAssistant = (payload, options) => requestByokAssistant(payload, {...options, configStore:session});
  const server = createObserveServer({getSnapshot, assistantSettings:session, distRoot:DIST, omitHistoricalSnapshot:true});
  const studioPort = await listen(server);
  const base = 'http://127.0.0.1:' + studioPort;
  try {
    const saved = await fetch(base + '/api/studio/assistant/provider', {method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({provider:'custom', base_url:endpoint, model:'direct-model', api_key:secret, enabled:true})});
    assert.equal(saved.status, 200);
    assert.equal(JSON.stringify(await saved.json()).includes(secret), false);
    const tested = await fetch(base + '/api/studio/assistant/provider/test', {method:'POST', headers:{'Content-Type':'application/json'}, body:'{}'});
    const testedBody = await tested.json();
    assert.equal(tested.status, 200);
    assert.equal(testedBody.ok, true);
    assert.equal(testedBody.model_info.configured_model, 'direct-model');
    assert.equal(JSON.stringify(testedBody).includes(secret), false);
    assert.equal(authorization, 'Bearer ' + secret);
    const asked = await fetch(base + '/api/studio/assistant', {method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({question:'为什么这条还在？', history:[], stage:null, screen:null})});
    const askedBody = await asked.json();
    assert.equal(asked.status, 200);
    assert.equal(askedBody.text, '这条仍在当前制作。');
    assert.equal(askedBody.model_invoked, undefined);
    assert.notEqual(askedBody.answer_origin, 'source_statistics');
    assert.equal(JSON.stringify(askedBody).includes(secret), false);
    assert.equal(calls, 2);
    const disabled = await fetch(base + '/api/studio/assistant/provider', {method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({provider:'custom', base_url:endpoint, model:'direct-model', enabled:false})});
    assert.equal((await disabled.json()).configured, false);
    const blocked = await fetch(base + '/api/studio/assistant', {method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({question:'为什么这条还在？', history:[], stage:null, screen:null})});
    const blockedBody = await blocked.json();
    assert.equal(blocked.status, 503);
    assert.equal(blockedBody.code, 'byok_not_configured');
    assert.equal(blockedBody.model_invoked, undefined);
    assert.equal(calls, 2);
    assert.deepEqual(await fs.readdir(storeDir), []);
  } finally {
    if (previous === undefined) delete process.env.LOCALAPPDATA;
    else process.env.LOCALAPPDATA = previous;
    model.closeAllConnections();
    await close(model);
    await close(server);
  }
});
