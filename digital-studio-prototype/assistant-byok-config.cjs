'use strict';
const fs=require('node:fs/promises'),path=require('node:path'),{randomUUID}=require('node:crypto');
const DEFAULT={provider:'deepseek',base_url:'https://api.deepseek.com/v1',model:'deepseek-chat',enabled:true};
class ByokConfigError extends Error{constructor(code){super(code);this.code=code}}
function normalize(value){
 const provider=value?.provider==='custom'?'custom':'deepseek',model=String(value?.model||DEFAULT.model).trim();
 let url;try{url=new URL(provider==='deepseek'?DEFAULT.base_url:String(value?.base_url||''))}catch{throw new ByokConfigError('byok_invalid_endpoint')}
 const loopback=['127.0.0.1','localhost','[::1]'].includes(url.hostname);
 if((url.protocol!=='https:'&&!(url.protocol==='http:'&&loopback))||url.username||url.password||url.search||url.hash||/(^|\.)replit\.(com|app|dev|ai)$/i.test(url.hostname))throw new ByokConfigError('byok_invalid_endpoint');
 if(!model||model.length>160||/[\r\n]/.test(model))throw new ByokConfigError('byok_invalid_model');
 url.pathname=url.pathname.replace(/\/chat\/completions\/?$/,'').replace(/\/+$/,'');
 return {provider,base_url:url.href.replace(/\/$/,''),model,enabled:value?.enabled!==false,local:loopback};
}
const {createPlatformStorage}=require('./byok-local-store.cjs');
function createByokStore({file,encrypt,decrypt}={}){
 // Resolved on first use: Windows keeps DPAPI, other platforms use the
 // AES-256-GCM key file, and a caller that supplies all three keeps full control.
 let platform=null;const storage=()=>platform||(platform=createPlatformStorage());
 const target=()=>file||storage().file,enc=bytes=>(encrypt||storage().encrypt)(bytes),dec=bytes=>(decrypt||storage().decrypt)(bytes);
 async function read(){try{const stat=await fs.stat(target());if(stat.size>32768)throw new ByokConfigError('byok_config_unavailable');return JSON.parse(await fs.readFile(target(),'utf8'))}catch(e){if(e.code==='ENOENT')return {...DEFAULT};throw new ByokConfigError('byok_config_unavailable')}}
 function publicValue(value){const c=normalize(value);return {...c,key_saved:typeof value.encrypted_key==='string'&&!!value.encrypted_key,configured:c.enabled&&(c.local||!!value.encrypted_key),replit_ai_enabled:false,transport:'byok'}}
 async function status(){return publicValue(await read())}
 async function load(){const stored=await read(),c=normalize(stored);if(!c.enabled||(!c.local&&!stored.encrypted_key))throw new ByokConfigError('byok_not_configured');let api_key='';if(stored.encrypted_key){try{api_key=(await dec(Buffer.from(stored.encrypted_key,'base64'))).toString('utf8')}catch{throw new ByokConfigError('byok_key_unavailable')}}return {...c,api_key}}
 async function save(value){const previous=await read(),c=normalize(value);let encrypted_key;
  if(value.clear_key===true)encrypted_key=undefined;
  else if(typeof value.api_key==='string'&&value.api_key.trim()){
   const key=value.api_key.trim();if(key.length>4096||/[\r\n\0]/.test(key))throw new ByokConfigError('byok_invalid_key');
   encrypted_key=(await enc(Buffer.from(key,'utf8'))).toString('base64');
  }else if(normalize(previous).base_url===c.base_url)encrypted_key=previous.encrypted_key;
  const stored={version:1,...c,...(encrypted_key?{encrypted_key}:{})},targetFile=target();await fs.mkdir(path.dirname(targetFile),{recursive:true});const tmp=targetFile+'.'+randomUUID()+'.tmp';
  try{await fs.writeFile(tmp,JSON.stringify(stored),{encoding:'utf8',flag:'wx',mode:0o600});await fs.rename(tmp,targetFile)}finally{await fs.unlink(tmp).catch(()=>{})}
  return publicValue(stored);
 }
 return {status,load,save};
}
const store=createByokStore();
module.exports={createByokStore,normalize,DEFAULT,ByokConfigError,store};
