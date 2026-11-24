'use strict';

const fs = require('node:fs');
const path = require('node:path');
const {createStudioServer} = require('../../studio-server.cjs');
const {liveRequest} = require('./live-proxy.cjs');

const root = path.resolve(__dirname, '../..');
const modelPath = path.resolve(process.argv[2] || path.join(root,
  'design/fann-pixal3d-face-reference-v1/candidate-v3/Fann-reference-face.glb'));
const calibrationPath = path.resolve(process.argv[3] || path.join(__dirname, 'v2-calibration.json'));
const rendererPath = process.argv[4] ? path.resolve(process.argv[4]) : null;
const port = Number(process.env.STUDIO_PREVIEW_PORT || 18769);
if (!Number.isInteger(port) || port < 1 || port > 65535) throw Error('Invalid preview port');

const server = createStudioServer({
  getSnapshot: async () => (await liveRequest('/api/studio/live')).json(),
  getCover: async (id, ratio, digest) => {
    const response = await liveRequest(`/api/studio/cover/${id}/${ratio}/${digest}`);
    return {body: Buffer.from(await response.arrayBuffer()),
      contentType: response.headers.get('content-type')};
  },
});

const standardHandler = server.listeners('request')[0];
server.removeListener('request', standardHandler);
server.on('request', (request, response) => {
  const resource = request.url;
  const routeStudy = process.env.STUDIO_PREVIEW_KIND === 'leg-study';
  if (!['/fann-3d.glb', '/fann-travel-timing.js'].includes(resource) && !(rendererPath && ['/fann-3d.js', '/', '/index.html'].includes(resource)) && !(routeStudy && resource === '/live-mode.js')) {
    standardHandler(request, response);
    return;
  }
  const origin = `http://127.0.0.1:${port}`;
  if (request.headers.host !== `127.0.0.1:${port}` ||
      request.headers.origin && request.headers.origin !== origin ||
      request.headers['sec-fetch-site'] === 'cross-site') {
    response.writeHead(403).end();
    return;
  }
  if (!['GET', 'HEAD'].includes(request.method)) {
    response.writeHead(405).end();
    return;
  }
  const headers = {'Cache-Control': 'private, no-store',
    'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer'};
  try {
    if (routeStudy && resource === '/live-mode.js') {
      const original = fs.readFileSync(path.join(root, 'dist/live-mode.js'), 'utf8');
      const anchor = "function fannRelease(){fannManual=null;queueMicrotask(fannUpdate)}";
      if (!original.includes(anchor)) throw Error('Preview route hook not found');
      const controls = `\nlet routeStudyInterrupt=null;const routeStudyBar=document.createElement('div');routeStudyBar.setAttribute('aria-label','Fann 实验巡视控制');routeStudyBar.style.cssText='position:fixed;z-index:9999;right:12px;top:56px;display:flex;gap:6px;padding:7px;background:#18282e;border:1px solid #d5aa67;border-radius:8px';for(const [label,id] of [['走到选题','topics'],['走到制作','production'],['走到归仓','archive'],['走到发布','publish'],['走到分析','analysis'],['恢复自动',null],['行走中呼叫','interrupt'],['行走中刷新','refresh']]){const button=document.createElement('button');button.textContent=label;button.style.cssText='padding:7px;color:white;background:#345957;border:1px solid #82b7ac;border-radius:4px;cursor:pointer';button.onclick=()=>{routeStudyInterrupt=null;if(id==='interrupt'||id==='refresh'){const start=fannRoomPosition();if(start==null||!snapshot||refreshing)return;routeStudyInterrupt={start,kind:id};fannFollow(start<50?'analysis':'topics')}else if(id)fannFollow(id);else fannRelease()};routeStudyBar.append(button)}document.body.append(routeStudyBar);\n`;
      const frameAnchor = 'function fannFrame(view){';
      if (!original.includes(frameAnchor)) throw Error('Preview frame hook not found');
      const check = `\n if(routeStudyInterrupt&&view.mode==='walk'&&Math.abs((fannRoomPosition()??routeStudyInterrupt.start)-routeStudyInterrupt.start)>8){const kind=routeStudyInterrupt.kind;routeStudyInterrupt=null;if(kind==='refresh'){routeStudyBar.setAttribute('data-test-refresh','triggered');routeStudyBar.querySelector('button:last-child').textContent='刷新已触发';requestFresh()}else openFannChat()}\n`;
      const body=Buffer.from(original.replace(anchor,anchor+controls).replace(frameAnchor,frameAnchor+check));
      response.writeHead(200,{...headers,'Content-Type':'text/javascript; charset=utf-8','Content-Length':body.length});
      response.end(request.method === 'HEAD' ? undefined : body);return;
    }
    if (rendererPath && ['/', '/index.html'].includes(resource)) {
      const original = fs.readFileSync(path.join(root, 'dist/index.html'), 'utf8');
      if (!original.includes('</header>')) throw Error('Preview header not found');
      const label=process.env.STUDIO_PREVIEW_KIND==='leg-study'
        ?'Fann 步态实验 · 调整腿部动作与步幅 · 真实数据只读 · 未替换正式动作'
        :process.env.STUDIO_PREVIEW_KIND==='jaw-study'
        ?'Fann 面部材质实验 · 保留新版步态 · 真实数据只读 · 未替换正式人物'
        :process.env.STUDIO_PREVIEW_KIND==='idle-study'
        ?'Fann 待机动作研究 · 原正式模型 · 真实数据只读 · 未替换正式动作'
        :process.env.STUDIO_PREVIEW_KIND==='clean-character'
        ?'Fann 可编辑模型候选 · 真实数据只读 · 未替换正式人物'
        :'动作研究预览 · 真实数据只读 · 转身肢体实验 · 仅供非商业研发';
      const body = Buffer.from(original.replace('</header>', `</header><div role="status" style="padding:7px 3vw;background:#473413;color:#ffe0a1;font-size:12px">${label}</div>`));
      response.writeHead(200, {...headers, 'Content-Type': 'text/html; charset=utf-8', 'Content-Length': body.length});
      response.end(request.method === 'HEAD' ? undefined : body);
      return;
    }
    if (resource === '/fann-3d.js') {
      let source = fs.readFileSync(rendererPath, 'utf8');
      if (routeStudy) {
        const setup = `let studyMesh;model.traverse(o=>{if(o.isSkinnedMesh)studyMesh=o});const studyPatches={Left:[7,19,20,72,73,74,77,78,81,83,84,85,87,89,90,100,101,1064,1065,1096,17903,17904,17905,17909,17910,17919,17920,17978,17979],Right:[2892,2898,2899,2900,2902,2903,2904,2905,2906,2907,2908,2909,2910,2911,2912,2914,2915,2916,2917,2918,2919,2920,2922,2939,2941,2944,2945,2946,3298,3300,3306,3307,3854,3856,3875,3908,18946,18948,18985,19029,19072,19074,19075,19080,19279]};let studyWindow=null,studyRecords=[];const studyReadout=document.createElement('pre');studyReadout.id='fann-foot-study';studyReadout.textContent='足底实验：等待连续巡视';studyReadout.style.cssText='position:fixed;bottom:8px;left:8px;z-index:9998;padding:5px;color:#e4f7f3;background:#163237;font-size:10px;pointer-events:none';document.body.append(studyReadout);\n`;
        const frame = `if(studyMesh){const phase=view.walkPhase,side=phase>=10/32&&phase<=13/32?'Left':phase>=22/32&&phase<=25/32?'Right':null,valid=side&&view.mode==='walk'&&view.weights.walk>.98&&Math.abs(Math.cos(view.yaw))<.04&&targetHost===roomHost;if(valid){actor.updateMatrixWorld(true);studyMesh.skeleton.update();const p=new THREE.Vector3(),mean=new THREE.Vector3();for(const i of studyPatches[side]){studyMesh.getVertexPosition(i,p);mean.add(p)}mean.multiplyScalar(1/studyPatches[side].length).applyMatrix4(studyMesh.matrixWorld).project(camera);const x=rect.left+(mean.x+1)*rect.width/2;if(!studyWindow||studyWindow.side!==side)studyWindow={side,min:x,max:x,count:0,height:rect.height,direction:room.dataset.direction};studyWindow.min=Math.min(studyWindow.min,x);studyWindow.max=Math.max(studyWindow.max,x);studyWindow.count++}else if(studyWindow){if(studyWindow.count>=3){studyRecords.push({...studyWindow,driftPx:studyWindow.max-studyWindow.min});studyRecords=studyRecords.slice(-20);studyReadout.dataset.records=JSON.stringify(studyRecords);const r=studyRecords.at(-1);studyReadout.textContent='足底实验 · '+r.direction+' · '+r.side+' · 观察 '+r.count+' 帧 · 水平范围 '+r.driftPx.toFixed(2)+' px（仅局部）'}studyWindow=null}}\n`;
        const setupAnchor='let head;model.traverse', frameAnchor='mixer.update(0);\n   if(head';
        if(!source.includes(setupAnchor)||!source.includes(frameAnchor))throw Error('Preview foot study hooks missing');
        source=source.replace(setupAnchor,setup+setupAnchor).replace(frameAnchor,'mixer.update(0);\n   '+frame+'   if(head');
      }
      const body = Buffer.from(source);
      response.writeHead(200, {...headers, 'Content-Type': 'text/javascript; charset=utf-8', 'Content-Length': body.length});
      response.end(request.method === 'HEAD' ? undefined : body);
      return;
    }
    if (resource === '/fann-3d.glb') {
      const stat = fs.statSync(modelPath);
      // Revalidate the large local preview asset without transferring it again.
      // This is a weak validator based on file metadata, not a content hash.
      const etag = `W/"${stat.size.toString(16)}-${Math.trunc(stat.mtimeMs).toString(16)}-${Math.trunc(stat.ctimeMs).toString(16)}"`;
      const assetHeaders = {...headers, 'Cache-Control': 'private, no-cache', ETag: etag, 'Content-Type': 'model/gltf-binary'};
      const tags = (request.headers['if-none-match'] || '').split(',').map(value => value.trim());
      if (tags.includes(etag) || tags.includes(etag.slice(2)) || tags.includes('*')) {
        response.writeHead(304, assetHeaders).end();
        return;
      }
      response.writeHead(200, {...assetHeaders, 'Content-Length': stat.size});
      if (request.method === 'HEAD') response.end();
      else fs.createReadStream(modelPath).on('error', () => response.destroy()).pipe(response);
      return;
    }
    const source = JSON.parse(fs.readFileSync(calibrationPath, 'utf8'));
    const calibration = {};
    for (const key of ['source_model_sha256', 'model_height', 'actor_scale',
      'camera_vertical_span', 'body_to_host', 'walk_duration',
      'measured_model_forward_stride', 'recommended_stride_host',
      'recommended_stride_body_front', 'contact_phases', 'ground_correction', 'ground_blend_grid', 'ground_idle_blend_grid']) calibration[key] = source[key];
    if (source.stopping) calibration.stopping = {method: source.stopping.method,
      stop_phases: source.stopping.stop_phases};
    const runtime = fs.readFileSync(path.join(root, 'dist/fann-travel-timing.js'), 'utf8');
    const body = runtime.replace(/const GAIT_CALIBRATION=Object\.freeze\([^\n]+\);/,
      `const GAIT_CALIBRATION=Object.freeze(${JSON.stringify(calibration)});`);
    response.writeHead(200, {...headers, 'Content-Type': 'text/javascript; charset=utf-8'});
    response.end(request.method === 'HEAD' ? undefined : body);
  } catch {
    response.writeHead(404, headers).end();
  }
});

server.listen(port, '127.0.0.1', () => console.log(`Fann preview http://127.0.0.1:${port}/`));
