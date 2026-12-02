'use strict';
const enterPanorama=require('./helpers/enter-panorama.cjs');
const {test,before,after}=require('node:test'),assert=require('node:assert/strict'),{chromium}=require('playwright'),{createStudioServer}=require('../studio-server.cjs'),listen=require('./helpers/listen-browser.cjs');
let server,browser,base,data,reads;
function work(i){const at=new Date(Date.now()-i*1000).toISOString();return {id:'work-'+i,title:'Meta 导航测试 '+i,updated_at:at,stages:{production:{state:'done',active:false,updated_at:at},archive:{state:'done',active:false,updated_at:at},analysis:{state:'done',active:false,updated_at:at}},production_workspace:{section:'completed',sections:['completed'],label:'交付完成，待发布',updated_at:at}}}
function fixture(){const at=new Date().toISOString(),rows=Array.from({length:40},(_,i)=>work(i));return {version:1,status:'ok',observed_at:at,production_status:'ok',production_observed_at:at,production:rows,topics_status:'ok',topics_observed_at:at,topics:[],works:rows.map(w=>({...w}))}}
before(async()=>{server=createStudioServer({getSnapshot:()=>{reads++;return data}});await listen(server);base='http://127.0.0.1:'+server.address().port;browser=await chromium.launch()});
after(async()=>{await browser?.close();if(server)await new Promise(r=>server.close(r))});
async function ready(p){await p.waitForFunction(()=>document.querySelector('.app')?.dataset.sync==='ready');await enterPanorama(p)}
async function pageFor(t,stage='production'){data=fixture();reads=0;const p=await browser.newPage({viewport:{width:1350,height:750}});t.after(()=>p.close());await p.route('**/fann-3d.js',r=>r.abort());await p.goto(base);await ready(p);await p.locator('.app').evaluate(n=>n.classList.add('paused'));await p.locator('.screen-hit[data-stage='+stage+']').click();await ready(p);await p.locator('.zone-plaque[data-stage='+stage+']').click();await ready(p);return p}
async function openDeepCard(p,stage='production'){
 await p.getByRole('searchbox',{name:'查找当前工作屏作品'}).fill('Meta');await p.getByRole('button',{name:'加载更多',exact:true}).click();
 const card=p.locator('.focus-grid [data-work-id=work-30]');await card.scrollIntoViewIfNeeded();await p.evaluate(()=>document.addEventListener('click',()=>{window.returnScroll=document.querySelector('.focus-screen')?.scrollTop},{capture:true,once:true}));await card.click();await ready(p);assert.ok(await p.evaluate(()=>window.returnScroll)>0);return card;
}

test('opening a linkless work detail rereads its source instead of only displaying the prior screen snapshot',async t=>{
 const p=await pageFor(t),before=reads;data.production[0].title='本次打开后取得的新标题';await p.locator('.focus-grid [data-work-id=work-0]').click();await ready(p);assert.ok(reads>before);assert.match(await p.locator('.sb-detail').innerText(),/本次打开后取得的新标题/);
});
test('returning from detail restores the original graphical search, loaded records, scroll and focused work',async t=>{
 const p=await pageFor(t);await openDeepCard(p);const before=reads;await p.locator('.sb-back').click();await ready(p);assert.ok(reads>before);assert.equal(await p.getByRole('searchbox',{name:'查找当前工作屏作品'}).inputValue(),'Meta');assert.equal(await p.locator('.focus-grid [data-work-id]').count(),40);assert.equal(await p.evaluate(()=>document.activeElement?.dataset.workId),'work-30');assert.ok(await p.evaluate(()=>Math.abs(document.querySelector('.focus-screen').scrollTop-window.returnScroll)<3));
});
test('Escape returns through the same graphical context as the back button',async t=>{
 const p=await pageFor(t);await openDeepCard(p);await p.keyboard.press('Escape');await ready(p);assert.equal(await p.evaluate(()=>document.activeElement?.dataset.workId),'work-30');assert.ok(await p.evaluate(()=>Math.abs(document.querySelector('.focus-screen').scrollTop-window.returnScroll)<3));
});
test('a missing archive record cannot be replaced by the same identity from a different available source',async t=>{
 const p=await pageFor(t,'archive');await p.locator('.focus-grid [data-work-id=work-0]').click();await ready(p);data.works=data.works.filter(w=>w.id!=='work-0');await p.getByRole('button',{name:'刷新数据',exact:true}).evaluate(n=>n.click());await ready(p);assert.equal(await p.locator('.sb-detail').count(),0);assert.match(await p.locator('.sb-detail-missing').innerText(),/本次来源未返回/);assert.equal(await p.locator('.sb-back').count(),1);
});
test('multi-platform analysis returns to the same expanded graphical screen and original card',async t=>{
 const p=await pageFor(t,'analysis');for(const w of data.works)w.analysis_links=[{platform:'douyin',publication_task_id:w.id+'-d',url:'https://topicv.replit.app/data/legacy?video_id='+w.id+'-d'},{platform:'bilibili',publication_task_id:w.id+'-b',url:'https://topicv.replit.app/data/legacy?video_id='+w.id+'-b'}];await p.getByRole('button',{name:'刷新当前工作屏'}).click();await ready(p);await openDeepCard(p,'analysis');assert.equal(await p.locator('.analysis-destination').count(),2);await p.getByRole('button',{name:'返回分析屏',exact:true}).click();await ready(p);assert.equal(await p.evaluate(()=>document.activeElement?.dataset.workId),'work-30');assert.ok(await p.evaluate(()=>Math.abs(document.querySelector('.focus-screen').scrollTop-window.returnScroll)<3));
});

test('a platform chooser opened from a room monitor returns to the room instead of forcing an enlarged screen',async t=>{
 const p=await pageFor(t,'analysis');await p.getByRole('button',{name:'返回工作区',exact:true}).click();await ready(p);const w=data.works[0];w.analysis_links=[{platform:'douyin',publication_task_id:'room-d',url:'https://topicv.replit.app/data/legacy?video_id=room-d'},{platform:'bilibili',publication_task_id:'room-b',url:'https://topicv.replit.app/data/legacy?video_id=room-b'}];await p.getByRole('button',{name:'刷新数据',exact:true}).evaluate(n=>n.click());await ready(p);await p.locator('.zone-items[data-stage=analysis] [data-work-id=work-0]').click();await ready(p);await p.getByRole('button',{name:'返回工作区',exact:true}).click();await ready(p);assert.equal(await p.locator('.focus-screen').count(),0);assert.equal(await p.evaluate(()=>document.activeElement?.dataset.workId),'work-0');
});
