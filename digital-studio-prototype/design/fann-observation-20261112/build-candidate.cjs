'use strict';
const fs=require('node:fs'),path=require('node:path');
const {createObservationMotion}=require('./observation.cjs');
const root=path.resolve(__dirname,'../..');
function replaceOnce(source,anchor,replacement){
 if(source.split(anchor).length!==2)throw Error('Inspect changed source before applying: '+anchor.slice(0,70));
 return source.replace(anchor,()=>replacement);
}
let controller=fs.readFileSync(path.join(root,'dist/fann-motion-controller.js'),'utf8');
controller=replaceOnce(controller,' return {createController};',createObservationMotion.toString()+'\n return {createController,createObservationMotion};');
fs.writeFileSync(path.join(__dirname,'candidate-controller.cjs'),controller);
let renderer=fs.readFileSync(path.join(root,'dist/fann-3d.js'),'utf8');
const helper=`
// Apply only for this draw. Restore even when rendering fails: animation tracks
// may leave unchanged bones untouched, so persisting offsets would accumulate.
export function createFannObservationLayer(model){
 let head,spine;model.traverse(o=>{if(o.isBone&&/Head$/.test(o.name))head=o;if(o.isBone&&/Spine2$/.test(o.name))spine=o;});
 const baseHead=new THREE.Quaternion(),baseSpine=new THREE.Quaternion(),inverse=new THREE.Quaternion(),rotation=new THREE.Quaternion(),axis=new THREE.Vector3();
 function rotate(bone,x,y,z,angle){
  if(!bone?.parent||!angle)return;
  inverse.copy(bone.parent.getWorldQuaternion(inverse)).invert();
  axis.set(x,y,z).applyQuaternion(inverse).normalize();
  bone.quaternion.premultiply(rotation.setFromAxisAngle(axis,angle));
 }
 return {withPose({headLead=0,headYaw=0,headPitch=0,spineRoll=0},draw){
  if(head)baseHead.copy(head.quaternion);if(spine)baseSpine.copy(spine.quaternion);
  try{
   rotate(spine,0,0,1,spineRoll);rotate(head,0,1,0,headLead+headYaw);rotate(head,1,0,0,headPitch);
   return draw();
  }finally{if(head)head.quaternion.copy(baseHead);if(spine)spine.quaternion.copy(baseSpine);}
 }};
}
`;
renderer=replaceOnce(renderer,'// DOM positioning and task dispatch remain with the studio.',helper+'\n// DOM positioning and task dispatch remain with the studio.');
renderer=replaceOnce(renderer,'  let head;model.traverse(o=>{if(o.isBone&&/Head$/.test(o.name))head=o;});','  const observationMotion=globalThis.FannMotionController.createObservationMotion(),observationLayer=createFannObservationLayer(model);');
const old=`   if(head&&view.headLead&&!reduced.matches&&!ambientPaused){model.updateMatrixWorld(true);const parentRotation=head.parent.getWorldQuaternion(new THREE.Quaternion()).invert(),axis=new THREE.Vector3(0,1,0).applyQuaternion(parentRotation);head.quaternion.premultiply(new THREE.Quaternion().setFromAxisAngle(axis,view.headLead));}
   renderer.render(scene,camera);lastView=view;room.dataset.fann3dState=view.mode;`;
const next=`   const observation=observationMotion.step({dt,mode:view.mode,paused:ambientPaused,reduced:reduced.matches,walkWeight:view.weights.walk,talkWeight:view.weights.talk});
   observationLayer.withPose({...observation,headLead:!reduced.matches&&!ambientPaused?view.headLead:0},()=>renderer.render(scene,camera));
   lastView={...view,observation};room.dataset.fann3dState=view.mode;`;
renderer=replaceOnce(renderer.replace(/\r\n/g,'\n'),old,next);
renderer=replaceOnce(renderer,'if(onFrame)onFrame({...view,modelScale:', 'if(onFrame)onFrame({...lastView,modelScale:');
fs.writeFileSync(path.join(__dirname,'candidate-renderer.js'),renderer);
console.log('Candidate ready; formal runtime unchanged.');
