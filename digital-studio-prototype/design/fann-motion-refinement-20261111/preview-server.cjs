'use strict';
const http=require('node:http'),fs=require('node:fs/promises'),path=require('node:path');
const HERE=__dirname,ROOT=path.resolve(HERE,'../..');
const mime={'.js':'text/javascript; charset=utf-8','.html':'text/html; charset=utf-8','.glb':'model/gltf-binary','.png':'image/png'};
function createPreviewServer(){return http.createServer(async(req,res)=>{
 if(!['GET','HEAD'].includes(req.method)){res.writeHead(405);res.end();return;}
 let pathname;try{pathname=new URL(req.url,'http://127.0.0.1').pathname;}catch{res.writeHead(400);res.end();return;}
 let file;if(pathname==='/')file=path.join(HERE,'preview.html');
 else if(pathname==='/official/fann-3d.js')file=path.join(ROOT,'dist/fann-3d.js');
 else if(pathname==='/fann-3d.glb')file=path.join(ROOT,'dist/fann-3d.glb');
 else if(/^\/vendor\/[A-Za-z0-9_.-]+\.js$/.test(pathname))file=path.join(ROOT,'dist',pathname.slice(1));
 else if(/^\/candidate\/[A-Za-z0-9_.-]+\.(?:js|glb|png)$/.test(pathname))file=path.join(HERE,path.basename(pathname));
 if(!file){res.writeHead(404);res.end();return;}
 try{const bytes=await fs.readFile(file);res.writeHead(200,{'content-type':mime[path.extname(file)]||'application/octet-stream','cache-control':'no-store'});res.end(req.method==='HEAD'?undefined:bytes);}catch{res.writeHead(404);res.end();}
 });}
if(require.main===module){const server=createPreviewServer();server.listen(Number(process.env.FANN_PREVIEW_PORT||18819),'127.0.0.1',()=>console.log('Fann candidate comparison: http://127.0.0.1:'+server.address().port+'/'));}
module.exports={createPreviewServer};
