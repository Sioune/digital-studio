'use strict';
const {chromium}=require('playwright'),fs=require('node:fs/promises'),path=require('node:path');
const {createPreviewServer}=require('./preview-server.cjs');
function summarize(frames){
 const first=frames.findIndex(f=>f.mode==='settle');
 if(first<0)return {error:'settle not observed'};
 const samples=[];for(let i=first;i<frames.length&&['settle','plant'].includes(frames[i].mode);i++)samples.push(frames[i]);
 if(samples.length<2)return {error:'not enough stop frames',samples:samples.length};
 const base=samples[0],perFoot={};
 for(const side of ['Left','Right']){const points=samples.map(f=>f.feet[side]);perFoot[side]={max_x_px:Math.max(...points.map(p=>Math.abs(p.screenX-base.feet[side].screenX))),max_y_px:Math.max(...points.map(p=>Math.abs(p.screenY-base.feet[side].screenY))),first_world_y:points[0].worldY};}
 return {samples:samples.length,start_phase:base.phase,walk_phase_advance:samples.at(-1).total-base.total,perFoot};
}
(async()=>{const server=createPreviewServer();await new Promise(r=>server.listen(0,'127.0.0.1',r));const browser=await chromium.launch({headless:true,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
 try{const page=await browser.newPage({viewport:{width:1600,height:1000}}),errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto(`http://127.0.0.1:${server.address().port}/stopping`);await page.waitForFunction(()=>window.ready,{timeout:25000});
  const runs=[];
  for(const [position,stage] of [[22,'topics'],[78,'analysis'],[36,'production'],[64,'publish']]){
   await page.evaluate(()=>window.footFrames={baseline:[],candidate:[]});
   await page.evaluate(([p,s])=>window.preview.move(p,s),[position,stage]);
   await page.waitForFunction(()=>window.footState?.baseline.mode==='walk'&&window.footState?.candidate.mode==='walk',{timeout:10000});
   await page.waitForFunction(()=>document.querySelector('#baseline-room').dataset.motion==='idle'&&window.footState?.baseline.mode==='idle'&&window.footState?.candidate.mode==='idle',{timeout:10000});
   const frames=await page.evaluate(()=>window.footFrames),current=summarize(frames.baseline),ik=summarize(frames.candidate);
   const diff=Math.abs((current.start_phase??0)-(ik.start_phase??0));
   runs.push({stage,current,ik,phase_distance:Math.min(diff,1-diff),matched_phase:!current.error&&!ik.error&&Math.min(diff,1-diff)<0.03});
  }
  const output={measured_at:new Date().toISOString(),scope:'independent preview with current model and renderer; 2.2s equal CSS route duration, fixed tracked sole patches, stop settle and plant only; no ground-contact guarantee',interpretation:'Only matched_phase runs may be compared as paired evidence. Unmatched start phases make foot-displacement comparisons inconclusive.',runs,errors};
  await fs.writeFile(path.join(__dirname,'stopping-runtime-comparison.json'),JSON.stringify(output,null,2));console.log(JSON.stringify(output,null,2));
  if(errors.length||runs.some(r=>r.current.error||r.ik.error))process.exitCode=1;
 }finally{await browser.close();await new Promise(r=>server.close(r))}
})().catch(e=>{console.error(e.stack);process.exitCode=1});
