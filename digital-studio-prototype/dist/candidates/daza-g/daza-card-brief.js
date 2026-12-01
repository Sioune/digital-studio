(function(root,factory){
 if(typeof module==='object'&&module.exports)module.exports=factory();
 else root.StudioDazaCardBrief=factory();
})(typeof globalThis!=='undefined'?globalThis:this,function(){
 'use strict';
 const STATIONS={topics:'选题',production:'选题制作',archive:'归仓',publish:'发布',analysis:'分析'};
 function text(value){return typeof value==='string'?value.trim():'';}
 function compose(card){
  if(!card||!Object.hasOwn(STATIONS,card.stationId))return null;
  const title=text(card.title),status=text(card.status),reason=text(card.reason),rankLabel=text(card.rankLabel);
  const parts=[title||'这条没有标题','工位：'+STATIONS[card.stationId]];
  if(card.feed==='expired')parts.push('来源已过期，不把旧记录当成当前状态');
  else if(card.feed==='unavailable'||card.feed==='unknown'||card.feed==='not_connected')parts.push('来源当前不可用，状态未知');
  else parts.push(status?'状态：'+status:'状态未知');
  if(card.feed==='current')parts.push(reason&&reason!==status?'来源说明：'+reason:'没有单独的原因说明');
  if(rankLabel&&rankLabel!==status)parts.push('值班标记：'+rankLabel);
  else if(!rankLabel)parts.push('没有值班标记');
  return {stationId:card.stationId,text:parts.join('。')+'。'};
 }
 return {compose,stations:Object.keys(STATIONS)};
});
