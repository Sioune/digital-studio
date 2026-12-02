'use strict';
require('./helpers/auto-panorama.cjs');
const listenBrowser=require('./helpers/listen-browser.cjs');
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {chromium}=require('playwright');const {createStudioServer}=require('../studio-server.cjs');

test('actual Fann rig keeps feet fixed and restores every added rotation including failed draws',{timeout:90000},async()=>{
 const server=createStudioServer();await listenBrowser(server);
 const browser=await chromium.launch({headless:true,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
 try{
  const page=await browser.newPage();
  await page.goto('http://127.0.0.1:'+server.address().port+'/fann-3d.js');
  const result=await page.evaluate(async()=>{
   const {createFannObservationLayer}=await import('/fann-3d.js'),THREE=await import('/vendor/three.module.js'),{GLTFLoader}=await import('/vendor/GLTFLoader.js');
   const gltf=await new GLTFLoader().loadAsync('/fann-3d.glb'),model=gltf.scene;
   const mixer=new THREE.AnimationMixer(model);mixer.clipAction(gltf.animations.find(c=>c.name==='Fann_Tech_Idle')).play();mixer.update(.5);
   let head,spine;const feet=[],bones=[];
   model.traverse(o=>{if(!o.isBone)return;bones.push(o);if(/Head$/.test(o.name))head=o;if(/Spine2$/.test(o.name))spine=o;if(/(?:Left|Right)(?:Foot|ToeBase)$/.test(o.name))feet.push(o);});
   model.updateMatrixWorld(true);
   const baseline=bones.map(b=>b.quaternion.toArray()),footPositions=feet.map(b=>b.getWorldPosition(new THREE.Vector3()).toArray()),headBase=head.quaternion.clone(),spineBase=spine.quaternion.clone();
   const soleVertices=[];
   model.traverse(mesh=>{
    if(!mesh.isSkinnedMesh)return;
    mesh.skeleton.update();const indices=mesh.geometry.attributes.skinIndex,weights=mesh.geometry.attributes.skinWeight;
    if(!indices||!weights)return;
    const footBones=new Set(mesh.skeleton.bones.map((b,i)=>/(?:Left|Right)(?:Foot|ToeBase)$/.test(b.name)?i:-1).filter(i=>i>=0));
    for(let i=0;i<indices.count;i++){
     let sum=0;for(let j=0;j<4;j++)if(footBones.has(indices.getComponent(i,j)))sum+=weights.getComponent(i,j);
     if(sum>.5){const p=mesh.getVertexPosition(i,new THREE.Vector3()).applyMatrix4(mesh.matrixWorld);soleVertices.push({mesh,index:i,base:p});}
    }
   });
   const layer=createFannObservationLayer(model);let headChange=0,spineChange=0,maxFootDrift=0;
   const observe=()=>{
    model.updateMatrixWorld(true);headChange=Math.max(headChange,head.quaternion.angleTo(headBase));spineChange=Math.max(spineChange,spine.quaternion.angleTo(spineBase));
    feet.forEach((b,i)=>{const p=b.getWorldPosition(new THREE.Vector3());maxFootDrift=Math.max(maxFootDrift,p.distanceTo(new THREE.Vector3().fromArray(footPositions[i])));});
   };
   for(let i=0;i<1200;i++)layer.withPose({headYaw:.1*Math.sin(i*.04),headPitch:.022,spineRoll:.014},observe);
   let maxSoleVertexDrift=0;
   layer.withPose({headYaw:.1,headPitch:.022,spineRoll:.014},()=>{
    model.updateMatrixWorld(true);const meshes=new Set(soleVertices.map(v=>v.mesh));for(const mesh of meshes)mesh.skeleton.update();
    for(const v of soleVertices){const p=v.mesh.getVertexPosition(v.index,new THREE.Vector3()).applyMatrix4(v.mesh.matrixWorld);maxSoleVertexDrift=Math.max(maxSoleVertexDrift,p.distanceTo(v.base));}
   });
   let threw=false;try{layer.withPose({headLead:.12,headYaw:.1,headPitch:.022,spineRoll:.014},()=>{throw Error('draw interrupted')});}catch{threw=true;}
   const unchanged=bones.every((b,i)=>b.quaternion.toArray().every((v,j)=>v===baseline[i][j]));
   return {boneCount:bones.length,feet:feet.length,headChange,spineChange,maxFootDrift,soleVertices:soleVertices.length,maxSoleVertexDrift,unchanged,threw};
  });
  assert.ok(result.boneCount>=53);assert.equal(result.feet,4);assert.ok(result.headChange>.08&&result.spineChange>.01);assert.ok(result.maxFootDrift<1e-10);assert.ok(result.unchanged&&result.threw);
  assert.ok(result.soleVertices>2000);assert.ok(result.maxSoleVertexDrift<1e-10);
  console.log(JSON.stringify(result));
 }finally{await browser.close();await new Promise(r=>server.close(r));}
});
