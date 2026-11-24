(function(root,factory){if(typeof module==='object'&&module.exports)module.exports=factory();else root.FannTravelCandidate=factory()})(typeof globalThis!=='undefined'?globalThis:this,function(){
 'use strict';
 const clamp=(x,a,b)=>Math.min(b,Math.max(a,x));
 const angle=(from,to)=>Math.atan2(Math.sin(to-from),Math.cos(to-from));
 const finite=x=>typeof x==='number'&&Number.isFinite(x);
 function profile(distance,{speed,acceleration}){
  if(distance<=0)return {distance:0,duration:0,accelerate:0,cruise:0,peak:0,acceleration};
  const peak=Math.min(speed,Math.sqrt(distance*acceleration)),accelerate=peak/acceleration,cruise=Math.max(0,(distance-peak*peak/acceleration)/peak);
  return {distance,duration:2*accelerate+cruise,accelerate,cruise,peak,acceleration};
 }
 function sampleProfile(p,seconds){
  const t=clamp(seconds,0,p.duration),a=p.acceleration,ta=p.accelerate,tc=p.cruise;
  if(t>=p.duration)return {distance:p.distance,speed:0};
  if(t<ta)return {distance:.5*a*t*t,speed:a*t};
  const first=.5*a*ta*ta;if(t<ta+tc)return {distance:first+p.peak*(t-ta),speed:p.peak};
  const left=p.duration-t;return {distance:p.distance-.5*a*left*left,speed:a*left};
 }
 function createController({stations={topics:.22,production:.36,archive:.5,publish:.64,analysis:.78},initial=.5,workspace={min:0,max:1},geometry=null,cadenceHz=.72,acceleration=1.2,turnRadiansPerSecond=4.5,reducedMotion=false}={}){
  const destinations=Object.fromEntries(Object.entries(stations).filter(([,x])=>finite(x))),pauses=new Set();
  const state={x:clamp(initial,workspace.min,workspace.max),target:clamp(initial,workspace.min,workspace.max),stage:null,manual:null,automatic:null,refreshing:false,phase:'idle',yaw:Math.PI,direction:'right',elapsed:0,turnElapsed:0,turnDuration:0,arrivalDuration:0,turnFrom:Math.PI,turnTo:Math.PI,plan:null,from:initial,gaitDistance:0,speed:0,geometry:null,bounds:{min:workspace.min,max:workspace.max},clamped:false};
  function measure(next){
   if(!next||!finite(next.widthPx)||next.widthPx<=0||!finite(next.bodyHeightPx)||next.bodyHeightPx<=0||!finite(next.bodyWidthPx)||next.bodyWidthPx<=0||!finite(next.strideBodyHeights)||next.strideBodyHeights<=0)return null;
   const radius=next.bodyWidthPx/(2*next.widthPx),min=workspace.min+radius,max=workspace.max-radius;
   if(min>max)return null;return {...next,bounds:{min,max},speed:next.strideBodyHeights*cadenceHz};
  }
  function snapshot(){
   const remaining=state.plan?Math.max(0,state.turnDuration-state.turnElapsed)+Math.max(0,state.plan.duration-state.elapsed)+(state.phase==='arrive'?0:state.arrivalDuration):0;
   return {position:state.x,target:state.target,stage:state.stage,manual:state.manual,automatic:state.automatic,refreshing:state.refreshing,phase:state.phase,paused:pauses.size>0,pauseReasons:[...pauses],yaw:state.yaw,desiredYaw:state.turnTo,direction:state.direction,remainingMs:remaining*1000,walkRequested:pauses.size===0&&state.phase==='walk'&&state.speed>0,speedBodyHeightsPerSecond:state.speed,gaitDistanceBodyHeights:state.gaitDistance,gaitCycles:state.geometry?state.gaitDistance/state.geometry.strideBodyHeights:0,bounds:{...state.bounds},clamped:state.clamped,ready:Boolean(state.geometry),profile:state.plan?{...state.plan}:null};
  }
  function begin(stage){
   if(stage!==null&&!Object.hasOwn(destinations,stage))return {accepted:false,...snapshot()};
   const raw=stage===null?initial:destinations[stage];state.stage=stage;state.target=clamp(raw,state.bounds.min,state.bounds.max);state.clamped=raw!==state.target;
   if(!state.geometry){state.phase='waiting_geometry';return {accepted:true,...snapshot()}}
   const delta=state.target-state.x,distance=Math.abs(delta)*state.geometry.widthPx/state.geometry.bodyHeightPx;state.from=state.x;state.elapsed=0;state.turnElapsed=0;state.speed=0;
   if(distance<.00001||reducedMotion){state.x=state.target;state.phase='idle';state.plan=null;return {accepted:true,...snapshot()}}
   state.direction=delta<0?'left':'right';state.turnFrom=state.yaw;state.turnTo=delta<0?-Math.PI/2:Math.PI/2;state.turnDuration=Math.abs(angle(state.turnFrom,state.turnTo))/turnRadiansPerSecond;state.arrivalDuration=Math.abs(angle(state.turnTo,Math.PI))/turnRadiansPerSecond;
   state.plan=profile(distance,{speed:state.geometry.speed,acceleration});state.phase=state.turnDuration>.001?'turn':'walk';return {accepted:true,...snapshot()};
  }
  function setGeometry(next){
   const measured=measure(next);if(!measured){state.geometry=null;state.phase='waiting_geometry';state.plan=null;state.speed=0;return snapshot()}
   const previous=state.geometry,equivalent=previous&&Math.abs(measured.widthPx/measured.bodyHeightPx-previous.widthPx/previous.bodyHeightPx)<.01&&Math.abs(measured.strideBodyHeights-previous.strideBodyHeights)<.00001&&Math.abs(measured.bounds.min-state.bounds.min)<.001&&Math.abs(measured.bounds.max-state.bounds.max)<.001;
   const oldTarget=state.stage;state.geometry=measured;state.bounds={...measured.bounds};state.x=clamp(state.x,state.bounds.min,state.bounds.max);state.target=clamp(state.target,state.bounds.min,state.bounds.max);if(!equivalent)begin(oldTarget);return snapshot();
  }
  function setAuto(stage){if(state.refreshing)return {accepted:false,...snapshot()};if(stage!==null&&!Object.hasOwn(destinations,stage))return {accepted:false,...snapshot()};state.automatic=stage;if(state.manual!==null)return {accepted:true,...snapshot()};if(stage===state.stage)return {accepted:true,...snapshot()};return begin(stage)}
  function follow(stage){if(!Object.hasOwn(destinations,stage))return {accepted:false,...snapshot()};state.manual=stage;if(stage===state.stage)return {accepted:true,...snapshot()};return begin(stage)}
  function release(){state.manual=null;if(state.refreshing)return snapshot();if(state.stage!==state.automatic)begin(state.automatic);return snapshot()}
  function setRefreshing(value){state.refreshing=value===true;return snapshot()}
  function pause(reason='user'){pauses.add(reason);return snapshot()}
  function resume(reason='user',{yaw}={}){pauses.delete(reason);if(finite(yaw)&&state.plan&&state.phase!=='arrive'){state.yaw=yaw;state.turnFrom=yaw;state.turnElapsed=0;state.turnDuration=Math.abs(angle(yaw,state.turnTo))/turnRadiansPerSecond;state.phase=state.turnDuration>.001?'turn':'walk'}return snapshot()}
  function step(milliseconds){
   if(pauses.size||!state.plan||!finite(milliseconds)||milliseconds<=0)return snapshot();let seconds=milliseconds/1000;
   if(state.phase==='turn'||state.phase==='arrive'){
    const used=Math.min(seconds,Math.max(0,state.turnDuration-state.turnElapsed));state.turnElapsed+=used;seconds-=used;const p=state.turnDuration?clamp(state.turnElapsed/state.turnDuration,0,1):1,ease=p*p*(3-2*p);state.yaw=state.turnFrom+angle(state.turnFrom,state.turnTo)*ease;
    if(p>=1){state.yaw=state.turnTo;if(state.phase==='arrive'){state.phase='idle';state.plan=null}else state.phase='walk'}
   }
   if(state.phase==='walk'&&seconds>0){
    const before=sampleProfile(state.plan,state.elapsed);state.elapsed=Math.min(state.plan.duration,state.elapsed+seconds);const next=sampleProfile(state.plan,state.elapsed),direction=state.target>=state.from?1:-1;
    state.x=clamp(state.from+direction*next.distance*state.geometry.bodyHeightPx/state.geometry.widthPx,state.bounds.min,state.bounds.max);state.gaitDistance+=Math.max(0,next.distance-before.distance);state.speed=next.speed;
    if(state.elapsed>=state.plan.duration){state.x=state.target;state.phase='arrive';state.speed=0;state.turnFrom=state.yaw;state.turnTo=Math.PI;state.turnElapsed=0;state.turnDuration=state.arrivalDuration;if(state.turnDuration<.001){state.phase='idle';state.plan=null}}
   }
   return snapshot();
  }
  // Rebuilding/reparenting the view is not a new trip. The adapter paints this
  // same position/yaw and keeps calling step; no target or clock is reset.
  const rebuild=()=>snapshot();
  if(geometry)setGeometry(geometry);
  return {setGeometry,setAuto,follow,release,setRefreshing,pause,resume,step,rebuild,snapshot};
 }
 function miniPosition(position,{roomAnchors=[.22,.36,.5,.64,.78],miniAnchors=[1190,1270,1357,1444,1524]}={}){
  if(roomAnchors.length!==miniAnchors.length||roomAnchors.length<2)return null;const p=clamp(position,roomAnchors[0],roomAnchors.at(-1));
  for(let i=1;i<roomAnchors.length;i++)if(p<=roomAnchors[i]){const t=(p-roomAnchors[i-1])/(roomAnchors[i]-roomAnchors[i-1]);return miniAnchors[i-1]+t*(miniAnchors[i]-miniAnchors[i-1])}return miniAnchors.at(-1);
 }
 return {profile,sampleProfile,createController,miniPosition};
});
