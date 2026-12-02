'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const {createHash} = require('node:crypto');
const {createOfflinePreviewServer, ASSETS} = require('../offline-preview/serve-preview.cjs');

const MODEL_SHA = '79bf224ec6de696ca3aa7b13ea80e22d48056a95d4795c2213f1aae9c0e38bc4';

function listen(server) {
  return new Promise(resolve => server.listen(0, '127.0.0.1', () => resolve(server.address().port)));
}

test('the offline preview serves daza-g and refuses live data APIs', async () => {
  const server = createOfflinePreviewServer();
  const port = await listen(server);
  const base = 'http://127.0.0.1:' + port;
  try {
    const page = await fetch(base + '/preview/daza-g');
    const html = await page.text();
    assert.equal(page.status, 200);
    assert.match(html, /data-candidate="daza-g"/);
    assert.match(html, /src="\/candidates\/daza-g\/daza-preview\.js"/);

    const official = await fetch(base + '/');
    const home = await official.text();
    assert.equal(official.status, 200);
    assert.equal(home, html);
    assert.match(home, /data-candidate="daza-g"/);
    assert.match(home, /daza-supervision\.js/);
    const supervision = await fetch(base + '/candidates/daza-g/daza-supervision.js');
    assert.equal(supervision.status, 200);

    const model = await fetch(base + '/candidates/daza-g/daza-g.glb');
    const bytes = Buffer.from(await model.arrayBuffer());
    assert.equal(model.status, 200);
    assert.equal(createHash('sha256').update(bytes).digest('hex'), MODEL_SHA);
    const avatar = await fetch(base + '/candidates/daza-g/daza-avatar.png');
    assert.equal(avatar.status, 200);
    assert.match(avatar.headers.get('content-type'), /image\/png/);
    const script = await fetch(base + '/candidates/daza-g/daza-preview.js');
    assert.match(await script.text(), /\/candidates\/daza-g\/daza-avatar\.png/);

    for (const path of ['/api/studio/live', '/api/studio/dispatch', '/api/studio/assistant/provider']) {
      const response = await fetch(base + path);
      const body = await response.text();
      assert.equal(response.status, 503);
      assert.match(body, /offline_preview/);
      assert.equal(/sk-|sd_|token|api[_-]?key/i.test(body), false);
    }
    const write = await fetch(base + '/api/studio/assistant/provider', {method:'POST', headers:{'Content-Type':'application/json'}, body:'{"api_key":"secret"}'});
    assert.equal(write.status, 405);
    assert.equal(ASSETS.has('/data.json'), false);
    const missing = await fetch(base + '/data.json');
    assert.equal(missing.status, 404);
    const foreign = await new Promise((resolve, reject) => {
      const req = http.request({hostname:'127.0.0.1', port, path:'/preview/daza-g', headers:{Host:'example.test'}}, response => {
        response.resume();
        response.on('end', () => resolve(response.statusCode));
      });
      req.on('error', reject);
      req.end();
    });
    assert.equal(foreign, 403);
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
});
