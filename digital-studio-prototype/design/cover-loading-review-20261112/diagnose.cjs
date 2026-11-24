'use strict';
const {chromium}=require('playwright'),fs=require('node:fs'),path=require('node:path');
(async()=>{
 const browser=await chromium.launch({headless:true,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
 const events=[],pending=new Map(),start=Date.now(),phase=process.argv[2]||'before',seconds=Number(process.argv[3])||24;
 try{
  const page=await browser.newPage({viewport:{width:1500,height:1000}});
  page.on('request',r=>{if(r.url().includes('/api/studio/cover/'))pending.set(r,Date.now())});
  page.on('requestfinished',async r=>{if(!pending.has(r))return;const response=await r.response();events.push({path:new URL(r.url()).pathname,ms:Date.now()-pending.get(r),status:response.status(),cache:response.headers()['cache-control']});pending.delete(r)});
  page.on('requestfailed',r=>{if(!pending.has(r))return;events.push({path:new URL(r.url()).pathname,ms:Date.now()-pending.get(r),failed:r.failure()?.errorText});pending.delete(r)});
  await page.goto('http://127.0.0.1:18810/',{waitUntil:'domcontentloaded'});await page.locator('.screen-hit[data-stage="production"]').click();
  await page.waitForFunction(()=>document.querySelector('.app')?.dataset.sync==='ready');
  const samples=[];
  for(let i=0;i<seconds*2;i++){
   samples.push({ms:Date.now()-start,pending:pending.size,...await page.evaluate(()=>({cards:[...document.querySelectorAll('.zone-items .picture-item')].map(e=>{const img=e.querySelector('img');return {id:e.dataset.workId,stage:e.closest('.zone-items').dataset.stage,image:!!img,ready:!!img?.naturalWidth,complete:img?.complete,src:img?.getAttribute('src'),fallback:!!e.querySelector('.picture-empty,.production-source-art')};})}))});
   await page.waitForTimeout(500);
  }
  await page.screenshot({path:path.join(__dirname,phase+'.png')});
  const report={observedAt:new Date().toISOString(),events,samples};fs.writeFileSync(path.join(__dirname,phase+'.json'),JSON.stringify(report,null,2));
  console.log(JSON.stringify({phase,requests:events.length,failures:events.filter(e=>e.failed||e.status!==200),slow:events.filter(e=>e.ms>1000).map(e=>({ms:e.ms,status:e.status})),samples:samples.length,blankSamples:samples.filter(s=>s.cards.some(c=>c.image&&!c.ready)).map(s=>({ms:s.ms,pending:s.pending,blank:s.cards.filter(c=>c.image&&!c.ready).length})),readyAtEnd:samples.at(-1).cards.filter(c=>c.ready).length}));
 }finally{await browser.close()}
})().catch(e=>{console.error(e.stack);process.exitCode=1});
