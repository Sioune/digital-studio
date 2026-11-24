'use strict';
const {chromium}=require('playwright'),fs=require('node:fs/promises'),path=require('node:path'),crypto=require('node:crypto');
const {createPreviewServer}=require('./preview-server.cjs');
(async()=>{const server=createPreviewServer();await new Promise(r=>server.listen(0,'127.0.0.1',r));const browser=await chromium.launch({headless:true});
 try{const page=await browser.newPage();await page.goto(`http://127.0.0.1:${server.address().port}/measure`);
  const patches=JSON.parse(await fs.readFile(path.join(__dirname,'calibration.json'),'utf8')).patch_indices;
  const rows=await page.evaluate(async patches=>{
   const THREE=await import('/vendor/three.module.js'),{GLTFLoader}=await import('/vendor/GLTFLoader.js'),{createFootLock}=await import('/candidate/foot-lock-candidate.js');
   await import('/candidate/stopping-controller-current.js');await import('/candidate/stopping-controller-freeze.js');
   const gltf=await new GLTFLoader().loadAsync('/fann-3d.glb'),model=gltf.scene,box=new THREE.Box3().setFromObject(model),size=box.getSize(new THREE.Vector3()),center=box.getCenter(new THREE.Vector3());
   model.position.set(-center.x,-box.min.y,-center.z);const actor=new THREE.Group();actor.scale.setScalar(1.7/size.y);actor.add(model);
   let mesh;model.traverse(o=>{if(o.isSkinnedMesh)mesh=o});const mixer=new THREE.AnimationMixer(model),walk=gltf.animations.find(a=>a.name==='Fann_Tech_Walk_InPlace'),idle=gltf.animations.find(a=>a.name==='Fann_Tech_Idle');
   const wa=mixer.clipAction(walk),ia=mixer.clipAction(idle);wa.play().setEffectiveTimeScale(0);ia.play().setEffectiveTimeScale(0);
   const stride=.8206634789589542*actor.scale.x/1.72,dt=.02;
   function pose(view){actor.rotation.y=view.yaw;wa.time=view.walkPhase*walk.duration;ia.time=view.idleTime%idle.duration;wa.setEffectiveWeight(view.weights.walk);ia.setEffectiveWeight(view.weights.idle);mixer.update(0);actor.updateMatrixWorld(true);mesh.skeleton.update();
    const result={};for(const side of ['Left','Right']){const p=patches[side].reduce((v,i)=>v.add(mesh.getVertexPosition(i,new THREE.Vector3()).applyMatrix4(mesh.matrixWorld)),new THREE.Vector3()).multiplyScalar(1/patches[side].length);result[side]={x:p.x,y:p.y,z:p.z};}return result;
   }
   function experiment(factory,phase,lockEnabled=false,rootCompensate=false){actor.position.set(0,0,0);const c=factory.createController({strideHeights:stride,contactPhases:[14/32,30/32]});let v;
    for(let i=0;i<30;i++)v=c.step({dt,departureDirection:'right'});
    const distance=stride*(1+phase)/64;
    for(let i=0;i<64;i++)v=c.step({dt,walkRequested:true,direction:'right',distanceHeights:distance});
    const before=v,base=pose(v),ground=base.Left.y<base.Right.y?'Left':'Right',lock=createFootLock({model,mesh,patches});if(lockEnabled)lock.begin();let maxGround=0,minHeight=Infinity,maxHeight=-Infinity,count=0,maxJointStep=0,maxJointDeviation=0,max3d=0,end=null,maxBodyOffset=0;
    const joints=mesh.skeleton.bones.filter(b=>b.name.endsWith(ground+'Leg')||b.name.endsWith(ground+'UpLeg'));
    for(let i=0;i<100;i++){v=c.step({dt,direction:'right'});if(rootCompensate)actor.position.set(0,0,0);let p=pose(v)[ground];if(rootCompensate){actor.position.set(base[ground].x-p.x,0,base[ground].z-p.z);maxBodyOffset=Math.max(maxBodyOffset,Math.hypot(actor.position.x,actor.position.z));p=pose(v)[ground];}if(lockEnabled){const original=joints.map(j=>j.quaternion.clone()),solved=lock.solve(1);p=solved;maxJointStep=Math.max(maxJointStep,solved.maxTurn);maxJointDeviation=Math.max(maxJointDeviation,...joints.map((j,k)=>j.quaternion.angleTo(original[k])));}maxGround=Math.max(maxGround,Math.abs(p.x-base[ground].x));max3d=Math.max(max3d,Math.hypot(p.x-base[ground].x,p.y-base[ground].y,p.z-base[ground].z));minHeight=Math.min(minHeight,p.y);maxHeight=Math.max(maxHeight,p.y);end={mode:v.mode,yaw:v.yaw};count++;if(v.mode==='idle')break;}
    return {startPhase:before.walkPhase,startWalkWeight:before.weights.walk,ground,initialHeight:base[ground].y,maxGroundX:maxGround,max3d,minHeight,maxHeight,stopFrames:count,maxJointStep,maxJointDeviation,maxBodyOffset,end};
   }
   return Array.from({length:32},(_,i)=>{const phase=i/32;return {phase,current:experiment(globalThis.FannStopCurrent,phase),freeze:experiment(globalThis.FannStopFreeze,phase),lock:experiment(globalThis.FannStopFreeze,phase,true),root:experiment(globalThis.FannStopFreeze,phase,false,true)}});
  },patches);
  if(rows.some(r=>Math.abs(r.current.startPhase-r.freeze.startPhase)>1e-8||Math.abs(r.current.startPhase-r.lock.startPhase)>1e-8||r.current.ground!==r.freeze.ground||r.current.ground!==r.lock.ground||!r.current.stopFrames||!r.freeze.stopFrames||!r.lock.stopFrames))throw Error('Inputs did not match or stop frames missing');
  const clear=rows.filter(r=>Math.abs(r.current.initialHeight)<.01),lower=clear.filter(r=>r.freeze.maxGroundX<r.current.maxGroundX).length,lockedLower=clear.filter(r=>r.lock.maxGroundX<r.freeze.maxGroundX).length;
  const model=await fs.readFile(path.join(__dirname,'../../dist/fann-3d.glb'));
  const out={at:new Date().toISOString(),model_sha256:crypto.createHash('sha256').update(model).digest('hex'),scope:'persistent experimental CCD foot target through settle, plant and turn to idle; stationary actor, 20ms simulated frames; matched starting phase; no contact guarantee or naturalness claim',clearSupportPhases:clear.length,lowerGroundDrift:lower,lockLowerThanFreeze:lockedLower,rows};
  await fs.writeFile(path.join(__dirname,'persistent-stance-comparison.json'),JSON.stringify(out,null,2));console.log(JSON.stringify({clearSupportPhases:clear.length,lockLowerThanFreeze:lockedLower,meanFreeze:clear.reduce((a,r)=>a+r.freeze.max3d,0)/clear.length,meanLock:clear.reduce((a,r)=>a+r.lock.max3d,0)/clear.length,maxJointDegrees:Math.max(...clear.map(r=>r.lock.maxJointDeviation))*180/Math.PI,minFootY:Math.min(...clear.map(r=>r.lock.minHeight))}));
 }finally{await browser.close();await new Promise(r=>server.close(r));}
})().catch(e=>{console.error(e.stack);process.exitCode=1});
