'use strict';
require('./helpers/auto-panorama.cjs');
const listenBrowser=require('./helpers/listen-browser.cjs');
const {test}=require('node:test'),assert=require('node:assert/strict');
const {chromium}=require('playwright');
const {createStudioServer}=require('../studio-server.cjs');

test('browser revalidates a cached scene after navigation while live requests remain fresh',{timeout:120000},async()=>{
 let reads=0;const traffic=[];
 const server=createStudioServer({getSnapshot:()=>({version:1,status:'ok',works:[],serial:++reads})});
 server.on('request',(req,res)=>{if(['/ai-workspace-room-empty-v1.png','/api/studio/live'].includes(req.url))res.on('finish',()=>traffic.push({path:req.url,status:res.statusCode,validator:!!req.headers['if-none-match']}))});
 await listenBrowser(server);
 const browser=await chromium.launch({headless:true});
 try{
  const page=await browser.newPage();
  await page.goto(`http://127.0.0.1:${server.address().port}/fann-3d.js`,{waitUntil:'domcontentloaded',timeout:60000});
  async function read(){return page.evaluate(async()=>{const image=await fetch('/ai-workspace-room-empty-v1.png');const imageLength=(await image.arrayBuffer()).byteLength;const live=await (await fetch('/api/studio/live')).json();return {imageStatus:image.status,imageLength,serial:live.serial}})}
  const first=await read();await page.reload({waitUntil:'domcontentloaded',timeout:60000});const second=await read();
  assert.equal(first.imageStatus,200);assert.equal(second.imageStatus,200);assert.equal(first.imageLength,second.imageLength);assert.ok(first.imageLength>1000000);
  assert.equal(first.serial,1);assert.equal(second.serial,2);
  const images=traffic.filter(x=>x.path.endsWith('.png'));assert.deepEqual(images.map(x=>x.status),[200,304]);assert.equal(images[1].validator,true);
  assert.deepEqual(traffic.filter(x=>x.path==='/api/studio/live').map(x=>x.status),[200,200]);
  console.log(JSON.stringify({first,second,traffic}));
 }finally{await browser.close();await new Promise(r=>server.close(r))}
});
