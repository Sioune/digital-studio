'use strict';
const fs=require('node:fs'),path=require('node:path'),p=__dirname,read=n=>JSON.parse(fs.readFileSync(path.join(p,n)));
const cal=read('leg-selected-calibration.json'),grid=cal.ground_idle_blend_grid,old=cal.ground_blend_grid,files=['idle-0125-holdout.json','idle-0375-holdout.json','idle-0625-holdout.json','idle-0875-holdout.json'];
function sample(table,phase,weight){const wi=Math.min(3,Math.floor(weight*4)),wf=weight*4-wi,x=phase*32,i=Math.floor(x),f=x-i,at=k=>table[k][i%32]*(1-f)+table[k][(i+1)%32]*f;return at(wi)*(1-wf)+at(wi+1)*wf}
const rows=[];
for(const filename of files){const d=read(filename);if(d.model_sha256!==cal.source_model_sha256||d.samples!==64)throw Error('Model or sample mismatch');const ip=d.idle_phase*4,j=Math.floor(ip),f=ip-j;
 for(const r of d.rows.filter(x=>Math.round(x.phase*64)%2===1)){const a=sample(grid.values[j],r.phase,r.weight),b=sample(grid.values[(j+1)%4],r.phase,r.weight),lift=a*(1-f)+b*f;rows.push({idle:d.idle_phase,phase:r.phase,weight:r.weight,raw:r.raw,old:r.raw+sample(old.values,r.phase,r.weight),corrected:r.raw+lift,lift})}}
const stats=k=>{const a=rows.map(x=>x[k]);return {min:Math.min(...a),max:Math.max(...a),mean_abs:a.reduce((s,x)=>s+Math.abs(x),0)/a.length}};
const result={scope:'512 held-out points: intermediate idle phases, odd walk phases, intermediate blend weights; offline Blender',count:rows.length,raw:stats('raw'),old:stats('old'),corrected:stats('corrected'),rows};
fs.writeFileSync(path.join(p,'idle-blend-holdout-result.json'),JSON.stringify(result,null,2));console.log(JSON.stringify({count:result.count,raw:result.raw,old:result.old,corrected:result.corrected}));
