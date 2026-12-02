'use strict';
require('./helpers/auto-panorama.cjs');
const listenBrowser=require('./helpers/listen-browser.cjs');
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {chromium}=require('playwright');
const {createStudioServer}=require('../studio-server.cjs');

test('Fann retries one temporary model transfer failure and does not retry permanent errors',{timeout:150000},async()=>{
 const server=createStudioServer();await listenBrowser(server);
 const browser=await chromium.launch({headless:true});
 try{
  const page=await browser.newPage();let requests=0;
  await page.route('**/fann-3d.js',route=>route.fulfill({contentType:'text/javascript',body:fs.readFileSync(path.join(__dirname,'../design/fann-model-retry/fann-3d-candidate.js'))}));
  await page.route('**/fann-3d.glb',route=>{requests++;return requests===1?route.abort('connectionreset'):route.continue()});
  await page.goto(`http://127.0.0.1:${server.address().port}/fann-3d.js`,{waitUntil:'domcontentloaded',timeout:60000});
  const result=await page.evaluate(async()=>{
   const {loadFannModel}=await import('/fann-3d.js'),{GLTFLoader}=await import('/vendor/GLTFLoader.js');
   const model=await loadFannModel(new GLTFLoader(),'/fann-3d.glb',()=>false,async()=>{});
   async function probe(error,disposeDuringWait=false){let attempts=0,disposed=false;const loader={async loadAsync(){attempts++;throw error}};try{await loadFannModel(loader,'/unused',()=>disposed,async()=>{disposed=disposeDuringWait})}catch{}return attempts}
   return {clips:model.animations.map(a=>a.name),notFound:await probe(Object.assign(new Error('not found'),{response:{status:404}})),invalid:await probe(new TypeError('invalid model data')),cancelled:await probe(new TypeError('Failed to fetch'),true),unavailable:await probe(Object.assign(new Error('server error'),{response:{status:503}}))};
  });
  assert.equal(requests,2);assert.ok(result.clips.includes('Fann_Tech_Walk_InPlace'));
  assert.equal(result.notFound,1);assert.equal(result.invalid,1);assert.equal(result.cancelled,1);assert.equal(result.unavailable,2);
  console.log(JSON.stringify({requests,...result}));
 }finally{await browser.close();await new Promise(r=>server.close(r))}
});

test('workspace switches to the 3D character after one simulated model transfer interruption',{timeout:150000,skip:process.env.RUN_FANN_WEBGL!=='1'?'Requires a suitable WebGL test environment; the last software-rendered run timed out':false},async()=>{
 const server=createStudioServer({getSnapshot:()=>({version:1,status:'ok',observed_at:new Date().toISOString(),works:[]})});
 await listenBrowser(server);
 const browser=await chromium.launch({headless:true,args:['--enable-webgl','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
 try{
  const page=await browser.newPage({viewport:{width:1200,height:800}});let requests=0;
  await page.route('**/fann-3d.js',route=>route.fulfill({contentType:'text/javascript',body:fs.readFileSync(path.join(__dirname,'../design/fann-model-retry/fann-3d-candidate.js'))}));
  await page.route('**/*',route=>{const req=route.request(),path=new URL(req.url()).pathname;if(path==='/fann-3d.glb'){requests++;return requests===1?route.abort('connectionreset'):route.continue()}if(req.resourceType()==='image')return route.abort();return route.fallback()});
  await page.goto(`http://127.0.0.1:${server.address().port}/`,{waitUntil:'domcontentloaded',timeout:60000});
  await page.waitForFunction(()=>document.querySelector('.fann-mini')?.dataset.renderer==='3d',null,{timeout:90000});
  assert.equal(requests,2);assert.equal(await page.locator('.fann-mini.fann-3d-ready').count(),1);
 }finally{await browser.close();await new Promise(r=>server.close(r))}
});
