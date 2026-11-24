'use strict';
const fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'../..');let code=fs.readFileSync(path.join(root,'dist/fann-3d.js'),'utf8');
const patches=JSON.parse(fs.readFileSync(path.join(__dirname,'formal-mesh-calibration.json'),'utf8')).patch_indices;
function once(a,b){if(!code.includes(a))throw Error('Source signature changed: '+a);code=code.replace(a,b)}
once(' let renderer,frame=0,disposed=false,resizeObserver,messageObserver,model,mixer;',` let renderer,frame=0,disposed=false,resizeObserver,messageObserver,model,mixer;
 const qaLoad=location.hash.includes('motionqa=1');if(qaLoad)globalThis.fannMotionQALoad='started';`);
once('  const gltf=await loadFannModel(new GLTFLoader(),modelUrl,()=>disposed);if(disposed)return null;',`  if(qaLoad)globalThis.fannMotionQALoad='loading-model';
  const gltf=await loadFannModel(new GLTFLoader(),modelUrl,()=>disposed);if(qaLoad)globalThis.fannMotionQALoad='model-loaded';if(disposed)return null;`);
once('  frame=requestAnimationFrame(render);return {dispose:fallback,debug:()=>lastView};',`  if(qaLoad)globalThis.fannMotionQALoad='render-scheduled';
  frame=requestAnimationFrame(render);return {dispose:fallback,debug:()=>lastView};`);
once('  const gaitCalibration=globalThis.StudioFannTravelTiming?.calibration;',`  // Research-only: overlay source turn limb rotations, excluding root/hips.
  // Existing route, yaw, task priorities, position and speech are unchanged.
  function limbs(name){const source=gltf.animations.find(c=>c.name===name);if(!source)return null;const tracks=source.tracks.filter(t=>/(Left|Right)(UpLeg|Leg|Foot|ToeBase|Shoulder|Arm|ForeArm|Hand)\\.quaternion$/.test(t.name));return tracks.length?new THREE.AnimationClip(name+'_limbs',source.duration,tracks):null;}
  const layers={left:limbs('Fann_Mocap_Turn_Left_Trial'),right:limbs('Fann_Mocap_Turn_Right_Trial')};
  if(!layers.left||!layers.right)throw Error('Research limb clips unavailable');
  const turnActions={left:mixer.clipAction(layers.left),right:mixer.clipAction(layers.right)};
  for(const action of Object.values(turnActions)){action.play();action.setEffectiveTimeScale(0);action.setEffectiveWeight(0);}
  let turnWeight=0,turnTime=0,turnSide='left',wasTurning=false;
  const gaitCalibration=globalThis.StudioFannTravelTiming?.calibration;`);
once('   mixer.update(0);\n   if(head',`   const turning=view.mode==='turn'&&!conversation&&!reduced.matches;
   if(!ambientPaused){if(turning&&!wasTurning){turnSide=view.headLead<0?'right':'left';turnTime=0;}if(turning)turnTime+=dt;turnWeight+=(Number(turning)-turnWeight)*(1-Math.exp(-dt/.12));wasTurning=turning;}
   for(const side of ['left','right']){const action=turnActions[side];action.time=Math.min(turnTime,layers[side].duration-.001);action.setEffectiveWeight(side===turnSide?turnWeight*.7:0);}
   room.dataset.researchTurn=turnWeight>.03?turnSide:'none';room.dataset.researchWeight=turnWeight.toFixed(3);
   mixer.update(0);
   if(head`);
once('  let head;model.traverse',`  // Opt-in local diagnostics: fixed sole vertices and the whole posed mesh.
  const qaEnabled=location.hash.includes('motionqa=1');
  const qaBoundsEnabled=location.hash.includes('boundsqa=1');
  const qaPatches=${JSON.stringify(patches)};
  let qaMesh,qaLast=0,qaBoundsLast=0,qaStats=null;model.traverse(o=>{if(o.isSkinnedMesh)qaMesh=o;});
  if(qaEnabled)globalThis.fannMotionQA=[];
  let head;model.traverse`);
once('   renderer.render(scene,camera);lastView=view;',`   if(qaEnabled&&targetHost===roomHost&&now-qaLast>=160&&qaMesh&&referenceRect){
    qaLast=now;scene.updateMatrixWorld(true);camera.updateMatrixWorld(true);
    const project=p=>{const q=p.clone().project(camera);return {x:rect.left+(q.x+1)*rect.width/2,y:rect.top+(1-q.y)*rect.height/2};};
    // Full skinned bounds are expensive; sample separately once per second.
    let extent=null;if(qaBoundsEnabled&&now-qaBoundsLast>=1000){qaBoundsLast=now;const b=new THREE.Box3().setFromObject(model,true),corners=[];
    for(const x of [b.min.x,b.max.x])for(const y of [b.min.y,b.max.y])for(const z of [b.min.z,b.max.z])corners.push(project(new THREE.Vector3(x,y,z)));
    extent={left:Math.min(...corners.map(p=>p.x)),right:Math.max(...corners.map(p=>p.x)),top:Math.min(...corners.map(p=>p.y)),bottom:Math.max(...corners.map(p=>p.y))};}
    const feet={};for(const side of ['Left','Right']){const ids=qaPatches[side],p=new THREE.Vector3();for(const id of ids)p.add(qaMesh.getVertexPosition(id,new THREE.Vector3()).applyMatrix4(qaMesh.matrixWorld));p.multiplyScalar(1/ids.length);feet[side]={...project(p),worldY:p.y};}
    const frames=globalThis.fannMotionQA;const qaSample={t:now,mode:view.mode,phase:view.walkPhase,walkWeight:view.weights.walk,turn:turnSide,turnWeight,yaw:view.yaw,feet,extent,room:{left:referenceRect.left,right:referenceRect.right,top:referenceRect.top,bottom:referenceRect.bottom},host:{left:rect.left,right:rect.right,top:rect.top,bottom:rect.bottom}};frames.push(qaSample);room.dataset.motionqa=JSON.stringify(qaSample);if(frames.length>1000)frames.shift();
    const stage=room.dataset.stage||'neutral',center=(rect.left+rect.right)/2;
    if(!qaStats||qaStats.stage!==stage)qaStats={stage,count:0,boundsCount:0,boundsOutside:0,maxOverflow:0,maxTurnWeight:0,maxWalkWeight:0,modes:{},firstX:center,lastX:center,firstT:now,lastT:now,maxGap:0};
    qaStats.count++;qaStats.modes[view.mode]=(qaStats.modes[view.mode]||0)+1;qaStats.maxTurnWeight=Math.max(qaStats.maxTurnWeight,turnWeight);qaStats.maxWalkWeight=Math.max(qaStats.maxWalkWeight,view.weights.walk);qaStats.maxGap=Math.max(qaStats.maxGap,now-qaStats.lastT);qaStats.lastX=center;qaStats.lastT=now;
    if(extent){const overflow=Math.max(0,referenceRect.left-extent.left,extent.right-referenceRect.right,referenceRect.top-extent.top,extent.bottom-referenceRect.bottom);qaStats.boundsCount++;if(overflow>0)qaStats.boundsOutside++;qaStats.maxOverflow=Math.max(qaStats.maxOverflow,overflow)}
    room.dataset.motionqaSummary=JSON.stringify(qaStats);
   }
   renderer.render(scene,camera);lastView=view;`);
once(' }catch{fallback();return null;}',' }catch(error){if(location.hash.includes("motionqa=1")){globalThis.fannMotionQAError=String(error?.stack||error);console.error("Fann research setup failed",error);}fallback();return null;}');
const out=path.join(__dirname,'layered-turn-renderer.js');fs.writeFileSync(out,code);console.log('Research renderer built: '+out);
