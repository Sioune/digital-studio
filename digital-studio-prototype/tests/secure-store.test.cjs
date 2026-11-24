'use strict';
const test=require('node:test');const assert=require('node:assert/strict');const fs=require('node:fs/promises');const os=require('node:os');const path=require('node:path');
const {save,load,remove,selectPort}=require('../安全保存并启动.cjs');
test('optional port defaults to 8765 and rejects malformed or out-of-range values',()=>{
 assert.equal(selectPort(undefined),8765);assert.equal(selectPort('8766'),8766);assert.equal(selectPort('1'),1);assert.equal(selectPort('65535'),65535);
 for(const bad of ['', '0', '65536', '-1', '2.5', ' 8766', '8766x', '123456', 'Infinity'])assert.throws(()=>selectPort(bad),/端口无效/);
});
test('current-user encrypted storage roundtrip, replacement and deletion', {skip:process.platform!=='win32'},async()=>{
 const temp=await fs.mkdtemp(path.join(os.tmpdir(),'studio-dpapi-test-'));const prior=process.env.LOCALAPPDATA;process.env.LOCALAPPDATA=temp;
 const folder=path.join(temp,'DigitalStudioReadOnly');const file=path.join(folder,'credential.dpapi');
 try{
  const one='sr_synthetic_test_token_12345',two='sr_synthetic_test_token_67890';
  await save(one);const ciphertext=await fs.readFile(file);assert.equal(ciphertext.includes(Buffer.from(one)),false);assert.equal(await load(),one);
  await save(two);assert.equal(await load(),two);
  await assert.rejects(save('bad'));assert.equal(await load(),two);
  await remove();await assert.rejects(fs.stat(file),e=>e.code==='ENOENT');
 }finally{await fs.unlink(file).catch(()=>{});await fs.rmdir(folder).catch(()=>{});await fs.rmdir(temp).catch(()=>{});if(prior===undefined)delete process.env.LOCALAPPDATA;else process.env.LOCALAPPDATA=prior;}
});
