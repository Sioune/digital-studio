'use strict';
require('./helpers/auto-panorama.cjs');
const listenBrowser=require('./helpers/listen-browser.cjs');
const {test}=require('node:test'),assert=require('node:assert/strict');
const {chromium}=require('playwright');
const {createStudioServer}=require('../studio-server.cjs');

test('startup remains unknown until the live adapter loads, while explicit demo mode remains available',{timeout:150000},async()=>{
 const server=createStudioServer({getSnapshot:()=>({version:1,status:'ok',observed_at:new Date().toISOString(),works:[]})});
 await listenBrowser(server);
 const browser=await chromium.launch({headless:true});
 try{
  const page=await browser.newPage();let release;const gate=new Promise(r=>{release=r});
  await page.route('**/live-mode.js',async route=>{await gate;await route.continue()});
  await page.route('**/*',route=>{if(route.request().resourceType()==='image'||new URL(route.request().url()).pathname==='/fann-3d.js')return route.abort();return route.fallback()});
  const delayed=page.waitForRequest('**/live-mode.js',{timeout:60000});
  const navigation=page.goto(`http://127.0.0.1:${server.address().port}/`,{waitUntil:'domcontentloaded',timeout:90000});
  try{
   await delayed;
   await page.locator('#demo-summary').waitFor({state:'attached',timeout:60000});
   await page.waitForFunction(()=>document.querySelectorAll('.screen-art').length===5,null,{timeout:60000});
   assert.match(await page.locator('#demo-summary').textContent(),/正在连接/);
   assert.equal(await page.locator('#demo-work').isVisible(),false);
   const states=await page.locator('.screen-art').evaluateAll(nodes=>nodes.map(n=>n.dataset.state));assert.deepEqual(states,Array(5).fill('unknown'));
   const names=await page.locator('.screen-hit').evaluateAll(nodes=>nodes.map(n=>n.getAttribute('aria-label')));assert.ok(names.every(x=>x.includes('数据未知')));
   await page.locator('.screen-hit').first().dispatchEvent('click');assert.equal(await page.locator('#demo-detail').evaluate(e=>e.classList.contains('open')),false,'early click must not open a fictional demo');
  }finally{release()}
  await navigation;
  await page.waitForFunction(()=>document.querySelector('#demo-summary')?.textContent.includes('本次读取'),null,{timeout:60000});
  await page.locator('.screen-hit').first().dispatchEvent('click');await page.locator('.studio-board.open').waitFor({timeout:30000});await page.locator('#sb-close').click();
  await page.locator('#studio-mode').selectOption('demo');
  assert.match(await page.locator('#demo-summary').textContent(),/模拟演示/);
 }finally{await browser.close();await new Promise(r=>server.close(r))}
});
