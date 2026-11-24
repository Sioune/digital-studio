'use strict';
const fs=require('node:fs/promises');
const path=require('node:path');
const {pathToFileURL}=require('node:url');
const {chromium}=require('playwright');
const root=path.resolve(__dirname,'../..');
(async()=>{
 const token=await require(path.join(root,'安全保存并启动.cjs')).load();
 const reader=require(path.join(root,'replit-read.cjs')).createReplitReader({token});
 const snapshot=await reader(),prefixes=['job_89f3884d','job_0329f3a1'],works=[];
 for(const prefix of prefixes){
  const source=(snapshot.production||[]).find(w=>w.id.startsWith(prefix));if(!source?.production_detail)throw Error('Current normalized source facts unavailable');
  const work={id:source.id,title:source.title,production_workspace:source.production_workspace,production_detail:source.production_detail,stage_urls:{production:source.stage_urls?.production}};
  if(!work.stage_urls.production)throw Error('Exact source task URL unavailable');
  const match=source.cover_url?.match(/^\/api\/studio\/cover\/([^/]+)\/cover_4x3\/([a-f0-9]{64})$/);if(!match)throw Error('Landscape source cover unavailable');
  const cover=await reader.getCover(match[1],'cover_4x3',match[2]);const name=prefix+'.webp';await fs.writeFile(path.join(__dirname,name),cover.body);work.proof_image='./'+name;works.push(work);
 }
 const data={observed_at:new Date().toISOString(),works};await fs.writeFile(path.join(__dirname,'normalized-source-snapshot.json'),JSON.stringify(data,null,2));await fs.writeFile(path.join(__dirname,'normalized-source-snapshot.js'),'window.PRODUCTION_PROOF_SOURCE='+JSON.stringify(data)+';\n');
 const browser=await chromium.launch({headless:true});
 try{const page=await browser.newPage({viewport:{width:1450,height:1000}});await page.goto(pathToFileURL(path.join(__dirname,'index.html')).href);await page.evaluate(data=>renderProof(data),data);await page.locator('.proof-card').last().waitFor();await page.locator('.proof-card').first().focus();await page.screenshot({path:path.join(__dirname,'actual-source-desktop.png')});await page.setViewportSize({width:390,height:844});await page.locator('.proof-card').first().blur();await page.screenshot({path:path.join(__dirname,'actual-source-mobile.png'),fullPage:true});
  const summaries=await page.locator('.proof-card').evaluateAll(cards=>cards.map(card=>({title:card.querySelector('.proof-title').textContent,badges:[...card.querySelectorAll('.production-detail-value')].map(n=>n.textContent)})));console.log(JSON.stringify({source_observed_at:snapshot.observed_at,production_total:snapshot.production?.length,summaries},null,2));
 }finally{await browser.close()}
})().catch(error=>{console.error(error.name+': '+(['Current normalized source facts unavailable','Exact source task URL unavailable','Landscape source cover unavailable'].includes(error.message)?error.message:'Source proof did not complete'));process.exitCode=1});
