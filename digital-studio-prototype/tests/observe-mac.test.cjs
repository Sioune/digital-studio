'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const {createReplitReader} = require('../replit-read.cjs');
const {createDispatchReader} = require('../dispatch-read.cjs');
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
  assert.equal(env.STUDIO_READ_TOKEN, undefined);
  assert.equal(env.STUDIO_DISPATCH_TOKEN, undefined);
  assert.equal(env.STUDIO_BYOK_KEY, undefined);
  assert.equal(COLORED_GLB_SHA256.startsWith('6e9296'), true);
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

test('observe routes keep the official page, serve the candidate, and refuse provider writes', async () => {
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
  const server = createObserveServer({
    getSnapshot,
    assistantSettings: createSessionByok(),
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
    assert.equal((await official.text()).includes('data-candidate'), false);
    const preview = await fetch(base + '/preview/daza-g');
    const previewHtml = await preview.text();
    assert.equal(preview.status, 200);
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
    const saved = await fetch(base + '/api/studio/assistant/provider', {method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({api_key:'do-not-store', provider:'deepseek'})});
    assert.equal(saved.status, 400);
    assert.equal((await saved.json()).code, 'byok_config_unavailable');
    assert.deepEqual(await fs.readdir(storeDir), []);
    const write = await fetch(base + '/api/studio/live', {method:'POST'});
    assert.equal(write.status, 405);
  } finally {
    if (previous === undefined) delete process.env.LOCALAPPDATA;
    else process.env.LOCALAPPDATA = previous;
    await close(server);
  }
});
