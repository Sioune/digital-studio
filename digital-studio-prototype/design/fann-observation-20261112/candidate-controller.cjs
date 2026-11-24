(function(root,factory){
 if(typeof module==='object'&&module.exports)module.exports=factory();
 else root.FannMotionController=factory();
})(typeof globalThis!=='undefined'?globalThis:this,function(){
 'use strict';
 const clamp=(v,a,b)=>Math.min(b,Math.max(a,v));
 const modulo=x=>((x%1)+1)%1;
 const difference=(a,b)=>Math.atan2(Math.sin(a-b),Math.cos(a-b));
 function createController({strideHeights=.71,talkDuration=5,contactPhases=[14/32,30/32]}={}){
  const contacts=contactPhases.filter(Number.isFinite).map(modulo).sort((a,b)=>a-b);
  if(!contacts.length)contacts.push(0,.5);
  const state={mode:'idle',yaw:Math.PI,walkPhase:0,walkTotal:0,idleTime:0,talkTime:0,weights:{idle:1,walk:0,talk:0},speed:0,conversation:false,speechSerial:0,pendingSpeech:null,gestureRemaining:0,gestureDuration:0,stop:null,turnTarget:Math.PI,departureReady:false};
  function snapshot(){return {...state,weights:{...state.weights},pendingSpeech:state.pendingSpeech?{...state.pendingSpeech}:null,stop:state.stop?{...state.stop}:null,contactPhases:[...contacts]}}
  function blend(walk,talk,dt){
   const rate=1-Math.exp(-dt/.12);
   state.weights.walk+=(walk-state.weights.walk)*rate;
   state.weights.talk+=(talk-state.weights.talk)*rate;
   const sum=state.weights.walk+state.weights.talk;
   if(sum>1){state.weights.walk/=sum;state.weights.talk/=sum;}
   state.weights.idle=1-state.weights.walk-state.weights.talk;
  }
  function nextContact(){
   let advance=Infinity;
   for(const phase of contacts){const d=modulo(phase-state.walkPhase);if(Math.min(d,1-d)<.015)return 0;if(d<advance)advance=d;}
   return advance<.015?0:advance;
  }
  function step(input={}){
   const dt=clamp(Number.isFinite(input.dt)?input.dt:0,0,.08),conversation=input.conversation===true;
   const departureYaw=input.departureDirection==='left'?-Math.PI/2:input.departureDirection==='right'?Math.PI/2:null;
   const departing=departureYaw!==null&&!conversation;
   const routeRequested=input.walkRequested===true&&!conversation;
   const routeYaw=input.direction==='left'?-Math.PI/2:Math.PI/2;
   const restingYaw=conversation?0:departing?departureYaw:routeRequested?routeYaw:Math.PI;
   state.departureReady=false;
   const opened=conversation&&!state.conversation;
   state.conversation=conversation;
   if(Number.isFinite(input.speechSerial)&&input.speechSerial!==state.speechSerial){state.speechSerial=input.speechSerial;if(conversation)state.pendingSpeech={duration:clamp(input.speechDuration||2.2,1.2,3.2)};}
   if(opened&&!state.pendingSpeech)state.pendingSpeech={duration:1.6};
   if(!conversation){state.pendingSpeech=null;state.gestureRemaining=0;}
   if(input.reduced===true){
    state.mode=conversation?'listen':'idle';state.yaw=conversation?0:Math.PI;state.weights={idle:1,walk:0,talk:0};state.speed=0;state.stop=null;state.pendingSpeech=null;state.gestureRemaining=0;return snapshot();
   }
   if(input.ambientPaused===true){
    // A deliberate click can face the user while ambient animation is paused.
    if(conversation)state.yaw+=difference(0,state.yaw)*Math.min(1,dt*5);
    return snapshot();
   }
   state.idleTime+=dt;
   const distance=Number.isFinite(input.distanceHeights)?Math.abs(input.distanceHeights):0;
   const speed=dt>0?distance/dt:0;
   state.speed+=(speed-state.speed)*(1-Math.exp(-dt/.08));
   const moving=routeRequested&&!departing&&distance>0.000001&&speed>.004;
   let targetWalk=0,targetTalk=0,desired=restingYaw;
   if(moving){
    state.stop=null;state.gestureRemaining=0;state.walkTotal+=distance/strideHeights;state.walkPhase=modulo(state.walkTotal);
    state.mode=state.weights.walk<.96?'start':'walk';targetWalk=1;
    desired=input.direction==='left'?-Math.PI/2:Math.PI/2;state.turnTarget=desired;
   }else{
    if(!state.stop&&state.weights.walk>.03){const advance=nextContact();state.stop={kind:'settle',elapsed:0,duration:clamp(.16+advance*.35,.16,.30),from:state.walkTotal,advance,weight:state.weights.walk,facing:state.turnTarget};}
    if(state.stop){
     const stop=state.stop;stop.elapsed+=dt;desired=stop.facing;
     if(stop.kind==='settle'){
      const p=clamp(stop.elapsed/stop.duration,0,1);state.walkTotal=stop.from+stop.advance*(1-Math.pow(1-p,3));state.walkPhase=modulo(state.walkTotal);state.mode='settle';targetWalk=stop.weight;
      if(p>=1){stop.kind='plant';stop.elapsed=0;}
     }else{
      state.mode='plant';targetWalk=0;
      if(stop.elapsed>.34||state.weights.walk<.015){state.stop=null;state.weights.walk=0;state.mode=conversation?'listen':'idle';desired=restingYaw;}
     }
    }else if(conversation){
     if(state.pendingSpeech&&Math.abs(difference(0,state.yaw))<.25){state.gestureDuration=state.pendingSpeech.duration;state.gestureRemaining=state.gestureDuration;state.pendingSpeech=null;state.talkTime=0;}
     if(state.gestureRemaining>0){
      state.mode='gesture';targetTalk=1;state.talkTime=Math.min(talkDuration-.0001,state.talkTime+dt*talkDuration/state.gestureDuration);state.gestureRemaining=Math.max(0,state.gestureRemaining-dt);
     }else state.mode='listen';
    }else state.mode='idle';
   }
   blend(targetWalk,targetTalk,dt);
   const turn=difference(desired,state.yaw),maxTurn=dt*(moving?7:4.5);
   state.yaw+=clamp(turn,-maxTurn,maxTurn);
   if(!moving&&!state.stop&&Math.abs(turn)>.04&&state.mode!=='gesture')state.mode='turn';
   state.departureReady=departing&&!state.stop&&state.weights.walk<.015&&state.weights.talk<.015&&Math.abs(difference(departureYaw,state.yaw))<.025;
   state.headLead=clamp(difference(desired,state.yaw)*.15,-.12,.12);
   return snapshot();
  }
  return {step,snapshot};
 }
function createObservationMotion(){
 let time=0,headYaw=0,headPitch=0,spineRoll=0;
 const snapshot=()=>({headYaw,headPitch,spineRoll});
 return {step({dt=0,mode='idle',paused=false,reduced=false,walkWeight=0,talkWeight=0}={}){
  if(reduced){headYaw=headPitch=spineRoll=0;return snapshot();}
  if(paused)return snapshot();
  dt=Math.min(.08,Math.max(0,Number.isFinite(dt)?dt:0));time+=dt;
  const resting=mode==='idle'||mode==='listen';
  const weight=resting?Math.max(0,Math.min(1,1-walkWeight-talkWeight)):0;
  const rate=1-Math.exp(-dt/.35);
  const yaw=weight*(mode==='listen'?.045:.10)*Math.sin(time*.42);
  const pitch=weight*.022*Math.sin(time*.68+.4);
  const roll=weight*.014*Math.sin(time*1.05);
  headYaw+=(yaw-headYaw)*rate;headPitch+=(pitch-headPitch)*rate;spineRoll+=(roll-spineRoll)*rate;
  return snapshot();
 }};
}
 return {createController,createObservationMotion};
});
