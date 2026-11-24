'use strict';
const fs=require('node:fs'),path=require('node:path');
let source=fs.readFileSync(path.join(__dirname,'live-mode-before.js'),'utf8');
function replaceOnce(before,after){if(source.split(before).length!==2)throw Error('Inspect changed UI before applying '+before.slice(0,60));source=source.replace(before,()=>after);}
replaceOnce('let fannChatTrigger=null,fannPendingQuestion=null;','let fannChatTrigger=null,fannPendingQuestion=null,fannHistory=[];');
replaceOnce('maxlength="200" placeholder="输入作品名称或询问工作进度…"','maxlength="1000" placeholder="直接问任务、进度，或继续追问…"');
replaceOnce('提问时读取最新任务与进度</div>','提问时读取最新任务与进度<button type="button" class="fann-chat-cancel" hidden aria-label="停止本次问答" style="float:right;background:none;border:0;color:#e4c28c;cursor:pointer">停止</button></div>');
replaceOnce("function fannBusy(busy){","function fannCancelPending(){const pending=fannPendingQuestion;if(!pending)return;fannPendingQuestion=null;pending.controller?.abort();pending.bubble.textContent='已停止本次查询。';fannBusy(false);if(fannChatOpen)fannInput.focus()}\nfannChat.querySelector('.fann-chat-cancel').onclick=fannCancelPending;\nfunction fannBusy(busy){fannChat.querySelector('.fann-chat-cancel').hidden=!busy;");
replaceOnce("button').textContent=busy?'读取中':'发送'","button').textContent=busy?'查询中':'发送'");
replaceOnce("你好，我是 Fann。你可以问我工作进度，或输入作品名称查询。","你好，我是 Fann。可以直接问我当前有哪些任务、哪里需要你处理，也可以接着追问。");
replaceOnce("if(answer.kind==='matches'&&Array.isArray(answer.cards)&&answer.cards.length){","if(['matches','conversation'].includes(answer.kind)&&Array.isArray(answer.cards)&&answer.cards.length){");
replaceOnce("if(['matches','conversation'].includes(answer.kind)&&Array.isArray(answer.cards)&&answer.cards.length){\n  const start=answer.text.indexOf('\\n《');","if(['matches','conversation'].includes(answer.kind)&&Array.isArray(answer.cards)&&answer.cards.length){\n  const start=answer.kind==='conversation'?-1:answer.text.indexOf('\\n《');");
replaceOnce("if(link.work_id!==item.id&&link.related_work_id!==item.id)continue;","if(item.key&&link.row_key&&item.key!==link.row_key||link.work_id!==item.id&&link.related_work_id!==item.id)continue;");
replaceOnce('function fannFinishPending(failed=false){if(!fannPendingQuestion)return;','function fannFinishPending(failed=false){if(!fannPendingQuestion||fannPendingQuestion.transport===\'model\')return;');
const start=source.indexOf('function fannSubmit(question){'),end=source.indexOf('\nfunction positionFannChat()',start);
if(start<0||end<0)throw Error('Submit boundaries changed');
source=source.slice(0,start)+`async function fannSubmit(question){
 const q=question.trim().slice(0,1000);if(!q||fannPendingQuestion)return;fannSay(q,'user');fannInput.value='';const bubble=fannSay('正在读取本次查询的最新进度…');
 if(mode.value!=='live'){fannRenderAnswer(bubble,fannReply(q));fannInput.focus();return}
 const ctrl=new AbortController(),pending={question:q,bubble,transport:'model',controller:ctrl};fannPendingQuestion=pending;fannBusy(true);
 const timeout=setTimeout(()=>ctrl.abort(),75000);
 try{
  const response=await fetch('/api/studio/assistant',{method:'POST',credentials:'same-origin',cache:'no-store',headers:{'Content-Type':'application/json',Accept:'application/json'},body:JSON.stringify({question:q,history:fannHistory.slice(-8),stage:(board.classList.contains('open')?fannRoom:fannMini).dataset.stage}),signal:ctrl.signal});
  const answer=await response.json();if(fannPendingQuestion!==pending)return;
  if(!response.ok){const error=new Error('query');error.code=answer.code;throw error}
  if(answer.version!==1||typeof answer.text!=='string'||!answer.text.trim())throw Error('answer');
  fannRenderAnswer(bubble,answer);
  const refs=Array.isArray(answer.refs)?answer.refs.slice(0,8).map(r=>({key:r.key,id:r.id,title:typeof r.title==='string'?r.title.slice(0,120):'',stage:r.stage})):[];fannHistory.push({role:'user',content:q},{role:'assistant',content:answer.text.slice(0,1600),refs});fannHistory=fannHistory.slice(-8);
  if(answer.feed_times){const stamp=answer.feed_times.production||answer.feed_times.pipeline||answer.feed_times.topics;if(stamp){const note=el('small','fann-answer-time','本次查询：'+time(stamp));note.style.cssText='display:block;margin-top:10px;color:#a4c0b7;font-size:10px';bubble.append(note)}}
 }catch(error){
  if(fannPendingQuestion!==pending)return;
  bubble.textContent=error.code==='source_unavailable'?'本次未能取得最新数据，暂时无法回答。请稍后再问。':error.code==='invalid_reference'?'这次回答未能准确对应到当前任务，请重新提问。':error.name==='AbortError'?'这次查询用时较长，请稍后重试。':'问答暂时未能连通，请稍后重试。';
 }finally{clearTimeout(timeout);if(fannPendingQuestion===pending){fannPendingQuestion=null;fannBusy(false);if(fannChatOpen)fannInput.focus()}}
}`+source.slice(end);
replaceOnce("function switchMode(){if(fannPendingQuestion){","function switchMode(){fannHistory=[];if(fannPendingQuestion){fannPendingQuestion.controller?.abort();");
replaceOnce(".filter(x=>!x.disabled);const first=controls[0]",".filter(x=>!x.disabled&&!x.hidden&&x.getClientRects().length);const first=controls[0]");
fs.writeFileSync(path.join(__dirname,'live-mode-candidate.js'),source);
console.log('Question UI candidate built; 3D modules untouched.');
