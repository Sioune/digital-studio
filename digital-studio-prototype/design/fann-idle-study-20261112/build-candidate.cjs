'use strict';
// Build an isolated renderer from the current official renderer; no assets or
// formal runtime are changed. The additive movements are intentionally small.
const fs=require('node:fs');
const path=require('node:path');
const root=path.resolve(__dirname,'../..');
const fixedPatches=JSON.parse(fs.readFileSync(path.join(root,'design/fann-footplant-20261111/calibration.json'),'utf8')).patch_indices;
let source=fs.readFileSync(path.join(root,'dist/fann-3d.js'),'utf8');
const mountMarker=" let renderer,frame=0,disposed=false,resizeObserver,messageObserver,model,mixer;";
if(!source.includes(mountMarker))throw Error('Renderer mount changed');
source=source.replace(mountMarker,`${mountMarker}
 const compareButton=document.createElement('button');compareButton.type='button';compareButton.className='fann-idle-compare';
 Object.assign(compareButton.style,{position:'fixed',top:'18px',left:'18px',zIndex:'30',padding:'9px 12px',color:'#e4f9f5',background:'#103b3def',border:'1px solid #88c7b5',borderRadius:'5px',cursor:'pointer'});
 function syncCompare(){const active=location.hash.includes('expressive=1');compareButton.textContent=active?'待机：明显 · 点击切换':'待机：轻微 · 点击切换';compareButton.setAttribute('aria-pressed',String(active));}
 compareButton.onclick=()=>{const p=new URLSearchParams(location.hash.slice(1));if(p.get('expressive')==='1')p.delete('expressive');else p.set('expressive','1');location.hash=p.toString();syncCompare()};syncCompare();board.append(compareButton);`);
source=source.replace('  roomHost.remove();miniBox.remove();', '  compareButton.remove();roomHost.remove();miniBox.remove();');
// Only the independent preview can opt into the stop experiment. Default
// behavior uses the exact same controller logic as the official runtime.
let motion=fs.readFileSync(path.join(root,'dist/fann-motion-controller.js'),'utf8');
const stopMarker='const advance=nextContact();state.stop=';
if(!motion.includes(stopMarker))throw Error('Stop controller changed');
motion=motion.replace(stopMarker,"const advance=location.hash.includes('stop=freeze')?0:nextContact();state.stop=");
const motionImport="import './fann-motion-controller.js';";
if(!source.includes(motionImport))throw Error('Controller import changed');
source=source.replace(motionImport,()=>motion);
const modelAnchor='  model=gltf.scene;const box=';
if(!source.includes(modelAnchor))throw Error('Model insertion point changed');
source=source.replace(modelAnchor,`  // Research only: reduce large upper-arm excursions toward the recorded
  // standing pose while retaining the walk cycle and all lower-body tracks.
  // The hash switch allows the same model and camera to be compared directly.
  if(!location.hash.includes('arms=0')){
   const walk=clips.walk.clone();let adjusted=0;
   for(const track of walk.tracks){
    if(!/(?:LeftArm|RightArm)\\.quaternion$/.test(track.name))continue;
    const resting=clips.idle.tracks.find(t=>t.name===track.name);
    if(!resting||resting.values.length<4)continue;
    const target=new THREE.Quaternion().fromArray(resting.values,0).normalize(),q=new THREE.Quaternion();
    for(let i=0;i<track.values.length;i+=4){q.fromArray(track.values,i).normalize().slerp(target,.55).toArray(track.values,i)}adjusted++;
   }
   if(location.hash.includes('idleqa=1'))room.dataset.armTracks=String(adjusted);
   clips.walk=walk;
  }
  model=gltf.scene;const box=`);
const marker="  function render(now){";
if(!source.includes(marker))throw Error('Renderer changed: inspect before rebuilding');
const positionAnchor='  model.position.set(-center.x,-box.min.y,-center.z);';
if(!source.includes(positionAnchor))throw Error('Model positioning changed');
source=source.replace(positionAnchor,positionAnchor+'\n  const baseModelY=model.position.y;');
source=source.replace(marker,()=>`  let spine, idleStrength=0, expressionStrength=location.hash.includes('expressive=1')?1.8:1, lastIdleSample=0, idleHistory=[];
  model.traverse(o=>{if(o.isBone&&/Spine2$/.test(o.name))spine=o;});
  const idleAxis=new THREE.Vector3(),idleInverse=new THREE.Quaternion(),idleRotation=new THREE.Quaternion(),baseHead=new THREE.Quaternion(),baseSpine=new THREE.Quaternion();
  let qaMesh=null,qaFeet=null;const qaPoint=new THREE.Vector3();
  const qaPatches=${JSON.stringify(fixedPatches)},qaCenter=new THREE.Vector3();let lastFootPath=0,footPath=[];
  if(location.hash.includes('footqa=1')){
   model.traverse(o=>{if(o.isSkinnedMesh&&o.geometry.attributes.skinIndex&&o.geometry.attributes.skinWeight)qaMesh=o;});
   if(qaMesh){const si=qaMesh.geometry.attributes.skinIndex,sw=qaMesh.geometry.attributes.skinWeight;qaFeet={Left:[],Right:[]};
    for(const side of ['Left','Right']){const joints=new Set(qaMesh.skeleton.bones.map((b,i)=>new RegExp(side+'(?:Foot|ToeBase)$').test(b.name)?i:-1).filter(i=>i>=0));for(let i=0;i<si.count;i++){let weight=0;for(let j=0;j<4;j++)if(joints.has(si.getComponent(i,j)))weight+=sw.getComponent(i,j);if(weight>.5)qaFeet[side].push(i)}}
    room.dataset.footCounts=JSON.stringify({left:qaFeet.Left.length,right:qaFeet.Right.length});
   }
  }
  function sampleFeet(){if(!qaMesh||!qaFeet?.Left.length||!qaFeet?.Right.length)return null;actor.updateMatrixWorld(true);qaMesh.skeleton.update();const out={};for(const side of ['Left','Right']){let low=Infinity;for(const index of qaFeet[side]){qaMesh.getVertexPosition(index,qaPoint);qaPoint.applyMatrix4(qaMesh.matrixWorld);low=Math.min(low,qaPoint.y)}out[side]=low}return out;}
  function samplePatch(rect){if(!qaMesh||!rect?.width)return null;actor.updateMatrixWorld(true);qaMesh.skeleton.update();const out={};for(const side of ['Left','Right']){const indices=qaPatches[side];qaCenter.set(0,0,0);for(const i of indices){qaMesh.getVertexPosition(i,qaPoint);qaCenter.add(qaPoint.applyMatrix4(qaMesh.matrixWorld))}qaCenter.multiplyScalar(1/indices.length);const y=qaCenter.y;qaPoint.copy(qaCenter).project(camera);out[side]={x:rect.left+(qaPoint.x+1)*rect.width/2,y}}return out;}
  function addWorldRotation(bone,axis,angle){
   if(!bone||!bone.parent||Math.abs(angle)<1e-7)return;
   model.updateMatrixWorld(true);
   idleInverse.copy(bone.parent.getWorldQuaternion(idleInverse)).invert();
   idleAxis.copy(axis).applyQuaternion(idleInverse).normalize();
   bone.quaternion.premultiply(idleRotation.setFromAxisAngle(idleAxis,angle));
  }
  function render(now){`);
const anchor="   renderer.render(scene,camera);lastView=view;room.dataset.fann3dState=view.mode;";
if(!source.includes(anchor))throw Error('Render insertion point changed');
const mixerAnchor='   mixer.update(0);\n   if(head&&view.headLead';
if(!source.includes(mixerAnchor))throw Error('Animation mixer point changed');
source=source.replace(mixerAnchor,'   mixer.update(0);\n   if(head)baseHead.copy(head.quaternion);if(spine)baseSpine.copy(spine.quaternion);\n   if(head&&view.headLead');
source=source.replace(anchor,`   // Idle observation: upper body and gaze only, no root or foot movement.
   // Fade during turns and walking; freeze when ambient movement is paused.
   if(reduced.matches)idleStrength=0;
   else if(!ambientPaused){const target=['idle','listen'].includes(view.mode)?1:0;idleStrength+=(target-idleStrength)*(1-Math.exp(-dt/0.35));}
   if(idleStrength>0&&!reduced.matches){
    if(!ambientPaused)expressionStrength+=((location.hash.includes('expressive=1')?1.8:1)-expressionStrength)*(1-Math.exp(-dt/.35));
    const t=view.idleTime,breath=Math.sin(t*1.05),look=Math.sin(t*.42),nod=Math.sin(t*.68+.4);
    addWorldRotation(spine,new THREE.Vector3(0,0,1),idleStrength*.014*breath*expressionStrength);
    addWorldRotation(head,new THREE.Vector3(0,1,0),idleStrength*(conversation ? .045 : .10)*look*expressionStrength);
    addWorldRotation(head,new THREE.Vector3(1,0,0),idleStrength*.022*nod*expressionStrength);
   }
   // Optional leg-study correction: low-pass sampled lower sole heights.
   // The base model and other previews have no such calibration data.
   const sole=gaitCalibration?.ground_correction,grid=gaitCalibration?.ground_blend_grid,idleGrid=gaitCalibration?.ground_idle_blend_grid;
   let lift=0;
   if(!location.hash.includes('ground=0')&&Array.isArray(idleGrid?.values)&&idleGrid.values.length===4&&idleGrid.values.every(g=>Array.isArray(g)&&g.length===5&&g.every(row=>Array.isArray(row)&&row.length===32))){
    const w=Math.max(0,Math.min(1,view.weights.walk||0)),wi=Math.min(3,Math.floor(w*4)),wf=w*4-wi,p=((view.walkPhase%1)+1)%1*32,i=Math.floor(p),f=p-i,t=((view.idleTime/clips.idle.duration%1)+1)%1*4,ti=Math.floor(t),tf=t-ti;
    const at=(gi,k)=>idleGrid.values[gi][k][i]*(1-f)+idleGrid.values[gi][k][(i+1)%32]*f;
    const blend=gi=>at(gi,wi)*(1-wf)+at(gi,wi+1)*wf;lift=blend(ti)*(1-tf)+blend((ti+1)%4)*tf;
   }else if(!location.hash.includes('ground=0')&&Array.isArray(grid?.values)&&grid.values.length===5&&grid.values.every(row=>Array.isArray(row)&&row.length===32)){
    const w=Math.max(0,Math.min(1,view.weights.walk||0)),wi=Math.min(3,Math.floor(w*4)),wf=w*4-wi,p=((view.walkPhase%1)+1)%1*32,i=Math.floor(p),f=p-i;
    const at=k=>grid.values[k][i]*(1-f)+grid.values[k][(i+1)%32]*f;lift=at(wi)*(1-wf)+at(wi+1)*wf;
   }else if(!location.hash.includes('ground=0')&&Array.isArray(sole)&&sole.length>2){const p=((view.walkPhase%1)+1)%1*sole.length,i=Math.floor(p),f=p-i;lift=((1-f)*sole[i]+f*sole[(i+1)%sole.length])*(view.weights.walk||0);}
   model.position.y=baseModelY+lift;
   if(location.hash.includes('idleqa=1')){
    const qa={mode:view.mode,time:view.idleTime,strength:idleStrength,paused:ambientPaused,reduced:reduced.matches,lift,stride:gaitCalibration?.measured_model_forward_stride??null,bodyStride:gaitCalibration?.recommended_stride_body_front??null,correctionSamples:sole?.length??0,gridRows:grid?.values?.length??0,idleGridCount:idleGrid?.values?.length??0,head:head?head.quaternion.toArray():null,spine:spine?spine.quaternion.toArray():null,baseHead:head?baseHead.toArray():null,baseSpine:spine?baseSpine.toArray():null};
    room.dataset.idleQa=JSON.stringify(qa);
    if(now-lastIdleSample>=150){lastIdleSample=now;idleHistory.push({ms:now,mode:view.mode,strength:idleStrength,lift,feet:qaFeet?sampleFeet():null,headDelta:head?head.quaternion.angleTo(baseHead):null,spineDelta:spine?spine.quaternion.angleTo(baseSpine):null,x:sample?.x??null,paused:ambientPaused});if(idleHistory.length>2000)idleHistory.shift();room.dataset.idleHistory=JSON.stringify(idleHistory);}
    if(qaFeet&&now-lastFootPath>=50){lastFootPath=now;footPath.push({ms:now,mode:view.mode,phase:view.walkPhase,weight:view.weights.walk,yaw:view.yaw,hostX:rect.left+rect.width/2,host:targetHost===roomHost?'room':'mini',direction:room.dataset.direction,feet:samplePatch(rect)});if(footPath.length>700)footPath.shift();room.dataset.footPath=JSON.stringify(footPath);}
   }
${anchor}
   // Restore unmodified animation so the additive motion never accumulates.
   if(head)head.quaternion.copy(baseHead);if(spine)spine.quaternion.copy(baseSpine);`);
source=source.replace(' }catch{fallback();return null;}',' }catch(error){if(location.hash.includes(\'footqa=1\'))room.dataset.footError=String(error?.message||error);fallback();return null;}');
fs.writeFileSync(path.join(__dirname,'candidate-renderer.js'),source);
console.log('Isolated idle observation renderer built.');
