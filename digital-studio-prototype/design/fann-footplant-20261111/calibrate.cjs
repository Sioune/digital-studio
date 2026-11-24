'use strict';
const {chromium}=require('playwright'),fs=require('node:fs/promises'),path=require('node:path'),crypto=require('node:crypto');const {createPreviewServer}=require('./preview-server.cjs');
(async()=>{const server=createPreviewServer();await new Promise(r=>server.listen(0,'127.0.0.1',r));const browser=await chromium.launch({headless:true});
 try{const page=await browser.newPage();await page.goto('http://127.0.0.1:'+server.address().port+'/measure');
 const result=await page.evaluate(async()=>{
  const THREE=await import('/vendor/three.module.js'),{GLTFLoader}=await import('/vendor/GLTFLoader.js'),gltf=await new GLTFLoader().loadAsync('/fann-3d.glb'),model=gltf.scene;
  const bounds=new THREE.Box3().setFromObject(model),size=bounds.getSize(new THREE.Vector3()),center=bounds.getCenter(new THREE.Vector3());model.position.set(-center.x,-bounds.min.y,-center.z);
  const actor=new THREE.Group();actor.scale.setScalar(1.7/size.y);actor.add(model);
  const camera=new THREE.OrthographicCamera(-.86*2/3,.86*2/3,.86,-.86,.01,50);camera.position.set(0,2.4,5);camera.lookAt(0,.85,0);camera.updateMatrixWorld(true);
  let mesh;model.traverse(o=>{if(o.isSkinnedMesh)mesh=o;});const mixer=new THREE.AnimationMixer(model),walk=gltf.animations.find(a=>a.name==='Fann_Tech_Walk_InPlace'),idle=gltf.animations.find(a=>a.name==='Fann_Tech_Idle'),wa=mixer.clipAction(walk),ia=mixer.clipAction(idle);wa.play().setEffectiveTimeScale(0);ia.play().setEffectiveTimeScale(0);
  function pose(frame,standing=false,yaw=Math.PI/2){actor.rotation.y=yaw;wa.setEffectiveWeight(standing?0:1);ia.setEffectiveWeight(standing?1:0);wa.time=frame/32*walk.duration;ia.time=0;mixer.update(0);actor.updateMatrixWorld(true);mesh.skeleton.update();}
  function point(i){return mesh.getVertexPosition(i,new THREE.Vector3()).applyMatrix4(mesh.matrixWorld)}
  function projected(i){const p=point(i);return p.clone().project(camera)}
  function bodyHeight(yaw){pose(0,true,yaw);let min=Infinity,max=-Infinity;for(let i=0;i<mesh.geometry.attributes.position.count;i++){const y=projected(i).y;min=Math.min(min,y);max=Math.max(max,y);}return (max-min)/2;}
  const bodyRatio={front:bodyHeight(0),side:bodyHeight(Math.PI/2),back:bodyHeight(Math.PI)};
  const footIndices={};for(const side of ['Left','Right']){const joints=mesh.skeleton.bones.map((b,i)=>new RegExp(side+'(?:Foot|ToeBase)$').test(b.name)?i:-1).filter(i=>i>=0),si=mesh.geometry.attributes.skinIndex,sw=mesh.geometry.attributes.skinWeight;footIndices[side]=[];for(let i=0;i<si.count;i++){let sum=0;for(let k=0;k<4;k++)if(joints.includes(si.getComponent(i,k)))sum+=sw.getComponent(i,k);if(sum>.5)footIndices[side].push(i);}}
  const patches={},data={};
  for(const [side,frames,reference]of [['Left',[4,5,6,7],5],['Right',[20,21,22,23,24],22]]){
   pose(reference);const min=Math.min(...footIndices[side].map(i=>point(i).y));let indices=footIndices[side].filter(i=>point(i).y<min+.001*actor.scale.x);
   for(const frame of frames){pose(frame);const ground=Math.min(...footIndices[side].map(i=>point(i).y));indices=indices.filter(i=>point(i).y<ground+.003*actor.scale.x);}
   patches[side]=indices;const values=[];
   for(const frame of frames){pose(frame);const v=indices.reduce((sum,i)=>sum.add(point(i)),new THREE.Vector3()).multiplyScalar(1/indices.length),ndc=v.clone().project(camera);values.push({frame,time:frame/32*walk.duration,phase:frame/32,x:v.x,y:v.y,z:v.z,projected_x_host:ndc.x*(2/3)/2});}
   const meanT=values.reduce((a,b)=>a+b.time,0)/values.length,meanX=values.reduce((a,b)=>a+b.x,0)/values.length,slope=values.reduce((a,b)=>a+(b.time-meanT)*(b.x-meanX),0)/values.reduce((a,b)=>a+(b.time-meanT)**2,0);
   const strideHost=-slope*walk.duration/1.72;
   data[side]={fixed_material_vertices:indices.length,frames,values,backward_speed_world:slope,model_forward_stride:-slope/actor.scale.x*walk.duration,stride_host:strideHost,stride_body_front:strideHost/bodyRatio.front,baseline_slip_ratio:1-strideHost/.71};
  }
  const stride=(data.Left.stride_host+data.Right.stride_host)/2;
  return {model_height:size.y,actor_scale:actor.scale.x,camera_vertical_span:1.72,body_to_host:bodyRatio,walk_duration:walk.duration,measured_model_forward_stride:(data.Left.model_forward_stride+data.Right.model_forward_stride)/2,recommended_stride_host:stride,recommended_stride_body_front:stride/bodyRatio.front,flat_stance:data,patch_indices:patches};
 });
 const bytes=await fs.readFile(path.join(__dirname,'../../dist/fann-3d.glb'));result.source_model_sha256=crypto.createHash('sha256').update(bytes).digest('hex');result.measured_at=new Date().toISOString();await fs.writeFile(path.join(__dirname,'calibration.json'),JSON.stringify(result,null,2));const{patch_indices,...summary}=result;console.log(JSON.stringify(summary,null,2));
 }finally{await browser.close();await new Promise(r=>server.close(r));}})().catch(e=>{console.error(e.stack);process.exitCode=1;});
