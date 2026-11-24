'use strict';
const {chromium}=require('playwright'),fs=require('node:fs/promises'),path=require('node:path');
const {createPreviewServer}=require('../fann-footplant-20261111/preview-server.cjs');
(async()=>{const server=createPreviewServer();await new Promise(r=>server.listen(0,'127.0.0.1',r));const browser=await chromium.launch({headless:true});
 try{const page=await browser.newPage();await page.goto(`http://127.0.0.1:${server.address().port}/measure`);
 const result=await page.evaluate(async()=>{
  const THREE=await import('/vendor/three.module.js'),{GLTFLoader}=await import('/vendor/GLTFLoader.js'),loader=new GLTFLoader();
  const [original,candidate]=await Promise.all([loader.loadAsync('/fann-3d.glb'),loader.loadAsync('/research/Fann-turn-clips-research.glb')]);
  function bones(scene){const m=new Map();scene.traverse(o=>{if(o.isBone)m.set(o.name,o)});return m}
  const a=bones(original.scene),b=bones(candidate.scene),names=[...a.keys()].filter(n=>b.has(n)).sort();
  function sample(gltf,name,fraction){const clip=gltf.animations.find(c=>c.name===name),mixer=new THREE.AnimationMixer(gltf.scene);if(!clip)throw Error('Missing '+name);const action=mixer.clipAction(clip);action.play();action.time=clip.duration*fraction;mixer.update(0);gltf.scene.updateMatrixWorld(true);return {duration:clip.duration,values:bones(gltf.scene)}}
  const comparisons=[];
  for(const name of ['Fann_Tech_Idle','Fann_Tech_Walk_InPlace','Fann_Talk'])for(const fraction of [0,.25,.5,.75,.99]){
   const p=sample(original,name,fraction),q=sample(candidate,name,fraction);let maxPosition=0,maxAngle=0;
   for(const n of names){const x=p.values.get(n),y=q.values.get(n);maxPosition=Math.max(maxPosition,x.getWorldPosition(new THREE.Vector3()).distanceTo(y.getWorldPosition(new THREE.Vector3())));maxAngle=Math.max(maxAngle,x.getWorldQuaternion(new THREE.Quaternion()).angleTo(y.getWorldQuaternion(new THREE.Quaternion())));}
   comparisons.push({name,fraction,originalDuration:p.duration,candidateDuration:q.duration,maxBoneWorldPositionDelta:maxPosition,maxBoneWorldAngleDelta:maxAngle});
  }
  return {sourceBones:a.size,candidateBones:b.size,matchedBones:names.length,animations:candidate.animations.map(x=>({name:x.name,duration:x.duration,tracks:x.tracks.length})),comparisons};
 });
 await fs.writeFile(path.join(__dirname,'turn-clips-verification.json'),JSON.stringify(result,null,2));
 console.log(JSON.stringify({sourceBones:result.sourceBones,candidateBones:result.candidateBones,matchedBones:result.matchedBones,animations:result.animations,maxPosition:Math.max(...result.comparisons.map(x=>x.maxBoneWorldPositionDelta)),maxAngle:Math.max(...result.comparisons.map(x=>x.maxBoneWorldAngleDelta))},null,2));
 }finally{await browser.close();await new Promise(r=>server.close(r));}
})().catch(e=>{console.error(e.stack);process.exitCode=1});
