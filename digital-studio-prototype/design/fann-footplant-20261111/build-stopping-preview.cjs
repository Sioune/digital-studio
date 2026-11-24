'use strict';
const fs=require('node:fs/promises'),path=require('node:path');
const here=__dirname,root=path.resolve(here,'../..');
function replaceOnce(s,a,b){if(!s.includes(a))throw Error('Expected source changed: '+a);return s.replace(a,b)}
(async()=>{
 const calibration=JSON.parse(await fs.readFile(path.join(here,'calibration.json'),'utf8'));
 const source=await fs.readFile(path.join(root,'dist/fann-3d.js'),'utf8');
 const original=await fs.readFile(path.join(root,'dist/fann-motion-controller.js'),'utf8');
 for(const kind of ['current','freeze','ik']){
  const global='FannStop'+(kind==='current'?'Current':kind==='freeze'?'Freeze':'Ik');
  let controller=original.replaceAll('FannMotionController',global);
  if(kind!=='current')controller=replaceOnce(controller,'const advance=nextContact();','const advance=0;');
  await fs.writeFile(path.join(here,`stopping-controller-${kind}.js`),controller);
  let renderer=replaceOnce(source,"import './fann-motion-controller.js';",`import './stopping-controller-${kind}.js';\nimport {createFootMetrics} from './foot-metrics.js';`);
  if(kind==='ik')renderer=replaceOnce(renderer,"import {createFootMetrics} from './foot-metrics.js';","import {createFootMetrics} from './foot-metrics.js';\nimport {createFootLock} from './foot-lock-candidate.js';");
  renderer=renderer.replaceAll('globalThis.FannMotionController',`globalThis.${global}`);
  renderer=replaceOnce(renderer,'  let head;model.traverse',`  const footMetrics=createFootMetrics({model,camera,patches:${JSON.stringify(calibration.patch_indices)}});\n  let head;model.traverse`);
  if(kind==='ik'){
   renderer=replaceOnce(renderer,'  let head;model.traverse',`  let skinned;model.traverse(o=>{if(o.isSkinnedMesh)skinned=o});const footLock=createFootLock({model,mesh:skinned,patches:${JSON.stringify(calibration.patch_indices)}});let lockActive=false;\n  let head;model.traverse`);
   renderer=replaceOnce(renderer,'   mixer.update(0);\n   if(head',"   mixer.update(0);\n   if(['settle','plant'].includes(view.mode)){if(!lockActive){actor.updateMatrixWorld(true);const info=footLock.begin();lockActive=Math.abs(info.height)<.01;}if(lockActive)footLock.solve(view.mode==='settle'?1:Math.max(0,(view.weights.walk-.25)/.75));}else lockActive=false;\n   if(head");
  }
  renderer=replaceOnce(renderer,'if(onFrame)onFrame({...view,modelScale:',"if(onFrame)onFrame({...view,...footMetrics.sample({phase:view.walkPhase,walkWeight:view.weights.walk,yaw:view.yaw,anchorX:sample?.x||0,width:rect.width,height:rect.height}),modelScale:");
  await fs.writeFile(path.join(here,`stopping-renderer-${kind}.js`),renderer);
 }
 let html=await fs.readFile(path.join(here,'preview.html'),'utf8');
 html=html.replace('Fann · 支撑脚水平滑动比较','Fann · 停步动作对照');
 html=html.replace('同一模型、纹理、动作、机位、2.2 秒 CSS 位移；只改变距离驱动步相的步幅。没有把腿停住来制造“锁脚”。','同一人物和路程，比较现有收步与支撑脚约束；此页仅用于动作实验。');
 html=html.replace('正式步幅 .71 host 高度 / 周期','当前正式收步').replace('实测步幅 ≈ .813 host 高度 / 周期','实验：固定相位及支撑脚约束');
 html=replaceOnce(html,"import {mountFann3D as baseline} from '/candidate/fann-3d-baseline-measured.js';import {mountFann3D as candidate} from '/candidate/fann-3d-calibrated-measured.js';","import {mountFann3D as baseline} from '/candidate/stopping-renderer-current.js';import {mountFann3D as candidate} from '/candidate/stopping-renderer-ik.js';");
 await fs.writeFile(path.join(here,'stopping-preview.html'),html);
 console.log('Independent stopping comparison built from current renderer and model.');
})().catch(e=>{console.error(e.stack);process.exitCode=1});
