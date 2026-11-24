'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs/promises');
const {chromium}=require('playwright');const {createPreviewServer}=require('./preview-server.cjs');

test('actual Three renderer follows CSS travel, plants before turning, pauses and listens after a reply',{timeout:60000},async t=>{
 const server=createPreviewServer();await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));t.after(()=>new Promise(resolve=>server.close(resolve)));
 const browser=await chromium.launch({headless:true,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width:1600,height:980},deviceScaleFactor:1});const errors=[];page.on('pageerror',error=>errors.push(error.message));
 await page.goto('http://127.0.0.1:'+server.address().port+'/');
 await page.waitForFunction(()=>window.previewState?.ready===true,{timeout:25000});assert.equal(await page.locator('.fann-3d-canvas').count(),2);
 await page.screenshot({path:path.join(__dirname,'runtime-idle-comparison.png')});
 await page.evaluate(()=>{window.fannTrace=[];window.preview.move(87,'analysis')});
 await page.waitForFunction(()=>['start','walk'].includes(window.fannState?.mode));
 await page.waitForTimeout(420);const moving=await page.evaluate(()=>({state:window.fannState,left:document.querySelector('#candidate-room').getBoundingClientRect().left}));assert.ok(moving.state.walkTotal>0);
 await page.screenshot({path:path.join(__dirname,'runtime-walking-comparison.png')});
 await page.evaluate(()=>window.preview.pause());await page.waitForTimeout(100);const paused=await page.evaluate(()=>({state:window.fannState,left:document.querySelector('#candidate-room').getBoundingClientRect().left}));await page.waitForTimeout(350);const held=await page.evaluate(()=>({state:window.fannState,left:document.querySelector('#candidate-room').getBoundingClientRect().left}));
 assert.equal(held.state.walkTotal,paused.state.walkTotal);assert.ok(Math.abs(held.left-paused.left)<.01);
 await page.evaluate(()=>window.preview.resume());await page.waitForFunction(before=>window.fannState.walkTotal>before,held.state.walkTotal);
 await page.waitForFunction(()=>document.querySelector('#candidate-room').dataset.motion==='idle');
 await page.waitForFunction(()=>window.fannState?.mode==='idle',{timeout:3000});const trace=await page.evaluate(()=>window.fannTrace);
 assert.ok(trace.some(x=>x.mode==='plant'));const planted=trace.find(x=>x.mode==='plant');assert.ok(Math.min(Math.abs(planted.phase-.4375),Math.abs(planted.phase-.9375))<.015);assert.ok(Math.abs(planted.yaw-Math.PI/2)<.001);
 const bounds=await page.evaluate(()=>{const room=document.querySelector('#candidate-room').getBoundingClientRect(),stage=document.querySelector('#candidate-board').getBoundingClientRect();return {left:room.left-stage.left,right:room.right-stage.left,width:stage.width}});assert.ok(bounds.left>=0&&bounds.right<=bounds.width);
 await page.locator('#candidate-room').click();await page.waitForFunction(()=>window.fannState?.mode==='gesture',{timeout:3000});assert.equal(await page.locator('.fann-chat').isVisible(),true);
 await page.waitForFunction(()=>window.fannState?.mode==='listen'&&window.fannState.weights.talk<.001,{timeout:5000});
 await page.screenshot({path:path.join(__dirname,'runtime-listening-comparison.png')});
 await page.locator('#answer').click();await page.waitForFunction(()=>window.fannState?.mode==='gesture');await page.waitForTimeout(550);await page.screenshot({path:path.join(__dirname,'runtime-answer-gesture-comparison.png')});await page.waitForFunction(()=>window.fannState?.mode==='listen'&&window.fannState.weights.talk<.001,{timeout:5000});
 await page.locator('#answer').click();await page.waitForFunction(()=>window.fannState?.mode==='gesture');await page.waitForFunction(()=>window.fannState?.mode==='listen'&&window.fannState.weights.talk<.001,{timeout:5000});
 // Capture the actual end-of-travel sequence at a common camera, then review
 // the same captured frame cropped around each actor, without rerendering it.
 await page.evaluate(()=>window.preview.setConversation(false));await page.waitForFunction(()=>window.fannState?.mode==='idle');
 await page.evaluate(()=>{window.captureFrames=[];window.captureTransition={start:performance.now(),targets:[{mode:'walk',at:1800},{mode:'settle',at:2000},{mode:'plant',at:2000},{mode:'turn',at:2000},{mode:'idle',at:2000}]};window.preview.move(13,'topics');});
 await page.waitForFunction(()=>window.captureFrames?.length===5,{timeout:8000});const sequence=await page.evaluate(()=>window.captureFrames);
 assert.ok(sequence.some(x=>['settle','plant','turn'].includes(x.mode)),'sequence must include the actual stopping transition');
 for(const [index,s]of sequence.entries()){
  s.files=[];for(const [side,image]of s.images.entries()){const file='runtime-sequence-'+String(index).padStart(2,'0')+'-'+(side?'candidate':'official')+'.png';await fs.writeFile(path.join(__dirname,file),Buffer.from(image.split(',')[1],'base64'));s.files.push(file);}delete s.images;
 }
 const reviewHtml='<!doctype html><meta charset="utf-8"><style>body{background:#0a2027;color:#dfede5;font:14px system-ui;margin:20px}h1{font-size:20px}.grid{display:flex;gap:10px}.frame{width:182px}.crop{width:180px;height:270px;background:#12373c}.crop img{display:block;width:180px;height:270px;object-fit:contain}small{display:block;color:#a9cbc2;margin:4px 0 12px}</style><h1>真实 CSS 行走结束时序 · 上：正式，下：候选</h1><p>在真实渲染帧内取样、同一机位和灯光；候选先接近落脚相位，再回待机并转向屏幕。脸与行走脚滑仍未解决。</p><div class="grid">'+sequence.map(s=>'<section class="frame"><b>t + '+s.elapsed+' ms</b><small>'+s.mode+' · 相位 '+s.phase.toFixed(3)+'</small>'+s.files.map(file=>'<div class="crop"><img src="'+file+'"></div>').join('')+'</section>').join('')+'</div>';
 await fs.writeFile(path.join(__dirname,'runtime-transition-review.html'),reviewHtml);
 await page.evaluate(()=>window.preview.pause());const review=await browser.newPage({viewport:{width:1400,height:720}});await review.setContent(reviewHtml.replaceAll('src="runtime-sequence-','src="http://127.0.0.1:'+server.address().port+'/candidate/runtime-sequence-'));await review.waitForFunction(()=>[...document.images].every(x=>x.complete));await review.screenshot({path:path.join(__dirname,'runtime-transition-review.png')});await review.close();
 assert.equal(errors.length,0,errors.join('\n'));
 await fs.writeFile(path.join(__dirname,'runtime-verification.json'),JSON.stringify({tested_at:new Date().toISOString(),actual_css_transition:'left 2.2s ease-in-out',view:'same orthographic camera and light settings in two panes',paused_phase_preserved:true,paused_css_position_preserved:true,planted_phase:planted.phase,planted_yaw:planted.yaw,stayed_in_room:true,click_query_dialog:true,idle_dialog_returns_to_listening:true,per_reply_gesture_returns_to_listening:true,rendered_canvases:2,page_errors:errors,trace:trace.filter((x,i)=>i%8===0),review_sequence:sequence},null,2));
});

test('actual reduced-motion renderer keeps still pose and faces the user',{timeout:40000},async t=>{
 const server=createPreviewServer();await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));t.after(()=>new Promise(resolve=>server.close(resolve)));
 const browser=await chromium.launch({headless:true,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});t.after(()=>browser.close());const page=await browser.newPage({viewport:{width:1600,height:980},reducedMotion:'reduce'});
 await page.goto('http://127.0.0.1:'+server.address().port+'/');await page.waitForFunction(()=>window.previewState?.ready===true,{timeout:25000});await page.evaluate(()=>window.preview.setConversation(true));await page.waitForFunction(()=>window.fannState?.mode==='listen'&&window.fannState.yaw===0);const state=await page.evaluate(()=>window.fannState);assert.deepEqual(state.weights,{idle:1,walk:0,talk:0});assert.equal(state.walkTotal,0);
});
