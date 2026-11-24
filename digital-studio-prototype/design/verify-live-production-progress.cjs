'use strict';
// Read-only integration check for an already-running isolated preview.
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const base='http://127.0.0.1:18810';
(async()=>{
 const browser=await chromium.launch({headless:true});
 try{
  const page=await browser.newPage({viewport:{width:1500,height:1000}});
  await page.goto(base);await page.locator('.screen-hit[data-stage="production"]').click();
  await page.locator('.zone-plaque[data-stage="production"]').click();
  await page.waitForFunction(()=>document.querySelector('.focus-screen[data-stage="production"]')&&!document.querySelector('.studio-board')?.matches('[data-sync="refreshing"]'),null,{timeout:40000});
  const data=await (await page.request.get(base+'/api/studio/live')).json();
  assert.equal(data.production_status,'ok');
  const current=data.production.filter(w=>w.production_workspace?.sections?.includes('in_progress'));
  let checked=0,reviewMarkers=0,ownerIcons=0;for(const work of current){
   const label=work.production_workspace.label;if(!label)continue;
   const card=page.locator('.focus-grid [data-work-id="'+work.id+'"]');await card.waitFor();
   assert.ok((await card.getAttribute('aria-label')).includes(label),'card must show the source workbench label');
   const review=work.production_workspace.progress?.owner_review,video=work.stages?.production?.nodes?.find(n=>n.node==='video');if(review?.state==='awaiting_owner_review'){assert.equal(await card.locator('.picture-status.owner-review svg').count(),1);ownerIcons++}if(review?.state==='awaiting_owner_review'&&/成片|视频/.test(review.label||'')&&['not_started','unknown'].includes(video?.state)&&!work.cover_url){const marker=card.locator('[data-node="video"][data-workbench-review="true"]');assert.equal(await marker.count(),1);assert.equal(await marker.getAttribute('data-node-state'),video.state);reviewMarkers++}
   assert.equal(await card.getAttribute('href'),work.stage_urls.production);checked++;
  }
  assert.ok(checked>0,'no current task available to verify');
  process.stdout.write(JSON.stringify({current:current.length,matched_source_labels:checked,owner_icons:ownerIcons,review_markers:reviewMarkers,source_observed_at:data.production_observed_at})+'\n');
 }finally{await browser.close()}
})().catch(e=>{console.error(e.message);process.exitCode=1});
