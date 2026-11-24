'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const here=__dirname,load=name=>JSON.parse(fs.readFileSync(path.join(here,name),'utf8'));
const fit=load('leg-selected-calibration.json'),hold=load('leg-holdout-128.json');
if(hold.samples_per_period!==128||fit.ground_correction.length!==64||fit.source_model_sha256!==hold.source_model_sha256)throw Error('Incompatible calibration source');
const l=hold.flat_stance.Left.minimum_y_samples,r=hold.flat_stance.Right.minimum_y_samples;
const samples=[];
for(let i=1;i<128;i+=2){const k=Math.floor(i/2),lift=(fit.ground_correction[k]+fit.ground_correction[(k+1)%64])/2,raw=Math.min(l[i],r[i]);samples.push({phase:i/128,raw,lift,corrected:raw+lift});}
const stats=key=>{const v=samples.map(x=>x[key]);return {min:Math.min(...v),max:Math.max(...v),mean:v.reduce((a,b)=>a+b,0)/v.length,root_mean_square:Math.sqrt(v.reduce((a,b)=>a+b*b,0)/v.length)}};
const result={model_sha256:hold.source_model_sha256,fit_sha256:crypto.createHash('sha256').update(fs.readFileSync(path.join(here,'leg-selected-calibration.json'))).digest('hex'),scope:'odd half-step phases, lower of two shoe minima, full walk weight, offline Blender; not screen-space or actual physical contact',count:samples.length,raw:stats('raw'),corrected:stats('corrected'),samples};
fs.writeFileSync(path.join(here,'ground-holdout-result.json'),JSON.stringify(result,null,2));console.log(JSON.stringify({count:result.count,raw:result.raw,corrected:result.corrected}));
