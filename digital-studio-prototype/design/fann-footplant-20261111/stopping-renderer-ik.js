import * as THREE from '/vendor/three.module.js';
import { GLTFLoader } from '/vendor/GLTFLoader.js';
import './stopping-controller-ik.js';
import {createFootMetrics} from './foot-metrics.js';
import {createFootLock} from './foot-lock-candidate.js';

// DOM positioning and task dispatch remain with the studio. This renderer
// reports when the body has finished turning before translation can resume.
export async function mountFann3D({room,mini,board,isPaused,isAmbientPaused=isPaused,modelUrl='/fann-3d.glb',onFrame,onUnavailable}){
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
  renderer=new THREE.WebGLRenderer({alpha:true,antialias:true,powerPreference:'low-power'});renderer.setClearColor(0x000000,0);renderer.outputColorSpace=THREE.SRGBColorSpace;renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,1.5));renderer.domElement.className='fann-3d-canvas';renderer.domElement.addEventListener('webglcontextlost',fallback,{once:true});
  const gltf=await new GLTFLoader().loadAsync(modelUrl);if(disposed)return null;
  const clips={idle:gltf.animations.find(x=>x.name==='Fann_Tech_Idle'),walk:gltf.animations.find(x=>x.name==='Fann_Tech_Walk_InPlace'),talk:gltf.animations.find(x=>x.name==='Fann_Talk')};
  if(!gltf.scene||!clips.idle||!clips.walk)throw Error('Missing required Fann clips');
  model=gltf.scene;const box=new THREE.Box3().setFromObject(model),size=box.getSize(new THREE.Vector3()),center=box.getCenter(new THREE.Vector3());if(!Number.isFinite(size.y)||size.y<=0)throw Error('Invalid model bounds');
  model.position.set(-center.x,-box.min.y,-center.z);
  const scene=new THREE.Scene(),actor=new THREE.Group();actor.scale.setScalar(1.7/size.y);actor.rotation.y=Math.PI;actor.add(model);scene.add(actor);
  scene.add(new THREE.HemisphereLight(0xf1fbff,0x596a76,2));const key=new THREE.DirectionalLight(0xffe2ba,2.4);key.position.set(2,4,4);scene.add(key);const rim=new THREE.DirectionalLight(0x76dbe6,1.2);rim.position.set(-3,2,-3);scene.add(rim);
  const camera=new THREE.OrthographicCamera(-.76,.76,.86,-.86,.01,50);camera.position.set(0,2.4,5);camera.lookAt(0,.85,0);
  mixer=new THREE.AnimationMixer(model);const actions={idle:mixer.clipAction(clips.idle),walk:mixer.clipAction(clips.walk),talk:clips.talk?mixer.clipAction(clips.talk):null};
  for(const action of Object.values(actions))if(action){action.play();action.setEffectiveTimeScale(0);action.setEffectiveWeight(0);}actions.idle.setEffectiveWeight(1);mixer.update(0);
  const gaitCalibration=globalThis.StudioFannTravelTiming?.calibration;
  // Measured sole-height crossover phases guide the transition back to idle.
  const stoppingPhases=Array.isArray(gaitCalibration?.stopping?.stop_phases)?gaitCalibration.stopping.stop_phases:undefined;
  const controller=globalThis.FannStopIk.createController({strideHeights:(gaitCalibration?.measured_model_forward_stride??0.8206634789589542)*actor.scale.x/(camera.top-camera.bottom),talkDuration:clips.talk?.duration||5,contactPhases:stoppingPhases});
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
  const footMetrics=createFootMetrics({model,camera,patches:{"Left":[3,4,35,41,45,47,51,53,54,55,56,57,58,63,64,65,67,68,69,70,71,72,73,98,100,256,840,842,844,852,855,856,1111,1115],"Right":[2903,2904,2906,2916,2945,2946,3856,19080]}});
  let skinned;model.traverse(o=>{if(o.isSkinnedMesh)skinned=o});const footLock=createFootLock({model,mesh:skinned,patches:{"Left":[3,4,35,41,45,47,51,53,54,55,56,57,58,63,64,65,67,68,69,70,71,72,73,98,100,256,840,842,844,852,855,856,1111,1115],"Right":[2903,2904,2906,2916,2945,2946,3856,19080]}});let lockActive=false;
  let head;model.traverse(o=>{if(o.isBone&&/Head$/.test(o.name))head=o;});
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
   if(['settle','plant'].includes(view.mode)){if(!lockActive){actor.updateMatrixWorld(true);const info=footLock.begin();lockActive=Math.abs(info.height)<.01;}if(lockActive)footLock.solve(view.mode==='settle'?1:Math.max(0,(view.weights.walk-.25)/.75));}else lockActive=false;
   if(head&&view.headLead&&!reduced.matches&&!ambientPaused){model.updateMatrixWorld(true);const parentRotation=head.parent.getWorldQuaternion(new THREE.Quaternion()).invert(),axis=new THREE.Vector3(0,1,0).applyQuaternion(parentRotation);head.quaternion.premultiply(new THREE.Quaternion().setFromAxisAngle(axis,view.headLead));}
   renderer.render(scene,camera);lastView=view;room.dataset.fann3dState=view.mode;
   if(!room.classList.contains('fann-3d-ready')){room.classList.add('fann-3d-ready');mini.classList.add('fann-3d-ready');room.dataset.renderer='3d';mini.dataset.renderer='3d';}
   if(onFrame)onFrame({...view,...footMetrics.sample({phase:view.walkPhase,walkWeight:view.weights.walk,yaw:view.yaw,anchorX:sample?.x||0,width:rect.width,height:rect.height}),modelScale:actor.scale.x,host:targetHost===roomHost?'room':'mini',x:sample?.x??null,height:sample?.height??null});
  }
  frame=requestAnimationFrame(render);return {dispose:fallback,debug:()=>lastView};
 }catch{fallback();return null;}
}
