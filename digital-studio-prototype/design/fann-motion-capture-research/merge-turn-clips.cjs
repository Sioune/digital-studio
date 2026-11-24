'use strict';
// Research-only GLB: preserve formal model binary and existing animation JSON;
// append only the sampled turn animation accessors from the Blender export.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const here=__dirname,root=path.resolve(here,'../..');
function parse(file){const b=fs.readFileSync(file);if(b.toString('ascii',0,4)!=='glTF'||b.readUInt32LE(4)!==2||b.readUInt32LE(8)!==b.length)throw Error('Invalid GLB');let offset=12,json,bin;while(offset<b.length){const length=b.readUInt32LE(offset),type=b.readUInt32LE(offset+4),chunk=b.subarray(offset+8,offset+8+length);if(type===0x4e4f534a)json=JSON.parse(chunk.toString('utf8'));else if(type===0x004e4942)bin=chunk;else throw Error('Unexpected GLB chunk');offset+=8+length}if(!json||!bin||json.buffers?.length!==1||json.buffers[0].uri)throw Error('Unsupported buffers');return {json,bin};}
const base=parse(path.join(root,'dist/fann-3d.glb')),donor=parse(path.join(here,'Fann-motion-bundle-research.glb'));
const j=base.json,d=donor.json,wanted=['Fann_Mocap_Turn_Left_Trial','Fann_Mocap_Turn_Right_Trial'];
const baseNodeByName=new Map();for(let i=0;i<j.nodes.length;i++){const name=j.nodes[i].name;if(name){if(baseNodeByName.has(name))baseNodeByName.set(name,null);else baseNodeByName.set(name,i)}}
let offset=base.bin.length;const pieces=[base.bin],viewMap=new Map(),accessorMap=new Map();
function pad(){const n=(4-offset%4)%4;if(n){pieces.push(Buffer.alloc(n));offset+=n;}}
function view(old){if(viewMap.has(old))return viewMap.get(old);const v=d.bufferViews[old];if(!v||v.buffer!==0||v.extensions)throw Error('Unsupported donor buffer view');pad();const start=v.byteOffset||0,end=start+v.byteLength;if(end>donor.bin.length)throw Error('Invalid donor view range');const n=j.bufferViews.length;j.bufferViews.push({...v,buffer:0,byteOffset:offset});pieces.push(donor.bin.subarray(start,end));offset+=v.byteLength;viewMap.set(old,n);return n;}
function accessor(old){if(accessorMap.has(old))return accessorMap.get(old);const a=d.accessors[old];if(!a||a.bufferView===undefined||a.sparse||a.extensions)throw Error('Unsupported donor accessor');const n=j.accessors.length;j.accessors.push({...a,bufferView:view(a.bufferView)});accessorMap.set(old,n);return n;}
for(const name of wanted){const source=d.animations.find(a=>a.name===name);if(!source||j.animations.some(a=>a.name===name))throw Error('Turn clip missing or duplicate');
 const samplers=source.samplers.map(s=>({...s,input:accessor(s.input),output:accessor(s.output)}));
 const channels=source.channels.map(c=>{const node=d.nodes[c.target.node],mapped=node?.name?baseNodeByName.get(node.name):null;if(!Number.isInteger(mapped))throw Error('Cannot uniquely map animated node '+node?.name);return {...c,target:{...c.target,node:mapped}}});
 j.animations.push({...source,samplers,channels});}
pad();j.buffers[0].byteLength=offset;const bin=Buffer.concat(pieces);
function hipPositionAccessor(animation){const channel=animation.channels.find(c=>j.nodes[c.target.node]?.name==='mixamorig:Hips'&&c.target.path==='translation');if(!channel)throw Error('Hip translation not found');const acc=j.accessors[animation.samplers[channel.sampler].output],v=j.bufferViews[acc.bufferView];if(acc.componentType!==5126||acc.type!=='VEC3'||v.byteStride)throw Error('Unsupported hip translation');return {acc,pos:(v.byteOffset||0)+(acc.byteOffset||0)};}
const idle=hipPositionAccessor(j.animations.find(a=>a.name==='Fann_Tech_Idle'));const idleX=bin.readFloatLE(idle.pos),idleZ=bin.readFloatLE(idle.pos+8),rebases=[];
for(const name of wanted){const {acc,pos}=hipPositionAccessor(j.animations.find(a=>a.name===name));if(pos<base.bin.length)throw Error('Refusing to modify original data');const dx=idleX-bin.readFloatLE(pos),dz=idleZ-bin.readFloatLE(pos+8);for(let i=0;i<acc.count;i++){const p=pos+i*12;bin.writeFloatLE(bin.readFloatLE(p)+dx,p);bin.writeFloatLE(bin.readFloatLE(p+8)+dz,p+8);}delete acc.min;delete acc.max;rebases.push({name,dx,dz});}
let json=Buffer.from(JSON.stringify(j),'utf8');const jp=(4-json.length%4)%4;if(jp)json=Buffer.concat([json,Buffer.alloc(jp,0x20)]);
const total=12+8+json.length+8+bin.length,header=Buffer.alloc(12),jh=Buffer.alloc(8),bh=Buffer.alloc(8);header.write('glTF',0);header.writeUInt32LE(2,4);header.writeUInt32LE(total,8);jh.writeUInt32LE(json.length,0);jh.writeUInt32LE(0x4e4f534a,4);bh.writeUInt32LE(bin.length,0);bh.writeUInt32LE(0x004e4942,4);
const output=Buffer.concat([header,jh,json,bh,bin]),file=path.join(here,'Fann-turn-clips-research.glb');fs.writeFileSync(file,output);
console.log(JSON.stringify({file,bytes:output.length,sha256:crypto.createHash('sha256').update(output).digest('hex'),originalBinaryBytes:base.bin.length,appendedBytes:bin.length-base.bin.length,addedClips:wanted,rebases,addedViews:viewMap.size,addedAccessors:accessorMap.size}));
