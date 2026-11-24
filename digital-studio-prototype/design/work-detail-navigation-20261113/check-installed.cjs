'use strict';
const {chromium}=require('playwright'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
(async()=>{const browser=await chromium.launch(),report={base:'http://127.0.0.1:18810/',errors:[]};try{
 const p=await browser.newPage({viewport:{width:1500,height:850}});p.on('pageerror',e=>report.errors.push(e.message));const ready=()=>p.waitForFunction(()=>document.querySelector('.app')?.dataset.sync==='ready',null,{timeout:45000});
 await p.goto(report.base,{waitUntil:'domcontentloaded'});await ready();await p.locator('.app').evaluate(n=>n.classList.add('paused'));await p.locator('.screen-hit[data-stage=analysis]').click();await ready();
 await p.locator('.zone-plaque[data-stage=analysis]').click();await ready();const more=p.getByRole('button',{name:'加载更多',exact:true});if(await more.isVisible())await more.click();
 const candidates=await p.locator('.focus-grid button.picture-item').evaluateAll(ns=>ns.map(n=>({id:n.dataset.workId,title:n.title})));assert.ok(candidates.length);const selected=candidates.at(-1);report.selected=selected;
 const card=p.locator('.focus-grid [data-work-id="'+selected.id+'"]');await card.scrollIntoViewIfNeeded();report.before={scroll:await p.locator('.focus-screen').evaluate(n=>n.scrollTop),loaded:await p.locator('.focus-grid .picture-item').count()};
 const opened=p.waitForResponse(r=>r.url()===report.base+'api/studio/live');await card.click();const snapshot=await(await opened).json();await ready();report.observed_at=snapshot.observed_at;
 const work=snapshot.works.find(w=>w.id===selected.id);assert.ok(work);assert.ok(work.analysis_links?.length>1);assert.equal(await p.locator('.analysis-destination').count(),work.analysis_links.length);
 report.destinations=await p.locator('.analysis-destination').evaluateAll(ns=>ns.map(n=>({platform:n.dataset.publicationTaskId,url:n.href})));for(const entry of report.destinations)assert.ok(work.analysis_links.some(l=>l.url===entry.url));
 await p.screenshot({path:path.join(__dirname,'actual-platform-destinations.png')});
 await p.getByRole('button',{name:'返回分析屏',exact:true}).click();await ready();report.after={scroll:await p.locator('.focus-screen').evaluate(n=>n.scrollTop),loaded:await p.locator('.focus-grid .picture-item').count(),focused:await p.evaluate(()=>document.activeElement?.dataset.workId)};
 assert.equal(report.after.loaded,report.before.loaded);assert.equal(report.after.focused,selected.id);assert.ok(Math.abs(report.after.scroll-report.before.scroll)<3);await p.screenshot({path:path.join(__dirname,'actual-returned-screen.png')});
 assert.equal(await(await p.request.get(report.base+'live-mode.js')).text(),fs.readFileSync(path.join(__dirname,'../../dist/live-mode.js'),'utf8'));assert.deepEqual(report.errors,[]);report.passed=true;console.log(JSON.stringify(report));
 }finally{report.completed_at=new Date().toISOString();fs.writeFileSync(path.join(__dirname,'installed-report.json'),JSON.stringify(report,null,2));await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
