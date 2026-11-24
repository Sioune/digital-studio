'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {createObservationMotion}=require('../dist/fann-motion-controller.js');
function advance(motion,seconds,input={}){let result;for(let i=0;i<seconds*60;i++)result=motion.step({dt:1/60,...input});return result;}

test('observation is bounded over an hour and fades out for every travelling or speaking mode',()=>{
 const motion=createObservationMotion();let previous=motion.step(),range=0;
 for(let i=0;i<60*60*60;i++){
  const pose=motion.step({dt:1/60});range=Math.max(range,Math.abs(pose.headYaw));
  for(const [key,max]of [['headYaw',.1],['headPitch',.022],['spineRoll',.014]]){
   assert.ok(Number.isFinite(pose[key])&&Math.abs(pose[key])<=max);
   assert.ok(Math.abs(pose[key]-previous[key])<.005,'no sudden pose jump');
  }previous=pose;
 }
 assert.ok(range>.08,'a visible head turn exists');
 for(const mode of ['turn','start','walk','settle','plant','gesture']){
  advance(motion,3);const faded=advance(motion,3,{mode});
  assert.ok(Object.values(faded).every(x=>Math.abs(x)<.00003),mode+' yields to its base animation');
 }
});

test('pause holds the exact pose and clock; resuming continues without a time jump',()=>{
 const motion=createObservationMotion(),control=createObservationMotion();
 const before=advance(motion,4);advance(control,4);
 assert.deepEqual(advance(motion,12,{paused:true,mode:'walk'}),before);
 assert.deepEqual(motion.step({dt:1/60}),control.step({dt:1/60}));
});

test('listening keeps a smaller gaze and reduced motion removes all extra rotation',()=>{
 const motion=createObservationMotion();let max=0;
 for(let i=0;i<3600;i++){const p=motion.step({dt:1/60,mode:'listen'});max=Math.max(max,Math.abs(p.headYaw));}
 assert.ok(max>.03&&max<=.045);
 assert.deepEqual(motion.step({dt:1/60,reduced:true}),{headYaw:0,headPitch:0,spineRoll:0});
 assert.deepEqual(motion.step({dt:1/60,reduced:true,paused:true}),{headYaw:0,headPitch:0,spineRoll:0});
});
