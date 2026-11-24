'use strict';
// Offline comparison only: an immobile actor enters the current settle/plant
// sequence at each phase. Fixed shoe vertices are sampled on the real GLB.
const {chromium}=require('playwright');
const fs=require('node:fs/promises');
const path=require('node:path');
const {createPreviewServer}=require('./preview-server.cjs');
(async()=>{
 const server=createPreviewServer();await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const browser=await chromium.launch({headless:true});
 try{
  const calibration=JSON.parse(await fs.readFile(path.join(__dirname,'calibration.json'),'utf8'));
  const page=await browser.newPage();await page.goto(`http://127.0.0.1:${server.address().port}/measure`);
  const result=await page.evaluate(async patches=>{
   const THREE=await import('/vendor/three.module.js'),{GLTFLoader}=await import('/vendor/GLTFLoader.js');
   const gltf=await new GLTFLoader().loadAsync('/fann-3d.glb'),model=gltf.scene;
   const box=new THREE.Box3().setFromObject(model),size=box.getSize(new THREE.Vector3()),center=box.getCenter(new THREE.Vector3());
   model.position.set(-center.x,-box.min.y,-center.z);
   const actor=new THREE.Group();actor.scale.setScalar(1.7/size.y);actor.rotation.y=Math.PI/2;actor.add(model);
   let mesh;model.traverse(o=>{if(o.isSkinnedMesh)mesh=o});
   const mixer=new THREE.AnimationMixer(model),walk=gltf.animations.find(a=>a.name==='Fann_Tech_Walk_InPlace'),idle=gltf.animations.find(a=>a.name==='Fann_Tech_Idle');
   const wa=mixer.clipAction(walk),ia=mixer.clipAction(idle);wa.play().setEffectiveTimeScale(0);ia.play().setEffectiveTimeScale(0);
   const point=side=>patches[side].reduce((v,i)=>v.add(mesh.getVertexPosition(i,new THREE.Vector3()).applyMatrix4(mesh.matrixWorld)),new THREE.Vector3()).multiplyScalar(1/patches[side].length);
   function pose(phase,weight){wa.time=(phase%1)*walk.duration;ia.time=0;wa.setEffectiveWeight(weight);ia.setEffectiveWeight(1-weight);mixer.update(0);actor.updateMatrixWorld(true);mesh.skeleton.update();return {Left:point('Left'),Right:point('Right')}}
   function run(start,advance){const first=pose(start,1);let max=0,total=0;for(let i=1;i<=50;i++){const t=i/50;const phase=t<=.5?start+advance*(1-Math.pow(1-t*2,3)):start+advance;const weight=t<=.5?1:Math.exp(-(t-.5)*.5/.12);const p=pose(phase,weight);for(const side of ['Left','Right']){const d=Math.abs(p[side].x-first[side].x);max=Math.max(max,d);total+=d;}}return {max,total};}
   const contacts=[14/32,30/32],rows=[];
   for(let i=0;i<32;i++){const phase=i/32,advance=Math.min(...contacts.map(p=>(p-phase+1)%1));rows.push({phase,advance,current:run(phase,advance),freeze:run(phase,0)});}
   return rows;
  },calibration.patch_indices);
  const summary={measured_at:new Date().toISOString(),scope:'fixed foot material point displacement during synthetic stationary settle, actor side-on; not a perceptual gait or ground-contact test',source_model_sha256:require('node:crypto').createHash('sha256').update(await fs.readFile(path.join(__dirname,'../../dist/fann-3d.glb'))).digest('hex'),rows:result};
  await fs.writeFile(path.join(__dirname,'stopping-experiment.json'),JSON.stringify(summary,null,2));
  const better=result.filter(r=>r.freeze.max<r.current.max).length;
  console.log(JSON.stringify({phases:result.length,freezeLowerMaximum:better,currentMeanMax:result.reduce((s,r)=>s+r.current.max,0)/result.length,freezeMeanMax:result.reduce((s,r)=>s+r.freeze.max,0)/result.length}));
 }finally{await browser.close();await new Promise(r=>server.close(r));}
})().catch(e=>{console.error(e.stack);process.exitCode=1});
