(function(root,factory){
 if(typeof module==='object'&&module.exports)module.exports=factory();
 else root.StudioDazaPerf=factory();
})(typeof globalThis!=='undefined'?globalThis:this,function(){
 'use strict';
 function createInstrument(nowFn){
  const now=typeof nowFn==='function'?nowFn:()=>performance.now();
  const started=now();
  const frames=[];
  const state={firstFrameMs:null,hidden:typeof document!=='undefined'&&document.hidden,calls:null,triangles:null,samples:0};
  return {
   markFirstFrame(){if(state.firstFrameMs==null)state.firstFrameMs=Math.max(0,now()-started);},
   sampleFrame(dt,info){
    state.samples++;
    if(Number.isFinite(dt))frames.push(dt);
    if(frames.length>120)frames.shift();
    const render=info?.render;
    if(render){state.calls=Number.isFinite(render.calls)?render.calls:null;state.triangles=Number.isFinite(render.triangles)?render.triangles:null;}
   },
   setVisibility(hidden){state.hidden=Boolean(hidden);},
   report(){
    const dts=frames.filter(Number.isFinite);
    const avg=dts.length?dts.reduce((sum,value)=>sum+value,0)/dts.length:null;
    const max=dts.length?Math.max(...dts):null;
    return {
     macMiniMeasured:false,
     realBusiness:false,
     label:'本页仪器读数。不是 M4 Mac mini 实机验收，也不是真实业务测量。',
     firstFrameMs:state.firstFrameMs,
     frameSamples:dts.length,
     averageFrameSeconds:avg,
     maxFrameSeconds:max,
     rendererCalls:state.calls,
     rendererTriangles:state.triangles,
     hidden:state.hidden,
     animate:state.hidden?false:true,
     pollIntervalMs:state.hidden?120000:30000,
    };
   },
  };
 }
 function bindWebglLifecycle(canvas,hooks){
  if(!canvas||typeof canvas.addEventListener!=='function')return ()=>{};
  const onLost=event=>{event.preventDefault();hooks?.onLost?.();};
  const onRestored=()=>{hooks?.onRestored?.();};
  canvas.addEventListener('webglcontextlost',onLost);
  canvas.addEventListener('webglcontextrestored',onRestored);
  return ()=>{canvas.removeEventListener('webglcontextlost',onLost);canvas.removeEventListener('webglcontextrestored',onRestored);};
 }
 return {createInstrument,bindWebglLifecycle};
});
