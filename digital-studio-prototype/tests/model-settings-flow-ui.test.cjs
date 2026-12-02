'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),{chromium}=require('playwright'),{createStudioServer}=require('../studio-server.cjs'),listen=require('./helpers/listen-browser.cjs');
const saved=(extra={})=>({provider:'deepseek',model:'deepseek-chat',base_url:'https://api.deepseek.com/v1',enabled:true,key_saved:true,configured:true,transport:'byok',replit_ai_enabled:false,...extra});
async function setup(t,configure,{hash=true}={}){const at=new Date().toISOString(),server=createStudioServer({getSnapshot:()=>({version:1,status:'ok',observed_at:at,works:[],topics_status:'ok',topics_observed_at:at,topics:[],production_status:'ok',production_observed_at:at,production:[]})});await listen(server);const browser=await chromium.launch(),p=await browser.newPage();t.after(async()=>{await p.close();await browser.close();await new Promise(r=>server.close(r))});await p.route('**/fann-3d.js',r=>r.abort());await p.route('**/daza-3d.js',r=>r.abort());await p.route('**/api/studio/assistant/provider',r=>r.fulfill({json:saved()}));if(configure)await configure(p);await p.goto('http://127.0.0.1:'+server.address().port+'/'+(hash?'#model-settings':''));return p}
const loaded=p=>p.waitForFunction(()=>document.querySelector('.byok-status')?.textContent.includes('已配置'));

test('unsaved model changes cannot test an old saved model under the new label',async t=>{
 let tests=0;const p=await setup(t,async p=>p.route('**/api/studio/assistant/provider/test',r=>{tests++;return r.fulfill({json:{ok:true,model_info:{configured_model:'deepseek-chat'}}})}));await loaded(p);await p.getByLabel('模型名称').fill('another-model');await p.getByRole('button',{name:'测试连接',exact:true}).click();assert.equal(tests,0);assert.match(await p.locator('.byok-status').innerText(),/先保存/);
});
test('configuration fields stay disabled while their initial read is pending',async t=>{
 let release;const gate=new Promise(r=>release=r);t.after(()=>release());const p=await setup(t,async p=>p.route('**/api/studio/assistant/provider',async r=>{await gate;await r.fulfill({json:saved()})}));await p.locator('.byok-dialog[open]').waitFor();assert.equal(await p.getByLabel('模型名称').isDisabled(),true);assert.equal(await p.getByLabel('模型 API Key').isDisabled(),true);release();await loaded(p);assert.equal(await p.getByLabel('模型名称').isDisabled(),false);
});
test('an old backend presents a retry step and cannot accept configuration writes',async t=>{
 let posts=0;const p=await setup(t,async p=>p.route('**/api/studio/assistant/provider',r=>{if(r.request().method()==='POST')posts++;return r.fulfill({status:404,json:{status:'not_found'}})}));await p.waitForFunction(()=>document.querySelector('.byok-retry')?.hidden===false);assert.equal(await p.locator('.byok-form').isVisible(),false);assert.match(await p.locator('.byok-status').innerText(),/新版后台|重新启动/);await p.locator('.byok-save').evaluate(n=>n.click());assert.equal(posts,0);
});
test('a missing model settings script has a visible recovery dialog instead of a dead button',async t=>{
 let posts=0;const p=await setup(t,async p=>{await p.route('**/studio-model-settings.js',r=>r.fulfill({status:404,body:''}));p.on('request',r=>{if(r.method()==='POST'&&r.url().includes('/assistant'))posts++})},{hash:false});await p.waitForFunction(()=>document.querySelector('.app')?.dataset.sync==='ready');await p.locator('.fann-mini').evaluate(node=>node.dispatchEvent(new MouseEvent('click',{bubbles:true,cancelable:true})));await p.getByRole('button',{name:'配置 Fann 大模型'}).click();await p.locator('.studio-model-recovery[open]').waitFor();assert.match(await p.locator('.studio-model-recovery').innerText(),/重新启动工作室/);assert.match(await p.locator('.studio-model-recovery code').innerText(),/STUDIO_PORT/);assert.equal(posts,0);await p.keyboard.press('Escape');assert.equal(await p.locator('.studio-model-recovery').isVisible(),false);assert.equal(await p.getByRole('button',{name:'配置 Fann 大模型'}).evaluate(n=>n===document.activeElement),true);
});
test('a backend declaring Integration cannot be used for settings or connection tests',async t=>{
 let tests=0;const p=await setup(t,async p=>{await p.route('**/api/studio/assistant/provider',r=>r.fulfill({json:saved({replit_ai_enabled:true})}));await p.route('**/api/studio/assistant/provider/test',r=>{tests++;return r.fulfill({json:{ok:true}})})});await p.waitForFunction(()=>document.querySelector('.byok-status')?.classList.contains('error'));assert.equal(await p.locator('.byok-form').isVisible(),false);await p.locator('.byok-test').evaluate(n=>n.click());assert.equal(tests,0);
});
test('closing and immediately reopening cannot unlock fields from an older aborted read',async t=>{
 let calls=0,releaseFirst,releaseSecond,seenSecond;const first=new Promise(r=>releaseFirst=r),second=new Promise(r=>releaseSecond=r),seen=new Promise(r=>seenSecond=r);t.after(()=>{releaseFirst();releaseSecond()});const p=await setup(t,async p=>p.route('**/api/studio/assistant/provider',async r=>{const number=++calls;if(number===1)await first;else{seenSecond();await second}await r.fulfill({json:saved({model:number===1?'old-model':'new-model'})}).catch(()=>{})}));await p.locator('.byok-dialog[open]').waitFor();await p.evaluate(()=>{document.querySelector('.byok-close').click();StudioModelSettings.open()});await seen;await p.waitForTimeout(40);assert.equal(await p.getByLabel('模型名称').isDisabled(),true);releaseFirst();releaseSecond();await loaded(p);assert.equal(await p.getByLabel('模型名称').inputValue(),'new-model');
});
test('unconfigured models do not spend a test request and malformed success never says connected',async t=>{
 let configured=false,tests=0;const p=await setup(t,async p=>{await p.route('**/api/studio/assistant/provider',r=>r.fulfill({json:saved({configured,key_saved:configured})}));await p.route('**/api/studio/assistant/provider/test',r=>{tests++;return r.fulfill({json:{ok:false}})})});await p.waitForFunction(()=>document.querySelector('.byok-status')?.textContent.includes('尚未配置'));await p.locator('.byok-test').evaluate(n=>n.click());assert.equal(tests,0);configured=true;await p.getByRole('button',{name:'关闭模型设置'}).click();await p.evaluate(()=>StudioModelSettings.open());await loaded(p);await p.getByRole('button',{name:'测试连接',exact:true}).click();await p.waitForFunction(()=>document.querySelector('.byok-status')?.classList.contains('error'));assert.equal(tests,1);assert.doesNotMatch(await p.locator('.byok-status').innerText(),/^连接成功/);
});
test('configuration retry restores an editable form and a configured test runs only after an explicit click',async t=>{
 let online=false,tests=0;const p=await setup(t,async p=>{await p.route('**/api/studio/assistant/provider',r=>r.fulfill(online?{json:saved()}:{status:503,json:{code:'byok_config_unavailable'}}));await p.route('**/api/studio/assistant/provider/test',r=>{tests++;return r.fulfill({json:{ok:true,model_info:{configured_model:'deepseek-chat'}}})})});await p.locator('.byok-retry').waitFor();assert.equal(tests,0);online=true;await p.locator('.byok-retry').click();await loaded(p);assert.equal(await p.getByLabel('模型 API Key').isDisabled(),false);assert.equal(tests,0);await p.getByRole('button',{name:'测试连接',exact:true}).click();await p.waitForFunction(()=>document.querySelector('.byok-status')?.textContent.startsWith('连接成功'));assert.equal(tests,1);
});

test('a policy or model change after opening settings is observed before any connection test',async t=>{
 let value=saved(),tests=0;const p=await setup(t,async p=>{await p.route('**/api/studio/assistant/provider',r=>r.fulfill({json:value}));await p.route('**/api/studio/assistant/provider/test',r=>{tests++;return r.fulfill({json:{ok:true}})})});await loaded(p);value=saved({model:'changed-on-server'});await p.locator('.byok-test').click();await p.waitForFunction(()=>document.querySelector('.byok-status')?.textContent.includes('后台配置已变化'));assert.equal(tests,0);assert.equal(await p.getByLabel('模型名称').inputValue(),'changed-on-server');value=saved({replit_ai_enabled:true});await p.locator('.byok-test').click();await p.waitForFunction(()=>document.querySelector('.byok-form')?.hidden);assert.equal(tests,0);
});

test('reopening an already open dialog preserves the unsaved draft and Ctrl+K does not open a background search',async t=>{
 const p=await setup(t);await loaded(p);await p.getByLabel('模型名称').fill('draft-model');await p.evaluate(()=>StudioModelSettings.open());assert.equal(await p.getByLabel('模型名称').inputValue(),'draft-model');await p.keyboard.press('Control+k');assert.equal(await p.locator('.studio-search-layer').isVisible(),false);assert.equal(await p.locator('.byok-dialog').isVisible(),true);
});

test('a stalled configuration read times out with a retry rather than leaving the form locked forever',async t=>{
 let release;const gate=new Promise(r=>release=r);t.after(()=>release());const p=await setup(t,async p=>{await p.clock.install();await p.route('**/api/studio/assistant/provider',async r=>{await gate;await r.fulfill({json:saved()}).catch(()=>{})})});await p.locator('.byok-dialog[open]').waitFor();await p.clock.fastForward(10001);await p.waitForFunction(()=>document.querySelector('.byok-status')?.textContent.includes('用时过长'));assert.equal(await p.locator('.byok-retry').isEnabled(),true);assert.equal(await p.locator('.byok-form').isVisible(),false);
});

test('session-only settings keep the key out of the dialog and do not claim it survives a restart',async t=>{
 const secret='synthetic-session-key';
 let stored=saved({configured:false,key_saved:false,session_only:true,model:'deepseek-flash'}),tests=0;
 const p=await setup(t,async p=>{
  await p.route('**/api/studio/assistant/provider',async route=>{
   if(route.request().method()==='POST'){const body=route.request().postDataJSON(),kept=typeof body.api_key==='string'&&body.api_key.trim()?true:body.enabled!==false&&body.base_url===stored.base_url&&stored.key_saved;stored=saved({provider:body.provider,base_url:body.base_url,model:body.model,enabled:body.enabled!==false,key_saved:kept,configured:body.enabled!==false&&kept,session_only:true});}
   await route.fulfill({json:stored});
  });
  await p.route('**/api/studio/assistant/provider/test',route=>{tests+=1;return route.fulfill({json:{ok:true,model_info:{configured_model:'deepseek-flash'}}})});
 });
 await p.waitForFunction(()=>document.querySelector('.byok-key-hint')?.textContent.includes('这次观察进程'));
 const hint=await p.locator('.byok-key-hint').innerText();
 assert.match(hint,/保存后不回显/);assert.match(hint,/重启服务后需要重新填写/);assert.doesNotMatch(hint,/保存在本机/);
 await p.getByLabel('模型 API Key').fill(secret);
 await p.getByRole('button',{name:'保存配置'}).click();
 await p.waitForFunction(()=>document.querySelector('.byok-status')?.textContent.includes('重启服务后需要重新填写'));
 assert.equal(await p.getByLabel('模型 API Key').inputValue(),'');
 assert.doesNotMatch(await p.locator('.byok-dialog').innerText(),/synthetic-session-key/);
 await p.getByRole('button',{name:'测试连接',exact:true}).click();
 await p.waitForFunction(()=>document.querySelector('.byok-status')?.textContent.startsWith('连接成功'));
 assert.match(await p.locator('.byok-status').innerText(),/未经过 Replit AI Integration/);
 assert.equal(tests,1);
 await p.getByRole('button',{name:'停用模型'}).click();
 await p.waitForFunction(()=>document.querySelector('.byok-status')?.textContent.includes('模型已停用'));
 assert.match(await p.locator('.byok-status').innerText(),/停用只作用于这次进程/);
 await p.getByRole('button',{name:'测试连接',exact:true}).click();
 await p.waitForFunction(()=>document.querySelector('.byok-status')?.textContent.includes('请先填写 API Key'));
 assert.equal(tests,1);
});

test('closing a pending recovery check leaves the next opening ready to retry',async t=>{
 let release;const gate=new Promise(r=>release=r);t.after(()=>release());const p=await setup(t,async p=>{await p.route('**/studio-model-settings.js',r=>r.fulfill({status:404,body:''}));await p.route('**/api/studio/assistant/provider',async r=>{await gate;await r.fulfill({status:404,json:{}}).catch(()=>{})})},{hash:false});await p.waitForFunction(()=>document.querySelector('.app')?.dataset.sync==='ready');await p.locator('.fann-mini').evaluate(node=>node.dispatchEvent(new MouseEvent('click',{bubbles:true,cancelable:true})));await p.getByRole('button',{name:'配置 Fann 大模型'}).click();await p.locator('.studio-model-recovery [data-action=check]').click();await p.keyboard.press('Escape');await p.getByRole('button',{name:'配置 Fann 大模型'}).click();assert.equal(await p.locator('.studio-model-recovery [data-action=check]').isEnabled(),true);assert.doesNotMatch(await p.locator('.studio-model-recovery [role=status]').innerText(),/正在检查/);
});
