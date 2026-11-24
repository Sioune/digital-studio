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
function createByokStore({file=path.join(process.env.LOCALAPPDATA||process.cwd(),'DigitalStudioReadOnly','fann-byok.json'),encrypt=bytes=>require('./安全保存并启动.cjs').dpapi(bytes,'encrypt'),decrypt=bytes=>require('./安全保存并启动.cjs').dpapi(bytes,'decrypt')}={}){
 async function read(){try{const stat=await fs.stat(file);if(stat.size>32768)throw new ByokConfigError('byok_config_unavailable');return JSON.parse(await fs.readFile(file,'utf8'))}catch(e){if(e.code==='ENOENT')return {...DEFAULT};throw new ByokConfigError('byok_config_unavailable')}}
 function publicValue(value){const c=normalize(value);return {...c,key_saved:typeof value.encrypted_key==='string'&&!!value.encrypted_key,configured:c.enabled&&(c.local||!!value.encrypted_key),replit_ai_enabled:false,transport:'byok'}}
 async function status(){return publicValue(await read())}
 async function load(){const stored=await read(),c=normalize(stored);if(!c.enabled||(!c.local&&!stored.encrypted_key))throw new ByokConfigError('byok_not_configured');let api_key='';if(stored.encrypted_key){try{api_key=(await decrypt(Buffer.from(stored.encrypted_key,'base64'))).toString('utf8')}catch{throw new ByokConfigError('byok_key_unavailable')}}return {...c,api_key}}
 async function save(value){const previous=await read(),c=normalize(value);let encrypted_key;
  if(value.clear_key===true)encrypted_key=undefined;
  else if(typeof value.api_key==='string'&&value.api_key.trim()){
   const key=value.api_key.trim();if(key.length>4096||/[\r\n\0]/.test(key))throw new ByokConfigError('byok_invalid_key');
   encrypted_key=(await encrypt(Buffer.from(key,'utf8'))).toString('base64');
  }else if(normalize(previous).base_url===c.base_url)encrypted_key=previous.encrypted_key;
  const stored={version:1,...c,...(encrypted_key?{encrypted_key}:{})};await fs.mkdir(path.dirname(file),{recursive:true});const tmp=file+'.'+randomUUID()+'.tmp';
  try{await fs.writeFile(tmp,JSON.stringify(stored),{encoding:'utf8',flag:'wx',mode:0o600});await fs.rename(tmp,file)}finally{await fs.unlink(tmp).catch(()=>{})}
  return publicValue(stored);
 }
 return {status,load,save};
}
const store=createByokStore();
module.exports={createByokStore,normalize,DEFAULT,ByokConfigError,store};
