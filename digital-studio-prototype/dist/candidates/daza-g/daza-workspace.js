(function(root,factory){
 if(typeof module==='object'&&module.exports)module.exports=factory();
 else root.StudioDazaWorkspace=factory();
})(typeof globalThis!=='undefined'?globalThis:this,function(){
 'use strict';
 // 打杂G only patrols the 怎么用好 AI workspace. These fractions are the
 // floor in front of that console, shared by the preview overlay and the clamp.
 const ROOM_FLOOR=Object.freeze({minX:0.08,maxX:0.92,minY:0.40,maxY:0.98});
 const ACTOR=Object.freeze({heightRatio:0.36,aspect:2/3,bottomRatio:0.02});
 // Panorama viewBox 1672×941. The console hit is x 1100–1610; the actor is
 // 66×123 and stands on the floor just in front of those screens.
 const PANORAMA=Object.freeze({minX:1100,maxX:1610,minY:600,maxY:830,actorWidth:66,actorHeight:123,actorTop:644});
 const WORKSPACE_ID='ai-workspace';
 const finite=x=>typeof x==='number'&&Number.isFinite(x);
 function roomCenterLimits(width,height){
  if(!finite(width)||!finite(height)||width<=0||height<=0)return {min:18,max:82,half:9.5,ready:false};
  const actorWidth=height*ACTOR.heightRatio*ACTOR.aspect;
  const half=(actorWidth/2)/width*100;
  let min=ROOM_FLOOR.minX*100+half,max=ROOM_FLOOR.maxX*100-half;
  if(!(max>min)){const mid=(ROOM_FLOOR.minX+ROOM_FLOOR.maxX)*50;return {min:mid,max:mid,half,ready:true};}
  return {min,max,half,ready:true};
 }
 function clampRoomPercent(percent,metrics){
  const limits=roomCenterLimits(metrics?.width,metrics?.height);
  const value=finite(percent)?percent:(limits.min+limits.max)/2;
  return Math.min(limits.max,Math.max(limits.min,value));
 }
 function clampMiniCenterX(x){
  const half=PANORAMA.actorWidth/2,min=PANORAMA.minX+half,max=PANORAMA.maxX-half;
  const value=finite(x)?x:(min+max)/2;
  return Math.min(max,Math.max(min,value));
 }
 function roomFloorRect(parent){
  if(!parent||!finite(parent.width)||!finite(parent.height))return null;
  const left=parent.left||0,top=parent.top||0;
  return {
   left:left+parent.width*ROOM_FLOOR.minX,
   right:left+parent.width*ROOM_FLOOR.maxX,
   top:top+parent.height*ROOM_FLOOR.minY,
   bottom:top+parent.height*ROOM_FLOOR.maxY,
  };
 }
 function containsRect(bounds,box,slack){
  const pad=finite(slack)?slack:0.75;
  if(!bounds||!box)return false;
  return box.left>=bounds.left-pad&&box.right<=bounds.right+pad&&box.top>=bounds.top-pad&&box.bottom<=bounds.bottom+pad;
 }
 function miniBox(centerX){
  const x=clampMiniCenterX(centerX);
  return {left:x-PANORAMA.actorWidth/2,right:x+PANORAMA.actorWidth/2,top:PANORAMA.actorTop,bottom:PANORAMA.actorTop+PANORAMA.actorHeight};
 }
 function miniBounds(){
  return {left:PANORAMA.minX,right:PANORAMA.maxX,top:PANORAMA.minY,bottom:PANORAMA.maxY};
 }
 function initialMotion(width,height){
  const limits=roomCenterLimits(width,height);
  const center=clampRoomPercent(50,{width,height});
  return {mode:'idle',center,target:center,conversation:false,width,height,bounds:limits};
 }
 function metricsOf(state){return {width:state.width,height:state.height};}
 function reduceMotion(state,event){
  const next={...state,bounds:state.bounds};
  if(!event||typeof event.type!=='string')return next;
  if(event.type==='resize'){
   next.width=event.width;next.height=event.height;
   next.bounds=roomCenterLimits(next.width,next.height);
   next.center=clampRoomPercent(next.center,next);
   next.target=clampRoomPercent(next.target,next);
   if(!next.conversation&&Math.abs(next.target-next.center)>0.05)next.mode='walk';
   else if(!next.conversation)next.mode='idle';
   return next;
  }
  if(event.type==='walk'){
   if(next.conversation)return next;
   next.target=clampRoomPercent(event.target,metricsOf(next));
   next.mode=Math.abs(next.target-next.center)<0.05?'idle':'walk';
   return next;
  }
  if(event.type==='step'){
   if(next.conversation||next.mode!=='walk')return next;
   const delta=finite(event.delta)?event.delta:0;
   const toward=next.target>=next.center?1:-1;
   const unclamped=next.center+toward*Math.abs(delta);
   const passed=toward>0?unclamped>=next.target:unclamped<=next.target;
   next.center=clampRoomPercent(passed?next.target:unclamped,metricsOf(next));
   if(Math.abs(next.target-next.center)<0.05){next.center=next.target;next.mode='idle';}
   return next;
  }
  if(event.type==='talk'){
   next.conversation=true;
   next.center=clampRoomPercent(next.center,metricsOf(next));
   next.target=next.center;
   next.mode='talk';
   return next;
  }
  if(event.type==='close'){
   next.conversation=false;
   const resume=event.resumeTarget==null?next.target:event.resumeTarget;
   next.target=clampRoomPercent(resume,metricsOf(next));
   next.center=clampRoomPercent(next.center,metricsOf(next));
   next.mode=Math.abs(next.target-next.center)<0.05?'idle':'walk';
   return next;
  }
  return next;
 }
 return {WORKSPACE_ID,ROOM_FLOOR,ACTOR,PANORAMA,roomCenterLimits,clampRoomPercent,clampMiniCenterX,roomFloorRect,containsRect,miniBox,miniBounds,initialMotion,reduceMotion};
});
