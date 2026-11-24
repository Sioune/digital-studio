'use strict';
const {chromium}=require('playwright');const assert=require('node:assert/strict');
(async()=>{const base='http://127.0.0.1:18810',browser=await chromium.launch({headless:true});try{
 const page=await browser.newPage({viewport:{width:1500,height:1000}});await page.goto(base);await page.locator('.screen-hit[data-stage="topics"]').click();await page.locator('.zone-plaque[data-stage="topics"]').click();
 await page.waitForFunction(()=>document.querySelector('.focus-screen[data-stage="topics"]')&&!document.querySelector('.studio-board')?.matches('[data-sync="refreshing"]'),null,{timeout:40000});
 const data=await (await page.request.get(base+'/api/studio/live')).json();assert.equal(data.topics_status,'ok');assert.equal(data.production_status,'ok');
 const matches=data.topics.flatMap(t=>(t.production_jobs||[]).map(j=>({t,j,p:data.production.find(w=>w.id===j.job_id)}))).filter(x=>x.p?.production_workspace?.sections?.includes('in_progress')&&x.p.production_workspace.progress?.preview?.state==='approved_pending');
 assert.ok(matches.length,'no current linked task with pending preview to verify');const {t,j,p}=matches[0];const search=page.locator('.focus-search');await search.fill(t.title);const card=page.locator('.focus-grid [data-work-id="'+t.id+'"]');await card.waitFor();assert.match(await card.getAttribute('aria-label'),/预览已通过，待接续/);assert.equal(await card.getAttribute('href'),p.stage_urls.production);assert.ok(p.id===j.job_id);console.log(JSON.stringify({checked:1,source_observed_at:data.production_observed_at}));
 }finally{await browser.close()}})().catch(e=>{console.error(e.message);process.exitCode=1});
