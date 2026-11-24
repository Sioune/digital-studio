'use strict';
const http=require('node:http'),fs=require('node:fs/promises'),path=require('node:path');
const HERE=__dirname,ROOT=path.resolve(HERE,'../..');
function createPreviewServer(){return http.createServer(async(req,res)=>{
 if(!['GET','HEAD'].includes(req.method)){res.writeHead(405);res.end();return;}
 const url=new URL(req.url,'http://127.0.0.1');let file;
 if(url.pathname==='/measure'){res.writeHead(200,{'content-type':'text/html; charset=utf-8'});res.end('<!doctype html><title>CPU-only Fann calibration</title>');return;}
 if(url.pathname==='/stopping')file=path.join(HERE,'stopping-preview.html');
 else if(url.pathname==='/turn-clips')file=path.join(ROOT,'design/fann-motion-capture-research/turn-clips-preview.html');
 else if(url.pathname==='/'){file=path.join(HERE,'preview.html');try{await fs.access(file);}catch{res.writeHead(200,{'content-type':'text/html'});res.end('<!doctype html><title>Fann footplant measurement</title>');return;}}
 else if(url.pathname==='/fann-3d.glb')file=path.join(ROOT,'dist/fann-3d.glb');
 else if(url.pathname==='/research/Fann-motion-bundle-research.glb')file=path.join(ROOT,'design/fann-motion-capture-research/Fann-motion-bundle-research.glb');
 else if(url.pathname==='/research/Fann-turn-clips-research.glb')file=path.join(ROOT,'design/fann-motion-capture-research/Fann-turn-clips-research.glb');
 else if(url.pathname==='/research/room.png')file=path.join(ROOT,'dist/ai-workspace-room-empty-v1.png');
 else if(/^\/vendor\/[A-Za-z0-9_.-]+\.js$/.test(url.pathname))file=path.join(ROOT,'dist',url.pathname.slice(1));
 else if(/^\/official\/fann-(?:3d|motion-controller)\.js$/.test(url.pathname))file=path.join(ROOT,'dist',path.basename(url.pathname));
 else if(/^\/candidate\/[A-Za-z0-9_.-]+\.(?:js|glb|png)$/.test(url.pathname))file=path.join(HERE,path.basename(url.pathname));
 if(!file){res.writeHead(404);res.end();return;}
 try{const body=await fs.readFile(file),type={'.js':'text/javascript; charset=utf-8','.html':'text/html; charset=utf-8','.glb':'model/gltf-binary','.png':'image/png'}[path.extname(file)]||'application/octet-stream';res.writeHead(200,{'content-type':type,'cache-control':'no-store'});res.end(req.method==='HEAD'?undefined:body);}catch{res.writeHead(404);res.end();}
});}
if(require.main===module){const s=createPreviewServer();s.listen(Number(process.env.FANN_FOOTPLANT_PORT||18829),'127.0.0.1',()=>console.log('Fann footplant preview: http://127.0.0.1:'+s.address().port+'/'));}
module.exports={createPreviewServer};
