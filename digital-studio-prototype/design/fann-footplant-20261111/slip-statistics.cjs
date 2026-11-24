'use strict';
function summarize(frames){
 const groups=new Map();for(const frame of frames){if(frame.mode!=='walk'||frame.paused||frame.conversation)continue;for(const [side,foot]of Object.entries(frame.feet||{})){if(!foot.flat)continue;const key=side+':'+Math.floor(frame.total)+':'+Math.sign(Math.sin(frame.yaw))+':'+(frame.segment||0);if(!groups.has(key))groups.set(key,{side,samples:[]});groups.get(key).samples.push({body:frame.x,foot:foot.screenX,phase:frame.phase});}}
 const usable=[];let numerator=0,denominator=0;
 for(const [key,group]of groups){const a=group.samples,bodyRange=Math.max(...a.map(x=>x.body))-Math.min(...a.map(x=>x.body));if(a.length<2||bodyRange<2)continue;const mb=a.reduce((s,x)=>s+x.body,0)/a.length,mf=a.reduce((s,x)=>s+x.foot,0)/a.length,n=a.reduce((s,x)=>s+(x.body-mb)*(x.foot-mf),0),d=a.reduce((s,x)=>s+(x.body-mb)**2,0);numerator+=n;denominator+=d;usable.push({key,side:group.side,samples:a.length,body_range_px:bodyRange,foot_range_px:Math.max(...a.map(x=>x.foot))-Math.min(...a.map(x=>x.foot)),slip_ratio:n/d,points:a});}
 return {groups:usable.length,samples:usable.reduce((s,g)=>s+g.samples,0),slip_ratio:denominator?numerator/denominator:null,details:usable};
}
module.exports={summarize};
