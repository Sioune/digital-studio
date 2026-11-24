'use strict';
// Offline research asset: blend leg rotation keys toward the recorded idle
// pose, without re-exporting geometry, textures, skin, or other animations.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const root=path.resolve(__dirname,'../..'),input=path.join(root,'dist/fann-3d.glb'),output=path.join(__dirname,'fann-leg-study.glb');
const source=fs.readFileSync(input),out=Buffer.from(source),jsonLength=source.readUInt32LE(12),doc=JSON.parse(source.subarray(20,20+jsonLength).toString('utf8'));
const binHeader=20+jsonLength;if(source.toString('ascii',binHeader+4,binHeader+8)!=='BIN\0')throw Error('Missing binary chunk');const bin=binHeader+8;
const walk=doc.animations.find(x=>x.name==='Fann_Tech_Walk_InPlace'),idle=doc.animations.find(x=>x.name==='Fann_Tech_Idle');
const find=(animation,node)=>animation.channels.find(c=>c.target.node===node&&c.target.path==='rotation');
function accessor(animation,channel){const a=doc.accessors[animation.samplers[channel.sampler].output],v=doc.bufferViews[a.bufferView];if(a.type!=='VEC4'||a.componentType!==5126||v.buffer!==0||v.byteStride&&v.byteStride!==16)throw Error('Unsupported rotation layout');return {offset:bin+(v.byteOffset||0)+(a.byteOffset||0),count:a.count,view:a.bufferView};}
function read(buffer,o){return [0,1,2,3].map(i=>buffer.readFloatLE(o+4*i));}
function slerp(a,b,t){const unit=q=>{const n=Math.hypot(...q);if(!n)throw Error('Invalid quaternion');return q.map(x=>x/n)};a=unit(a);b=unit(b);let dot=a.reduce((s,x,i)=>s+x*b[i],0);if(dot<0){b=b.map(x=>-x);dot=-dot}dot=Math.min(1,dot);if(dot>.9995)return unit(a.map((x,i)=>x+t*(b[i]-x)));const theta=Math.acos(dot),d=Math.sin(theta),x=Math.sin((1-t)*theta)/d,y=Math.sin(t*theta)/d;return a.map((v,i)=>x*v+y*b[i]);}
const edits=[];
for(let node=0;node<doc.nodes.length;node++){
 const name=doc.nodes[node]?.name||'';if(!/(?:LeftUpLeg|RightUpLeg|LeftLeg|RightLeg)$/.test(name))continue;
 const w=find(walk,node),r=find(idle,node);if(!w||!r)throw Error('Missing rotation for '+name);
 const a=accessor(walk,w),base=read(source,accessor(idle,r).offset);
 const usage=doc.animations.flatMap(anim=>anim.channels.map(ch=>({anim,ch}))).filter(({anim,ch})=>anim.samplers[ch.sampler].output===walk.samplers[w.sampler].output);
 if(usage.length!==1)throw Error('Rotation accessor is shared for '+name);
 for(let i=0;i<a.count;i++){const offset=a.offset+i*16,q=slerp(read(source,offset),base,.20);q.forEach((v,j)=>out.writeFloatLE(v,offset+j*4));}
 edits.push({node:name,view:a.view,keys:a.count});
}
if(edits.length!==4)throw Error('Expected four independent leg tracks');
fs.writeFileSync(output,out);fs.writeFileSync(path.join(__dirname,'leg-study-manifest.json'),JSON.stringify({source_sha256:crypto.createHash('sha256').update(source).digest('hex'),output_sha256:crypto.createHash('sha256').update(out).digest('hex'),idle_mix:.20,edits},null,2));
console.log(JSON.stringify({output,edits}));
