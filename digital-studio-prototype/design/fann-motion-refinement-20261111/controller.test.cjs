'use strict';
const {test}=require('node:test');const assert=require('node:assert/strict');
const {createController}=require('./fann-motion-controller.js');
const advance=(c,seconds,input={})=>{let v;for(let i=0;i<Math.ceil(seconds*60);i++)v=c.step({dt:1/60,...input});return v;};

test('gait advances by measured CSS distance and resumes without resetting its phase',()=>{
 const c=createController();let v=advance(c,.5,{walkRequested:true,distanceHeights:.003,direction:'right'});assert.ok(v.walkTotal>0);const prior=v.walkTotal;
 advance(c,1);v=advance(c,.2,{walkRequested:true,distanceHeights:.002,direction:'right'});assert.ok(v.walkTotal>prior);assert.ok(v.weights.walk>0);
 const parked=v.walkTotal;v=advance(c,.3,{walkRequested:true,distanceHeights:0});assert.ok(v.walkTotal>=parked);assert.notEqual(v.mode,'walk');
});
test('stopping reaches a configured contact phase before idle turns towards screens',()=>{
 const c=createController({contactPhases:[.1,.6]});advance(c,.6,{walkRequested:true,distanceHeights:.004,direction:'right'});
 let sawPlant=false,plantYaw=null,v;for(let n=0;n<80;n++){v=c.step({dt:1/60});if(v.mode==='plant'){sawPlant=true;plantYaw=v.yaw;assert.ok(Math.min(Math.abs(v.walkPhase-.1),Math.abs(v.walkPhase-.6))<.00001)}}
 assert.ok(sawPlant);assert.ok(Math.abs(plantYaw-Math.PI/2)<.001);assert.equal(v.mode,'idle');assert.ok(Math.abs(v.yaw-Math.PI)<.001);assert.equal(v.weights.walk,0);
});
test('an open dialog produces a bounded greeting gesture then listens without permanent talk',()=>{
 const c=createController();let v=advance(c,5,{conversation:true});assert.equal(v.mode,'listen');assert.ok(v.weights.talk<.001);assert.ok(Math.abs(v.yaw)<.001);
 v=advance(c,1,{conversation:true,speechSerial:1,speechDuration:2});assert.equal(v.mode,'gesture');v=advance(c,4,{conversation:true,speechSerial:1});assert.equal(v.mode,'listen');assert.ok(v.weights.talk<.001);
});
test('ambient pause preserves phase, clip times and weights, while resume continues',()=>{
 const c=createController();const before=advance(c,.5,{walkRequested:true,distanceHeights:.003,direction:'left'}),paused=advance(c,1,{walkRequested:true,distanceHeights:.005,direction:'left',ambientPaused:true});
 assert.equal(paused.walkTotal,before.walkTotal);assert.equal(paused.idleTime,before.idleTime);assert.deepEqual(paused.weights,before.weights);
 const after=advance(c,.2,{walkRequested:true,distanceHeights:.003,direction:'left'});assert.ok(after.walkTotal>before.walkTotal);
});
test('clicking during pause can face the user without advancing body motion',()=>{
 const c=createController(),before=c.snapshot();const v=advance(c,1,{conversation:true,ambientPaused:true});assert.ok(Math.abs(v.yaw)<.03);assert.equal(v.idleTime,before.idleTime);assert.equal(v.talkTime,before.talkTime);
});
test('reduced motion snaps facing and keeps one still idle pose',()=>{
 const c=createController();const v=advance(c,1,{conversation:true,walkRequested:true,distanceHeights:.1,reduced:true,speechSerial:2});assert.equal(v.mode,'listen');assert.equal(v.yaw,0);assert.equal(v.walkTotal,0);assert.deepEqual(v.weights,{idle:1,walk:0,talk:0});
});
test('short interruptions and direction reversals keep monotonic phase and bounded normalized weights',()=>{
 const c=createController();let total=0;
 for(let n=0;n<240;n++){const v=c.step({dt:1/60,walkRequested:n%45<30,distanceHeights:n%45<30?.003:0,direction:n%60<30?'left':'right'});assert.ok(v.walkTotal>=total-.000001);total=v.walkTotal;assert.ok(Math.abs(Object.values(v.weights).reduce((a,b)=>a+b,0)-1)<.000001);for(const w of Object.values(v.weights))assert.ok(w>=0&&w<=1);}
});

test('stopping just after a landing marker does not add an unnecessary half-step',()=>{
 for(const phase of [.43,.4375,.44,.93,.9375,.94]){
  const c=createController();c.step({dt:.08,walkRequested:true,distanceHeights:phase*.71,direction:'right'});
  const stopped=c.step({dt:1/60});assert.equal(stopped.stop.advance,0);assert.ok(Math.abs(stopped.walkPhase-phase)<.000001);
 }
});
