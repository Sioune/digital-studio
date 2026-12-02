'use strict';
require('./helpers/auto-panorama.cjs');
const listenBrowser=require('./helpers/listen-browser.cjs');
const {test}=require('node:test'),assert=require('node:assert/strict'),{chromium}=require('playwright');
const {createStudioServer}=require('../studio-server.cjs');
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=','base64');
test('browser keeps versioned covers across navigation while progress refreshes and a changed version downloads anew',async()=>{
 let reads=0,covers=0;const traffic=[],server=createStudioServer({getSnapshot:()=>({version:1,status:'ok',works:[],serial:++reads}),getCover:async id=>{covers++;if(id==='missing')throw Error('missing');return {body:png,contentType:'image/png'}}});
 server.on('request',(req,res)=>res.on('finish',()=>traffic.push({url:req.url,status:res.statusCode,cache:res.getHeader('Cache-Control')})));
 await listenBrowser(server);const browser=await chromium.launch();
 try{const p=await browser.newPage(),base='http://127.0.0.1:'+server.address().port,url='/api/studio/cover/one/cover_4x3/'+'a'.repeat(64);await p.goto(base+'/studio-assistant.js');
  const read=version=>p.evaluate(async u=>{const image=await fetch(u);const length=(await image.arrayBuffer()).byteLength;const live=await (await fetch('/api/studio/live')).json();return {length,serial:live.serial}},version);
  const first=await read(url);await p.reload();const again=await read(url);assert.equal(first.length,png.length);assert.equal(again.length,png.length);assert.equal(first.serial,1);assert.equal(again.serial,2);assert.equal(covers,1,'the same immutable version does not repeat its image request');
  await read(url.replace(/a{64}$/,'b'.repeat(64)));assert.equal(covers,2,'a new source version has a different browser cache entry');
  const missing=url.replace('/one/','/missing/');for(let i=0;i<2;i++){const result=await p.evaluate(async u=>{const r=await fetch(u);return {status:r.status,cache:r.headers.get('cache-control')}},missing);assert.equal(result.status,404);assert.equal(result.cache,'private, no-store')}assert.equal(covers,4,'failed image requests are not cached as a permanent absence');
  assert.equal(traffic.filter(r=>r.url===url).length,1);assert.equal(traffic.filter(r=>r.url==='/api/studio/live').length,3);
 }finally{await browser.close();await new Promise(r=>server.close(r))}
});
