'use strict';
const fs=require('node:fs'),path=require('node:path'),p=__dirname;
const fit=JSON.parse(fs.readFileSync(path.join(p,'blend-ground-result.json'))),cal=JSON.parse(fs.readFileSync(path.join(p,'leg-selected-calibration.json')));
if(fit.samples!==32||fit.model_sha256!==cal.source_model_sha256||JSON.stringify(fit.weights)!=='[0,0.25,0.5,0.75,1]')throw Error('Incompatible blend measurements');
const idle=-fit.rows.find(r=>r.weight===0).raw;
const grid=fit.weights.map(w=>{const vals=fit.rows.filter(r=>r.weight===w).map(r=>w===0?0:-r.raw-idle);return vals.map((_,i)=>(vals[(i+31)%32]+vals[i]+vals[(i+1)%32])/3)});
cal.ground_blend_grid={weights:fit.weights,values:grid,source:'Blender local bone blending; 32 phases, idle phase 0; 3-point smoothing',baseline_idle_height:-idle};
fs.writeFileSync(path.join(p,'leg-selected-calibration.json'),JSON.stringify(cal,null,2));
console.log(JSON.stringify({phases:32,weights:fit.weights,min:Math.min(...grid.flat()),max:Math.max(...grid.flat())}));
