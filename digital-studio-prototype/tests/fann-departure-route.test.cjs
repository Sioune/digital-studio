'use strict';

// These are control-flow unit tests for the actual live-mode function block.
// FakeCSSAnimation supplies a deterministic currentTime/pause/play contract.
// It does not implement browser layout, easing, WebGL, or a browser acceptance test.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const timing=require('../dist/fann-travel-timing.js');

const source=fs.readFileSync(path.join(__dirname,'../dist/live-mode.js'),'utf8');
const start=source.indexOf('let fannWalkTimer=');
const end=source.indexOf('function fannCandidate(){',start);
assert.ok(start>=0&&end>start,'The formal Fann route function block must be present');
const routeSource=source.slice(start,end);

function createClock(){
 let nextTimer=0;
 const timers=new Map();
 return {
  now:0,
  timers,
  setTimeout(callback,delay){const id=++nextTimer;timers.set(id,{callback,at:this.now+delay});return id},
  clearTimeout(id){timers.delete(id)},
  advance(milliseconds,{runTimers=true}={}){
   this.now+=milliseconds;
   if(runTimers){
    for(const [id,timer]of [...timers]){
     if(timer.at<=this.now&&timers.delete(id))timer.callback();
    }
   }
  },
 };
}

class FakeCSSAnimation{
 constructor(clock,property,duration){
  this.clock=clock;
  this.transitionProperty=property;
  this.duration=duration;
  this.held=0;
  this.started=clock.now;
  this.playState='running';
  this.pending=false;
 }
 get currentTime(){return this.held+(this.playState==='running'?this.clock.now-this.started:0)}
 set currentTime(value){this.held=value;this.started=this.clock.now;this.pending=false}
 pause(){this.held=this.currentTime;this.started=this.clock.now;this.playState='paused';this.pending=true}
 play(){this.held=this.currentTime;this.started=this.clock.now;this.playState='running';this.pending=false}
}

function createActor(clock,property,initial){
 let target=initial;
 const actor={
  dataset:{motion:'idle',action:'idle'},
  isConnected:true,
  animation:null,
  parentElement:{getBoundingClientRect:()=>({left:0,width:1000})},
  getAnimations(){return this.animation?[this.animation]:[]},
  // Only the initial center measurement is needed. Layout interpolation is
  // deliberately outside these control-flow tests.
  getBoundingClientRect:()=>({left:450,width:100,height:300}),
 };
 actor.style={
  transitionDuration:'2000ms',
  setProperty(name,value){this[name]=value},
 };
 Object.defineProperty(actor.style,property,{
  get:()=>target,
  set(value){
   if(value===target)return;
   target=value;
   const duration=parseFloat(actor.style['--fann-room-duration']||actor.style.transitionDuration);
   actor.animation=new FakeCSSAnimation(clock,property,duration);
  },
 });
 return actor;
}

function harness({renderer='3d',duration=2000}={}){
 const clock=createClock();
 const room=createActor(clock,'left','50%');
 const mini=createActor(clock,'transform','translate(1324px,0px)');
 if(renderer){room.dataset.renderer=renderer;mini.dataset.renderer=renderer}
 let paused=false;
 let measured=0;
 const context=vm.createContext({
  fannRoom:room,
  fannMini:mini,
  board:{classList:{contains:()=>true}},
  ids:['topics','production','archive','publish','analysis'],
  fannPositions:[22,36,50,64,78],
  fannMiniPositions:[1190,1270,1357,1444,1524],
  fannStage:'archive',
  fannLastMove:0,
  fannPaused:()=>paused,
  performance:{now:()=>clock.now},
  Date:{now:()=>clock.now},
  window:{matchMedia:()=>({matches:false})},
  setTimeout:(callback,delay)=>clock.setTimeout(callback,delay),
  clearTimeout:id=>clock.clearTimeout(id),
  Image:class{decode(){return Promise.resolve()}},
  StudioFannTravelTiming:{
   ...timing,
   measure({targetPercent}){measured++;return {durationMs:duration,direction:targetPercent<50?'left':'right'}},
  },
 });
 vm.runInContext(routeSource,context,{filename:'live-mode.js#formal-fann-route'});
 return {
  clock,room,mini,
  setPaused(value){paused=value},
  loseRenderer(){delete room.dataset.renderer;delete mini.dataset.renderer;context.fannRendererUnavailable()},
  attachRenderer(){room.dataset.renderer='3d';mini.dataset.renderer='3d'},
  call(name,...args){return context[name](...args)},
  state(){return vm.runInContext('({remaining:fannWalkRemaining,timer:fannWalkTimer,pending:fannDeparturePending,rendererSeen:fannRendererSeen,stage:fannStage})',context)},
  measureCount:()=>measured,
 };
}

function beginWalk(h){
 h.call('fannApply','publish');
 h.call('fannFrame',{departureReady:true});
 assert.equal(h.room.dataset.motion,'walk');
}

test('the formal route holds both position transitions without a walk timer until the renderer reports departure readiness',()=>{
 const h=harness();
 h.call('fannApply','publish');
 assert.equal(h.room.dataset.motion,'turn');
 assert.equal(h.mini.dataset.motion,'turn');
 assert.equal(h.state().pending,true);
 assert.equal(h.state().timer,null);
 assert.equal(h.clock.timers.size,0);
 h.clock.advance(500);
 h.call('fannFrame',{departureReady:false});
 for(const actor of [h.room,h.mini]){
  assert.equal(actor.animation.currentTime,0);
  assert.equal(actor.animation.playState,'paused');
  assert.equal(actor.animation.pending,false);
 }
 assert.equal(h.state().remaining,2000);
 h.call('fannFrame',{departureReady:true});
 assert.equal(h.state().pending,false);
 assert.equal(h.room.dataset.motion,'walk');
 assert.equal(h.clock.timers.size,1);
 assert.equal(h.room.animation.playState,'running');
 assert.equal(h.mini.animation.playState,'running');
});

test('a paused or conversational route preserves its CSS time through resume and repeated same-stage updates',()=>{
 // The extracted route block receives the common fannPaused() result. This
 // test simulates both reasons, without claiming to exercise the dialog UI.
 for(const reason of ['ambient pause','conversation']){
  const h=harness();
  beginWalk(h);
  h.clock.advance(600);
  h.setPaused(true);
  h.call('fannPauseMotion');
  assert.equal(h.state().remaining,1400,reason);
  h.clock.advance(1000);
  h.setPaused(false);
  h.call('fannResumeMotion');
  assert.equal(h.room.dataset.motion,'turn',reason);
  assert.equal(h.state().timer,null,reason);
  for(let second=0;second<3;second++){
   h.call('fannApply','publish');
   h.clock.advance(1000);
   assert.equal(h.room.animation.currentTime,600,reason);
   assert.equal(h.mini.animation.currentTime,600,reason);
   assert.equal(h.state().remaining,1400,reason);
  }
  assert.equal(h.measureCount(),1,reason);
  h.call('fannFrame',{departureReady:true});
  h.clock.advance(1400);
  assert.equal(h.room.dataset.motion,'idle',reason);
  assert.equal(h.clock.timers.size,0,reason);
 }
});

test('same-stage updates during a new departure do not consume its route or start its timer',()=>{
 const h=harness();
 h.call('fannApply','production');
 const roomAnimation=h.room.animation;
 const miniAnimation=h.mini.animation;
 for(let second=0;second<3;second++){
  h.clock.advance(1000);
  h.call('fannApply','production');
  assert.equal(h.room.animation,roomAnimation);
  assert.equal(h.mini.animation,miniAnimation);
  assert.equal(roomAnimation.currentTime,0);
  assert.equal(miniAnimation.currentTime,0);
  assert.equal(h.state().remaining,2000);
  assert.equal(h.state().timer,null);
 }
 assert.equal(h.measureCount(),1);
});

test('late 3D takeover holds the existing 2D route at its current CSS time before turning',()=>{
 const h=harness({renderer:null});
 h.call('fannApply','publish');
 h.clock.advance(450);
 assert.equal(h.room.animation.currentTime,450);
 h.attachRenderer();
 h.call('fannFrame',{departureReady:false});
 assert.equal(h.state().rendererSeen,true);
 assert.equal(h.state().remaining,1550);
 assert.equal(h.state().timer,null);
 assert.equal(h.room.dataset.motion,'turn');
 assert.equal(h.room.animation.currentTime,450);
 assert.equal(h.mini.animation.currentTime,450);
 h.clock.advance(700);
 h.call('fannApply','publish');
 assert.equal(h.room.animation.currentTime,450);
 h.call('fannFrame',{departureReady:true});
 assert.equal(h.clock.timers.size,1);
 assert.equal(h.state().remaining,1550);
 h.clock.advance(1550);
 assert.equal(h.room.dataset.motion,'idle');
});

test('3D fallback starts 2D immediately when active and waits for resume when paused',()=>{
 const active=harness();
 active.call('fannApply','publish');
 active.loseRenderer();
 assert.equal(active.state().pending,false);
 assert.equal(active.room.dataset.motion,'walk');
 assert.equal(active.clock.timers.size,1);
 assert.equal(active.room.animation.playState,'running');

 const paused=harness();
 paused.call('fannApply','publish');
 paused.setPaused(true);
 paused.call('fannPauseMotion');
 paused.loseRenderer();
 paused.clock.advance(700);
 assert.equal(paused.clock.timers.size,0);
 assert.equal(paused.room.animation.currentTime,0);
 paused.setPaused(false);
 paused.call('fannResumeMotion');
 assert.equal(paused.room.dataset.motion,'walk');
 assert.equal(paused.state().pending,false);
 assert.equal(paused.clock.timers.size,1);
});

test('a late 3D takeover while paused remains held and prepares its direction only after resume',()=>{
 const h=harness({renderer:null});
 h.call('fannApply','publish');
 h.clock.advance(500);
 h.setPaused(true);
 h.call('fannPauseMotion');
 h.attachRenderer();
 h.call('fannFrame',{departureReady:false});
 h.clock.advance(800);
 assert.equal(h.room.animation.currentTime,500);
 assert.equal(h.state().remaining,1500);
 assert.equal(h.clock.timers.size,0);
 h.setPaused(false);
 h.call('fannResumeMotion');
 assert.equal(h.room.dataset.motion,'turn');
 assert.equal(h.room.animation.currentTime,500);
 assert.equal(h.clock.timers.size,0);
 h.call('fannFrame',{departureReady:true});
 assert.equal(h.room.dataset.motion,'walk');
 assert.equal(h.clock.timers.size,1);
});

test('an expired route paused before its timer callback settles to idle on resume',()=>{
 const h=harness({renderer:null});
 h.call('fannApply','publish');
 // Simulate an overdue callback queued behind a busy main thread.
 h.clock.advance(2500,{runTimers:false});
 h.setPaused(true);
 h.call('fannPauseMotion');
 assert.equal(h.state().remaining,0);
 assert.equal(h.clock.timers.size,0);
 h.setPaused(false);
 h.call('fannResumeMotion');
 assert.equal(h.room.dataset.motion,'idle');
 assert.equal(h.mini.dataset.motion,'idle');
 assert.equal(h.state().pending,false);
 assert.equal(h.state().timer,null);

 const zero=harness({duration:0});
 zero.call('fannApply','publish');
 assert.equal(zero.room.dataset.motion,'idle');
 assert.equal(zero.clock.timers.size,0);
});

test('the real hold helper can start a rebuilt room transition at zero while retaining the panorama transition time',()=>{
 const h=harness();
 beginWalk(h);
 h.clock.advance(600);
 h.call('fannPauseMotion');
 const originalMini=h.mini.animation;
 h.room.animation=new FakeCSSAnimation(h.clock,'left',1400);
 h.clock.advance(30);
 timing.holdPositionTransitions([h.room],{atStart:true});
 timing.holdPositionTransitions([h.mini]);
 assert.equal(h.room.animation.currentTime,0);
 assert.equal(h.room.animation.playState,'paused');
 assert.equal(h.mini.animation,originalMini);
 assert.equal(h.mini.animation.currentTime,600);
 assert.equal(h.mini.animation.playState,'paused');
});
