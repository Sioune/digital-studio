'use strict';
const fs=require('node:fs'),path=require('node:path'),p=__dirname,read=n=>JSON.parse(fs.readFileSync(path.join(p,n)));
const cal=read('leg-selected-calibration.json'),data=read(process.argv[2]||'blend-ground-holdout.json'),g=cal.ground_blend_grid;
if(!g||data.model_sha256!==cal.source_model_sha256||data.samples!==64)throw Error('Incompatible validation');
function value(phase,weight){let wi=Math.min(g.weights.length-2,Math.floor(weight*4)),f=(weight-g.weights[wi])/(g.weights[wi+1]-g.weights[wi]),pos=phase*32,i=Math.floor(pos),s=pos-i;const v=k=>g.values[k][i%32]*(1-s)+g.values[k][(i+1)%32]*s;return v(wi)*(1-f)+v(wi+1)*f;}
const rows=data.rows.filter(r=>Math.round(r.phase*64)%2===1).map(r=>({...r,grid_lift:value(r.phase,r.weight),grid_corrected:r.raw+value(r.phase,r.weight)}));
const summarize=k=>{const a=rows.map(r=>r[k]);return {min:Math.min(...a),max:Math.max(...a),mean_abs:a.reduce((x,y)=>x+Math.abs(y),0)/a.length}};
const result={scope:'128 holdout points: odd phases and four blend weights not used in grid; offline Blender',idle_phase:data.idle_phase??0,count:rows.length,raw:summarize('raw'),old:summarize('corrected'),grid:summarize('grid_corrected'),rows};
fs.writeFileSync(path.join(p,process.argv[3]||'blend-grid-holdout-result.json'),JSON.stringify(result,null,2));console.log(JSON.stringify({idle_phase:result.idle_phase,count:result.count,raw:result.raw,old:result.old,grid:result.grid}));
