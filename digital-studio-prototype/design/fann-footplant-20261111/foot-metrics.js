import * as THREE from '/vendor/three.module.js';
export function createFootMetrics({model,camera,patches,bodyRatio=.9990215824272621}){
 let mesh;model.traverse(o=>{if(o.isSkinnedMesh)mesh=o;});
 return {sample({phase,walkWeight,yaw,anchorX,width,height}){
  const feet={};for(const side of ['Left','Right']){
   const indices=patches[side],point=new THREE.Vector3();for(const i of indices)point.add(mesh.getVertexPosition(i,new THREE.Vector3()).applyMatrix4(mesh.matrixWorld));point.multiplyScalar(1/indices.length);const ndc=point.clone().project(camera);
   const range=side==='Left'?[4/32,7/32]:[20/32,24/32];
   feet[side]={screenX:anchorX+ndc.x*width/2,screenY:(1-ndc.y)*height/2,worldY:point.y,flat:walkWeight>.995&&Math.abs(Math.cos(yaw))<.02&&phase>=range[0]&&phase<=range[1]};
  }return {feet,bodyHeightPx:height*bodyRatio};
 }};
}
