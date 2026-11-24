'use strict';

const {test}=require('node:test');
const assert=require('node:assert/strict');
const {createController}=require('../dist/fann-motion-controller.js');

const frameSeconds=0.016;
const angleDifference=(left,right)=>Math.atan2(Math.sin(left-right),Math.cos(left-right));

function step(controller,input={}){
 return controller.step({dt:frameSeconds,...input});
}

function reachDeparture(controller,direction){
 for(let frame=0;frame<240;frame++){
  const view=step(controller,{departureDirection:direction});
  if(view.departureReady)return view;
 }
 assert.fail('Fann did not finish the requested departure turn');
}

function walk(controller,direction,frames=80){
 let view;
 for(let frame=0;frame<frames;frame++){
  view=step(controller,{walkRequested:true,direction,distanceHeights:0.009});
 }
 return view;
}

test('departure turns in place before reporting readiness and does not advance the walking clip',()=>{
 const controller=createController();
 const initial=controller.snapshot();
 const first=step(controller,{departureDirection:'right',walkRequested:true,distanceHeights:0.009});
 assert.equal(first.departureReady,false);
 assert.equal(first.mode,'turn');
 assert.ok(first.yaw<initial.yaw);
 assert.equal(first.walkTotal,initial.walkTotal);
 const ready=reachDeparture(controller,'right');
 assert.ok(Math.abs(angleDifference(ready.yaw,Math.PI/2))<0.025);
 assert.equal(ready.walkTotal,initial.walkTotal);
 assert.equal(ready.weights.walk,0);
 const moving=step(controller,{walkRequested:true,direction:'right',distanceHeights:0.009});
 assert.equal(moving.departureReady,false);
 assert.ok(moving.walkTotal>ready.walkTotal);
});

test('the first walk frames keep the route heading while CSS has not produced visible displacement',()=>{
 for(const direction of ['left','right']){
  const controller=createController();
  const ready=reachDeparture(controller,direction);
  const routeYaw=direction==='left'?-Math.PI/2:Math.PI/2;
  for(let frame=0;frame<8;frame++){
   const waiting=step(controller,{walkRequested:true,direction,distanceHeights:0});
   assert.equal(waiting.departureReady,false);
   assert.ok(Math.abs(angleDifference(waiting.yaw,routeYaw))<0.025);
   assert.equal(waiting.walkTotal,ready.walkTotal);
   assert.equal(waiting.weights.walk,0);
  }
  walk(controller,direction);
  let sawPlant=false;
  for(let frame=0;frame<100;frame++){
   const stopped=step(controller,{walkRequested:true,direction,distanceHeights:0});
   if(stopped.mode==='plant')sawPlant=true;
   assert.ok(Math.abs(angleDifference(stopped.yaw,routeYaw))<0.025);
  }
  assert.equal(sawPlant,true);
  assert.equal(controller.snapshot().stop,null);
  for(let frame=0;frame<80;frame++)step(controller);
  assert.ok(Math.abs(angleDifference(controller.snapshot().yaw,Math.PI))<0.025);
 }
});

test('a 180 degree reversal plants the feet before turning toward the opposite route',()=>{
 const controller=createController();
 reachDeparture(controller,'right');
 const moving=walk(controller,'right');
 assert.ok(moving.weights.walk>0.96);
 const first=step(controller,{departureDirection:'left'});
 assert.ok(first.stop);
 assert.equal(first.departureReady,false);
 assert.equal(first.yaw,moving.yaw);
 const ready=reachDeparture(controller,'left');
 assert.ok(Math.abs(angleDifference(ready.yaw,-Math.PI/2))<0.025);
 assert.equal(ready.stop,null);
 assert.ok(ready.weights.walk<0.015);
 const total=ready.walkTotal;
 for(let frame=0;frame<12;frame++){
  const held=step(controller,{departureDirection:'left'});
  assert.equal(held.departureReady,true);
  assert.equal(held.walkTotal,total);
 }
});

test('conversation takes priority and closing it turns back to the pending route before continuing',()=>{
 const controller=createController();
 reachDeparture(controller,'right');
 walk(controller,'right');
 for(let frame=0;frame<180;frame++){
  const talking=step(controller,{conversation:true,departureDirection:'left'});
  assert.equal(talking.departureReady,false);
 }
 const facingUser=controller.snapshot();
 assert.ok(Math.abs(angleDifference(facingUser.yaw,0))<0.025);
 const first=step(controller,{departureDirection:'left'});
 assert.equal(first.departureReady,false);
 assert.equal(first.walkTotal,facingUser.walkTotal);
 const ready=reachDeparture(controller,'left');
 assert.ok(Math.abs(angleDifference(ready.yaw,-Math.PI/2))<0.025);
 assert.equal(ready.walkTotal,facingUser.walkTotal);
 assert.ok(ready.weights.talk<0.015);
});

test('ambient pause freezes departure and reduced motion keeps its existing screen-facing pose',()=>{
 const controller=createController();
 step(controller,{departureDirection:'right'});
 const before=controller.snapshot();
 for(let frame=0;frame<100;frame++){
  const frozen=step(controller,{departureDirection:'right',ambientPaused:true});
  assert.equal(frozen.departureReady,false);
  assert.equal(frozen.yaw,before.yaw);
  assert.equal(frozen.walkTotal,before.walkTotal);
  assert.deepEqual(frozen.weights,before.weights);
  assert.equal(frozen.idleTime,before.idleTime);
 }
 assert.equal(reachDeparture(controller,'right').departureReady,true);
 const paused=step(controller,{departureDirection:'right',ambientPaused:true});
 assert.equal(paused.departureReady,false);
 const reduced=step(controller,{departureDirection:'left',reduced:true});
 assert.equal(reduced.departureReady,false);
 assert.equal(reduced.yaw,Math.PI);
 assert.deepEqual(reduced.weights,{idle:1,walk:0,talk:0});
 const reducedConversation=step(controller,{departureDirection:'left',reduced:true,conversation:true});
 assert.equal(reducedConversation.yaw,0);
 assert.equal(reducedConversation.departureReady,false);
});

test('departure preserves settle and plant before changing the body heading',()=>{
 const controller=createController();
 reachDeparture(controller,'left');
 const moving=walk(controller,'left',81);
 let sawSettle=false,sawPlant=false;
 for(let frame=0;frame<240;frame++){
  const view=step(controller,{departureDirection:'right'});
  if(view.mode==='settle')sawSettle=true;
  if(view.mode==='plant')sawPlant=true;
  if(view.stop){
   assert.equal(view.departureReady,false);
   assert.equal(view.yaw,moving.yaw);
  }
  if(view.departureReady)break;
 }
 assert.equal(sawSettle,true);
 assert.equal(sawPlant,true);
 assert.equal(controller.snapshot().departureReady,true);
});

test('departure transitions retain normalized finite animation weights and reject invalid directions',()=>{
 const controller=createController();
 const inputs=[
  {departureDirection:'right'},
  {walkRequested:true,direction:'right',distanceHeights:0.009},
  {departureDirection:'left'},
  {conversation:true,departureDirection:'left'},
  {departureDirection:'left'},
  {},
 ];
 for(const input of inputs){
  for(let frame=0;frame<120;frame++){
   const view=step(controller,input);
   const weights=Object.values(view.weights);
   assert.ok(weights.every(weight=>Number.isFinite(weight)&&weight>=0&&weight<=1));
   assert.ok(Math.abs(weights.reduce((sum,weight)=>sum+weight,0)-1)<1e-12);
   assert.ok(Number.isFinite(view.yaw));
  }
 }
 assert.equal(step(controller,{departureDirection:'back'}).departureReady,false);
 assert.equal(step(controller).departureReady,false);
});
