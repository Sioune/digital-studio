'use strict';
const { chromium } = require('playwright');
const { createStudioServer } = require('../../studio-server.cjs');
const fs = require('node:fs');
const assert = require('node:assert/strict');
(async()=>{
  const now=new Date().toISOString();
  const server=createStudioServer({getSnapshot:()=>({version:1,status:'ok',observed_at:now,works:[]})});
  await new Promise(r=>server.listen(0,'127.0.0.1',r));
  const browser=await chromium.launch({headless:true,args:['--enable-webgl','--use-gl=angle','--use-angle=swiftshader']});
  try {
    const source=fs.readFileSync('dist/fann-3d.js','utf8').replace("const nextName = talking && talk ? 'talk' : moving ? 'walk' : 'idle';", "const nextName = talking && talk ? 'talk' : moving ? 'walk' : 'idle'; room.dataset.testAction=nextName; room.dataset.testTime=String(talkAction.time);");
    for(const reduced of [false,true]){
      const page=await browser.newPage({viewport:{width:1500,height:1000},reducedMotion:reduced?'reduce':'no-preference'});
      await page.route('**/fann-3d.js',r=>r.fulfill({contentType:'text/javascript',body:source}));
      await page.goto('http://127.0.0.1:'+server.address().port);
      await page.waitForFunction(()=>document.querySelector('.fann-mini')?.dataset.renderer==='3d');
      await page.getByRole('button',{name:'进入怎么用好 AI 工作区'}).first().click();
      await page.locator('.fann-room').click();
      await page.waitForFunction(()=>document.querySelector('.fann-room')?.dataset.testAction==='talk');
      const actor=page.locator('.fann-room');
      const before=Number(await actor.getAttribute('data-test-time'));
      await page.waitForTimeout(700);
      const after=Number(await actor.getAttribute('data-test-time'));
      assert.ok(reduced ? Math.abs(after-before)<0.001 : after-before>0.1,`talk animation timing: ${before} -> ${after}`);
      await page.getByRole('button',{name:'关闭 Fann 对话'}).click();
      await page.waitForFunction(()=>document.querySelector('.fann-room')?.dataset.testAction==='idle');
      console.log(JSON.stringify({reduced,talkStarted:before,talkAfter:after,closed:'idle'}));
      await page.close();
    }
  } finally { await browser.close();await new Promise(r=>server.close(r)); }
})().catch(e=>{console.error(e);process.exitCode=1});
