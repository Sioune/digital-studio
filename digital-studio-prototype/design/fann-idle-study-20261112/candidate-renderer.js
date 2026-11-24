import * as THREE from '/vendor/three.module.js';
import { GLTFLoader } from '/vendor/GLTFLoader.js';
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
    if(!state.stop&&state.weights.walk>.03){const advance=location.hash.includes('stop=freeze')?0:nextContact();state.stop={kind:'settle',elapsed:0,duration:clamp(.16+advance*.35,.16,.30),from:state.walkTotal,advance,weight:state.weights.walk,facing:state.turnTarget};}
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
 return {createController};
});


// Retry one transient transfer failure. Invalid models and permanent HTTP
// failures still fall back promptly instead of repeatedly loading the file.
export async function loadFannModel(loader,url,isDisposed=()=>false,wait=()=>new Promise(r=>setTimeout(r,700))){
 try{return await loader.loadAsync(url)}catch(error){
  const status=error?.response?.status;
  const transient=(error instanceof TypeError&&/failed to fetch|networkerror|load failed/i.test(error.message))||status===408||status===429||status>=500&&status<=599;
  if(!transient||isDisposed())throw error;
  await wait();if(isDisposed())throw error;
  return loader.loadAsync(url);
 }
}

// DOM positioning and task dispatch remain with the studio. This renderer
// reports when the body has finished turning before translation can resume.
export async function mountFann3D({room,mini,board,isPaused,isAmbientPaused=isPaused,modelUrl='/fann-3d.glb',onFrame,onUnavailable}){
 let renderer,frame=0,disposed=false,resizeObserver,messageObserver,model,mixer;
 const compareButton=document.createElement('button');compareButton.type='button';compareButton.className='fann-idle-compare';
 Object.assign(compareButton.style,{position:'fixed',top:'18px',left:'18px',zIndex:'30',padding:'9px 12px',color:'#e4f9f5',background:'#103b3def',border:'1px solid #88c7b5',borderRadius:'5px',cursor:'pointer'});
 function syncCompare(){const active=location.hash.includes('expressive=1');compareButton.textContent=active?'待机：明显 · 点击切换':'待机：轻微 · 点击切换';compareButton.setAttribute('aria-pressed',String(active));}
 compareButton.onclick=()=>{const p=new URLSearchParams(location.hash.slice(1));if(p.get('expressive')==='1')p.delete('expressive');else p.set('expressive','1');location.hash=p.toString();syncCompare()};syncCompare();board.append(compareButton);
 const miniBox=document.createElementNS('http://www.w3.org/2000/svg','foreignObject');
 for(const [name,value]of Object.entries({x:0,y:644,width:66,height:123,'pointer-events':'none'}))miniBox.setAttribute(name,value);
 const miniHost=document.createElement('div');miniHost.className='fann-3d-mini-host';miniBox.append(miniHost);mini.append(miniBox);
 const roomHost=document.createElement('div');roomHost.className='fann-3d-room-host';room.append(roomHost);
 let lastView=null;
 function fallback(){
  if(disposed)return;disposed=true;cancelAnimationFrame(frame);resizeObserver?.disconnect();messageObserver?.disconnect();
  room.classList.remove('fann-3d-ready');mini.classList.remove('fann-3d-ready');delete room.dataset.renderer;delete mini.dataset.renderer;delete room.dataset.fann3dState;
  compareButton.remove();roomHost.remove();miniBox.remove();mixer?.stopAllAction();model?.traverse(o=>{o.geometry?.dispose();for(const material of Array.isArray(o.material)?o.material:o.material?[o.material]:[]){for(const value of Object.values(material))if(value?.isTexture)value.dispose();material.dispose();}});renderer?.dispose();
  onUnavailable?.();
 }
 try{
  renderer=new THREE.WebGLRenderer({alpha:true,antialias:true,powerPreference:'low-power'});renderer.setClearColor(0x000000,0);renderer.outputColorSpace=THREE.SRGBColorSpace;renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,1.5));renderer.domElement.className='fann-3d-canvas';renderer.domElement.addEventListener('webglcontextlost',fallback,{once:true});
  const gltf=await loadFannModel(new GLTFLoader(),modelUrl,()=>disposed);if(disposed)return null;
  const clips={idle:gltf.animations.find(x=>x.name==='Fann_Tech_Idle'),walk:gltf.animations.find(x=>x.name==='Fann_Tech_Walk_InPlace'),talk:gltf.animations.find(x=>x.name==='Fann_Talk')};
  if(!gltf.scene||!clips.idle||!clips.walk)throw Error('Missing required Fann clips');
  // Research only: reduce large upper-arm excursions toward the recorded
  // standing pose while retaining the walk cycle and all lower-body tracks.
  // The hash switch allows the same model and camera to be compared directly.
  if(!location.hash.includes('arms=0')){
   const walk=clips.walk.clone();let adjusted=0;
   for(const track of walk.tracks){
    if(!/(?:LeftArm|RightArm)\.quaternion$/.test(track.name))continue;
    const resting=clips.idle.tracks.find(t=>t.name===track.name);
    if(!resting||resting.values.length<4)continue;
    const target=new THREE.Quaternion().fromArray(resting.values,0).normalize(),q=new THREE.Quaternion();
    for(let i=0;i<track.values.length;i+=4){q.fromArray(track.values,i).normalize().slerp(target,.55).toArray(track.values,i)}adjusted++;
   }
   if(location.hash.includes('idleqa=1'))room.dataset.armTracks=String(adjusted);
   clips.walk=walk;
  }
  model=gltf.scene;const box=new THREE.Box3().setFromObject(model),size=box.getSize(new THREE.Vector3()),center=box.getCenter(new THREE.Vector3());if(!Number.isFinite(size.y)||size.y<=0)throw Error('Invalid model bounds');
  model.position.set(-center.x,-box.min.y,-center.z);
  const baseModelY=model.position.y;
  const scene=new THREE.Scene(),actor=new THREE.Group();actor.scale.setScalar(1.7/size.y);actor.rotation.y=Math.PI;actor.add(model);scene.add(actor);
  scene.add(new THREE.HemisphereLight(0xf1fbff,0x596a76,2));const key=new THREE.DirectionalLight(0xffe2ba,2.4);key.position.set(2,4,4);scene.add(key);const rim=new THREE.DirectionalLight(0x76dbe6,1.2);rim.position.set(-3,2,-3);scene.add(rim);
  const camera=new THREE.OrthographicCamera(-.76,.76,.86,-.86,.01,50);camera.position.set(0,2.4,5);camera.lookAt(0,.85,0);
  mixer=new THREE.AnimationMixer(model);const actions={idle:mixer.clipAction(clips.idle),walk:mixer.clipAction(clips.walk),talk:clips.talk?mixer.clipAction(clips.talk):null};
  for(const action of Object.values(actions))if(action){action.play();action.setEffectiveTimeScale(0);action.setEffectiveWeight(0);}actions.idle.setEffectiveWeight(1);mixer.update(0);
  const gaitCalibration=globalThis.StudioFannTravelTiming?.calibration;
  // Measured sole-height crossover phases guide the transition back to idle.
  const stoppingPhases=Array.isArray(gaitCalibration?.stopping?.stop_phases)?gaitCalibration.stopping.stop_phases:undefined;
  const controller=globalThis.FannMotionController.createController({strideHeights:(gaitCalibration?.measured_model_forward_stride??0.8206634789589542)*actor.scale.x/(camera.top-camera.bottom),talkDuration:clips.talk?.duration||5,contactPhases:stoppingPhases});
  let targetHost=null,previousSample=null,last=performance.now(),speechSerial=0,speechDuration=1.6,lastSpeech='',lastBubble=null;
  const messages=document.querySelector('.fann-chat-messages');
  function readSpeech(){
   if(room.dataset.conversation!=='open')return;
   const bubbles=messages?.querySelectorAll('.fann-bubble:not(.user)'),bubble=bubbles?.length?bubbles[bubbles.length-1]:null,text=bubble?.textContent.trim()||'';
   if(!text||bubble===lastBubble&&text===lastSpeech||/^正在读取|^读取中/.test(text))return;
   lastBubble=bubble;lastSpeech=text;speechSerial++;speechDuration=Math.min(3.2,Math.max(1.6,text.length/55));
  }
  if(messages){messageObserver=new MutationObserver(readSpeech);messageObserver.observe(messages,{childList:true,subtree:true,characterData:true});}
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  function syncHost(){
   const host=board.classList.contains('open')&&room.isConnected?roomHost:miniHost;
   if(host!==targetHost){host.append(renderer.domElement);targetHost=host;previousSample=null;}
   const rect=host.getBoundingClientRect();if(rect.width&&rect.height){const width=Math.max(1,Math.round(rect.width)),height=Math.max(1,Math.round(rect.height)),old=renderer.getSize(new THREE.Vector2());if(old.x!==width||old.y!==height)renderer.setSize(width,height,false);camera.top=.86;camera.bottom=-.86;camera.left=-.86*width/height;camera.right=.86*width/height;camera.updateProjectionMatrix();}
  }
  resizeObserver=new ResizeObserver(syncHost);resizeObserver.observe(roomHost);resizeObserver.observe(miniHost);syncHost();
  let head;model.traverse(o=>{if(o.isBone&&/Head$/.test(o.name))head=o;});
  let spine, idleStrength=0, expressionStrength=location.hash.includes('expressive=1')?1.8:1, lastIdleSample=0, idleHistory=[];
  model.traverse(o=>{if(o.isBone&&/Spine2$/.test(o.name))spine=o;});
  const idleAxis=new THREE.Vector3(),idleInverse=new THREE.Quaternion(),idleRotation=new THREE.Quaternion(),baseHead=new THREE.Quaternion(),baseSpine=new THREE.Quaternion();
  let qaMesh=null,qaFeet=null;const qaPoint=new THREE.Vector3();
  const qaPatches={"Left":[3,4,35,41,45,47,51,53,54,55,56,57,58,63,64,65,67,68,69,70,71,72,73,98,100,256,840,842,844,852,855,856,1111,1115],"Right":[2903,2904,2906,2916,2945,2946,3856,19080]},qaCenter=new THREE.Vector3();let lastFootPath=0,footPath=[];
  if(location.hash.includes('footqa=1')){
   model.traverse(o=>{if(o.isSkinnedMesh&&o.geometry.attributes.skinIndex&&o.geometry.attributes.skinWeight)qaMesh=o;});
   if(qaMesh){const si=qaMesh.geometry.attributes.skinIndex,sw=qaMesh.geometry.attributes.skinWeight;qaFeet={Left:[],Right:[]};
    for(const side of ['Left','Right']){const joints=new Set(qaMesh.skeleton.bones.map((b,i)=>new RegExp(side+'(?:Foot|ToeBase)$').test(b.name)?i:-1).filter(i=>i>=0));for(let i=0;i<si.count;i++){let weight=0;for(let j=0;j<4;j++)if(joints.has(si.getComponent(i,j)))weight+=sw.getComponent(i,j);if(weight>.5)qaFeet[side].push(i)}}
    room.dataset.footCounts=JSON.stringify({left:qaFeet.Left.length,right:qaFeet.Right.length});
   }
  }
  function sampleFeet(){if(!qaMesh||!qaFeet?.Left.length||!qaFeet?.Right.length)return null;actor.updateMatrixWorld(true);qaMesh.skeleton.update();const out={};for(const side of ['Left','Right']){let low=Infinity;for(const index of qaFeet[side]){qaMesh.getVertexPosition(index,qaPoint);qaPoint.applyMatrix4(qaMesh.matrixWorld);low=Math.min(low,qaPoint.y)}out[side]=low}return out;}
  function samplePatch(rect){if(!qaMesh||!rect?.width)return null;actor.updateMatrixWorld(true);qaMesh.skeleton.update();const out={};for(const side of ['Left','Right']){const indices=qaPatches[side];qaCenter.set(0,0,0);for(const i of indices){qaMesh.getVertexPosition(i,qaPoint);qaCenter.add(qaPoint.applyMatrix4(qaMesh.matrixWorld))}qaCenter.multiplyScalar(1/indices.length);const y=qaCenter.y;qaPoint.copy(qaCenter).project(camera);out[side]={x:rect.left+(qaPoint.x+1)*rect.width/2,y}}return out;}
  function addWorldRotation(bone,axis,angle){
   if(!bone||!bone.parent||Math.abs(angle)<1e-7)return;
   model.updateMatrixWorld(true);
   idleInverse.copy(bone.parent.getWorldQuaternion(idleInverse)).invert();
   idleAxis.copy(axis).applyQuaternion(idleInverse).normalize();
   bone.quaternion.premultiply(idleRotation.setFromAxisAngle(idleAxis,angle));
  }
  function render(now){
   if(disposed)return;frame=requestAnimationFrame(render);if(document.hidden){last=now;previousSample=null;return;}syncHost();
   const dt=Math.min(.08,Math.max(0,(now-last)/1000));last=now;
   const actorElement=targetHost===roomHost?room:mini,reference=actorElement.parentElement,rect=targetHost.getBoundingClientRect(),referenceRect=reference?.getBoundingClientRect();
   const sample=referenceRect&&rect.height>0?{x:rect.left+rect.width/2-referenceRect.left,height:rect.height}:null;
   const conversation=room.dataset.conversation==='open',ambientPaused=isAmbientPaused()===true;
   const distanceHeights=sample&&previousSample&&Math.abs(sample.height-previousSample.height)<sample.height*.02?(sample.x-previousSample.x)/sample.height:0;previousSample=sample;
   const departureDirection=room.dataset.motion==='turn'?room.dataset.direction:undefined;
   const view=controller.step({dt,walkRequested:room.dataset.motion==='walk'&&!isPaused(),departureDirection,distanceHeights,direction:room.dataset.direction,conversation,ambientPaused,reduced:reduced.matches,speechSerial,speechDuration});
   actor.rotation.y=view.yaw;
   for(const [name,action]of Object.entries(actions))if(action){action.setEffectiveWeight(view.weights[name]);action.time=name==='walk'?view.walkPhase*clips.walk.duration:name==='talk'?view.talkTime:view.idleTime%clips.idle.duration;}
   mixer.update(0);
   if(head)baseHead.copy(head.quaternion);if(spine)baseSpine.copy(spine.quaternion);
   if(head&&view.headLead&&!reduced.matches&&!ambientPaused){model.updateMatrixWorld(true);const parentRotation=head.parent.getWorldQuaternion(new THREE.Quaternion()).invert(),axis=new THREE.Vector3(0,1,0).applyQuaternion(parentRotation);head.quaternion.premultiply(new THREE.Quaternion().setFromAxisAngle(axis,view.headLead));}
   // Idle observation: upper body and gaze only, no root or foot movement.
   // Fade during turns and walking; freeze when ambient movement is paused.
   if(reduced.matches)idleStrength=0;
   else if(!ambientPaused){const target=['idle','listen'].includes(view.mode)?1:0;idleStrength+=(target-idleStrength)*(1-Math.exp(-dt/0.35));}
   if(idleStrength>0&&!reduced.matches){
    if(!ambientPaused)expressionStrength+=((location.hash.includes('expressive=1')?1.8:1)-expressionStrength)*(1-Math.exp(-dt/.35));
    const t=view.idleTime,breath=Math.sin(t*1.05),look=Math.sin(t*.42),nod=Math.sin(t*.68+.4);
    addWorldRotation(spine,new THREE.Vector3(0,0,1),idleStrength*.014*breath*expressionStrength);
    addWorldRotation(head,new THREE.Vector3(0,1,0),idleStrength*(conversation ? .045 : .10)*look*expressionStrength);
    addWorldRotation(head,new THREE.Vector3(1,0,0),idleStrength*.022*nod*expressionStrength);
   }
   // Optional leg-study correction: low-pass sampled lower sole heights.
   // The base model and other previews have no such calibration data.
   const sole=gaitCalibration?.ground_correction,grid=gaitCalibration?.ground_blend_grid,idleGrid=gaitCalibration?.ground_idle_blend_grid;
   let lift=0;
   if(!location.hash.includes('ground=0')&&Array.isArray(idleGrid?.values)&&idleGrid.values.length===4&&idleGrid.values.every(g=>Array.isArray(g)&&g.length===5&&g.every(row=>Array.isArray(row)&&row.length===32))){
    const w=Math.max(0,Math.min(1,view.weights.walk||0)),wi=Math.min(3,Math.floor(w*4)),wf=w*4-wi,p=((view.walkPhase%1)+1)%1*32,i=Math.floor(p),f=p-i,t=((view.idleTime/clips.idle.duration%1)+1)%1*4,ti=Math.floor(t),tf=t-ti;
    const at=(gi,k)=>idleGrid.values[gi][k][i]*(1-f)+idleGrid.values[gi][k][(i+1)%32]*f;
    const blend=gi=>at(gi,wi)*(1-wf)+at(gi,wi+1)*wf;lift=blend(ti)*(1-tf)+blend((ti+1)%4)*tf;
   }else if(!location.hash.includes('ground=0')&&Array.isArray(grid?.values)&&grid.values.length===5&&grid.values.every(row=>Array.isArray(row)&&row.length===32)){
    const w=Math.max(0,Math.min(1,view.weights.walk||0)),wi=Math.min(3,Math.floor(w*4)),wf=w*4-wi,p=((view.walkPhase%1)+1)%1*32,i=Math.floor(p),f=p-i;
    const at=k=>grid.values[k][i]*(1-f)+grid.values[k][(i+1)%32]*f;lift=at(wi)*(1-wf)+at(wi+1)*wf;
   }else if(!location.hash.includes('ground=0')&&Array.isArray(sole)&&sole.length>2){const p=((view.walkPhase%1)+1)%1*sole.length,i=Math.floor(p),f=p-i;lift=((1-f)*sole[i]+f*sole[(i+1)%sole.length])*(view.weights.walk||0);}
   model.position.y=baseModelY+lift;
   if(location.hash.includes('idleqa=1')){
    const qa={mode:view.mode,time:view.idleTime,strength:idleStrength,paused:ambientPaused,reduced:reduced.matches,lift,stride:gaitCalibration?.measured_model_forward_stride??null,bodyStride:gaitCalibration?.recommended_stride_body_front??null,correctionSamples:sole?.length??0,gridRows:grid?.values?.length??0,idleGridCount:idleGrid?.values?.length??0,head:head?head.quaternion.toArray():null,spine:spine?spine.quaternion.toArray():null,baseHead:head?baseHead.toArray():null,baseSpine:spine?baseSpine.toArray():null};
    room.dataset.idleQa=JSON.stringify(qa);
    if(now-lastIdleSample>=150){lastIdleSample=now;idleHistory.push({ms:now,mode:view.mode,strength:idleStrength,lift,feet:qaFeet?sampleFeet():null,headDelta:head?head.quaternion.angleTo(baseHead):null,spineDelta:spine?spine.quaternion.angleTo(baseSpine):null,x:sample?.x??null,paused:ambientPaused});if(idleHistory.length>2000)idleHistory.shift();room.dataset.idleHistory=JSON.stringify(idleHistory);}
    if(qaFeet&&now-lastFootPath>=50){lastFootPath=now;footPath.push({ms:now,mode:view.mode,phase:view.walkPhase,weight:view.weights.walk,yaw:view.yaw,hostX:rect.left+rect.width/2,host:targetHost===roomHost?'room':'mini',direction:room.dataset.direction,feet:samplePatch(rect)});if(footPath.length>700)footPath.shift();room.dataset.footPath=JSON.stringify(footPath);}
   }
   renderer.render(scene,camera);lastView=view;room.dataset.fann3dState=view.mode;
   // Restore unmodified animation so the additive motion never accumulates.
   if(head)head.quaternion.copy(baseHead);if(spine)spine.quaternion.copy(baseSpine);
   if(!room.classList.contains('fann-3d-ready')){room.classList.add('fann-3d-ready');mini.classList.add('fann-3d-ready');room.dataset.renderer='3d';mini.dataset.renderer='3d';}
   if(onFrame)onFrame({...view,modelScale:actor.scale.x,host:targetHost===roomHost?'room':'mini',x:sample?.x??null,height:sample?.height??null});
  }
  frame=requestAnimationFrame(render);return {dispose:fallback,debug:()=>lastView};
 }catch(error){if(location.hash.includes('footqa=1'))room.dataset.footError=String(error?.message||error);fallback();return null;}
}
