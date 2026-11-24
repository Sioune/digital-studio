'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path'),os=require('node:os');
const {createDiskCoverCache}=require('../cover-disk-cache.cjs'),{createCoverCache}=require('../cover-cache.cjs');
const image=n=>({body:Buffer.alloc(n,7),contentType:'image/webp'});
async function directory(t){const dir=await fs.mkdtemp(path.join(os.tmpdir(),'studio-cover-test-'));t.after(async()=>{for(const name of await fs.readdir(dir))await fs.unlink(path.join(dir,name));await fs.rmdir(dir)});return dir}
test('a fresh cache instance reuses the stored display copy without downloading or recompressing the source',async t=>{
 const diskDir=await directory(t);let loads=0,transforms=0;const opts={diskDir,transform:async()=>{transforms++;return image(12)}};const load=async()=>{loads++;return image(30)};
 const a=await createCoverCache(opts).get('work-a:source-one:640x480',load);const b=await createCoverCache(opts).get('work-a:source-one:640x480',load);assert.deepEqual(a.body,b.body);assert.equal(b.contentType,'image/webp');assert.equal(loads,1);assert.equal(transforms,1);
 await createCoverCache(opts).get('work-a:source-two:640x480',load);await createCoverCache(opts).get('work-b:source-one:640x480',load);assert.equal(loads,3);assert.equal((await fs.readdir(diskDir)).filter(n=>n.endsWith('.tmp')).length,0);
});
test('persistent copies have bounded size and count and disk reads update their eviction order',async t=>{
 const directoryPath=await directory(t),disk=createDiskCoverCache({directory:directoryPath,maxBytes:12,maxEntries:2});await disk.set('a',image(5));await disk.set('b',image(5));assert.ok(await disk.get('a'));await disk.set('c',image(5));assert.equal(await disk.get('b'),null);assert.ok(await disk.get('a'));assert.ok(await disk.get('c'));assert.equal((await fs.readdir(directoryPath)).length,2);
 await disk.set('too-large',image(20));assert.equal(await disk.get('too-large'),null);assert.equal((await fs.readdir(directoryPath)).length,2);
});
test('damaged disk entries and an unavailable cache directory fall back to the source without blocking display',async t=>{
 const diskDir=await directory(t);await createDiskCoverCache({directory:diskDir}).set('one',image(4));const file=path.join(diskDir,(await fs.readdir(diskDir))[0]);await fs.writeFile(file,Buffer.from([255,1,2,3]));let loads=0;
 const value=await createCoverCache({diskDir,transform:async i=>i}).get('one',async()=>{loads++;return image(4)});assert.equal(loads,1);assert.equal(value.body.length,4);
 const badDir=path.join(diskDir,'ordinary-file');await fs.writeFile(badDir,'not a directory');const cache=createCoverCache({diskDir:badDir,transform:async i=>i});assert.equal((await cache.get('two',async()=>image(6))).body.length,6);
});
test('same-key requests deduplicate while the persistent store is opening, and failed loads are retryable',async t=>{
 const diskDir=await directory(t),cache=createCoverCache({diskDir,transform:async i=>i});let loads=0;await Promise.all(Array.from({length:8},()=>cache.get('same',async()=>{loads++;return image(8)})));assert.equal(loads,1);
 await assert.rejects(cache.get('retry',async()=>{throw Error('network')}));assert.equal((await cache.get('retry',async()=>image(7))).body.length,7);
});
test('network work can overlap conversion while image transformations remain independently bounded',async()=>{
 let network=0,networkPeak=0,conversion=0,conversionPeak=0;const cache=createCoverCache({concurrency:4,transformConcurrency:2,transform:async i=>{conversion++;conversionPeak=Math.max(conversionPeak,conversion);await new Promise(r=>setTimeout(r,15));conversion--;return i}});
 await Promise.all(Array.from({length:8},(_,i)=>cache.get('job-'+i,async()=>{network++;networkPeak=Math.max(networkPeak,network);await new Promise(r=>setTimeout(r,5));network--;return image(8)})));assert.equal(networkPeak,4);assert.equal(conversionPeak,2);
});
