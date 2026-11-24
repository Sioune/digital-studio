'use strict';
const {chromium}=require('playwright'),fs=require('node:fs/promises'),path=require('node:path');const {createPreviewServer}=require('./preview-server.cjs');
(async()=>{const server=createPreviewServer();await new Promise(r=>server.listen(0,'127.0.0.1',r));const browser=await chromium.launch({headless:true,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
 try{const page=await browser.newPage();await page.goto('http://127.0.0.1:'+server.address().port+'/');await page.waitForFunction(()=>window.previewState?.ready);await page.evaluate(()=>window.preview.pause());
 const report=await page.evaluate(async()=>{
  const THREE=await import('/vendor/three.module.js'),{GLTFLoader}=await import('/vendor/GLTFLoader.js'),gltf=await new GLTFLoader().loadAsync('/candidate/Fann-motion-candidate.glb'),model=gltf.scene;
  let mesh;model.traverse(o=>{if(o.isSkinnedMesh)mesh=o;});const clip=gltf.animations.find(x=>x.name==='Fann_Tech_Walk_InPlace'),mixer=new THREE.AnimationMixer(model),action=mixer.clipAction(clip);action.play();action.setEffectiveTimeScale(0);const indices={};
  for(const side of ['Left','Right']){const joints=mesh.skeleton.bones.map((b,i)=>new RegExp(side+'(?:Foot|ToeBase)$').test(b.name)?i:-1).filter(i=>i>=0);const si=mesh.geometry.attributes.skinIndex,sw=mesh.geometry.attributes.skinWeight;indices[side]=[];for(let i=0;i<si.count;i++){let sum=0;for(let k=0;k<4;k++)if(joints.includes(si.getComponent(i,k)))sum+=sw.getComponent(i,k);if(sum>.5)indices[side].push(i);}}
  const points=[];for(let frame=0;frame<=32;frame++){action.time=clip.duration*frame/32;mixer.update(0);model.updateMatrixWorld(true);mesh.skeleton.update();const row={frame,phase:frame/32};for(const side of ['Left','Right']){let min=Infinity;for(const index of indices[side]){const v=mesh.getVertexPosition(index,new THREE.Vector3()).applyMatrix4(mesh.matrixWorld);min=Math.min(min,v.y);}row[side]=min;}points.push(row);}
  return {clip_duration:clip.duration,vertices:{left:indices.Left.length,right:indices.Right.length},points};
 });await fs.writeFile(path.join(__dirname,'runtime-contact-check.json'),JSON.stringify(report,null,2));console.log(JSON.stringify(report));
 }finally{await browser.close();await new Promise(r=>server.close(r));}})().catch(e=>{console.error(e.message);process.exitCode=1;});
