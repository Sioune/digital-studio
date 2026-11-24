'use strict';
const fs=require('node:fs/promises'),path=require('node:path');
(async()=>{
 const here=__dirname,root=path.resolve(here,'../..'),calibration=JSON.parse(await fs.readFile(path.join(here,'calibration.json'),'utf8')),source=await fs.readFile(path.join(root,'dist/fann-3d.js'),'utf8');
 const signature='strideHeights:.71';if(!source.includes(signature))throw Error('Source stride signature changed; inspect before building.');
 // Initialize the same vertical span used by syncHost before computing the
 // stride, including when the first host is temporarily hidden.
 const clean=source.replace('new THREE.OrthographicCamera(-.76,.76,1.22,-1.22','new THREE.OrthographicCamera(-.76,.76,.86,-.86').replace(signature,'strideHeights:'+calibration.measured_model_forward_stride+'*actor.scale.x/(camera.top-camera.bottom)');
 await fs.writeFile(path.join(here,'fann-3d-calibrated.js'),clean);
 await fs.copyFile(path.join(root,'dist/fann-motion-controller.js'),path.join(here,'fann-motion-controller.js'));
 for(const [name,code]of [['fann-3d-baseline-measured.js',source],['fann-3d-calibrated-measured.js',clean]]){
  let measured=code.replace("import './fann-motion-controller.js';","import './fann-motion-controller.js';\nimport {createFootMetrics} from './foot-metrics.js';");
  measured=measured.replace('  let head;model.traverse','  const footMetrics=createFootMetrics({model,camera,patches:'+JSON.stringify(calibration.patch_indices)+'});\n  let head;model.traverse');
  measured=measured.replace('if(onFrame)onFrame({...view,modelScale:actor.scale.x,','if(onFrame)onFrame({...view,...footMetrics.sample({phase:view.walkPhase,walkWeight:view.weights.walk,yaw:view.yaw,anchorX:sample?.x||0,width:rect.width,height:rect.height}),modelScale:actor.scale.x,');
  await fs.writeFile(path.join(here,name),measured);
 }
 console.log(JSON.stringify({modelStride:calibration.measured_model_forward_stride,strideHost:calibration.recommended_stride_host,files:3}));
})().catch(e=>{console.error(e.message);process.exitCode=1;});
