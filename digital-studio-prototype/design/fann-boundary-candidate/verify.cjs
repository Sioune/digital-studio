'use strict';
const fs = require('node:fs');
const assert = require('node:assert/strict');
const {chromium} = require('playwright');
const {createStudioServer} = require('../../studio-server.cjs');

(async () => {
  const server = createStudioServer({getSnapshot:()=>{throw Error('unused')}});
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const browser = await chromium.launch({headless:true,args:['--enable-webgl','--use-gl=angle','--use-angle=swiftshader']});
  try {
    for (const mode of ['slow-success','unavailable']) {
      const page = await browser.newPage({viewport:{width:1500,height:1000}});
      await page.addInitScript(() => {
        window.__fannBounds = [];
        const sample = () => {
          const actor=document.querySelector('.fann-mini');
          const svg=document.querySelector('.scene-overlay');
          if (actor && svg) {
            // The sprite image inside the nested SVG extends beyond its
            // clipped viewport; measure the actual visible host instead.
            const visible = actor.querySelector('foreignObject') ||
              (getComputedStyle(actor.querySelector('.mini-idle')).display !== 'none'
                ? actor.querySelector('.mini-idle') : actor.querySelector('.mini-walk'));
            const a=visible.getBoundingClientRect(), s=svg.getBoundingClientRect();
            if (s.width && a.width) window.__fannBounds.push({
              left:(a.left-s.left)/s.width*1672, right:(a.right-s.left)/s.width*1672,
              top:(a.top-s.top)/s.height*941, bottom:(a.bottom-s.top)/s.height*941,
              stage:actor.dataset.stage || 'initial'
            });
          }
          requestAnimationFrame(sample);
        };
        requestAnimationFrame(sample);
      });
      if (!process.argv.includes('--old')) await page.route('**/live-mode.js',r=>r.fulfill({contentType:'text/javascript',body:fs.readFileSync(__dirname+'/live-mode.js','utf8')}));
      await page.route('**/api/studio/live', async route=>{
        await new Promise(resolve=>setTimeout(resolve,1800));
        if(mode==='unavailable') return route.fulfill({status:503,contentType:'application/json',body:'{}'});
        const now=new Date().toISOString();
        const stages=Object.fromEntries(['topics','production','archive','publish','analysis'].map(k=>[k,{state:k==='publish'?'blocked':'unknown',active:k==='publish',updated_at:now}]));
        return route.fulfill({contentType:'application/json',body:JSON.stringify({version:1,status:'ok',observed_at:now,works:[{id:'a',title:'test',updated_at:now,stages,publish:{updated_at:now,target_platforms:[],platforms:[]},analysis:{updated_at:now,status:'unknown',records:[]}}]})});
      });
      await page.goto('http://127.0.0.1:'+server.address().port);
      await page.waitForTimeout(4200);
      const samples=await page.evaluate(()=>window.__fannBounds);
      assert.ok(samples.length > 20,'expected samples from rendered frames');
      const outside=samples.filter(s=>s.left<1100 || s.right>1610 || s.top<495 || s.bottom>810);
      console.log(JSON.stringify({mode, frames:samples.length, outside:outside.length,first:samples[0],firstOutside:outside[0],last:samples.at(-1),worstLeft:Math.min(...samples.map(s=>s.left))}));
      assert.equal(outside.length,0,'Fann must remain inside the bottom-right zone during startup and data update');
      await page.close();
    }
  } finally { await browser.close(); await new Promise(resolve=>server.close(resolve)); }
})().catch(e=>{console.error(e);process.exitCode=1});
