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

export function createDazaObservationLayer(model){
 const names=[];model.traverse(o=>{if(o.isBone)names.push(o.name)});
 const resolved=globalThis.DazaMotionController.resolveBones(names);
 let head,spine;model.traverse(o=>{if(!o.isBone)return;if(o.name===resolved.head)head=o;if(o.name===resolved.spine)spine=o;});
 const baseHead=new THREE.Quaternion(),baseSpine=new THREE.Quaternion(),inverse=new THREE.Quaternion(),rotation=new THREE.Quaternion(),axis=new THREE.Vector3();
 function rotate(bone,x,y,z,angle){
  if(!bone?.parent||!angle)return;
  inverse.copy(bone.parent.getWorldQuaternion(inverse)).invert();
  axis.set(x,y,z).applyQuaternion(inverse).normalize();
  bone.quaternion.premultiply(rotation.setFromAxisAngle(axis,angle));
 }
 return {bones:resolved,withPose({headLead=0,headYaw=0,headPitch=0,spineRoll=0},draw){
  if(head)baseHead.copy(head.quaternion);if(spine)baseSpine.copy(spine.quaternion);
  try{
   rotate(spine,0,0,1,spineRoll);rotate(head,0,1,0,headLead+headYaw);rotate(head,1,0,0,headPitch);
   return draw();
  }finally{if(head)head.quaternion.copy(baseHead);if(spine)spine.quaternion.copy(baseSpine);}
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
  renderer.domElement.addEventListener('webglcontextlost',event=>{event.preventDefault();fallback();},{once:true});
  const gltf=await loadDazaModel(new GLTFLoader(),modelUrl,()=>disposed);if(disposed)return null;
  const mapped=globalThis.DazaMotionController.mapClips(gltf.animations.map(clip=>clip.name));
  const clips={
   idle:gltf.animations.find(clip=>clip.name===mapped.idle),
   walk:gltf.animations.find(clip=>clip.name===mapped.walk),
   greet:mapped.greet?gltf.animations.find(clip=>clip.name===mapped.greet):null,
  };
  if(!gltf.scene||!clips.idle||!clips.walk)throw Error('Missing required daza clips');
  model=gltf.scene;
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
  const actions={idle:mixer.clipAction(clips.idle),walk:mixer.clipAction(clips.walk),greet:clips.greet?mixer.clipAction(clips.greet):null};
  for(const action of Object.values(actions))if(action){action.play();action.setEffectiveTimeScale(0);action.setEffectiveWeight(0);}
  actions.idle.setEffectiveWeight(1);mixer.update(0);
  const jawTargets=collectJaw(model);
  const calibration=globalThis.StudioDazaTravelTiming?.calibration;
  const stoppingPhases=Array.isArray(calibration?.stopping?.stop_phases)?calibration.stopping.stop_phases:undefined;
  const strideModel=calibration?.measured_model_forward_stride??1.2101;
  const cameraSpan=calibration?.camera_vertical_span??1.72;
  const controller=globalThis.DazaMotionController.createController({
   strideHeights:strideModel*scale/cameraSpan,
   greetDuration:clips.greet?.duration||2.5833332538604736,
   contactPhases:stoppingPhases,
  });
  let targetHost=null,previousSample=null,last=performance.now(),speechSerial=0,speechDuration=1.6,lastSpeech='',lastBubble=null,greetSerial=0;
  const messages=document.querySelector('.fann-chat-messages');
  function readSpeech(){
   if(room.dataset.conversation!=='open')return;
   const bubbles=messages?.querySelectorAll('.fann-bubble:not(.user)'),bubble=bubbles?.length?bubbles[bubbles.length-1]:null,text=bubble?.textContent.trim()||'';
   if(!text||bubble===lastBubble&&text===lastSpeech||/^正在读取|^读取中/.test(text))return;
   lastBubble=bubble;lastSpeech=text;speechSerial++;speechDuration=Math.min(3.2,Math.max(1.2,text.length/18));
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
  const observationMotion=globalThis.DazaMotionController.createObservationMotion(),observationLayer=createDazaObservationLayer(model);
  room.dataset.dazaModel='daza-g';
  room.dataset.dazaHeight=size.y.toFixed(4);
  room.dataset.dazaBones=(observationLayer.bones.head||'')+'/'+(observationLayer.bones.spine||'');
  room.dataset.dazaJaw=jawTargets.length?'jawOpen':'missing';
  function render(now){
   if(disposed)return;frame=requestAnimationFrame(render);if(document.hidden){last=now;previousSample=null;return;}syncHost();
   const dt=Math.min(.08,Math.max(0,(now-last)/1000));last=now;
   const actorElement=targetHost===roomHost?room:mini,reference=actorElement.parentElement,rect=targetHost.getBoundingClientRect(),referenceRect=reference?.getBoundingClientRect();
   const sample=referenceRect&&rect.height>0?{x:rect.left+rect.width/2-referenceRect.left,height:rect.height}:null;
   const conversation=room.dataset.conversation==='open',ambientPaused=isAmbientPaused()===true;
   const distanceHeights=sample&&previousSample&&Math.abs(sample.height-previousSample.height)<sample.height*.02?(sample.x-previousSample.x)/sample.height:0;previousSample=sample;
   const departureDirection=room.dataset.motion==='turn'?room.dataset.direction:undefined;
   const parsedGreet=Number(room.dataset.dazaGreet||0);
   if(Number.isFinite(parsedGreet)&&parsedGreet!==greetSerial)greetSerial=parsedGreet;
   const faceUser=room.dataset.dazaFacing==='user'||room.dataset.dazaCamera==='closeup';
   const view=controller.step({dt,walkRequested:room.dataset.motion==='walk'&&!isPaused(),departureDirection,distanceHeights,direction:room.dataset.direction,conversation,ambientPaused,reduced:reduced.matches,speechSerial,speechDuration,greetSerial,faceUser,mouthPreview:room.dataset.dazaMouth==='preview'});
   actor.rotation.y=view.yaw;
   for(const [name,action]of Object.entries(actions))if(action){
    action.setEffectiveWeight(view.weights[name]||0);
    action.time=name==='walk'?view.walkPhase*clips.walk.duration:name==='greet'?Math.min(clips.greet.duration-0.0001,view.greetTime):view.idleTime%clips.idle.duration;
   }
   mixer.update(0);
   for(const item of jawTargets)if(item.mesh.morphTargetInfluences)item.mesh.morphTargetInfluences[item.index]=view.jaw;
   const observation=observationMotion.step({dt,mode:view.mode,paused:ambientPaused,reduced:reduced.matches,walkWeight:view.weights.walk,greetWeight:view.weights.greet});
   observationLayer.withPose({...observation,headLead:!reduced.matches&&!ambientPaused?view.headLead:0},()=>renderer.render(scene,camera));
   lastView={...view,observation};room.dataset.fann3dState=view.mode;room.dataset.dazaYaw=view.yaw.toFixed(3);room.dataset.dazaPhase=(view.walkPhase||0).toFixed(3);
   if(!room.classList.contains('fann-3d-ready')){room.classList.add('fann-3d-ready');mini.classList.add('fann-3d-ready');room.dataset.renderer='3d';mini.dataset.renderer='3d';}
   if(onFrame)onFrame({...lastView,modelScale:actor.scale.x,host:targetHost===roomHost?'room':'mini',x:sample?.x??null,height:sample?.height??null});
  }
  frame=requestAnimationFrame(render);
  return {dispose:fallback,debug:()=>lastView};
 }catch(error){console.error(error);fallback();return null;}
}

export const mountFann3D=mountDaza3D;
