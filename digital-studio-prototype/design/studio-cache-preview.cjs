'use strict';
// Isolated local preview of the asset-cache change; task snapshots and covers
// remain read-only proxies to the user's already-running studio.
const fs=require('node:fs');
const path=require('node:path');
const {createStudioServer}=require('../studio-server.cjs');
const {liveRequest}=require('./fann-pixal3d-rig/live-proxy.cjs');
const port=Number(process.env.STUDIO_PREVIEW_PORT||18775);
const renderer=process.argv[2]?path.resolve(process.argv[2]):null;
const failModelOnce=process.argv.includes('--test-model-fail-once');let modelFailed=false;
if(!Number.isInteger(port)||port<1||port>65535)throw Error('Invalid preview port');
const server=createStudioServer({
 getSnapshot:async()=>(await liveRequest('/api/studio/live')).json(),
 getCover:async(id,kind,digest)=>{const r=await liveRequest(`/api/studio/cover/${id}/${kind}/${digest}`);return {body:Buffer.from(await r.arrayBuffer()),contentType:r.headers.get('content-type')}}
});
const standard=server.listeners('request')[0];server.removeListener('request',standard);
server.on('request',(req,res)=>{
 const host=`127.0.0.1:${port}`,navigation=req.headers['sec-fetch-mode']==='navigate'&&req.headers['sec-fetch-dest']==='document';
 const sameOrigin=req.headers.host===host&&(!req.headers.origin||req.headers.origin===`http://${host}`)&&req.headers['sec-fetch-site']!=='cross-site';
 if(failModelOnce&&req.url==='/fann-3d.glb'&&req.method==='GET'&&sameOrigin){
  if(!modelFailed){modelFailed=true;console.log('Model test: simulated HTTP 503');res.writeHead(503,{'Cache-Control':'no-store'});return res.end('simulated model failure')}
  res.once('finish',()=>console.log(`Model test: subsequent HTTP ${res.statusCode}`));
 }
 if(renderer&&req.url==='/fann-3d.js'&&['GET','HEAD'].includes(req.method)&&sameOrigin){
  const body=fs.readFileSync(renderer);res.writeHead(200,{'Cache-Control':'private, no-store','Content-Type':'text/javascript; charset=utf-8','Content-Length':body.length});return res.end(req.method==='HEAD'?undefined:body);
 }
 if((req.url==='/'||req.url==='/index.html')&&['GET','HEAD'].includes(req.method)&&req.headers.host===host&&(!req.headers.origin||req.headers.origin===`http://${host}`)&&(req.headers['sec-fetch-site']!=='cross-site'||navigation)){
  const html=fs.readFileSync(path.join(__dirname,'../dist/index.html'),'utf8');
  const label=failModelOnce?'Fann 恢复测试 · 模拟一次模型连接失败 · 真实任务只读':renderer?'Fann 加载恢复预览 · 真实数据只读 · 正式工作室未替换':'加载优化预览 · 真实数据只读 · 正式工作室未替换';
  const body=Buffer.from(html.replace('</header>',`</header><div role="status" style="padding:7px 3vw;background:#473413;color:#ffe0a1;font-size:12px">${label}</div>`));
  res.writeHead(200,{'Cache-Control':'private, no-store','Content-Type':'text/html; charset=utf-8','Content-Length':body.length});return res.end(req.method==='HEAD'?undefined:body);
 }
 standard(req,res);
});
server.listen(port,'127.0.0.1',()=>console.log(`Asset-cache preview http://127.0.0.1:${port}/`));
