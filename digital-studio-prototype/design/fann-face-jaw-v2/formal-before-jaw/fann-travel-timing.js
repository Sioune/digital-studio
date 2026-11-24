(function(root,factory){if(typeof module==='object'&&module.exports)module.exports=factory();else root.StudioFannTravelTiming=factory()})(typeof globalThis!=='undefined'?globalThis:this,function(){
 'use strict';
 const GAIT_CALIBRATION=Object.freeze({"camera_vertical_span":1.72,"recommended_stride_body_front":0.5728981793500976,"actor_scale":1.7033253149437484,"body_to_host":{"front":0.9990215824272621,"side":0.9736626010033924,"back":0.9499757774676996},"walk_duration":1.3333333730697632,"measured_model_forward_stride":0.5779405390000001,"recommended_stride_host":0.5723376457040319,"source_model_sha256":"9b6c552043594888a3ac50be1b8c91c524d97d463a006888e3f5fc0875a79c1b","model_height":0.9980477511168451,"stopping":{"stop_phases":[0.4374125568228867,0.9448981044131071],"method":"v6 low-foot crossing nearest existing stop phases; experimental"}});
 const finite=x=>typeof x==='number'&&Number.isFinite(x);
 function plan({fromCenterPx,targetCenterPx,hostHeightPx,bodyToHost,strideBodyHeights,cadenceHz=.72,minimumMs=850,fallbackMs=2200}={}){
  if(![fromCenterPx,targetCenterPx,hostHeightPx,bodyToHost,strideBodyHeights,cadenceHz].every(finite)||hostHeightPx<=0||bodyToHost<=0||strideBodyHeights<=0||cadenceHz<=0)return {calibrated:false,durationMs:fallbackMs,reason:'measurement_unavailable'};
  const distancePx=Math.abs(targetCenterPx-fromCenterPx),bodyHeightPx=hostHeightPx*bodyToHost,distanceBodyHeights=distancePx/bodyHeightPx,speed=strideBodyHeights*cadenceHz;
  return {calibrated:true,durationMs:distancePx<.5?0:Math.max(minimumMs,Math.round(distanceBodyHeights/speed*1000)),distancePx,bodyHeightPx,distanceBodyHeights,averageSpeedBodyHeightsPerSecond:speed,direction:targetCenterPx<fromCenterPx?'left':'right',easing:'ease-in-out',reason:'distance_based_css_duration'};
 }
 function measure({room,mini,board,targetPercent,targetMiniX,calibration=GAIT_CALIBRATION,cadenceHz=.72}={}){
  if(!room||!mini||!calibration)return plan();
  const inRoom=board?.classList.contains('open')&&room.isConnected,rect=(inRoom?room:mini).getBoundingClientRect();let targetCenterPx;
  if(inRoom){const parent=room.parentElement?.getBoundingClientRect();if(parent)targetCenterPx=parent.left+targetPercent/100*parent.width}
  else{const svg=mini.ownerSVGElement,matrix=svg?.getScreenCTM();if(matrix){const point=svg.createSVGPoint();point.x=targetMiniX;point.y=644;targetCenterPx=point.matrixTransform(matrix).x}}
  return {...plan({fromCenterPx:rect.left+rect.width/2,targetCenterPx,hostHeightPx:rect.height,bodyToHost:calibration.body_to_host?.front,strideBodyHeights:calibration.recommended_stride_body_front,cadenceHz}),host:inRoom?'room':'mini'};
 }
 function applyTiming({room,mini},value){const duration=Math.max(0,value.durationMs);room.style.setProperty('--fann-room-duration',duration+'ms');mini.style.transitionDuration=duration+'ms';return duration}
 function holdAnimations(actors){
  const held=[];for(const actor of actors)for(const animation of actor.getAnimations({subtree:true})){const currentTime=animation.currentTime;animation.pause();if(Number.isFinite(currentTime))animation.currentTime=currentTime;held.push({currentTime,pending:animation.pending,playState:animation.playState})}return held;
 }
 function holdPositionTransitions(actors,{atStart=false}={}){
  for(const actor of actors){
   // Resolve the new target style before reading its CSS transition. Holding
   // at time zero keeps the body in place while the renderer turns to depart.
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
