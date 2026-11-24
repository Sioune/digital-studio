'use strict';
const {chromium}=require('playwright'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
(async()=>{const browser=await chromium.launch(),report={base:'http://127.0.0.1:18810/',errors:[]};try{
 const p=await browser.newPage({viewport:{width:1600,height:1050}});p.on('pageerror',e=>report.errors.push(e.message));
 const ready=()=>p.waitForFunction(()=>document.querySelector('.app')?.dataset.sync==='ready',null,{timeout:45000});
 await p.goto(report.base,{waitUntil:'domcontentloaded'});await ready();await p.locator('.app').evaluate(n=>n.classList.add('paused'));
 await p.locator('.screen-hit[data-stage=production]').click();await ready();
 const room=()=>p.locator('.zone-items[data-stage=production] [data-work-id]').evaluateAll(ns=>ns.map(n=>n.dataset.workId));
 const mini=()=>p.locator('#screen-production .mini-content [data-work-id]').evaluateAll(ns=>ns.map(n=>n.dataset.workId));
 report.first=await room();const monitor=p.locator('.zone-items[data-stage=production]').locator('..');await monitor.focus();await p.keyboard.press('ArrowDown');report.browsed=await room();assert.notDeepEqual(report.browsed,report.first);assert.deepEqual(await mini(),report.browsed);
 const fresh=p.waitForResponse(r=>r.url()===report.base+'api/studio/live');await p.evaluate(()=>window.dispatchEvent(new Event('focus')));const snapshot=await(await fresh).json();await ready();report.refreshed=await room();report.observed_at=snapshot.production_observed_at;assert.deepEqual(report.refreshed,report.browsed);assert.deepEqual(await mini(),report.refreshed);
 for(const id of report.refreshed)assert.ok(snapshot.production.some(w=>w.id===id));
 const card=p.locator('.zone-items[data-stage=production] [data-work-id]').first();await card.focus();report.focused=await card.getAttribute('data-work-id');await p.evaluate(()=>window.dispatchEvent(new Event('focus')));await ready();assert.equal(await p.evaluate(()=>document.activeElement?.dataset.workId),report.focused);
 assert.equal(await(await p.request.get(report.base+'live-mode.js')).text(),fs.readFileSync(path.join(__dirname,'../../dist/live-mode.js'),'utf8'));assert.deepEqual(report.errors,[]);
 await p.screenshot({path:path.join(__dirname,'actual-room-browse.png')});report.passed=true;
 console.log(JSON.stringify(report));
 }finally{report.completed_at=new Date().toISOString();fs.writeFileSync(path.join(__dirname,'installed-report.json'),JSON.stringify(report,null,2));await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
