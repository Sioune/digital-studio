'use strict';
const {chromium}=require('playwright');const {createPreviewServer}=require('./preview-server.cjs');
(async()=>{
 const server=createPreviewServer();await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));const browser=await chromium.launch({headless:true,args:['--use-angle=swiftshader','--enable-webgl','--ignore-gpu-blocklist']});
 try{const page=await browser.newPage({viewport:{width:1500,height:1100}});await page.goto('http://127.0.0.1:'+server.address().port+'/integration.html');await page.waitForFunction(()=>window.integrationReady===true);await page.evaluate(()=>DurationPreview.apply('analysis'));await page.waitForFunction(()=>DurationPreview.snapshot().frames.some(f=>f.mode==='walk'));
  const read=()=>page.evaluate(()=>({remaining:DurationPreview.snapshot().remainingMs,rect:DurationPreview.room.getBoundingClientRect().toJSON(),animations:DurationPreview.room.getAnimations().map(a=>({currentTime:a.currentTime,playState:a.playState,pending:a.pending})),mode:DurationPreview.snapshot().frames.at(-1)?.mode}));
  await page.evaluate(()=>DurationPreview.setPause(true));const before=await read();await page.waitForTimeout(350);const paused=await read();const rebuilt=await page.evaluate(()=>DurationPreview.rebuild());const after=await read();console.log(JSON.stringify({before,paused,rebuilt,after},null,2));
 }finally{await browser.close();await new Promise(resolve=>server.close(resolve))}
})().catch(error=>{console.error(error);process.exitCode=1});
