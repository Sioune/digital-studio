'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {createCoverCache}=require('../cover-cache.cjs');

const image=n=>({body:Buffer.alloc(n),contentType:'image/png'});
test('deduplicates simultaneous requests and separates work and source versions',async()=>{
 let loads=0,transforms=0;const cache=createCoverCache({transform:async i=>{transforms++;return i}});
 const load=async()=>{loads++;await new Promise(r=>setTimeout(r,10));return image(8)};
 await Promise.all([cache.get('a:one',load),cache.get('a:one',load),cache.get('a:one',load)]);
 await cache.get('a:one',load);await cache.get('b:one',load);await cache.get('a:two',load);
 assert.equal(loads,3);assert.equal(transforms,3);
});
test('cache evicts least recently used entries and respects its byte budget',async()=>{
 const cache=createCoverCache({maxBytes:10,maxEntries:2,transform:async i=>i});let loads=0;
 const load=async()=>{loads++;return image(5)};
 await cache.get('a',load);await cache.get('b',load);await cache.get('a',load);await cache.get('c',load);await cache.get('b',load);
 assert.equal(loads,4);
});
test('failed conversion preserves the original and concurrent work is bounded',async()=>{
 let active=0,peak=0;const cache=createCoverCache({concurrency:2,transform:async()=>{throw Error('unavailable')}});
 const source=image(5);const load=async()=>{active++;peak=Math.max(peak,active);await new Promise(r=>setTimeout(r,10));active--;return source};
 const values=await Promise.all([1,2,3,4,5].map(n=>cache.get(String(n),load)));
 assert.ok(peak<=2);assert.ok(values.every(value=>value===source));
});
