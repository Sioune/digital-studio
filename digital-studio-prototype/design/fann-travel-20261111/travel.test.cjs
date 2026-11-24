'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const Travel=require('./fann-travel.js');
// Explicit test measurements, not a claim about the production GLB.
const geometry={widthPx:1450,bodyHeightPx:420,bodyWidthPx:148,strideBodyHeights:.86};
const controller=extra=>Travel.createController({geometry,...extra});
function finish(c){for(let i=0;i<2000&&c.snapshot().phase!=='idle';i++)c.step(16);return c.snapshot()}

test('short and long routes have distance-based durations with the same measured cruise gait',()=>{
 const near=controller(),far=controller();near.follow('publish');far.follow('analysis');const n=near.snapshot(),f=far.snapshot();assert.ok(f.remainingMs>n.remainingMs);assert.equal(f.profile.peak,n.profile.peak);assert.ok(f.remainingMs>2200);assert.ok(n.remainingMs<2200);assert.equal(f.profile.distance,.28*1450/420);
});
test('direction turns before translation and gait advances only with actual traveled distance',()=>{
 const c=controller();c.follow('publish');const initial=c.snapshot();c.step(initial.remainingMs?initial.profile.accelerate*10:1);assert.equal(c.snapshot().position,.5);assert.equal(c.snapshot().gaitCycles,0);while(c.snapshot().phase==='turn')c.step(16);assert.ok(Math.abs(c.snapshot().yaw-Math.PI/2)<1e-6);finish(c);assert.equal(c.snapshot().position,.64);assert.ok(Math.abs(c.snapshot().gaitDistanceBodyHeights-.14*1450/420)<1e-8);
});
test('manual focus wins while automatic updates are retained; release returns to the newest valid automatic target',()=>{
 const c=controller();c.setAuto('topics');c.follow('production');c.setAuto('analysis');assert.equal(c.snapshot().stage,'production');assert.equal(c.snapshot().manual,'production');c.release();assert.equal(c.snapshot().stage,'analysis');
});
test('pending refresh never resets travel and does not accept unverified automatic changes',()=>{
 const c=controller();c.setAuto('publish');c.step(700);const before=c.snapshot();c.setRefreshing(true);assert.equal(c.setAuto('topics').accepted,false);assert.equal(c.snapshot().stage,'publish');assert.equal(c.snapshot().position,before.position);c.step(200);assert.ok(c.snapshot().position>=before.position);c.follow('production');assert.equal(c.snapshot().stage,'production');c.setRefreshing(false);c.setAuto('analysis');c.release();assert.equal(c.snapshot().stage,'analysis');
});
test('pause reasons preserve the exact position yaw phase and remaining duration through a re-render',()=>{
 const c=controller();c.follow('analysis');c.step(900);c.pause('ambient');c.pause('conversation');const before=c.snapshot();c.step(30000);assert.deepEqual(c.rebuild(),before);c.resume('ambient');c.step(1000);assert.equal(c.snapshot().position,before.position);assert.equal(c.snapshot().remainingMs,before.remainingMs);c.resume('conversation');c.step(16);assert.ok(c.snapshot().position>before.position);assert.ok(c.snapshot().remainingMs<before.remainingMs);
});
test('retargeting keeps the measured current position and turns toward the new direction',()=>{
 const c=controller();c.follow('analysis');c.step(1000);const before=c.snapshot().position;c.follow('topics');assert.equal(c.snapshot().position,before);assert.equal(c.snapshot().direction,'left');assert.equal(c.snapshot().phase,'turn');const final=finish(c);assert.equal(final.position,.22);
});
test('the whole measured body remains within the workspace after targets outside the boundary and geometry changes',()=>{
 const c=controller({stations:{left:-1,right:2},workspace:{min:.1,max:.9}}),half=geometry.bodyWidthPx/(2*geometry.widthPx);for(const stage of ['left','right']){c.follow(stage);for(let i=0;i<1000&&c.snapshot().phase!=='idle';i++){const s=c.step(16);assert.ok(s.position-half>=.1-1e-8);assert.ok(s.position+half<=.9+1e-8)}assert.equal(c.snapshot().clamped,true)}
 c.setGeometry({...geometry,widthPx:600});const s=c.snapshot(),newHalf=geometry.bodyWidthPx/1200;assert.ok(s.position-newHalf>=.1-1e-8);assert.ok(s.position+newHalf<=.9+1e-8);
});
test('missing real body measurements wait rather than substituting the CSS host height; reduced motion places without walking',()=>{
 const c=Travel.createController();c.follow('publish');assert.equal(c.snapshot().phase,'waiting_geometry');assert.equal(c.snapshot().ready,false);c.setGeometry({widthPx:1450,hostHeightPx:480,strideBodyHeights:.86});assert.equal(c.snapshot().ready,false);const reduced=controller({reducedMotion:true});reduced.follow('analysis');assert.equal(reduced.snapshot().position,.78);assert.equal(reduced.snapshot().walkRequested,false);
});
test('panorama coordinates follow the same canonical progress and exact station anchors',()=>{
 for(const [x,mini]of [[.22,1190],[.36,1270],[.5,1357],[.64,1444],[.78,1524]])assert.equal(Travel.miniPosition(x),mini);assert.equal(Travel.miniPosition(.43),(1270+1357)/2);
});
