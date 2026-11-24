(function(root,factory){if(typeof module==='object'&&module.exports)module.exports=factory();else root.FannDurationCandidate=factory()})(typeof globalThis!=='undefined'?globalThis:this,function(){
 'use strict';
 const finite=x=>typeof x==='number'&&Number.isFinite(x);
 function plan({fromCenterPx,targetCenterPx,hostHeightPx,bodyToHost,strideBodyHeights,cadenceHz=.72,minimumMs=850,fallbackMs=2200}={}){
  if(![fromCenterPx,targetCenterPx,hostHeightPx,bodyToHost,strideBodyHeights,cadenceHz].every(finite)||hostHeightPx<=0||bodyToHost<=0||strideBodyHeights<=0||cadenceHz<=0)return {calibrated:false,durationMs:fallbackMs,reason:'measurement_unavailable'};
  const distancePx=Math.abs(targetCenterPx-fromCenterPx),bodyHeightPx=hostHeightPx*bodyToHost,distanceBodyHeights=distancePx/bodyHeightPx,speed=strideBodyHeights*cadenceHz;
  return {calibrated:true,durationMs:distancePx<.5?0:Math.max(minimumMs,Math.round(distanceBodyHeights/speed*1000)),distancePx,bodyHeightPx,distanceBodyHeights,averageSpeedBodyHeightsPerSecond:speed,direction:targetCenterPx<fromCenterPx?'left':'right',easing:'ease-in-out',reason:'distance_based_css_duration'};
 }
 function measure({room,mini,board,targetPercent,targetMiniX,calibration,cadenceHz=.72}={}){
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
 return {plan,measure,applyTiming,holdAnimations};
});
