'use strict';

// Loopback-only static preview. It serves the studio page and the daza-g
// candidate. It does not read environment secrets, snapshots, provider
// settings, or dispatch data, and it never writes them.
const http = require('node:http');
const fs = require('node:fs/promises');
const path = require('node:path');

const ASSETS = new Map([
  ['/', ['index.html', 'text/html; charset=utf-8']],
  ['/index.html', ['index.html', 'text/html; charset=utf-8']],
  ['/live-mode.js', ['live-mode.js', 'text/javascript; charset=utf-8']],
  ['/pipeline-state.js', ['pipeline-state.js', 'text/javascript; charset=utf-8']],
  ['/sampling-state.js', ['sampling-state.js', 'text/javascript; charset=utf-8']],
  ['/sample-series.js', ['sample-series.js', 'text/javascript; charset=utf-8']],
  ['/monitor-glyphs.js', ['monitor-glyphs.js', 'text/javascript; charset=utf-8']],
  ['/studio-assistant.js', ['studio-assistant.js', 'text/javascript; charset=utf-8']],
  ['/studio-model-settings.js', ['studio-model-settings.js', 'text/javascript; charset=utf-8']],
  ['/snapshot-changes.js', ['snapshot-changes.js', 'text/javascript; charset=utf-8']],
  ['/work-trace.js', ['work-trace.js', 'text/javascript; charset=utf-8']],
  ['/studio-navigation.js', ['studio-navigation.js', 'text/javascript; charset=utf-8']],
  ['/studio-search.js', ['studio-search.js', 'text/javascript; charset=utf-8']],
  ['/production-detail.js', ['production-detail.js', 'text/javascript; charset=utf-8']],
  ['/work-attention.js', ['work-attention.js', 'text/javascript; charset=utf-8']],
  ['/production-filters.js', ['production-filters.js', 'text/javascript; charset=utf-8']],
  ['/workflow-filters.js', ['workflow-filters.js', 'text/javascript; charset=utf-8']],
  ['/publication-state.js', ['publication-state.js', 'text/javascript; charset=utf-8']],
  ['/sampling-results.js', ['sampling-results.js', 'text/javascript; charset=utf-8']],
  ['/studio-coverage.js', ['studio-coverage.js', 'text/javascript; charset=utf-8']],
  ['/studio-dispatch.js', ['studio-dispatch.js', 'text/javascript; charset=utf-8']],
  ['/studio-regions.js', ['studio-regions.js', 'text/javascript; charset=utf-8']],
  ['/studio-region-render.js', ['studio-region-render.js', 'text/javascript; charset=utf-8']],
  ['/feed-state.js', ['feed-state.js', 'text/javascript; charset=utf-8']],
  ['/studio-scene.png', ['studio-scene.png', 'image/png']],
  ['/studio-scene-control.png', ['studio-scene-control.png', 'image/png']],
  ['/studio-scene-control-empty-v1.png', ['studio-scene-control-empty-v1.png', 'image/png']],
  ['/studio-scene-layered.png', ['studio-scene-layered.png', 'image/png']],
  ['/ai-workspace-room-v2.png', ['ai-workspace-room-v2.png', 'image/png']],
  ['/ai-workspace-room-empty-v1.png', ['ai-workspace-room-empty-v1.png', 'image/png']],
  ['/dispatch-room-v1.png', ['dispatch-room-v1.png', 'image/png']],
  ['/fann-walk.png', ['fann-walk.png', 'image/png']],
  ['/fann-steps.png', ['fann-steps.png', 'image/png']],
  ['/fann-3d.js', ['fann-3d.js', 'text/javascript; charset=utf-8']],
  ['/fann-motion-controller.js', ['fann-motion-controller.js', 'text/javascript; charset=utf-8']],
  ['/fann-travel-timing.js', ['fann-travel-timing.js', 'text/javascript; charset=utf-8']],
  ['/fann-3d.glb', ['fann-3d.glb', 'model/gltf-binary']],
  ['/vendor/three.module.js', ['vendor/three.module.js', 'text/javascript; charset=utf-8']],
  ['/vendor/three.core.js', ['vendor/three.core.js', 'text/javascript; charset=utf-8']],
  ['/vendor/GLTFLoader.js', ['vendor/GLTFLoader.js', 'text/javascript; charset=utf-8']],
  ['/vendor/BufferGeometryUtils.js', ['vendor/BufferGeometryUtils.js', 'text/javascript; charset=utf-8']],
  ['/vendor/SkeletonUtils.js', ['vendor/SkeletonUtils.js', 'text/javascript; charset=utf-8']],
  ['/candidates/daza-g/daza-g.glb', ['candidates/daza-g/daza-g.glb', 'model/gltf-binary']],
  ['/candidates/daza-g/daza-avatar.png', ['candidates/daza-g/daza-avatar.png', 'image/png']],
  ['/candidates/daza-g/daza-3d.js', ['candidates/daza-g/daza-3d.js', 'text/javascript; charset=utf-8']],
  ['/candidates/daza-g/daza-motion-controller.js', ['candidates/daza-g/daza-motion-controller.js', 'text/javascript; charset=utf-8']],
  ['/candidates/daza-g/daza-travel-timing.js', ['candidates/daza-g/daza-travel-timing.js', 'text/javascript; charset=utf-8']],
  ['/candidates/daza-g/daza-workspace.js', ['candidates/daza-g/daza-workspace.js', 'text/javascript; charset=utf-8']],
  ['/candidates/daza-g/daza-preview-boot.js', ['candidates/daza-g/daza-preview-boot.js', 'text/javascript; charset=utf-8']],
  ['/candidates/daza-g/daza-preview.js', ['candidates/daza-g/daza-preview.js', 'text/javascript; charset=utf-8']],
  ['/candidates/daza-g/daza-supervision.js', ['candidates/daza-g/daza-supervision.js', 'text/javascript; charset=utf-8']],
  ['/candidates/daza-g/daza-card-brief.js', ['candidates/daza-g/daza-card-brief.js', 'text/javascript; charset=utf-8']],
  ['/candidates/daza-g/daza-supervision-ui.js', ['candidates/daza-g/daza-supervision-ui.js', 'text/javascript; charset=utf-8']],
  ['/candidates/daza-g/daza-perf.js', ['candidates/daza-g/daza-perf.js', 'text/javascript; charset=utf-8']],
]);
const DAZA_ENTRY_PATHS = new Set(['/', '/index.html', '/preview/daza-g', '/preview/daza-g/']);
const DAZA_ENTRY_SCRIPTS = '<script src="/candidates/daza-g/daza-travel-timing.js"></script><script src="/candidates/daza-g/daza-workspace.js"></script><script src="/candidates/daza-g/daza-preview-boot.js"></script><script src="/candidates/daza-g/daza-supervision.js"></script><script src="/candidates/daza-g/daza-perf.js"></script><script src="./live-mode.js"></script><script src="/candidates/daza-g/daza-card-brief.js"></script><script src="/candidates/daza-g/daza-preview.js"></script><script src="/candidates/daza-g/daza-supervision-ui.js"></script>';

function renderDazaEntry(html) {
  if (!html.includes('<html lang="zh-CN">') || !html.includes('<script src="./live-mode.js"></script>')) return null;
  return html
    .replace('<html lang="zh-CN">', '<html lang="zh-CN" data-candidate="daza-g">')
    .replace('<head>', '<head><base href="/">')
    .replace('<script src="./live-mode.js"></script>', DAZA_ENTRY_SCRIPTS);
}

function previewRoot() {
  const beside = path.join(__dirname, 'dist');
  const parent = path.join(__dirname, '..', 'dist');
  return require('node:fs').existsSync(path.join(beside, 'index.html')) ? beside : parent;
}

function createOfflinePreviewServer() {
  const dist = previewRoot();
  const server = http.createServer(async (req, res) => {
    const headers = {'Cache-Control':'private, no-store', 'X-Content-Type-Options':'nosniff', 'Referrer-Policy':'no-referrer'};
    function send(status, body, type='application/json; charset=utf-8') {
      res.writeHead(status, {...headers, 'Content-Type':type, 'Content-Length':Buffer.byteLength(body)});
      res.end(req.method === 'HEAD' ? undefined : body);
    }
    const address = server.address();
    const host = address && typeof address === 'object' ? `127.0.0.1:${address.port}` : '';
    const rawUrl = req.url || '/';
    const raw = rawUrl.split('?')[0];
    if (req.headers.host !== host) return send(403, '{"status":"forbidden"}');
    if (raw.startsWith('/api/')) {
      if (req.method !== 'GET' && req.method !== 'HEAD') {
        res.writeHead(405, {...headers, 'Content-Type':'application/json; charset=utf-8', Allow:'GET, HEAD'});
        return res.end('{"status":"offline_preview","code":"no_live_api"}');
      }
      return send(503, '{"status":"unavailable","code":"offline_preview"}');
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') return send(405, '{"status":"method_not_allowed"}');
    if (raw.includes('..') || raw.includes('\\') || raw.includes('\0')) return send(404, '{"status":"not_found"}');
    if (DAZA_ENTRY_PATHS.has(raw)) {
      try {
        const body = renderDazaEntry(await fs.readFile(path.join(dist, 'index.html'), 'utf8'));
        if (!body) return send(500, '{"status":"preview_template_mismatch"}');
        return send(200, body, 'text/html; charset=utf-8');
      } catch { return send(404, '{"status":"not_found"}'); }
    }
    const asset = ASSETS.get(raw);
    if (!asset) return send(404, '{"status":"not_found"}');
    const file = path.resolve(dist, asset[0]);
    if (!file.startsWith(path.resolve(dist) + path.sep) && file !== path.resolve(dist)) return send(404, '{"status":"not_found"}');
    try {
      const body = await fs.readFile(file);
      res.writeHead(200, {...headers, 'Content-Type':asset[1], 'Content-Length':body.length});
      res.end(req.method === 'HEAD' ? undefined : body);
    } catch { send(404, '{"status":"not_found"}'); }
  });
  return server;
}

module.exports = {createOfflinePreviewServer, ASSETS};

if (require.main === module) {
  const port = Number(process.env.OFFLINE_PREVIEW_PORT || process.argv[2] || 18810);
  const server = createOfflinePreviewServer();
  server.listen(port, '127.0.0.1', () => {
    const actual = server.address().port;
    process.stdout.write('Offline daza-g studio (this computer only): http://127.0.0.1:' + actual + '/\n');
  });
}
