'use strict';
const fs=require('node:fs'),path=require('node:path');
const here=__dirname,rows=JSON.parse(fs.readFileSync(path.join(here,'turn-analysis-right.json'),'utf8')).filter(x=>x.frame>=50&&x.frame<=130);
const scale=JSON.parse(fs.readFileSync(path.join(here,'right-v1-metadata.json'),'utf8')).scale;
const distance=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
const windows=[];
for(const side of ['foot_left','foot_right']){
 const lowest=Math.min(...rows.map(r=>r.source[side][2]));let group=[];
 function finish(){if(group.length>=3){const first=group[0],last=group.at(-1),src=distance(first.source[side],last.source[side]),dst=distance(first.fann[side],last.fann[side]);windows.push({side,start:first.frame,end:last.frame,samples:group.length,source_horizontal:src,fann_horizontal:dst,scaled_source_horizontal:src*scale});}group=[];}
 for(let i=0;i<rows.length;i++){
  const r=rows[i],p=rows[Math.max(0,i-1)];const close=r.source[side][2]<=lowest+.015,slow=distance(r.source[side],p.source[side])<=.005;
  if(close&&slow)group.push(r);else finish();
 }
 finish();
}
const output={scope:'source ankle-bone height and speed heuristics, not verified sole contact; horizontal endpoint drift per qualifying window, same scene coordinates and proportional source scale',thresholds:{height_above_lowest:.015,per_frame_horizontal:.005,min_frames:3},windows};
fs.writeFileSync(path.join(here,'foot-windows-right.json'),JSON.stringify(output,null,2));console.log(JSON.stringify(output,null,2));
