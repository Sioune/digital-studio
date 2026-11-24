(function(root,factory){
 if(typeof module==='object'&&module.exports)module.exports=factory();
 else root.StudioDazaTravelTiming=factory();
})(typeof globalThis!=='undefined'?globalThis:this,function(){
 'use strict';
 // Measured from the original daza-g.glb Walk (SHA-256 9f1f1bf0…), not from Fann.
 // A later color-only cloth texture changed the file hash. The clips did not.
 // Root translation is identically 0. The armature faces +Z after the root
 // quaternion. Over one 1.333s cycle the stance toe (ball_l / ball_r) travels
 // backward along Z while the pelvis stays planted:
 //   ball_l contact 0.086–0.586 → ΔZ −0.6108
 //   ball_r contact 0.586–1.000 plus 0–0.086 → ΔZ −0.5993
 // Cycle stride is the sum, 1.2101 model units. The container must cover that
 // distance once per cycle or the in-place feet skate. Stop phases are the
 // lowest foot_l / foot_r samples so a stop lands in a grounded stance.
 // The skeletal Turn clip is intentionally absent here: yaw is procedural.
 const GAIT_CALIBRATION=Object.freeze({
  source_model:'daza-g.glb',
  source_model_sha256:'9f1f1bf0d6349a2078e8d609f451d77bd5fa460feca32d78e5839e563afe8939',
  facing:'+Z',
  root_translation:[0,0,0],
  in_place:true,
  walk_duration:1.3333333730697632,
  model_height:1.8,
  measured_model_forward_stride:1.2101,
  step_lengths:{ball_l:0.6108,ball_r:0.5993},
  recommended_stride_body_front:1.2101/1.8,
  actor_scale:1.7/1.8,
  camera_vertical_span:1.72,
  body_to_host:{front:1.7/1.72,side:1.7/1.72,back:1.7/1.72},
  recommended_stride_host:(1.2101/1.8)*(1.7/1.72),
  cadence_hz:1/1.3333333730697632,
  stopping:{
   stop_phases:[0.2109375,0.5078125],
   method:'lowest world-Y of foot_l and foot_r across 128 Walk samples; skeletal Turn is not used',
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
