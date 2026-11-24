const {chromium}=require('playwright'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({headless:true});try{
  const page=await browser.newPage({viewport:{width:1600,height:1000}}),errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto('http://127.0.0.1:18810/',{waitUntil:'domcontentloaded'});await page.waitForFunction(()=>document.querySelector('.app')?.dataset.sync==='ready',null,{timeout:45000});
  await page.locator('.screen-hit[data-stage="production"]').click();await page.waitForFunction(()=>document.querySelector('.app')?.dataset.sync==='ready',null,{timeout:45000});
  const responsePromise=page.waitForResponse(r=>r.url().endsWith('/api/studio/live'));
  await page.locator('.zone-plaque[data-stage="production"]').click();const snapshot=await (await responsePromise).json();await page.waitForFunction(()=>document.querySelector('.app')?.dataset.sync==='ready',null,{timeout:45000});
  const member=(w,k)=>w.production_workspace?.sections?.includes(k),current=snapshot.production.filter(w=>member(w,'in_progress')),completed=snapshot.production.filter(w=>member(w,'completed')&&!member(w,'in_progress'));
  const selected=s=>page.locator('.focus-production-scope [data-production-scope="'+s+'"]');
  assert.match(await selected('current').innerText(),new RegExp('当前制作\\s*'+current.length));assert.equal(await selected('current').getAttribute('aria-pressed'),'true');
  async function settlePicture(){
   await page.waitForFunction(()=>document.querySelector('.app')?.dataset.sync==='ready',null,{timeout:45000});
   await page.waitForFunction(()=>[...document.querySelectorAll('.focus-grid img')].filter(img=>{const r=img.getBoundingClientRect();return r.bottom>0&&r.top<innerHeight}).every(img=>img.complete),null,{timeout:45000});
  }
  await settlePicture();await page.locator('.focus-header').hover({position:{x:5,y:5}});await page.waitForTimeout(350);await page.screenshot({path:path.join(__dirname,'actual-current-desktop.png')});await selected('completed').click();
  await settlePicture();await selected('completed').hover();await page.locator('.focus-screen').evaluate(e=>e.scrollTop=0);await page.waitForTimeout(350);
  assert.ok((await page.locator('.focus-header').boundingBox()).y>=0);await page.screenshot({path:path.join(__dirname,'actual-completed-desktop.png')});
  while(await page.locator('.focus-load').isVisible())await page.locator('.focus-load').click();
  const historyIds=await page.locator('.focus-grid .picture-item').evaluateAll(cards=>cards.map(c=>c.dataset.workId));assert.deepEqual([...historyIds].sort(),completed.map(w=>w.id).sort());
  const roomIds=await page.locator('.zone-items[data-stage="production"] .picture-item').evaluateAll(cards=>cards.map(c=>c.dataset.workId));assert.ok(roomIds.every(id=>current.some(w=>w.id===id)));

  const source=completed.find(w=>w.title.includes('Meta'))||completed[0];assert.ok(source);await selected('current').click();const search=page.getByRole('searchbox',{name:'查找当前工作屏作品'});await search.fill(source.title);const jump=page.locator('.focus-scope-jump');assert.equal(await jump.count(),1);await jump.click();
  const found=page.locator('.focus-grid [data-work-id="'+source.id+'"]');assert.equal(await found.count(),1);assert.equal(await found.getAttribute('href'),source.stage_urls.production);
  await settlePicture();await page.locator('.focus-header').hover({position:{x:5,y:5}});await page.waitForTimeout(350);await page.screenshot({path:path.join(__dirname,'actual-search-history.png')});
  await search.fill('');await page.setViewportSize({width:390,height:844});await page.mouse.move(0,0);await page.locator('.focus-screen').evaluate(e=>e.scrollTop=0);
  const overflow=await page.locator('.focus-screen').evaluate(e=>e.scrollWidth>e.clientWidth);assert.equal(overflow,false);await settlePicture();await selected('completed').hover();await page.waitForTimeout(350);await page.locator('.focus-screen').screenshot({path:path.join(__dirname,'actual-completed-mobile.png')});
  const served=await (await page.request.get('http://127.0.0.1:18810/live-mode.js')).text();assert.equal(served,fs.readFileSync(path.join(__dirname,'../../dist/live-mode.js'),'utf8'));assert.deepEqual(errors,[]);
  fs.writeFileSync(path.join(__dirname,'installed-report.json'),JSON.stringify({passed:true,observed_at:snapshot.production_observed_at,base:'http://127.0.0.1:18810/',counts:{current:current.length,completed:completed.length,all:snapshot.production.length},historyIds,roomIds,search:{title:source.title,id:source.id,url:source.stage_urls.production},mobile_overflow:overflow,errors},null,2));console.log(JSON.stringify({passed:true,current:current.length,completed:completed.length,all:snapshot.production.length}));
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
