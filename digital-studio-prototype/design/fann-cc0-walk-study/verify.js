import * as THREE from '/vendor/three.module.js';
import {GLTFLoader} from '/vendor/GLTFLoader.js';
const out=document.querySelector('#result'),status=document.querySelector('#status');
try{
 const loader=new GLTFLoader(),[base,donor,candidate]=await Promise.all(['/base.glb','/donor.glb','/candidate.glb'].map(x=>loader.loadAsync(x)));
 function pose(gltf,name,t){const clip=gltf.animations.find(a=>a.name===name);if(!clip)throw Error('动作缺失 '+name);const mixer=new THREE.AnimationMixer(gltf.scene),action=mixer.clipAction(clip);action.play().setEffectiveTimeScale(0);action.time=t*clip.duration;mixer.update(0);gltf.scene.updateMatrixWorld(true);const bones=new Map();gltf.scene.traverse(o=>{if(o.isBone)bones.set(o.name,o)});return {mixer,bones,duration:clip.duration}}
 function compare(a,an,b,bn){let maxPosition=0,maxAngle=0,count=0;for(const phase of [0,.125,.25,.5,.75,.999]){const x=pose(a,an,phase),y=pose(b,bn,phase);for(const [name,bone] of x.bones){const other=y.bones.get(name);if(!other)continue;const p=bone.getWorldPosition(new THREE.Vector3()),q=other.getWorldPosition(new THREE.Vector3());maxPosition=Math.max(maxPosition,p.distanceTo(q));maxAngle=Math.max(maxAngle,bone.getWorldQuaternion(new THREE.Quaternion()).angleTo(other.getWorldQuaternion(new THREE.Quaternion())));count++}x.mixer.stopAllAction();y.mixer.stopAllAction()}return {count,maxPosition,maxAngle}}
 const result={walk:compare(donor,'Fann_CC0_FormalWalk_Research',candidate,'Fann_Tech_Walk_InPlace'),idle:compare(base,'Fann_Tech_Idle',candidate,'Fann_Tech_Idle'),talk:compare(base,'Fann_Talk',candidate,'Fann_Talk'),durations:candidate.animations.map(x=>({name:x.name,seconds:x.duration}))};
 out.textContent=JSON.stringify(result,null,2);status.textContent='检查完成';
}catch(e){status.textContent='检查失败：'+String(e?.message||e)}
