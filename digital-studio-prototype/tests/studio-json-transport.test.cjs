'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),http=require('node:http'),zlib=require('node:zlib'),{requestPage,MAX_BYTES}=require('../studio-json-transport.cjs');
async function serve(t,handler){const server=http.createServer(handler);await new Promise(r=>server.listen(0,'127.0.0.1',r));t.after(async()=>{server.closeAllConnections();await new Promise(r=>server.close(r))});return 'http://127.0.0.1:'+server.address().port}
const token='sr_synthetic_transport_token',read=(url,options)=>requestPage(url,token,{requestImpl:http.request,...options});
test('gzip, Brotli, deflate and identity deliver the same full UTF-8 JSON across fragmented responses',async t=>{
 const value={works:Array.from({length:250},(_,i)=>({id:'w-'+i,title:'中文封面和制作阶段 '+i,done:i%3===0})),next_cursor:'下一页',missing:null},body=Buffer.from(JSON.stringify(value));
 for(const encoding of ['gzip','br','deflate','identity']){
  const bytes=encoding==='gzip'?zlib.gzipSync(body):encoding==='br'?zlib.brotliCompressSync(body):encoding==='deflate'?zlib.deflateSync(body):body;
  const url=await serve(t,(req,res)=>{assert.equal(req.headers.authorization,'Bearer '+token);assert.equal(req.headers['accept-encoding'],'gzip, deflate, br');res.writeHead(200,{'Content-Type':'application/json','Content-Encoding':encoding});for(let i=0;i<bytes.length;i+=19)res.write(bytes.subarray(i,i+19));res.end()});assert.deepEqual(await read(url),value);
 }
});
test('an omitted encoding remains compatible with the current plain JSON endpoint',async t=>{const url=await serve(t,(_,res)=>res.end('{"works":[],"total":0}'));assert.deepEqual(await read(url),{works:[],total:0})});
test('malformed and truncated compressed documents fail instead of returning partial tasks',async t=>{
 for(const body of [Buffer.from('not compressed'),zlib.gzipSync(Buffer.from('{"works":[1,2,3]}')).subarray(0,15)]){const url=await serve(t,(_,res)=>{res.writeHead(200,{'Content-Encoding':'gzip'});res.end(body)});await assert.rejects(read(url),{code:'invalid_schema'})}
});
test('the decoded response limit still applies to a small compressed payload and identity keeps its limit',async t=>{
 const body=Buffer.from(JSON.stringify({title:'a'.repeat(MAX_BYTES+1)}));for(const encoded of [true,false]){const url=await serve(t,(_,res)=>{res.writeHead(200,{'Content-Encoding':encoded?'br':'identity'});res.end(encoded?zlib.brotliCompressSync(body):body)});await assert.rejects(read(url),{code:'response_too_large'})}
});
test('unsupported encodings and invalid JSON remain explicit source errors',async t=>{
 for(const [encoding,body]of [['zstd','{}'],['gzip',zlib.gzipSync(Buffer.from('not JSON'))]]){const url=await serve(t,(_,res)=>{res.writeHead(200,{'Content-Encoding':encoding});res.end(body)});await assert.rejects(read(url),{code:'invalid_schema'})}
});
test('status errors retain their original meaning without trying to decode error bodies',async t=>{
 for(const [status,code]of [[401,'upstream_unauthorized'],[403,'upstream_forbidden'],[404,'upstream_not_found'],[429,'upstream_rate_limited'],[500,'upstream_http_error']]){const url=await serve(t,(_,res)=>{res.writeHead(status,{'Content-Encoding':'gzip'});res.end('an error page')});await assert.rejects(read(url),{code})}
});
test('an interrupted response fails and does not leave an unfinished decompressor',async t=>{
 const url=await serve(t,(_,res)=>{res.writeHead(200,{'Content-Encoding':'gzip'});res.write(zlib.gzipSync(Buffer.from('{"works":[]}')).subarray(0,10));setTimeout(()=>res.destroy(),15)});await assert.rejects(read(url),{code:'upstream_network'});
});
test('cancellation and inactive connections finish with an error rather than hanging',async t=>{
 let entered;const incoming=new Promise(r=>entered=r),url=await serve(t,()=>entered());const ctrl=new AbortController(),pending=read(url,{signal:ctrl.signal});await incoming;ctrl.abort();await assert.rejects(pending,{code:'upstream_network'});await assert.rejects(read(url,{timeoutMs:20}),{code:'upstream_timeout'});
});
