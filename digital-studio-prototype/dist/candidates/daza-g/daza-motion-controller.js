(function(root,factory){
 if(typeof module==='object'&&module.exports)module.exports=factory();
 else root.DazaMotionController=factory();
})(typeof globalThis!=='undefined'?globalThis:this,function(){
 'use strict';
 const clamp=(v,a,b)=>Math.min(b,Math.max(a,v));
 const modulo=x=>((x%1)+1)%1;
 const difference=(a,b)=>Math.atan2(Math.sin(a-b),Math.cos(a-b));
 // Female_Adult_01 clips. Wave is the greet. Think and Talk are her own
 // gestic clips. Shrug, Point, Ack, and Ready are additional MIT Rocketbox
 // body clips retargeted onto the same skeleton. There is still no nod, no
 // visible breath, and no jawOpen. The baked Turn clip is not used: yaw stays
 // on actor.rotation.y. New gestures are rotation clips, never bone twists.
 const THINK_START=2,THINK_SPAN=5.2,TALK_START=6.7,TALK_SPAN=1.8,WAVE_START=1.15;
 const SHRUG_SPAN=2.66,POINT_SPAN=0.96,ACK_SPAN=1.7,READY_SPAN=1;
 function mapClips(names){
  const set=new Set(names||[]);
  const wave=set.has('Wave')?'Wave':set.has('Greet')?'Greet':null;
  return {
   idle:set.has('Idle')?'Idle':null,
   walk:set.has('Walk')?'Walk':null,
   greet:wave,
   think:set.has('Think')?'Think':null,
   talk:set.has('Talk')?'Talk':null,
   point:set.has('Point')?'Point':null,
   sorry:set.has('Shrug')?'Shrug':null,
   ack:set.has('Ack')?'Ack':null,
   ready:set.has('Ready')?'Ready':null,
   turn:null,
   missingTalk:!set.has('Talk'),
   usesSkeletalTurn:false,
   windows:{think:[THINK_START,THINK_SPAN],talk:[TALK_START,TALK_SPAN],wave:[WAVE_START],shrug:[0,SHRUG_SPAN],point:[0,POINT_SPAN],ack:[0,ACK_SPAN],ready:[0,READY_SPAN]},
  };
 }
 function resolveBones(names){
  const list=[...(names||[])];
  const head=list.find(name=>name==='Head')||list.find(name=>/Head$/.test(name))||null;
  const spine=list.find(name=>name==='spine_02')||list.find(name=>/Spine2$/.test(name))||null;
  return {head,spine};
 }
 function resolveGestureBones(names){
  const list=new Set(names||[]);
  const pick=name=>list.has(name)?name:null;
  return {head:pick('Head'),neck:pick('neck_01'),spine:pick('spine_02'),clavicleL:pick('clavicle_l'),clavicleR:pick('clavicle_r'),upperL:pick('upperarm_l'),upperR:pick('upperarm_r'),lowerL:pick('lowerarm_l'),lowerR:pick('lowerarm_r'),handR:pick('hand_r')};
 }
 function isConfirmedAnswer(text){
  if(typeof text!=='string'||!text.trim())return false;
  if(/^(?:正在读取|读取中)/.test(text.trim()))return false;
  return !/本次未能取得最新数据|这次回答未能准确对应|用时较长|暂时未能连通|已停止本次查询|尚未加载 BYOK|BYOK 模型尚不可用|没有返回完整可用的回答|数据模式已切换/.test(text);
 }
 // Think starts only after a query has actually been in flight. An instant
 // statistics reply or a fast BYOK refusal never crosses this gate.
 const THINK_GATE=0.45;
 const MODEL_EXPLAIN=3.2;
 function answerKind(text){
  const value=typeof text==='string'?text.trim():'';
  if(!value||/^(?:正在读取|读取中)/.test(value))return '';
  if(!isConfirmedAnswer(value))return 'unavailable';
  if(/本次未调用模型/.test(value))return 'statistics';
  return 'model';
 }
 function queryFocus({querying=false,elapsed=0}={}){
  const time=Number.isFinite(elapsed)?elapsed:0;
  return {waiting:querying===true&&time>=THINK_GATE,gate:THINK_GATE};
 }
 function spokenAnswer(text){
  if(!isConfirmedAnswer(text))return '';
  return String(text)
   .replace(/任务数据直接统计\s*·\s*本次未调用模型/g,'')
   .replace(/本次查询：[^\n]*/g,'')
   .replace(/提问时查看：[^\n]*/g,'')
   .replace(/本次提问范围：[^\n]*/g,'')
   .replace(/BYOK\s*·[^\n]*/g,'')
   .replace(/\s+/g,' ')
   .trim()
   .slice(0,480);
 }
 function createSpeech(synth,{fetchImpl=globalThis.fetch,endpoint='/api/studio/tts',audioCtor=globalThis.Audio,audioContextFactory=(globalThis.AudioContext||globalThis.webkitAudioContext)||null,settleMs=450}={}){
  // The studio machine only has the old SAPI voices, which is what made Fann
  // sound mechanical. When the page advertises a server voice (meta tag set by
  // the server), play that neural recording; keep the browser voice as a
  // fallback for other machines and offline use.
  //
  // Browsers refuse audio that starts outside a user gesture, and the answer
  // arrives seconds after the click. The context is therefore unlocked on the
  // first gesture and the recording is played through Web Audio, which stays
  // allowed afterwards. A short settle delay also keeps a streaming answer
  // from being synthesised several times while it is still changing.
  const canBrowser=typeof synth?.speak==='function';
  const meta=typeof document!=='undefined'?document.querySelector('meta[name="studio-tts"]'):null;
  const serverVoice=String(meta?.getAttribute('content')||'').trim();
  const serverOk=Boolean(serverVoice&&typeof fetchImpl==='function');
  let currentAudio=null,currentSource=null,context=null,serial=0,timer=0;
  function audioContext(){
   if(!audioContextFactory)return null;
   try{
    if(!context){
     try{context=new audioContextFactory();}
     catch{context=audioContextFactory();}
    }
    if(!context)return null;
    if(context.state==='suspended'){try{context.resume().catch(()=>{});}catch{}}
    return context;
   }catch{return null;}
  }
  function unlock(){
   const ctx=audioContext();
   if(!ctx||typeof ctx.createBuffer!=='function'||typeof ctx.createBufferSource!=='function')return;
   try{
    const quiet=ctx.createBuffer(1,1,22050),source=ctx.createBufferSource();
    source.buffer=quiet;source.connect(ctx.destination);source.start(0);
   }catch{}
  }
  if(typeof document!=='undefined'){
   const onGesture=()=>{
    unlock();
    document.removeEventListener('pointerdown',onGesture,true);
    document.removeEventListener('keydown',onGesture,true);
    document.removeEventListener('touchstart',onGesture,true);
   };
   document.addEventListener('pointerdown',onGesture,true);
   document.addEventListener('keydown',onGesture,true);
   document.addEventListener('touchstart',onGesture,true);
   if(typeof navigator!=='undefined'&&navigator.userActivation?.hasBeenActive)unlock();
  }
  function pickVoice(voices){
   const zh=voices.filter(item=>/^zh([-_]|$)/i.test(item?.lang||''));
   if(!zh.length)return null;
   const score=item=>{
    const name=String(item?.name||'').toLowerCase();
    let value=0;
    if(/natural|neural|online/.test(name))value+=6;
    if(/xiaoxiao|xiaoyi|yunxi|yunyang|yunjian|xiaomo/.test(name))value+=4;
    if(/yaoyao/.test(name))value+=2;
    if(/huihui/.test(name))value+=1;
    if(item?.localService===false)value+=1;
    return value;
   };
   return zh.slice().sort((a,b)=>score(b)-score(a))[0]||null;
  }
  function speakInBrowser(spoken){
   if(!canBrowser)return false;
   try{
    try{synth.cancel?.();}catch{}
    const Ctor=synth.Utterance||globalThis.SpeechSynthesisUtterance||function Utterance(value){this.text=value;};
    const utter=new Ctor(spoken);
    const voice=pickVoice(typeof synth.getVoices==='function'?synth.getVoices()||[]:[]);
    try{if(voice)utter.voice=voice;}catch{}
    try{utter.lang=voice?.lang||'zh-CN';}catch{}
    try{utter.rate=1;}catch{}
    try{utter.pitch=1;}catch{}
    synth.speak(utter);
    return true;
   }catch{return false;}
  }
  async function playBlob(blob,id){
   if(id!==serial)return false;
   const ctx=audioContext();
   if(ctx&&typeof ctx.decodeAudioData==='function'&&typeof ctx.createBufferSource==='function'&&typeof ctx.createBuffer==='function'){
    const raw=typeof blob.arrayBuffer==='function'?await blob.arrayBuffer():null;
    if(!raw||id!==serial)return false;
    const buffer=await new Promise((resolve,reject)=>{try{ctx.decodeAudioData(raw,resolve,reject);}catch(error){reject(error);}});
    if(id!==serial)return false;
    const source=ctx.createBufferSource();
    source.buffer=buffer;
    source.connect(ctx.destination);
    currentSource=source;
    source.onended=()=>{if(currentSource===source)currentSource=null;};
    source.start(0);
    return true;
   }
   if(typeof audioCtor!=='function')return false;
   const url=URL.createObjectURL(blob);
   const audio=new audioCtor(url);
   currentAudio=audio;
   const release=()=>{try{URL.revokeObjectURL(url);}catch{} if(currentAudio===audio)currentAudio=null;};
   audio.addEventListener('ended',release);
   audio.addEventListener('error',release);
   await audio.play();
   return true;
  }
  async function speakFromServer(spoken,id){
   const response=await fetchImpl(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({text:spoken})});
   if(!response.ok)throw new Error('tts_unavailable');
   const blob=await response.blob();
   return playBlob(blob,id);
  }
  function stopAll(){
   clearTimeout(timer);timer=0;
   if(currentSource){try{currentSource.stop();}catch{} try{currentSource.disconnect?.();}catch{} currentSource=null;}
   if(currentAudio){try{currentAudio.pause?.();currentAudio.currentTime=0;}catch{} currentAudio=null;}
   try{synth?.cancel?.();}catch{}
  }
  return {
   configured:canBrowser||serverOk,
   server:serverOk,
   speak(text){
    const spoken=spokenAnswer(text);
    if(!spoken)return {spoken:false,reason:'empty',text:''};
    const id=++serial;
    stopAll();
    if(serverOk){
     timer=setTimeout(()=>{timer=0;speakFromServer(spoken,id).catch(()=>{if(id===serial)speakInBrowser(spoken);});},settleMs);
     return {spoken:true,reason:'server',text:spoken};
    }
    if(!canBrowser)return {spoken:false,reason:'unconfigured',text:spoken};
    speakInBrowser(spoken);
    return {spoken:true,reason:'browser',text:spoken};
   },
   cancel(){serial++;stopAll();},
  };
 }
 const EXPLAIN_SPAN=2.4,NOD_SPAN=.82;
 function explainLevel(t){
  if(t<=0||t>=EXPLAIN_SPAN)return 0;
  return Math.sin(Math.PI*clamp(t/EXPLAIN_SPAN,0,1));
 }
 function nodLevel(t){
  if(t<=0||t>=NOD_SPAN)return 0;
  const u=clamp(t/NOD_SPAN,0,1);
  const edge=u<0.28?u/0.28:u>0.72?(1-u)/0.28:1;
  return Math.sin(edge*Math.PI/2);
 }
 function poseAngles(overlay){
  const breath=clamp(overlay?.breath||0,0,1),think=clamp(overlay?.think||0,0,1),explain=clamp(overlay?.explain||0,0,1),nod=clamp(overlay?.nod||0,-1,1),point=clamp(overlay?.point||0,0,1);
  const inhale=Math.sin(overlay?.breathPhase||0);
  // Angles are character-space: X is across the shoulders, Y is up, Z is the model's forward.
  // Signs were checked against the Idle pose so the hands stay in front of the chest.
  return {
   spineX:clamp(breath*inhale*.04,-.045,.045),
   clavicle:clamp(breath*Math.max(0,inhale)*.08,0,.1),
   headX:clamp(nod*.36+think*.04,-.36,.36),
   headZ:clamp(-think*.09,-.12,.12),
   upperR:clamp(think*.72+explain*.7+point*.58,0,.78),
   upperRIn:clamp(think*.18+explain*.08,0,.24),
   lowerR:clamp(think*.8+explain*.38,0,.86),
   upperL:clamp(explain*.3,0,.32),
   upperLIn:clamp(explain*.06,0,.1),
   lowerL:clamp(explain*.24,0,.28),
  };
 }
 function createController({strideHeights=.72,greetDuration=2.4,contactPhases=[0.40625,0.8125]}={}){
  const contacts=contactPhases.filter(Number.isFinite).map(modulo).sort((a,b)=>a-b);
  if(!contacts.length)contacts.push(0,.5);
  const state={mode:'idle',yaw:Math.PI,walkPhase:0,walkTotal:0,idleTime:0,greetTime:WAVE_START,thinkTime:THINK_START,talkTime:TALK_START,pointTime:0,sorryTime:0,ackTime:0,readyTime:0,thinkClock:0,weights:{idle:1,walk:0,greet:0,think:0,talk:0,point:0,sorry:0,ack:0,ready:0},speed:0,conversation:false,speechSerial:0,greetSerial:0,jaw:0,jawRemaining:0,gestureRemaining:0,gestureDuration:0,stop:null,turnTarget:Math.PI,departureReady:false,greeting:false,welcomed:false,answerSerial:0,briefSerial:0,plan:null,previewPose:'',previewSerial:0,previewT:0,pose:'breathe',gestureSource:'live',overlay:{breath:1,think:0,explain:0,nod:0,point:0,breathPhase:0,explainPhase:0}};
  function snapshot(){
   state.yaw=Math.atan2(Math.sin(state.yaw),Math.cos(state.yaw));
   return {...state,weights:{...state.weights},overlay:{...state.overlay},plan:state.plan?{...state.plan}:null,stop:state.stop?{...state.stop}:null,contactPhases:[...contacts]};
  }
  function blend(targets,dt){
   const rate=1-Math.exp(-dt/.12);
   let sum=0;
   for(const key of ['walk','greet','think','talk','point','sorry','ack','ready']){
    state.weights[key]+=(targets[key]-(state.weights[key]||0))*rate;
    sum+=state.weights[key];
   }
   if(sum>1){for(const key of ['walk','greet','think','talk','point','sorry','ack','ready'])state.weights[key]/=sum;sum=1;}
   state.weights.idle=Math.max(0,1-sum);
  }
  function nextContact(){
   let advance=Infinity;
   for(const phase of contacts){const d=modulo(phase-state.walkPhase);if(Math.min(d,1-d)<.015)return 0;if(d<advance)advance=d;}
   return advance<.015?0:advance;
  }
  function startGreet(){
   state.greeting=true;state.gestureDuration=Math.max(.8,greetDuration);state.gestureRemaining=state.gestureDuration;state.greetTime=WAVE_START;
  }
  function step(input={}){
   const dt=clamp(Number.isFinite(input.dt)?input.dt:0,0,.08),conversation=input.conversation===true;
   const departureYaw=input.departureDirection==='left'?-Math.PI/2:input.departureDirection==='right'?Math.PI/2:null;
   const departing=departureYaw!==null&&!conversation;
   const routeRequested=input.walkRequested===true&&!conversation;
   const routeYaw=input.direction==='left'?-Math.PI/2:Math.PI/2;
   const faceUser=conversation||input.faceUser===true||state.greeting;
   const restingYaw=faceUser?0:departing?departureYaw:routeRequested?routeYaw:Math.PI;
   state.departureReady=false;
   const opened=conversation&&!state.conversation;
   state.conversation=conversation;
   const preview=input.gesturePreview||'';
   const previewSerial=Number.isFinite(input.previewSerial)?input.previewSerial:0;
   if(preview!==state.previewPose||previewSerial!==state.previewSerial){
    const previousPreview=state.previewPose;
    state.previewPose=preview;state.previewSerial=previewSerial;state.previewT=0;
    if(preview==='welcome'&&!routeRequested)startGreet();
    else if(previousPreview==='welcome'){state.greeting=false;state.gestureRemaining=0;}
   }
   if(Number.isFinite(input.greetSerial)&&input.greetSerial!==state.greetSerial){state.greetSerial=input.greetSerial;if(!routeRequested)startGreet();}
   if(Number.isFinite(input.speechSerial)&&input.speechSerial!==state.speechSerial)state.speechSerial=input.speechSerial;
   if(opened&&!state.welcomed&&!preview&&input.waiting!==true){state.welcomed=true;if(!routeRequested)startGreet();}
   state.jaw=0;state.jawRemaining=0;
   if(input.reduced===true){
    state.mode=conversation?'listen':'idle';state.yaw=conversation||input.faceUser===true?0:Math.PI;state.weights={idle:1,walk:0,greet:0,think:0,talk:0,point:0,sorry:0,ack:0,ready:0};state.speed=0;state.stop=null;state.jaw=0;state.jawRemaining=0;state.greeting=false;state.gestureRemaining=0;state.plan=null;state.pose='breathe';state.gestureSource='live';state.overlay={breath:0,think:0,explain:0,nod:0,point:0,breathPhase:state.overlay.breathPhase,explainPhase:0};return snapshot();
   }
   if(input.ambientPaused===true){
    if(conversation||input.faceUser===true)state.yaw+=difference(0,state.yaw)*Math.min(1,dt*5);
    return snapshot();
   }
   state.idleTime+=dt;
   const distance=Number.isFinite(input.distanceHeights)?Math.abs(input.distanceHeights):0;
   const speed=dt>0?distance/dt:0;
   state.speed+=(speed-state.speed)*(1-Math.exp(-dt/.08));
   const moving=routeRequested&&!departing&&distance>0.000001&&speed>.004;
   const waiting=input.waiting===true&&conversation;
   const querying=input.querying===true&&conversation;
   const previewHold=!waiting&&!querying&&!!state.previewPose;
   if(querying||waiting||moving){state.plan=null;if(waiting){state.greeting=false;state.gestureRemaining=0;}}
   else if(Number.isFinite(input.answerSerial)&&input.answerSerial!==state.answerSerial){
    state.answerSerial=input.answerSerial;
    state.answerKind=input.answerKind==='model'||input.answerKind==='statistics'||input.answerKind==='unavailable'?input.answerKind:'';
    if(input.answerSerial>0&&!previewHold&&state.answerKind==='unavailable'){
     state.plan={kind:'sorry',t:0,hold:SHRUG_SPAN};
     state.greeting=false;state.gestureRemaining=0;state.sorryTime=0;
    }else if(input.answerSerial>0&&!previewHold&&state.answerKind==='statistics'){
     state.plan={kind:'ack',t:0,hold:ACK_SPAN};
     state.greeting=false;state.gestureRemaining=0;state.ackTime=0;
    }else if(input.answerSerial>0&&!previewHold&&state.answerKind!=='unavailable'){
     state.plan={kind:'explain',t:0,hold:state.answerKind==='model'?MODEL_EXPLAIN:TALK_SPAN,then:state.answerKind==='model'?'ready':''};
     state.greeting=false;state.gestureRemaining=0;state.talkTime=TALK_START;
    }
   }
   if(input.answerKind==='unavailable'&&state.plan&&state.plan.kind!=='sorry'&&!state.plan.brief)state.plan=null;
   if(state.plan||(previewHold&&state.previewPose==='think')){state.greeting=false;state.gestureRemaining=0;}
   let targetWalk=0,targetGreet=0,desired=restingYaw;
   if(moving){
    state.stop=null;state.greeting=false;state.gestureRemaining=0;state.plan=null;state.walkTotal+=distance/strideHeights;state.walkPhase=modulo(state.walkTotal);
    state.mode=state.weights.walk<.96?'start':'walk';targetWalk=1;
    desired=input.direction==='left'?-Math.PI/2:Math.PI/2;state.turnTarget=desired;
   }else{
    if(!state.stop&&state.weights.walk>.03){const advance=nextContact();state.stop={kind:'settle',elapsed:0,duration:clamp(.16+advance*.35,.16,.30),from:state.walkTotal,advance,weight:state.weights.walk,facing:state.turnTarget};}
    if(state.stop){
     const stop=state.stop;stop.elapsed+=dt;desired=stop.facing;
     if(stop.kind==='settle'){
      const p=clamp(stop.elapsed/stop.duration,0,1);state.walkTotal=stop.from+stop.advance*(1-Math.pow(1-p,3));state.walkPhase=modulo(state.walkTotal);state.mode='settle';targetWalk=stop.weight;
      if(p>=1){stop.kind='plant';stop.elapsed=0;}
     }else{
      state.mode='plant';targetWalk=0;
      if(stop.elapsed>.34||state.weights.walk<.015){state.stop=null;state.weights.walk=0;state.mode=conversation?'listen':'idle';desired=restingYaw;}
     }
    }else if(Number.isFinite(input.briefSerial)&&input.briefSerial!==state.briefSerial){
     state.briefSerial=input.briefSerial;
     if(input.briefSerial>0&&!previewHold&&!querying&&!waiting){
      state.plan={kind:'point',t:0,hold:POINT_SPAN,brief:true};
      state.greeting=false;state.gestureRemaining=0;state.pointTime=0;
     }
    }else if(state.greeting||state.gestureRemaining>0){
     state.mode='greet';targetGreet=1;desired=0;
     state.greetTime=Math.min(WAVE_START+2.6,state.greetTime+dt);
     state.gestureRemaining=Math.max(0,state.gestureRemaining-dt);
     if(state.gestureRemaining<=0){state.greeting=false;targetGreet=0;state.mode=conversation?'listen':'idle';desired=restingYaw;}
    }    else if(conversation)state.mode='listen';
    else state.mode='idle';
   }
   if(!moving&&!state.stop&&previewHold&&state.previewPose==='welcome'){
    state.previewT+=dt;state.greetTime=WAVE_START+(state.previewT%2.4);targetGreet=1;state.mode='greet';desired=0;state.greeting=true;state.gestureRemaining=greetDuration;
   }
   let targetThink=0,targetTalk=0,targetPoint=0,targetSorry=0,targetAck=0,targetReady=0;
   const still=!moving&&!state.stop;
   if(still&&waiting)targetThink=1;
   else if(still&&previewHold&&state.previewPose==='think')targetThink=1;
   else if(still&&previewHold&&state.previewPose==='explain')targetTalk=1;
   else if(still&&previewHold&&state.previewPose==='point')targetPoint=1;
   else if(still&&previewHold&&state.previewPose==='sorry')targetSorry=1;
   else if(still&&previewHold&&state.previewPose==='ack')targetAck=1;
   else if(still&&previewHold&&state.previewPose==='ready')targetReady=1;
   else if(still&&state.plan&&state.plan.kind==='explain')targetTalk=1;
   else if(still&&state.plan&&state.plan.kind==='point')targetPoint=1;
   else if(still&&state.plan&&state.plan.kind==='sorry')targetSorry=1;
   else if(still&&state.plan&&state.plan.kind==='ack')targetAck=1;
   else if(still&&state.plan&&state.plan.kind==='ready')targetReady=1;
   blend({walk:targetWalk,greet:targetGreet,think:targetThink,talk:targetTalk,point:targetPoint,sorry:targetSorry,ack:targetAck,ready:targetReady},dt);
   const facingUser=faceUser||state.greeting||previewHold;
   const turn=difference(desired,state.yaw),maxTurn=dt*(moving?7:facingUser?11:4.5);
   state.yaw+=clamp(turn,-maxTurn,maxTurn);
   if(!moving&&!state.stop&&Math.abs(turn)>.04&&state.mode!=='greet')state.mode='turn';
   state.departureReady=departing&&!state.stop&&state.weights.walk<.015&&state.weights.greet<.015&&Math.abs(difference(departureYaw,state.yaw))<.025;
   state.headLead=clamp(difference(desired,state.yaw)*.15,-.12,.12);
   state.jaw=0;state.jawRemaining=0;
   const attend=input.attend===true&&!conversation;
   let breathTarget=moving||state.stop?0:1;
   if(targetThink>0){state.thinkClock+=dt;state.thinkTime=THINK_START+(state.thinkClock%THINK_SPAN);}
   if(moving||state.stop){breathTarget=0;state.pose=state.mode;state.gestureSource='live';}
   else if(waiting){breathTarget=.45;state.pose='think';state.gestureSource='live';}
   else if(previewHold){
    state.gestureSource='preview';
    if(state.previewPose==='think'){breathTarget=.4;state.pose='think';}
    else if(state.previewPose==='welcome'){breathTarget=.2;state.pose='welcome';}
    else if(state.previewPose==='nod'||state.previewPose==='breathe'){breathTarget=1;state.pose='breathe';}
    else if(state.previewPose==='explain'){state.previewT+=dt;state.talkTime=TALK_START+(state.previewT%TALK_SPAN);breathTarget=.3;state.pose='explain';}
    else if(state.previewPose==='point'){state.previewT+=dt;state.pointTime=state.previewT%POINT_SPAN;breathTarget=.3;state.pose='point';}
    else if(state.previewPose==='sorry'){state.previewT+=dt;state.sorryTime=state.previewT%SHRUG_SPAN;breathTarget=.3;state.pose='sorry';}
    else if(state.previewPose==='ack'){state.previewT+=dt;state.ackTime=state.previewT%ACK_SPAN;breathTarget=.3;state.pose='ack';}
    else if(state.previewPose==='ready'){state.previewT+=dt;state.readyTime=state.previewT%READY_SPAN;breathTarget=.3;state.pose='ready';}
    else {breathTarget=1;state.pose='breathe';}
   }else if(state.plan&&state.plan.kind==='explain'){
    state.plan.t+=dt;state.gestureSource='live';state.talkTime=TALK_START+(state.plan.t%TALK_SPAN);breathTarget=.3;state.pose='explain';
    if(state.plan.t>=(state.plan.hold||TALK_SPAN))state.plan=state.plan.then==='ready'?{kind:'ready',t:0,hold:READY_SPAN}:null;
   }else if(state.plan&&state.plan.kind==='point'){
    state.plan.t+=dt;state.gestureSource='live';state.pointTime=Math.min(POINT_SPAN,state.plan.t);breathTarget=.3;state.pose='point';
    if(state.plan.t>=(state.plan.hold||POINT_SPAN))state.plan=null;
   }else if(state.plan&&state.plan.kind==='sorry'){
    state.plan.t+=dt;state.gestureSource='live';state.sorryTime=Math.min(SHRUG_SPAN,state.plan.t);breathTarget=.3;state.pose='sorry';
    if(state.plan.t>=(state.plan.hold||SHRUG_SPAN))state.plan=null;
   }else if(state.plan&&state.plan.kind==='ack'){
    state.plan.t+=dt;state.gestureSource='live';state.ackTime=Math.min(ACK_SPAN,state.plan.t);breathTarget=.3;state.pose='ack';
    if(state.plan.t>=(state.plan.hold||ACK_SPAN))state.plan=null;
   }else if(state.plan&&state.plan.kind==='ready'){
    state.plan.t+=dt;state.gestureSource='live';state.readyTime=Math.min(READY_SPAN,state.plan.t);breathTarget=.3;state.pose='ready';
    if(state.plan.t>=(state.plan.hold||READY_SPAN))state.plan=null;
   }else if(state.greeting){breathTarget=.15;state.pose='welcome';state.gestureSource=state.previewPose==='welcome'?'preview':'live';}
   else if(attend){breathTarget=.4;state.pose='attend';state.gestureSource='live';}
   else {breathTarget=1;state.pose='breathe';state.gestureSource='live';}
   const rate=1-Math.exp(-dt/.16);
   state.overlay.breath+=(breathTarget-state.overlay.breath)*rate;
   state.overlay.think=0;state.overlay.explain=0;state.overlay.nod=0;state.overlay.point=0;
   state.overlay.breathPhase=state.idleTime*1.15;
   for(const key of ['breath','think','explain','nod','point'])if(Math.abs(state.overlay[key])<.001)state.overlay[key]=0;
   return snapshot();
  }
  return {step,snapshot};
 }
 function createObservationMotion(){
  let time=0,headYaw=0,headPitch=0,spineRoll=0;
  const snapshot=()=>({headYaw,headPitch,spineRoll});
  return {step({dt=0,mode='idle',paused=false,reduced=false,walkWeight=0,greetWeight=0,think=0,nod=0}={}){
   if(reduced){headYaw=headPitch=spineRoll=0;return snapshot();}
   if(paused)return snapshot();
   dt=Math.min(.08,Math.max(0,Number.isFinite(dt)?dt:0));time+=dt;
   const resting=mode==='idle'||mode==='listen'||mode==='turn';
   const quiet=Math.max(clamp(think,0,1),Math.abs(clamp(nod,-1,1)));
   const weight=resting?Math.max(0,Math.min(1,1-walkWeight-greetWeight))*(1-quiet*.85):0;
   const rate=1-Math.exp(-dt/.35);
   const yaw=weight*(mode==='listen'?.045:.10)*Math.sin(time*.42);
   const pitch=weight*.022*Math.sin(time*.68+.4);
   const roll=weight*.014*Math.sin(time*1.05);
   headYaw+=(yaw-headYaw)*rate;headPitch+=(pitch-headPitch)*rate;spineRoll+=(roll-spineRoll)*rate;
   return snapshot();
  }};
 }
 return {createController,createObservationMotion,mapClips,resolveBones,resolveGestureBones,isConfirmedAnswer,answerKind,queryFocus,spokenAnswer,createSpeech,poseAngles,explainLevel,nodLevel};
});
