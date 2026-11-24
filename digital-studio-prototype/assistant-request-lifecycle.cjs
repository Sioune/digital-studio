'use strict';
const {performance}=require('node:perf_hooks');
class AssistantError extends Error{constructor(code){super(code);this.code=code;}}
function createQuestionLifecycle({signal,onTrace,timeouts={}}={}){
 const start=performance.now(),controller=new AbortController(),total=timeouts.totalMs??65000,source=timeouts.sourceMs??30000,model=timeouts.modelMs??55000;
 let phase='input',sourceMs=0,modelMs=0,finished=false;
 const cancel=()=>controller.abort(new AssistantError('question_cancelled'));
 if(signal?.aborted)cancel();else signal?.addEventListener('abort',cancel,{once:true});
 async function run(next,action){
  phase=next;controller.signal.throwIfAborted();
  const remaining=total-(performance.now()-start),limit=Math.max(0,Math.min(next==='source'?source:model,remaining)),at=performance.now();
  if(remaining<=0){controller.abort(new AssistantError(next+'_timeout'));throw controller.signal.reason}
  let timer,abort;
  try{return await new Promise((resolve,reject)=>{
   abort=()=>reject(controller.signal.reason);controller.signal.addEventListener('abort',abort,{once:true});
   timer=setTimeout(()=>controller.abort(new AssistantError(next+'_timeout')),limit);
   Promise.resolve().then(()=>{controller.signal.throwIfAborted();return action(controller.signal)}).then(resolve,reject);
  })}finally{clearTimeout(timer);controller.signal.removeEventListener('abort',abort);if(next==='source')sourceMs=performance.now()-at;else modelMs=performance.now()-at;}
 }
 function finish(outcome){
  if(finished)return;finished=true;signal?.removeEventListener('abort',cancel);
  if(outcome!=='ok'&&!controller.signal.aborted)controller.abort(new AssistantError(outcome));
  const record={outcome,phase,elapsed_ms:Math.round(performance.now()-start),source_ms:Math.round(sourceMs),model_ms:Math.round(modelMs)};
  try{onTrace?.(record)}catch{}
 }
 return {run,finish,signal:controller.signal};
}
module.exports={AssistantError,createQuestionLifecycle};
