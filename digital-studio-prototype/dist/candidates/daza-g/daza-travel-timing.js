(function(root,factory){
 if(typeof module==='object'&&module.exports)module.exports=factory();
 else root.StudioDazaTravelTiming=factory();
})(typeof globalThis!=='undefined'?globalThis:this,function(){
 'use strict';
 // Measured from Female_Adult_01 Walk in daza-g.glb, not from Fann and not
 // from the previous Quaternius clip. Later clips were appended without
 // rewriting the Walk track or the mesh, so these gait numbers still apply.
 // The cycle starts and ends with Bip01
 // translation at the origin. Peak root travel during the cycle is under 3cm,
 // so the container still supplies the travel. She faces +Z. Over one 1.2s
 // cycle the stance foot travels backward along Z:
 //   Bip01 L Foot contact 0.22–0.72 → ΔZ −0.6576
 //   Bip01 R Foot contact 0.75–1.00 plus 0–0.17 → ΔZ −0.5941
 // Cycle stride is the sum, 1.2517 model units. Stop phases are the lowest
 // foot samples so a stop lands in a grounded stance. Yaw stays procedural.
 const GAIT_CALIBRATION=Object.freeze({
  source_model:'daza-g.glb',
  source_model_sha256:'79bf224ec6de696ca3aa7b13ea80e22d48056a95d4795c2213f1aae9c0e38bc4',
  facing:'+Z',
  root_translation:[0,0,0],
  in_place:true,
  walk_duration:1.2000000476837158,
  model_height:1.7433474310132309,
  measured_model_forward_stride:1.2517,
  step_lengths:{foot_l:0.6576,foot_r:0.5941},
  recommended_stride_body_front:1.2517/1.7433474310132309,
  actor_scale:1.7/1.7433474310132309,
  camera_vertical_span:1.72,
  body_to_host:{front:1.7/1.72,side:1.7/1.72,back:1.7/1.72},
  recommended_stride_host:(1.2517/1.7433474310132309)*(1.7/1.72),
  cadence_hz:1/1.2000000476837158,
  stopping:{
   stop_phases:[0.40625,0.8125],
   method:'lowest world-Y of Bip01 L Foot and Bip01 R Foot across 64 Walk samples; skeletal Turn is not used',
  },
 });
 const finite=x=>typeof x==='number'&&Number.isFinite(x);
 function plan({fromCenterPx,targetCenterPx,hostHeightPx,bodyToHost,strideBodyHeights,cadenceHz=GAIT_CALIBRATION.cadence_hz,minimumMs=850,fallbackMs=2200}={}){
  if(![fromCenterPx,targetCenterPx,hostHeightPx,bodyToHost,strideBodyHeights,cadenceHz].every(finite)||hostHeightPx<=0||bodyToHost<=0||strideBodyHeights<=0||cadenceHz<=0)return {calibrated:false,durationMs:fallbackMs,reason:'measurement_unavailable'};
  const distancePx=Math.abs(targetCenterPx-fromCenterPx),bodyHeightPx=hostHeightPx*bodyToHost,distanceBodyHeights=distancePx/bodyHeightPx,speed=strideBodyHeights*cadenceHz;
  return {calibrated:true,durationMs:distancePx<.5?0:Math.max(minimumMs,Math.round(distanceBodyHeights/speed*1000)),distancePx,bodyHeightPx,distanceBodyHeights,averageSpeedBodyHeightsPerSecond:speed,direction:targetCenterPx<fromCenterPx?'left':'right',easing:'ease-in-out',reason:'daza_stride_cycle'};
 }
 function measure({room,mini,board,targetPercent,targetMiniX,calibration=GAIT_CALIBRATION,cadenceHz=GAIT_CALIBRATION.cadence_hz}={}){
  if(!room||!mini||!calibration)return plan();
  const inRoom=board?.classList.contains('open')&&room.isConnected,rect=(inRoom?room:mini).getBoundingClientRect();let targetCenterPx;
  if(inRoom){const parent=room.parentElement?.getBoundingClientRect();if(parent)targetCenterPx=parent.left+targetPercent/100*parent.width}
  else{const svg=mini.ownerSVGElement,matrix=svg?.getScreenCTM?.();if(matrix&&svg.createSVGPoint){const point=svg.createSVGPoint();point.x=targetMiniX;point.y=644;targetCenterPx=point.matrixTransform(matrix).x}}
  return {...plan({fromCenterPx:rect.left+rect.width/2,targetCenterPx,hostHeightPx:rect.height,bodyToHost:calibration.body_to_host?.front,strideBodyHeights:calibration.recommended_stride_body_front,cadenceHz}),host:inRoom?'room':'mini'};
 }
 function applyTiming({room,mini},value){const duration=Math.max(0,value.durationMs);room.style.setProperty('--fann-room-duration',duration+'ms');mini.style.transitionDuration=duration+'ms';return duration}
 function holdAnimations(actors){
  const held=[];for(const actor of actors)for(const animation of actor.getAnimations({subtree:true})){const currentTime=animation.currentTime;animation.pause();if(Number.isFinite(currentTime))animation.currentTime=currentTime;held.push({currentTime,pending:animation.pending,playState:animation.playState})}return held;
 }
 function holdPositionTransitions(actors,{atStart=false}={}){
  for(const actor of actors){
   actor.getBoundingClientRect();
   for(const animation of actor.getAnimations()){
    if(!['left','transform'].includes(animation.transitionProperty))continue;
    const held=atStart?0:animation.currentTime;
    animation.pause();
    if(Number.isFinite(held))animation.currentTime=held;
   }
  }
 }
 return {plan,measure,applyTiming,holdAnimations,holdPositionTransitions,calibration:GAIT_CALIBRATION};
});
