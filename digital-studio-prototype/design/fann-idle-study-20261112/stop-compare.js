import * as THREE from '/vendor/three.module.js';
import {GLTFLoader} from '/vendor/GLTFLoader.js';
import {createFootLock} from '/foot-lock.js';
import '/current.js';
import '/freeze.js';
const status=document.querySelector('#status'),output=document.querySelector('#result');
try{
 const [cal,original,gltf]=await Promise.all([fetch('/calibration.json').then(r=>r.json()),fetch('/patches.json').then(r=>r.json()),new GLTFLoader().loadAsync('/model.glb')]);
 const patches=original.patch_indices,model=gltf.scene,box=new THREE.Box3().setFromObject(model),size=box.getSize(new THREE.Vector3()),center=box.getCenter(new THREE.Vector3());
 model.position.set(-center.x,-box.min.y,-center.z);const baseY=model.position.y,actor=new THREE.Group();actor.scale.setScalar(1.7/size.y);actor.add(model);
 let mesh;model.traverse(o=>{if(o.isSkinnedMesh)mesh=o});if(!mesh)throw Error('No skinned mesh');
 const mixer=new THREE.AnimationMixer(model),walk=gltf.animations.find(a=>a.name==='Fann_Tech_Walk_InPlace'),idle=gltf.animations.find(a=>a.name==='Fann_Tech_Idle');
 const wa=mixer.clipAction(walk),ia=mixer.clipAction(idle);wa.play().setEffectiveTimeScale(0);ia.play().setEffectiveTimeScale(0);
 const stride=cal.measured_model_forward_stride*actor.scale.x/1.72,contacts=cal.stopping.stop_phases,grid=cal.ground_idle_blend_grid;
 function ground(v){const w=Math.max(0,Math.min(1,v.weights.walk)),wi=Math.min(3,Math.floor(w*4)),wf=w*4-wi,p=((v.walkPhase%1)+1)%1*32,i=Math.floor(p),f=p-i,t=((v.idleTime/idle.duration%1)+1)%1*4,ti=Math.floor(t),tf=t-ti;const at=(g,k)=>grid.values[g][k][i]*(1-f)+grid.values[g][k][(i+1)%32]*f,blend=g=>at(g,wi)*(1-wf)+at(g,wi+1)*wf;return blend(ti)*(1-tf)+blend((ti+1)%4)*tf}
 function point(side){return patches[side].reduce((v,i)=>v.add(mesh.getVertexPosition(i,new THREE.Vector3()).applyMatrix4(mesh.matrixWorld)),new THREE.Vector3()).multiplyScalar(1/patches[side].length)}
 function pose(v){actor.rotation.y=v.yaw;model.position.y=baseY+ground(v);wa.time=v.walkPhase*walk.duration;ia.time=v.idleTime%idle.duration;wa.setEffectiveWeight(v.weights.walk);ia.setEffectiveWeight(v.weights.idle);mixer.update(0);actor.updateMatrixWorld(true);mesh.skeleton.update();return {Left:point('Left'),Right:point('Right')}}
 function experiment(factory,phase,kind){const dt=.02,c=factory.createController({strideHeights:stride,contactPhases:contacts});let v;for(let i=0;i<30;i++)v=c.step({dt,departureDirection:'right'});for(let i=0;i<64;i++)v=c.step({dt,walkRequested:true,direction:'right',distanceHeights:stride*(1+phase)/64});
  const start=v,initial=pose(v),side=initial.Left.y<initial.Right.y?'Left':'Right',anchor=initial[side].clone(),lock=createFootLock({model,mesh,patches});if(kind!=='none')lock.begin();
  const joints=mesh.skeleton.bones.filter(b=>b.name.endsWith(side+'Leg')||b.name.endsWith(side+'UpLeg'));let maxDrift=0,maxStep=0,release=0,maxAngle=0,last=anchor.clone(),frames=0,previous=joints.map(j=>j.quaternion.clone()),releaseFrames=0;
  for(let i=0;i<70;i++){v=c.step({dt,direction:'right'});let p=pose(v)[side],stopping=['settle','plant'].includes(v.mode);
   let saved=null;if(kind!=='none'){saved=joints.map(j=>j.quaternion.clone());if(stopping||kind==='release'){const weight=kind==='release'?(stopping?1:Math.max(0,1-(releaseFrames+1)/20)):['hold','smooth'].includes(kind)?1:v.mode==='settle'?1:Math.max(0,(v.weights.walk-.25)/.75);lock.solve(weight)}
    if(kind==='smooth'||kind==='release'){for(let k=0;k<joints.length;k++){previous[k].rotateTowards(joints[k].quaternion,1.5*dt);joints[k].quaternion.copy(previous[k])}actor.updateMatrixWorld(true);mesh.skeleton.update()}
    p=lock.point(side);maxAngle=Math.max(maxAngle,...joints.map((j,k)=>j.quaternion.angleTo(saved[k])))}
   const step=p.distanceTo(last);if(stopping){maxDrift=Math.max(maxDrift,Math.abs(p.x-anchor.x));maxStep=Math.max(maxStep,step);frames++}else{release=Math.max(release,step);releaseFrames++}last=p.clone();if(saved)joints.forEach((j,k)=>j.quaternion.copy(saved[k]));if(!stopping&&releaseFrames>=20)break;
  }
  return {phase:start.walkPhase,side,height:anchor.y,frames,releaseFrames,maxDrift,maxStep,release,maxAngle};
 }
 // Offset by half a sample to check phases not used in the initial comparison.
 const offset=new URLSearchParams(location.search).get('holdout')==='1'?.5:0;
 const rows=Array.from({length:32},(_,i)=>{const p=(i+offset)/32;return {phase:p,current:experiment(globalThis.FannStopCurrent,p,'none'),freeze:experiment(globalThis.FannStopFreeze,p,'none'),fade:experiment(globalThis.FannStopFreeze,p,'fade'),hold:experiment(globalThis.FannStopFreeze,p,'hold'),smooth:experiment(globalThis.FannStopFreeze,p,'smooth'),release:experiment(globalThis.FannStopFreeze,p,'release')}});
 if(rows.some(r=>['current','freeze','fade','hold','smooth','release'].some(k=>Math.abs(r[k].phase-r.current.phase)>1e-7||r[k].side!==r.current.side||!r[k].frames||r[k].releaseFrames!==20)))throw Error('Mismatched inputs or incomplete release');
 // Repeat representative phases in reverse strategy order to detect retained skeleton state.
 let orderDifference=0;
 for(const i of [31,25,20,15,10,5,0]){const p=(i+offset)/32,r=rows[i];for(const [k,factory,kind] of [['smooth',globalThis.FannStopFreeze,'smooth'],['hold',globalThis.FannStopFreeze,'hold'],['fade',globalThis.FannStopFreeze,'fade'],['freeze',globalThis.FannStopFreeze,'none'],['current',globalThis.FannStopCurrent,'none']]){const repeat=experiment(factory,p,kind);for(const metric of ['maxDrift','maxStep','release','maxAngle'])orderDifference=Math.max(orderDifference,Math.abs(repeat[metric]-r[k][metric]));}}
 const eligible=rows.filter(r=>Math.abs(r.current.height)<.01);const aggregate=k=>({count:eligible.length,driftMean:eligible.reduce((s,r)=>s+r[k].maxDrift,0)/eligible.length,stepMax:Math.max(...eligible.map(r=>r[k].maxStep)),releaseMax:Math.max(...eligible.map(r=>r[k].release)),angleMax:Math.max(...eligible.map(r=>r[k].maxAngle))});
 const result={scope:'Same model and stop phase, fixed 20ms simulated Three.js frames; stationary actor and low shoe patch, not real CSS motion or contact proof. All releases sample 20 frames.',holdout:offset!==0,eligible:eligible.length,freezeImproved:eligible.filter(r=>r.freeze.maxDrift<r.current.maxDrift-1e-8).length,freezeWorse:eligible.filter(r=>r.freeze.maxDrift>r.current.maxDrift+1e-8).length,orderDifference,current:aggregate('current'),freeze:aggregate('freeze'),fade:aggregate('fade'),hold:aggregate('hold'),smooth:aggregate('smooth'),release:aggregate('release'),rows};
 output.dataset.result=JSON.stringify(result);output.textContent=JSON.stringify({holdout:result.holdout,eligible:result.eligible,freezeImproved:result.freezeImproved,freezeWorse:result.freezeWorse,orderDifference,current:result.current,freeze:result.freeze,fade:result.fade,hold:result.hold,smooth:result.smooth,release:result.release},null,2);status.textContent='对照计算完成';
}catch(e){status.textContent='对照失败：'+String(e?.message||e)}
