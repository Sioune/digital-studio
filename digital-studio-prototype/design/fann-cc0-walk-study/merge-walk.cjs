'use strict';
// Append only donor animation buffers; retain the official geometry, materials,
// standing and speaking animations byte-for-byte. Output is an experiment.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const root=path.resolve(__dirname,'../..');
function parse(file){const b=fs.readFileSync(file);if(b.toString('ascii',0,4)!=='glTF'||b.readUInt32LE(4)!==2||b.readUInt32LE(8)!==b.length)throw Error('Invalid GLB');let i=12,json,bin;while(i<b.length){const n=b.readUInt32LE(i),t=b.readUInt32LE(i+4),v=b.subarray(i+8,i+8+n);if(t===0x4e4f534a)json=JSON.parse(v.toString('utf8'));else if(t===0x004e4942)bin=v;else throw Error('Unexpected chunk');i+=8+n}if(!json||!bin||json.buffers?.length!==1||json.buffers[0].uri)throw Error('Unsupported buffers');return {json,bin}}
const version=process.env.FANN_WALK_EXPORT||'v4';if(!['v4','v6'].includes(version))throw Error('Unknown candidate');
const base=parse(path.join(root,'dist/fann-3d.glb')),donor=parse(path.join(__dirname,`donor-${version}.glb`)),j=base.json,d=donor.json;
const baseNodes=new Map();for(let i=0;i<j.nodes.length;i++){const name=j.nodes[i].name;if(name)baseNodes.set(name,baseNodes.has(name)?null:i)}
const source=d.animations.find(x=>x.name==='Fann_CC0_FormalWalk_Research'),index=j.animations.findIndex(x=>x.name==='Fann_Tech_Walk_InPlace');if(!source||index<0)throw Error('Required animation missing');
let offset=base.bin.length;const parts=[base.bin],views=new Map(),accessors=new Map();function pad(){const n=(4-offset%4)%4;if(n){parts.push(Buffer.alloc(n));offset+=n}}
function copyView(old){if(views.has(old))return views.get(old);const v=d.bufferViews[old];if(!v||v.buffer!==0||v.extensions)throw Error('Unsupported view');const start=v.byteOffset||0,end=start+v.byteLength;if(end>donor.bin.length)throw Error('View out of range');pad();const id=j.bufferViews.length;j.bufferViews.push({...v,byteOffset:offset,buffer:0});parts.push(donor.bin.subarray(start,end));offset+=v.byteLength;views.set(old,id);return id}
function copyAccessor(old){if(accessors.has(old))return accessors.get(old);const a=d.accessors[old];if(!a||a.bufferView===undefined||a.sparse||a.extensions)throw Error('Unsupported accessor');const id=j.accessors.length;j.accessors.push({...a,bufferView:copyView(a.bufferView)});accessors.set(old,id);return id}
const samplers=source.samplers.map(s=>({...s,input:copyAccessor(s.input),output:copyAccessor(s.output)}));
const channels=source.channels.map(c=>{const name=d.nodes[c.target.node]?.name,target=baseNodes.get(name);if(!Number.isInteger(target))throw Error('Unmapped animation bone '+name);return {...c,target:{...c.target,node:target}}});
j.animations[index]={...source,name:'Fann_Tech_Walk_InPlace',samplers,channels};pad();j.buffers[0].byteLength=offset;const bin=Buffer.concat(parts);let json=Buffer.from(JSON.stringify(j));if(json.length%4)json=Buffer.concat([json,Buffer.alloc(4-json.length%4,0x20)]);
const head=Buffer.alloc(12),jh=Buffer.alloc(8),bh=Buffer.alloc(8);head.write('glTF');head.writeUInt32LE(2,4);head.writeUInt32LE(12+8+json.length+8+bin.length,8);jh.writeUInt32LE(json.length);jh.writeUInt32LE(0x4e4f534a,4);bh.writeUInt32LE(bin.length);bh.writeUInt32LE(0x004e4942,4);
const output=Buffer.concat([head,jh,json,bh,bin]),file=path.join(__dirname,`Fann-walk-${version}-research.glb`);fs.writeFileSync(file,output);console.log(JSON.stringify({file,sha256:crypto.createHash('sha256').update(output).digest('hex'),bytes:output.length,addedBytes:bin.length-base.bin.length,channels:channels.length}));
