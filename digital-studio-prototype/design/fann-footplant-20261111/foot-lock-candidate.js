import * as THREE from '/vendor/three.module.js';

// Experimental two-joint CCD; called after the mixer has applied the pose.
// A fixed patch is used consistently across frames. This is not production IK.
export function createFootLock({model,mesh,patches}){
 const point=side=>patches[side].reduce((v,i)=>v.add(mesh.getVertexPosition(i,new THREE.Vector3()).applyMatrix4(mesh.matrixWorld)),new THREE.Vector3()).multiplyScalar(1/patches[side].length);
 const bone=name=>mesh.skeleton.bones.find(b=>b.name.endsWith(name));
 const chains=Object.fromEntries(['Left','Right'].map(s=>[s,[bone(s+'Leg'),bone(s+'UpLeg')]]));
 if(Object.values(chains).some(c=>c.some(b=>!b)))throw Error('Leg chain unavailable');
 let anchor=null,side=null;
 function begin(){model.updateMatrixWorld(true);mesh.skeleton.update();const l=point('Left'),r=point('Right');side=l.y<r.y?'Left':'Right';anchor=(side==='Left'?l:r).clone();return {side,height:anchor.y};}
 function solve(weight){
  if(!anchor||!side)return null;
  model.updateMatrixWorld(true);mesh.skeleton.update();const start=point(side),target=start.clone().lerp(anchor,THREE.MathUtils.clamp(weight,0,1));let maxTurn=0;
  for(let iteration=0;iteration<4;iteration++)for(const joint of chains[side]){
   model.updateMatrixWorld(true);mesh.skeleton.update();const pivot=joint.getWorldPosition(new THREE.Vector3()),eff=point(side).sub(pivot),goal=target.clone().sub(pivot);
   if(eff.lengthSq()<1e-12||goal.lengthSq()<1e-12)continue;
   const parentQ=joint.parent.getWorldQuaternion(new THREE.Quaternion()).invert();eff.applyQuaternion(parentQ).normalize();goal.applyQuaternion(parentQ).normalize();
   const q=new THREE.Quaternion().setFromUnitVectors(eff,goal),angle=2*Math.acos(Math.min(1,Math.abs(q.w)));
   if(angle>.18)q.identity().slerp(q,.18/angle);maxTurn=Math.max(maxTurn,Math.min(angle,.18));joint.quaternion.premultiply(q);
  }
  model.updateMatrixWorld(true);mesh.skeleton.update();const end=point(side);
  return {side,initialHeight:anchor.y,residual:end.distanceTo(anchor),x:end.x,y:end.y,z:end.z,maxTurn};
 }
 return {begin,solve,point};
}
