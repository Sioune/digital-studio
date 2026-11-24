'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const http=require('node:http');
const fs=require('node:fs');
const path=require('node:path');
const {createStudioServer}=require('../studio-server.cjs');
const workspace=require('../dist/candidates/daza-g/daza-workspace.js');
const timing=require('../dist/candidates/daza-g/daza-travel-timing.js');
const motion=require('../dist/candidates/daza-g/daza-motion-controller.js');
const fannTiming=require('../dist/fann-travel-timing.js');

const SHA='9f1f1bf0d6349a2078e8d609f451d77bd5fa460feca32d78e5839e563afe8939';
const OUTFIT_SHA='5c7dafc993414785ffdfbc75fdce95812966718214e786213741ee3104049a86';
const SKIN_SHA='d366843ee7d9e9f37ec87a0e1c98c7f2e45573c08eeb80a51a6d9344e68cf288';
const root=path.join(__dirname,'..');

async function runServer(fn){
 const server=createStudioServer({getSnapshot:()=>({version:1,status:'ok',works:[]})});
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const port=server.address().port;
 const request=(url,options={})=>new Promise((resolve,reject)=>{
  const req=http.request({host:'127.0.0.1',port,path:url,method:options.method||'GET',headers:options.headers||{}},res=>{
   const chunks=[];res.on('data',chunk=>chunks.push(chunk));res.on('end',()=>{const bytes=Buffer.concat(chunks);resolve({status:res.statusCode,headers:res.headers,bytes});});
  });
  req.on('error',reject);req.end();
 });
 try{await fn(request,port);}finally{await new Promise(resolve=>server.close(resolve));}
}

test('daza clip mapping does not invent a talk clip or stack the skeletal turn',()=>{
 const mapped=motion.mapClips(['Idle','Walk','Turn','Greet']);
 assert.deepEqual({idle:mapped.idle,walk:mapped.walk,greet:mapped.greet,talk:mapped.talk,turn:mapped.turn},
  {idle:'Idle',walk:'Walk',greet:'Greet',talk:null,turn:null});
 assert.equal(mapped.missingTalk,true);
 assert.equal(mapped.usesSkeletalTurn,false);
 assert.equal(motion.mapClips(['Idle']).walk,null);
});

test('bone lookup prefers Head and spine_02, then Spine2',()=>{
 assert.deepEqual(motion.resolveBones(['pelvis','spine_02','Head','foot_l']),{head:'Head',spine:'spine_02'});
 assert.deepEqual(motion.resolveBones(['spine_02','Spine2','Head']),{head:'Head',spine:'spine_02'});
 assert.deepEqual(motion.resolveBones(['mixamorigSpine2','mixamorigHead']),{head:'mixamorigHead',spine:'mixamorigSpine2'});
 assert.deepEqual(motion.resolveBones(['pelvis','root']),{head:null,spine:null});
});

test('procedural yaw faces the user while jawOpen stays closed until speech or the preview',()=>{
 const controller=motion.createController({strideHeights:0.67,greetDuration:0.24,contactPhases:[0.21,0.51]});
 let view=controller.step({dt:0.05,conversation:true});
 assert.equal(view.mode,'greet');
 assert.ok(view.yaw<Math.PI-0.1);
 assert.equal(view.jaw,0);
 assert.equal(view.weights.talk,undefined);
 for(let i=0;i<30;i++)view=controller.step({dt:0.05,conversation:true});
 assert.ok(view.mode==='listen'||view.mode==='turn');
 assert.ok(view.weights.greet<0.5);
 view=controller.step({dt:0.05,conversation:true,speechSerial:1,speechDuration:1.2});
 view=controller.step({dt:0.08,conversation:true,speechSerial:1});
 assert.ok(view.jaw>0.04,'speaking should ease jawOpen open');
 const quiet=motion.createController();
 let closed=quiet.step({dt:0.1});
 closed=quiet.step({dt:0.1});
 assert.equal(closed.jaw,0);
 let mouth=quiet.step({dt:0.1,mouthPreview:true});
 mouth=quiet.step({dt:0.12,mouthPreview:true});
 assert.ok(mouth.jaw>0.05);
});

test('daza travel timing is calibrated from her in-place Walk, not copied from Fann',()=>{
 const calibration=timing.calibration;
 assert.equal(calibration.source_model_sha256,SHA);
 assert.equal(calibration.facing,'+Z');
 assert.equal(calibration.in_place,true);
 assert.deepEqual(calibration.root_translation,[0,0,0]);
 assert.equal(calibration.walk_duration,1.3333333730697632);
 assert.equal(calibration.measured_model_forward_stride,1.2101);
 assert.notEqual(calibration.measured_model_forward_stride,fannTiming.calibration.measured_model_forward_stride);
 assert.deepEqual(calibration.stopping.stop_phases,[0.2109375,0.5078125]);
 assert.ok(Math.abs(calibration.cadence_hz-1/calibration.walk_duration)<1e-9);
 const shared={fromCenterPx:100,targetCenterPx:460,hostHeightPx:400,bodyToHost:calibration.body_to_host.front,strideBodyHeights:calibration.recommended_stride_body_front,cadenceHz:calibration.cadence_hz};
 const dazaPlan=timing.plan(shared);
 const fannPlan=fannTiming.plan({...shared,bodyToHost:fannTiming.calibration.body_to_host.front,strideBodyHeights:fannTiming.calibration.recommended_stride_body_front,cadenceHz:0.72});
 assert.equal(dazaPlan.calibrated,true);
 assert.equal(dazaPlan.direction,'right');
 assert.notEqual(dazaPlan.durationMs,fannPlan.durationMs);
 assert.equal(timing.plan({}).calibrated,false);
});

test('workspace clamp keeps out-of-bounds targets, edges, resize, and talk transitions inside one floor',()=>{
 const wide={width:1400,height:780};
 const limits=workspace.roomCenterLimits(wide.width,wide.height);
 assert.ok(limits.ready);
 assert.equal(workspace.clampRoomPercent(limits.min,wide),limits.min);
 assert.equal(workspace.clampRoomPercent(limits.max,wide),limits.max);
 assert.equal(workspace.clampRoomPercent(limits.min-20,wide),limits.min);
 assert.equal(workspace.clampRoomPercent(limits.max+20,wide),limits.max);
 assert.equal(workspace.clampRoomPercent(50,wide),50);
 assert.ok(workspace.clampMiniCenterX(-100)>=workspace.PANORAMA.minX);
 assert.ok(workspace.clampMiniCenterX(4000)<=workspace.PANORAMA.maxX);
 assert.equal(workspace.containsRect(workspace.miniBounds(),workspace.miniBox(-100),0),true);
 let state=workspace.initialMotion(wide.width,wide.height);
 state=workspace.reduceMotion(state,{type:'walk',target:-80});
 assert.equal(state.mode,'walk');
 assert.equal(state.target,limits.min);
 state=workspace.reduceMotion(state,{type:'step',delta:500});
 assert.equal(state.center,limits.min);
 assert.ok(state.center<=state.bounds.max&&state.center>=state.bounds.min);
 state=workspace.reduceMotion(state,{type:'talk'});
 assert.equal(state.mode,'talk');
 assert.equal(state.conversation,true);
 assert.equal(state.target,state.center);
 state=workspace.reduceMotion(state,{type:'walk',target:90});
 assert.equal(state.mode,'talk','talk holds the current spot');
 state=workspace.reduceMotion(state,{type:'resize',width:420,height:860});
 assert.ok(state.center>=state.bounds.min&&state.center<=state.bounds.max);
 assert.ok(state.target>=state.bounds.min&&state.target<=state.bounds.max);
 const before=state.center;
 state=workspace.reduceMotion(state,{type:'close',resumeTarget:200});
 assert.equal(state.conversation,false);
 assert.equal(state.center,workspace.clampRoomPercent(before,{width:420,height:860}));
 assert.equal(state.target,state.bounds.max);
 assert.equal(state.mode,'walk');
 const floor=workspace.roomFloorRect({left:10,top:20,width:1000,height:500});
 assert.equal(floor.left,10+1000*workspace.ROOM_FLOOR.minX);
 assert.equal(floor.bottom,20+500*workspace.ROOM_FLOOR.maxY);
});

test('the preview route is independent and the official Fann entry is unchanged',async()=>{
 const fannSource=fs.readFileSync(path.join(root,'dist/fann-3d.js'),'utf8');
 const fannMotion=fs.readFileSync(path.join(root,'dist/fann-motion-controller.js'),'utf8');
 const fannTravel=fs.readFileSync(path.join(root,'dist/fann-travel-timing.js'),'utf8');
 assert.match(fannSource,/Fann_Tech_Idle/);
 assert.match(fannSource,/Fann_Tech_Walk_InPlace/);
 assert.doesNotMatch(fannSource,/daza-g/);
 assert.match(fannMotion,/FannMotionController/);
 assert.doesNotMatch(fannMotion,/DazaMotionController/);
 assert.match(fannTravel,/StudioFannTravelTiming/);
 assert.doesNotMatch(fannTravel,/daza-g/);
 const live=fs.readFileSync(path.join(root,'dist/live-mode.js'),'utf8');
 assert.match(live,/\/fann-3d\.js/);
 await runServer(async(request,port)=>{
  const official=await request('/');
  assert.equal(official.status,200);
  const html=official.bytes.toString('utf8');
  assert.equal(html.includes('data-candidate'),false);
  assert.equal(html.includes('daza-g'),false);
  assert.match(html,/src="\.\/fann-travel-timing\.js"/);
  assert.match(html,/src="\.\/live-mode\.js"/);
  const preview=await request('/preview/daza-g');
  assert.equal(preview.status,200);
  assert.match(preview.headers['content-type'],/^text\/html/);
  const page=preview.bytes.toString('utf8');
  assert.match(page,/data-candidate="daza-g"/);
  assert.match(page,/<base href="\/">/);
  assert.match(page,/src="\/candidates\/daza-g\/daza-preview\.js"/);
  assert.match(page,/src="\/candidates\/daza-g\/daza-travel-timing\.js"/);
  const previewScript=await request('/candidates/daza-g/daza-preview.js');
  assert.equal(previewScript.status,200);
  const previewSource=previewScript.bytes.toString('utf8');
  assert.match(previewSource,/独立候选预览（未替换正式 Fann）/);
  assert.match(previewSource,/\/candidates\/daza-g\/daza-avatar\.png/);
  const avatar=await request('/candidates/daza-g/daza-avatar.png');
  assert.equal(avatar.status,200);
  assert.equal(avatar.headers['content-type'],'image/png');
  assert.equal(avatar.bytes.subarray(0,8).toString('hex'),'89504e470d0a1a0a');
  assert.equal((await request('/preview/daza-g',{headers:{origin:'https://attacker.example'}})).status,403);
  const model=await request('/candidates/daza-g/daza-g.glb');
  assert.equal(model.status,200);
  assert.equal(model.headers['content-type'],'model/gltf-binary');
  assert.equal(model.headers.etag,'"'+OUTFIT_SHA+'"');
  assert.equal(model.bytes.length,16582116);
  assert.equal(model.bytes.toString('ascii',0,4),'glTF');
  const jsonLength=model.bytes.readUInt32LE(12);
  const metadata=JSON.parse(model.bytes.subarray(20,20+jsonLength).toString('utf8').trim());
  assert.deepEqual(metadata.animations.map(item=>item.name).sort(),['Greet','Idle','Turn','Walk']);
  assert.equal(metadata.images.every(image=>!image.uri&&image.bufferView!=null),true);
  const body=metadata.meshes.find(item=>item.name==='Superhero_Female');
  assert.deepEqual(body.primitives.map(item=>metadata.accessors[item.attributes.POSITION].count),[5886,1971,27,590]);
  const skinImage=metadata.images.find(image=>image.name==='T_Superhero_Female_Dark_BaseColor');
  const binStart=20+jsonLength+8;
  const skinView=metadata.bufferViews[skinImage.bufferView];
  const skin=model.bytes.subarray(binStart+(skinView.byteOffset||0), binStart+(skinView.byteOffset||0)+skinView.byteLength);
  assert.equal(require('node:crypto').createHash('sha256').update(skin).digest('hex'), SKIN_SHA);
  const cloth=metadata.materials.find(item=>item.name==='StudioCloth').pbrMetallicRoughness;
  assert.deepEqual(cloth.baseColorFactor,[1,1,1,1]);
  assert.equal(metadata.images[metadata.textures[cloth.baseColorTexture.index].source].name,'T_Daza_StudioCloth_FannPalette');
  assert.deepEqual(metadata.materials.find(item=>item.name==='SuitTrim').pbrMetallicRoughness.baseColorFactor,[0.552011,0.304987,0.116971,1]);
  const fannModel=await request('/fann-3d.glb');
  const fannMeta=JSON.parse(fannModel.bytes.subarray(20,20+fannModel.bytes.readUInt32LE(12)).toString('utf8').trim());
  assert.deepEqual(fannMeta.animations.map(item=>item.name).sort(),['Fann_Talk','Fann_Tech_Idle','Fann_Tech_Walk_InPlace']);
  assert.equal((await request('/candidates/daza-g/daza-motion-controller.js')).status,200);
  assert.equal((await request('/candidates/daza-g/../fann-3d.glb')).status,404);
  assert.equal((await request('/api/studio/live',{headers:{origin:`http://127.0.0.1:${port}`}})).status,200);
 });
});
