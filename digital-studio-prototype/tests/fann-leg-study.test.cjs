'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const root=path.resolve(__dirname,'..'),study=path.join(root,'design/fann-idle-study-20261112');
const digest=b=>crypto.createHash('sha256').update(b).digest('hex');
test('generated experimental renderer parses as JavaScript',()=>{
 const result=require('node:child_process').spawnSync(process.execPath,['--check',path.join(study,'candidate-renderer.js')],{encoding:'utf8'});
 assert.equal(result.status,0,result.stderr);
});
test('leg-study asset changes only the four walk-rotation buffer views',()=>{
 const original=fs.readFileSync(path.join(root,'dist/fann-3d.glb')),candidate=fs.readFileSync(path.join(study,'fann-leg-study.glb')),manifest=JSON.parse(fs.readFileSync(path.join(study,'leg-study-manifest.json')));
 assert.equal(digest(original),manifest.source_sha256);assert.equal(digest(candidate),manifest.output_sha256);assert.equal(candidate.length,original.length);
 const n=original.readUInt32LE(12),json=JSON.parse(original.subarray(20,20+n).toString());assert.deepEqual(candidate.subarray(0,20+n+8),original.subarray(0,20+n+8));
 const views=new Set(manifest.edits.map(x=>x.view));assert.equal(views.size,4);const offset=20+n+8;
 for(let i=0;i<json.bufferViews.length;i++){const v=json.bufferViews[i],start=offset+(v.byteOffset||0),end=start+v.byteLength;assert.equal(candidate.subarray(start,end).equals(original.subarray(start,end)),!views.has(i),'buffer view '+i)}
});
test('experimental correction and both stride representations use measured leg data',()=>{
 const a=JSON.parse(fs.readFileSync(path.join(study,'leg-selected-calibration.json'))),raw=JSON.parse(fs.readFileSync(path.join(study,'leg-calibration.json')));
 assert.equal(a.source_model_sha256,digest(fs.readFileSync(path.join(study,'fann-leg-study.glb'))));assert.equal(a.ground_correction.length,64);
 const residual=a.ground_correction.map((lift,i)=>Math.min(raw.flat_stance.Left.minimum_y_samples[i],raw.flat_stance.Right.minimum_y_samples[i])+lift);
 assert.ok(Math.min(...residual)>-.003);assert.ok(Math.max(...residual)<.002);assert.ok(Math.abs(a.recommended_stride_body_front-a.measured_model_forward_stride*a.actor_scale/a.camera_vertical_span/a.body_to_host.front)<1e-10);
});
test('blend correction is bounded on independently sampled intermediate phases and weights',()=>{
 const cal=JSON.parse(fs.readFileSync(path.join(study,'leg-selected-calibration.json'))),hold=JSON.parse(fs.readFileSync(path.join(study,'blend-ground-holdout.json'))),result=JSON.parse(fs.readFileSync(path.join(study,'blend-grid-holdout-result.json')));
 assert.equal(hold.model_sha256,cal.source_model_sha256);assert.deepEqual(cal.ground_blend_grid.weights,[0,.25,.5,.75,1]);assert.equal(cal.ground_blend_grid.values.length,5);assert.ok(cal.ground_blend_grid.values.every(row=>row.length===32&&row.every(Number.isFinite)));
 assert.equal(result.count,128);assert.ok(result.grid.min>-.006&&result.grid.max<.004);assert.ok(result.grid.mean_abs<result.old.mean_abs);
});
test('idle-aware grid covers four poses and reduces error on unseen intermediate poses',()=>{
 const cal=JSON.parse(fs.readFileSync(path.join(study,'leg-selected-calibration.json'))),hold=JSON.parse(fs.readFileSync(path.join(study,'idle-blend-holdout-result.json'))),grid=cal.ground_idle_blend_grid;
 assert.deepEqual(grid.idle_phases,[0,.25,.5,.75]);assert.deepEqual(grid.weights,[0,.25,.5,.75,1]);assert.equal(grid.values.length,4);assert.ok(grid.values.every(g=>g.length===5&&g.every(row=>row.length===32&&row.every(Number.isFinite))));
 assert.equal(hold.count,512);assert.ok(hold.corrected.mean_abs<hold.old.mean_abs);assert.ok(hold.corrected.min>-.006&&hold.corrected.max<.004);
});
