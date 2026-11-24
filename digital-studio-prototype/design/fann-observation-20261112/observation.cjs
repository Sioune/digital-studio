'use strict';

// Small upper-body movements, independent of route and foot animation.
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
module.exports={createObservationMotion};
