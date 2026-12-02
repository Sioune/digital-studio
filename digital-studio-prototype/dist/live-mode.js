(() => {
'use strict';
const ids=['topics','production','archive','publish','analysis'], names=['选题抓取','选题制作','视频归仓','平台发布','数据分析'];
const controls=document.querySelector('.demo-controls'), oldSelect=document.querySelector('#demo-work'), oldLabel=document.querySelector('label[for="demo-work"]'), summary=document.querySelector('#demo-summary'), badge=document.querySelector('.topright .demo'), robot=document.querySelector('#console-robot');
oldSelect.hidden=true; oldLabel.hidden=true;
const modeLabel=document.createElement('label'); modeLabel.htmlFor='studio-mode';modeLabel.textContent='数据模式';
const mode=document.createElement('select');mode.id='studio-mode';mode.setAttribute('aria-label','数据模式');mode.innerHTML='<option value="live">真实只读</option><option value="demo">模拟演示</option>';
const refresh=document.createElement('button');refresh.type='button';refresh.className='zoom-control';refresh.textContent='刷新数据';
controls.insertBefore(modeLabel,controls.firstChild);controls.insertBefore(mode,oldLabel);controls.insertBefore(refresh,summary);const oldZoom=document.getElementById('zoom-console');oldZoom.hidden=true;const enterZone=document.createElement('button');enterZone.type='button';enterZone.className='zoom-control';enterZone.textContent='进入怎么用好 AI 工作区';enterZone.addEventListener('click',()=>open());controls.append(enterZone);
const style=document.createElement('style');style.textContent=`
.detail{left:25px;right:auto;transform:translateX(calc(-100% - 40px))}.detail.open{transform:translateX(0)}@media(max-width:800px){.detail{left:16px;right:auto}}
.studio-board{position:fixed;inset:0;z-index:20;display:none;background:radial-gradient(circle at 15% 0,#123e47,#041219 55%);overflow:auto;color:#e9ffff}.studio-board.open{display:block}.sb-shell{max-width:1520px;margin:auto;padding:30px 4vw 50px}.sb-top{display:flex;align-items:start;justify-content:space-between;gap:20px;border-bottom:1px solid #61cdd257;padding-bottom:20px}.sb-kicker{font-size:11px;letter-spacing:.18em;color:#65ebe5}.sb-top h2{font-size:clamp(25px,3vw,40px);margin:9px 0}.sb-top p,.sb-meta{color:#97bdc0;font-size:13px;line-height:1.7}.sb-btn{border:1px solid #63c6c8;background:#0d3039;color:#e8ffff;padding:10px 14px;cursor:pointer}.sb-tabs{display:grid;grid-template-columns:repeat(5,minmax(130px,1fr));gap:10px;margin:24px 0;overflow:auto}.sb-tab{border:1px solid #3d8990;background:#09252c;color:#d7fbf7;text-align:left;padding:15px;cursor:pointer;min-width:130px}.sb-tab.selected{border-color:#8dfff2;background:#0d4147;box-shadow:0 0 24px #44e8df27}.sb-tab b,.sb-tab small{display:block}.sb-tab small{margin-top:8px;color:#a2c9ca;font-size:11px}.sb-title{display:flex;align-items:end;justify-content:space-between;gap:16px;flex-wrap:wrap}.sb-title h3{font-size:24px;margin:0 0 7px}.sb-filters{display:flex;gap:10px;flex-wrap:wrap}.sb-filters input,.sb-filters select{padding:10px 12px;color:#ebffff;background:#0b282f;border:1px solid #57979d;font:inherit}.sb-filters input{width:min(320px,70vw)}.sb-grid{display:grid;grid-template-columns:minmax(0,1fr) minmax(260px,340px);gap:20px;margin-top:18px}.sb-list,.sb-side,.sb-detail{border:1px solid #438b9066;background:#071d24dd;padding:20px}.sb-list-head{display:flex;justify-content:space-between;color:#9fbfc1;font-size:12px;gap:10px}.sb-row{width:100%;display:grid;grid-template-columns:minmax(0,1fr) auto;gap:15px;text-align:left;border:0;border-top:1px solid #518d9140;background:transparent;color:#e3fbf9;padding:16px 4px;cursor:pointer}.sb-row:hover,.sb-row:focus-visible{background:#1a505566;outline:1px solid #6cebe0}.sb-row strong{font-size:15px;display:block;overflow-wrap:anywhere}.sb-row small{display:block;color:#8bb2b5;margin-top:8px;line-height:1.5}.sb-pill{font-size:12px;white-space:nowrap;border:1px solid #548b8e;padding:5px 8px;height:max-content}.sb-pill.blocked{color:#ffc4b9;border-color:#df786d}.sb-pill.review{color:#ffdaaa;border-color:#d4a05b}.sb-pill.running{color:#a9fff5;border-color:#68d6cf}.sb-pill.done{color:#a5ecc9;border-color:#64b98f}.sb-pill.unknown{color:#afc2c3}.sb-side h4{margin:0 0 15px}.sb-stat{display:flex;justify-content:space-between;padding:11px 0;border-top:1px solid #518d9140;font-size:13px}.sb-side p,.sb-detail p{color:#a4c7c9;line-height:1.7;font-size:13px}.sb-more{margin-top:12px;width:100%}.sb-detail h3{font-size:24px;overflow-wrap:anywhere}.sb-details-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:10px;margin:20px 0}.sb-stage-card{background:#0b2a31;border:1px solid #4b8d8f66;padding:14px}.sb-stage-card b,.sb-stage-card span,.sb-stage-card small{display:block}.sb-stage-card span{margin-top:8px}.sb-stage-card small{color:#93babc;margin-top:6px;line-height:1.5}.sb-detail h4{border-top:1px solid #4b8d8f55;padding-top:18px}.sb-detail a{color:#8bfff2}.sb-back{margin-top:22px}@media(max-width:750px){.sb-shell{padding:20px}.sb-grid{grid-template-columns:1fr}.sb-tabs{grid-template-columns:repeat(5,150px)}.sb-top{align-items:flex-start}.sb-row{grid-template-columns:1fr}.sb-title{align-items:start}}
\n/* Enlarged in-world control room: live cards sit above the actual studio scene. */
.zone-overview{width:min(94vw,1672px);margin:12px auto 0;display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:8px}.zone-overview button{min-width:0;display:block;text-align:left;background:#071e25;border:1px solid #438b9066;border-top:2px solid #6ce0d7;color:#d8f9f5;padding:9px 11px;cursor:pointer}.zone-overview b,.zone-overview small,.zone-overview span{display:block}.zone-overview b{font-size:12px}.zone-overview small{color:#8accc8;font-size:10px;margin:4px 0}.zone-overview span{color:#b1cbca;font-size:11px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.zone-overview button.blocked{border-top-color:#ff716c}.zone-overview button.review{border-top-color:#ffd27a}.zone-overview button.unknown{border-top-color:#849b9d}@media(max-width:800px){.zone-overview{width:100%;grid-template-columns:repeat(5,180px);overflow-x:auto;padding:0 8px}}.zone-wrap{margin-top:22px}.zone-instruction{display:flex;justify-content:space-between;gap:16px;align-items:end;margin:0 0 12px}.zone-instruction strong{font-size:17px;letter-spacing:.06em}.zone-instruction span{color:#9abfc1;font-size:12px}.zone-viewport{position:relative;min-height:690px;overflow:hidden;border:1px solid #68cfd477;border-radius:12px;background:#102b32;box-shadow:0 24px 60px #000a}.zone-scene{position:absolute;inset:0;background-image:linear-gradient(180deg,#041d2599 0%,#04161e8c 60%,#0311164a 100%),url('/studio-scene-layered.png');background-size:cover, 300% auto;background-position:center, 100% 89%;filter:saturate(1.08)}.zone-scene:after{content:'';position:absolute;inset:0;background:linear-gradient(180deg,#06161faa,transparent 22%,transparent 76%,#0312198c);pointer-events:none}.zone-inner{position:relative;padding:30px 22px 195px}.zone-banner{display:flex;align-items:center;justify-content:space-between;gap:10px;margin:0 4px 22px;color:#c1efeb;font-size:12px;letter-spacing:.04em}.zone-banner b{color:#8ffcf2}.zone-screens{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:10px;align-items:start}.zone-monitor{position:relative;overflow:hidden;min-width:0;min-height:350px;padding:14px 13px 12px;color:#e5fffa;background:linear-gradient(150deg,#0b303bea,#041923f5 63%,#12343bf5);border:1px solid #67d5d6a8;border-top:3px solid #7cfff0;box-shadow:0 0 0 5px #071820c9,0 15px 28px #000c,0 0 24px #39e0d12e;transform:perspective(1100px) rotateX(-2deg);transition:border-color .3s,box-shadow .3s}.zone-monitor:before{content:'';position:absolute;left:0;right:0;top:0;height:2px;background:#9bfff9;opacity:.5;animation:zoneScan 5s linear infinite;pointer-events:none}.zone-monitor.blocked{border-color:#ff7776;background:linear-gradient(145deg,#522a2dea,#1f131af5)}.zone-monitor.review{border-color:#eeba69}.zone-monitor.unknown{border-color:#778e90}.zone-monitor.selected{box-shadow:0 0 0 5px #12292dcf,0 15px 28px #000c,0 0 30px #52e7da77}.zone-monitor-head{display:flex;justify-content:space-between;gap:6px;align-items:start;border-bottom:1px solid #78cccc55;padding-bottom:11px}.zone-num{color:#7ac9c7;font-size:10px;letter-spacing:.12em}.zone-monitor h3{font-size:16px;margin:5px 0 0}.zone-light{height:7px;width:7px;flex:none;border-radius:50%;background:#78fff0;box-shadow:0 0 12px #7affee;animation:zonePulse 2s ease-in-out infinite}.zone-monitor.blocked .zone-light{background:#ff716c;box-shadow:0 0 14px #ff716c}.zone-monitor.review .zone-light{background:#ffd27a;box-shadow:0 0 14px #ffd27a}.zone-monitor.unknown .zone-light{background:#8a999a;box-shadow:none;animation:none}.zone-count{display:flex;gap:6px;flex-wrap:wrap;margin:10px 0 8px;color:#b6dedb;font-size:11px;min-height:32px}.zone-count span{padding:3px 5px;background:#8ae5dd12;border:1px solid #6bcac72a}.zone-items{border-top:1px solid #70b9ba30}.zone-item{display:block;width:100%;text-align:left;border:0;border-bottom:1px solid #70b9ba30;background:none;color:#e2f7f4;padding:11px 0;cursor:pointer}.zone-item:hover,.zone-item:focus-visible{background:#68e8dd19}.zone-item strong{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;font-size:12px;line-height:1.45;word-break:break-word}.zone-item small{display:block;color:#9bc3c2;margin-top:5px;font-size:10px}.zone-item.blocked small{color:#ffada3}.zone-item.review small{color:#ffd397}.zone-empty{color:#9ab3b4;font-size:12px;line-height:1.5;padding:14px 0}.zone-more{width:100%;margin-top:9px;border:1px solid #75d0cd55;background:#0e3e43b0;color:#b9fff5;padding:8px 5px;font:inherit;font-size:11px;cursor:pointer}.zone-more:hover{background:#166167}.zone-floor-note{position:absolute;bottom:20px;right:22px;color:#c8f8f2;font-size:11px;text-align:right;text-shadow:0 2px 8px #001}.zone-floor-note b{display:block;color:#7ee4db;letter-spacing:.16em;margin-bottom:4px}.app.paused ~ .studio-board .zone-light,.app.paused ~ .studio-board .zone-monitor:before{animation-play-state:paused}@keyframes zoneScan{0%{transform:translateY(0)}100%{transform:translateY(345px)}}@keyframes zonePulse{50%{opacity:.35}}@media(max-width:1050px){.zone-screens{grid-template-columns:repeat(5,200px);overflow-x:auto;padding:5px 6px 15px}.zone-inner{padding:20px 16px 180px}.zone-viewport{min-height:650px}.zone-instruction{align-items:start;flex-direction:column}.zone-scene{background-size:cover,auto 150%;background-position:center,100% 85%}}@media(prefers-reduced-motion:reduce){.zone-light,.zone-monitor:before{animation:none!important}}

/* The enlarged workspace is a crop of the same room. Screen positions correspond to its physical console. */
.zone-frame{overflow-x:auto;overscroll-behavior-x:contain}.zone-viewport{width:100%;min-width:1050px;min-height:0;aspect-ratio:600/335;border-radius:6px}.zone-scene{background-image:linear-gradient(180deg,#041d2544 0%,#04161e30 60%,#03111625 100%),url('/studio-scene-layered.png');background-size:cover,278.667% auto;background-position:center,98.88% 75.08%;filter:saturate(1.08)}.zone-scene:after{background:linear-gradient(180deg,#06161f44,transparent 25%,transparent 77%,#03121966)}.zone-inner{position:absolute;inset:0;padding:0}.zone-banner{position:absolute;top:3%;left:4%;right:4%;margin:0;text-shadow:0 2px 8px #000}.zone-screens{position:absolute;left:14.16%;top:23.6%;width:72.5%;height:43%;display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:.65%;padding:0;overflow:visible;align-items:stretch}.zone-monitor{cursor:pointer;height:100%;min-height:0;padding:8px 8px 6px;border-width:1px;border-top-width:3px;border-radius:3px;box-shadow:0 0 0 3px #051719e0,0 5px 13px #001c,0 0 16px #35e2d53c;transform:none;display:flex;flex-direction:column}.zone-monitor:nth-child(1){transform:translateY(33%) perspective(700px) rotateY(10deg) rotateZ(-1deg)}.zone-monitor:nth-child(2){transform:translateY(5%) perspective(700px) rotateY(6deg)}.zone-monitor:nth-child(3){transform:none}.zone-monitor:nth-child(4){transform:translateY(5%) perspective(700px) rotateY(-6deg)}.zone-monitor:nth-child(5){transform:translateY(24%) perspective(700px) rotateY(-10deg) rotateZ(1deg)}.zone-monitor.selected{box-shadow:0 0 0 3px #061a1de8,0 5px 13px #001c,0 0 22px #52f4e888}.zone-monitor-head{padding-bottom:5px}.zone-monitor h3{font-size:clamp(12px,1.15vw,17px);margin:2px 0 0}.zone-num{font-size:9px}.zone-count{gap:3px;min-height:0;margin:5px 0;color:#aee8df;font-size:10px}.zone-count span{padding:1px 3px}.zone-items{min-height:0;flex:1;overflow:hidden}.zone-item{padding:5px 0}.zone-item strong{-webkit-line-clamp:2;font-size:clamp(12px,1.02vw,15px);line-height:1.35}.zone-item small{font-size:11px;margin-top:2px;white-space:normal;overflow:visible}.zone-empty{padding:5px 0;font-size:10px}.zone-more{flex:none;margin-top:3px;padding:4px 2px;font-size:10px}.zone-robot{position:absolute;left:49.5%;top:76%;width:5.5%;height:16%;opacity:.9;transform:translateX(-50%);filter:drop-shadow(0 4px 9px #001c);pointer-events:none}.zone-robot g{animation:zoneRobot 2.6s ease-in-out infinite}.zone-floor-note{bottom:3%;right:3%;font-size:10px}.zone-floor-note b{font-size:9px}@keyframes zoneRobot{50%{transform:translateY(-3px)}}.app.paused ~ .studio-board .zone-robot g{animation-play-state:paused}@media(prefers-reduced-motion:reduce){.zone-robot g{animation:none!important}}@media(max-width:1050px){.zone-viewport{min-height:0;min-width:1050px}.zone-scene{background-size:cover,278.667% auto;background-position:center,98.88% 75.08%}.zone-inner{padding:0}.zone-screens{grid-template-columns:repeat(5,minmax(0,1fr));overflow:visible;padding:0}}
/* A room-scale console: live data occupies the actual displays in the scene. */
.studio-board{background:radial-gradient(ellipse at 50% -20%,#14373b 0,#07191e 45%,#030d12 85%)}
.sb-shell{max-width:1740px;padding:22px 3vw 40px}.sb-top{align-items:center;padding-bottom:14px;border-bottom:1px solid #78aaa52b}
.sb-top h2{font-size:clamp(25px,2.4vw,36px);letter-spacing:.015em;line-height:1.1;margin:7px 0}.sb-top p{color:#9ab7b7}.sb-kicker{color:#70c9c2;letter-spacing:.16em;font-weight:600}
.sb-btn{background:#0d2c31;border-color:#77b9b0;color:#e5f5f2;transition:background .2s,border-color .2s}.sb-btn:hover{background:#17423f;border-color:#b2e7d8}.sb-meta{font-variant-numeric:tabular-nums}
.zone-wrap{margin-top:10px}.zone-instruction{margin:0 0 12px;align-items:center}.zone-instruction strong{font-size:16px;letter-spacing:.03em;color:#dcefeb}.zone-instruction span{font-size:12px;color:#9bb5b3}
.zone-frame{border:1px solid #739b8b55;border-radius:5px;background:#061b1e;box-shadow:0 25px 70px #0009}.zone-viewport{min-width:1300px;width:100%;aspect-ratio:1672/941;box-shadow:none;border:0;overflow:hidden;background:#06191c}
.zone-scene{background-image:url('/ai-workspace-room-empty-v1.png');background-size:100% 100%;background-position:center;filter:none}.zone-scene:after{display:none}
.zone-inner{position:absolute;inset:0;padding:0}.zone-banner{display:flex;position:absolute;top:1.2%;left:3%;right:3%;margin:0;padding:5px 9px;color:#d9f6eb;background:#082522c4;font-size:11px}.zone-floor-note,.zone-robot{display:none}.zone-screens{position:absolute;inset:0;display:block;width:100%;height:100%;padding:0;overflow:visible}
.zone-monitor,.zone-monitor:nth-child(n){position:absolute;transform:none;min-width:0;min-height:0;padding:5px 7px 4px;border:0;border-radius:2px;box-shadow:none;background:linear-gradient(135deg,#063c40a8,#032d31cf 76%);color:#e6f8f0;display:flex;flex-direction:column;overflow:hidden;cursor:pointer;transition:background .24s,box-shadow .24s}
.zone-monitor:nth-child(1){left:11%;top:25.7%;width:12.8%;height:22.2%}.zone-monitor:nth-child(2){left:26.8%;top:18%;width:13.1%;height:25.6%}.zone-monitor:nth-child(3){left:43.1%;top:16.5%;width:13.9%;height:26%}.zone-monitor:nth-child(4){left:60.3%;top:18%;width:13.1%;height:25.6%}.zone-monitor:nth-child(5){left:76.25%;top:25.7%;width:12.8%;height:22.2%}
.zone-monitor.selected,.zone-monitor:hover,.zone-monitor:focus-visible{outline:none;background:linear-gradient(135deg,#0c5354d8,#064142ed 80%);box-shadow:inset 0 0 22px #57f9cf2e}
.zone-monitor.blocked{background:linear-gradient(145deg,#6b292de8,#32171feb 70%);box-shadow:inset 0 0 25px #f75a4e4a}.zone-monitor.review{background:linear-gradient(145deg,#4d3c20d9,#24261cee 75%)}.zone-monitor.unknown{background:linear-gradient(145deg,#193d3ddd,#102d30ed 75%)}
.zone-monitor:before{height:1px;background:#b4fff1;opacity:.18;animation:zoneScan 9s linear infinite}.zone-monitor-head{align-items:center;border-bottom:1px solid #a3d9d13a;padding-bottom:3px}.zone-monitor h3{font-size:clamp(13px,1.05vw,17px);font-weight:650;letter-spacing:.01em;margin:2px 0 0;color:#eafff7}.zone-num{font-size:9px;font-weight:600;letter-spacing:.1em;color:#8acac1}.zone-light{width:6px;height:6px;background:#8bead5;box-shadow:0 0 8px #6de4cc}
.zone-count{gap:4px;margin:3px 0;min-height:14px;line-height:1.2;color:#b9dcd0;font-size:10px;font-weight:500}.zone-count span{padding:0;border:0;background:none;white-space:nowrap}.zone-count span+span:before{content:'·';color:#73ac99;margin-right:4px}
.zone-items{border:0;overflow:hidden;min-height:0;flex:1;display:flex;flex-direction:column}.zone-item{flex:1 1 0;min-height:0;overflow:hidden;padding:3px 1px;border-bottom:1px solid #a2d6ca25;transition:background .18s}.zone-item strong{font-size:clamp(12px,.95vw,15px);font-weight:550;line-height:1.15;color:#e8f5ee;-webkit-line-clamp:2;word-break:break-word}.zone-item small{font-size:10px;line-height:1.05;margin-top:2px;color:#96cfbd}.zone-item.review small{color:#e4c891}.zone-item.blocked small{color:#f0a49a}.zone-empty{padding:5px 0;font-size:11px;color:#a5c2b7}
.zone-item:nth-child(n+3){display:none}
.zone-more{flex:none;margin:2px 0 0;padding:3px 0 0;border:0;border-top:1px solid #a4cfc12d;background:none;color:#a5dfd0;text-align:left;font-size:10px}.zone-more:hover{background:none;color:#f3fff1}
@media(max-width:1300px){.zone-viewport{min-width:1300px}.zone-scene{background-size:100% 100%;background-position:center}.zone-screens{display:block;overflow:visible;padding:0}.zone-instruction{align-items:start}.sb-shell{padding-left:18px;padding-right:18px}}
@media(prefers-reduced-motion:reduce){.zone-monitor:before,.zone-light{animation:none!important}}

/* Workspace is an immersive layer: no duplicate dashboard above the room. */
[hidden]{display:none!important}
.studio-board[data-view="zone"]{background:#031115}
.studio-board[data-view="zone"] .sb-shell{position:relative;max-width:none;margin:0;padding:0}
.studio-board[data-view="zone"] .sb-top{position:absolute;z-index:5;top:14px;right:18px;padding:0;border:0;gap:8px}
.studio-board[data-view="zone"] .sb-top>div,.studio-board[data-view="zone"] #sb-meta,.studio-board[data-view="zone"] .zone-instruction,.studio-board[data-view="zone"] .zone-banner{display:none!important}
.studio-board[data-view="zone"] .sb-btn{background:#041b1fd9;border:1px solid #99ded2a0;color:#e4fff7;padding:9px 12px;font-size:13px;box-shadow:0 3px 15px #0019}
.studio-board[data-view="zone"] .zone-wrap{margin:0}.studio-board[data-view="zone"] .zone-frame{border:0;border-radius:0;box-shadow:none;min-height:100dvh;display:flex;justify-content:center;align-items:flex-start}
.studio-board[data-view="zone"] .zone-viewport{width:min(100%,177.68dvh);flex:none}
.zone-monitor .zone-count{font-size:clamp(10px,.8vw,13px);line-height:1.2;margin:3px 0 2px}.zone-signalbar{display:flex;width:100%;height:4px;flex:none;margin:3px 0 4px;gap:1px;overflow:hidden;background:#254a47}.zone-signalbar span{display:block;height:100%;min-width:1px}.zone-signalbar .running{background:#62ead5}.zone-signalbar .review{background:#edc578}.zone-signalbar .blocked{background:#f17770}.zone-signalbar .done{background:#87cda3}.zone-signalbar .unknown{background:#83999a}
.zone-monitor .zone-context{font-size:9px;line-height:1.1;color:#acd2c9;margin:1px 0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.zone-monitor .zone-more{margin-top:auto}.zone-monitor .zone-item:nth-child(n+3){display:block}
.studio-board.zone-paused .zone-monitor:before,.studio-board.zone-paused .zone-light{animation-play-state:paused}
@media(max-width:1300px){.studio-board[data-view="zone"] .zone-frame{display:block}.studio-board[data-view="zone"] .sb-top{position:fixed}}
/* In-world display hierarchy: retain space for two task states on every screen. */
.zone-monitor,.zone-monitor:nth-child(n){padding:6px 8px 6px;background:#062e30e8;color:#f0fffa}
.zone-monitor.review{background:#2c281de8}.zone-monitor.blocked{background:#402022ee}.zone-monitor.unknown{background:#173133e8}
.zone-monitor .zone-num{display:none}.zone-monitor .zone-monitor-head{flex:none;min-height:20px;padding:0 0 4px;border-color:#b3e4d52f}
.zone-monitor h3{margin:0;font-size:clamp(14px,1.03vw,17px);font-weight:650;line-height:1.15;letter-spacing:.02em}
.zone-monitor .zone-count{flex:none;gap:2px 3px;font-size:clamp(10px,.73vw,12px);line-height:1.15;margin:4px 0 2px;color:#c1dfd5;white-space:normal;flex-wrap:wrap}
.zone-count span+span:before{margin-right:3px}
.zone-monitor .zone-signalbar{height:3px;flex:none;margin:3px 0 4px;background:#42615b8a}
.zone-monitor .zone-context{flex:none;font-size:9px;margin:0 0 2px}
.zone-monitor .zone-items{gap:0;min-height:0}
.zone-monitor .zone-item{display:flex;flex:1 1 0;min-height:0;flex-direction:column;justify-content:center;gap:2px;padding:2px 1px;overflow:hidden;border-bottom:1px solid #a2d6ca24}
.zone-monitor .zone-item strong{flex:0 1 auto;font-size:clamp(11px,.85vw,14px);font-weight:550;line-height:1.2;-webkit-line-clamp:2}
.zone-monitor .zone-item small{display:block;flex:none;margin:0;font-size:clamp(10px,.7vw,11px);line-height:1.1;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.zone-monitor .zone-more{flex:none;min-height:16px;margin-top:2px;padding:3px 0 0;font-size:clamp(10px,.72vw,11px);line-height:1.1;white-space:nowrap;color:#b8e9d9}
.zone-monitor:focus-visible,.zone-item:focus-visible,.zone-more:focus-visible{outline:2px solid #c6fff0;outline-offset:-2px}
/* Picture-led monitors; the identifiers live on the console frame. */
.zone-plaque{position:absolute;z-index:2;transform:translateX(-50%);min-width:6.4%;border:1px solid #e9ad61b8;border-radius:7px;background:linear-gradient(#624321ed,#261e18ed);box-shadow:0 2px 12px #000b,inset 0 0 12px #ffb4491b;color:#fff3d3;padding:.18em .65em;font-weight:700;font-size:clamp(12px,1.1vw,19px);letter-spacing:.06em;cursor:pointer}
.zone-plaque:hover,.zone-plaque:focus-visible{outline:2px solid #f8db9e;outline-offset:2px}.zone-plaque:nth-of-type(1){left:17.4%;top:20%}.zone-plaque:nth-of-type(2){left:33.3%;top:12.3%}.zone-plaque:nth-of-type(3){left:50.1%;top:10.6%}.zone-plaque:nth-of-type(4){left:66.9%;top:12.3%}.zone-plaque:nth-of-type(5){left:82.6%;top:20%}
.zone-monitor,.zone-monitor:nth-child(n){padding:3px;background:#042e32bc}.zone-monitor.review{background:#47331ec7;box-shadow:inset 0 0 0 1px #c59b5e70,inset 0 0 16px #b98b3620}.zone-monitor.blocked{background:#4c1c22cb}.zone-monitor.unknown{background:#173235b8}.zone-monitor:before{display:none}
.zone-monitor .zone-items{width:100%;height:100%;display:grid;grid-template-rows:repeat(2,minmax(0,1fr));gap:4px;overflow:hidden}
.zone-monitor .zone-item,.picture-item{position:relative;display:block;min-width:0;min-height:0;width:100%;height:100%;padding:0;overflow:hidden;border:1px solid #7bcec24b;border-radius:4px;background:#092e35;color:white;text-align:left;cursor:pointer}
.picture-item img{display:block;width:100%;height:100%;object-fit:cover}.picture-empty{position:absolute;inset:0;display:grid;place-items:center;background:linear-gradient(135deg,#163e40,#08262c);color:#9fc4bb;font-size:clamp(10px,.75vw,12px);font-weight:500}.picture-item:after{content:'';position:absolute;inset:35% 0 0;background:linear-gradient(transparent,#001116e8);pointer-events:none}
.picture-name{position:absolute;z-index:1;left:5px;right:5px;bottom:4px;font-size:clamp(10px,.76vw,13px);font-weight:600;line-height:1.15;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;text-shadow:0 1px 4px #001}.picture-substage{position:absolute;z-index:2;top:5px;left:5px;right:31px;padding:3px 5px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;border-radius:3px;background:#08282be8;color:#d5f6e8;font-size:clamp(9px,.65vw,11px);line-height:1.25}.picture-status{position:absolute;z-index:2;right:5px;top:5px;display:grid;place-items:center;width:22px;height:22px;border-radius:50%;font-size:14px;font-weight:800;line-height:1;color:white;box-shadow:0 1px 5px #0009}.picture-status.done{background:#277c4c}.picture-status.review{background:#a3630e}.picture-status.blocked{background:#a73437}.picture-status.running{background:#137f7b}.picture-status.unknown{background:#566970}
.zone-monitor .topic-source-card,.topic-source-card{background:linear-gradient(135deg,#143b41,#08282e 72%);border-left:2px solid #77bdb2}.topic-source-art{position:absolute;inset:0;pointer-events:none}.topic-source-art svg{position:absolute;left:7px;top:7px;width:17px;height:19px;color:#a6d6cb}.topic-source-time{position:absolute;left:8px;right:6px;top:36px;color:#8fbab3;font-size:10px;line-height:1.2;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.topic-data-card .picture-substage{white-space:normal;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical}.topic-source-card .picture-substage{left:27px;background:none;padding-left:3px}.topic-source-card .picture-name{bottom:8px;-webkit-line-clamp:2;line-height:1.25}.topic-source-card:after{inset:50% 0 0;background:linear-gradient(transparent,#031b23b3)}
.picture-item:hover,.picture-item:focus-visible{outline:2px solid #d4fff5;outline-offset:-2px}.zone-hint{position:absolute;left:4px;right:4px;bottom:3px;font-size:10px;color:#c4e5dc;background:#082d32e8}.zone-monitor .zone-empty{font-size:12px;display:grid;place-items:center;height:100%;text-align:center}
.focus-screen{position:fixed;z-index:7;inset:0;display:flex;flex-direction:column;gap:14px;background:linear-gradient(145deg,#071c22f9,#031014fa);padding:clamp(18px,3vw,40px);overflow:auto}.focus-header{display:flex;align-items:center;justify-content:space-between;gap:14px}.focus-header>div:first-child{min-width:0;flex:1}.focus-header h3{margin:0;font-size:clamp(22px,2vw,32px)}.focus-sub{color:#a9cfc5;font-size:13px;margin:5px 0}.focus-controls{display:flex;flex:none;gap:8px}.focus-controls .sb-btn{white-space:nowrap}.focus-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(205px,1fr));gap:14px}.focus-grid .picture-item{height:auto;aspect-ratio:16/10}.focus-grid .picture-name{font-size:15px;left:10px;bottom:9px}.focus-grid .picture-status{width:26px;height:26px}.focus-grid .picture-empty{font-size:13px}.focus-empty{padding:25px;color:#c1dcd3}.focus-load{align-self:center}.focus-screen .sb-btn{font-size:14px}.focus-stage{font-size:11px;letter-spacing:.16em;color:#83dbca}
.focus-grid .picture-item:nth-child(n+3){display:block}.platform-strip{position:absolute;z-index:2;top:5px;left:5px;display:flex;gap:2px;max-width:76%;overflow:hidden}.platform-mark{display:grid;place-items:center;width:19px;height:19px;border-radius:4px;background:#092328e8;color:#d4ece2;font-size:10px;font-weight:700;border:1px solid #71978b}.platform-mark.done{border-color:#80e4a8}.platform-mark.review{border-color:#efbb69}.platform-mark.blocked{border-color:#ff8078}.platform-mark.unknown{border-color:#80959a}.sample-chart{position:absolute;z-index:1;left:5px;right:5px;bottom:30px;width:calc(100% - 10px);height:26px;pointer-events:none;filter:drop-shadow(0 1px 3px #001)}
@media(max-width:600px){.focus-grid{grid-template-columns:repeat(2,minmax(0,1fr));gap:9px}.focus-grid .picture-name{font-size:12px}}
/* Missing production artwork becomes a view of recorded source milestones. */
.production-source-card{background:#08282e}.production-source-art{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;padding:25px 8px 30px;pointer-events:none;background:radial-gradient(ellipse at 50% 32%,#29636544,transparent 66%)}.production-source-art:before{content:'';position:absolute;inset:0;background-image:linear-gradient(#6bb5ad0a 1px,transparent 1px),linear-gradient(90deg,#6bb5ad0a 1px,transparent 1px);background-size:18px 18px;mask-image:linear-gradient(transparent,#0008 30%,#0008 70%,transparent)}.production-source-caption{display:none}.production-node-track{position:relative;display:grid;grid-template-columns:repeat(var(--node-count,6),minmax(0,1fr));gap:2px;width:100%;min-width:0}.production-node{position:relative;display:flex;align-items:center;flex-direction:column;min-width:0;gap:3px;color:#749795}.production-node:not(:last-child):after{content:'';position:absolute;left:calc(50% + 7px);right:calc(-50% + 7px);top:6px;height:1px;background:#538a843d}.production-node-mark{position:relative;z-index:1;display:grid;place-items:center;width:13px;height:13px;border:1px solid #638d8966;border-radius:50%;background:#0a2a30;color:#8badaa;font-size:9px;line-height:1}.production-node-label{font-size:clamp(7px,.55vw,9px);line-height:1.05;white-space:nowrap}.production-node-detail{display:none}.production-node.done{color:#a1d6bd}.production-node.done .production-node-mark{background:#1c5045;border-color:#68b99a;color:#ceffe7}.production-node.running .production-node-mark{border-color:#87dcd3;color:#cefff9;animation:productionNodePulse 2.2s ease-in-out infinite}.production-node.review .production-node-mark{border-color:#d8ae63;color:#ffe4b3}.production-node.blocked .production-node-mark{border-color:#df8b83;color:#ffd1cd}.production-source-empty{color:#94b9b2;font-size:clamp(9px,.65vw,12px);line-height:1.5;text-align:center}.production-source-card:after{inset:58% 0 0;background:linear-gradient(transparent,#031c24b3)}
.focus-screen[data-stage="production"] .focus-grid{grid-template-columns:repeat(auto-fill,minmax(min(100%,280px),1fr));gap:20px}.focus-screen[data-stage="production"] .focus-grid[data-density="few"]{width:100%;max-width:1320px;align-self:center;margin-top:clamp(4px,2vh,24px);grid-template-columns:repeat(2,minmax(0,1fr))}.focus-screen[data-stage="production"] .focus-grid[data-count="1"]{max-width:840px;grid-template-columns:minmax(0,1fr)}.focus-screen[data-stage="production"] .focus-grid[data-count="3"]{max-width:1500px;grid-template-columns:repeat(3,minmax(0,1fr))}.focus-screen[data-stage="production"] .picture-item{aspect-ratio:1.6;border-color:#73b4ab6b;border-radius:8px;box-shadow:inset 0 1px #c2fff00d,0 14px 30px #00171d66}.focus-screen[data-stage="production"] .picture-substage{top:14px;left:15px;right:53px;padding:5px 8px;font-size:clamp(12px,1vw,16px);line-height:1.4;white-space:normal;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical}.focus-screen[data-stage="production"] .picture-status{top:14px;right:14px;width:28px;height:28px}.focus-screen[data-stage="production"] .picture-name{left:22px;right:22px;bottom:20px;font-size:clamp(17px,1.4vw,23px);line-height:1.35;font-weight:600;text-wrap:pretty}.focus-screen[data-stage="production"] .production-source-art{padding:78px 24px 85px}.focus-screen[data-stage="production"] .production-source-caption{display:block;position:absolute;left:24px;top:65px;color:#89aca7;font-size:11px;letter-spacing:.08em}.focus-screen[data-stage="production"] .production-node-track{gap:7px}.focus-screen[data-stage="production"] .production-node{gap:9px}.focus-screen[data-stage="production"] .production-node-mark{width:31px;height:31px;font-size:14px}.focus-screen[data-stage="production"] .production-node:not(:last-child):after{left:calc(50% + 20px);right:calc(-50% + 20px);top:15px}.focus-screen[data-stage="production"] .production-node-label{font-size:clamp(11px,.9vw,14px);line-height:1.2}.focus-screen[data-stage="production"] .production-node-detail{display:block;color:#86aaa5;font-size:10px;line-height:1.2;white-space:nowrap}.focus-screen[data-stage="production"] .production-node.done .production-node-detail{color:#9bccb4}.focus-screen[data-stage="production"] .production-source-empty{font-size:14px}.picture-item{transition:border-color .2s,box-shadow .2s}.picture-item:active{box-shadow:inset 0 0 0 2px #b8f7e433}
@keyframes productionNodePulse{50%{box-shadow:0 0 0 4px #80e1d51a}}@media(max-width:850px){.focus-screen[data-stage="production"] .focus-grid[data-count="3"]{grid-template-columns:repeat(2,minmax(0,1fr))}.focus-screen[data-stage="production"] .production-source-art{padding-inline:15px}.focus-screen[data-stage="production"] .production-node-track{gap:3px}.focus-screen[data-stage="production"] .picture-name{left:15px;right:15px;font-size:17px}}
@media(max-width:600px){.focus-screen[data-stage="production"] .focus-grid,.focus-screen[data-stage="production"] .focus-grid[data-density="few"],.focus-screen[data-stage="production"] .focus-grid[data-count="3"]{grid-template-columns:minmax(0,1fr);gap:14px}.focus-screen[data-stage="production"] .picture-item{aspect-ratio:1.35}.focus-screen[data-stage="production"] .picture-substage{font-size:12px}.focus-screen[data-stage="production"] .picture-name{font-size:16px;bottom:16px}.focus-screen[data-stage="production"] .production-source-art{padding-top:72px;padding-bottom:77px}.focus-screen[data-stage="production"] .production-node-mark{width:26px;height:26px;font-size:12px}.focus-screen[data-stage="production"] .production-node:not(:last-child):after{left:calc(50% + 16px);right:calc(-50% + 16px);top:12px}.focus-screen[data-stage="production"] .production-node{gap:6px}.focus-screen[data-stage="production"] .production-node-label{font-size:11px}.focus-screen[data-stage="production"] .production-node-detail{font-size:9px}}
@media(prefers-reduced-motion:reduce){.production-node.running .production-node-mark{animation:none}.picture-item{transition:none}}
/* Fann is a visual focus guide, not a claim that a task is being executed. */
.fann-room{position:absolute;z-index:3;bottom:5%;height:51%;aspect-ratio:2/3;transform:translateX(-50%);pointer-events:none;filter:drop-shadow(0 7px 5px #001a);transition:left var(--fann-room-duration,2.2s) ease-in-out}
.fann-idle,.fann-walk{position:absolute;inset:0;height:100%;margin:auto}.fann-idle{width:100%;object-fit:contain}.fann-walk{display:none;width:75%;background:url('/fann-steps.png') 0 0 / 400% 100% no-repeat}.fann-room[data-action="walk"] .fann-idle{display:none}.fann-room[data-action="walk"] .fann-walk{display:block;animation:fannFrames .8s steps(4) infinite}.fann-room[data-direction="left"] .fann-walk{scale:-1 1}
@keyframes fannFrames{to{background-position:133.333% 0}}
.fann-mini{transition:transform 2.2s ease-in-out}
.fann-mini .mini-walk{display:none}.fann-mini[data-action="walk"] .mini-idle{display:none}.fann-mini[data-action="walk"] .mini-walk{display:block}.fann-mini[data-action="walk"] .mini-walk-image{animation:fannMiniFrames .8s steps(4) infinite}.fann-mini[data-direction="left"] .mini-walk{transform:translate(66px,0) scale(-1,1)}
@keyframes fannMiniFrames{to{transform:translate(-1774px,0)}}
.fann-3d-room-host,.fann-3d-mini-host{position:absolute;inset:0;width:100%;height:100%;pointer-events:none}.fann-3d-mini-host{position:relative}.fann-3d-canvas{display:block;width:100%;height:100%;pointer-events:none}.fann-room.fann-3d-ready .fann-idle,.fann-room.fann-3d-ready .fann-walk,.fann-mini.fann-3d-ready .mini-idle,.fann-mini.fann-3d-ready .mini-walk{display:none!important}
.fann-room{pointer-events:auto;cursor:pointer;outline:none}.fann-room:focus-visible{filter:drop-shadow(0 0 6px #80fff0)}.fann-mini{cursor:pointer}.fann-mini:focus-visible{outline:2px solid #8ffcf2;outline-offset:3px}
.fann-chat[hidden]{display:none}.fann-chat{position:fixed;z-index:50;right:24px;bottom:24px;width:min(390px,calc(100vw - 32px));height:min(580px,calc(100vh - 32px));display:flex;flex-direction:column;border:1px solid #eab6689c;border-radius:16px;overflow:hidden;background:linear-gradient(155deg,#123a3fF8,#071c24F9 62%,#102a2cf9);box-shadow:0 24px 80px #000c,0 0 28px #39d7d31f;color:#e9fbf8;font-family:inherit}.fann-chat[data-side="left"]{left:24px;right:auto}@media(max-width:600px){.fann-chat[data-side="left"]{left:16px;right:auto}.fann-chat{right:16px}}
.fann-chat-head{display:flex;align-items:center;gap:12px;padding:17px 18px;border-bottom:1px solid #95d8ce33;background:linear-gradient(90deg,#1d4a47aa,#271e19a0)}.fann-chat-orb{width:34px;height:34px;border:1px solid #d9ad6d;border-radius:50%;display:grid;place-items:center;color:#9ff7ec;font-size:19px;box-shadow:inset 0 0 12px #34c9bd4a,0 0 12px #73d8d23a}.fann-chat-title{flex:1}.fann-chat-title strong,.fann-chat-title small{display:block}.fann-chat-title strong{font-size:16px;letter-spacing:.05em}.fann-chat-title small{color:#a8c8bf;font-size:11px;margin-top:4px}.fann-chat-close{border:0;background:transparent;color:#cbe7df;font-size:24px;cursor:pointer}.fann-chat-note{padding:9px 18px;color:#a5c9c4;font-size:11px;line-height:1.5;border-bottom:1px solid #8ad4c524}.fann-chat-messages{flex:1;min-height:0;overflow:auto;padding:18px;display:flex;flex-direction:column;gap:13px}.fann-bubble{max-width:95%;white-space:pre-wrap;overflow-wrap:anywhere;font-size:13px;line-height:1.6;border-radius:12px;padding:11px 13px;background:#173e40;border:1px solid #6ac8b638}.fann-bubble.user{align-self:end;background:#70553299;border-color:#d3b77a4d}.fann-chat-suggestions{display:flex;gap:7px;flex-wrap:wrap;padding:0 18px 10px}.fann-chat-suggestions button{color:#bef1e7;border:1px solid #6ccabd66;background:#15423f88;border-radius:999px;padding:6px 10px;font:inherit;font-size:11px;cursor:pointer}.fann-chat-form{display:flex;gap:8px;padding:13px 15px 16px;border-top:1px solid #8ad4c524}.fann-chat-form input{min-width:0;flex:1;border:1px solid #7cc8bd55;border-radius:8px;background:#06181cbd;color:#ecfffb;padding:10px;font:inherit;font-size:13px}.fann-chat-form button{border:1px solid #e4bb79a0;border-radius:8px;background:#a87537;color:#fffaf0;padding:0 15px;cursor:pointer}.fann-chat button:focus-visible,.fann-chat input:focus-visible{outline:2px solid #9cf8e9;outline-offset:2px}
@media(prefers-reduced-motion:reduce){.fann-room,.fann-mini{transition:none!important}.fann-walk,.mini-walk-image{animation:none!important}}
`;style.textContent+=`
.sampling-windows{position:absolute;z-index:2;top:6px;left:5px;right:31px;display:flex;gap:3px;flex-wrap:wrap}.sampling-window{display:inline-grid;gap:1px;min-width:29px;padding:3px 4px;border:1px solid #779f9959;border-radius:3px;background:#07272ce8;color:#c2d4d0;font-size:9px;line-height:1.1;text-align:center;font-variant-numeric:tabular-nums}.sampling-window b{font-size:10px}.sampling-window.done{color:#b7f2c8;border-color:#64ad88}.sampling-window.review{color:#ffe0a0;border-color:#be9452}.sampling-window.blocked{color:#ffc2b8;border-color:#bc726b}.sampling-window.running{color:#a9f4e9;border-color:#64b9b0}.sampling-caption{position:absolute;z-index:2;left:5px;right:5px;bottom:29px;color:#b8d5ce;font-size:9px;line-height:1.25;text-shadow:0 1px 3px #001}.picture-item.has-sampling .sample-chart{bottom:46px}.focus-grid .sampling-window{font-size:11px;padding:5px 7px;min-width:42px}.focus-grid .sampling-window b{font-size:12px}.focus-grid .sampling-caption{font-size:11px;bottom:48px}.focus-grid .picture-item.has-sampling .sample-chart{bottom:66px}
.sampling-overview{display:flex;flex-wrap:wrap;gap:10px;margin:0 0 5px}.sampling-overview span{padding:8px 12px;border-left:2px solid #75cbb7;background:#0a3035a8;color:#b5d7d1;font-size:12px}.sampling-overview b{font-size:18px;font-variant-numeric:tabular-nums;color:#e3fff4;margin-right:5px}.sampling-overview .attention{border-color:#e7b66b}.sampling-overview .failure{border-color:#da7e73}.sampling-overview .note{border-color:#648c8a}
.analysis-destinations{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:16px;max-width:1120px;width:100%;margin:24px auto}.analysis-destination{display:grid;gap:13px;align-content:start;min-height:190px;padding:24px;text-decoration:none;color:#d8f8ec;background:linear-gradient(145deg,#164349,#09272d);border:1px solid #689f96;border-radius:8px;transition:transform .2s,border-color .2s}.analysis-destination:hover{transform:translateY(-3px);border-color:#b2ebd6}.analysis-destination:focus-visible{outline:2px solid #e8d091;outline-offset:4px}.analysis-platform{display:flex;align-items:center;gap:12px;font-size:22px;font-weight:600}.analysis-platform em{display:grid;place-items:center;width:38px;height:38px;font-size:17px;font-style:normal;border:1px solid #94c7b6;border-radius:8px;background:#09282e}.analysis-destination small{font-size:12px;line-height:1.6;color:#aacfc5}.analysis-destination .destination-action{align-self:end;color:#d3c48c;font-size:12px}.sampling-details{display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:10px;margin:16px 0}.sampling-task{padding:13px;border:1px solid #52827880;background:#0a2b31}.sampling-task strong,.sampling-task small{display:block}.sampling-task small{color:#a5c7bd;line-height:1.6;margin-top:5px}.sampling-task.blocked{border-color:#ad6d65}.sampling-task.review{border-color:#b99356}.sampling-task.done{border-color:#5a9776}.sb-source-links{display:flex;gap:10px;flex-wrap:wrap;margin:14px 0}.sb-source-links a{padding:10px 13px;background:#123c43;border:1px solid #608f85;text-decoration:none}@media(max-width:600px){.analysis-destinations{grid-template-columns:1fr;margin:12px auto}.analysis-destination{min-height:0;padding:18px}.sampling-overview{gap:6px}.sampling-overview span{padding:7px 9px}.sampling-overview b{font-size:16px}}@media(prefers-reduced-motion:reduce){.analysis-destination{transition:none}.analysis-destination:hover{transform:none}}
`;style.textContent+='\n.zone-monitor .sample-chart{display:none}.zone-monitor .topic-source-time,.zone-monitor .topic-data-card .picture-substage{display:none}.zone-monitor .topic-source-card .picture-name{bottom:6px;-webkit-line-clamp:3;font-size:clamp(10px,.85vw,13px)}\n.sample-chart{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:3px;height:auto;top:27px;bottom:31px;filter:none}.sample-chart[data-series-count="1"]{grid-template-columns:1fr}.sample-series{display:grid;grid-template-rows:10px minmax(9px,1fr);min-width:0;min-height:0;padding:3px;background:#03252be0;border:1px solid #b3d8c52b;border-radius:3px}.sample-series-label{display:flex;justify-content:space-between;gap:2px;color:#d1e5dd;font-size:7px;line-height:1;font-variant-numeric:tabular-nums;white-space:nowrap}.sample-series-label b{font-weight:600;color:#f0f9ee}.sample-sparkline{width:100%;height:100%;min-height:0;overflow:visible}.picture-item.has-sampling .sample-chart{top:28px;bottom:44px}.focus-screen[data-stage="analysis"] .focus-grid{grid-template-columns:repeat(auto-fill,minmax(min(100%,270px),1fr));gap:16px}.focus-grid .sample-chart,.focus-grid .picture-item.has-sampling .sample-chart{top:46px;bottom:67px;gap:4px}.focus-grid .sample-series{grid-template-rows:13px minmax(15px,1fr);padding:4px}.focus-grid .sample-series-label{font-size:10px}.focus-grid .picture-item:has(.sample-chart) img{opacity:.45}.focus-grid .picture-item:has(.sample-chart) .sampling-caption{font-size:10px;bottom:48px}.fann-work-links{display:grid;gap:7px;margin-top:12px}.fann-work-link{display:block;padding:8px 9px;border:1px solid #87c9b94a;background:#09292e;color:#dcf6e9;border-radius:5px;text-decoration:none;font-size:11px;line-height:1.5}.fann-work-link:hover{border-color:#bcebd4;background:#17453f}.fann-work-link:focus-visible{outline:2px solid #e5c17e;outline-offset:3px}.fann-chat button:disabled{opacity:.55;cursor:wait}.fann-bubble:has(.fann-work-links){max-width:100%}\n@media(max-width:600px){.focus-screen[data-stage="analysis"] .focus-grid{grid-template-columns:1fr}.focus-grid .sample-series-label{font-size:11px}}\n';
style.textContent+='\n.fann-work-link strong,.fann-work-link small{display:block}.fann-work-link strong{font-size:12px;line-height:1.45;font-weight:600}.fann-work-link small{margin-top:4px;color:#a5cbc1;font-size:10px;line-height:1.5}.fann-production-card small,.fann-match-card small{font-size:12px;line-height:1.6;white-space:pre-line}.fann-card-heading{display:flex;align-items:flex-start;gap:9px}.fann-card-heading strong{flex:1;min-width:0}.fann-card-heading img{width:76px;height:48px;flex:none;object-fit:cover;border-radius:3px;background:#0a2d31}.fann-cover-frame{position:relative;display:block;flex:none;width:80px;height:60px;overflow:hidden;border-radius:3px}.fann-cover-frame img{width:100%;height:100%;object-fit:cover}.fann-cover-origin{position:absolute;bottom:2px;left:2px;padding:1px 3px;border-radius:2px;background:#08252ee8;color:#d0e5d6;font-size:8px;line-height:1.4}.fann-card-destinations{display:flex;gap:6px;flex-wrap:wrap;margin-top:8px}.fann-card-destinations a{color:#d5e7b4;border:1px solid #9cab795c;border-radius:4px;padding:4px 6px;text-decoration:none}';
if(typeof StudioProductionDetail!=='undefined')style.textContent+=StudioProductionDetail.css;
style.textContent+='\n.zone-monitor .production-detail .production-detail-name,.zone-monitor .production-detail .production-detail-value{display:none}.picture-item .production-detail{position:absolute;z-index:3;left:7px;right:7px;bottom:5px}.picture-item.has-production-detail .picture-name{bottom:25px}.zone-monitor .picture-item .production-detail-popup{display:none}.focus-screen[data-stage="production"] .picture-item{overflow:visible}.focus-screen[data-stage="production"] .picture-item>img{border-radius:8px}.focus-screen[data-stage="production"] .picture-item .production-detail{left:12px;right:12px;bottom:12px;padding:8px 4px 2px;border-top:1px solid #8abda247;background:#06282de8;border-radius:4px}.focus-screen[data-stage="production"] .picture-item.has-production-detail .picture-name{bottom:74px;left:16px;right:16px;font-size:clamp(14px,1.15vw,21px)}.focus-screen[data-stage="production"] .picture-substage{top:10px;left:12px;font-size:12px}.focus-screen[data-stage="production"] .production-detail-popup{z-index:12;bottom:calc(100% + 8px);max-width:calc(100vw - 50px)}.focus-screen[data-stage="production"] .picture-item:hover,.focus-screen[data-stage="production"] .picture-item:focus-visible{z-index:10}.sb-detail>.production-detail{margin:18px 0;padding:15px;border:1px solid #6b9d895e;background:#0a2a30}.sb-detail>.production-detail .production-detail-popup{display:block;position:static;max-width:100%;width:100%;min-width:0;border:0;box-shadow:none;padding:12px 0 0;background:transparent}.production-execution-records{display:grid;gap:7px;margin:14px 0}.production-execution-records p{margin:0;padding:9px 12px;background:#0b2d31;border-left:2px solid #789b89;font-size:12px;line-height:1.5}\n';
style.textContent+='\n.picture-node-overlay{position:absolute;z-index:2;top:25px;left:5px;width:74%;height:24px;border-radius:3px;background:#05272dd9}.focus-screen[data-stage="production"] .picture-node-overlay{top:39px;left:12px;width:65%;height:36px}\n';
style.textContent+=`
.focus-production-scope{display:flex;gap:4px;flex-wrap:wrap;align-self:flex-start;padding:4px;border:1px solid #82b6a63d;border-radius:9px;background:#0a242b}
.focus-scope{display:flex;align-items:center;gap:9px;border:1px solid transparent;border-radius:6px;background:transparent;color:#a4beb9;padding:9px 14px;font:inherit;font-size:13px;cursor:pointer;transition:background .18s,color .18s,border-color .18s}
.focus-scope .scope-icon{font-size:16px;line-height:1;color:#8ba9a0}.focus-scope .scope-count{min-width:20px;text-align:center;font-size:12px;font-weight:500;font-variant-numeric:tabular-nums;color:#bfd2c7}
.focus-scope:hover{color:#e4f1e8;background:#183b3d}.focus-scope[aria-pressed="true"]{color:#f5e8c6;border-color:#c4a86b80;background:#5e4b2d70}.focus-scope[aria-pressed="true"] .scope-icon,.focus-scope[aria-pressed="true"] .scope-count{color:#edcc8b}.focus-scope:focus-visible{outline:2px solid #e9d49d;outline-offset:2px}.focus-scope:disabled{opacity:.55;cursor:default}
.focus-refresh{min-width:39px;font-size:21px!important;line-height:1}.focus-scope-jump{justify-self:start;align-self:start}.focus-grid:has(.focus-scope-jump) .focus-empty{grid-column:1/-1;margin:0}.focus-grid:has(.focus-scope-jump) .focus-scope-jump{grid-column:1/-1}
@media(max-width:600px){.focus-production-scope{width:100%;gap:2px;padding:3px}.focus-scope{flex:1;justify-content:center;gap:5px;padding:9px 5px;font-size:12px}.focus-scope .scope-icon{font-size:14px}.focus-scope .scope-count{min-width:13px}.focus-refresh{min-width:35px}}
@media(prefers-reduced-motion:reduce){.focus-scope{transition:none}}
`;
style.textContent+=`
.focus-controls .focus-ask,.detail-ask{border-color:#b69c6299;color:#f0dfb5;background:#4a3d256e;white-space:nowrap}.focus-controls .focus-ask:hover,.detail-ask:hover{background:#66512e9c;border-color:#dfc28a}.focus-controls .focus-ask:focus-visible,.detail-ask:focus-visible{outline:2px solid #e6ca92;outline-offset:2px}
.fann-chat-context{padding:8px 18px;color:#d6c69d;font-size:11px;line-height:1.5;border-bottom:1px solid #8ad4c524;background:#2e342080;overflow-wrap:anywhere}.fann-answer-scope{display:block;margin-top:10px;padding-top:7px;border-top:1px solid #8ab4a328;color:#d7c69e;font-size:10px;line-height:1.5}.fann-chat-context:empty{display:none}
@media(max-width:600px){.focus-controls .focus-ask{padding:8px;font-size:12px}.fann-chat-context{padding:7px 15px}}
`;
style.textContent+='\n.fann-retry{display:block;margin-top:10px;border:1px solid #bba06a99;border-radius:5px;background:#59472b88;color:#f0dfb5;padding:7px 10px;font:inherit;font-size:12px;cursor:pointer}.fann-batch-actions{display:flex;flex-wrap:wrap;gap:6px;margin-top:10px}.fann-batch-actions .fann-retry{margin-top:0;font-size:11px;padding:6px 8px}.fann-retry:hover{background:#80603699}.fann-retry:disabled{opacity:.5;cursor:default}\n';
style.textContent+=`
.fann-chat{max-height:calc(100dvh - 32px)}.fann-chat-head,.fann-chat-note,.fann-chat-context,.fann-chat-suggestions,.fann-chat-form{flex:none}.fann-bubble{flex:none}
.fann-chat-expand{display:grid;place-items:center;width:30px;height:30px;padding:5px;border:1px solid #82b6a640;border-radius:5px;background:#173a36;color:#c7e2d5;cursor:pointer}.fann-chat-expand svg{width:16px;height:16px}.fann-chat-expand:hover,.fann-chat-expand[aria-pressed=true]{border-color:#d1b77b99;background:#4d462e;color:#f0deb4}.fann-chat-expand:active{transform:translateY(1px)}
.fann-chat[data-expanded=true]{width:min(900px,calc(100vw - 48px));height:min(820px,calc(100dvh - 48px))}.fann-chat[data-expanded=true] .fann-chat-messages{padding:22px;gap:16px}.fann-chat[data-expanded=true] .fann-bubble:not(.user){align-self:stretch;max-width:100%;font-size:14px;line-height:1.75}.fann-chat[data-expanded=true] .fann-bubble.user{max-width:80%}
.fann-chat-suggestions{flex-wrap:nowrap;overflow-x:auto;overscroll-behavior:contain;scrollbar-width:thin;padding-top:3px}.fann-chat-suggestions button{flex:none;white-space:nowrap}
.fann-chat-unread{flex:none;align-self:center;margin:0 12px 7px;padding:6px 12px;border:1px solid #cbb17c99;border-radius:5px;background:#4b402a;color:#f2dfb8;font:inherit;font-size:12px;cursor:pointer}.fann-chat-unread:hover{background:#685434}.fann-chat-unread[hidden]{display:none}
.fann-chat-messages{overscroll-behavior:contain;scrollbar-width:thin;scroll-padding:18px}.fann-result-entry{min-width:0}
@media(min-width:760px){.fann-chat[data-expanded=true] .fann-work-links:has(>.fann-result-entry:nth-child(2)){grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}.fann-chat[data-expanded=true] .fann-cover-frame{width:96px;height:72px}.fann-chat[data-expanded=true] .fann-work-link{padding:12px}.fann-chat[data-expanded=true] .fann-work-link strong{font-size:13px}.fann-chat[data-expanded=true] .fann-local-actions{gap:6px}}
@media(max-width:759px){.fann-chat[data-expanded=true]{width:calc(100vw - 32px);height:calc(100dvh - 32px);right:16px}.fann-chat[data-expanded=true][data-side=left]{left:16px}.fann-chat[data-expanded=true] .fann-chat-messages{padding:16px}}
@media(max-height:500px){.fann-chat,.fann-chat[data-expanded=true]{bottom:12px;height:calc(100dvh - 24px);max-height:calc(100dvh - 24px)}.fann-chat-head{padding:9px 14px}.fann-chat-title small{display:none}.fann-chat-note,.fann-chat-context{padding:5px 14px}.fann-chat-form{padding:8px 12px}.fann-chat-suggestions{padding:3px 12px 6px}.fann-chat-messages,.fann-chat[data-expanded=true] .fann-chat-messages{padding:12px}.fann-chat-unread{margin-bottom:4px;padding:4px 10px}}
`;
style.textContent+=`
.focus-status-filters[hidden]{display:none}.focus-status-filters{display:flex;gap:7px;align-items:center;max-width:100%;overflow-x:auto;padding:3px 3px 7px;scrollbar-width:thin;flex:none}
.focus-filter{--tag-color:#9ab7ae;display:flex;flex:none;align-items:center;gap:7px;border:1px solid #668b8054;border-radius:6px;padding:8px 11px;background:#0a272d;color:#abc5bd;font:inherit;font-size:12px;cursor:pointer;white-space:nowrap;transition:background .18s,border-color .18s}
.focus-filter[hidden]{display:none}.focus-filter-icon{width:16px;height:16px;flex:none;color:var(--tag-color)}.filter-count{font-size:12px;min-width:15px;font-weight:500;font-variant-numeric:tabular-nums;text-align:center;color:var(--tag-color)}
.focus-filter[data-status-filter=owner],.focus-filter[data-status-filter=waiting]{--tag-color:#e0bb75}.focus-filter[data-status-filter=rework]{--tag-color:#e3a27d}.focus-filter[data-status-filter=blocked]{--tag-color:#ed9b91}.focus-filter[data-status-filter=running]{--tag-color:#86d5c9}.focus-filter[data-status-filter=done]{--tag-color:#9bd5ae}
.focus-filter[aria-pressed=true]{color:#eef6e8;border-color:var(--tag-color);background:#23413d}.focus-filter:hover{background:#1d3e3e}.focus-filter:focus-visible{outline:2px solid #e9d49d;outline-offset:2px}.focus-filter:disabled{cursor:default;opacity:.55}.focus-filter-reset{justify-self:start;align-self:start;grid-column:1/-1}
.focus-filter[data-status-filter=review],.focus-filter[data-status-filter=due],.focus-filter[data-status-filter=pending]{--tag-color:#e0bb75}.focus-filter[data-status-filter=historical]{--tag-color:#c4a6a0}.focus-filter[data-status-filter=no_plan]{--tag-color:#91aaa3}.focus-filter:active{transform:translateY(1px)}
.focus-filter[data-status-filter=unlinked]{--tag-color:#e0bb75}.focus-filter[data-status-filter=in_production]{--tag-color:#86d5c9}.focus-filter[data-status-filter=linked]{--tag-color:#9bd5ae}.focus-filter[data-status-filter=rejected]{--tag-color:#9bacaa}
@media(max-width:600px){.focus-status-filters{gap:5px}.focus-filter{gap:5px;padding:8px 9px}}
@media(prefers-reduced-motion:reduce){.focus-filter{transition:none}}
`;
document.head.append(style);
const board=document.createElement('section');board.className='studio-board';board.setAttribute('role','dialog');board.setAttribute('aria-modal','true');board.setAttribute('aria-label','怎么用好AI工作区');board.innerHTML=`<div class="sb-shell"><header class="sb-top"><div><div class="sb-kicker">HOW TO USE AI / WORKSPACE</div><h2>怎么用好 AI · 工作区</h2><p>工作区 · 选题 → 制作 → 归仓 → 发布 → 分析</p></div><button class="sb-btn" id="sb-cycle" title="暂停任务轮播" aria-label="暂停任务轮播">Ⅱ</button><button class="sb-btn" id="sb-close">返回工作室 ×</button></header><div id="sb-meta" class="sb-meta"></div><nav class="sb-tabs" id="sb-tabs" aria-label="工作环节"></nav><div id="sb-content"></div></div>`;document.body.append(board);
const $=id=>document.getElementById(id), content=$('sb-content');const overview=el('section','zone-overview');overview.setAttribute('aria-label','怎么用好AI工作区速览');document.querySelector('.viewport').insertAdjacentElement('afterend',overview);
let snapshot=null, stage='topics', selectedId=null, trigger=null, generation=0, controller=null, freshPending=false, refreshing=false, syncFailure='', timer=null, expiry=null, retryTimer=null, retryCount=0, limit=30, searchValue='', filterValue='all', view='zone', zoneMotionPaused=false, focusStage=null, focusProductionScope='auto', focusStatusFilter='all', focusLimit=24, focusQuery='', focusLocatedKey=null, focusLocateReturn=null, focusChangeSelection=null, focusComposing=false, focusRedraw=null, detailFromFocus=false,analysisPickerId=null, listComposing=false, listRefreshPending=false;
const ProductionFilters=globalThis.StudioProductionFilters,WorkflowFilters=globalThis.StudioWorkflowFilters,FeedState=globalThis.StudioFeedState;
const readChanges=globalThis.StudioSnapshotChanges?.create();let recentTimer=null;
style.textContent+=`
.analysis-destination{grid-template-rows:auto auto;gap:12px;min-height:260px}.destination-windows{display:flex;flex-wrap:wrap;gap:5px}.destination-windows .sampling-window{position:static;min-width:42px;padding:5px 7px;font-size:11px}.destination-windows .sampling-window b{font-size:11px}.analysis-metric{display:grid;gap:5px;padding:7px 0;border-top:1px solid #80c4b338}.analysis-metric .metric-value{font-size:36px;line-height:1.15;font-weight:550;color:#eff9ec;font-variant-numeric:tabular-nums;overflow-wrap:anywhere}.metric-comparison{font-size:13px;color:#d3c48c}.analysis-metric .metric-time{font-size:11px;color:#94b7af}.destination-metrics{display:flex;gap:6px;flex-wrap:wrap}.destination-metrics span{font-size:11px;color:#bbd8d0;background:#082a2e;padding:4px 6px}.analysis-destination .destination-action{margin-top:auto}.analysis-destination .metric-unavailable{color:#a1b9b7}
@media(max-width:600px){.analysis-destinations{margin:8px auto;grid-template-columns:minmax(0,1fr);gap:12px}.analysis-destination{padding:20px;min-height:220px}.analysis-metric .metric-value{font-size:34px}}
`;

style.textContent+=`
.focus-grid .publication-data-card .picture-name{bottom:59px}
.focus-grid .publication-platform-rail{top:auto;bottom:10px;left:10px;right:10px;max-width:none;display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:4px;overflow:visible}
.publication-platform-rail .platform-mark{display:flex;flex-direction:column;gap:2px;justify-content:center;width:auto;height:38px;min-width:0;border-radius:4px;background:#08282bea;font-size:10px;line-height:1.1;overflow:hidden}
.publication-platform-rail .platform-mark b{font-size:15px;font-weight:650;line-height:1}.publication-platform-rail .platform-mark span{max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.publication-platform-rail .platform-mark.done{color:#b1e6ba;background:#123a2bf2}.publication-platform-rail .platform-mark.blocked{color:#ffd1c9;background:#54292df2}.publication-platform-rail .platform-mark.review{color:#f5d59d;background:#463b24f2}.publication-platform-rail .platform-mark.running{color:#b1e6e4;background:#164447f2}.publication-platform-rail .platform-mark.unknown{color:#b6c9ca;background:#293c40f2}
@media(max-width:600px){.focus-grid .publication-platform-rail{left:6px;right:6px;bottom:6px;gap:3px}.focus-grid .publication-data-card .picture-name{bottom:52px;left:7px;right:7px}.publication-platform-rail .platform-mark{height:34px;font-size:9px}.publication-platform-rail .platform-mark b{font-size:13px}}
`;
style.textContent+=`
.focus-screen:not([data-stage="production"]) .focus-grid[data-density="few"]{width:100%;max-width:1180px;align-self:center;grid-template-columns:repeat(2,minmax(0,1fr));gap:22px;margin-top:clamp(4px,2vh,24px)}
.focus-screen:not([data-stage="production"]) .focus-grid[data-count="1"]{max-width:760px;grid-template-columns:minmax(0,1fr)}
.focus-screen:not([data-stage="production"]) .focus-grid[data-count="3"]{max-width:1480px;grid-template-columns:repeat(3,minmax(0,1fr))}
.focus-screen:not([data-stage="production"]) .focus-grid[data-density="few"] .picture-item{border-radius:8px;border-color:#73b4ab6b;box-shadow:0 14px 30px #00171d66}
.focus-screen:not([data-stage="production"]) .focus-grid[data-density="few"] .picture-name{left:18px;right:18px;font-size:clamp(17px,1.4vw,22px);line-height:1.35;text-wrap:pretty}
.focus-screen:not([data-stage="production"]) .focus-grid[data-density="few"] .picture-status{top:12px;right:12px;width:30px;height:30px}
.focus-grid[data-density="few"] .publication-data-card .picture-name{bottom:80px}
.focus-grid[data-density="few"] .publication-platform-rail{left:16px;right:16px;bottom:15px;gap:7px}
.focus-grid[data-density="few"] .publication-platform-rail .platform-mark{height:45px;font-size:12px}
@media(max-width:850px){.focus-screen:not([data-stage="production"]) .focus-grid[data-count="3"]{grid-template-columns:repeat(2,minmax(0,1fr))}}
@media(max-width:600px){.focus-screen:not([data-stage="production"]) .focus-grid[data-density="few"],.focus-screen:not([data-stage="production"]) .focus-grid[data-count="3"]{grid-template-columns:minmax(0,1fr);gap:16px;margin-top:4px}.focus-screen:not([data-stage="production"]) .focus-grid[data-density="few"] .picture-name{left:12px;right:12px;font-size:16px}.focus-grid[data-density="few"] .publication-data-card .picture-name{bottom:65px}.focus-grid[data-density="few"] .publication-platform-rail{left:10px;right:10px;bottom:10px;gap:5px}.focus-grid[data-density="few"] .publication-platform-rail .platform-mark{height:39px;font-size:10px}}
`;
style.textContent+=`
.topic-cover-label{position:absolute;z-index:2;left:8px;top:42px;padding:3px 5px;border:1px solid #80b1a452;border-radius:3px;background:#092b2ee8;color:#b7d5c7;font-size:10px;line-height:1.2}.zone-monitor .topic-cover-label{display:none}
.focus-screen[data-stage="topics"] .focus-grid{grid-template-columns:repeat(auto-fill,minmax(min(100%,260px),1fr));gap:16px}.focus-screen[data-stage="topics"] .picture-item{border-radius:6px}.focus-screen[data-stage="topics"] .topic-data-card .picture-substage{font-size:11px;line-height:1.35;top:8px;left:8px;right:39px}.focus-screen[data-stage="topics"] .topic-data-card .picture-name{left:10px;right:10px;bottom:10px;line-height:1.35;font-size:15px}.focus-screen[data-stage="topics"] .topic-source-card .topic-source-time{top:55px}.focus-screen[data-stage="topics"] .topic-source-card .topic-source-art svg{top:10px}
@media(max-width:600px){.focus-screen[data-stage="topics"] .focus-grid{grid-template-columns:minmax(0,1fr);gap:14px}.focus-screen[data-stage="topics"] .topic-data-card .picture-name{font-size:16px}}
`;
style.textContent+=`
.fann-local-actions{display:flex;gap:5px;flex-wrap:wrap;padding-top:5px}.fann-locate{border:1px solid #8caa8d66;background:#163c38;color:#dce6c0;border-radius:4px;padding:6px 8px;font:inherit;font-size:11px;cursor:pointer}.fann-locate:hover{background:#2c5146;border-color:#d1c48b}.fann-locate:disabled{opacity:.45;cursor:default}
.focus-location[hidden]{display:none}.focus-location{display:flex;align-items:center;justify-content:space-between;gap:16px;max-width:100%;padding:11px 14px;border:1px solid #bba26866;border-left:3px solid #d8b777;border-radius:5px;background:#55442645;color:#e8d8b5;font-size:13px;line-height:1.5}.focus-location>span{min-width:0;overflow-wrap:anywhere}.focus-locate-clear{flex:none;font-size:12px!important}.focus-grid .picture-item.is-located{outline:2px solid #d8b777;outline-offset:3px}
@media(max-width:600px){.focus-location{align-items:flex-start;flex-direction:column;gap:8px}.focus-locate-clear{align-self:flex-end}}
`;
function recentEvents(id){return mode.value==='live'?readChanges?.list(id,{available:!feedUnavailable(id)})||[]:[]}
function markRecentCard(card){
 const id=card.dataset.stage,key=(id==='topics'?'topic:':'work:')+card.dataset.workId,event=recentEvents(id).find(e=>e.key===key),old=card.querySelector('.picture-change');
 if(!event){delete card.dataset.recentChange;card.classList.remove('recent-flash');old?.remove();return}
 card.dataset.recentChange=event.kind;card.classList.toggle('recent-flash',Date.now()<event.flash_until);const badge=old||el('span','picture-change');badge.textContent=event.kind==='appeared'?'新':'更';badge.title='本机读取发现'+(event.kind==='appeared'?'新增记录':'内容更新')+' · '+time(event.detected_at)+(event.before_label&&event.before_label!==event.after_label?'；上次：'+event.before_label+' → 本次：'+event.after_label:'')+'；不是任务发生时间';if(!old)card.append(badge);
}
function updateRecentButton(button){const selected=Array.isArray(button.recentSelection)?new Set(button.recentSelection):null,events=recentEvents(button.dataset.stage).filter(e=>!selected||selected.has(e.key));button.hidden=!events.length;button.disabled=!events.length;button.textContent='✦ '+(selected?'本批变化 ':'最近变化 ')+events.length;button.title='近2分钟内，本机读取发现的新增或更新记录；不是任务发生时间。';button.setAttribute('aria-label','查看'+(selected?'本批':'')+names[ids.indexOf(button.dataset.stage)]+'最近读取变化 '+events.length+' 条')}
function recentButton(id,selectionKeys=null){const b=el('button','recent-open');b.type='button';b.dataset.stage=id;b.recentSelection=Array.isArray(selectionKeys)?selectionKeys.slice():null;b.onclick=()=>showRecentChanges(id,b.recentSelection);updateRecentButton(b);return b}
function decorateRecentChanges(){
 document.querySelectorAll('.picture-item[data-stage]').forEach(markRecentCard);document.querySelectorAll('.recent-open').forEach(updateRecentButton);
 document.querySelectorAll('.mini-recent-marker').forEach(node=>{const n=recentEvents(node.dataset.stage).length;if(!n)node.remove();else node.textContent='✦'+(n>99?'99+':n)});
 document.querySelectorAll('.mini-recent-dot').forEach(node=>{if(!recentEvents(node.dataset.stage).some(e=>e.key===node.dataset.key))node.remove()});
}
function scheduleRecentChanges(){clearTimeout(recentTimer);const deadline=readChanges?.deadline();if(deadline)recentTimer=setTimeout(()=>{readChanges?.prune();decorateRecentChanges();scheduleRecentChanges()},Math.max(10,deadline-Date.now()+5))}
function showRecentChanges(id,selectionKeys=null){
 const selected=Array.isArray(selectionKeys)?new Set(selectionKeys):null,events=recentEvents(id).filter(e=>!selected||selected.has(e.key));if(!events.length)return;const wasOpen=board.classList.contains('open'),previous=wasOpen&&focusStage?(selected?{stage:focusStage,scope:focusProductionScope,status:focusStatusFilter,query:focusQuery,limit:focusLimit,changeSelection:focusChangeSelection,scrollTop:board.querySelector('.focus-screen')?.scrollTop||0}:focusLocatedKey||focusChangeSelection?focusLocateReturn:{stage:focusStage,scope:focusProductionScope,status:focusStatusFilter,query:focusQuery,limit:focusLimit}):null;
 closeFannChat();if(!wasOpen)open(id);openFocus(id,{changeSelection:{keys:events.map(e=>e.key),truncated:false},refresh:wasOpen,returnTo:previous});
}
style.textContent+=`
.recent-open[hidden]{display:none}.recent-open{flex:none;border:1px solid #cdb47380;border-radius:4px;background:#4b422b;color:#f5dfab;padding:6px 10px;font:inherit;font-size:11px;cursor:pointer;white-space:nowrap}.recent-open:hover{background:#675638}.zone-monitor>.recent-open{padding:2px 4px;margin-bottom:3px;font-size:9px;line-height:1.2}.picture-change{position:absolute;z-index:4;top:6px;right:39px;display:grid;place-items:center;width:20px;height:20px;border:1px solid #d4b46b;border-radius:4px;background:#4b4028;color:#ffe5a0;font-size:11px}.picture-item[data-recent-change] .picture-substage{right:65px}.picture-item.recent-flash{animation:readChangeFlash 1.2s ease-out 2}.mini-recent-marker{fill:#f3d495;font-size:5px;font-family:Microsoft YaHei,system-ui,sans-serif}
@keyframes readChangeFlash{0%,100%{box-shadow:0 0 0 1px #e1c58230}35%{box-shadow:0 0 0 3px #e1c582b0,0 0 25px #e1c58265}}.app.paused ~ .studio-board .recent-flash{animation-play-state:paused}@media(prefers-reduced-motion:reduce){.picture-item.recent-flash{animation:none}}
`;
let sourceReadSerial=0,committedReadSerial=0,activeReadSerial=0,workReturnContext=null,resumeRead=null,restoredNavigation=null;
let studioSearchOpen=false,studioSearchTrigger=null,studioSearchSavedFocus=null,studioSearchLayer=null,studioSearchInput=null,studioSearchQuery='',studioSearchLimit=12,studioSearchComposing=false,studioSearchIndex=null,studioSearchSnapshot=null,studioSearchIndexMode=null,studioSearchFeedMask=null;
const Navigation=globalThis.StudioNavigation;
let navigationReady=false,navigationApplying=false,navigationQueued=false,navigationPending=null,navigationSaveTimer=null;
function navigationFocus(){
 if(studioSearchOpen)return studioSearchSavedFocus;
 const a=document.activeElement;if(!a)return null;const card=a.closest?.('.picture-item');
 if(card)return {type:'work',id:card.dataset.workId,stage:card.dataset.stage};
 if(a.dataset?.traceOrigin)return {type:'trace',key:a.dataset.traceOrigin,stage:a.dataset.traceStage};
 if(a.classList.contains('focus-search'))return {type:'search'};
 if(a.classList.contains('studio-search-open'))return {type:'workspace-search'};
 if(a.dataset?.productionScope)return {type:'scope',value:a.dataset.productionScope};
 if(a.dataset?.statusFilter)return {type:'filter',value:a.dataset.statusFilter};
 if(a.classList.contains('zone-plaque'))return {type:'plaque',stage:a.dataset.stage};
 if(a.classList.contains('zone-attention'))return {type:'alert',stage:a.dataset.stage,value:a.dataset.filter};
 if(a.matches?.('.screen-hit,.mini-attention'))return {type:'screen',stage:a.dataset.stage};
 if(a.classList.contains('focus-load'))return {type:'load'};
 return null;
}
function navigationViewport(){return {focus:board.querySelector('.focus-screen')?.scrollTop||0,board:board.scrollTop,frame:board.querySelector('.zone-frame')?.scrollLeft||0,page:window.scrollY}}
function navigationAnchors(){return Object.fromEntries(ids.map(id=>{const q=screenWindow(id);return [id,q.shown.filter(r=>r!==q.urgent).map(r=>r.w.id)]}))}
function navigationSnapshot(){
 const surface=!board.classList.contains('open')?'panorama':analysisPickerId!==null&&focusStage==='analysis'?'platforms':selectedId&&view==='detail'?'detail':focusStage?'screen':view==='zone'?'room':'list';
 return Navigation?.normalize({version:1,surface,stage:focusStage||stage,selected_id:surface==='platforms'?analysisPickerId:surface==='detail'?selectedId:null,scope:focusProductionScope,status:focusStatusFilter,query:focusQuery,limit:focusLimit,located_key:focusLocatedKey,selection:focusChangeSelection,locate_return:focusLocateReturn,detail_return:workReturnContext,detail_from_focus:detailFromFocus,list_query:searchValue,list_filter:filterValue,list_limit:limit,viewport:navigationViewport(),focus:navigationFocus(),anchors:navigationAnchors()});
}
function stashNavigationViewport(){
 if(!navigationReady||navigationApplying||navigationPending||!Navigation)return;const current=Navigation.read(history.state);if(!current)return;
 Navigation.write(history,{...current,viewport:navigationViewport(),focus:navigationFocus(),anchors:navigationAnchors()});
}
function navigationRangeKey(n){return JSON.stringify([Navigation.routeKey(n),n.scope,n.status,n.query])}
function syncNavigation(){
 navigationQueued=false;if(!navigationReady||navigationApplying||!Navigation)return;let next=navigationSnapshot();if(!next)return;
 if(navigationPending){if(navigationRangeKey(next)!==navigationRangeKey(navigationPending))navigationPending=null;else next={...next,viewport:navigationPending.viewport,focus:navigationPending.focus,anchors:navigationPending.anchors}}
 const prior=Navigation.read(history.state);Navigation.write(history,next,Boolean(prior&&Navigation.routeKey(prior)!==Navigation.routeKey(next)));
}
function queueNavigation(){if(!navigationReady||navigationApplying||navigationQueued)return;navigationQueued=true;queueMicrotask(syncNavigation)}
function navigationDataReady(n){return snapshot&&(['screen','detail','platforms','list'].includes(n.surface)?!feedUnavailable(n.stage):FeedState.any(snapshot))}
function restoreNavigationViewport(n){
 let target=null;const f=n.focus,controls=[...board.querySelectorAll('button,a,input')];
 if(f?.type==='work')target=controls.find(x=>x.dataset.workId===f.id&&x.dataset.stage===f.stage&&x.closest('.focus-screen,.zone-monitor,.sb-detail'));
 else if(f?.type==='trace')target=controls.find(x=>x.dataset.traceOrigin===f.key&&x.dataset.traceStage===f.stage&&!x.disabled);
 else if(f?.type==='scope')target=controls.find(x=>x.dataset.productionScope===f.value);
 else if(f?.type==='filter')target=controls.find(x=>x.dataset.statusFilter===f.value&&!x.disabled);
 else if(f?.type==='search')target=board.querySelector('.focus-search');
 else if(f?.type==='workspace-search')target=board.querySelector('.focus-search-open')||document.getElementById('sb-search')||document.querySelector('.topright .studio-search-open');
 else if(f?.type==='load')target=board.querySelector('.focus-load:not([hidden])');
 else if(f?.type==='plaque'||f?.type==='alert')target=controls.find(x=>x.dataset.stage===f.stage&&(f.type==='plaque'?x.classList.contains('zone-plaque'):x.classList.contains('zone-attention')&&x.dataset.filter===f.value));
 else if(f?.type==='screen')target=document.querySelector('.screen-hit[data-stage="'+f.stage+'"]');
 const fallback=n.surface==='panorama'?document.querySelector('.screen-hit[data-stage="'+n.stage+'"]'):board.querySelector('.focus-close,.sb-back')||$('sb-close');(target||fallback)?.focus({preventScroll:true});
 const panel=board.querySelector('.focus-screen');if(panel)panel.scrollTop=n.viewport.focus;board.scrollTop=n.viewport.board;const frame=board.querySelector('.zone-frame');if(frame)frame.scrollLeft=n.viewport.frame;window.scrollTo(0,n.viewport.page);
}
function completeNavigationRestore(){
 if(!navigationPending||!Navigation)return;const next=navigationSnapshot();if(navigationRangeKey(next)!==navigationRangeKey(navigationPending)){navigationPending=null;return}if(!navigationDataReady(navigationPending))return;
 const saved=navigationPending;navigationPending=null;restoreScreenAnchors(saved.anchors);paint();for(const items of board.querySelectorAll('.zone-items'))populateZoneRows(items,items.dataset.stage);restoreNavigationViewport(saved);
}
function applyNavigation(value,{read=true}={}){
 const n=Navigation?.normalize(value);if(!n)return;navigationApplying=true;closeStudioSearch({restoreFocus:false});closeFannChat();
 stage=n.stage;selectedId=n.surface==='detail'?n.selected_id:null;analysisPickerId=n.surface==='platforms'?n.selected_id:null;focusStage=['screen','platforms'].includes(n.surface)?n.stage:null;view=n.surface==='detail'?'detail':n.surface==='list'?'list':'zone';focusProductionScope=n.scope;focusStatusFilter=n.status;focusQuery=n.query;focusLimit=n.limit;focusLocatedKey=n.located_key;focusChangeSelection=n.selection;focusLocateReturn=n.locate_return;workReturnContext=n.detail_return;detailFromFocus=n.detail_from_focus;searchValue=n.list_query;filterValue=n.list_filter;limit=n.list_limit;focusComposing=false;listComposing=false;
 board.classList.toggle('open',n.surface!=='panorama');board.setAttribute('aria-hidden',String(n.surface==='panorama'));trigger=document.querySelector('.screen-hit[data-stage="'+n.stage+'"]');
 const oldStation=document.getElementById('detail');if(oldStation){oldStation.inert=true;oldStation.classList.remove('open');oldStation.setAttribute('aria-hidden','true')}
 navigationPending=navigationDataReady(n)?null:n;if(!navigationPending)restoreScreenAnchors(n.anchors);if(n.surface==='panorama')content.replaceChildren();else render();restoreNavigationViewport(n);navigationApplying=false;if(read)requestFresh();
}
function saveNavigationSoon(){if(!navigationReady||navigationApplying)return;clearTimeout(navigationSaveTimer);navigationSaveTimer=setTimeout(()=>{navigationSaveTimer=null;stashNavigationViewport()},120)}
const cursors=Object.fromEntries(ids.map(id=>[id,0]));
style.textContent+=`
.zone-alerts{position:absolute;inset:0;pointer-events:none;z-index:3}.zone-alert-set{position:absolute;display:flex;gap:5px;transform:translate(-50%,-100%);margin-top:-5px}.zone-attention{pointer-events:auto;display:flex;align-items:center;gap:4px;min-height:20px;padding:3px 6px;border:1px solid #d2ae718a;border-radius:4px;background:#4c3b21e8;color:#f5dca9;box-shadow:0 0 12px #d7b16b22;cursor:pointer;font:inherit;font-size:10px;font-variant-numeric:tabular-nums}.zone-attention.blocked{background:#5d2829ef;border-color:#e7958a;color:#ffccc1;box-shadow:0 0 15px #db716728}.zone-attention:hover{filter:brightness(1.22)}.zone-attention:focus-visible{outline:2px solid #f7deb0;outline-offset:3px}.zone-attention svg{width:12px;height:12px;flex:none}.mini-attention{cursor:pointer;pointer-events:all}.mini-attention:focus{outline:none}.mini-attention:focus-visible rect{stroke:#fff1ce;stroke-width:1.8}.mini-attention .focus-filter-icon{width:10px;height:10px}.mini-attention text{font-family:Microsoft YaHei,system-ui,sans-serif;fill:#fff1d5;font-size:7px;font-weight:600;pointer-events:none}
`;
style.textContent+=`
.focus-work-entry{min-width:0;display:flex;flex-direction:column;gap:0;align-self:start}.focus-work-entry>.picture-item{flex:none;width:100%}.work-trace{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:0;padding:9px 5px 7px;background:#0b2529;border:1px solid #49777169;border-top:0;border-radius:0 0 6px 6px}.work-trace-node{position:relative;min-width:0;display:flex;flex-direction:column;align-items:center;gap:4px;padding:2px 0;background:none;border:0;color:#92b3af;cursor:pointer;font:inherit;font-size:10px}.work-trace-node:before{content:'';position:absolute;z-index:0;top:10px;left:-50%;width:100%;height:1px;background:#527a715c}.work-trace-node:first-child:before{display:none}.work-trace-dot{position:relative;z-index:1;display:grid;place-items:center;width:18px;height:18px;border:1px solid currentColor;border-radius:50%;background:#0b2529;font-size:11px;line-height:1}.work-trace-node.done{color:#a5d7b2}.work-trace-node.review{color:#e6c184}.work-trace-node.blocked{color:#ed9388}.work-trace-node.running{color:#8bd4ce}.work-trace-node[aria-current=step]{color:#eef9ed;font-weight:600}.work-trace-node[aria-current=step] .work-trace-dot{box-shadow:0 0 0 3px #d1e0ad22}.work-trace-node:not(:disabled):hover{color:#fff2c6}.work-trace-node:not(:disabled):hover .work-trace-dot{background:#4e4b31}.work-trace-node:disabled{cursor:default;opacity:.5}.work-trace-node:focus-visible{outline:2px solid #e3ca95;outline-offset:2px;border-radius:3px}.work-trace-name{white-space:nowrap;font-size:10px;line-height:1.2}.work-trace-count{font-size:9px;margin-left:2px}.focus-work-entry .picture-item{border-radius:5px 5px 0 0}
`;
// In the room's small built-in screens, the status pill and icon already
// identify the task. Keep the detailed three-part strip for the enlarged view.
style.textContent+='\n.zone-monitor .picture-item.has-production-detail .production-detail{display:none}.zone-monitor .picture-item.has-production-detail .picture-name{bottom:5px;font-size:clamp(9px,.72vw,11px)}\n';
// Keep the last valid picture visible during a read, explicitly marked as the
// previous observation. A failure or expiry still removes it immediately.
const syncNotice=el('div','studio-sync-notice');syncNotice.hidden=true;syncNotice.setAttribute('role','status');syncNotice.setAttribute('aria-live','polite');board.append(syncNotice);
style.textContent+='\n.focus-match{color:#a9cfc5;font-size:13px;margin:5px 0}.focus-search{width:clamp(110px,15vw,220px);min-width:0;padding:8px 10px;border:1px solid #74bdb277;border-radius:5px;background:#0a292f;color:#e4faf2;font:inherit;font-size:13px}.focus-search:focus-visible{outline:2px solid #d4fff5;outline-offset:2px}@media(max-width:600px){.focus-header{flex-wrap:wrap}.focus-controls{width:100%}.focus-search{flex:1;width:auto}}\n.studio-sync-notice[hidden]{display:none}.studio-sync-notice{position:fixed;z-index:12;left:22px;bottom:20px;max-width:calc(100vw - 44px);display:flex;align-items:center;gap:9px;padding:9px 13px;border:1px solid #b8cdb25e;border-radius:7px;background:#09282ef2;box-shadow:0 6px 24px #001a;color:#d7e8d8;font-size:11px;line-height:1.4;font-variant-numeric:tabular-nums;pointer-events:none}.studio-sync-notice:before{content:"";width:10px;height:10px;flex:none;border:1.5px solid #74a99c;border-top-color:#e7d49c;border-radius:50%;animation:studioSyncSpin 1s linear infinite}.studio-board[data-sync="refreshing"] .zone-items,.studio-board[data-sync="refreshing"] .focus-grid,.studio-board[data-sync="refreshing"] .analysis-destinations,.app[data-sync="refreshing"] .mini-content{opacity:.62;filter:saturate(.6)}.studio-board[data-sync="refreshing"] .zone-monitor:before{animation-play-state:paused}@keyframes studioSyncSpin{to{transform:rotate(360deg)}}@media(prefers-reduced-motion:reduce){.studio-sync-notice:before{animation:none}}@media(max-width:600px){.studio-sync-notice{left:12px;bottom:12px;max-width:calc(100vw - 24px);font-size:10px}}\n';
// A CSS filter creates a containing block for fixed-position task tooltips.
// Keep the dimming, but let the tooltip remain anchored to the viewport.
style.textContent+='\n.studio-board[data-sync="refreshing"] .focus-grid{filter:none}.picture-status.owner-review{background:#a96316;box-shadow:0 0 0 1px #ffdb9d,0 0 12px #efa34288;animation:ownerReviewGlow 2.8s ease-in-out infinite}.picture-status.owner-review svg{width:65%;height:65%}@keyframes ownerReviewGlow{50%{box-shadow:0 0 0 2px #ffdfa0,0 0 18px #ffb64cbb}}@media(prefers-reduced-motion:reduce){.picture-status.owner-review{animation:none}}.studio-board.zone-paused .picture-status.owner-review,.app.paused~.studio-board .picture-status.owner-review{animation-play-state:paused}\n';
function paintSyncState(){
 const pending=mode.value==='live'&&refreshing;board.dataset.sync=pending?'refreshing':'ready';document.querySelector('.app').dataset.sync=pending?'refreshing':'ready';board.setAttribute('aria-busy',String(pending));
 const failed=mode.value==='live'&&!pending&&Boolean(syncFailure);syncNotice.hidden=!pending&&!failed;syncNotice.dataset.state=failed?'error':'pending';syncNotice.replaceChildren();
 if(failed){syncNotice.append(document.createTextNode(syncFailure));const retry=el('button','studio-sync-retry','重试');retry.type='button';retry.onclick=requestFresh;syncNotice.append(retry)}else if(pending)syncNotice.textContent=snapshot?'同步中 · 保留上次画面 · '+time(snapshot.observed_at):'正在读取最新工作';
 if(studioSearchOpen)renderStudioSearch();
}
style.textContent+='\n.studio-sync-notice[data-state="error"]{pointer-events:auto;border-color:#f29b7080;color:#ffe4d2}.studio-sync-notice[data-state="error"]:before{animation:none;width:8px;height:8px;border:0;background:#f18b6b}.studio-sync-retry{border:1px solid #f1bd83a0;border-radius:4px;background:#68482c;color:#fff5e7;padding:4px 10px;font:inherit;cursor:pointer}.studio-sync-retry:focus-visible{outline:2px solid #fff1ce;outline-offset:2px}\n';
const svgNs='http://www.w3.org/2000/svg';
// Both views share one focus model. Static artwork is replaceable independently
// by a genuine animated asset; translation alone does not imply a walk cycle.
const fannPositions=[22,36,50,64,78],fannMiniPositions=[1190,1270,1357,1444,1524];
let fannStage=null,fannAuto=null,fannManual=null,fannManualTimer=null,fannLastMove=0,fannPending=null,fannPendingSince=0;
const fannRoom=el('div','fann-room');fannRoom.setAttribute('aria-hidden','true');fannRoom.dataset.action='idle';const fannIdle=el('img','fann-idle');fannIdle.src='/fann-walk.png';fannIdle.alt='';const fannWalk=el('span','fann-walk');fannRoom.append(fannIdle,fannWalk);
const fannMini=svgEl('g',{class:'fann-mini','pointer-events':'none','aria-hidden':'true'}),miniIdle=svgEl('image',{class:'mini-idle',href:'/fann-walk.png',x:0,y:644,width:66,height:123,preserveAspectRatio:'xMidYMax meet'}),miniWalk=svgEl('svg',{class:'mini-walk',x:0,y:644,width:66,height:123,viewBox:'0 0 443.5 887',overflow:'hidden'}),miniWalkImage=svgEl('image',{class:'mini-walk-image',href:'/fann-steps.png',x:0,y:0,width:1774,height:887});miniWalk.append(miniWalkImage);fannMini.append(miniIdle,miniWalk);
fannRoom.setAttribute('role','button');fannRoom.setAttribute('tabindex','0');fannRoom.setAttribute('aria-label','与 Fann 对话，查询工作室进度');fannRoom.removeAttribute('aria-hidden');
fannMini.setAttribute('role','button');fannMini.setAttribute('tabindex','0');fannMini.setAttribute('aria-label','与 Fann 对话，查询工作室进度');fannMini.removeAttribute('aria-hidden');fannMini.setAttribute('pointer-events','all');
const fannMiniHit=svgEl('rect',{x:0,y:644,width:66,height:123,fill:'transparent','pointer-events':'all'});fannMini.append(fannMiniHit);
// Keep the compact figure above the room hit-area, so selecting Fann does not
// accidentally activate the large workspace button underneath her.
// Start inside Fann's workspace before the node is connected to the panorama.
fannMini.style.transform='translate('+(fannMiniPositions[2]-33)+'px,0px)';fannRoom.style.left='50%';
robot.style.display='none';robot.parentNode.append(fannMini);
const fannApp=document.querySelector('.app');
let fannChatOpen=false;
function fannAmbientPaused(){return document.hidden||fannApp.classList.contains('paused')||zoneMotionPaused}
function fannPaused(){return fannAmbientPaused()||fannChatOpen}
let fannWalkTimer=null,fannWalkRemaining=0,fannWalkStarted=0,fannFramesReady=false;
let fannDeparturePending=false,fannRendererSeen=false;
// Preserve the visible position when the scene is rebuilt during a walk.
let fannRebuildFrom=null;
function fannRoomPosition(){
 if(!fannRoom.isConnected||!fannRoom.parentElement)return null;
 const actor=fannRoom.getBoundingClientRect(),parent=fannRoom.parentElement.getBoundingClientRect();
 return parent.width?(actor.left+actor.width/2-parent.left)/parent.width*100:null;
}
function fannRemainingNow(){return fannWalkTimer?Math.max(0,fannWalkRemaining-(performance.now()-fannWalkStarted)):fannWalkRemaining}
// Preload and decode before hiding the standing artwork. Slow or failed image
// loads leave her visible in the standing pose while the position changes.
const fannFrames=new Image();fannFrames.onload=async()=>{try{await fannFrames.decode();fannFramesReady=true;if(fannWalkTimer&&!fannPaused())fannShowWalk()}catch{}};fannFrames.src='/fann-steps.png';
function fannShowWalk(){fannRoom.dataset.motion='walk';fannMini.dataset.motion='walk';if(fannFramesReady){fannRoom.dataset.action='walk';fannMini.dataset.action='walk'}}
function fannStop(){clearTimeout(fannWalkTimer);fannWalkTimer=null;fannWalkRemaining=0;fannDeparturePending=false;fannRoom.dataset.motion='idle';fannMini.dataset.motion='idle';fannRoom.dataset.action='idle';fannMini.dataset.action='idle'}
function fannSchedule(){clearTimeout(fannWalkTimer);fannWalkStarted=performance.now();fannWalkTimer=setTimeout(fannStop,Math.max(0,fannWalkRemaining))}
function fannPauseMotion(){if(fannWalkTimer){clearTimeout(fannWalkTimer);fannWalkTimer=null;fannWalkRemaining=Math.max(0,fannWalkRemaining-(performance.now()-fannWalkStarted))}StudioFannTravelTiming.holdAnimations([fannRoom,fannMini])}
function fannStartWalk(){
 if(fannPaused())return;
 if(fannWalkRemaining<=0){fannStop();return}
 fannDeparturePending=false;fannShowWalk();
 for(const actor of [fannRoom,fannMini])for(const animation of actor.getAnimations({subtree:true}))if(animation.playState==='paused')animation.play();
 fannSchedule();
}
function fannPrepareDeparture(){
 clearTimeout(fannWalkTimer);fannWalkTimer=null;
 fannDeparturePending=fannRoom.dataset.renderer==='3d'&&!window.matchMedia('(prefers-reduced-motion: reduce)').matches;
 if(!fannDeparturePending){fannStartWalk();return}
 for(const actor of [fannRoom,fannMini]){actor.dataset.motion='turn';actor.dataset.action='idle'}
 StudioFannTravelTiming.holdPositionTransitions([fannRoom,fannMini]);
}
function fannResumeMotion(){
 if(fannWalkRemaining>0){fannPrepareDeparture();return}
 fannStop();
 for(const actor of [fannRoom,fannMini])for(const animation of actor.getAnimations({subtree:true}))if(animation.playState==='paused')animation.play();
}
function fannFrame(view){
 if(!fannRendererSeen){
  fannRendererSeen=true;
  // A slow model load may take over a route already started by the artwork.
  // Hold its current time so the newly visible body can turn before moving.
  if(fannRoom.dataset.motion==='walk'&&fannWalkRemaining>0){fannPauseMotion();if(!fannPaused())fannPrepareDeparture();return}
 }
 if(fannDeparturePending&&!fannPaused()&&(view.departureReady||window.matchMedia('(prefers-reduced-motion: reduce)').matches))fannStartWalk();
}
function fannRendererUnavailable(){fannRendererSeen=false;if(fannDeparturePending&&!fannPaused())fannStartWalk()}
function dazaWorkspace(){try{return document.documentElement.dataset.candidate==='daza-g'?globalThis.StudioDazaWorkspace||null:null}catch{return null}}
function fannApply(next,force=false){
 if(!force&&fannPaused())return;
 const previous=fannStage;fannStage=next;const index=ids.indexOf(next);
 let x=index<0?50:fannPositions[index],mini=index<0?1357:fannMiniPositions[index];
 const workspace=dazaWorkspace();
 if(workspace){const rect=fannRoom.parentElement?.getBoundingClientRect?.();x=workspace.clampRoomPercent(x,rect&&rect.width?{width:rect.width,height:rect.height}:null);mini=workspace.clampMiniCenterX(mini)}
 const newRoute=previous!==next&&!force;
 fannRoom.dataset.stage=next||'neutral';fannMini.dataset.stage=next||'neutral';
 if(previous!==next&&!force&&!window.matchMedia('(prefers-reduced-motion: reduce)').matches){const previousIndex=ids.indexOf(previous),previousX=previousIndex<0?50:fannPositions[previousIndex],current=fannRoomPosition()??previousX,timing=StudioFannTravelTiming.measure({room:fannRoom,mini:fannMini,board,targetPercent:x,targetMiniX:mini}),duration=StudioFannTravelTiming.applyTiming({room:fannRoom,mini:fannMini},timing);if(duration===0){fannRebuildFrom=null;fannStop()}else{fannRebuildFrom=current;const direction=timing.direction||(x<current?'left':'right');fannRoom.dataset.direction=direction;fannMini.dataset.direction=direction;fannWalkRemaining=duration;fannPrepareDeparture()}}else if(previous!==next&&force){fannRebuildFrom=null;fannStop()}
 fannRoom.style.left=x+'%';fannMini.style.transform=`translate(${mini-33}px,0px)`;
 if(fannDeparturePending)StudioFannTravelTiming.holdPositionTransitions([fannRoom,fannMini],{atStart:newRoute});
 if(previous!==next)fannLastMove=Date.now();
}
function fannCandidate(){
 if(!snapshot||refreshing)return null;
 const order={blocked:0,review:1,running:2},candidates=[];
 for(const id of ids){
  if(feedUnavailable(id))continue;
  // A topic pool disposition is not an executing collection task; completed
  // workbench cards likewise remain visible without becoming current work.
  const works=id==='topics'&&snapshot.topics_status==='ok'?(snapshot.works||[]):id==='production'&&snapshot.production_status==='ok'?currentProductionWorks():stageWorks(id);
  for(const w of works){
   if(id==='analysis'&&w.analysis?.kind==='publication_sampling'){
    if(!freshFeedTime(snapshot.observed_at))continue;
    const sampling=samplingView(w);if(!sampling.known)continue;
    const current=sampling.current;
    const failed=current.filter(t=>['failed','missed'].includes(t.state));
    const due=current.filter(t=>t.state==='pending'&&t.is_due===true);
    const running=current.filter(t=>t.state==='in_progress');
    const tasks=failed.length?failed:due.length?due:running;
    if(tasks.length)candidates.push({id,rank:failed.length?0:due.length?1:2,updated:Math.max(0,...tasks.map(t=>Date.parse(t.updated_at)||0))});
    continue;
   }
   let s;
   if(id==='topics'&&snapshot.topics_status==='ok'){
    const projected=StudioPipelineState.project(snapshot,w).stages.topics;
    s={...projected,activity:active(w,id),updated:projected.updated_at};
   }else s=state(w,id);
   const attention=s.attention?.visual==='blocked',visual=attention?'blocked':s.visual;
   if(s.activity!==true||!Object.hasOwn(order,visual)||s.state==='done'&&!attention)continue;
   // A generic wait is less urgent than active work or an explicit review.
   // Preserve the visual status and source label on the monitor itself.
   const rank=visual==='review'&&s.state==='waiting'?3:order[visual];
   candidates.push({id,rank,updated:Date.parse(s.updated)||0});
  }
 }
 candidates.sort((a,b)=>a.rank-b.rank||b.updated-a.updated||ids.indexOf(a.id)-ids.indexOf(b.id));
 if(!candidates.length)return null;
 // Keep a current equal-priority focus instead of oscillating on every poll.
 return candidates.find(x=>x.id===fannAuto&&x.rank===candidates[0].rank)||candidates[0];
}
function fannUpdate(){
 if(globalThis.StudioDazaPreviewHost?.suspendAuto)return;
 // A retained snapshot is only visual context while a newer read is pending.
 // Keep the existing pose/target; explicit user screen selection still works.
 if(refreshing){fannPending=null;fannPendingSince=0;return}
 if(!snapshot){fannAuto=null;fannPending=null;fannManual=null;fannApply(null,true);return}
 const candidate=fannCandidate();
 // Candidate selection already retains a current equal-priority target.
 // Do not leave Fann on completed work or delay a new attention priority.
 fannAuto=candidate?.id||null;fannPending=null;fannPendingSince=0;
 fannApply(fannManual||fannAuto);
}
function fannFollow(id,{temporary=false}={}){if(!ids.includes(id)||!snapshot&&!refreshing)return;clearTimeout(fannManualTimer);fannManualTimer=null;fannManual=id;fannApply(fannManual);if(temporary)fannManualTimer=setTimeout(()=>{fannManualTimer=null;fannManual=null;fannUpdate()},15000)}
function fannRelease(){clearTimeout(fannManualTimer);fannManualTimer=null;fannManual=null;queueMicrotask(fannUpdate)}
function fannMotionChange(){if(fannPaused())fannPauseMotion();else{fannResumeMotion();fannUpdate()}}
// Task questions read fresh facts and carry the screen being viewed.
// The assistant returns source links without changing upstream tasks.
// First-stage portrait presentation reuses the approved 2D Fann artwork.
// These styles and state effects are confined to chat, outside the 3D scene.
style.textContent+=`
.fann-chat{--fann-mint:#9ce6da;--fann-ink:#081820;--fann-gold:#d2ba87;width:min(440px,calc(100vw - 32px));height:min(720px,calc(100dvh - 40px));max-height:calc(100dvh - 32px);border:1px solid #6bada45c;border-radius:22px;background:linear-gradient(155deg,#112c34fa,#07161ffa 58%,#0c2128fc);box-shadow:0 32px 100px #0009,0 0 0 1px #d4eddf08,inset 0 1px #b5f4e317;color:#e7f3ef;isolation:isolate}
.fann-chat:before{content:"";position:absolute;z-index:-1;inset:0;pointer-events:none;background:radial-gradient(ellipse at 0 0,#5fcab51b,transparent 60%),linear-gradient(90deg,transparent 49.8%,#9cc9c903 50%,transparent 50.2%);background-size:auto,36px 36px}
.fann-chat [hidden]{display:none!important}.fann-chat-head{gap:13px;padding:20px 20px 17px;background:transparent;border-bottom:1px solid #89bfaf25;min-width:0}.fann-chat-title{min-width:0}.fann-chat-title strong{font-size:25px;line-height:1.1;letter-spacing:-.025em;font-weight:650}.fann-chat-title small{font-size:11px;letter-spacing:.02em;margin-top:6px;color:#91afa9;white-space:nowrap}.fann-name-line{display:flex;align-items:center;gap:9px}.fann-presence{display:inline-flex;align-items:center;gap:4px;color:#a7c7bd;font-size:9px;white-space:nowrap}.fann-presence i{width:4px;height:4px;border-radius:50%;background:#8dd9bb;box-shadow:0 0 9px #7ce2c455}.fann-presence em{font-style:normal}.fann-chat-actions{display:flex;align-items:center;gap:5px;flex:none;align-self:flex-start}.fann-chat-actions>button{display:grid;place-items:center;min-width:29px;height:30px;padding:4px;border:1px solid transparent;border-radius:7px;color:#9fbbb4;background:transparent;cursor:pointer;transition:background .2s,color .2s,border-color .2s}.fann-chat-actions>button:hover{color:#eafff7;background:#95c8bb14;border-color:#94c6b72b}.fann-chat-actions .fann-model-settings{font-size:10px!important;height:30px;padding:4px 7px!important;border-color:#749e8e45!important;background:#1d3b3566!important;color:#d4ddbf!important}.fann-chat-close{font-size:24px;line-height:1}.fann-chat-expand svg{width:16px;height:16px}
.fann-avatar{position:relative;display:block;flex:none;width:54px;height:62px;border-radius:16px;overflow:hidden;background:radial-gradient(ellipse at 50% 80%,#36525a,#06151d 75%);border:1px solid #8dbcb451;box-shadow:inset 0 0 18px #05101699,0 0 24px #7bd8c310;isolation:isolate}.fann-avatar-photo{position:absolute;inset:-2px;background-image:url('/fann-walk.png');background-repeat:no-repeat;background-size:420% auto;background-position:61% 1%;transform:translate(var(--fann-look-x,0px),var(--fann-look-y,0px)) scale(1.035);transition:transform .5s ease;filter:saturate(.82);animation:fannPortraitBreath 7s ease-in-out infinite}.fann-avatar:before{content:"";position:absolute;z-index:2;inset:0;border-radius:inherit;box-shadow:inset 0 -10px 15px #0b25294d;pointer-events:none;background:repeating-linear-gradient(transparent 0 4px,#9deddf07 4px 5px)}.fann-avatar:after{content:"";position:absolute;z-index:3;left:0;right:0;top:-5%;height:20%;background:linear-gradient(transparent,#9effe14f,transparent);opacity:0;pointer-events:none}.fann-avatar-reticle{position:absolute;z-index:4;inset:5px;width:calc(100% - 10px);height:calc(100% - 10px);fill:none;stroke:#addbd2;stroke-width:1;opacity:.65;pointer-events:none}.fann-avatar-large{width:96px;height:132px;border-radius:12px}.fann-avatar-large .fann-avatar-photo{background-size:480% auto;background-position:61% 1%}
@keyframes fannPortraitBreath{50%{filter:saturate(.9) brightness(1.065)}}@keyframes fannPortraitScan{0%{transform:translateY(0);opacity:0}20%,75%{opacity:1}100%{transform:translateY(580%);opacity:0}}@keyframes fannSignalBeat{0%,100%{transform:scaleY(.35)}50%{transform:scaleY(1)}}
.fann-chat-note{display:flex;align-items:center;gap:8px;padding:9px 20px;border-bottom:0;font-size:10px;color:#8baaa5;letter-spacing:.015em;line-height:1.4}.fann-chat-note-copy{flex:1;min-width:0}.fann-signal{height:13px;display:flex;align-items:center;gap:2px;flex:none;color:#70bdb2}.fann-signal i{width:2px;height:10px;background:currentColor;transform:scaleY(.45);border-radius:1px}.fann-signal i:nth-child(2){height:13px}.fann-signal i:nth-child(3){height:7px}.fann-chat[data-presence=querying] .fann-avatar:after{animation:fannPortraitScan 2.2s ease-in-out infinite}.fann-chat[data-presence=querying] .fann-signal i{animation:fannSignalBeat .9s ease-in-out infinite}.fann-chat[data-presence=querying] .fann-signal i:nth-child(2){animation-delay:-.3s}.fann-chat[data-presence=querying] .fann-signal i:nth-child(3){animation-delay:-.6s}.fann-chat[data-presence=querying] .fann-presence i{background:#dfc18a;box-shadow:0 0 9px #dfc18a77}.fann-chat[data-presence=draft] .fann-presence i{background:#8bbaee}.fann-chat .fann-chat-cancel{float:none!important;color:#e0c495!important;border:1px solid #d0b38045!important;border-radius:5px;padding:2px 7px;font-size:10px;background:#80663a20!important}
.fann-chat-context{margin:0 20px;padding:8px 0 10px;color:#b7c8bb;background:transparent;border-top:1px solid #8bbbab1b;border-bottom:1px solid #8bbbab25;font-size:10px;line-height:1.4;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.fann-chat-messages{padding:18px 20px;gap:14px;scrollbar-width:thin;scrollbar-color:#446e68 transparent}.fann-bubble{max-width:100%;border:1px solid #739f8e25;background:#193a3c7a;border-radius:3px 13px 13px 13px;padding:13px 15px;font-size:13px;line-height:1.8;color:#d9e8e1;box-shadow:0 3px 12px #0000000a}.fann-bubble.user{max-width:87%;align-self:end;border-radius:13px 3px 13px 13px;border-color:#9bbfb82b;background:#294c4a69;color:#eaf4e8}.fann-bubble.is-error{border-color:#c798654f;background:#4e3c282b}
.fann-welcome{display:grid;grid-template-columns:96px minmax(0,1fr);align-items:center;gap:17px;background:linear-gradient(120deg,#1b41432e,#0e262e30);border:1px solid #99cbb51f;border-radius:14px;padding:17px;white-space:normal;max-width:100%;align-self:stretch}.fann-chat-messages>.fann-welcome:only-child{margin-block:auto}.fann-welcome-copy{min-width:0}.fann-welcome-kicker{display:block;color:#9dc6b7;font-size:9px;letter-spacing:.13em;margin-bottom:8px}.fann-welcome h3{font-size:19px;line-height:1.35;font-weight:600;color:#eef5e9;letter-spacing:-.03em;margin:0 0 10px}.fann-welcome p{font-size:11px;color:#9bb9b1;line-height:1.9;margin:0}.fann-welcome-capabilities{display:flex;gap:9px;margin-top:13px;color:#b2cec0;font-size:9px}.fann-welcome-capabilities span{border-bottom:1px solid #86b6a250;padding-bottom:3px}
.fann-chat-suggestions{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:6px;flex-wrap:initial;overflow:visible;scrollbar-width:none;padding:8px 20px 12px}.fann-chat-suggestions button{display:flex;align-items:center;gap:7px;min-width:0;white-space:normal;text-align:left;border:1px solid #7fac9b28;border-radius:7px;background:#16313966;padding:8px 10px;color:#afccc2;font-size:10px;line-height:1.4;transition:background .2s,border-color .2s,color .2s}.fann-chat-suggestions button:hover{background:#21474180;border-color:#8cc6b365;color:#e3f5e7}.fann-chat-suggestions button:active{transform:translateY(1px)}.fann-chat-suggestions svg{width:14px;height:14px;flex:none;opacity:.75}
.fann-chat-form{margin:0 14px 14px;padding:7px;border:1px solid #7daf9f54;border-radius:12px;gap:6px;background:#06171ed4;box-shadow:inset 0 1px 4px #0002;transition:border-color .2s,box-shadow .2s}.fann-chat-form:focus-within{border-color:#95dac3;box-shadow:0 0 0 2px #80ccb316}.fann-chat-form input{padding:9px 8px;background:transparent;border:0;border-radius:5px;font-size:12px;color:#e8f3e9;outline:none;box-shadow:none}.fann-chat-form input::placeholder{color:#6e9390}.fann-chat-form input:focus-visible{outline:0}.fann-chat-form button{flex:none;min-width:59px;min-height:38px;padding:7px 11px;background:#b49a67;color:#112825;border:1px solid #d7c99b;border-radius:8px;font-size:12px;font-weight:650;transition:background .2s,transform .2s}.fann-chat-form button:hover{background:#d1bd8d}.fann-chat-form button:active{transform:translateY(1px)}.fann-chat-form button:disabled{opacity:.5;cursor:default}.fann-chat-unread{margin-inline:20px;border-radius:6px;font-size:11px}.fann-answer-time,.fann-answer-method{font-size:10px!important;color:#83a79b!important}.fann-answer-scope{color:#b4c4ad}.fann-chat .fann-work-link{border-radius:8px;background:#103038;border-color:#6e998440}
.fann-chat[data-expanded=true]{width:min(920px,calc(100vw - 48px));height:min(860px,calc(100dvh - 48px))}.fann-chat[data-expanded=true] .fann-welcome{width:100%;max-width:600px;align-self:center;grid-template-columns:120px minmax(0,1fr);padding:25px;gap:25px}.fann-chat[data-expanded=true] .fann-welcome .fann-avatar{width:120px;height:156px}.fann-chat[data-expanded=true] .fann-welcome h3{font-size:27px}.fann-chat[data-expanded=true] .fann-welcome p{font-size:13px}.fann-chat[data-expanded=true] .fann-chat-suggestions{grid-template-columns:repeat(4,minmax(0,1fr));padding-top:12px}.fann-chat[data-expanded=true] .fann-chat-form{margin-inline:20px;margin-bottom:20px}
@media(max-width:600px){.fann-chat,.fann-chat[data-expanded=true]{width:calc(100vw - 20px);height:min(760px,calc(100dvh - 24px));right:10px;bottom:12px;border-radius:18px}.fann-chat[data-side=left],.fann-chat[data-expanded=true][data-side=left]{left:10px;right:auto}.fann-chat-head{padding:16px;gap:10px}.fann-chat-title strong{font-size:23px}.fann-chat-title small{font-size:10px}.fann-chat-note{padding:8px 16px}.fann-chat-context{margin-inline:16px}.fann-chat-messages,.fann-chat[data-expanded=true] .fann-chat-messages{padding:16px}.fann-chat-suggestions,.fann-chat[data-expanded=true] .fann-chat-suggestions{grid-template-columns:repeat(2,minmax(0,1fr));padding:7px 16px 11px}.fann-chat[data-expanded=true] .fann-welcome{grid-template-columns:88px minmax(0,1fr);gap:15px;padding:16px}.fann-chat[data-expanded=true] .fann-welcome .fann-avatar{width:88px;height:120px}.fann-chat[data-expanded=true] .fann-welcome h3{font-size:20px}.fann-chat[data-expanded=true] .fann-welcome p{font-size:11px}.fann-chat[data-expanded=true] .fann-chat-form{margin-inline:14px;margin-bottom:14px}.fann-presence{font-size:8px}.fann-name-line{gap:6px}}
@media(max-width:370px){.fann-chat-head{padding:13px;gap:8px}.fann-chat-head>.fann-avatar{width:44px;height:54px;border-radius:12px}.fann-chat-title strong{font-size:21px}.fann-chat-title small{font-size:9px}.fann-chat-actions{gap:1px}.fann-welcome{grid-template-columns:78px minmax(0,1fr);padding:12px;gap:12px}.fann-avatar-large{width:78px;height:118px}.fann-welcome h3{font-size:17px}.fann-chat-suggestions button{font-size:9px;padding:8px}}
@media(max-height:500px){.fann-chat,.fann-chat[data-expanded=true]{bottom:10px;height:calc(100dvh - 20px);max-height:calc(100dvh - 20px)}.fann-chat-head{padding:8px 14px}.fann-chat-head>.fann-avatar{width:36px;height:40px;border-radius:10px}.fann-chat-title strong{font-size:20px}.fann-chat-note{padding:4px 14px}.fann-chat-context{padding:5px 0;margin-inline:14px}.fann-chat-suggestions,.fann-chat[data-expanded=true] .fann-chat-suggestions{grid-template-columns:repeat(4,minmax(0,1fr));gap:4px;padding:4px 14px 6px}.fann-chat-suggestions button{font-size:9px;padding:5px}.fann-chat-suggestions svg{display:none}.fann-chat-form,.fann-chat[data-expanded=true] .fann-chat-form{margin:0 12px 10px;padding:4px}.fann-chat-form input{padding:5px 7px}.fann-chat-form button{min-height:31px}.fann-chat-messages,.fann-chat[data-expanded=true] .fann-chat-messages{padding:10px 14px}.fann-welcome,.fann-chat[data-expanded=true] .fann-welcome{grid-template-columns:56px minmax(0,1fr);padding:10px;gap:12px}.fann-welcome .fann-avatar,.fann-chat[data-expanded=true] .fann-welcome .fann-avatar{width:56px;height:65px}.fann-welcome h3,.fann-chat[data-expanded=true] .fann-welcome h3{font-size:17px;margin-bottom:3px}.fann-welcome p{font-size:10px}.fann-welcome-kicker,.fann-welcome-capabilities{display:none}}
@media(prefers-reduced-motion:reduce){.fann-chat .fann-avatar-photo,.fann-chat .fann-avatar:after,.fann-chat .fann-signal i{animation:none!important;transform:none!important}.fann-chat .fann-avatar-photo,.fann-chat button{transition:none!important}}
.app.paused~.fann-chat .fann-avatar-photo,.app.paused~.fann-chat .fann-avatar:after,.app.paused~.fann-chat .fann-signal i,.fann-chat[hidden] .fann-avatar-photo{animation-play-state:paused!important}
`;
const fannChat=el('section','fann-chat');fannChat.hidden=true;fannChat.setAttribute('role','dialog');fannChat.setAttribute('aria-modal','true');fannChat.setAttribute('aria-labelledby','fann-chat-title');
function fannPortraitMarkup(large=false){return '<span class="fann-avatar'+(large?' fann-avatar-large':'')+'" role="img" aria-label="Fann 数字形象"><span class="fann-avatar-photo"></span><svg class="fann-avatar-reticle" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><path d="M2 18V2h16M82 2h16v16M98 82v16H82M18 98H2V82"/></svg></span>'}
fannChat.innerHTML=`<header class="fann-chat-head">${fannPortraitMarkup()}<div class="fann-chat-title"><div class="fann-name-line"><strong id="fann-chat-title">Fann</strong><span class="fann-presence"><i aria-hidden="true"></i><em class="fann-presence-text">待命</em></span></div><small>怎么用好 AI · 数字员工</small></div><div class="fann-chat-actions"><button class="fann-chat-expand" type="button" aria-label="展开 Fann 对话" aria-pressed="false" title="展开阅读"><svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><path d="M7 3H3v4m10-4h4v4M3 13v4h4m10-4v4h-4"/></svg></button><button class="fann-chat-close" type="button" aria-label="关闭 Fann 对话">×</button></div></header><div class="fann-chat-note"><span class="fann-signal" aria-hidden="true"><i></i><i></i><i></i><i></i></span><span class="fann-chat-note-copy">提问时读取最新任务与进度</span><button type="button" class="fann-chat-cancel" hidden aria-label="停止本次问答">停止</button></div><div class="fann-chat-context"></div><div class="fann-chat-messages" aria-live="polite" aria-relevant="additions"></div><button class="fann-chat-unread" type="button" aria-label="查看新回答" hidden>↓ 新回答，点击查看</button><div class="fann-chat-suggestions" aria-label="快捷提问"><button type="button">工作进度总览</button><button type="button">最近有哪些选题？</button><button type="button">有哪些待处理？</button><button type="button">有哪些异常？</button></div><form class="fann-chat-form"><input aria-label="输入工作或进度问题" maxlength="1000" placeholder="问进度、找任务，或继续追问…" autocomplete="off"><button type="submit">发送</button></form>`;
document.body.append(fannChat);
let modelRecovery=null,modelRecoveryTrigger=null,modelRecoveryVersion=0,modelRecoveryController=null;
function openFannModelSettings(event){
 if(globalThis.StudioModelSettings)return globalThis.StudioModelSettings.open(event);
 modelRecoveryTrigger=event?.currentTarget||document.activeElement;
 if(!modelRecovery){
  style.textContent+='.studio-model-recovery{box-sizing:border-box;width:min(560px,calc(100vw - 32px));max-height:calc(100dvh - 32px);overflow:auto;padding:24px;border:1px solid #a7bd9b77;border-radius:14px;background:#0c292e;color:#e7f2e8;font:14px/1.65 system-ui,"Microsoft Yahei",sans-serif}.studio-model-recovery::backdrop{background:#001015b8;backdrop-filter:blur(4px)}.studio-model-recovery header{display:flex;align-items:center;justify-content:space-between;gap:16px}.studio-model-recovery h2{font-size:22px;margin:0}.studio-model-recovery p{color:#b8cfc2}.studio-model-recovery pre{padding:12px;overflow:auto;white-space:pre-wrap;overflow-wrap:anywhere;border:1px solid #87a98b55;border-radius:6px;background:#071e24;font-size:12px}.studio-model-recovery button{border:1px solid #9eaf8777;border-radius:5px;background:#24433c;color:#e7eed6;padding:8px 12px;font:inherit;cursor:pointer}.studio-model-recovery header button{font-size:22px;border:0;background:none}.studio-model-recovery button:disabled{opacity:.5}.studio-model-recovery :focus-visible{outline:2px solid #e0cb8e;outline-offset:2px}.studio-model-recovery-actions{display:flex;flex-wrap:wrap;gap:8px}';
  modelRecovery=el('dialog','studio-model-recovery');modelRecovery.setAttribute('aria-labelledby','studio-model-recovery-title');modelRecovery.innerHTML='<header><h2 id="studio-model-recovery-title">重新启动工作室</h2><button type="button" aria-label="关闭模型启动说明">×</button></header><p>当前服务尚未加载模型设置。请在原工作室启动窗口按 Ctrl+C，再运行下面两行命令，并保持窗口打开。</p><pre tabindex="0"><code></code></pre><div class="studio-model-recovery-actions"><button type="button" data-action="copy">复制启动命令</button><button type="button" data-action="check">重新检查</button></div><p role="status">重启后重新检查，再填写你的 DeepSeek Key。</p>';document.body.append(modelRecovery);
  const port=location.port||'8765',command="$env:STUDIO_PORT='"+port+"'\nnode \"C:\\Users\\赵元章\\Documents\\ChatGPT\\数智化工作室\\digital-studio-prototype\\安全保存并启动.cjs\" start",code=modelRecovery.querySelector('code'),note=modelRecovery.querySelector('[role=status]');code.textContent=command;
  const closeRecovery=()=>{modelRecoveryVersion++;modelRecoveryController?.abort();modelRecovery.close();if(location.hash==='#model-settings'){try{history.replaceState(history.state,'',location.pathname+location.search)}catch{}}modelRecoveryTrigger?.isConnected&&modelRecoveryTrigger.focus({preventScroll:true})};modelRecovery.querySelector('header button').onclick=closeRecovery;
  modelRecovery.querySelector('[data-action=copy]').onclick=async()=>{const version=modelRecoveryVersion;try{await navigator.clipboard.writeText(command);if(version===modelRecoveryVersion&&modelRecovery.open)note.textContent='启动命令已复制。请先在原窗口按 Ctrl+C，再粘贴运行。'}catch{if(version!==modelRecoveryVersion||!modelRecovery.open)return;const range=document.createRange();range.selectNodeContents(code);const selection=getSelection();selection.removeAllRanges();selection.addRange(range);note.textContent='请复制已选中的命令，在原启动窗口停止旧程序后运行。'}};
  modelRecovery.querySelector('[data-action=check]').onclick=async e=>{
   const button=e.currentTarget;if(button.dataset.ready==='true'){location.reload();return}const version=++modelRecoveryVersion;modelRecoveryController?.abort();const controller=new AbortController();modelRecoveryController=controller;button.disabled=true;note.textContent='正在检查后台与设置页面…';const timer=setTimeout(()=>controller.abort(),6000);
   try{const response=await fetch('/api/studio/assistant/provider',{cache:'no-store',signal:controller.signal}),value=await response.json();if(!response.ok||value.transport!=='byok'||value.replit_ai_enabled!==false)throw Error('not_ready');const asset=await fetch('/studio-model-settings.js',{cache:'no-store',signal:controller.signal});if(!asset.ok)throw Error('not_ready');if(version!==modelRecoveryVersion||!modelRecovery.open)return;note.textContent='新版后台已就绪。刷新页面后可填写模型配置；尚未测试模型连接。';button.dataset.ready='true';button.textContent='刷新页面'}catch{if(version===modelRecoveryVersion&&modelRecovery.open)note.textContent='后台尚未就绪，请完成上方重启步骤后再检查。'}finally{clearTimeout(timer);if(version===modelRecoveryVersion)button.disabled=false}
  };
  document.addEventListener('keydown',e=>{if(!modelRecovery.open)return;if(e.key==='Escape'){e.preventDefault();e.stopImmediatePropagation();closeRecovery()}else if(e.key==='Tab')e.stopImmediatePropagation()},true);
 }
 if(!modelRecovery.open){modelRecoveryVersion++;modelRecoveryController?.abort();const check=modelRecovery.querySelector('[data-action=check]');check.disabled=false;delete check.dataset.ready;check.textContent='重新检查';modelRecovery.querySelector('[role=status]').textContent='重启后重新检查，再填写你的 DeepSeek Key。';modelRecovery.showModal()}
}
const modelSettings=el('button','fann-model-settings','模型');modelSettings.type='button';modelSettings.setAttribute('aria-label','配置 Fann 大模型');modelSettings.title='DeepSeek · BYOK 设置';modelSettings.onclick=openFannModelSettings;fannChat.querySelector('.fann-chat-expand').before(modelSettings);
const fannMessages=fannChat.querySelector('.fann-chat-messages'),fannInput=fannChat.querySelector('input');let fannChatTrigger=null,fannPendingQuestion=null,fannHistory=[],fannTopicBrowse=null,fannWorkBrowse=null,fannTopicVersion=0;
const fannUnreadButton=fannChat.querySelector('.fann-chat-unread');let fannUnreadAnswer=null,fannReadingScroll=false,fannSavedReading=null;
function fannReadingPosition(){const pane=fannMessages.getBoundingClientRect(),visible=[...fannMessages.querySelectorAll('.fann-bubble,.fann-result-entry')].map(node=>({node,top:node.getBoundingClientRect().top,bottom:node.getBoundingClientRect().bottom})).filter(r=>r.bottom>pane.top&&r.top<pane.bottom).sort((a,b)=>Math.abs(a.top-pane.top)-Math.abs(b.top-pane.top));return {node:visible[0]?.node,offset:visible[0]?visible[0].top-pane.top:0,scroll:fannMessages.scrollTop}}
function fannRestoreReading(position){fannReadingScroll=true;if(position.node?.isConnected)fannMessages.scrollTop+=position.node.getBoundingClientRect().top-fannMessages.getBoundingClientRect().top-position.offset;else fannMessages.scrollTop=position.scroll;queueMicrotask(()=>{fannReadingScroll=false})}
function fannRevealAnswer(bubble){fannUnreadAnswer=null;fannUnreadButton.hidden=true;fannReadingScroll=true;fannMessages.scrollTop+=bubble.getBoundingClientRect().top-fannMessages.getBoundingClientRect().top-18;queueMicrotask(()=>{fannReadingScroll=false})}
function fannFinishReading(pending,position){if(!fannChatOpen){fannUnreadAnswer=pending.bubble;fannUnreadButton.hidden=false;return}if(pending.follow!==false){fannRevealAnswer(pending.bubble);return}fannUnreadAnswer=pending.bubble;fannUnreadButton.hidden=false;fannRestoreReading(position)}
fannUnreadButton.onclick=()=>{if(fannUnreadAnswer?.isConnected)fannRevealAnswer(fannUnreadAnswer)};
fannMessages.addEventListener('scroll',()=>{if(fannReadingScroll||!fannChatOpen)return;if(fannPendingQuestion&&!fannPendingQuestion.rendering)fannPendingQuestion.follow=fannMessages.scrollHeight-fannMessages.clientHeight-fannMessages.scrollTop<48;if(fannUnreadAnswer){const pane=fannMessages.getBoundingClientRect(),rect=fannUnreadAnswer.getBoundingClientRect();if(rect.top>=pane.top-1&&rect.top<pane.bottom-20){fannUnreadAnswer=null;fannUnreadButton.hidden=true}}},{passive:true});
fannChat.querySelector('.fann-chat-expand').onclick=e=>{const reading=fannReadingPosition(),expanded=fannChat.dataset.expanded!=='true';fannChat.dataset.expanded=String(expanded);e.currentTarget.setAttribute('aria-pressed',String(expanded));e.currentTarget.setAttribute('aria-label',expanded?'收起 Fann 对话':'展开 Fann 对话');e.currentTarget.title=expanded?'收起阅读':'展开阅读';fannRestoreReading(reading)};
function fannViewContext(){
 const open=board.classList.contains('open'),screen=open?focusStage:null,detail=open&&((view==='detail'&&selectedId)||(focusStage==='analysis'&&analysisPickerId!==null)),id=detail?(analysisPickerId||selectedId):null;
 if(screen||detail){
  const stageId=screen||stage,kind=stageId==='topics'?'topic:':'work:',stamp=stageId==='topics'?snapshot?.topics_observed_at:stageId==='production'?snapshot?.production_observed_at:FeedState.get(snapshot,'pipeline').observed_at;
  return {surface:detail?'detail':'focus',stage:stageId,scope:stageId==='production'&&!detail?productionBrowseScope():'all',status_filter:!detail&&WorkflowFilters?.has(stageId,focusStatusFilter)?focusStatusFilter:'all',query:detail?'':focusQuery.slice(0,200),observed_at:stamp||null,selected_key:id?kind+id:focusLocatedKey,...(!detail&&focusChangeSelection?{selected_keys:focusChangeSelection.keys.slice(0,10000),selection_truncated:focusChangeSelection.keys.length>10000,...(['related','batch'].includes(focusChangeSelection.kind)?{selection_kind:focusChangeSelection.kind}:{}),...(focusChangeSelection.traceOrigin?{trace_origin:focusChangeSelection.traceOrigin}:{})}:{}),displayed_keys:id?[kind+id]:[...board.querySelectorAll('.focus-grid .picture-item[data-work-id]')].slice(0,64).map(card=>kind+card.dataset.workId)};
 }
 return {surface:open?'workspace':'panorama',stage:null,scope:'all',query:'',observed_at:snapshot?.observed_at||null,displayed_keys:[]};
}
function fannViewLabel(context){
 if(!context.stage)return context.surface==='workspace'?'怎么用好 AI · 工作区全景':'工作室全景 · 怎么用好 AI 数据';
 return names[ids.indexOf(context.stage)]+(context.surface==='detail'?' · 工作详情':context.stage==='production'?' · '+({current:'当前制作',completed:'完成记录',all:'全部记录'})[context.scope]:' · 工作屏')+(context.status_filter&&context.status_filter!=='all'&&WorkflowFilters?' · '+WorkflowFilters.label(context.stage,context.status_filter):'')+(context.selected_key&&context.surface==='focus'?' · 已定位作品':'')+(context.selection_kind==='batch'||context.selected_keys?.length||context.trace_origin?(context.selection_kind==='batch'?' · 本批作品':context.selection_kind==='related'?' · 关联作品':' · 读取变化中的作品')+(context.selection_truncated?'（部分）':''):'')+(context.query?' · 搜索「'+context.query+'」':'');
}
function updateFannViewLabel(){if(fannChatOpen)fannChat.querySelector('.fann-chat-context').textContent='当前查看：'+fannViewLabel(fannViewContext())}
function fannSay(message,from='assistant'){fannUnreadAnswer=null;fannUnreadButton.hidden=true;const bubble=el('div','fann-bubble'+(from==='user'?' user':''),message);fannMessages.append(bubble);fannMessages.scrollTop=fannMessages.scrollHeight;return bubble}
function fannWelcome(){const bubble=fannSay('');bubble.classList.add('fann-welcome');bubble.innerHTML=fannPortraitMarkup(true)+'<div class="fann-welcome-copy"><span class="fann-welcome-kicker">你的数字工作室搭档</span><h3>你好，我是 Fann。</h3><p>查任务进展，<br>找出需要你处理的环节。</p><div class="fann-welcome-capabilities"><span>查进度</span><span>找任务</span><span>定位问题</span></div></div>';return bubble}
function fannPresence(busy){const state=busy?'querying':fannInput.value.trim()?'draft':'idle';fannChat.dataset.presence=state;fannChat.querySelector('.fann-presence-text').textContent=busy?'查询中':state==='draft'?'输入中':'待命';fannChat.querySelector('.fann-chat-note-copy').textContent=busy?'正在读取最新进度，整理回答…':'提问时读取最新任务与进度'}
fannInput.addEventListener('input',()=>{if(!fannPendingQuestion)fannPresence(false)});
fannChat.querySelectorAll('.fann-chat-suggestions button').forEach((button,i)=>{const icon=statusFilterGlyph(['all','unlinked','owner','blocked'][i]);icon.setAttribute('aria-hidden','true');button.prepend(icon)});
let fannPortraitFrame=0,fannPortraitPointer=null;const fannPortraitReduced=matchMedia('(prefers-reduced-motion: reduce)');
fannChat.addEventListener('pointermove',e=>{if(fannPortraitReduced.matches||fannChat.hidden)return;fannPortraitPointer={x:e.clientX,y:e.clientY};if(fannPortraitFrame)return;fannPortraitFrame=requestAnimationFrame(()=>{fannPortraitFrame=0;const rect=fannChat.getBoundingClientRect(),p=fannPortraitPointer;if(!p||!rect.width||!rect.height)return;fannChat.style.setProperty('--fann-look-x',((p.x-rect.left)/rect.width*4-2).toFixed(2)+'px');fannChat.style.setProperty('--fann-look-y',((p.y-rect.top)/rect.height*2.4-1.2).toFixed(2)+'px')})});
fannChat.addEventListener('pointerleave',()=>{cancelAnimationFrame(fannPortraitFrame);fannPortraitFrame=0;fannPortraitPointer=null;fannChat.style.setProperty('--fann-look-x','0px');fannChat.style.setProperty('--fann-look-y','0px')});
function fannReply(query){return typeof StudioAssistant==='undefined'?{text:'查询模块尚未加载，请刷新页面后再试。',links:[]}:StudioAssistant.answer(snapshot,query,{mode:mode.value})}
function fannCancelPending(){const pending=fannPendingQuestion;if(!pending)return;fannPendingQuestion=null;pending.controller?.abort();pending.bubble.textContent='已停止本次查询。';fannBusy(false);fannSettleRead(pending);if(fannChatOpen)fannInput.focus()}
fannChat.querySelector('.fann-chat-cancel').onclick=fannCancelPending;
function fannBusy(busy){fannChat.querySelector('.fann-chat-cancel').hidden=!busy;for(const button of fannChat.querySelectorAll('.fann-chat-suggestions button,.fann-chat-form button,.fann-retry,.fann-locate'))button.disabled=busy||(button.dataset.mode&&button.dataset.mode!==mode.value)||(button.dataset.topicVersion!==undefined&&button.dataset.topicVersion!==String(fannTopicVersion));fannChat.querySelector('form').setAttribute('aria-busy',String(busy));fannChat.querySelector('.fann-chat-form button').textContent=busy?'查询中':'发送';fannPresence(busy)}
function fannCardHeading(item,hasLink){
 const heading=el('span','fann-card-heading');let coverWork=item,cover=coverUrl(item);
 if(!cover&&item.key==='topic:'+item.id&&FeedState.get(snapshot,'topics').known){const topic=snapshot.topics.find(t=>t.id===item.id);if(topic){coverWork=displayCoverWork(topic,'topics');cover=coverUrl(coverWork)}}
 if(cover&&cover.includes('/cover_4x3/')){
  const frame=el('span','fann-cover-frame'),img=el('img');img.alt='';img.loading='lazy';img.decoding='async';img.referrerPolicy='no-referrer';img.onerror=()=>frame.remove();img.src=cover;frame.append(img);
  if(coverWork.id!==item.id){frame.dataset.coverOrigin='linked_video';frame.title='关联视频封面';frame.append(el('span','fann-cover-origin','关联视频'))}
  heading.append(frame);
 }
 heading.append(el('strong','',item.title+(hasLink?' ↗':'')));return heading;
}
function fannLocateActions(item){
 if(mode.value!=='live'||!item.key||!Array.isArray(item.stages))return null;
 const match=item.key.match(/^(topic|work):([A-Za-z0-9_-]{1,160})$/);if(!match||match[2]!==item.id)return null;
 const stages=[...new Set(item.stages)].filter(id=>ids.includes(id)&&(id==='topics')===(match[1]==='topic'));if(!stages.length)return null;
 const actions=el('div','fann-local-actions');actions.setAttribute('aria-label',item.title+'，在工作室查看');
 for(const id of stages){const button=el('button','fann-locate','在'+({topics:'选题',production:'制作',archive:'归仓',publish:'发布',analysis:'分析'})[id]+'屏查看');button.type='button';button.dataset.mode=mode.value;button.dataset.stage=id;button.setAttribute('aria-label',button.textContent+'：'+item.title);button.onclick=()=>{if(button.dataset.mode===mode.value)fannLocateWork(item.key,id)};actions.append(button)}
 return actions;
}
function fannLocateWork(key,id){
 const wasOpen=board.classList.contains('open'),previous=wasOpen&&focusStage&&focusLocatedKey?focusLocateReturn:wasOpen&&focusStage?{stage:focusStage,scope:focusProductionScope,status:focusStatusFilter,query:focusQuery,limit:focusLimit,changeSelection:focusChangeSelection}:null;
 closeFannChat();if(!wasOpen)open(id);
 openFocus(id,{locatedKey:key,refresh:wasOpen,returnTo:previous});
}
function fannRenderAnswer(bubble,answer,{scroll=true}={}){
 if(['matches','conversation'].includes(answer.kind)&&Array.isArray(answer.cards)&&answer.cards.length){
  const start=answer.kind==='conversation'?-1:answer.text.indexOf('\n《');bubble.textContent=start<0?answer.text:answer.text.slice(0,start);const cards=el('div','fann-work-links');
  for(const [index,item] of answer.cards.entries()){const destinations=[];for(const link of answer.links||[]){if(item.key&&link.row_key&&item.key!==link.row_key||link.work_id!==item.id&&link.related_work_id!==item.id)continue;let url;try{url=new URL(link.url)}catch{continue}if(url.origin==='https://topicv.replit.app'&&!url.username&&!url.password)destinations.push({url:url.href,label:link.label||'打开对应工作'})}
   const card=el(destinations.length===1?'a':'div','fann-work-link fann-match-card');if(destinations.length===1){card.href=destinations[0].url;card.target='_blank';card.rel='noopener noreferrer';card.setAttribute('aria-label',item.title+'，'+destinations[0].label)}
   card.append(fannCardHeading(answer.topic_page||answer.work_page?{...item,title:(index+1)+'. '+item.title}:item,destinations.length===1));
   if(destinations.length>1){const list=el('span','fann-card-destinations');for(const d of destinations){const a=el('a','',d.label+' ↗');a.href=d.url;a.target='_blank';a.rel='noopener noreferrer';list.append(a)}card.append(list)}
   card.append(el('small','',item.detail.replaceAll(' · ','\n')));const actions=fannLocateActions(item);if(actions){const entry=el('div','fann-result-entry');entry.append(card,actions);cards.append(entry)}else cards.append(card);
  }
  if(cards.children.length)bubble.append(cards);if(scroll)fannRevealAnswer(bubble);return;
 }
 if(answer.kind==='current_production'&&Array.isArray(answer.cards)&&answer.cards.length){
  const start=answer.text.indexOf('\n《');bubble.textContent=start<0?answer.text:answer.text.slice(0,start);const cards=el('div','fann-work-links');
  for(const item of answer.cards){const link=(answer.links||[]).find(x=>x.stage==='production'&&x.work_id===item.id);let url;try{url=link?new URL(link.url):null}catch{url=null}
   const validUrl=url&&url.origin==='https://topicv.replit.app'&&!url.username&&!url.password;
   const card=el(validUrl?'a':'div','fann-work-link fann-production-card');if(validUrl){card.href=url.href;card.target='_blank';card.rel='noopener noreferrer';card.setAttribute('aria-label',item.title+'，打开制作任务')}
   card.append(fannCardHeading(item,validUrl),el('small','',item.detail.replaceAll(' · ','\n')));cards.append(card);
  }
  if(cards.children.length)bubble.append(cards);if(scroll)fannRevealAnswer(bubble);return;
 }
 if(answer.kind==='recent_topics'&&Array.isArray(answer.rows)&&answer.rows.length){
  const start=answer.text.indexOf('\n《');bubble.textContent=start<0?answer.text:answer.text.slice(0,start);
  const cards=el('div','fann-work-links');
  for(const row of answer.rows){const fact=row.facts?.topics;if(!fact)continue;const link=(fact.links||[]).find(x=>x.stage==='topics'&&x.work_id===row.id);let url;try{url=link?new URL(link.url):null}catch{url=null}
   const validUrl=url&&url.origin==='https://topicv.replit.app'&&!url.username&&!url.password;
   const card=el(validUrl?'a':'div','fann-work-link');if(validUrl){card.href=url.href;card.target='_blank';card.rel='noopener noreferrer';card.setAttribute('aria-label',row.title+'，打开选题原页')}
   card.append(fannCardHeading(row,validUrl),el('small','',`采集 ${time(fact.collected_at)} · 原文发布 ${time(fact.published_at)}`));cards.append(card);
  }
  if(cards.children.length)bubble.append(cards);if(scroll)fannRevealAnswer(bubble);return;
 }
 bubble.textContent=answer.text;const links=el('div','fann-work-links');
 for(const link of (answer.links||[]).slice(0,8)){let url;try{url=new URL(link.url)}catch{continue}if(url.origin!=='https://topicv.replit.app'||url.username||url.password)continue;const a=el('a','fann-work-link',(link.label||'打开对应工作')+' · '+link.title+' ↗');a.href=url.href;a.target='_blank';a.rel='noopener noreferrer';links.append(a)}
 if(links.children.length)bubble.append(links);if(scroll)fannRevealAnswer(bubble);
}
function fannTopicActions(bubble,answer,pending){
 if(!answer.topic_page)return;
 fannTopicBrowse=answer.topic_browse||null;fannWorkBrowse=null;fannTopicVersion++;
 if(answer.topic_page.available){
  const browse=el('button','fann-retry fann-locate fann-topic-browse','在选题屏查看全部匹配');browse.type='button';browse.dataset.mode=pending.mode;
  const query=typeof answer.topic_page.query==='string'?answer.topic_page.query.slice(0,200):'',status=WorkflowFilters?.has('topics',answer.topic_page.status_filter)?answer.topic_page.status_filter:'all';
  browse.onclick=()=>{if(mode.value!==pending.mode)return;const wasOpen=board.classList.contains('open');closeFannChat();if(!wasOpen)open('topics',{refresh:false});openFocus('topics',{query,statusFilter:status})};const cards=bubble.querySelector('.fann-work-links');if(cards)bubble.insertBefore(browse,cards);else bubble.append(browse);
 }
 const next=answer.topic_page.has_more===true,retry=answer.topic_page.available===false;
 if(!next&&!retry)return;
 const button=el('button','fann-retry fann-topic-next',next?'继续看下一批选题':'重试这批选题');button.type='button';button.dataset.mode=pending.mode;button.dataset.topicVersion=String(fannTopicVersion);
 const cursor=fannTopicBrowse;button.onclick=()=>{if(button.dataset.topicVersion!==String(fannTopicVersion)||mode.value!==pending.mode)return;fannSubmit(next?'下一批选题':pending.question,{retryContext:{screen:pending.screen,history:fannHistory.slice(-8),topic_browse:cursor,work_browse:null},keepDraft:true})};bubble.append(button);
}
function fannReconcileBrowse(answer,question){
 if(answer.topic_page||answer.work_page||answer.query_context||!fannTopicBrowse&&!fannWorkBrowse)return;
 const single=/第\s*[0-9一二三四五六七八九十]+\s*[条个项部]|这条|那条|这部|这批|上一批|刚才列表|上一轮/.test(question)||(answer.refs||[]).some(r=>typeof r.title==='string'&&r.title.length>=4&&question.includes(r.title));
 if(!single){fannTopicBrowse=null;fannWorkBrowse=null;fannTopicVersion++}
}
function fannWorkActions(bubble,answer,pending){
 const page=answer.work_page;if(!page||!['production','archive','publish','analysis'].includes(page.stage))return;
 fannWorkBrowse=answer.work_browse||null;fannTopicBrowse=null;fannTopicVersion++;
 const stageId=page.stage,label=({production:'制作',archive:'入仓',publish:'发布',analysis:'采样'})[stageId];
 if(page.available){
  const browse=el('button','fann-retry fann-locate fann-work-browse','在'+label+'屏查看全部匹配');browse.type='button';browse.dataset.mode=pending.mode;
  const query=typeof page.query==='string'?page.query.slice(0,200):'',status=WorkflowFilters?.has(stageId,page.status_filter)?page.status_filter:'all',scope=['current','completed','all'].includes(page.scope)?page.scope:'all';
  browse.onclick=()=>{if(mode.value!==pending.mode)return;const wasOpen=board.classList.contains('open');closeFannChat();if(!wasOpen)open(stageId,{refresh:false});openFocus(stageId,{query,statusFilter:status,productionScope:scope})};const cards=bubble.querySelector('.fann-work-links');if(cards)bubble.insertBefore(browse,cards);else bubble.append(browse);
 }
 const next=page.has_more===true,retry=page.available===false;if(!next&&!retry)return;
 const button=el('button','fann-retry fann-work-next',next?'继续看下一批'+label+'记录':'重试这批'+label+'记录');button.type='button';button.dataset.mode=pending.mode;button.dataset.topicVersion=String(fannTopicVersion);
 const cursor=fannWorkBrowse;button.onclick=()=>{if(button.dataset.topicVersion!==String(fannTopicVersion)||mode.value!==pending.mode)return;fannSubmit(next?'下一批'+label+'作品':pending.question,{retryContext:{screen:pending.screen,history:fannHistory.slice(-8),topic_browse:null,work_browse:cursor},keepDraft:true})};bubble.append(button);
}
function fannBatchActions(bubble,answer,pending){
 let group=answer.query_context;
 if(!group){const page=answer.work_page||answer.topic_page,cursor=answer.work_browse||answer.topic_browse,stageId=answer.work_page?.stage||(answer.topic_page?'topics':null);if(page?.available&&page.shown>0&&cursor?.batch_keys?.length===page.shown)group={kind:'batch',stage:stageId,identity_known:true,selected_count:page.shown,ordered_records:cursor.batch_keys.map(key=>({key})),stages:{[stageId]:{}}}}
 if(group?.kind!=='batch'||!group.identity_known||group.identities_truncated||!Number.isInteger(group.selected_count)||group.selected_count<1||group.selected_count>20||!Array.isArray(group.ordered_records)||group.ordered_records.length!==group.selected_count)return;
 const keys=group.ordered_records.map(r=>r.key),topic=group.stage==='topics',pattern=topic?/^topic:[A-Za-z0-9_-]{1,160}$/:/^work:[A-Za-z0-9_-]{1,160}$/;
 if(new Set(keys).size!==keys.length||keys.some(k=>typeof k!=='string'||!pattern.test(k)))return;
 const allowed=ids.filter(id=>Boolean(group.stages?.[id])&&(id==='topics')===topic),q=pending.question.replace(/[“"「《][^”"」》]*[”"」》]/g,''),patterns={topics:/选题|话题/,production:/制作|生产/,archive:/入仓|归仓|仓库/,publish:/发布/,analysis:/采样|分析|复盘/},mentioned=allowed.filter(id=>patterns[id].test(q)),targets=mentioned.length?mentioned:allowed.includes(group.stage)?[group.stage]:[];
 if(!targets.length)return;
 const actions=el('div','fann-batch-actions');actions.setAttribute('aria-label','在图形屏查看本批任务');
 for(const stageId of targets){const label=({topics:'选题',production:'制作',archive:'入仓',publish:'发布',analysis:'分析'})[stageId],button=el('button','fann-retry fann-batch-browse','在'+label+'屏查看这一批');button.type='button';button.dataset.stage=stageId;button.dataset.mode=pending.mode;button.dataset.batchSize=String(keys.length);button.title='重新读取这'+keys.length+'条任务在'+label+'环节的当前状态';
  button.onclick=()=>{if(mode.value!==pending.mode)return;const wasOpen=board.classList.contains('open'),previous=wasOpen&&focusStage?(focusLocatedKey&&focusLocateReturn?focusLocateReturn:{stage:focusStage,scope:focusProductionScope,status:focusStatusFilter,query:focusQuery,limit:focusLimit,changeSelection:focusChangeSelection,scrollTop:board.querySelector('.focus-screen')?.scrollTop||0}):null;closeFannChat();if(!wasOpen)open(stageId,{refresh:false});openFocus(stageId,{changeSelection:{kind:'batch',keys:keys.slice()},returnTo:previous})};actions.append(button);
 }
 const all=bubble.querySelector('.fann-work-browse,.fann-topic-browse'),cards=bubble.querySelector('.fann-work-links');if(all){all.before(actions);actions.prepend(all)}else if(cards)bubble.insertBefore(actions,cards);else bubble.append(actions);
}
function fannFinishPending(failed=false){if(!fannPendingQuestion||fannPendingQuestion.transport==='model')return;const pending=fannPendingQuestion;fannPendingQuestion=null;fannBusy(false);fannRenderAnswer(pending.bubble,failed?{text:'本次未能取得最新数据，暂时无法回答。请稍后再问。',links:[]}:fannReply(pending.question));if(fannChatOpen)fannInput.focus()}
function fannTakeRead(){
 if(!controller&&!freshPending&&!retryTimer)return false;
 // The question starts a later full source read, so the older screen request
 // and its queued retry are superseded without treating cancellation as failure.
 generation++;resumeRead=null;restoredNavigation=null;freshPending=false;retryCount=0;
 if(retryTimer){clearTimeout(retryTimer);retryTimer=null}controller?.abort();return true;
}
function fannSettleRead(pending){
 if(!pending.readHandoff||pending.run!==generation||freshPending||controller&&!controller.signal.aborted)return;
 refreshing=false;
 if(snapshot&&!syncFailure){summary.textContent=readSummary();setBadge(['pipeline','topics','production'].some(k=>Object.hasOwn(snapshot,k+'_status')&&!FeedState.get(snapshot,k).known)?'真实只读 · 部分数据可用':'真实只读 · 已读取')}
 paintSyncState();
}
async function fannSubmit(question,{retryContext=null,keepDraft=false}={}){
 const q=question.trim().slice(0,1000);if(!q||fannPendingQuestion)return;fannSay(q,'user');if(!keepDraft)fannInput.value='';const bubble=fannSay('正在读取本次查询的最新进度，并整理回答…');
 if(mode.value!=='live'){fannRenderAnswer(bubble,fannReply(q));fannInput.focus();return}
 const screen=retryContext?.screen||fannViewContext(),history=retryContext?.history||fannHistory.slice(-8),topicBrowse=retryContext&&Object.hasOwn(retryContext,'topic_browse')?retryContext.topic_browse:fannTopicBrowse,workBrowse=retryContext&&Object.hasOwn(retryContext,'work_browse')?retryContext.work_browse:fannWorkBrowse;updateFannViewLabel();
 const needsSource=typeof StudioAssistant==='undefined'||!StudioAssistant.isSmallTalk(q),readHandoff=needsSource&&fannTakeRead();
 const ctrl=new AbortController(),pending={question:q,bubble,transport:'model',controller:ctrl,run:generation,serial:++sourceReadSerial,screen,history,topicBrowse,workBrowse,mode:mode.value,follow:true,rendering:false,needsSource,readHandoff};fannPendingQuestion=pending;fannBusy(true);
 const started=performance.now(),progressTimer=setInterval(()=>{if(fannPendingQuestion===pending&&performance.now()-started>=6000)bubble.textContent='正在读取本次查询的最新进度，并整理回答…\n已等待 '+Math.floor((performance.now()-started)/1000)+' 秒，可点击“停止”。'},1000);
 const timeout=setTimeout(()=>ctrl.abort(),75000);
 try{
  const backend=await fetch('/api/studio/assistant/provider',{method:'GET',cache:'no-store',signal:ctrl.signal});let modelBackend;try{modelBackend=await backend.json()}catch{}if(!backend.ok||modelBackend?.transport!=='byok'||modelBackend.replit_ai_enabled!==false)throw Object.assign(Error('byok backend required'),{code:'byok_backend_not_loaded'});
  const response=await fetch('/api/studio/assistant',{method:'POST',credentials:'same-origin',cache:'no-store',headers:{'Content-Type':'application/json',Accept:'application/json'},body:JSON.stringify({question:q,history,stage:screen.stage,screen,topic_browse:topicBrowse,work_browse:workBrowse,...(document.documentElement.dataset.candidate==='daza-g'?{displayed_read:true}:{})}),signal:ctrl.signal});
  const answer=await response.json();if(fannPendingQuestion!==pending)return;
  if(answer.studio_snapshot&&pending.run===generation&&pending.serial>=committedReadSerial)adoptSnapshot(answer.studio_snapshot,pending.serial);
  if(!response.ok){const error=new Error('query');error.code=answer.code;error.freshSnapshot=Boolean(answer.studio_snapshot)&&answer.view_context?.available!==false;throw error}
  if(answer.version!==1||typeof answer.text!=='string'||!answer.text.trim())throw Error('answer');
  const reading=fannReadingPosition();pending.rendering=true;fannRenderAnswer(bubble,answer,{scroll:false});
  const refs=Array.isArray(answer.refs)?answer.refs.slice(0,20).map(r=>({key:r.key,id:r.id,title:typeof r.title==='string'?r.title.slice(0,120):'',stage:r.stage})):[];fannHistory.push({role:'user',content:q},{role:'assistant',content:answer.text.slice(0,1600),refs});fannHistory=fannHistory.slice(-8);
  fannReconcileBrowse(answer,q);fannTopicActions(bubble,answer,pending);fannWorkActions(bubble,answer,pending);fannBatchActions(bubble,answer,pending);
  if(answer.query_context?.label){const scope=el('small','fann-answer-scope','本次提问范围：'+answer.query_context.label);bubble.append(scope)}
  if(answer.view_context?.label){const scope=el('small','fann-answer-scope','提问时查看：'+answer.view_context.label);bubble.append(scope)}
  if(answer.feed_times){const listing=answer.work_page||answer.topic_page,stamp=answer.answer_origin==='source_statistics'?(answer.statistics?.available?answer.statistics.source_observed_at:null):listing?(listing.available?listing.source_observed_at:null):answer.view_context?.selection_kind==='batch'?(answer.view_context.available?answer.view_context.source_observed_at:null):answer.view_context?.source_observed_at||answer.feed_times.production||answer.feed_times.pipeline||answer.feed_times.topics;if(stamp){const note=el('small','fann-answer-time','本次查询：'+time(stamp));note.style.cssText='display:block;margin-top:10px;color:#a4c0b7;font-size:10px';bubble.append(note)}}
  if(answer.answer_origin==='source_statistics'&&answer.model_invoked===false){const note=el('small','fann-answer-method','任务数据直接统计 · 本次未调用模型');note.style.cssText='display:block;margin-top:8px;color:#a4c0b7;font-size:10px';bubble.append(note)}
  if(answer.model_info){const info=answer.model_info,usage=answer.model_usage;const note=el('small','fann-answer-time','BYOK · '+(info.configured_model||info.model||info.provider)+(Number.isSafeInteger(usage?.total_tokens)?' · 本次 '+usage.total_tokens+' tokens':''));bubble.append(note)}
  fannFinishReading(pending,reading);
 }catch(error){
  if(fannPendingQuestion!==pending)return;
  const reading=fannReadingPosition();pending.rendering=true;
  if(['source_unavailable','source_timeout'].includes(error.code)&&pending.run===generation&&pending.serial>=committedReadSerial){committedReadSerial=pending.serial;refreshing=Boolean(controller&&activeReadSerial>committedReadSerial);syncFailure='无法读取最新数据';clearSnapshot('真实只读 · 本次查询未能读取最新数据');}
  const transport=error.freshSnapshot?'最新进度已读取，回答服务暂时未能连通。可以重新查询。':'问答暂时未能连通，可以重新查询。';
  bubble.textContent=['source_unavailable','source_timeout'].includes(error.code)?'本次未能取得最新数据，暂时无法回答。可以重新查询。':error.code==='invalid_reference'?'这次回答未能准确对应到当前任务，可以重新查询。':error.code==='model_timeout'?(error.freshSnapshot?'最新进度已读取，Fann 这次整理回答用时较长。可以重新查询。':'Fann 这次回答用时较长，可以重新查询。'):error.code==='byok_invalid_response'?'模型没有返回完整可用的回答。可以重新查询，或把问题问得更具体。':error.name==='AbortError'?'这次查询用时较长，可以重新查询。':error.code==='byok_network'||error.code==='model_unavailable'||!error.code?.startsWith('byok_')?transport:error.code==='byok_backend_not_loaded'?'尚未加载 BYOK 新版后台，本次没有发送模型问题。请先启动新版工作室，再刷新页面。':globalThis.StudioModelSettings?.errorMessage(error.code)||'BYOK 模型尚不可用，请检查模型设置。';
  if(['byok_backend_not_loaded','byok_not_configured','byok_auth_invalid','byok_invalid_endpoint','byok_invalid_model','byok_invalid_key','byok_key_unavailable','byok_config_unavailable','byok_model_not_found'].includes(error.code)){const setup=el('button','fann-retry fann-model-open','配置自己的大模型');setup.type='button';setup.onclick=openFannModelSettings;bubble.append(setup)}
  const scope=el('small','fann-answer-scope','提问时查看：'+fannViewLabel(pending.screen));bubble.append(scope);
  const retry=el('button','fann-retry','重新查询这次问题');retry.type='button';retry.dataset.mode=pending.mode;retry.disabled=true;retry.onclick=()=>{if(mode.value!==pending.mode)return;fannSubmit(pending.question,{retryContext:{screen:pending.screen,history:pending.history,topic_browse:pending.topicBrowse,work_browse:pending.workBrowse},keepDraft:true})};bubble.append(retry);fannFinishReading(pending,reading);
 }finally{clearTimeout(timeout);clearInterval(progressTimer);if(fannPendingQuestion===pending){fannPendingQuestion=null;fannBusy(false);fannSettleRead(pending);if(fannChatOpen&&pending.follow!==false)fannInput.focus({preventScroll:true})}}
}
function positionFannChat(){if(board.classList.contains('open')&&(focusStage||view==='detail')){fannChat.dataset.side='right';return}const actor=board.classList.contains('open')?fannRoom:fannMini;const rect=actor.getBoundingClientRect();fannChat.dataset.side=rect.left+rect.width/2>innerWidth/2?'left':'right'}
function openFannChat(e){e?.preventDefault();e?.stopPropagation();if(fannChatOpen)return;fannChatTrigger=e?.currentTarget||document.activeElement;fannChatOpen=true;fannPauseMotion();fannRoom.dataset.conversation='open';fannMini.dataset.conversation='open';positionFannChat();updateFannViewLabel();fannChat.hidden=false;if(!fannMessages.childElementCount)fannWelcome();if(fannSavedReading){fannRestoreReading(fannSavedReading);fannSavedReading=null}fannInput.focus({preventScroll:true})}
window.addEventListener('resize',()=>{if(fannChatOpen)positionFannChat()});
function closeFannChat(){if(!fannChatOpen)return;fannSavedReading=fannReadingPosition();fannChat.hidden=true;fannChatOpen=false;delete fannRoom.dataset.conversation;delete fannMini.dataset.conversation;fannMotionChange();const fallback=board.classList.contains('open')?(board.querySelector('.focus-ask,.detail-ask')||fannRoom):fannMini;(fannChatTrigger?.isConnected?fannChatTrigger:fallback)?.focus({preventScroll:true})}
for(const actor of [fannRoom,fannMini]){actor.addEventListener('click',openFannChat);actor.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();openFannChat(e)}})}
fannChat.querySelector('.fann-chat-close').onclick=closeFannChat;fannChat.querySelector('form').onsubmit=e=>{e.preventDefault();fannSubmit(fannInput.value)};fannChat.querySelectorAll('.fann-chat-suggestions button').forEach(button=>button.onclick=()=>fannSubmit(button.textContent));
document.addEventListener('keydown',e=>{if(!fannChatOpen||e.isComposing||document.querySelector('dialog[open]'))return;if(e.key==='Escape'){e.preventDefault();e.stopImmediatePropagation();closeFannChat();return}if(e.key==='Tab'){const controls=[...fannChat.querySelectorAll('button,input')].filter(x=>!x.disabled&&!x.hidden&&x.getClientRects().length);const first=controls[0],last=controls.at(-1);if(e.shiftKey&&document.activeElement===first){e.preventDefault();last.focus()}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus()}}},true);
new MutationObserver(fannMotionChange).observe(fannApp,{attributes:true,attributeFilter:['class']});
document.addEventListener('visibilitychange',fannMotionChange);
setInterval(fannUpdate,1000);
// The textured, skinned 3D preview is optional. If WebGL, the model or its
// required walk/idle clips are unavailable, the existing 2D rendering remains.
try{if(document.documentElement.dataset.candidate==='daza-g'){const host=globalThis.StudioDazaPreviewHost||{};host.room=fannRoom;host.mini=fannMini;host.board=board;host.applyStage=fannApply;host.stop=fannStop;host.openChat=openFannChat;host.closeChat=closeFannChat;host.openWorkspace=()=>{if(!board.classList.contains('open'))open('archive')};host.openStage=id=>{if(typeof id==='string')open(id,{refresh:false})};host.describeWork=(workId,stageId)=>{if(!['topics','production','archive','publish','analysis'].includes(stageId)||typeof workId!=='string'||!workId||!snapshot)return null;const work=stageWorks(stageId).find(item=>item&&item.id===workId);if(!work)return null;const source=stageId==='topics'?'topics':stageId==='production'?'production':'pipeline',unavailable=feedUnavailable(stageId),known=!unavailable&&FeedState.get(snapshot,source).known,s=state(work,stageId);return {stationId:stageId,title:typeof work.title==='string'?work.title:'',status:known?(s.label||''):'',reason:known?(reason(s.raw?.reason)||''):'',feed:unavailable?'unavailable':known?'current':'expired'};};if(host.suspendAuto!==true)host.suspendAuto=false;globalThis.StudioDazaPreviewHost=host}}catch{}
const characterUrl=(()=>{try{return document.documentElement.dataset.candidate==='daza-g'?'/candidates/daza-g/daza-3d.js':'/fann-3d.js'}catch{return '/fann-3d.js'}})();
import(characterUrl).then(mod=>(mod.mountDaza3D||mod.mountFann3D)({room:fannRoom,mini:fannMini,board,isPaused:fannPaused,isAmbientPaused:fannAmbientPaused,onFrame:fannFrame,onUnavailable:fannRendererUnavailable})).catch(fannRendererUnavailable);
const stateLabels={not_started:'未开始',waiting:'等待中',in_progress:'进行中',awaiting_owner:'待本人',rework:'返工中',blocked:'已阻塞',paused:'已暂停',partial:'部分完成',done:'已完成',failed:'失败',cancelled:'已取消',not_applicable:'不适用',unknown:'未知'};
const reasonText={all_platform_tasks_published:'已有平台发布回执，公开状态以各平台证据为准',collection_scheduled:'采集任务已安排',current_package_pending_review_historical_version_archived:'新包装待本人终审，已有旧版本入仓',owner_review_pending:'等待本人审核',package_review_approved:'包装审核已通过',platform_tasks_active:'平台发布任务进行中',production_job_created_for_topic:'选题已创建制作任务',ready_for_publication:'已有可供发布的入仓记录',script_approved_waiting_for_executor_claim:'稿件已通过，等待执行器领取'};
function reason(v){if(typeof v!=='string'||!v.trim())return '';if(Object.hasOwn(reasonText,v))return reasonText[v];return /[\u3400-\u9fff]/.test(v)&&!/[a-z0-9]+(?:_[a-z0-9]+)+/i.test(v)?v:'详情请查看来源记录';}
function valid(v){return typeof v==='string'&&Number.isFinite(Date.parse(v))}
function time(v){return valid(v)?new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(new Date(v))+' 北京时间':'未知'}
function el(tag,cls,text){let x=document.createElement(tag);if(cls)x.className=cls;if(text!==undefined)x.textContent=text;return x}
function active(w,id){let s=w.stages?.[id];if(s?.active===true)return true;if(s?.active===false)return false;if(Array.isArray(w.current?.active_stages)&&w.current.active_stages.includes(id))return true;return null}
// The source workspace label is the authoritative current business stage.
// Classify only explicit source words; a generic approved job is not proof
// that an executor is currently running.
function workspaceVisual(label){
 if(typeof label!=='string'||!label.trim())return ['unknown','unknown'];
 if(/阻塞|失败|错误|异常/.test(label))return ['blocked','blocked'];
 if(/待本人审核|待本人审阅|待本人审片|待审核|待审片|需本人审核|需本人确认/.test(label))return ['review','awaiting_owner'];
 if(/正在制作|制作中|制作进行中|执行中|正在生成|正在处理/.test(label))return ['running','in_progress'];
 if(/已批准|等待|待接续|待领取|待准备|待执行|待开始|待处理/.test(label))return ['review','waiting'];
 return ['unknown','unknown'];
}
function topicPoolLabel(w){return ({pending:'待处理',produced:'已标记制作',rejected:'已拒绝'})[w.topic_status]||'未知'}
function topicJobs(w){
 const jobs=Array.isArray(w.production_jobs)?w.production_jobs.filter(j=>j&&typeof j.job_id==='string'&&j.topic_id===w.id):[];
 // A topic's linked-job summary may have been read before the separate
 // workbench. Prefer the later workbench only for the exact same job ID.
 if(snapshot?.production_status!=='ok'||feedUnavailable('production')||!freshFeedTime(snapshot?.topics_observed_at)||Date.parse(snapshot.production_observed_at)<Date.parse(snapshot.topics_observed_at))return jobs;
 return jobs.map(j=>{const p=snapshot.production.find(x=>x.id===j.job_id),ws=p?.production_workspace;if(!ws)return j;const s=state(p,'production');return {...j,workspace_section:ws.section,workspace_sections:ws.sections,label:productionNodeSummary(p)||ws.label||j.label,production_url:p.stage_urls?.production||j.production_url,_visual:s.visual,_state:s.state}});
}
function topicIsUnlinkedPending(w){return w.topic_status==='pending'&&w.production_jobs_status==='known'&&topicJobs(w).length===0}
function topicActiveJobs(w){return topicJobs(w).filter(j=>j.workspace_section==='in_progress'||Array.isArray(j.workspace_sections)&&j.workspace_sections.includes('in_progress'))}
function topicPriorityJob(jobs){const priority=j=>j._visual==='blocked'?0:({blocked:0,awaiting_owner:1,rework:1,in_progress:2,waiting:3,unknown:4}[j._state||workspaceVisual(j.label)[1]]??4);return jobs.reduce((best,j)=>!best||priority(j)<priority(best)?j:best,null)}
function topicProgress(w){
 const jobs=topicJobs(w),known=w.production_jobs_status==='known';
 if(jobs.length){
  const activeJobs=topicActiveJobs(w);
  // Surface the most actionable recorded stage when a topic has several
  // active jobs, and make the multiplicity visible instead of hiding it.
  const active=topicPriorityJob(activeJobs);
  if(active){
   const detail=typeof active.label==='string'?active.label:'';let [visual,state]=workspaceVisual(detail);if(active._state){visual=active._visual;state=active._state}
   const production=snapshot?.production_status==='ok'&&!feedUnavailable('production')?snapshot.production.find(item=>item.id===active.job_id):null;
   if(visual!=='blocked'&&!['awaiting_owner','rework'].includes(state)&&StudioPipelineState.executorWorking({...snapshot,observed_at:snapshot.production_observed_at},production)){visual='running';state='in_progress'}
   return {label:'制作中'+(!known?'（至少'+activeJobs.length+'项，关联待核）':activeJobs.length>1?'（'+activeJobs.length+'项）':'')+(detail?' · '+detail:''),visual:visual==='unknown'?'review':visual,state:state==='unknown'?'waiting':state,activity:true}
  }
  if(!known)return {label:'已有制作任务',visual:'unknown',state:'unknown',activity:false};
  if(jobs.every(j=>j.workspace_section==='cancelled'))return {label:'制作已取消',visual:'unknown',state:'cancelled',activity:false};
  if(jobs.every(j=>['completed','published'].includes(j.workspace_section))){const published=jobs.every(j=>j.workspace_section==='published'||Array.isArray(j.workspace_sections)&&j.workspace_sections.includes('published'));return {label:published?'已发布':'制作已完成',visual:'done',state:'done',activity:false}}
  return {label:'已有制作任务',visual:'unknown',state:'unknown',activity:false};
 }
 if(!known)return {label:'制作关联待确认',visual:'unknown',state:'unknown',activity:false};
 if(w.topic_status==='pending')return {label:'未关联待选',visual:'review',state:'waiting',activity:true};
 if(w.topic_status==='rejected')return {label:'已拒绝',visual:'unknown',state:'cancelled',activity:false};
 return {label:'制作关联未记录',visual:'unknown',state:'unknown',activity:false};
}
// Attention changes the visible warning color, not the source business label
// or stage fact. Historical, unavailable and unbound decisions cannot promote
// the current screen into an error state.
function attentionFor(w,id,{activity,observed_at}={}){
 return typeof StudioWorkAttention!=='undefined'?StudioWorkAttention.project(w,id,{activity,observed_at,sourceAvailable:!feedUnavailable(id)}):null;
}
function state(w,id){
 const feedTime=id==='topics'&&snapshot?.topics_status==='ok'?snapshot.topics_observed_at:id==='production'&&snapshot?.production_status==='ok'?snapshot.production_observed_at:['archive','publish','analysis'].includes(id)?FeedState.get(snapshot,'pipeline').observed_at:null;
 const base=feedTime?{...snapshot,observed_at:feedTime}:snapshot;
 const p=StudioPipelineState.project(base,w).stages[id];let s=w.stages?.[id];let label=p.label,visual=p.visual,activity=active(w,id),currentState=p.state,updated=p.updated_at;
 if(id==='topics'&&snapshot?.topics_status==='ok')({label,visual,state:currentState,activity}=topicProgress(w));
 if(id==='production'&&snapshot?.production_status==='ok'&&w.production_workspace){
  const ws=w.production_workspace;activity=Array.isArray(ws.sections)?ws.sections.includes('in_progress'):ws.section==='in_progress';
  if(typeof ws.label==='string'&&ws.label.trim())label=ws.label;
  else if(typeof ws.status_label==='string'&&ws.status_label.trim())label=ws.status_label;
  else label='状态未知';
  if(valid(ws.updated_at))updated=ws.updated_at;
  [visual,currentState]=workspaceVisual(label);
  // The workbench's explicit owner-review gate is separate from the base
  // status label; it can require attention after an earlier script approval.
  if(activity&&visual!=='blocked'&&ws.progress?.owner_review?.state==='awaiting_owner_review'){visual='review';currentState='awaiting_owner'}
  else if(activity&&visual!=='blocked'&&ws.progress?.owner_review?.state==='revision_requested'){visual='review';currentState='rework'}
  if(visual!=='blocked'&&!['awaiting_owner','rework'].includes(currentState)&&StudioPipelineState.executorWorking(base,w)){visual='running';currentState='in_progress';if(label==='状态未知')label='执行中'}
  if(!activity&&(productionMembership(w,'completed')||productionMembership(w,'published'))){visual='done';currentState='done'}
 }
 if(id==='publish'&&p.state==='done'){
  const records=w.publish?.platforms,verified=StudioPublicationState.project(w.publish).summary.all_targets_verified_public===true;
  visual='done';label=verified?'目标平台公开已核验':Array.isArray(records)&&records.some(x=>x?.reported_status==='published'&&x?.evidence_level==='executor_reported')?'站内发布完成（执行器回执）':'站内发布完成';
 }
 if(activity===false&&currentState!=='done'&&currentState!=='unknown'&&!(id==='topics'&&snapshot?.topics_status==='ok')){label='历史：'+label;visual='unknown'}else if(activity===null&&currentState!=='done'&&currentState!=='unknown'){label=label+' · 活动状态待核';visual='unknown'}
 const sampling=id==='analysis'&&w.analysis?.kind==='publication_sampling'?samplingView(w,currentState):null;
 if(sampling){
  label=sampling.label;currentState=sampling.state;
  if(sampling.state==='not_applicable'){visual='unknown';activity=false}
  else if(sampling.current_failed>0){visual='blocked';activity=true}
  else if(sampling.due>0){visual='review';activity=true}
  else if(activity===false&&sampling.state==='partial'){label='历史采样部分缺失';visual='unknown'}
 }
 const attention=attentionFor(w,id,{activity,observed_at:base?.observed_at});if(attention?.visual==='blocked')visual='blocked';
 return {label,visual,activity,updated,raw:s,state:currentState,attention,...(sampling?{sampling}:{}),...(id==='topics'&&snapshot?.topics_status==='ok'?StudioAssistant.topicMembership(w,topicJobs(w)):{})}
}
function samplingView(w,stateValue=w.stages?.analysis?.state){return StudioSamplingState.project({state:stateValue},w.analysis,{fresh:FeedState.get(snapshot,'pipeline').known})}
function samplingTotals(selectionKeys=null){
 if(mode.value==='live'&&!FeedState.get(snapshot,'pipeline').known)return null;
 const selected=Array.isArray(selectionKeys)?new Set(selectionKeys):null,candidates=(snapshot?.works||[]).filter(w=>!selected||selected.has('work:'+w.id)),works=candidates.filter(w=>w.analysis?.kind==='publication_sampling');if(!works.length)return null;
 const views=works.map(w=>samplingView(w)),tasks=new Map();for(const v of views)for(const t of v.tasks)if(t.id&&!tasks.has(t.id))tasks.set(t.id,t);
 const all=[...tasks.values()],unknown=views.filter(v=>!v.known).length+(selected?candidates.length-works.length:0);return {total:all.length,collected:all.filter(t=>t.state==='collected').length,pending:all.filter(t=>t.is_current_work===true&&['pending','in_progress'].includes(t.state)).length,current_failed:all.filter(t=>t.is_current_work===true&&['failed','missed'].includes(t.state)).length,historical_failed:all.filter(t=>t.is_current_work===false&&['failed','missed'].includes(t.state)).length,current_unknown:all.filter(t=>t.is_current_work===null).length,due_unknown:all.filter(t=>t.is_current_work===true&&t.state==='pending'&&t.is_due===null).length,due:all.filter(t=>t.is_current_work===true&&t.state==='pending'&&t.is_due===true).length,noPlan:views.filter(v=>v.state==='not_applicable').length,unknown};
}
// Pipeline-linked topic history is not the standalone topic library. Only
// source-confirmed active topic work is eligible for the topic screen.
function productionMembership(w,section){const ws=w?.production_workspace;return Array.isArray(ws?.sections)?ws.sections.includes(section):ws?.section===section}
function currentProductionWorks(){if(mode.value!=='live'||snapshot?.production_status!=='ok'||feedUnavailable('production'))return [];return snapshot.production.filter(w=>productionMembership(w,'in_progress'))}
function completedProductionWorks(){if(mode.value!=='live'||snapshot?.production_status!=='ok'||feedUnavailable('production'))return [];return snapshot.production.filter(w=>productionMembership(w,'completed')&&!productionMembership(w,'in_progress'))}
function stageWorks(id){
 if(mode.value==='live'&&['archive','publish','analysis'].includes(id)&&!FeedState.get(snapshot,'pipeline').known)return [];
 if(mode.value==='live'&&snapshot&&feedUnavailable(id)&&(id==='production'||id==='topics'&&snapshot.topics_status!==undefined))return [];
 if(mode.value==='live'&&id==='topics'&&snapshot?.topics_status==='ok')return Array.isArray(snapshot.topics)?snapshot.topics:[];
 if(mode.value==='live'&&id==='topics'&&snapshot?.topics_status==='unavailable')return [];
 if(mode.value==='live'&&id==='production'&&snapshot?.production_status==='ok'){const current=currentProductionWorks();return current.length?current:completedProductionWorks()}
 if(mode.value==='live'&&id==='production'&&snapshot?.production_status==='unavailable')return [];
 return (snapshot?.works||[]).filter(w=>{
 if(id==='topics')return active(w,id)===true;
 if(id==='production'){
  const activity=active(w,id),s=w.stages?.[id];
  // Keep a source-reported stage with uncertain activity as unknown; omit
  // unrelated works with no stage fact rather than inventing current work.
  return activity===true||(activity===null&&Boolean(s&&(s.updated_at||(s.state&&s.state!=='unknown'))));
 }
 return true;
})}
function freshFeedTime(v){const t=Date.parse(v);return Number.isFinite(t)&&t<=Date.now()+60000&&Date.now()-t<=300000}
function topicLibraryUnavailable(id){return id==='topics'&&mode.value==='live'&&(snapshot?.topics_status!=='ok'||!Array.isArray(snapshot?.topics)||!freshFeedTime(snapshot?.topics_observed_at))}
function feedUnavailable(id){return mode.value==='live'&&(id==='topics'?topicLibraryUnavailable(id):id==='production'?!FeedState.get(snapshot,'production').known:!FeedState.get(snapshot,'pipeline').known)}
function feedMissingText(id){if(['archive','publish','analysis'].includes(id))return ({archive:'归仓数据暂不可用',publish:'发布数据暂不可用',analysis:'采样分析数据暂不可用'})[id];return id==='topics'?(snapshot?.topics_status===undefined?'选题库数据未接入':'选题数据暂不可用'):snapshot?.production_status===undefined?'制作工作台未接入':'制作数据暂不可用'}

function counts(id){let c={running:0,review:0,blocked:0,done:0,unknown:0};for(const w of stageWorks(id))c[state(w,id).visual]++;return c}
function topicCounts(){const topics=stageWorks('topics');return {total:topics.length,unlinked:topics.filter(topicIsUnlinkedPending).length,linked:topics.filter(w=>w.production_jobs_status==='known'&&topicJobs(w).length>0).length,unknown:topics.filter(w=>w.production_jobs_status!=='known').length}}
function sourceCountParts(){
 const parts=[];
 if(snapshot?.topics_status!==undefined){const c=topicCounts();parts.push(feedUnavailable('topics')?'选题数据暂不可用':`选题 ${c.total} 条（未关联待选 ${c.unlinked} · 已关联 ${c.linked}${c.unknown?' · 关联待确认 '+c.unknown:''}）`)}
 if(snapshot?.pipeline_status==='unavailable'||snapshot?.pipeline_status==='ok'&&!FeedState.get(snapshot,'pipeline').known)parts.push('归仓/发布/分析暂不可用');
 parts.push(feedUnavailable('production')?feedMissingText('production'):`当前制作 ${currentProductionWorks().length} 条${currentProductionWorks().length?'':`（完成记录 ${completedProductionWorks().length} 条）`}`);
 return parts;
}
function readSummary(){if(snapshot?.topics_status===undefined&&snapshot?.production_status===undefined)return `真实只读 · 本次读取 ${snapshot.works.length} 条 · 制作工作台未接入 · ${time(snapshot.observed_at)}`;const parts=sourceCountParts();return `真实只读 · ${parts.join(' · ')} · ${FeedState.get(snapshot,'pipeline').known?'作品 '+snapshot.works.length+' 条':'流程作品数量未知'} · ${time(snapshot.observed_at)}`}
function countText(c,id){if(id==='topics'&&snapshot?.topics_status==='ok'){const t=topicCounts();return `总计 ${t.total} · 未关联待选 ${t.unlinked} · 已关联 ${t.linked}${t.unknown?' · 关联待确认 '+t.unknown:''}`}if(id==='production'&&snapshot?.production_status==='ok'&&!feedUnavailable(id)){if(currentProductionWorks().length===0)return `当前制作 0 · 完成记录 ${completedProductionWorks().length}`;const owner=stageWorks(id).map(w=>state(w,id)).filter(s=>s.visual==='review'&&s.state==='awaiting_owner').length;return `进行 ${c.running} · 待本人 ${owner} · 等待/其他 ${c.review-owner} · 异常 ${c.blocked} · 已完成 ${c.done} · 未知 ${c.unknown}`}if(id==='analysis'){const t=samplingTotals();if(t)return `${t.unknown?'已知采样':'采样'} ${t.collected}/${t.total} · 待采 ${t.pending}${t.due?' · 已到期 '+t.due:''}${t.current_failed?' · 当前失败/缺失 '+t.current_failed:''}${t.historical_failed?' · 历史缺失 '+t.historical_failed:''} · 无计划 ${t.noPlan}${t.unknown?' · 任务数据未知 '+t.unknown:''}${t.current_unknown?' · 活动待核 '+t.current_unknown:''}${t.due_unknown?' · 到期待核 '+t.due_unknown:''}`}return `进行 ${c.running} · 待处理 ${c.review} · 异常 ${c.blocked} · 已完成 ${c.done} · 未知/历史 ${c.unknown}`}
function shortCount(n){const unit=n>=100000000?100000000:n>=10000?10000:0;if(!unit)return String(n);return Math.floor(n/unit)+(unit===10000?'万':'亿')+(n%unit?'+':'')}
function attentionEntries(id){
 if(mode.value!=='live'||!snapshot||feedUnavailable(id)||!WorkflowFilters)return [];
 const keys=id==='production'?['blocked','owner','rework']:id==='analysis'?['blocked','due']:['archive','publish'].includes(id)?['blocked','review']:[];
 const facts=stageWorks(id).map(w=>state(w,id));
 return keys.map(key=>({key,count:facts.filter(f=>WorkflowFilters.matches(id,f,key)).length,label:WorkflowFilters.label(id,key)})).filter(e=>e.count>0);
}
function openAttention(id,key){
 if(!WorkflowFilters?.has(id,key)||mode.value!=='live')return;const wasOpen=board.classList.contains('open');closeFannChat();if(!wasOpen){document.querySelector('.screen-hit[data-stage="'+id+'"]')?.focus({preventScroll:true});open(id)}openFocus(id,{statusFilter:key,refresh:wasOpen});
}
function attentionLabel(id,entry){return names[ids.indexOf(id)]+' · '+entry.label+' '+entry.count+' 条，查看对应图形任务'}
function paintMiniAttention(id,geo){
 const root=document.querySelector('.scene-overlay');root?.querySelector('.mini-attention[data-stage="'+id+'"]')?.remove();const entry=attentionEntries(id)[0];if(!root||!entry)return;
 const b=svgEl('g',{class:'mini-attention','data-stage':id,'data-filter':entry.key,role:'button',tabindex:'0','aria-label':attentionLabel(id,entry),transform:`translate(${geo.labelX+23} ${geo.labelY-10})`});const title=svgEl('title');title.textContent=attentionLabel(id,entry);b.append(title,svgEl('rect',{width:25,height:13,rx:3,fill:entry.key==='blocked'?'#622b2a':'#58421f',stroke:entry.key==='blocked'?'#ea998e':'#e5c183','stroke-width':'.8'}));
 const icon=statusFilterGlyph(entry.key);icon.setAttribute('x','2');icon.setAttribute('y','1.5');icon.setAttribute('width','10');icon.setAttribute('height','10');icon.style.color=entry.key==='blocked'?'#ffc8bb':'#f5dbad';const count=svgEl('text',{x:13,y:9.4});count.textContent=entry.count>99?'99+':String(entry.count);b.append(icon,count);b.onclick=e=>{e.preventDefault();e.stopPropagation();openAttention(id,entry.key)};b.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();e.stopPropagation();openAttention(id,entry.key)}};root.append(b);
}
function roomAttention(){
 const host=el('div','zone-alerts'),positions=[[17.4,20],[33.3,12.3],[50.1,10.6],[66.9,12.3],[82.6,20]];
 ids.forEach((id,i)=>{const entries=attentionEntries(id);if(!entries.length)return;const set=el('div','zone-alert-set');set.style.left=positions[i][0]+'%';set.style.top=positions[i][1]+'%';for(const entry of entries){const b=el('button','zone-attention'+(entry.key==='blocked'?' blocked':''));b.type='button';b.dataset.stage=id;b.dataset.filter=entry.key;b.setAttribute('aria-label',attentionLabel(id,entry));b.title=attentionLabel(id,entry);b.append(statusFilterGlyph(entry.key),el('b','',shortCount(entry.count)));b.onclick=()=>openAttention(id,entry.key);set.append(b)}host.append(set)});return host;
}
// Tiny overview segments represent the same full snapshot as the screen labels.
// When the source is unavailable, leave the neutral track empty rather than
// presenting the previous values as current.
function paintOverviewBar(screen,c){const bar=screen.querySelector('.screen-aggregate');if(!bar)return;const width=Number(bar.getAttribute('data-width'));const keys=['running','review','blocked','done','unknown'];const total=c?keys.reduce((sum,key)=>sum+c[key],0):0;let x=0;for(const key of keys){const segment=bar.querySelector('.'+key);if(!segment)continue;const w=total?width*c[key]/total:0;segment.setAttribute('x',x.toFixed(3));segment.setAttribute('width',w.toFixed(3));x+=w}}
// The panorama and the enlarged room use the same selected rows and cursor.
// Each tiny card is a genuine work from that screen; screen border remains an
// aggregate status and is not inferred from any individual card.
const miniGeometry=(globalThis.StudioRegions&&globalThis.StudioRegions.miniGeometry&&globalThis.StudioRegions.miniGeometry("ai-workspace"))||[];
function svgEl(tag,attrs={}){const node=document.createElementNS(svgNs,tag);for(const [name,value] of Object.entries(attrs))node.setAttribute(name,String(value));return node}
function appendMiniTopicDocument(card,y){const icon=svgEl('g',{transform:`translate(4 ${y+3})`,'data-topic-document':'true',fill:'none',stroke:'#a6d6cb','stroke-width':'.7'});icon.append(svgEl('path',{d:'M0 0 H5 L8 3 V10 H0 Z M5 0 V3 H8 M2 5 H6 M2 7 H6'}));card.append(icon)}
function paintMini(id,i){const screen=$('screen-'+id),geo=miniGeometry[i];if(!screen||!geo)return;screen.querySelector('.mini-content')?.remove();const group=svgEl('g',{class:'mini-content','aria-hidden':'true','pointer-events':'none'});screen.append(group);
 paintMiniAttention(id,geo);const plaque=svgEl('g');plaque.append(svgEl('rect',{x:geo.labelX-19,y:geo.labelY-10,width:38,height:13,rx:3,fill:'#3d311d',stroke:'#dbb778','stroke-width':'.8'}));const label=svgEl('text',{x:geo.labelX,y:geo.labelY,class:'mini-label'});label.textContent=['选题','制作','归仓','发布','分析'][i];plaque.append(label);const recent=recentEvents(id);if(recent.length){const marker=svgEl('text',{x:geo.labelX-22,y:geo.labelY,'text-anchor':'end',class:'mini-recent-marker','data-stage':id});marker.textContent='✦'+(recent.length>99?'99+':recent.length);plaque.append(marker)}group.append(plaque);
 const cards=svgEl('g',{transform:`translate(${geo.x} ${geo.y}) skewY(${geo.skew})`});group.append(cards);
 const rows=shownZoneRows(id);if(!snapshot||!rows.length){const line=svgEl('text',{x:geo.w/2,y:geo.h,class:'mini-title','text-anchor':'middle',fill:'#b1c8c2'});line.textContent=snapshot?(feedUnavailable(id)?feedMissingText(id):'暂无记录'):'数据未知';cards.append(line);return}
 rows.forEach(({w,s},n)=>{const y=n*(geo.h+3),card=svgEl('g',{'data-work-id':w.id,'data-stage':id,'data-state':s.visual});card.append(svgEl('rect',{x:0,y,width:geo.w,height:geo.h,rx:1,fill:'#063039',stroke:'#448b86','stroke-width':'.8'}));const coverWork=displayCoverWork(w,id),url=coverUrl(coverWork);if(coverWork.id!==w.id)card.dataset.coverOrigin='linked_video';if(url){const img=retainedCoverNode('mini:'+id+':'+w.id+':'+url,()=>svgEl('image',{preserveAspectRatio:'xMidYMid slice',href:url}));for(const [name,value]of Object.entries({x:1,y:y+1,width:geo.w-2,height:geo.h-2}))img.setAttribute(name,value);img.onerror=()=>{img.remove();if(id==='topics'&&snapshot?.topics_status==='ok')appendMiniTopicDocument(card,y);else if(id==='production'&&typeof StudioMonitorGlyphs!=='undefined')StudioMonitorGlyphs.appendProduction(card,w,{width:geo.w,height:geo.h,y})};card.append(img)}else if(id==='topics'&&snapshot?.topics_status==='ok'){appendMiniTopicDocument(card,y)}else if(id==='production'&&typeof StudioMonitorGlyphs!=='undefined'){StudioMonitorGlyphs.appendProduction(card,w,{width:geo.w,height:geo.h,y})}else{const empty=svgEl('text',{x:geo.w/2,y:y+geo.h*.46,'text-anchor':'middle',class:'mini-title'});empty.textContent='暂无封面';card.append(empty)}
 if(typeof StudioMonitorGlyphs!=='undefined'){if(id==='analysis'&&w.analysis?.kind==='publication_sampling')StudioMonitorGlyphs.appendSampling(card,samplingView(w),{width:geo.w,height:geo.h,y});if(id==='publish')StudioMonitorGlyphs.appendPlatforms(card,platformViews(w),{width:geo.w,height:geo.h,y})}
 card.append(svgEl('rect',{x:1,y:y+geo.h-8,width:geo.w-2,height:7,fill:'#02191c','fill-opacity':'.85'}));const title=svgEl('text',{x:3,y:y+geo.h-3,class:'mini-title'});title.textContent=w.title.slice(0,Math.floor(geo.w/4));card.append(title);const colors={done:'#89d9a7',review:'#f7ba60',blocked:'#fb786d',running:'#79e9dc',unknown:'#9daaaa'},owner=s.visual==='review'&&s.state==='awaiting_owner',cx=geo.w-5,cy=y+5;card.append(svgEl('circle',{cx,cy,r:owner?4.2:3,fill:owner?'#a96316':colors[s.visual]||colors.unknown,stroke:owner?'#ffe2a9':'#ddf9ee','stroke-width':owner?'.9':'.6'}));if(owner){const mark=svgEl('g',{'data-owner-review':'true',fill:'none',stroke:'#fff2d6','stroke-width':'.85','stroke-linecap':'round'});mark.append(svgEl('circle',{cx,cy:cy-1.2,r:1}),svgEl('path',{d:`M${cx-2} ${cy+2.1} C${cx-2} ${cy-.1} ${cx+2} ${cy-.1} ${cx+2} ${cy+2.1}`}));card.append(mark)}cards.append(card)})
 warmNextScreen(id);
}
function setBadge(text){badge.textContent=(mode.value==='live'?'AI 工作区 · ':'')+text}
function paintStudioCoverage(){
 document.querySelector('.app').dataset.mode=mode.value;badge.title='接入范围：怎么用好 AI 工作区；其它全景工位的独立任务来源待接入。';
 for(const station of globalThis.StudioCoverage?.stations||[]){if(station.id==='dispatch'&&mode.value==='live'&&globalThis.StudioDispatch?.available?.()){document.querySelector('.hit[data-id="dispatch"]')?.setAttribute('aria-label',station.name+'：已接入项目簿只读来源，查看中央调度工作区');continue;}const tag=document.querySelector('.tag[data-station="'+station.id+'"]'),hit=document.querySelector('.hit[data-id="'+station.id+'"]');if(tag){tag.dataset.sourceState=mode.value==='demo'?'demo':'not_connected';tag.querySelector('.tiny').textContent=mode.value==='demo'?'● '+station.demo_state:'○ 数据未接入'}hit?.setAttribute('aria-label',station.name+'：'+(mode.value==='demo'?'模拟演示，查看示例':'数据未接入，查看接入状态'));}
 const note=document.getElementById('coverage-note');if(note)note.textContent=mode.value==='demo'?'模拟演示 · 全景状态和任务均为示例。':(globalThis.StudioDispatch?.available?.()?'任务来源：怎么用好 AI 与中央调度（项目簿只读）；其它全景工位待接入。光点为场景演示。':'任务来源：怎么用好 AI；其它全景工位待接入。光点为场景演示。');
 const detail=document.getElementById('detail');if(detail?.classList.contains('open')&&detail.dataset.stationId)globalThis.renderStation?.(detail.dataset.stationId,false);
}
function paint(){paintStudioCoverage();const hits=document.querySelectorAll('.screen-hit');ids.forEach((id,i)=>{const n=$('screen-'+id),sub=n.querySelector('.screen-sub');paintMini(id,i);if(!snapshot){paintOverviewBar(n,null);n.dataset.state='unknown';sub.textContent='数据未知';hits[i].setAttribute('aria-label',names[i]+'：数据未知，点击查看');return}const c=counts(id),missing=feedUnavailable(id);paintOverviewBar(n,missing?null:c);n.dataset.state=missing?'unknown':c.blocked?'blocked':c.review?'review':c.running?'running':c.unknown?'unknown':c.done?'done':'unknown';let parts=[['异常',c.blocked],['待处',c.review],['进行',c.running],['待核',c.unknown],['完成',c.done]].filter(x=>x[1]);sub.textContent=missing?feedMissingText(id):id==='topics'&&snapshot?.topics_status==='ok'?'待选'+shortCount(topicCounts().unlinked)+' · 关联'+shortCount(topicCounts().linked):parts.length?parts.slice(0,2).map(([label,n])=>label+shortCount(n)).join(' · ')+(parts.length>2?'+':''):'暂无工作';hits[i].setAttribute('aria-label',names[i]+'：'+(missing?feedMissingText(id):countText(c,id))+'，点击查看多条工作')});document.querySelectorAll('#screen-publish .platform').forEach(el=>{el.style.stroke='#849a9e';el.style.fill='#849a9e55'});fannUpdate();drawOverview();}
function drawOverview(){overview.replaceChildren();ids.forEach((id,i)=>{const c=counts(id),kind=!snapshot||feedUnavailable(id)?'unknown':c.blocked?'blocked':c.review?'review':c.running?'running':c.unknown?'unknown':c.done?'done':'unknown',b=el('button',kind);b.type='button';const row=zoneRows(id)[0];b.append(el('b','',names[i]),el('small','',snapshot?(feedUnavailable(id)?feedMissingText(id):countText(c,id)):'数据未知'),el('span','',row?row.s.label+' · '+row.w.title:(snapshot?(feedUnavailable(id)?feedMissingText(id):'暂无可确认的环节记录'):'连接后查看工作')));b.onclick=()=>open(id);overview.append(b)})}
function refreshOpenView(){
 const boardScroll=board.scrollTop,frameScroll=board.querySelector('.zone-frame')?.scrollLeft||0;
 const focused=document.activeElement,monitor=view==='zone'?focused?.closest('.zone-monitor'):null;
 const roomControl=focused?.matches('.zone-plaque,.zone-attention')?{stage:focused.dataset.stage,filter:focused.dataset.filter||null}:null;
 if(focused?.classList.contains('focus-search')){if(!focusComposing)focusRedraw?.();return}
 if(focused?.matches('.sb-filters input, .sb-filters select')){
  if(listComposing){listRefreshPending=true;return}
  const isInput=focused.tagName==='INPUT',start=isInput?focused.selectionStart:null,end=isInput?focused.selectionEnd:null;render();
  const next=board.querySelector(isInput?'.sb-filters input':'.sb-filters select');next?.focus({preventScroll:true});if(isInput&&next&&start!==null&&end!==null)next.setSelectionRange(start,end);return;
 }
 const screenId=monitor?.querySelector('.zone-items')?.dataset.stage, label=focused?.getAttribute('aria-label'),workId=focused?.closest('.picture-item')?.dataset.workId,wasMore=focused?.classList.contains('zone-more'),wasMonitor=focused===monitor;
 const oldPanel=focusStage?board.querySelector('.focus-screen'):null,focusScroll=oldPanel?.scrollTop||0;
 const inFocus=Boolean(focusStage&&focused?.closest('.focus-screen')),focusLabel=inFocus?focused?.getAttribute('aria-label'):null,focusClose=inFocus&&focused?.classList.contains('focus-close'),productionScope=inFocus?focused?.dataset.productionScope:null,statusFilter=inFocus?focused?.dataset.statusFilter:null,traceOrigin=inFocus?focused?.dataset.traceOrigin:null,traceStage=inFocus?focused?.dataset.traceStage:null;
 render();board.scrollTop=boardScroll;const nextFrame=board.querySelector('.zone-frame');if(nextFrame)nextFrame.scrollLeft=frameScroll;
 if(focusStage){const panel=board.querySelector('.focus-screen');if(panel)panel.scrollTop=focusScroll}
 if(roomControl&&!focusStage&&view==='zone'){const controls=[...board.querySelectorAll('.zone-plaque,.zone-attention')],next=controls.find(n=>n.dataset.stage===roomControl.stage&&(n.dataset.filter||null)===roomControl.filter)||controls.find(n=>n.classList.contains('zone-plaque')&&n.dataset.stage===roomControl.stage);next?.focus({preventScroll:true});return}
 if(inFocus&&focusStage){const panel=board.querySelector('.focus-screen'),controls=[...panel?.querySelectorAll('button,a')||[]];const next=(traceOrigin?controls.find(x=>x.dataset.traceOrigin===traceOrigin&&x.dataset.traceStage===traceStage&&!x.disabled):null)||(statusFilter?controls.find(x=>x.dataset.statusFilter===statusFilter):productionScope?controls.find(x=>x.dataset.productionScope===productionScope):focusClose?panel?.querySelector('.focus-close'):controls.find(x=>workId&&x.dataset.workId===workId)||controls.find(x=>x.getAttribute('aria-label')===focusLabel)||panel?.querySelector('.focus-close'));next?.focus({preventScroll:true});return}
 if(screenId&&view==='zone'){
  const items=[...board.querySelectorAll('.zone-items')].find(x=>x.dataset.stage===screenId),newMonitor=items?.closest('.zone-monitor');
  const controls=[...items?.querySelectorAll('button,a')||[]],next=wasMonitor?newMonitor:wasMore?newMonitor?.querySelector('.zone-more'):controls.find(x=>workId&&x.dataset.workId===workId)||controls.find(x=>x.getAttribute('aria-label')===label)||newMonitor;
  next?.focus({preventScroll:true})
 }
}
function publishCandidateSnapshot(reason){if(document.documentElement.dataset.candidate!=='daza-g')return;document.dispatchEvent(new CustomEvent('daza-live-snapshot',{detail:{reason,mode:mode.value,snapshot}}));}
function clearSnapshot(message){readChanges?.reset();clearTimeout(recentTimer);for(const id of ids)cursors[id]=0;snapshot=null;summary.textContent=message;setBadge('真实只读 · 状态未知');paint();if(board.classList.contains('open'))refreshOpenView();paintSyncState();publishCandidateSnapshot('clear')}
// Independent feeds may have been read before the aggregate snapshot. Expire
// each display on its own clock even when no new network response arrives.
function scheduleExpiry(){
 if(expiry){clearTimeout(expiry);expiry=null}if(mode.value!=='live'||!snapshot)return;
 const now=Date.now(),times=[FeedState.get(snapshot,'pipeline').observed_at];
 if(snapshot.topics_status==='ok')times.push(snapshot.topics_observed_at);
 if(snapshot.production_status==='ok')times.push(snapshot.production_observed_at);
 const deadlines=times.map(Date.parse).filter(t=>Number.isFinite(t)&&t<=now+60000&&t+300100>now).map(t=>t+300100);
 if(!deadlines.length)return;
 expiry=setTimeout(()=>{expiry=null;if(mode.value!=='live'||!snapshot)return;
  if(!FeedState.any(snapshot)){syncFailure='数据已过期';clearSnapshot('真实只读 · 数据已过期，请刷新');return}
  if(!refreshing)setBadge(['pipeline','topics','production'].some(k=>Object.hasOwn(snapshot,k+'_status')&&!FeedState.get(snapshot,k).known)?'真实只读 · 部分数据可用':'真实只读 · 已读取');
  summary.textContent=(refreshing?'正在读取最新数据 · ':'')+readSummary();paint();if(board.classList.contains('open'))refreshOpenView();paintSyncState();publishCandidateSnapshot('expiry');scheduleExpiry();
 },Math.max(1,Math.min(...deadlines)-now));
}
function demo(){let now=new Date().toISOString();const make=(id,title,stage,state,why)=>({id,title,updated_at:now,stages:Object.fromEntries(ids.map(k=>[k,{state:k===stage?state:'unknown',active:k===stage,updated_at:now,reason:k===stage?why:null}]))});return {version:1,status:'ok',observed_at:now,works:[make('demo-a','示例：AI 工具选题整理','topics','in_progress','正在整理来源'),make('demo-b','示例：数字人口播视频','production','awaiting_owner','等待本人审核'),make('demo-c','示例：自动化工作流介绍','production','in_progress','素材制作中'),make('demo-d','示例：AI 搜索技巧','publish','blocked','部分平台需要处理'),make('demo-e','示例：AI 智能助手','archive','done','已归仓'),make('demo-f','示例：高效使用模型','analysis','in_progress','正在采集数据')]}}
// Both question responses and screen reads commit through one ordering rule.
function validateSnapshot(d){
 if(d?.version!==1||d.status!=='ok'||!valid(d.observed_at)||!Array.isArray(d.works)||Date.parse(d.observed_at)>Date.now()+60000||Date.now()-Date.parse(d.observed_at)>300000||d.works.some(w=>!w||typeof w.id!=='string'||!w.id||typeof w.title!=='string')||new Set(d.works.map(w=>w.id)).size!==d.works.length)throw Error('schema');
}
function adoptSnapshot(d,serial){
 validateSnapshot(d);const screenAnchors=captureScreenAnchors();committedReadSerial=serial;retryCount=0;
 if(retryTimer){clearTimeout(retryTimer);retryTimer=null}
 refreshing=Boolean(controller&&activeReadSerial>serial);syncFailure='';readChanges?.observe(d);snapshot=d;reconcileTraceSelection();restoreScreenAnchors(screenAnchors);summary.textContent=readSummary();setBadge(['pipeline','topics','production'].some(k=>Object.hasOwn(d,k+'_status')&&!FeedState.get(d,k).known)?'真实只读 · 部分数据可用':'真实只读 · 已读取');paint();fannFinishPending();if(board.classList.contains('open'))refreshOpenView();completeNavigationRestore();paintSyncState();scheduleExpiry();publishCandidateSnapshot('adopt');decorateRecentChanges();scheduleRecentChanges();queueNavigation();
}
async function read({automatic=false}={}){
 if(mode.value!=='live'||controller||automatic&&fannPendingQuestion?.needsSource)return;
 if(retryTimer){clearTimeout(retryTimer);retryTimer=null}
 const run=generation,serial=++sourceReadSerial,ctrl=new AbortController();activeReadSerial=serial;controller=ctrl;refreshing=true;syncFailure='';refresh.disabled=true;summary.textContent='真实只读 · 正在读取…'+(snapshot?' · 保留上次画面（'+time(snapshot.observed_at)+'）':'');setBadge('真实只读 · 同步中');paintSyncState();
 let timeout=setTimeout(()=>ctrl.abort(),40000),retryable=false;
 try{
  let res;try{res=await fetch('/api/studio/live',{method:'GET',credentials:'same-origin',cache:'no-store',headers:{Accept:'application/json'},signal:ctrl.signal})}catch(e){retryable=true;throw e}
  if(!res.ok){let error;try{error=await res.json()}catch{}retryable=res.status===503&&['upstream_network','upstream_timeout'].includes(error?.code);throw Error('http')}
  const d=await res.json();if(run!==generation||serial<committedReadSerial)return;adoptSnapshot(d,serial)
 }catch(e){if(run===generation&&serial>=committedReadSerial){committedReadSerial=serial;refreshing=false;const retry=retryable&&retryCount<3;syncFailure=retry?'网络波动，正在重试':'无法读取最新数据';clearSnapshot(retry?'真实只读 · 网络波动，正在重试…':'真实只读 · 连接不可用或数据未通过验证，请检查服务');fannFinishPending(true);if(retry){retryCount++;retryTimer=setTimeout(()=>{retryTimer=null;if(run===generation&&mode.value==='live'&&!document.hidden)read({automatic:true})},3000)}}}
 finally{clearTimeout(timeout);if(controller===ctrl){controller=null;refresh.disabled=false;if(freshPending&&mode.value==='live'&&!document.hidden){freshPending=false;read()}}}
}
// Each entry/return must read after that interaction. If a prior request is
// running, discard its result and coalesce all new requests into one follow-up.
function requestFresh(){if(mode.value!=='live')return;resumeRead=null;restoredNavigation=null;generation++;refreshing=true;syncFailure='';retryCount=0;if(retryTimer){clearTimeout(retryTimer);retryTimer=null}if(snapshot&&!FeedState.any(snapshot))clearSnapshot('真实只读 · 正在读取…');else paintSyncState();if(controller){freshPending=true;controller.abort()}else{freshPending=false;read()}}
// A foreground visit commonly emits both visibility and focus. Reuse only
// the read begun by that activation, never a periodic read or an older visit.
function requestResumeRead(){
 if(document.hidden||mode.value!=='live')return;
 const now=performance.now();if(resumeRead?.run===generation&&(controller||freshPending)&&now-resumeRead.at<250)return;
 requestFresh();resumeRead={run:generation,at:now};
}
function switchMode(){resumeRead=null;restoredNavigation=null;readChanges?.reset();clearTimeout(recentTimer);focusChangeSelection=null;focusLocatedKey=null;focusLocateReturn=null;fannHistory=[];fannTopicBrowse=null;fannWorkBrowse=null;fannTopicVersion++;if(fannPendingQuestion){fannPendingQuestion.controller?.abort();fannPendingQuestion.bubble.textContent='数据模式已切换，请重新提问。';fannPendingQuestion=null;fannBusy(false)}fannBusy(false);analysisPickerId=null;generation++;freshPending=false;refreshing=false;syncFailure='';if(controller){controller.abort();controller=null}if(timer)clearInterval(timer);if(expiry)clearTimeout(expiry);if(retryTimer)clearTimeout(retryTimer);retryTimer=null;retryCount=0;refresh.disabled=false;selectedId=null;if(mode.value==='live'){clearSnapshot('真实只读 · 正在连接…');read();timer=setInterval(()=>{if(!document.hidden)read({automatic:true})},30000)}else{snapshot=demo();summary.textContent='模拟演示 · 多条示例工作，非真实数据';setBadge('模拟演示 · 非真实数据');paint();if(board.classList.contains('open'))render();paintSyncState();publishCandidateSnapshot('demo')}}
function tabRender(){const tabs=$('sb-tabs');tabs.replaceChildren();ids.forEach((id,i)=>{let b=el('button','sb-tab'+(id===stage?' selected':''));b.type='button';b.setAttribute('aria-pressed',String(id===stage));b.append(el('b','',names[i]),el('small','',snapshot?(feedUnavailable(id)?feedMissingText(id):countText(counts(id),id)):'数据未知'));b.onclick=()=>{analysisPickerId=null;stage=id;selectedId=null;view='list';limit=30;searchValue='';filterValue='all';render()};tabs.append(b)})}
function meta(){
 if(!snapshot)return refreshing?'真实只读 · 正在读取最新数据…':'真实只读 · 数据未连接或已过期，状态未知。';
 if(mode.value==='demo')return '模拟演示 · 以下均为示例，非真实工作';
 const parts=[...sourceCountParts(),FeedState.get(snapshot,'pipeline').known?`${snapshot.works.length} 条作品`:'流程作品数量未知'];
 return `真实只读 · ${parts.join(' · ')} · 读取于 ${time(snapshot.observed_at)}。工作屏使用各自来源的读取时间。`;
}
function line(parent,title,text){let d=el('div','sb-stat');d.append(el('span','',title),el('b','',String(text)));parent.append(d)}
function render(){ stashNavigationViewport();queueNavigation();queueMicrotask(updateFannViewLabel);const searchWasFocused=document.activeElement?.classList.contains('focus-search'),searchCaret=searchWasFocused?document.activeElement.selectionStart:null; if(view==='zone'&&['turn','walk'].includes(fannRoom.dataset.motion)){fannRebuildFrom=fannRoomPosition()??fannRebuildFrom} board.dataset.view=view; $('sb-cycle').hidden=view!=='zone'; $('sb-meta').textContent=meta();content.replaceChildren();if(view==='zone'){ $('sb-tabs').hidden=true; renderZone();if(searchWasFocused){const search=board.querySelector('.focus-search');search?.focus({preventScroll:true});if(search&&searchCaret!==null)search.setSelectionRange(searchCaret,searchCaret)}return } $('sb-tabs').hidden=false;tabRender();if(selectedId){renderDetail();return}let zoneBack=el('button','sb-btn sb-back','← 返回工作区场景');zoneBack.onclick=()=>{view='zone';selectedId=null;analysisPickerId=null;render();requestFresh()};content.append(zoneBack);let h=el('div','sb-title');let ht=el('div');ht.append(el('h3','',names[ids.indexOf(stage)]+' · 工作列表'),el('div','sb-meta','点击一条工作查看具体进度；活动状态未知和历史记录会单独标明。'));let filters=el('div','sb-filters');let search=el('input');search.type='search';search.placeholder='搜索作品名称';search.setAttribute('aria-label','搜索作品名称');let filter=el('select');filter.setAttribute('aria-label','筛选状态');[['all','全部状态'],['running','进行中'],['review','待处理'],['blocked','异常'],['done','已完成'],['unknown','未知或历史']].forEach(([v,t])=>filter.append(new Option(t,v)));search.value=searchValue;filter.value=filterValue;filters.append(search,filter);h.append(ht,filters);content.append(h);let grid=el('div','sb-grid'),list=el('section','sb-list'),side=el('aside','sb-side');grid.append(list,side);content.append(grid);side.append(el('h4','','本环节状态'));const c=counts(stage);if(snapshot&&feedUnavailable(stage))side.append(el('p','',feedMissingText(stage)));else [['进行中',c.running],['待处理',c.review],['异常',c.blocked],['已完成',c.done],['未知或历史',c.unknown]].forEach(x=>line(side,...x));side.append(el('p','',snapshot?'每条作品在本环节计入一个状态；未知或历史不算正常运行。':'未取得可用数据，不能判断任务状态。'));side.append(el('p','','阶段可并行。同一作品可能出现在多个环节；此处仅查看，不执行操作。'));
function draw(){list.replaceChildren();if(!snapshot){list.append(el('p','sb-meta','当前无法获取工作列表。请确认本机只读服务已启动，再点击刷新数据。'));return}let query=search.value.trim().toLocaleLowerCase(), rows=stageWorks(stage).map(w=>({w,s:state(w,stage)})).filter(x=>(!query||workTitleMatches(x.w,query,stage))&&(filter.value==='all'||x.s.visual===filter.value));rows.sort((a,b)=>compareStageRows(stage,a,b));list.append(el('div','sb-list-head',`匹配 ${rows.length} 条 · 显示 ${Math.min(limit,rows.length)} 条`));if(!rows.length)list.append(el('p','sb-meta',feedUnavailable(stage)?feedMissingText(stage):'没有符合条件的工作。'));rows.slice(0,limit).forEach(({w,s})=>{let row=el('button','sb-row');row.type='button';let info=el('span');info.append(el('strong','',w.title),el('small','',[reason(s.raw?.reason),reason(s.raw?.next_step),`来源更新：${time(s.updated)}`].filter(Boolean).join(' · ')));row.append(info,el('span','sb-pill '+s.visual,s.label+'  ›'));row.onclick=()=>{selectedId=w.id;render()};list.append(row)});if(rows.length>limit){let more=el('button','sb-btn sb-more','加载更多');more.onclick=()=>{limit+=30;draw()};list.append(more)}}search.oninput=()=>{searchValue=search.value;limit=30;draw()};filter.onchange=()=>{filterValue=filter.value;limit=30;draw()};draw()}
const platforms={douyin:'抖音',wechat_channels:'微信视频号',bilibili:'哔哩哔哩',kuaishou:'快手'};
const metrics={plays:'播放',views:'播放',likes:'点赞',comments:'评论',shares:'分享',saves:'收藏',completion_rate:'完播率',average_duration:'平均观看时长',recommendations:'推荐',recommendation_views:'推荐播放'};
function sampleTitle(v){return typeof v==='string'?v.replace(/^[a-z_]+(?=\s)/,name=>platforms[name]||name):''}
function sampleDetail(v){return typeof v==='string'?v.split(' / ').map(x=>x.replace(/^([a-z_]+)(?=:)/,name=>metrics[name]||name)).join(' / '):''}
function platformStatus(p){return StudioPublicationState.record(p).label}

function compareStageRows(id,a,b){
 const order={blocked:0,review:1,running:2,done:3,unknown:4};
 if(id==='topics'&&snapshot?.topics_status==='ok'){
  const rank=w=>topicIsUnlinkedPending(w)?0:topicJobs(w).length?2:1;const diff=rank(a.w)-rank(b.w);if(diff)return diff;
  // Collection time reflects arrival in the topic pool; a bulk status update
  // is not evidence that every item was collected at that moment.
  if(topicIsUnlinkedPending(a.w)&&topicIsUnlinkedPending(b.w)){
   const at=Date.parse(a.w.collected_at),bt=Date.parse(b.w.collected_at);
   if(Number.isFinite(at)&&Number.isFinite(bt)&&at!==bt)return bt-at;
   if(Number.isFinite(at)!==Number.isFinite(bt))return Number.isFinite(at)?-1:1;
   const ap=Date.parse(a.w.published_at),bp=Date.parse(b.w.published_at);
   if(Number.isFinite(ap)&&Number.isFinite(bp)&&ap!==bp)return bp-ap;
   if(Number.isFinite(ap)!==Number.isFinite(bp))return Number.isFinite(ap)?-1:1;
  }
 }
 return order[a.s.visual]-order[b.s.visual]||(Date.parse(b.s.updated||b.w.updated_at)||0)-(Date.parse(a.s.updated||a.w.updated_at)||0);
}
// Membership comes from the source feed, not from whether it supplied a
// timestamp. Keep the screen list aligned with the records counted above.
function zoneRows(id){return stageWorks(id).map(w=>({w,s:state(w,id)})).sort((a,b)=>compareStageRows(id,a,b))}
function matchedWorkTitle(work,query,stageId){
 const titles=[work?.title];if(stageId!=='topics'&&work?.id&&FeedState.get(snapshot,'pipeline').known)titles.push(snapshot?.works?.find(x=>x.id===work.id)?.title);
 if(stageId!=='topics'&&work?.id&&snapshot?.production_status==='ok'&&freshFeedTime(snapshot?.production_observed_at))titles.push(snapshot?.production?.find(x=>x.id===work.id)?.title);
 const needle=query.normalize('NFKC').toLocaleLowerCase();return titles.find(t=>typeof t==='string'&&t.normalize('NFKC').toLocaleLowerCase().includes(needle))||null;
}
function workTitleMatches(work,query,stageId){return !!matchedWorkTitle(work,query,stageId)}
// Images are served by the local read-only adapter. Never load an arbitrary
// remote URL supplied by a data source or invent artwork for a real work.
function coverUrl(w){if(typeof w.cover_url!=='string'||typeof w.id!=='string')return null;const m=w.cover_url.match(/^\/api\/studio\/cover\/([A-Za-z0-9_-]{1,160})\/(?:cover_3x4|cover_4x3)\/[a-f0-9]{64}$/);return m&&m[1]===w.id?w.cover_url:null}
function displayCoverWork(w,id){
 if(id!=='topics'||coverUrl(w)||snapshot?.topics_status!=='ok')return w;
 const jobs=topicJobs(w),current=topicPriorityJob(topicActiveJobs(w)),job=current||(jobs.length===1?jobs[0]:null);if(!job)return w;
 const candidates=[FeedState.get(snapshot,'production').known?snapshot.production.find(p=>p.id===job.job_id):null,FeedState.get(snapshot,'pipeline').known?snapshot.works.find(p=>p.id===job.job_id):null].filter(Boolean);
 return candidates.find(p=>coverUrl(p))||w;
}
// Keep decoded image nodes across snapshot redraws and carousel returns.
// The source version is part of the key, so a changed cover always loads anew.
const coverNodes=new Map(),coverWarmTimers=new Map();
function retainedCoverNode(key,create){
 let node=coverNodes.get(key);
 if(node){coverNodes.delete(key);coverNodes.set(key,node);return node;}
 node=create();node.addEventListener('error',()=>{if(coverNodes.get(key)===node)coverNodes.delete(key);});coverNodes.set(key,node);
 while(coverNodes.size>80)coverNodes.delete(coverNodes.keys().next().value);
 return node;
}
function screenCoverImage(w,id,surface='room'){
 const url=coverUrl(displayCoverWork(w,id));if(!url)return null;
 const key=surface+':'+id+':'+w.id+':'+url;
 return retainedCoverNode(key,()=>{const img=el('img');img.alt='';img.loading='lazy';img.decoding='async';img.referrerPolicy='no-referrer';img.src=url;return img;});
}
function warmNextScreen(id){
 clearTimeout(coverWarmTimers.get(id));
 coverWarmTimers.set(id,setTimeout(()=>{
  coverWarmTimers.delete(id);
  if(!snapshot||refreshing||document.hidden||focusStage||zoneRows(id).length<=2)return;
  // Visible images go first; warming a later page must not compete with them.
  const visible=board.classList.contains('open')?[...board.querySelectorAll('.zone-items img')].filter(img=>{const r=img.getBoundingClientRect();return r.bottom>0&&r.top<innerHeight&&r.right>0&&r.left<innerWidth;}):[];
  if(visible.some(img=>!img.complete)){warmNextScreen(id);return;}
  for(const {w} of shownZoneRows(id,nextScreenCursor(id,1))){
   const img=screenCoverImage(w,id);if(!img||img.isConnected)continue;
   img.fetchPriority='low';img.loading='eager';
  }
 },700));
}
// Only a source-provided, allowlisted deep link can navigate to the source.
function stageUrl(w,id){const raw=w.stage_urls?.[id];if(typeof raw!=='string')return null;try{const u=new URL(raw);return u.protocol==='https:'&&u.hostname==='topicv.replit.app'&&!u.port&&!u.username&&!u.password?u.href:null}catch{return null}}
function topicActiveJobUrl(w){const job=topicPriorityJob(topicActiveJobs(w));if(!job||typeof job.production_url!=='string')return null;try{const u=new URL(job.production_url);return u.origin==='https://topicv.replit.app'&&!u.username&&!u.password&&u.pathname==='/production'&&!u.hash&&u.searchParams.size===1&&u.searchParams.get('job')===job.job_id?u.href:null}catch{return null}}
function analysisLinks(w){
 const result=[],seen=new Set();for(const item of Array.isArray(w.analysis_links)?w.analysis_links:[]){
  if(!item||!Object.hasOwn(platforms,item.platform)||typeof item.publication_task_id!=='string'||!item.publication_task_id||typeof item.url!=='string')continue;
  try{const u=new URL(item.url),key=item.platform+':'+item.publication_task_id;if(u.origin!=='https://topicv.replit.app'||u.pathname!=='/data/legacy'||u.hash||u.username||u.password||u.searchParams.size!==1||!u.searchParams.get('video_id')||seen.has(key))continue;seen.add(key);result.push({...item,url:u.href})}catch{}
 }return result;
}
function samplingStrip(w){
 if(w.analysis?.kind!=='publication_sampling')return null;
 const view=samplingView(w),box=el('span','sampling-windows');box.setAttribute('aria-label','真实采样时点记录');
 if(!view.known){box.append(el('span','sampling-window unknown','任务未知'));return box}
 if(!view.windows.length)return null;
 for(const window of view.windows.slice(0,4)){const chip=el('span','sampling-window '+window.visual);chip.append(el('b','',window.label),el('span','',`${window.collected}/${window.total}`));chip.title=`${window.label}：已采样 ${window.collected}/${window.total}${window.failed?'，失败或缺失 '+window.failed:''}${window.due?'，已到期 '+window.due:''}`;box.append(chip)}
 if(view.windows.length>4)box.append(el('span','sampling-window',`+${view.windows.length-4}`));return box;
}
function samplingCaption(w){const v=samplingView(w);if(!v.known)return '采样任务详情未知';if(v.current_unknown)return `已知待采 ${v.pending} · 活动待核 ${v.current_unknown}`;if(v.pending)return `${v.due?'已到采样时间 '+v.due+' 项':'待采样 '+v.pending+' 项'}${v.due_unknown?' · 到期待核 '+v.due_unknown:v.next_due_at?' · '+time(v.next_due_at).replace(' 北京时间',''):''}`;if(v.total)return `已采样 ${v.collected}/${v.total}${v.current_failed?' · 当前失败/缺失 '+v.current_failed:v.historical_failed?' · 历史缺失 '+v.historical_failed:''}`;return v.label}
function samplingOverviewNode(selectionKeys=null){
 const t=samplingTotals(selectionKeys);if(!t)return null;const node=el('div','sampling-overview');node.setAttribute('role','group');node.setAttribute('aria-label',selectionKeys?'本批采样任务总览':'采样任务总览');
 for(const [n,label,cls]of [[t.collected,t.unknown?'已知已采样':'已采样',''],[t.pending,t.current_unknown||t.unknown?'已知当前待采':'当前待采','attention'],[t.current_failed,'当前失败或缺失','failure'],[t.historical_failed,'历史失败或缺失','note'],[t.noPlan,'作品尚无计划','note']]){const item=el('span',cls);item.append(el('b','',String(n)),document.createTextNode(label));node.append(item)}
 if(t.unknown)node.append(el('span','note',`${t.unknown} 项作品的任务详情未知`));if(t.current_unknown)node.append(el('span','note',`${t.current_unknown} 项任务活动状态待核`));if(t.due_unknown)node.append(el('span','note',`${t.due_unknown} 项任务到期状态待核`));return node;
}
function rememberWorkReturn(work,id){
 workReturnContext={stage:id,fromFocus:Boolean(focusStage&&!analysisPickerId),workId:work.id,scrollTop:board.querySelector('.focus-screen')?.scrollTop||0,boardScroll:board.scrollTop,frameScroll:board.querySelector('.zone-frame')?.scrollLeft||0};
}
function returnFromWork(){
 const previous=workReturnContext;workReturnContext=null;analysisPickerId=null;selectedId=null;view='zone';focusStage=previous?(previous.fromFocus?previous.stage:null):(detailFromFocus?stage:null);detailFromFocus=false;
 if(previous)stage=previous.stage;render();
 const panel=board.querySelector('.focus-screen'),scope=panel||board.querySelector('.zone-items[data-stage="'+stage+'"]');
 const card=previous?[...scope?.querySelectorAll('.picture-item')||[]].find(n=>n.dataset.workId===previous.workId):null;
 (card||panel?.querySelector('.focus-close')||scope?.closest('.zone-monitor'))?.focus({preventScroll:true});
 if(previous){if(panel)panel.scrollTop=previous.scrollTop;board.scrollTop=previous.boardScroll;const frame=board.querySelector('.zone-frame');if(frame)frame.scrollLeft=previous.frameScroll}
 requestFresh();
}
function openAnalysisPicker(work){rememberWorkReturn(work,'analysis');analysisPickerId=work.id;focusStage='analysis';stage='analysis';selectedId=null;view='zone';render();requestFresh();fannFollow('analysis')}
function analysisDestination(link,work){
 const a=el('a','analysis-destination');a.href=link.url;a.target='_blank';a.rel='noopener noreferrer';a.dataset.publicationTaskId=link.publication_task_id;a.setAttribute('aria-label','打开'+platforms[link.platform]+'数据：'+work.title);
 const title=el('span','analysis-platform');title.append(el('em','',({douyin:'抖',wechat_channels:'视',bilibili:'哔',kuaishou:'快'})[link.platform]),document.createTextNode(platforms[link.platform]));a.append(title);
 const tasks=Array.isArray(work.analysis?.collection_tasks)?work.analysis.collection_tasks.filter(t=>t.publication_task_id===link.publication_task_id):[];
 if(work.analysis?.collection_tasks_status==='known'){const collected=tasks.filter(t=>t.state==='collected').length;a.append(el('small','',tasks.length?`已采样 ${collected}/${tasks.length}`:'暂无已关联采样任务'));const next=tasks.filter(t=>t.is_current_work===true&&['pending','in_progress'].includes(t.state)&&valid(t.due_at)).sort((x,y)=>Date.parse(x.due_at)-Date.parse(y.due_at))[0];if(next)a.append(el('small','',`下次任务时点：${time(next.due_at)}`))}
 else a.append(el('small','','采样任务详情未知'));
 const result=globalThis.StudioSamplingResults?.project(work.analysis),group=result?.groups.find(g=>g.publication_task_id===link.publication_task_id&&g.platform===link.platform);
 if(group){
  const windows=el('span','destination-windows');windows.setAttribute('aria-label','此平台计划采样进度');
  for(const w of group.summary.windows){const item=el('span','sampling-window '+w.visual);item.append(el('b','',w.label),el('span','',`${w.collected}/${w.total}`));item.title=`${w.label}：已采样 ${w.collected}/${w.total}`;windows.append(item)}if(windows.childElementCount)a.append(windows);
  const metric=group.primary;
  if(metric){
   const value=el('span','analysis-metric');value.dataset.metric=metric.metric;value.dataset.observedAt=metric.observed_at;
   value.append(el('small','',`计划采样 · ${metric.label}${metric.unit==='unspecified'?'（原始值，单位未提供）':''}`),el('b','metric-value',metric.value.toLocaleString('zh-CN',{maximumSignificantDigits:15})));
   const delta=metric.delta===null?'仅一次有效采样':`较前次 ${metric.delta>0?'+':''}${metric.delta.toLocaleString('zh-CN',{maximumSignificantDigits:15})}`;value.append(el('span','metric-comparison',delta));
   if(metric.previous_observed_at)value.title=`前次：${time(metric.previous_observed_at)}，值 ${metric.previous_value}；本次：${time(metric.observed_at)}，值 ${metric.value}`;
   value.append(el('small','metric-time',`${metric.target_hours===null?'采样时点未注明':`T+${metric.target_hours}h`} · ${time(metric.observed_at)}`));a.append(value);
   const extra=group.metrics.filter(m=>m!==metric&&m.unit==='source_count').slice(0,3);if(extra.length){const facts=el('span','destination-metrics');for(const m of extra){const older=m.observed_at!==metric.observed_at,stamp=older?(m.target_hours===null?' · 较早采样':` · T+${m.target_hours}h`):'',item=el('span','',`${m.label} ${m.value.toLocaleString('zh-CN',{maximumSignificantDigits:15})}${stamp}`);item.title=`采样：${time(m.observed_at)}`;facts.append(item)}a.append(facts)}
  }else a.append(el('small','metric-unavailable','尚无可显示的已采样指标'));
 }
 a.append(el('span','destination-action','打开对应平台原数据页 ↗'));return a;
}
function stageIcon(s){if(s.state==='not_applicable')return '—';return ({done:'✓',review:'•',blocked:'!',running:'◌',unknown:'?'})[s.visual]||'?'}
function platformViews(w){return StudioPublicationState.project(w.publish).groups}
function platformBadges(w,expanded=false){
 const list=platformViews(w);if(!list.length)return null;const box=el('span','platform-strip'+(expanded?' publication-platform-rail':''));box.setAttribute('aria-label','平台状态');
 for(const p of expanded?list:list.slice(0,4)){
  const name=platforms[p.platform]||p.platform||'平台',mark=el('span','platform-mark '+p.visual);mark.dataset.platform=p.platform;
  if(expanded){const icon=el('b','',({done:'✓',blocked:'!',review:'•',running:'◌',unknown:'?'})[p.visual]||'?');icon.setAttribute('aria-hidden','true');mark.append(icon,el('span','',({wechat_channels:'视频号',bilibili:'哔哩'})[p.platform]||name))}
  else mark.textContent=({douyin:'抖',wechat_channels:'视',bilibili:'哔',kuaishou:'快'})[p.platform]||'·';
  mark.title=name+'：'+p.label;mark.setAttribute('aria-label',mark.title);box.append(mark);
 }return box;
}

function sampleChart(w){
 if(typeof StudioSampleSeries==='undefined')return null;
 const series=StudioSampleSeries.project(w.analysis?.sample_series);if(!series.length)return null;
 const box=el('span','sample-chart');box.dataset.seriesCount=String(series.length);box.setAttribute('role','group');box.setAttribute('aria-label','各平台独立的真实采样曲线');
 for(const item of series){
  const unit=el('span','sample-series');unit.dataset.platform=item.platform;unit.dataset.publicationTaskId=item.publication_task_id;unit.dataset.sampleKind=item.kind;
  const note=item.label+' · '+(item.kind==='followup'?'跟进':'采样')+item.metric_label+' · '+item.point_count+'个真实采样点';unit.setAttribute('role','img');unit.setAttribute('aria-label',note);unit.title=note+'；最近 '+item.latest.value+' · '+time(item.latest.time)+'；各平台使用独立刻度';
  const caption=el('span','sample-series-label');caption.append(el('span','',item.mark+' '+item.metric_label),el('b','',Number(item.latest.value).toLocaleString('zh-CN')));unit.append(caption);
  const svg=svgEl('svg',{viewBox:`0 0 ${item.width} ${item.height}`,preserveAspectRatio:'none',class:'sample-sparkline','aria-hidden':'true'});
  svg.append(svgEl('path',{d:`M2 ${item.height-2}H${item.width-2}`,stroke:'#91bdb32b','stroke-width':'.8',fill:'none'}),svgEl('polyline',{points:item.polyline,fill:'none',stroke:item.color,'stroke-width':'1.6','stroke-linejoin':'round','stroke-linecap':'round'}));
  const last=item.coordinates.at(-1);svg.append(svgEl('circle',{cx:last.x,cy:last.y,r:1.7,fill:item.color}));unit.append(svg);box.append(unit);
 }
 return box;
}
function productionNodeSummary(w){
 if(snapshot?.production_status==='ok'&&typeof w.production_workspace?.label==='string'&&w.production_workspace.label.trim()){
  const base=w.production_workspace.label,p=w.production_workspace.progress||{};
  if(!productionMembership(w,'in_progress'))return base;
  const candidates=[p.owner_review,p.execution?.binding_state==='current'?p.execution:null,p.clone?.binding_state==='current'?p.clone:null,p.preview];
  const extra=candidates.find(x=>x&&!['unknown','not_applicable','historical','not_reviewed'].includes(x.state)&&typeof x.label==='string'&&x.label.trim()&&x.label!==base);
  return extra?base+' · '+extra.label:base;
 }
 if(snapshot?.production_status==='ok'&&typeof w.production_workspace?.status_label==='string'&&w.production_workspace.status_label.trim())return w.production_workspace.status_label;
 const production=w.stages?.production;
 // The review branch may be newer than the production milestones, so never
 // contradict its explicit current instruction with a stale node status.
 if(production?.state==='awaiting_owner'&&typeof production.review_next_step==='string'&&production.review_next_step.trim())return production.review_next_step;
 const nodes=w.stages?.production?.nodes;if(!Array.isArray(nodes)||!nodes.length)return '';
 const eligible=nodes.filter(n=>n&&typeof n.label==='string'&&n.label&&Object.hasOwn(stateLabels,n.state)&&n.state!=='not_started'&&n.state!=='unknown');
 // Source node states are facts, not inferred active stages. Prefer work that
 // explicitly needs attention; otherwise show the script and video milestones.
 const urgent=eligible.filter(n=>['in_progress','awaiting_owner','rework','blocked','failed','paused','waiting'].includes(n.state));
 const chosen=urgent.length?urgent.slice(0,2):['script'].map(id=>eligible.find(n=>n.node===id)).filter(Boolean);
 if(!chosen.length)chosen.push(...eligible.slice(0,2));
 return chosen.map(n=>n.label+(n.state==='done'&&n.raw_status==='approved'?'已批准':stateLabels[n.state])).join(' · ')
}
function topicSourceArt(w){
 const art=el('span','topic-source-art');art.setAttribute('aria-hidden','true');
 const icon=svgEl('svg',{viewBox:'0 0 20 24',fill:'none',stroke:'currentColor','stroke-width':'1.2'});icon.append(svgEl('path',{d:'M2 1 H12 L18 7 V23 H2 Z M12 1 V7 H18 M6 11 H14 M6 15 H14 M6 19 H11'}));art.append(icon);
 const collected=valid(w.collected_at)?w.collected_at:null,updated=w.updated_at||w.stages?.topics?.updated_at,display=collected||updated;if(valid(display)){const full=time(display),stamp=el('span','topic-source-time',(collected?'采集 ':'更新 ')+full.slice(5,16));stamp.title=(collected?'采集时间：':'更新时间：')+full;art.append(stamp)}
 return art;
}
function productionSourceArt(w){
 const art=el('span','production-source-art');art.setAttribute('aria-hidden','true');
 art.append(el('span','production-source-caption','来源节点记录'));
 const shortLabels={source:'来源',script:'口播',cover:'封面',video:'视频',promotion:'宣发',delivery:'交付'};
 const nodeStates={done:['done','✓','已记录'],in_progress:['running','◌','进行中'],awaiting_owner:['review','•','待审核'],waiting:['review','•','等待'],rework:['review','↺','返工'],blocked:['blocked','!','阻塞'],failed:['blocked','!','失败'],paused:['review','Ⅱ','暂停'],partial:['review','•','部分记录'],cancelled:['unknown','—','已取消'],not_applicable:['unknown','—','不适用'],not_started:['unknown','○','未记录'],unknown:['unknown','?','未知']};
 const seen=new Set(),nodes=(Array.isArray(w.stages?.production?.nodes)?w.stages.production.nodes:[]).filter(n=>n&&Object.hasOwn(shortLabels,n.node)&&!seen.has(n.node)&&seen.add(n.node));
 if(!nodes.length){art.append(el('span','production-source-empty','节点记录尚未提供'));return art}
 const track=el('span','production-node-track');track.style.setProperty('--node-count',String(nodes.length));
 for(const n of nodes){const mapped=nodeStates[n.state]||nodeStates.unknown,review=w.production_workspace?.progress?.owner_review,workbenchVideoReview=n.node==='video'&&['not_started','unknown'].includes(n.state)&&review?.state==='awaiting_owner_review'&&typeof review.label==='string'&&/成片|视频/.test(review.label);const detail=workbenchVideoReview?'待审·节点未记':n.state==='done'&&n.raw_status==='approved'?'已批准':mapped[2];const item=el('span','production-node '+(workbenchVideoReview?'review':mapped[0]));item.dataset.node=n.node;item.dataset.nodeState=n.state;if(workbenchVideoReview)item.dataset.workbenchReview='true';item.title=workbenchVideoReview?'工作台：'+review.label+'；正式节点记录未提供':(n.label||shortLabels[n.node])+'：'+detail;item.append(el('span','production-node-mark',workbenchVideoReview?'•':mapped[1]),el('span','production-node-label',shortLabels[n.node]),el('span','production-node-detail',detail));track.append(item)}
 art.append(track);return art;
}
function pictureCard(w,s,id,surface='room'){
 const dataLinks=id==='analysis'?analysisLinks(w):[],productionLink=id==='topics'&&snapshot?.topics_status==='ok'?topicActiveJobUrl(w):null,link=productionLink||stageUrl(w,id)||(dataLinks.length===1?dataLinks[0].url:null),multiData=id==='analysis'&&!link&&dataLinks.length>1,b=el(link?'a':'button','zone-item picture-item '+s.visual);b.dataset.workId=w.id;b.dataset.stage=id;if(link){b.href=link;b.target='_blank';b.rel='noopener noreferrer'}else b.type='button';
 const topicCard=id==='topics'&&snapshot?.topics_status==='ok';if(topicCard)b.classList.add('topic-data-card');const nodeSummary=id==='production'?productionNodeSummary(w):topicCard?s.label+' · 选题池：'+topicPoolLabel(w):'';const suffix=nodeSummary&&nodeSummary!==s.label?'，'+nodeSummary:'';b.setAttribute('aria-label',names[ids.indexOf(id)]+'：'+w.title+'，'+s.label+suffix+(productionLink?'，打开对应制作任务':link?'，打开原站对应工作':'，查看只读详情'));b.title=w.title+' · '+s.label+(nodeSummary&&nodeSummary!==s.label?' · '+nodeSummary:'')+(productionLink?' · 打开对应制作任务':link?' · 打开原站':' · 原站直达链接未提供');
 const coverWork=displayCoverWork(w,id),image=coverUrl(coverWork),sourceTopic=id==='topics'&&snapshot?.topics_status==='ok',sourceProduction=id==='production';if(sourceProduction)b.classList.add('production-data-card');const missing=sourceTopic?topicSourceArt(w):sourceProduction?productionSourceArt(w):el('span','picture-empty','暂无封面');let nodeOverlay=null;
 const showMissing=()=>{nodeOverlay?.remove();if(sourceTopic)b.classList.add('topic-source-card');if(sourceProduction)b.classList.add('production-source-card');b.prepend(missing)};
 if(image){
  const img=screenCoverImage(w,id,surface);img.fetchPriority='auto';img.onerror=()=>{img.remove();b.querySelector('.topic-cover-label')?.remove();delete b.dataset.coverOrigin;showMissing()};b.append(img);
  if(sourceTopic&&coverWork.id!==w.id){b.dataset.coverOrigin='linked_video';b.append(el('span','topic-cover-label','关联视频'));b.title+=' · 图像为关联视频封面';b.setAttribute('aria-label',b.getAttribute('aria-label')+'，图像为关联视频封面')}
  if(sourceProduction&&typeof StudioProductionDetail!=='undefined'&&typeof StudioMonitorGlyphs!=='undefined'){
   const detail=StudioProductionDetail.project(w,{sourceAvailable:!feedUnavailable(id)}),nodes=detail.nodes;
   if(detail.fresh&&nodes?.some(n=>['in_progress','awaiting_owner','rework','blocked','failed','paused'].includes(n.state))){
    nodeOverlay=svgEl('svg',{class:'picture-node-overlay',viewBox:'0 0 90 29',preserveAspectRatio:'none'});
    StudioMonitorGlyphs.appendProduction(nodeOverlay,{stages:{production:{nodes}}},{width:90,height:29});b.append(nodeOverlay);
   }
  }
 }else showMissing();
 const status=el('span','picture-status '+s.visual,stageIcon(s));status.setAttribute('aria-hidden','true');if(s.visual==='review'&&s.state==='awaiting_owner'){status.classList.add('owner-review');status.textContent='';const person=svgEl('svg',{viewBox:'0 0 20 20',fill:'none',stroke:'currentColor','stroke-width':'1.8','stroke-linecap':'round'});person.append(svgEl('circle',{cx:10,cy:6,r:3}),svgEl('path',{d:'M4 17c0-3.1 2.5-5.3 6-5.3s6 2.2 6 5.3'}));status.append(person)}if(nodeSummary)b.append(el('span','picture-substage',nodeSummary));if(id==='production'&&(w.production_detail||Object.keys(w.production_workspace?.progress||{}).length)&&typeof StudioProductionDetail!=='undefined'){b.classList.add('has-production-detail');b.append(StudioProductionDetail.render(w,{document,density:'compact',sourceAvailable:!feedUnavailable(id)}))}if(id==='publish'){const marks=platformBadges(w,surface==='focus');if(marks){b.append(marks);if(surface==='focus')b.classList.add('publication-data-card')}}if(id==='analysis'){const chart=sampleChart(w);if(chart)b.append(chart);const strip=samplingStrip(w);if(w.analysis?.kind==='publication_sampling'){b.classList.add('has-sampling');if(strip)b.append(strip);b.append(el('span','sampling-caption',samplingCaption(w)))}if(multiData){b.setAttribute('aria-label',names[ids.indexOf(id)]+'：'+w.title+'，'+s.label+'，选择平台数据页');b.title=w.title+' · '+s.label+' · 选择平台数据页'}}b.append(status,el('span','picture-name',w.title));
 if(!link)b.onclick=()=>{if(multiData){openAnalysisPicker(w);return}rememberWorkReturn(w,id);stage=id;selectedId=w.id;detailFromFocus=Boolean(focusStage);focusStage=null;view='detail';render();requestFresh()};markRecentCard(b);return b
}
function pinnedScreenRow(row){return row.s.activity!==false&&(row.s.visual==='blocked'||['awaiting_owner','rework'].includes(row.s.state))}
function screenWindow(id,cursor=cursors[id]){
 const rows=zoneRows(id),urgent=rows.find(pinnedScreenRow),remainder=urgent?rows.filter(x=>x.w.id!==urgent.w.id):rows,size=urgent?1:2;
 const offset=Math.max(0,Math.min(Math.floor(cursor)||0,Math.max(0,remainder.length-1)));
 return {urgent,remainder,size,offset,shown:[...(urgent?[urgent]:[]),...remainder.slice(offset,offset+size)]};
}
function shownZoneRows(id,cursor=cursors[id]){return screenWindow(id,cursor).shown}
function nextScreenCursor(id,step){
 const q=screenWindow(id);if(q.remainder.length<=q.size)return 0;
 return step>0?(q.offset+q.size>=q.remainder.length?0:q.offset+q.size):(q.offset===0?Math.floor((q.remainder.length-1)/q.size)*q.size:Math.max(0,q.offset-q.size));
}
function captureScreenAnchors(){
 const anchors={};
 for(const id of ids){
  const monitor=[...board.querySelectorAll('.zone-items')].find(n=>n.dataset.stage===id)?.closest('.zone-monitor'),hit=document.querySelector('.screen-hit[data-stage="'+id+'"]');
  const inspecting=board.classList.contains('open')?monitor&&(monitor.matches(':hover')||monitor.contains(document.activeElement)):hit&&(hit.matches(':hover')||hit===document.activeElement);
  if(!snapshot||!cursors[id]&&!inspecting)continue;
  const q=screenWindow(id),visible=q.shown.filter(r=>r!==q.urgent).map(r=>r.w.id),focused=monitor?.contains(document.activeElement)?document.activeElement.closest('.picture-item')?.dataset.workId:null;
  anchors[id]=focused&&visible.includes(focused)?[focused,...visible.filter(key=>key!==focused)]:visible;
 }
 return anchors;
}
function restoreScreenAnchors(anchors){
 for(const id of ids){
  if(feedUnavailable(id)||!anchors[id]){cursors[id]=0;continue}
  const q=screenWindow(id);let offset=-1;for(const key of anchors[id]){offset=q.remainder.findIndex(r=>r.w.id===key);if(offset>=0)break}
  cursors[id]=offset>=0?offset:Math.min(q.offset,Math.floor(Math.max(0,q.remainder.length-1)/q.size)*q.size);
 }
}
function populateZoneRows(items,id){
 items.replaceChildren();
 if(!snapshot){items.append(el('div','zone-empty',refreshing?'正在读取最新数据…':'数据未连接'));return}
 const rows=zoneRows(id);
 if(!rows.length){items.append(el('div','zone-empty',feedUnavailable(id)?feedMissingText(id):'暂无可确认记录'));return}
 for(const {w,s} of shownZoneRows(id))items.append(pictureCard(w,s,id));
 warmNextScreen(id);
}
function holdFocusedScreen(id){return document.documentElement.dataset.candidate==='daza-g'&&Boolean(document.documentElement.dataset.dazaFocus)&&document.documentElement.dataset.dazaAttentionStation===id}
function revealScreenWork(stageId,workId){
 if(document.documentElement.dataset.candidate!=='daza-g')return false;
 if(!ids.includes(stageId)||typeof workId!=='string'||!workId||!snapshot)return false;
 if(!zoneRows(stageId).some(row=>row.w.id===workId))return false;
 const current=screenWindow(stageId);
 if(current.shown.some(row=>row.w.id===workId))return true;
 const index=current.remainder.findIndex(row=>row.w.id===workId);
 if(index<0)return false;
 cursors[stageId]=Math.floor(index/current.size)*current.size;
 const node=[...board.querySelectorAll('.zone-items')].find(item=>item.dataset.stage===stageId);
 if(node)populateZoneRows(node,stageId);
 paintMini(stageId,ids.indexOf(stageId));
 return screenWindow(stageId).shown.some(row=>row.w.id===workId);
}
try{if(globalThis.StudioDazaPreviewHost)globalThis.StudioDazaPreviewHost.revealWork=revealScreenWork}catch{}
function changeScreen(id,step){const q=screenWindow(id);if(q.remainder.length<=q.size)return;
 // Item offsets retain exact identities when insertions change page boundaries.
 // The final unpinned page can contain one work instead of wrapping a duplicate.
 cursors[id]=nextScreenCursor(id,step);
 const node=[...board.querySelectorAll('.zone-items')].find(x=>x.dataset.stage===id);if(node)populateZoneRows(node,id);paintMini(id,ids.indexOf(id))}
function bindScreenBrowse(target,id,surface){
 const canBrowse=()=>{const open=board.classList.contains('open');if(surface==='panorama'?open:!open||view!=='zone'||focusStage)return false;const q=screenWindow(id);return q.remainder.length>q.size};
 const step=direction=>{changeScreen(id,direction);saveNavigationSoon()};
 let wheelDistance=0,wheelAt=0,start=null,swipedAt=0;
 target.addEventListener('wheel',e=>{
  if(e.ctrlKey||e.metaKey||e.altKey||e.shiftKey||!e.deltaY||Math.abs(e.deltaX)>Math.abs(e.deltaY)||!canBrowse()){wheelDistance=0;return}
  e.preventDefault();const now=performance.now(),delta=e.deltaY*(e.deltaMode===1?16:e.deltaMode===2?target.getBoundingClientRect().height:1);
  if(now-wheelAt>400||Math.sign(delta)!==Math.sign(wheelDistance))wheelDistance=0;wheelAt=now;wheelDistance+=delta;
  if(Math.abs(wheelDistance)>=40){step(wheelDistance>0?1:-1);wheelDistance=0}
 },{passive:false});
 target.addEventListener('keydown',e=>{if(e.target===target&&!e.ctrlKey&&!e.metaKey&&!e.altKey&&['ArrowDown','ArrowUp'].includes(e.key)&&canBrowse()){e.preventDefault();step(e.key==='ArrowDown'?1:-1)}});
 target.addEventListener('touchstart',e=>{start=e.touches.length===1&&canBrowse()?e.touches[0].clientY:null;swipedAt=0},{passive:true});
 target.addEventListener('touchmove',e=>{if(e.touches.length!==1){start=null;return}if(start!==null&&canBrowse()&&Math.abs(e.touches[0].clientY-start)>24)e.preventDefault()},{passive:false});
 target.addEventListener('touchend',e=>{const end=e.changedTouches.length===1&&e.touches.length===0?e.changedTouches[0].clientY:null;if(start!==null&&end!==null&&canBrowse()&&Math.abs(end-start)>24){step(end<start?1:-1);swipedAt=performance.now()}start=null},{passive:true});
 target.addEventListener('touchcancel',()=>{start=null;swipedAt=0},{passive:true});
 target.addEventListener('click',e=>{if(swipedAt&&e.detail>0&&performance.now()-swipedAt<700){e.preventDefault();e.stopImmediatePropagation();swipedAt=0}},{capture:true});
}
// The room rotates current production. Its enlarged screen can also browse
// the complete independent workbench feed without changing that room queue.
function productionBrowseScope(){return focusProductionScope==='auto'?(focusStatusFilter!=='all'||currentProductionWorks().length?'current':'completed'):focusProductionScope}
function productionBrowseWorks(scope=productionBrowseScope()){
 if(feedUnavailable('production'))return [];
 if(scope==='current')return currentProductionWorks();
 if(scope==='completed')return completedProductionWorks();
 return snapshot?.production||[];
}
function productionBrowseDescription(){
 const key=productionBrowseScope(),rows=productionBrowseWorks(key),base=({current:'当前制作',completed:'完成记录',all:'全部记录'})[key]+' '+rows.length+' 条';
 if(key==='completed')return base+' · 制作完成不代表已经发布';
 if(key!=='current')return base+' · 包含当前制作与历史记录';
 if(ProductionFilters)return base;
 const states=rows.map(w=>state(w,'production')),owner=states.filter(s=>s.visual==='review'&&s.state==='awaiting_owner').length;
 const parts=[['进行',states.filter(s=>s.visual==='running').length],['待本人',owner],['等待/其他',states.filter(s=>s.visual==='review').length-owner],['异常',states.filter(s=>s.visual==='blocked').length],['未知',states.filter(s=>s.visual==='unknown').length]].filter(x=>x[1]);
 return base+(parts.length?' · '+parts.map(x=>x.join(' ')).join(' · '):'');
}
function focusRows(id){
 const works=id==='production'&&mode.value==='live'?productionBrowseWorks():stageWorks(id);
 return works.map(w=>({w,s:state(w,id)})).sort((a,b)=>compareStageRows(id,a,b));
}
function statusFilterGlyph(key){
 const svg=svgEl('svg',{class:'focus-filter-icon',viewBox:'0 0 20 20',fill:'none',stroke:'currentColor','stroke-width':'1.6','stroke-linecap':'round','stroke-linejoin':'round','aria-hidden':'true'});
 const paths={all:'M3 3h5v5H3z M12 3h5v5h-5z M3 12h5v5H3z M12 12h5v5h-5z',owner:'M13 6a3 3 0 1 1-6 0 3 3 0 0 1 6 0 M4 17c0-3.2 2.4-5.1 6-5.1s6 1.9 6 5.1',rework:'M4 8a6 6 0 1 1 1 7 M4 3v5h5',blocked:'M10 2 18 17H2Z M10 7v4 M10 14v.2',running:'M10 3a7 7 0 1 1-7 7 M10 1v4 M1 10h4',waiting:'M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0 M10 6v4l3 2',done:'M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0 M6 10l3 3 5-6',unknown:'M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0 M7.5 7a2.5 2.5 0 0 1 5 0c0 2-2.5 2-2.5 4 M10 14v.1'};
 paths.unlinked='M10 3v14 M3 10h14 M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0';paths.linked='M8 12 12 8 M6 13l-1 1a3 3 0 0 1-4-4l4-4a3 3 0 0 1 4 0 M14 7l1-1a3 3 0 1 1 4 4l-4 4a3 3 0 0 1-4 0';paths.rejected='M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0 M7 7l6 6 M13 7l-6 6';
 svg.append(svgEl('path',{d:paths[({review:'waiting',due:'waiting',pending:'waiting',historical:'rework',no_plan:'unknown',in_production:'running'})[key]||key]||paths.all}));return svg;
}
function searchGlyph(){const svg=svgEl('svg',{viewBox:'0 0 20 20',fill:'none',stroke:'currentColor','stroke-width':'1.6','stroke-linecap':'round','aria-hidden':'true'});svg.append(svgEl('circle',{cx:8.5,cy:8.5,r:5.5}),svgEl('path',{d:'M13 13l4 4'}));return svg}
function makeStudioSearchButton(place){const b=el('button','sb-btn studio-search-open'+(place==='focus'?' focus-search-open':''));b.type='button';b.setAttribute('aria-label','查找整个 AI 工作区');b.title='查找选题与作品 · Ctrl+K';b.append(searchGlyph());b.onclick=openStudioSearch;return b}
function closeStudioSearch({restoreFocus=true}={}){
 if(!studioSearchOpen)return;studioSearchOpen=false;studioSearchLayer.hidden=true;studioSearchComposing=false;
 if(restoreFocus){const fallback=board.classList.contains('open')?(board.querySelector('.focus-search-open')||document.getElementById('sb-search')):document.querySelector('.topright .studio-search-open');(studioSearchTrigger?.isConnected&&studioSearchTrigger.getClientRects().length?studioSearchTrigger:fallback)?.focus({preventScroll:true})}
 studioSearchSavedFocus=null;
}
function openStudioSearch(event){
 event?.preventDefault();event?.stopPropagation();if(studioSearchOpen){studioSearchInput.focus();return}stashNavigationViewport();studioSearchSavedFocus=navigationFocus();studioSearchTrigger=event?.currentTarget||document.activeElement;closeFannChat();studioSearchOpen=true;studioSearchLayer.hidden=false;studioSearchInput.value=studioSearchQuery;renderStudioSearch();studioSearchInput.focus();requestFresh();
}
function searchStageWork(row,id){const pool=id==='topics'?snapshot?.topics:id==='production'?snapshot?.production:snapshot?.works;const w=(Array.isArray(pool)?pool:[]).find(w=>w.id===row.id);return w?{...w,title:row.title,cover_url:row.cover_url||w.cover_url}:null}
function selectSearchStage(node,key){
 if(!node.enabled||!node.targets.length)return;const wasOpen=board.classList.contains('open'),previous=wasOpen&&focusStage&&!analysisPickerId?{stage:focusStage,scope:focusProductionScope,status:focusStatusFilter,query:focusQuery,limit:focusLimit,changeSelection:focusChangeSelection,scrollTop:board.querySelector('.focus-screen')?.scrollTop||0}:null;
 closeStudioSearch();if(!wasOpen)open(node.stage);openFocus(node.stage,{locatedKey:node.targets.length===1?node.targets[0]:null,changeSelection:{kind:'related',keys:node.targets,traceOrigin:key,stage:node.stage,associationAvailable:node.available,associationComplete:node.association_complete},returnTo:previous,refresh:wasOpen});
}
function searchReadingAnchor(results,viewport,active,reset){
 if(reset)return null;const bounds=viewport.getBoundingClientRect(),entries=[...results.querySelectorAll('.studio-search-result')],visible=n=>{const r=n?.getBoundingClientRect();return r&&r.bottom>bounds.top&&r.top<bounds.bottom};
 const focused=active?.closest?.('.studio-search-result'),hovered=entries.find(n=>n.matches(':hover')&&visible(n)),anchor=visible(focused)?focused:hovered|| (viewport.scrollTop>0?entries.find(visible):null);
 return anchor?{key:anchor.dataset.searchKey,offset:anchor.getBoundingClientRect().top-bounds.top}:null;
}
function renderStudioSearch({reset=false}={}){
 if(!studioSearchOpen||!studioSearchLayer)return;const results=studioSearchLayer.querySelector('.studio-search-results'),viewport=studioSearchLayer.querySelector('.studio-search-content'),status=studioSearchLayer.querySelector('.studio-search-status'),counter=studioSearchLayer.querySelector('.studio-search-count'),more=studioSearchLayer.querySelector('.studio-search-more'),retry=studioSearchLayer.querySelector('.studio-search-retry');
 const active=document.activeElement,oldResult=active?.closest?.('.studio-search-result'),focusedKey=oldResult?.dataset.searchKey,traceStage=active?.dataset?.traceStage,wasCard=active?.classList.contains('picture-item'),scroll=viewport.scrollTop,mask=['pipeline','topics','production'].map(k=>FeedState.get(snapshot,k).known).join(':');
 const readingAnchor=searchReadingAnchor(results,viewport,active,reset);
 if(!globalThis.StudioSearch){status.textContent='查找组件尚未加载，请刷新页面。';results.replaceChildren();return}
 if(!studioSearchIndex||studioSearchSnapshot!==snapshot||studioSearchIndexMode!==mode.value||studioSearchFeedMask!==mask){studioSearchIndex=StudioSearch.create(snapshot,{mode:mode.value});studioSearchSnapshot=snapshot;studioSearchIndexMode=mode.value;studioSearchFeedMask=mask}
 let found=studioSearchIndex.find(studioSearchQuery,{limit:studioSearchLimit});
 const keepKeys=[...new Set([focusedKey,readingAnchor?.key].filter(Boolean))];
 if(keepKeys.some(key=>!found.rows.some(row=>row.key===key))&&found.matched_count>studioSearchLimit){
  const full=studioSearchIndex.find(studioSearchQuery,{limit:found.matched_count}),last=Math.max(...keepKeys.map(key=>full.rows.findIndex(row=>row.key===key)));
  if(last>=studioSearchLimit){studioSearchLimit=Math.ceil((last+1)/12)*12;found={...full,rows:full.rows.slice(0,studioSearchLimit)}}
 }
 const available=studioSearchIndex.view.available,feeds=found.feeds,traceIndex=globalThis.StudioWorkTrace?.fromView(studioSearchIndex.view);studioSearchLayer.setAttribute('aria-busy',String(mode.value==='live'&&refreshing));studioSearchLayer.querySelector('.studio-search-panel').dataset.count=String(found.rows.length);
 const sourceNote=[feeds.topics.known?'选题 '+found.raw_counts.topics:'选题暂不可用',!feeds.production.known&&!feeds.pipeline.known?'作品来源暂不可用':(feeds.production.known&&feeds.pipeline.known?'作品 ':'已知作品 ')+found.raw_counts.works,!feeds.production.known?'制作暂不可用':'',!feeds.pipeline.known?'归仓/发布/分析暂不可用':''].filter(Boolean).join(' · ');
 status.textContent=mode.value==='demo'?'模拟演示 · 非真实数据':refreshing?(snapshot?'正在更新，暂保留上次读取的结果':'正在读取最新选题与作品…'):available?sourceNote:'本次未能读取工作区数据，范围未知';
 counter.textContent=!available?'':studioSearchQuery.trim()?'匹配 '+found.matched_count+' · 展示 '+found.rows.length:'当前关注与近期 · 展示 '+found.rows.length;retry.hidden=mode.value!=='live'||refreshing||available;more.hidden=!available||found.matched_count<=studioSearchLimit;results.replaceChildren();
 if(!available)results.append(el('p','studio-search-empty',refreshing?'正在读取工作区数据…':'暂时无法确认任务，请重新读取。'));
 else if(!found.rows.length)results.append(el('p','studio-search-empty','当前可查来源中没有匹配的选题或作品。'+(['pipeline','production','topics'].some(k=>!feeds[k].known)?'部分来源暂不可用，不能确认其中是否存在此工作。':'')));
 for(const row of found.rows){const id=row.primary_stage,w=searchStageWork(row,id);if(!w)continue;const card=pictureCard(w,state(w,id),id,'search');const original=card.onclick;if(original)card.onclick=e=>{closeStudioSearch();if(!board.classList.contains('open'))open(id,{refresh:false});original(e)};const entry=workTraceEntry(card,row.key,traceIndex,selectSearchStage),wrap=el('article','studio-search-result');wrap.dataset.searchKey=row.key;wrap.append(entry);if(row.matched_title!==row.title){const alias=el('small','studio-search-alias','匹配名称：'+row.matched_title);alias.title=alias.textContent;wrap.append(alias)}results.append(wrap)}
 if(focusedKey){const entry=[...results.querySelectorAll('.studio-search-result')].find(n=>n.dataset.searchKey===focusedKey),target=traceStage?[...entry?.querySelectorAll('.work-trace-node')||[]].find(n=>n.dataset.traceStage===traceStage&&!n.disabled):wasCard?entry?.querySelector('.picture-item'):null;(target||studioSearchInput).focus({preventScroll:true})}else if(active===more&&more.hidden||active===retry&&retry.hidden)studioSearchInput.focus({preventScroll:true});viewport.scrollTop=reset?0:scroll;
 if(readingAnchor){const anchor=[...results.querySelectorAll('.studio-search-result')].find(n=>n.dataset.searchKey===readingAnchor.key);if(anchor)viewport.scrollTop+=anchor.getBoundingClientRect().top-viewport.getBoundingClientRect().top-readingAnchor.offset}
}
function setupStudioSearch(){
 style.textContent+=`
.studio-search-open{display:inline-grid;place-items:center;padding:8px!important;min-width:36px;flex:none}.studio-search-open svg{width:18px;height:18px}.studio-search-layer[hidden]{display:none}.studio-search-layer{position:fixed;inset:0;z-index:60;background:#021116c7;backdrop-filter:blur(12px);display:flex;align-items:flex-start;justify-content:center;padding:clamp(18px,6vh,64px) 18px;overflow:auto;overscroll-behavior:contain}.studio-search-panel{width:min(100%,1040px);max-height:calc(100dvh - 100px);display:flex;flex-direction:column;overflow:hidden;border:1px solid #b59c6b99;border-radius:12px;background:linear-gradient(145deg,#103137f5,#061b22fa);box-shadow:0 24px 90px #00131bc9}.studio-search-header{display:flex;align-items:center;gap:12px;padding:16px 20px;border-bottom:1px solid #a9cfc32e}.studio-search-header>svg{width:22px;height:22px;flex:none;color:#d8c18e}.studio-search-input{flex:1;min-width:0;background:transparent;border:0;color:#eef9f1;padding:8px 0;font:inherit;font-size:18px;outline:none}.studio-search-input::placeholder{color:#94afa8}.studio-search-close{border:1px solid #88a99b55;border-radius:5px;background:#0b2b31;color:#d7eade;padding:6px 10px;font:inherit;font-size:13px;cursor:pointer}.studio-search-meta{display:flex;align-items:center;flex-wrap:wrap;gap:8px 18px;padding:10px 20px;color:#a6c5ba;font-size:11px;line-height:1.5}.studio-search-status{flex:1;min-width:160px}.studio-search-count{color:#d8c591;font-variant-numeric:tabular-nums}.studio-search-content{min-height:0;overflow:auto;overscroll-behavior:contain;padding:4px 20px 20px}.studio-search-results{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:16px}.studio-search-result{min-width:0;margin:0}.studio-search-results .picture-item{height:auto;aspect-ratio:16/10;min-width:0;flex:none}.studio-search-results .picture-name{left:9px;right:9px;bottom:9px;font-size:13px;line-height:1.4;-webkit-line-clamp:2}.studio-search-results .picture-status{width:24px;height:24px;top:7px;right:7px}.studio-search-results .has-production-detail .picture-name{bottom:55px}.studio-search-results .has-sampling .picture-name{bottom:39px}.studio-search-results .sample-chart{display:none}.studio-search-results .picture-substage{font-size:10px}.studio-search-alias{display:block;margin-top:5px;color:#a7bcae;font-size:10px;white-space:nowrap;text-overflow:ellipsis;overflow:hidden}.studio-search-empty{grid-column:1/-1;min-height:100px;margin:0;display:grid;place-items:center;padding:30px 15px;line-height:1.7;color:#b8d0c2;text-align:center;font-size:13px}.studio-search-more{display:block;margin:20px auto 0}.studio-search-more[hidden]{display:none}.studio-search-layer button:focus-visible,.studio-search-layer a:focus-visible{outline:2px solid #efd297;outline-offset:3px}.studio-search-retry{font:inherit;font-size:11px;color:#f3d3a1;border:1px solid #a68a5866;border-radius:4px;background:#463c28;cursor:pointer;padding:4px 8px}.studio-search-heading{position:absolute;clip-path:inset(50%);height:1px;width:1px;overflow:hidden;white-space:nowrap}.studio-search-layer .work-trace-name{font-size:10px}
.studio-search-panel[data-count="0"],.studio-search-panel[data-count="1"]{width:min(100%,620px)}.studio-search-panel[data-count="2"]{width:min(100%,780px)}.studio-search-panel[data-count="1"] .studio-search-results{grid-template-columns:minmax(0,1fr)}.studio-search-panel[data-count="2"] .studio-search-results{grid-template-columns:repeat(2,minmax(0,1fr))}
@media(max-width:760px){.studio-search-results{grid-template-columns:repeat(2,minmax(0,1fr))}.studio-search-panel{max-height:calc(100dvh - 40px)}.studio-search-layer{padding:20px 12px}.studio-search-header{padding:12px 15px}.studio-search-meta{padding:8px 15px}.studio-search-content{padding:4px 15px 15px}.studio-search-input{font-size:16px}}
@media(max-width:480px){.studio-search-results,.studio-search-panel[data-count="2"] .studio-search-results{grid-template-columns:minmax(0,1fr)}.focus-controls{flex-wrap:wrap}.focus-controls>.focus-search{flex:1 1 calc(100% - 50px)}.studio-search-meta{gap:5px}.studio-search-status{flex-basis:100%}}
`;
 studioSearchLayer=el('section','studio-search-layer');studioSearchLayer.hidden=true;studioSearchLayer.setAttribute('role','dialog');studioSearchLayer.setAttribute('aria-modal','true');studioSearchLayer.setAttribute('aria-labelledby','studio-search-title');studioSearchLayer.innerHTML='<div class="studio-search-panel"><h2 id="studio-search-title" class="studio-search-heading">查找怎么用好 AI 工作区</h2><header class="studio-search-header"><input class="studio-search-input" type="search" maxlength="200" aria-label="查找整个工作区的选题或作品" placeholder="搜索选题或作品名称…" autocomplete="off"><button class="studio-search-close" type="button" aria-label="关闭全工作区查找">Esc</button></header><div class="studio-search-meta"><span class="studio-search-status" role="status"></span><span class="studio-search-count"></span><button class="studio-search-retry" type="button" hidden>重新读取</button></div><div class="studio-search-content"><div class="studio-search-results"></div><button class="sb-btn studio-search-more" type="button" hidden>加载更多</button></div></div>';document.body.append(studioSearchLayer);studioSearchLayer.querySelector('header').prepend(searchGlyph());studioSearchInput=studioSearchLayer.querySelector('input');studioSearchLayer.querySelector('.studio-search-close').onclick=()=>closeStudioSearch();studioSearchLayer.querySelector('.studio-search-retry').onclick=requestFresh;studioSearchLayer.querySelector('.studio-search-more').onclick=()=>{const before=studioSearchLayer.querySelectorAll('.studio-search-result').length;studioSearchLimit+=12;renderStudioSearch();if(studioSearchLayer.querySelector('.studio-search-more').hidden)(studioSearchLayer.querySelectorAll('.studio-search-result .picture-item')[before]||studioSearchInput).focus()};studioSearchLayer.onclick=e=>{if(e.target===studioSearchLayer)closeStudioSearch()};
 const update=()=>{studioSearchQuery=studioSearchInput.value;studioSearchLimit=12;renderStudioSearch({reset:true})};studioSearchInput.addEventListener('compositionstart',()=>{studioSearchComposing=true});studioSearchInput.addEventListener('compositionend',()=>{studioSearchComposing=false;update()});studioSearchInput.oninput=e=>{if(!e.isComposing&&!studioSearchComposing)update()};
 const top=makeStudioSearchButton('top');document.querySelector('.topright').prepend(top);const room=makeStudioSearchButton('room');room.id='sb-search';$('sb-cycle').before(room);
 document.addEventListener('keydown',e=>{if(document.querySelector('dialog[open]'))return;if((e.ctrlKey||e.metaKey)&&!e.altKey&&e.key.toLowerCase()==='k'&&!e.isComposing){e.preventDefault();e.stopImmediatePropagation();openStudioSearch();return}if(!studioSearchOpen)return;if(e.key==='Escape'){e.stopImmediatePropagation();if(!e.isComposing&&!studioSearchComposing){e.preventDefault();closeStudioSearch()}return}if(e.key==='Tab'){const controls=[...studioSearchLayer.querySelectorAll('button,a,input')].filter(n=>!n.disabled&&!n.hidden&&n.getClientRects().length),first=controls[0],last=controls.at(-1);if(e.shiftKey&&document.activeElement===first){e.preventDefault();last.focus()}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus()}}},true);
}
function openFocus(id,{locatedKey=null,changeSelection=null,refresh=true,returnTo=null,statusFilter='all',query='',productionScope='auto'}={}){workReturnContext=null;analysisPickerId=null;focusStage=id;focusLocatedKey=locatedKey;focusChangeSelection=changeSelection;focusLocateReturn=returnTo;focusProductionScope=locatedKey||changeSelection?'all':['current','completed','all'].includes(productionScope)?productionScope:'auto';focusStatusFilter=WorkflowFilters?.has(id,statusFilter)?statusFilter:'all';focusLimit=24;focusQuery=typeof query==='string'?query.slice(0,200):'';focusComposing=false;focusRedraw=null;stage=id;render();if(refresh)requestFresh();fannFollow(id);board.querySelector('.focus-locate-clear,.focus-close')?.focus()}
function clearFocusLocation(){
 const previous=focusLocateReturn;focusLocatedKey=null;focusLocateReturn=null;focusChangeSelection=previous?.changeSelection||null;
 if(previous){focusStage=previous.stage;stage=previous.stage;focusProductionScope=previous.scope;focusStatusFilter=previous.status;focusQuery=previous.query;focusLimit=previous.limit}else{focusProductionScope=focusStage==='production'?'all':'auto';focusStatusFilter='all';focusQuery='';focusLimit=24}
 render();const panel=board.querySelector('.focus-screen'),card=previous?.focusedKey?[...panel?.querySelectorAll('.picture-item')||[]].find(n=>(focusStage==='topics'?'topic:':'work:')+n.dataset.workId===previous.focusedKey):null;(card||board.querySelector('.focus-search'))?.focus({preventScroll:true});if(panel&&Number.isFinite(previous?.scrollTop))panel.scrollTop=previous.scrollTop;requestFresh();
}
function traceWorkNode(node,key){
 if(!node.enabled||!node.targets.length||mode.value!=='live')return;
 const previous=(focusLocatedKey||focusChangeSelection)&&focusLocateReturn?focusLocateReturn:{stage:focusStage,scope:focusProductionScope,status:focusStatusFilter,query:focusQuery,limit:focusLimit,changeSelection:focusChangeSelection,scrollTop:board.querySelector('.focus-screen')?.scrollTop||0,focusedKey:key};
 openFocus(node.stage,{locatedKey:node.targets.length===1?node.targets[0]:null,changeSelection:{kind:'related',keys:node.targets,traceOrigin:key,stage:node.stage,associationAvailable:node.available,associationComplete:node.association_complete},returnTo:previous});
}
function reconcileTraceSelection(){
 const selection=focusChangeSelection;if(!selection?.traceOrigin||!snapshot||!globalThis.StudioWorkTrace)return;
 const node=StudioWorkTrace.create(snapshot).trace(selection.traceOrigin).find(n=>n.stage===selection.stage);
 selection.keys=node?.targets||[];selection.associationAvailable=Boolean(node?.available&&(node.association_complete||selection.keys.length));selection.associationComplete=node?.association_complete??false;focusLocatedKey=selection.keys.length===1?selection.keys[0]:null;
}
function workTraceEntry(card,key,traceIndex,onTrace=traceWorkNode){
 const nodes=traceIndex?.trace(key);if(!nodes?.length)return card;
 const entry=el('div','focus-work-entry'),rail=el('nav','work-trace');rail.setAttribute('aria-label',(card.querySelector('.picture-name')?.textContent||'这条作品')+' · 各环节进度');
 for(const node of nodes){const b=el('button','work-trace-node '+node.visual);b.type='button';b.dataset.traceOrigin=key;b.dataset.traceStage=node.stage;b.disabled=!node.enabled;if(node.stage===focusStage)b.setAttribute('aria-current','step');
  const detail=node.name+'：'+node.label+(node.targets.length>1?'；关联 '+node.targets.length+' 条':'')+(node.observed_at?'；读取 '+time(node.observed_at):'');b.title=detail;b.setAttribute('aria-label','追踪'+detail);
  const dot=el('span','work-trace-dot',node.symbol||({done:'✓',blocked:'!',review:'•',running:'◌',unknown:'?'})[node.visual]||'?');dot.setAttribute('aria-hidden','true');const name=el('span','work-trace-name',node.name);if(node.targets.length>1)name.append(el('b','work-trace-count',String(node.targets.length)));b.append(dot,name);b.onclick=()=>onTrace(node,key);rail.append(b)}
 entry.append(card,rail);return entry;
}
function renderFocus(){
 const panel=el('section','focus-screen');panel.dataset.stage=focusStage;panel.setAttribute('role','dialog');panel.setAttribute('aria-modal','true');panel.setAttribute('aria-label',names[ids.indexOf(focusStage)]+'图形浏览');
 const picking=focusStage==='analysis'&&analysisPickerId!==null,work=picking?snapshot?.works?.find(w=>w.id===analysisPickerId):null;
 const head=el('header','focus-header'),heading=el('div'),subtitle=el('div','focus-sub'),matchCount=el('div','focus-match');
 heading.append(el('div','focus-stage',picking?'平台数据 / 来源直达':'工作屏 / 图形浏览'),el('h3','',picking?(work?.title||'读取对应作品…'):names[ids.indexOf(focusStage)]),subtitle,matchCount);
 const productionBrowsing=focusStage==='production'&&mode.value==='live',scopeNames={current:'当前制作',completed:'完成记录',all:'全部记录'};
 const updateSubtitle=()=>{const batch=focusChangeSelection?.kind==='batch',feedTime=focusStage==='topics'&&snapshot?.topics_status==='ok'?snapshot.topics_observed_at:focusStage==='production'&&snapshot?.production_status==='ok'?snapshot.production_observed_at:FeedState.get(snapshot,'pipeline').observed_at;subtitle.textContent=snapshot?(picking?'选择对应平台的数据页':batch?'本批 '+focusChangeSelection.keys.length+' 条 · '+(feedUnavailable(focusStage)?feedMissingText(focusStage):'各状态按本批统计'):feedUnavailable(focusStage)?feedMissingText(focusStage):productionBrowsing?productionBrowseDescription():countText(counts(focusStage),focusStage))+' · '+(mode.value==='demo'?'模拟演示':'只读 · '+time(feedTime)):(refreshing?'正在读取最新数据…':'数据未连接 · 状态未知')};
 updateSubtitle();
 const buttons=el('div','focus-controls'),back=el('button','sb-btn focus-close',picking?(workReturnContext?.fromFocus===false?'返回工作区':'返回分析屏'):'返回工作区');back.type='button';back.onclick=()=>{if(picking){returnFromWork();return}const old=focusStage;focusStage=null;focusLocatedKey=null;focusLocateReturn=null;focusChangeSelection=null;fannRelease();render();requestFresh();board.querySelector('.zone-plaque[data-stage="'+old+'"]')?.focus()};
 let search=null;
 if(!picking){search=el('input','focus-search');search.type='search';search.maxLength=200;search.placeholder='查找作品';search.setAttribute('aria-label','查找当前工作屏作品');search.value=focusQuery;search.addEventListener('compositionstart',()=>{focusComposing=true});search.addEventListener('compositionend',()=>{focusComposing=false;focusQuery=search.value;focusLocatedKey=null;if(focusChangeSelection?.kind!=='batch')focusLocateReturn=null;focusLimit=24;focusRedraw?.()});search.onblur=()=>{if(focusComposing){focusComposing=false;focusQuery=search.value;focusLocatedKey=null;if(focusChangeSelection?.kind!=='batch')focusLocateReturn=null;focusLimit=24;focusRedraw?.()}};search.oninput=e=>{if(focusComposing||e.isComposing)return;focusQuery=search.value;focusLocatedKey=null;if(focusChangeSelection?.kind!=='batch')focusLocateReturn=null;focusLimit=24;focusRedraw?.()};buttons.append(search)}
 const askFann=el('button','sb-btn focus-ask','✳ 问 Fann');askFann.type='button';askFann.setAttribute('aria-label','询问 Fann 当前工作屏');askFann.title='带着当前工作屏、范围和搜索结果提问';askFann.onclick=openFannChat;buttons.append(askFann);
 buttons.insertBefore(makeStudioSearchButton('focus'),askFann);
 const reload=el('button','sb-btn focus-refresh','↻');reload.type='button';reload.setAttribute('aria-label','刷新当前工作屏');reload.title='读取此刻的最新进度';reload.onclick=()=>refresh.click();buttons.append(reload,back);head.append(heading,buttons);panel.append(head);
 if(picking){focusRedraw=null;const destinations=el('div','analysis-destinations');if(!snapshot)destinations.append(el('p','focus-empty',refreshing?'正在读取最新数据…':'数据未连接'));else if(feedUnavailable('analysis'))destinations.append(el('p','focus-empty',feedMissingText('analysis')));else if(!work)destinations.append(el('p','focus-empty','本次来源未返回这条作品，请返回分析屏查看最新记录。'));else{const links=analysisLinks(work);if(links.length)links.forEach(link=>destinations.append(analysisDestination(link,work)));else destinations.append(el('p','focus-empty','本次来源未提供对应平台的数据页入口。'))}panel.append(destinations);content.append(panel);return}
 const scopeButtons=[];
 if(productionBrowsing){
  const scopes=el('nav','focus-production-scope');scopes.setAttribute('aria-label','制作记录范围');
  for(const key of ['current','completed','all']){
   const b=el('button','focus-scope');b.type='button';b.dataset.productionScope=key;
   const icon=el('span','scope-icon',key==='current'?'◌':key==='completed'?'✓':'▦');icon.setAttribute('aria-hidden','true');
   const count=el('b','scope-count');b.append(icon,el('span','',scopeNames[key]),count);b.onclick=()=>{focusProductionScope=key;if(focusChangeSelection?.kind!=='batch'){focusChangeSelection=null;focusLocateReturn=null}focusLocatedKey=null;focusStatusFilter='all';focusLimit=24;focusRedraw?.();panel.scrollTop=0};scopes.append(b);scopeButtons.push({key,b,count});
  }
  panel.append(scopes);
 }
 const filterButtons=[];let filterStrip=null;
 const filterStageSupported=mode.value==='live'&&WorkflowFilters?.definitions(focusStage).length>0;
 if(filterStageSupported){
  const filters=el('nav','focus-status-filters');filterStrip=filters;filters.setAttribute('aria-label',(productionBrowsing?'制作':names[ids.indexOf(focusStage)])+'状态筛选，状态标记可重叠');filters.title='同一任务可能具有多种状态标记；各标记的数量不能相加。';
  for(const item of WorkflowFilters.definitions(focusStage)){
   const b=el('button','focus-filter');b.type='button';b.dataset.statusFilter=item.key;const count=el('b','filter-count');
   b.append(statusFilterGlyph(item.key),el('span','',item.label),count);b.onclick=()=>{focusStatusFilter=item.key;focusLocatedKey=null;if(focusChangeSelection?.kind!=='batch')focusLocateReturn=null;focusLimit=24;focusRedraw?.();panel.scrollTop=0};filters.append(b);filterButtons.push({key:item.key,b,count});
  }
  filters.append(recentButton(focusStage,focusChangeSelection?.kind==='batch'?focusChangeSelection.keys:null));panel.append(filters);
 }
 const location=el('div','focus-location'),locationText=el('span'),clearLocation=el('button','sb-btn focus-locate-clear',focusLocateReturn?'返回原浏览范围':'查看此屏全部作品');clearLocation.type='button';clearLocation.onclick=clearFocusLocation;location.append(locationText,clearLocation);location.hidden=!focusLocatedKey&&!focusChangeSelection;panel.append(location);
 const overviewSlot=el('div','focus-overview-slot'),grid=el('div','focus-grid'),more=el('button','sb-btn focus-load','加载更多');more.type='button';panel.append(overviewSlot,grid,more);
 focusRedraw=()=>{if(!panel.isConnected)return;reconcileTraceSelection();updateSubtitle();for(const {key,b,count}of scopeButtons){b.setAttribute('aria-pressed',String(key===productionBrowseScope()));b.disabled=feedUnavailable('production');count.textContent=b.disabled?'—':String(productionBrowseWorks(key).filter(w=>focusChangeSelection?.kind!=='batch'||focusChangeSelection.keys.includes('work:'+w.id)).length)}overviewSlot.replaceChildren();if(focusStage==='analysis'&&snapshot){const overview=samplingOverviewNode(focusChangeSelection?.kind==='batch'?focusChangeSelection.keys:null);if(overview)overviewSlot.append(overview)}
  const traceUnavailable=focusChangeSelection?.traceOrigin&&focusChangeSelection.associationAvailable===false,selectedKeys=focusChangeSelection?new Set(focusChangeSelection.keys):null,fullRows=focusRows(focusStage),allRows=selectedKeys?fullRows.filter(({w})=>selectedKeys.has((focusStage==='topics'?'topic:':'work:')+w.id)):fullRows,query=focusQuery.trim().toLocaleLowerCase(),searched=query?allRows.filter(({w})=>workTitleMatches(w,query,focusStage)):allRows;
  if(filterStrip)filterStrip.hidden=productionBrowsing&&productionBrowseScope()==='completed';
  const tagCounts=filterButtons.length?WorkflowFilters.counts(focusStage,searched.map(r=>r.s)):null;
  for(const {key,b,count}of filterButtons){const missing=feedUnavailable(focusStage)||traceUnavailable;b.disabled=missing;b.setAttribute('aria-pressed',String(key===focusStatusFilter));count.textContent=missing?'—':String(tagCounts[key]);b.hidden=key!=='all'&&key!==focusStatusFilter&&(missing||!tagCounts[key]);}
  const statusFiltering=filterStageSupported&&focusStatusFilter!=='all',filtered=statusFiltering?searched.filter(({s})=>WorkflowFilters.matches(focusStage,s,focusStatusFilter)):searched,rows=focusLocatedKey?filtered.filter(({w})=>(focusStage==='topics'?'topic:':'work:')+w.id===focusLocatedKey):filtered;
  const related=focusChangeSelection?.kind==='related',batch=focusChangeSelection?.kind==='batch',batchSourceRows=batch&&!feedUnavailable(focusStage)?(productionBrowsing?productionBrowseWorks('all'):stageWorks(focusStage)):null,batchSourceCount=batchSourceRows?new Set(batchSourceRows.filter(w=>selectedKeys.has((focusStage==='topics'?'topic:':'work:')+w.id)).map(w=>w.id)).size:null;location.hidden=!focusLocatedKey&&!focusChangeSelection;locationText.textContent=traceUnavailable?'关联来源暂不可用或未返回起点记录，当前关联范围未知':focusLocatedKey?(feedUnavailable(focusStage)?'数据暂不可用，已保留定位目标':refreshing?'正在核对定位作品的最新记录…':rows.length?'已定位：'+rows[0].w.title:'本次来源未返回这条作品，可刷新重试或返回浏览'):focusChangeSelection?(batch?'本批 '+focusChangeSelection.keys.length+' 条 · '+(batchSourceCount===null?'本环节数据暂不可用，成员范围已保留':'本次来源可确认 '+batchSourceCount+' 条'+(batchSourceCount<focusChangeSelection.keys.length?' · '+(focusChangeSelection.keys.length-batchSourceCount)+' 条本次未返回本环节记录':'')):(related?'已知关联作品':'读取变化中的作品')+' · 本次来源可确认 '+allRows.length+'/'+focusChangeSelection.keys.length+' 条'):'';
  if(focusChangeSelection?.traceOrigin&&!traceUnavailable&&!focusChangeSelection.associationComplete)locationText.textContent+=' · 仅已知关联，关联信息未齐';
  const indirect=query?rows.filter(({w})=>!(w.title||'').normalize('NFKC').toLocaleLowerCase().includes(query.normalize('NFKC'))).length:0;
  matchCount.textContent=!feedUnavailable(focusStage)&&!traceUnavailable&&(query||statusFiltering||focusLocatedKey||focusChangeSelection)?(focusLocatedKey?'已定位 ':focusChangeSelection?(batch?'本批记录 ':related?'关联记录 ':'变化记录 '):'找到 ')+rows.length+' / '+(batch?focusChangeSelection.keys.length:allRows.length)+' 条'+(indirect?' · '+indirect+' 条匹配关联名称':''):'';
  const traceIndex=mode.value==='live'&&snapshot&&globalThis.StudioWorkTrace?StudioWorkTrace.create(snapshot):null;grid.replaceChildren();delete grid.dataset.density;delete grid.dataset.count;if(['production','archive','publish','analysis'].includes(focusStage)&&rows.length>0&&rows.length<=4){grid.dataset.density='few';grid.dataset.count=String(rows.length)}
  if(!snapshot)grid.append(el('p','focus-empty',refreshing?'正在读取最新数据…':'数据未连接，请返回全景检查只读服务。'));
  else if(!rows.length){
   grid.append(el('p','focus-empty',traceUnavailable?'当前无法确认这条起点记录的关联范围，请刷新重试或返回原浏览范围。':feedUnavailable(focusStage)?feedMissingText(focusStage):focusLocatedKey?'当前来源没有这条作品的对应记录。':focusChangeSelection&&!query&&!statusFiltering?(batch?'本批记录':related?'这些关联记录':'这些变化记录')+'本次没有可显示的对应作品。':statusFiltering?(query?'当前搜索结果':'当前范围')+'没有“'+WorkflowFilters.label(focusStage,focusStatusFilter)+'”任务':query?'没有匹配的作品':productionBrowsing&&productionBrowseScope()==='current'?'当前没有制作任务':productionBrowsing&&productionBrowseScope()==='completed'?'暂无完成记录':'暂无可确认的环节记录。'));
   if(statusFiltering&&!feedUnavailable(focusStage)){const reset=el('button','sb-btn focus-filter-reset','清除状态筛选');reset.type='button';reset.onclick=()=>{focusStatusFilter='all';focusLimit=24;focusRedraw?.();panel.querySelector('[data-status-filter=all]')?.focus()};grid.append(reset)}
   if(productionBrowsing&&query&&!searched.length&&!feedUnavailable('production')){
    const alternative=productionBrowseScope()==='current'?'completed':'all';
    const matches=productionBrowseWorks(alternative).filter(w=>(!batch||selectedKeys.has('work:'+w.id))&&workTitleMatches(w,query,focusStage));
    if(matches.length){const jump=el('button','sb-btn focus-scope-jump','在'+scopeNames[alternative]+'中查看 '+matches.length+' 条匹配作品');jump.type='button';jump.onclick=()=>{focusProductionScope=alternative;focusStatusFilter='all';focusLimit=24;focusRedraw?.();search?.focus({preventScroll:true})};grid.append(jump)}
   }
  }else rows.slice(0,focusLimit).forEach(({w,s})=>{const card=pictureCard(w,s,focusStage,'focus');if(focusLocatedKey)card.classList.add('is-located');const matched=query?matchedWorkTitle(w,query,focusStage):null;if(matched&&matched!==w.title){card.title+=' · 关联名称：'+matched;card.setAttribute('aria-label',card.getAttribute('aria-label')+'，匹配关联名称：'+matched)}grid.append(workTraceEntry(card,(focusStage==='topics'?'topic:':'work:')+w.id,traceIndex))});more.hidden=rows.length<=focusLimit;updateFannViewLabel();queueNavigation();
 };
 more.onclick=()=>{focusLimit+=24;focusRedraw?.();if(!more.hidden)more.focus({preventScroll:true})};content.append(panel);focusRedraw();
}
function renderZone(){
 const wrap=el('div','zone-wrap'), viewport=el('div','zone-viewport'),scene=el('div','zone-scene');scene.setAttribute('aria-hidden','true');viewport.append(scene);
 const inner=el('div','zone-inner'),screens=el('div','zone-screens');
 ids.forEach((id,i)=>{const plaque=el('button','zone-plaque',['选题','制作','归仓','发布','分析'][i]);plaque.type='button';plaque.dataset.stage=id;plaque.setAttribute('aria-label','放大'+names[i]+'工作屏');plaque.onclick=()=>openFocus(id);inner.append(plaque)});
 inner.append(roomAttention());
 ids.forEach((id,i)=>{
  const c=counts(id),kind=!snapshot||feedUnavailable(id)?'unknown':c.blocked?'blocked':c.review?'review':c.running?'running':c.unknown?'unknown':c.done?'done':'unknown';
  const monitor=el('article','zone-monitor '+kind+(stage===id?' selected':''));monitor.setAttribute('aria-label',names[i]+'工作屏，'+(snapshot?(feedUnavailable(id)?feedMissingText(id):countText(c,id)):'数据未知')+'；点击空白处放大，滚轮浏览');monitor.tabIndex=0;
  monitor.addEventListener('click',e=>{if(!e.target.closest('button,a'))openFocus(id)});monitor.addEventListener('keydown',e=>{if(e.target===monitor&&(e.key==='Enter'||e.key===' ')){e.preventDefault();openFocus(id)}});
  bindScreenBrowse(monitor,id,'room');
  const changeButton=recentButton(id);monitor.append(changeButton);let items=el('div','zone-items');items.dataset.stage=id;populateZoneRows(items,id);monitor.append(items);
  if(snapshot&&feedUnavailable(id)&&zoneRows(id).length)monitor.append(el('span','zone-hint',feedMissingText(id)));
  screens.append(monitor)
 });inner.append(screens);viewport.append(inner,fannRoom);fannApply(fannStage,true);const frame=el('div','zone-frame');frame.append(viewport);wrap.append(frame);content.append(wrap);
 // Re-insertion cancels CSS transitions; restore the measured position after
 // connecting the new scene, then continue toward the actual current target.
 if(['turn','walk'].includes(fannRoom.dataset.motion)&&fannRebuildFrom!=null&&!window.matchMedia('(prefers-reduced-motion: reduce)').matches){
  const destination=fannRoom.style.left,remaining=fannRemainingNow();
  fannRoom.style.transition='none';fannRoom.style.left=fannRebuildFrom+'%';
  fannRoom.getBoundingClientRect();
  fannRoom.style.setProperty('--fann-room-duration',remaining+'ms');
  fannRoom.style.removeProperty('transition');fannRoom.style.left=destination;
  // Force creation of the transition before pausing it in a paused scene.
  fannRoom.getBoundingClientRect();
  if(fannDeparturePending){StudioFannTravelTiming.holdPositionTransitions([fannRoom],{atStart:true});StudioFannTravelTiming.holdPositionTransitions([fannMini])}
  if(fannPaused())fannPauseMotion();
 }
 fannRebuildFrom=null;if(focusStage)renderFocus()
}

function renderDetail(){
 const back=el('button','sb-btn sb-back',workReturnContext?.fromFocus===false?'← 返回工作区':'← 返回 '+names[ids.indexOf(stage)]+'工作屏');back.type='button';back.onclick=returnFromWork;content.append(back);
 const reload=el('button','sb-btn sb-detail-refresh','刷新这条工作');reload.type='button';reload.onclick=requestFresh;content.append(reload);
 const askFann=el('button','sb-btn detail-ask','✳ 询问 Fann 这条工作');askFann.type='button';askFann.setAttribute('aria-label','询问 Fann 这条工作');askFann.onclick=openFannChat;content.append(askFann);
 if(!snapshot||feedUnavailable(stage)){const note=el('p','sb-meta sb-detail-missing',!snapshot?(refreshing?'正在读取最新详情…':'数据未连接'):feedMissingText(stage));note.setAttribute('role','status');content.append(note);return}
 const source=mode.value==='live'&&stage==='topics'?snapshot.topics:mode.value==='live'&&stage==='production'?snapshot.production:snapshot.works;
 const w=(Array.isArray(source)?source:[]).find(x=>x.id===selectedId);
 if(!w){const note=el('p','sb-meta sb-detail-missing','本次来源未返回这条工作的对应记录。可以刷新重试，或返回工作屏查看最新内容。');note.setAttribute('role','status');content.append(note);return}
 const box=el('article','sb-detail');box.append(el('div','sb-kicker','WORK / 工作详情 · '+(mode.value==='demo'?'模拟':'真实只读')),el('h3','',w.title),el('p','','作品标识：'+w.id+' · 读取时间：'+time(snapshot.observed_at)));
 const cards=el('div','sb-details-grid');ids.forEach((id,i)=>{const s=state(w,id),card=el('div','sb-stage-card');card.append(el('b','',names[i]),el('span','sb-pill '+s.visual,s.label),el('small','',`来源更新：${time(s.updated)}`));cards.append(card)});box.append(cards);
 const s=state(w,stage);box.append(el('h4','','当前环节的记录'),el('p','',[reason(s.raw?.reason),reason(s.raw?.next_step)].filter(Boolean).join('；')||'暂无可核验的具体原因或下一步。'));
 if(stage==='production'&&w.production_detail&&typeof StudioProductionDetail!=='undefined'){
  box.append(el('h4','','预览、成片与包装的独立记录'),StudioProductionDetail.render(w,{document,density:'full',sourceAvailable:!feedUnavailable('production')}));
  if(w.production_detail.next_step)box.append(el('p','','来源下一步：'+w.production_detail.next_step));
  const execution=w.production_detail.execution;
  if(execution?.events?.length){box.append(el('h4','','执行回执'));box.append(el('p','',execution.active===true?'来源记录执行器当前有活动。':execution.active===false?'以下为已有执行回执；当前执行器没有活动。':'执行器是否仍有活动未知。'));const records=el('div','production-execution-records');for(const e of execution.events){const phase=({research:'来源调研',script_shotlist:'稿件与分镜',edit_compose:'视频剪辑合成',voice_swap:'换声制作',covers_promo:'封面与宣发',package_ready:'包装产物准备'})[e.phase]||'阶段待识别';const status=({started:'执行器报告已开始',done:'执行器报告完成',progress:'执行器报告处理中',blocked:'执行器报告受阻',failed:'执行器报告失败'})[e.status]||'执行器已有记录';records.append(el('p','',phase+' · '+status+' · '+time(e.received_at||e.occurred_at)))}box.append(records)}
 }
 if(stage==='archive'&&s.state==='done'&&s.raw?.version_match!=='verified')box.append(el('p','','已有入仓记录；与当前版本的对应关系暂无信息。'));
 if(stage==='publish'){
  box.append(el('h4','','各平台记录'));const list=w.publish?.platforms;
  if(Array.isArray(list)&&list.length)list.forEach(x=>{const row=el('p','',(platforms[x.name]||x.name||'平台')+'：'+platformStatus(x));if(platformStatus(x)==='已公开（已核验）'){const a=el('a','',' 查看公开内容 ↗');a.href=x.platform_url;a.target='_blank';a.rel='noopener noreferrer';row.append(a)}box.append(row)});else box.append(el('p','','暂无可核验的平台记录。'));
 }
 if(stage==='analysis'){
  box.append(el('h4','','数据采样任务'));
  if(w.analysis?.kind==='publication_sampling'){
   const v=samplingView(w);box.append(el('p','',v.label));
   if(!v.known)box.append(el('p','','来源未提供完整采样任务，数量未知。'));
   else if(!v.tasks.length)box.append(el('p','','来源确认当前没有采样任务。'));
   else{const tasks=el('div','sampling-details');for(const t of v.tasks){const item=el('div','sampling-task '+t.visual);item.append(el('strong','',`${platforms[t.platform]||t.platform||'平台未知'} · ${t.window}`),el('span','',t.label),el('small','',t.is_current_work===true?'当前任务':t.is_current_work===false?'历史任务':'是否为当前任务：待核'));
    if(t.due_at)item.append(el('small','',`计划时点：${time(t.due_at)}`));if(t.observed_at)item.append(el('small','',`采样时间：${time(t.observed_at)}`));if(t.attempts!==null)item.append(el('small','',`执行次数：${t.attempts}`));if(t.metrics_count!==null)item.append(el('small','',`已返回指标：${t.metrics_count} 项`));tasks.append(item)}box.append(tasks)}
   if(v.history_count!==null)box.append(el('p','',`历史采样记录 ${v.history_count} 条；采样完成不等同于已产出分析结论。`));
  }
  const records=w.analysis?.records;if(Array.isArray(records)&&records.length){box.append(el('h4','','已有采样记录'));records.slice(0,20).forEach(x=>box.append(el('p','',[sampleTitle(x.title),sampleDetail(x.detail),time(x.time)].filter(Boolean).join(' · '))))}
 }
 box.append(el('h4','','原站与操作'));const links=el('div','sb-source-links');
 for(const id of ids){const url=stageUrl(w,id);if(!url)continue;const a=el('a','',`打开${names[ids.indexOf(id)]}对应工作 ↗`);a.href=url;a.target='_blank';a.rel='noopener noreferrer';links.append(a)}
 for(const link of analysisLinks(w)){const a=el('a','',`打开${platforms[link.platform]}数据页 ↗`);a.href=link.url;a.target='_blank';a.rel='noopener noreferrer';links.append(a)}
 if(links.children.length){box.append(links,el('p','','在原站对应页面查看成果或处理任务；工作室目前提供只读观测。'))}
 else{box.append(el('p','','本次来源未提供这条工作的准确直达入口。'));const a=el('a','','打开原站首页 ↗');a.href='https://topicv.replit.app/';a.target='_blank';a.rel='noopener noreferrer';box.append(a)}
 content.append(box);
}
function open(stageId,{refresh:readOnEntry=true}={}){focusChangeSelection=null;focusLocatedKey=null;focusLocateReturn=null;analysisPickerId=null;trigger=document.activeElement;const stationDetail=document.getElementById('detail');if(stationDetail){stationDetail.inert=true;stationDetail.classList.remove('open');stationDetail.setAttribute('aria-hidden','true')}stage=ids.includes(stageId)?stageId:'topics';selectedId=null;focusStage=null;view='zone';limit=30;searchValue='';filterValue='all';board.classList.add('open');board.setAttribute('aria-hidden','false');render();if(readOnEntry)requestFresh();if(ids.includes(stageId))fannFollow(stageId,{temporary:true});$('sb-close').focus()}
function close(){stashNavigationViewport();focusChangeSelection=null;focusLocatedKey=null;focusLocateReturn=null;analysisPickerId=null;focusStage=null;fannRelease();board.classList.remove('open');board.setAttribute('aria-hidden','true');trigger?.focus();requestFresh();queueNavigation()}
$('sb-cycle').onclick=()=>{zoneMotionPaused=!zoneMotionPaused;board.classList.toggle('zone-paused',zoneMotionPaused);$('sb-cycle').textContent=zoneMotionPaused?'▶':'Ⅱ';$('sb-cycle').title=zoneMotionPaused?'播放任务轮播':'暂停任务轮播';$('sb-cycle').setAttribute('aria-label',$('sb-cycle').title);fannMotionChange()};
setInterval(()=>{if(!snapshot||refreshing||document.hidden||zoneMotionPaused||document.querySelector('.app.paused')||window.matchMedia('(prefers-reduced-motion: reduce)').matches)return;if(board.classList.contains('open')){if(view!=='zone'||focusStage)return;document.querySelectorAll('.zone-items').forEach(items=>{const monitor=items.closest('.zone-monitor');if(monitor?.matches(':hover')||monitor?.contains(document.activeElement)||holdFocusedScreen(items.dataset.stage))return;changeScreen(items.dataset.stage,1)})}else ids.forEach((id,i)=>{const hit=document.querySelectorAll('.screen-hit')[i];if(hit?.matches(':hover')||hit===document.activeElement||holdFocusedScreen(id))return;changeScreen(id,1)})},9000);
$('sb-close').onclick=close;document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!e.isComposing&&!focusComposing&&board.classList.contains('open')){e.stopImmediatePropagation();if(analysisPickerId!==null){returnFromWork()}else if(focusStage){focusStage=null;focusLocatedKey=null;focusLocateReturn=null;focusChangeSelection=null;fannRelease();render();requestFresh()}else if(selectedId){returnFromWork()}else if(view!=='zone'){view='zone';render();requestFresh()}else close()}});const priorChoose=choose;choose=function(id,stageId){if(id==='workflow'){open(stageId);return}priorChoose(id,stageId)};
ids.forEach(id=>{const hit=document.querySelector('.screen-hit[data-stage="'+id+'"]');if(hit)bindScreenBrowse(hit,id,'panorama')});
setupStudioSearch();if(location.hash==='#model-settings'&&!globalThis.StudioModelSettings)openFannModelSettings({currentTarget:modelSettings});mode.onchange=switchMode;refresh.onclick=()=>{if(mode.value==='live')requestFresh();else{snapshot=demo();paint();if(board.classList.contains('open'))render();publishCandidateSnapshot('demo')}};
window.addEventListener('hashchange',()=>{if(location.hash==='#model-settings'&&!globalThis.StudioModelSettings)openFannModelSettings({currentTarget:modelSettings})});
document.addEventListener('compositionstart',e=>{if(e.target?.matches?.('.sb-filters input'))listComposing=true});
document.addEventListener('compositionend',e=>{if(!e.target?.matches?.('.sb-filters input'))return;listComposing=false;if(listRefreshPending){listRefreshPending=false;setTimeout(()=>{if(board.classList.contains('open')&&view!=='zone')refreshOpenView()},0)}});
document.addEventListener('blur',e=>{if(!e.target?.matches?.('.sb-filters input'))return;listComposing=false;if(listRefreshPending){listRefreshPending=false;setTimeout(()=>{if(board.classList.contains('open')&&view!=='zone')refreshOpenView()},0)}},true);
document.addEventListener('visibilitychange',requestResumeRead);
window.addEventListener('focus',requestResumeRead);
window.addEventListener('online',()=>{if(!document.hidden&&mode.value==='live')requestFresh()});
window.addEventListener('popstate',e=>{if(!navigationReady||!Navigation)return;const state=Navigation.read(e.state)||Navigation.normalize({version:1,surface:'panorama'});if(restoredNavigation&&performance.now()-restoredNavigation.at<250&&navigationRangeKey(state)===restoredNavigation.range){restoredNavigation=null;return}restoredNavigation=null;applyNavigation(state)});
document.addEventListener('scroll',e=>{if(e.target===document||e.target===board||e.target?.matches?.('.focus-screen,.zone-frame'))saveNavigationSoon()},{capture:true,passive:true});
document.addEventListener('focusin',()=>saveNavigationSoon());
document.addEventListener('wheel',e=>{if(e.target?.closest?.('.zone-monitor'))saveNavigationSoon()},{passive:true});
document.addEventListener('click',e=>{if(board.contains(e.target))queueNavigation()});
document.addEventListener('input',e=>{if(e.target?.closest?.('.sb-filters'))queueNavigation()});
document.addEventListener('change',e=>{if(e.target?.closest?.('.sb-filters'))queueNavigation()});
window.addEventListener('pageshow',e=>{const saved=Navigation?.read(history.state);if(e.persisted&&navigationReady){requestResumeRead();restoredNavigation=saved?{range:navigationRangeKey(saved),at:performance.now()}:null;return}mode.value='live';switchMode();if(Navigation){navigationReady=true;history.scrollRestoration='manual';applyNavigation(saved||Navigation.normalize({version:1,surface:'panorama'}),{read:false});syncNavigation()}});
})();
