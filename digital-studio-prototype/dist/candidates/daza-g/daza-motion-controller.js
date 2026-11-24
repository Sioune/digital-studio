(function(root,factory){
 if(typeof module==='object'&&module.exports)module.exports=factory();
 else root.DazaMotionController=factory();
})(typeof globalThis!=='undefined'?globalThis:this,function(){
 'use strict';
 const clamp=(v,a,b)=>Math.min(b,Math.max(a,v));
 const modulo=x=>((x%1)+1)%1;
 const difference=(a,b)=>Math.atan2(Math.sin(a-b),Math.cos(a-b));
 // Clip names on daza-g. There is no Talk / Fann_Talk track. The baked Turn
 // clip yaws the root and must not be stacked on procedural actor.rotation.y.
 function mapClips(names){
  const set=new Set(names||[]);
  return {
   idle:set.has('Idle')?'Idle':null,
   walk:set.has('Walk')?'Walk':null,
   greet:set.has('Greet')?'Greet':null,
   talk:null,
   turn:null,
   missingTalk:!set.has('Talk')&&!set.has('Fann_Talk'),
   usesSkeletalTurn:false,
  };
 }
 function resolveBones(names){
  const list=[...(names||[])];
  const head=list.find(name=>name==='Head')||list.find(name=>/Head$/.test(name))||null;
  const spine=list.find(name=>name==='spine_02')||list.find(name=>/Spine2$/.test(name))||null;
  return {head,spine};
 }
 function createController({strideHeights=.67,greetDuration=2.5833332538604736,contactPhases=[0.2109375,0.5078125]}={}){
  const contacts=contactPhases.filter(Number.isFinite).map(modulo).sort((a,b)=>a-b);
  if(!contacts.length)contacts.push(0,.5);
  const state={mode:'idle',yaw:Math.PI,walkPhase:0,walkTotal:0,idleTime:0,greetTime:0,weights:{idle:1,walk:0,greet:0},speed:0,conversation:false,speechSerial:0,greetSerial:0,jaw:0,jawRemaining:0,gestureRemaining:0,gestureDuration:0,stop:null,turnTarget:Math.PI,departureReady:false,greeting:false};
  function snapshot(){
   state.yaw=Math.atan2(Math.sin(state.yaw),Math.cos(state.yaw));
   return {...state,weights:{...state.weights},stop:state.stop?{...state.stop}:null,contactPhases:[...contacts]};
  }
  function blend(walk,greet,dt){
   const rate=1-Math.exp(-dt/.12);
   state.weights.walk+=(walk-state.weights.walk)*rate;
   state.weights.greet+=(greet-state.weights.greet)*rate;
   const sum=state.weights.walk+state.weights.greet;
   if(sum>1){state.weights.walk/=sum;state.weights.greet/=sum;}
   state.weights.idle=1-state.weights.walk-state.weights.greet;
  }
  function nextContact(){
   let advance=Infinity;
   for(const phase of contacts){const d=modulo(phase-state.walkPhase);if(Math.min(d,1-d)<.015)return 0;if(d<advance)advance=d;}
   return advance<.015?0:advance;
  }
  function startGreet(){
   state.greeting=true;state.gestureDuration=Math.max(.8,greetDuration);state.gestureRemaining=state.gestureDuration;state.greetTime=0;
  }
  function step(input={}){
   const dt=clamp(Number.isFinite(input.dt)?input.dt:0,0,.08),conversation=input.conversation===true;
   const departureYaw=input.departureDirection==='left'?-Math.PI/2:input.departureDirection==='right'?Math.PI/2:null;
   const departing=departureYaw!==null&&!conversation;
   const routeRequested=input.walkRequested===true&&!conversation;
   const routeYaw=input.direction==='left'?-Math.PI/2:Math.PI/2;
   const faceUser=conversation||input.faceUser===true||state.greeting;
   const restingYaw=faceUser?0:departing?departureYaw:routeRequested?routeYaw:Math.PI;
   state.departureReady=false;
   const opened=conversation&&!state.conversation;
   state.conversation=conversation;
   if(Number.isFinite(input.greetSerial)&&input.greetSerial!==state.greetSerial){state.greetSerial=input.greetSerial;if(!routeRequested)startGreet();}
   if(Number.isFinite(input.speechSerial)&&input.speechSerial!==state.speechSerial){state.speechSerial=input.speechSerial;if(conversation)state.jawRemaining=clamp(input.speechDuration||1.6,0.8,3.2);}
   if(opened)startGreet();
   if(!conversation&&!state.greeting)state.jawRemaining=input.mouthPreview===true?state.jawRemaining:0;
   if(input.reduced===true){
    state.mode=conversation?'listen':'idle';state.yaw=conversation||input.faceUser===true?0:Math.PI;state.weights={idle:1,walk:0,greet:0};state.speed=0;state.stop=null;state.jaw=0;state.jawRemaining=0;state.greeting=false;state.gestureRemaining=0;return snapshot();
   }
   if(input.ambientPaused===true){
    if(conversation||input.faceUser===true)state.yaw+=difference(0,state.yaw)*Math.min(1,dt*5);
    return snapshot();
   }
   state.idleTime+=dt;
   const distance=Number.isFinite(input.distanceHeights)?Math.abs(input.distanceHeights):0;
   const speed=dt>0?distance/dt:0;
   state.speed+=(speed-state.speed)*(1-Math.exp(-dt/.08));
   const moving=routeRequested&&!departing&&distance>0.000001&&speed>.004;
   let targetWalk=0,targetGreet=0,desired=restingYaw;
   if(moving){
    state.stop=null;state.greeting=false;state.gestureRemaining=0;state.walkTotal+=distance/strideHeights;state.walkPhase=modulo(state.walkTotal);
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
    }else if(state.greeting||state.gestureRemaining>0){
     state.mode='greet';targetGreet=1;desired=0;
     state.greetTime=Math.min(greetDuration-.0001,state.greetTime+dt);
     state.gestureRemaining=Math.max(0,state.gestureRemaining-dt);
     if(state.gestureRemaining<=0){state.greeting=false;targetGreet=0;state.mode=conversation?'listen':'idle';desired=restingYaw;}
    }else if(conversation)state.mode='listen';
    else state.mode='idle';
   }
   blend(targetWalk,targetGreet,dt);
   const turn=difference(desired,state.yaw),maxTurn=dt*(moving?7:4.5);
   state.yaw+=clamp(turn,-maxTurn,maxTurn);
   if(!moving&&!state.stop&&Math.abs(turn)>.04&&state.mode!=='greet')state.mode='turn';
   state.departureReady=departing&&!state.stop&&state.weights.walk<.015&&state.weights.greet<.015&&Math.abs(difference(departureYaw,state.yaw))<.025;
   state.headLead=clamp(difference(desired,state.yaw)*.15,-.12,.12);
   const speaking=state.jawRemaining>0&& (conversation||state.greeting);
   if(speaking)state.jawRemaining=Math.max(0,state.jawRemaining-dt);
   const mouth=input.mouthPreview===true;
   const jawTarget=mouth?(0.22+0.48*(0.5+0.5*Math.sin(state.idleTime*2.2))):speaking?(0.12+0.28*Math.abs(Math.sin(state.idleTime*8.4))):0;
   state.jaw+=(jawTarget-state.jaw)*(1-Math.exp(-dt*12));
   if(state.jaw<0.001)state.jaw=0;
   return snapshot();
  }
  return {step,snapshot};
 }
 function createObservationMotion(){
  let time=0,headYaw=0,headPitch=0,spineRoll=0;
  const snapshot=()=>({headYaw,headPitch,spineRoll});
  return {step({dt=0,mode='idle',paused=false,reduced=false,walkWeight=0,greetWeight=0}={}){
   if(reduced){headYaw=headPitch=spineRoll=0;return snapshot();}
   if(paused)return snapshot();
   dt=Math.min(.08,Math.max(0,Number.isFinite(dt)?dt:0));time+=dt;
   const resting=mode==='idle'||mode==='listen';
   const weight=resting?Math.max(0,Math.min(1,1-walkWeight-greetWeight)):0;
   const rate=1-Math.exp(-dt/.35);
   const yaw=weight*(mode==='listen'?.045:.10)*Math.sin(time*.42);
   const pitch=weight*.022*Math.sin(time*.68+.4);
   const roll=weight*.014*Math.sin(time*1.05);
   headYaw+=(yaw-headYaw)*rate;headPitch+=(pitch-headPitch)*rate;spineRoll+=(roll-spineRoll)*rate;
   return snapshot();
  }};
 }
 return {createController,createObservationMotion,mapClips,resolveBones};
});
