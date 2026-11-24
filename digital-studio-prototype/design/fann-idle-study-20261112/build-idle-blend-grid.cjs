'use strict';
const fs=require('node:fs'),path=require('node:path'),p=__dirname,read=n=>JSON.parse(fs.readFileSync(path.join(p,n)));
const cal=read('leg-selected-calibration.json'),files=['blend-ground-result.json','idle-025-fit.json','idle-050-fit.json','idle-075-fit.json'];
const fits=files.map(read),phases=[0,.25,.5,.75],weights=[0,.25,.5,.75,1];
for(let j=0;j<fits.length;j++){const x=fits[j];if(x.samples!==32||x.model_sha256!==cal.source_model_sha256||JSON.stringify(x.weights)!==JSON.stringify(weights)||(x.idle_phase??0)!==phases[j])throw Error('Incompatible source '+files[j]);}
const grids=fits.map(x=>weights.map(w=>{const raw=x.rows.filter(r=>r.weight===w).map(r=>w===0?0:-r.raw+x.rows.find(v=>v.weight===0).raw);return raw.map((_,i)=>(raw[(i+31)%32]+raw[i]+raw[(i+1)%32])/3)}));
cal.ground_idle_blend_grid={idle_phases:phases,weights,values:grids,source:'Blender local pose interpolation; 4 idle phases, 5 weights, 32 walk phases; circular three point smoothing'};
fs.writeFileSync(path.join(p,'leg-selected-calibration.json'),JSON.stringify(cal,null,2));console.log(JSON.stringify({idle_phases:phases,weights,walk_phases:32,min:Math.min(...grids.flat(2)),max:Math.max(...grids.flat(2))}));
