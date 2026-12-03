import * as THREE from '/vendor/three.module.js';
import { GLTFLoader } from '/vendor/GLTFLoader.js';
import './daza-motion-controller.js';

const MODEL_URL='/candidates/daza-g/daza-g.glb';

export async function loadDazaModel(loader,url,isDisposed=()=>false,wait=()=>new Promise(r=>setTimeout(r,700))){
 try{return await loader.loadAsync(url)}catch(error){
  const status=error?.response?.status;
  const transient=(error instanceof TypeError&&/failed to fetch|networkerror|load failed/i.test(error.message))||status===408||status===429||status>=500&&status<=599;
  if(!transient||isDisposed())throw error;
  await wait();if(isDisposed())throw error;
  return loader.loadAsync(url);
 }
}

// Hair_Long only. The mesh, the vertex normals, and every other material stay
// as authored. Backfacing and grazing cards keep a dark-brown diffuse floor
// instead of crushing to black, and the cyan rim stays a thin edge.
function shadeDazaHair(model){
 const hairWrap=0.65,hairFloor=0.16,hairCool=0.08,hairLift=0.045,hairGate=0.42;
 model.traverse(node=>{
  if(!node.isMesh||node.name!=='Hair_Long')return;
  const materials=Array.isArray(node.material)?node.material:node.material?[node.material]:[];
  for(const material of materials){
   if(!material||!material.isMeshStandardMaterial)continue;
   material.metalness=0;
   material.customProgramCacheKey=()=>`hair-wrap-${hairWrap}-${hairFloor}-${hairCool}-${hairLift}-${hairGate}`;
   material.onBeforeCompile=shader=>{
    const needle='float dotNL = saturate( dot( geometryNormal, directLight.direction ) );\n\tvec3 irradiance = dotNL * directLight.color;';
    const body=`float rawNL = dot( geometryNormal, directLight.direction );
	float warm = step( directLight.color.g, directLight.color.r + 0.04 );
	float wrapped = saturate( ( rawNL + ${hairWrap.toFixed(3)} ) / ( 1.0 + ${hairWrap.toFixed(3)} ) );
	float hairNL = max( wrapped, ${hairFloor.toFixed(3)} );
	float edge = smoothstep( 0.08, 0.28, rawNL ) * ( 1.0 - smoothstep( 0.45, 0.75, rawNL ) );
	float cool = max( rawNL, 0.0 ) * mix( 0.0, ${hairCool.toFixed(3)}, edge );
	float specNL = warm > 0.5 ? max( rawNL, 0.0 ) : cool;
	vec3 irradiance = specNL * directLight.color;
	vec3 hairDiffuse = ( warm > 0.5 ? hairNL : cool ) * directLight.color;`;
    const tail='reflectedLight.directDiffuse += irradiance * BRDF_Lambert( material.diffuseContribution );';
    const tailBody=`reflectedLight.directDiffuse += hairDiffuse * BRDF_Lambert( material.diffuseContribution );
	if ( warm > 0.5 ) {
		float hole = 1.0 - smoothstep( -0.15, ${hairGate.toFixed(3)}, rawNL );
		reflectedLight.directDiffuse += hole * vec3( ${hairLift.toFixed(3)}, ${(hairLift*0.52).toFixed(3)}, ${(hairLift*0.26).toFixed(3)} );
	}`;
    const chunk=THREE.ShaderChunk.lights_physical_pars_fragment;
    if(!chunk.includes(needle)||!chunk.includes(tail))return;
    const patched=chunk.replace(needle,body).replace(tail,tailBody);
    shader.fragmentShader=shader.fragmentShader.replace('#include <lights_physical_pars_fragment>',patched);
   };
   material.needsUpdate=true;
  }
 });
}

export function createDazaObservationLayer(model,actor){
 const names=[];model.traverse(o=>{if(o.isBone)names.push(o.name)});
 const resolved=globalThis.DazaMotionController.resolveBones(names);
 const gesture=globalThis.DazaMotionController.resolveGestureBones(names);
 const bones={};model.traverse(o=>{if(!o.isBone)return;for(const [key,name] of Object.entries(gesture))if(name&&o.name===name)bones[key]=o;});
 const space=actor||model;
 const saved=new Map(),parentWorld=new Map(),inverse=new THREE.Quaternion(),rotation=new THREE.Quaternion(),axis=new THREE.Vector3();
 function rotate(bone,x,y,z,angle,character){
  if(!bone?.parent||!angle)return;
  const basis=parentWorld.get(bone.parent);
  inverse.copy(basis||bone.parent.getWorldQuaternion(inverse)).invert();
  axis.set(x,y,z);
  if(character)axis.applyQuaternion(space.quaternion);
  axis.applyQuaternion(inverse).normalize();
  bone.quaternion.premultiply(rotation.setFromAxisAngle(axis,angle));
 }
 return {bones:resolved,gesture,withPose(pose,draw){
  for(const bone of Object.values(bones))if(bone)saved.set(bone,bone.quaternion.clone());
  model.updateMatrixWorld(true);
  parentWorld.clear();
  for(const bone of Object.values(bones))if(bone?.parent&&!parentWorld.has(bone.parent))parentWorld.set(bone.parent,bone.parent.getWorldQuaternion(new THREE.Quaternion()));
  try{
   const angles=globalThis.DazaMotionController.poseAngles(pose);
   rotate(bones.spine,0,0,1,pose.spineRoll||0,false);
   rotate(bones.head,0,1,0,(pose.headLead||0)+(pose.headYaw||0),false);
   rotate(bones.head,1,0,0,pose.headPitch||0,false);
   rotate(bones.spine,1,0,0,angles.spineX||0,true);
   rotate(bones.clavicleR,0,0,1,-(angles.clavicle||0),true);
   rotate(bones.clavicleL,0,0,1,angles.clavicle||0,true);
   rotate(bones.head,1,0,0,angles.headX||0,true);
   rotate(bones.head,0,0,1,angles.headZ||0,true);
   rotate(bones.upperR,-1,0,0,angles.upperR||0,true);
   rotate(bones.upperR,0,0,1,angles.upperRIn||0,true);
   rotate(bones.lowerR,-1,0,0,angles.lowerR||0,true);
   rotate(bones.upperL,-1,0,0,angles.upperL||0,true);
   rotate(bones.upperL,0,0,1,-(angles.upperLIn||0),true);
   rotate(bones.lowerL,-1,0,0,angles.lowerL||0,true);
   return draw();
  }finally{for(const [bone,quaternion] of saved)bone.quaternion.copy(quaternion);saved.clear();parentWorld.clear();}
 }};
}

function collectJaw(model){
 const targets=[];
 model.traverse(object=>{
  if(!object.isMesh)return;
  object.frustumCulled=false;
  object.castShadow=false;
  object.receiveShadow=false;
  const index=object.morphTargetDictionary?.jawOpen;
  if(index!==undefined)targets.push({mesh:object,index});
 });
 return targets;
}

function frameCamera(camera,mode,aspect){
 const close=mode==='closeup';
 if(close){
  camera.position.set(0.05,1.22,2.2);
  camera.lookAt(0,1.02,0);
  camera.top=0.78;camera.bottom=-0.78;
 }else{
  camera.position.set(0.08,1.28,3.55);
  camera.lookAt(0,0.84,0);
  camera.top=0.86;camera.bottom=-0.86;
 }
 const span=camera.top,ratio=aspect>0?aspect:2/3;
 camera.left=-span*ratio;camera.right=span*ratio;
 camera.near=0.05;camera.far=40;
 camera.updateProjectionMatrix();
}

// Same mount contract as the studio renderer: DOM travel stays outside,
// and onFrame.departureReady releases the container after the procedural turn.
export async function mountDaza3D({room,mini,board,isPaused,isAmbientPaused=isPaused,modelUrl=MODEL_URL,onFrame,onUnavailable}){
 let renderer,frame=0,disposed=false,resizeObserver,messageObserver,model,mixer;
 const miniBox=document.createElementNS('http://www.w3.org/2000/svg','foreignObject');
 for(const [name,value]of Object.entries({x:0,y:644,width:66,height:123,'pointer-events':'none'}))miniBox.setAttribute(name,value);
 const miniHost=document.createElement('div');miniHost.className='fann-3d-mini-host';miniBox.append(miniHost);mini.append(miniBox);
 const roomHost=document.createElement('div');roomHost.className='fann-3d-room-host';room.append(roomHost);
 let lastView=null;
 function fallback(){
  if(disposed)return;disposed=true;cancelAnimationFrame(frame);resizeObserver?.disconnect();messageObserver?.disconnect();
  room.classList.remove('fann-3d-ready');mini.classList.remove('fann-3d-ready');delete room.dataset.renderer;delete mini.dataset.renderer;delete room.dataset.fann3dState;
  roomHost.remove();miniBox.remove();mixer?.stopAllAction();model?.traverse(o=>{o.geometry?.dispose();for(const material of Array.isArray(o.material)?o.material:o.material?[o.material]:[]){for(const value of Object.values(material))if(value?.isTexture)value.dispose();material.dispose();}});renderer?.dispose();
  onUnavailable?.();
 }
 try{
  renderer=new THREE.WebGLRenderer({alpha:true,antialias:true,powerPreference:'high-performance',preserveDrawingBuffer:true});
  renderer.setClearColor(0x000000,0);
  renderer.outputColorSpace=THREE.SRGBColorSpace;
  if(THREE.ACESFilmicToneMapping!=null){renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.08;}
  renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,2));
  renderer.domElement.className='fann-3d-canvas';
  let contextLost=false;
  renderer.domElement.addEventListener('webglcontextlost',event=>{event.preventDefault();contextLost=true;room.dataset.dazaWebgl='lost';});
  renderer.domElement.addEventListener('webglcontextrestored',()=>{
   contextLost=false;room.dataset.dazaWebgl='restored';
   model?.traverse(node=>{const materials=Array.isArray(node.material)?node.material:node.material?[node.material]:[];for(const material of materials)material.needsUpdate=true;});
   renderer.resetState?.();
  });
  const gltf=await loadDazaModel(new GLTFLoader(),modelUrl,()=>disposed);if(disposed)return null;
  const mapped=globalThis.DazaMotionController.mapClips(gltf.animations.map(clip=>clip.name));
  const clips={
   idle:gltf.animations.find(clip=>clip.name===mapped.idle),
   walk:gltf.animations.find(clip=>clip.name===mapped.walk),
   greet:mapped.greet?gltf.animations.find(clip=>clip.name===mapped.greet):null,
   think:mapped.think?gltf.animations.find(clip=>clip.name===mapped.think):null,
   talk:mapped.talk?gltf.animations.find(clip=>clip.name===mapped.talk):null,
   point:mapped.point?gltf.animations.find(clip=>clip.name===mapped.point):null,
   sorry:mapped.sorry?gltf.animations.find(clip=>clip.name===mapped.sorry):null,
   ack:mapped.ack?gltf.animations.find(clip=>clip.name===mapped.ack):null,
   ready:mapped.ready?gltf.animations.find(clip=>clip.name===mapped.ready):null,
  };
  if(!gltf.scene||!clips.idle||!clips.walk)throw Error('Missing required daza clips');
  model=gltf.scene;
  shadeDazaHair(model);
  model.updateMatrixWorld(true);
  const box=new THREE.Box3().setFromObject(model),size=box.getSize(new THREE.Vector3()),center=box.getCenter(new THREE.Vector3());
  if(!Number.isFinite(size.y)||size.y<=0)throw Error('Invalid model bounds');
  model.position.set(-center.x,-box.min.y,-center.z);
  const scene=new THREE.Scene(),actor=new THREE.Group();
  const scale=1.7/size.y;
  actor.scale.setScalar(scale);
  actor.rotation.y=Math.PI;
  actor.add(model);
  scene.add(actor);
  scene.add(new THREE.HemisphereLight(0xe7f6f2,0x243036,0.72));
  const key=new THREE.DirectionalLight(0xfff3e6,2.55);key.position.set(1.8,3.6,3.4);scene.add(key);
  const fill=new THREE.DirectionalLight(0xf7fbff,0.72);fill.position.set(-2.2,2.1,2.8);scene.add(fill);
  const rim=new THREE.DirectionalLight(0x3ed8cc,0.95);rim.position.set(-2.6,2.8,-2.4);scene.add(rim);
  const shadow=new THREE.Mesh(new THREE.CircleGeometry(0.34,40),new THREE.MeshBasicMaterial({color:0x021016,transparent:true,opacity:0.28,depthWrite:false}));
  shadow.rotation.x=-Math.PI/2;shadow.position.y=0.006;scene.add(shadow);
  const camera=new THREE.OrthographicCamera(-.7,.7,.9,-.9,.05,40);
  frameCamera(camera,'full',2/3);
  mixer=new THREE.AnimationMixer(model);
  const actions={
   idle:mixer.clipAction(clips.idle),
   walk:mixer.clipAction(clips.walk),
   greet:clips.greet?mixer.clipAction(clips.greet):null,
   think:clips.think?mixer.clipAction(clips.think):null,
   talk:clips.talk?mixer.clipAction(clips.talk):null,
   point:clips.point?mixer.clipAction(clips.point):null,
   sorry:clips.sorry?mixer.clipAction(clips.sorry):null,
   ack:clips.ack?mixer.clipAction(clips.ack):null,
   ready:clips.ready?mixer.clipAction(clips.ready):null,
  };
  for(const action of Object.values(actions))if(action){action.play();action.setEffectiveTimeScale(0);action.setEffectiveWeight(0);}
  if(actions.greet){actions.greet.setLoop(THREE.LoopOnce,1);actions.greet.clampWhenFinished=true;}
  actions.idle.setEffectiveWeight(1);mixer.update(0);
  const jawTargets=collectJaw(model);
  const calibration=globalThis.StudioDazaTravelTiming?.calibration;
  const stoppingPhases=Array.isArray(calibration?.stopping?.stop_phases)?calibration.stopping.stop_phases:undefined;
  const strideModel=calibration?.measured_model_forward_stride??1.2517;
  const cameraSpan=calibration?.camera_vertical_span??1.72;
  const controller=globalThis.DazaMotionController.createController({
   strideHeights:strideModel*scale/cameraSpan,
   greetDuration:2.4,
   contactPhases:stoppingPhases,
  });
  let targetHost=null,previousSample=null,last=performance.now(),speechSerial=0,speechDuration=1.6,lastSpeech='',lastBubble=null,greetSerial=0,answerSerial=0,queryAt=0,queryWatch=false,answerKind='',lastAnswerText='',answerPrimed=false,spokenBrief=0;
  const messages=document.querySelector('.fann-chat-messages');
  // 文字问答不再配音：朗读会先等整段合成，延迟远大于阅读本身。
  // 语音只在「语音通话」里使用（Seeduplex 实时双工）。
  const speech={speak:()=>({spoken:false,reason:'empty'}),cancel(){}};
  function readSpeech(){
   if(room.dataset.conversation!=='open')return;
   const bubbles=messages?.querySelectorAll('.fann-bubble:not(.user)'),bubble=bubbles?.length?bubbles[bubbles.length-1]:null,text=bubble?.textContent.trim()||'';
   if(!text||bubble===lastBubble&&text===lastSpeech||/^正在读取|^读取中/.test(text))return;
   lastBubble=bubble;lastSpeech=text;speechSerial++;speechDuration=Math.min(3.2,Math.max(1.2,text.length/18));
  }
  function assistantText(){
   const bubbles=messages?.querySelectorAll('.fann-bubble:not(.user):not(.fann-welcome)');
   return bubbles?.length?bubbles[bubbles.length-1].textContent.trim():'';
  }
  function liveSignals(now){
   const chat=document.querySelector('.fann-chat');
   const live=document.querySelector('#studio-mode')?.value!=='demo';
   const open=room.dataset.conversation==='open';
   const querying=live&&open&&chat?.dataset.presence==='querying';
   let cancelSpeech=false,speak='';
   if(querying){
    if(!queryAt){queryAt=now;cancelSpeech=true;}
    queryWatch=true;
   }else queryAt=0;
   const elapsed=queryAt?(now-queryAt)/1000:0;
   const waiting=globalThis.DazaMotionController.queryFocus({querying,elapsed}).waiting;
   if(!answerPrimed){answerPrimed=true;lastAnswerText=assistantText();}
   if(!querying&&open){
    const text=assistantText();
    if(text&&!/^(?:正在读取|读取中)/.test(text)&&text!==lastAnswerText){
     lastAnswerText=text;
     const kind=globalThis.DazaMotionController.answerKind(text);
     answerKind=kind==='model'||kind==='statistics'||kind==='unavailable'?kind:'';
     if(answerKind){
      answerSerial+=1;
      if(kind==='model'||kind==='statistics')speak=text;
     }
     queryWatch=false;
    }
   }
   if(querying)answerKind='';
   room.dataset.dazaAnswerKind=answerKind;
   return {waiting,querying,answerSerial,answerKind,speak,cancelSpeech};
  }
  if(messages){messageObserver=new MutationObserver(readSpeech);messageObserver.observe(messages,{childList:true,subtree:true,characterData:true});}
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  function syncHost(){
   const host=board.classList.contains('open')&&room.isConnected?roomHost:miniHost;
   if(host!==targetHost){host.append(renderer.domElement);targetHost=host;previousSample=null;}
   const rect=host.getBoundingClientRect();
   if(rect.width&&rect.height){
    const width=Math.max(1,Math.round(rect.width)),height=Math.max(1,Math.round(rect.height)),old=renderer.getSize(new THREE.Vector2());
    if(old.x!==width||old.y!==height)renderer.setSize(width,height,false);
    frameCamera(camera,room.dataset.dazaCamera==='closeup'?'closeup':'full',width/height);
   }
  }
  resizeObserver=new ResizeObserver(syncHost);resizeObserver.observe(roomHost);resizeObserver.observe(miniHost);syncHost();
  const observationMotion=globalThis.DazaMotionController.createObservationMotion(),observationLayer=createDazaObservationLayer(model,actor);
  room.dataset.dazaModel='daza-g';
  room.dataset.dazaHeight=size.y.toFixed(4);
  room.dataset.dazaBones=(observationLayer.bones.head||'')+'/'+(observationLayer.bones.spine||'');
  room.dataset.dazaJaw=jawTargets.length?'jawOpen':'missing';
  let markedFrame=false;
  function render(now){
   if(disposed)return;frame=requestAnimationFrame(render);
   const lostNow=contextLost||renderer.getContext()?.isContextLost?.()===true;
   if(document.hidden||lostNow){last=now;previousSample=null;room.dataset.dazaAnimate='paused';if(lostNow){contextLost=true;room.dataset.dazaWebgl='lost';}return;}
   if(room.dataset.dazaWebgl==='lost'){room.dataset.dazaWebgl='restored';model?.traverse(node=>{const materials=Array.isArray(node.material)?node.material:node.material?[node.material]:[];for(const material of materials)material.needsUpdate=true;});renderer.resetState?.();}
   room.dataset.dazaAnimate='running';
   syncHost();
   const dt=Math.min(.08,Math.max(0,(now-last)/1000));last=now;
   const actorElement=targetHost===roomHost?room:mini,reference=actorElement.parentElement,rect=targetHost.getBoundingClientRect(),referenceRect=reference?.getBoundingClientRect();
   const sample=referenceRect&&rect.height>0?{x:rect.left+rect.width/2-referenceRect.left,height:rect.height}:null;
   const conversation=room.dataset.conversation==='open',ambientPaused=isAmbientPaused()===true;
   const distanceHeights=sample&&previousSample&&Math.abs(sample.height-previousSample.height)<sample.height*.02?(sample.x-previousSample.x)/sample.height:0;previousSample=sample;
   const departureDirection=room.dataset.motion==='turn'?room.dataset.direction:undefined;
   const parsedGreet=Number(room.dataset.dazaGreet||0);
   if(Number.isFinite(parsedGreet)&&parsedGreet!==greetSerial)greetSerial=parsedGreet;
   const faceUser=room.dataset.dazaFacing==='user'||room.dataset.dazaCamera==='closeup';
   const signals=liveSignals(now);
   const attend=Boolean(room.dataset.dazaAttentionStation)&&room.dataset.conversation!=='open'&&room.dataset.dazaGestureSource!=='preview'&&!room.dataset.dazaPreview;
   const briefSerial=Number(room.dataset.dazaBriefSerial||0);
   const view=controller.step({dt,walkRequested:room.dataset.motion==='walk'&&!isPaused(),departureDirection,distanceHeights,direction:room.dataset.direction,conversation,ambientPaused,reduced:reduced.matches,speechSerial,speechDuration,greetSerial,faceUser,mouthPreview:room.dataset.dazaMouth==='preview',waiting:signals.waiting,querying:signals.querying,answerSerial:signals.answerSerial,answerKind:signals.answerKind,briefSerial,gesturePreview:room.dataset.dazaPreview||'',previewSerial:Number(room.dataset.dazaPreviewSerial||0),attend});
   const briefing=Boolean(room.dataset.dazaBrief)&&!reduced.matches;
   if(reduced.matches){speech.cancel();if(room.dataset.dazaSpeech==='browser'||room.dataset.dazaSpeech==='server')room.dataset.dazaSpeech='idle';}
   else if(signals.cancelSpeech)speech.cancel();
   else if(!conversation&&!briefing){speech.cancel();if(room.dataset.dazaSpeech==='browser'||room.dataset.dazaSpeech==='server')room.dataset.dazaSpeech='idle';}
   if(conversation&&!reduced.matches&&signals.speak){
    const result=speech.speak(signals.speak);
    room.dataset.dazaSpeech=result.spoken?(result.reason==='server'?'server':'browser'):result.reason==='empty'?'idle':'unconfigured';
   }
   if(!reduced.matches&&view.plan?.brief&&view.pose==='point'&&spokenBrief!==briefSerial){
    spokenBrief=briefSerial;
    const result=speech.speak(room.dataset.dazaBrief||'');
    room.dataset.dazaSpeech=result.spoken?(result.reason==='server'?'server':'browser'):result.reason==='empty'?'idle':'unconfigured';
   }
   actor.rotation.y=view.yaw;
   for(const [name,action]of Object.entries(actions))if(action){
    action.setEffectiveWeight(view.weights[name]||0);
    const span=clips[name]?.duration||1;
    action.time=name==='walk'?view.walkPhase*span:name==='greet'?Math.min(span-0.0001,view.greetTime):name==='think'?view.thinkTime:name==='talk'?view.talkTime:name==='point'?Math.min(span-0.0001,view.pointTime||0):name==='sorry'?Math.min(span-0.0001,view.sorryTime||0):name==='ack'?Math.min(span-0.0001,view.ackTime||0):name==='ready'?Math.min(span-0.0001,view.readyTime||0):view.idleTime%span;
   }
   mixer.update(0);
   for(const item of jawTargets)if(item.mesh.morphTargetInfluences)item.mesh.morphTargetInfluences[item.index]=view.jaw;
   const observation=observationMotion.step({dt,mode:view.mode,paused:ambientPaused,reduced:reduced.matches,walkWeight:view.weights.walk,greetWeight:(view.weights.greet||0)+(view.weights.think||0)+(view.weights.talk||0),think:view.weights.think||0,nod:0});
   observationLayer.withPose({...observation,...view.overlay,headLead:!reduced.matches&&!ambientPaused?view.headLead:0},()=>renderer.render(scene,camera));
   lastView={...view,observation};room.dataset.fann3dState=view.mode;room.dataset.dazaGesture=view.pose||'';room.dataset.dazaGestureSource=view.gestureSource||'';room.dataset.dazaYaw=view.yaw.toFixed(3);room.dataset.dazaPhase=(view.walkPhase||0).toFixed(3);
   const weights=view.weights||{};
   room.dataset.dazaClip=(weights.talk||0)>.35?'Talk':(weights.think||0)>.35?'Think':(weights.greet||0)>.35?'Wave':(weights.point||0)>.35?'Point':(weights.sorry||0)>.35?'Shrug':(weights.ack||0)>.35?'Ack':(weights.ready||0)>.35?'Ready':(weights.walk||0)>.35?'Walk':'Idle';
   if(!room.classList.contains('fann-3d-ready')){room.classList.add('fann-3d-ready');mini.classList.add('fann-3d-ready');room.dataset.renderer='3d';mini.dataset.renderer='3d';}
   if(!markedFrame){markedFrame=true;globalThis.StudioDazaPerfInstrument?.markFirstFrame?.();}
   globalThis.StudioDazaPerfInstrument?.sampleFrame?.(dt,renderer.info);
   if(onFrame)onFrame({...lastView,modelScale:actor.scale.x,host:targetHost===roomHost?'room':'mini',x:sample?.x??null,height:sample?.height??null});
  }
  frame=requestAnimationFrame(render);
  return {dispose:fallback,debug:()=>lastView};
 }catch(error){console.error(error);fallback();return null;}
}

export const mountFann3D=mountDaza3D;
