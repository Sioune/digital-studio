(function(root,factory){
 if(typeof module==='object'&&module.exports)module.exports=factory();
 else root.StudioMonitorGlyphs=factory();
})(typeof globalThis!=='undefined'?globalThis:this,function(){
 'use strict';
 // Tiny, source-backed artwork for the same cards shown in the room. The
 // caller supplies the shared sampling projection, never dates to infer due.
 const SVG='http://www.w3.org/2000/svg';
 const nodeNames={source:['源','来源'],script:['稿','口播'],cover:['封','封面'],video:['片','视频'],promotion:['宣','宣发'],delivery:['交','交付']};
 const visuals={done:'done',in_progress:'running',awaiting_owner:'review',waiting:'review',rework:'review',blocked:'blocked',failed:'blocked',paused:'review',partial:'review',cancelled:'unknown',not_applicable:'unknown',not_started:'unknown',unknown:'unknown'};
 const stateNames={done:'已记录',in_progress:'进行中',awaiting_owner:'待审核',waiting:'等待',rework:'返工',blocked:'阻塞',failed:'失败',paused:'暂停',partial:'部分记录',cancelled:'已取消',not_applicable:'不适用',not_started:'未记录',unknown:'未知'};
 const colors={done:'#9bd9b5',running:'#88e3d6',review:'#e2bd7b',blocked:'#ed9b90',waiting:'#8caaa5',unknown:'#8caaa5'};
 const shape=(tag,attrs={},children=[])=>({tag,attrs,children});
 const text=(value,attrs={})=>({...shape('text',{'font-family':'Microsoft YaHei,system-ui,sans-serif',fill:'#b9d8ce',...attrs}),text:String(value)});
 const title=value=>({...shape('title'),text:String(value)});
 const finite=(n,fallback)=>typeof n==='number'&&Number.isFinite(n)?n:fallback;
 function dimensions(options={}){
  const width=Math.max(32,finite(options.width,63)),height=Math.max(22,finite(options.height,29));
  return {width,height,y:finite(options.y,0),bottom:height-9};
 }
 function base(kind,size,label,children,extra={}){
  return {kind,width:size.width,height:size.height,y:size.y,label,
   attrs:{class:'mini-'+kind+'-glyph','data-monitor-glyph':kind,'aria-label':label,role:'img',transform:`translate(0 ${size.y})`},
   children:[title(label),...children],...extra};
 }
 function emptyGlyph(kind,size,state,label,shortLabel){
  const cy=(3+size.bottom)/2,r=3.3,mark=state==='unknown'?'?':state==='not_applicable'?'—':'0';
  return base(kind,size,label,[
   shape('circle',{cx:6,cy,r,fill:'#092c31',stroke:colors.unknown,'stroke-width':'.6'}),
   text(mark,{x:6,y:cy+1.6,'text-anchor':'middle','font-size':4.5}),
   text(shortLabel,{x:12,y:cy+1.6,'font-size':4.2})
  ],{empty:true,state});
 }
 function production(work,options={}){
  const size=dimensions(options),seen=new Set();
  const nodes=(Array.isArray(work?.stages?.production?.nodes)?work.stages.production.nodes:[]).filter(n=>n&&Object.hasOwn(nodeNames,n.node)&&!seen.has(n.node)&&seen.add(n.node));
  if(!nodes.length)return emptyGlyph('production',size,'unknown','节点记录尚未提供','未记录');
  const cy=(3+size.bottom)/2-1.7,r=2.25,left=5,right=size.width-12,step=nodes.length>1?(right-left)/(nodes.length-1):0;
  const children=[],labels=[];
  if(nodes.length>1)children.push(shape('path',{d:`M${left} ${cy}H${right}`,stroke:'#709b9259','stroke-width':'.6',fill:'none'}));
  nodes.forEach((node,index)=>{
   const cx=left+index*step,state=Object.hasOwn(visuals,node.state)?node.state:'unknown',visual=visuals[state],name=nodeNames[node.node];
   const detail=state==='done'&&node.raw_status==='approved'?'已批准':stateNames[state],label=(typeof node.label==='string'&&node.label?node.label:name[1])+'：'+detail;
   const group=shape('g',{'data-node':node.node,'data-node-state':state,'data-visual':visual},[
    title(label),shape('circle',{cx,cy,r,fill:visual==='done'?'#1c5045':'#0a2a30',stroke:colors[visual],'stroke-width':'.7'})
   ]);
   if(state==='done')group.children.push(shape('path',{d:`M${cx-1.2} ${cy}l.8 .9 1.6-1.8`,fill:'none',stroke:'#ceffe7','stroke-width':'.65','stroke-linecap':'round','stroke-linejoin':'round'}));
   else if(['in_progress','awaiting_owner','waiting','partial'].includes(state))group.children.push(shape('circle',{cx,cy,r:.65,fill:colors[visual]}));
   else if(state==='paused')group.children.push(shape('path',{d:`M${cx-.65} ${cy-1}v2M${cx+.65} ${cy-1}v2`,stroke:colors.review,'stroke-width':'.55'}));
   else if(['unknown','blocked','failed','rework','cancelled','not_applicable'].includes(state))group.children.push(text(({unknown:'?',blocked:'!',failed:'!',rework:'↺',cancelled:'—',not_applicable:'—'})[state],{x:cx,y:cy+1.5,'text-anchor':'middle','font-size':4.1,fill:colors[visual]}));
   group.children.push(text(name[0],{x:cx,y:cy+6.8,'text-anchor':'middle','font-size':3.6,fill:colors[visual]}));
   labels.push(label);children.push(group);
  });
  return base('production',size,labels.join('；'),children,{nodes:nodes.map(n=>({node:n.node,state:Object.hasOwn(visuals,n.state)?n.state:'unknown'}))});
 }
 function sampling(view,options={}){
  const size=dimensions(options);
  if(!view||view.known!==true)return emptyGlyph('sampling',size,'unknown','采样任务详情未知','任务未知');
  const windows=Array.isArray(view.windows)?view.windows:[];
  if(!windows.length){const noPlan=view.state==='not_applicable';return emptyGlyph('sampling',size,noPlan?'not_applicable':'empty',noPlan?(view.label||'暂无适用采样'):'来源明确没有采样任务',noPlan?'无计划':'无任务')}
  const capacity=size.width<62?3:4,overflow=windows.length>capacity;
  const visible=windows.slice(0,overflow?capacity-1:capacity),slots=visible.length+(overflow?1:0),left=3,gap=1.4,available=size.width-14,bw=(available-gap*(slots-1))/slots;
  const top=3,bh=Math.min(13,size.bottom-top),children=[],labels=[];
  const count=n=>Number.isSafeInteger(n)&&n>=0?String(n):'?';
  visible.forEach((window,index)=>{
   const x=left+index*(bw+gap),cx=x+bw/2,visual=Object.hasOwn(colors,window.visual)?window.visual:'unknown';
   const horizon=typeof window.target_hours==='number'&&Number.isFinite(window.target_hours)?String(window.target_hours)+'h':'?';
   const label=(typeof window.label==='string'?window.label:'未注明时点')+'：已采样 '+count(window.collected)+'/'+count(window.total)+(window.current_failed?'，当前失败或缺失 '+count(window.current_failed):'')+(window.historical_failed?'，历史失败或缺失 '+count(window.historical_failed):'')+(window.due?'，已到期 '+count(window.due):'');
   const fitted=(value,y)=>text(value,{x:cx,y,'text-anchor':'middle','font-size':3.9,textLength:Math.min(bw-1,String(value).length*2.2),lengthAdjust:'spacingAndGlyphs',fill:colors[visual]});
   children.push(shape('g',{'data-window':window.target_hours===null?'unknown':String(window.target_hours),'data-visual':visual},[
    title(label),shape('rect',{x,y:top,width:bw,height:bh,rx:1.2,fill:'#082b31',stroke:colors[visual],'stroke-width':'.65'}),
    fitted(horizon,top+4.4),fitted(count(window.collected)+'/'+count(window.total),top+9.5)
   ]));labels.push(label);
  });
  if(overflow){const x=left+visible.length*(bw+gap),remaining=windows.length-visible.length,label='另有 '+remaining+' 个来源采样时点';children.push(shape('g',{'data-overflow':remaining},[
   title(label),shape('rect',{x,y:top,width:bw,height:bh,rx:1.2,fill:'#082b31',stroke:colors.unknown,'stroke-width':'.65'}),
   text('+'+remaining,{x:x+bw/2,y:top+bh/2+1.7,'text-anchor':'middle','font-size':4.2})
  ]));labels.push(label)}
  return base('sampling',size,labels.join('；'),children,{windows:visible.map(w=>({target_hours:w.target_hours,collected:w.collected,total:w.total,visual:w.visual})),overflow:overflow?windows.length-visible.length:0});
 }
 function platforms(badges,options={}){
  const size=dimensions(options),names={bilibili:['哔','哔哩哔哩'],douyin:['抖','抖音'],kuaishou:['快','快手'],wechat_channels:['视','视频号']},byPlatform=new Map();
  for(const badge of Array.isArray(badges)?badges:[])if(badge&&Object.hasOwn(names,badge.platform)&&!byPlatform.has(badge.platform))byPlatform.set(badge.platform,badge);
  const supplied=Object.keys(names).filter(platform=>byPlatform.has(platform)).map(platform=>({...byPlatform.get(platform),platform})),children=[],labels=[];
  const gap=2,bw=Math.min(9,(size.width-15-gap*Math.max(0,supplied.length-1))/Math.max(1,supplied.length)),top=(3+size.bottom)/2-bw/2;
  supplied.forEach((badge,index)=>{
   const x=3+index*(bw+gap),visual=Object.hasOwn(colors,badge.visual)?badge.visual:'unknown',label=names[badge.platform][1]+'：'+(typeof badge.label==='string'&&badge.label?badge.label:'状态未知');
   children.push(shape('g',{'data-platform':badge.platform,'data-visual':visual},[
    title(label),shape('rect',{x,y:top,width:bw,height:bw,rx:1.2,fill:'#082b31',stroke:colors[visual],'stroke-width':'.7'}),
    text(names[badge.platform][0],{x:x+bw/2,y:top+bw/2+1.5,'text-anchor':'middle','font-size':Math.min(4.7,bw-2),fill:colors[visual]})
   ]));labels.push(label);
  });
  return base('platforms',size,labels.join('；')||'来源未提供平台状态',children,{badges:supplied.map(b=>({platform:b.platform,label:typeof b.label==='string'?b.label:null,visual:Object.hasOwn(colors,b.visual)?b.visual:'unknown'}))});
 }
 function append(parent,spec){
  if(!parent?.ownerDocument||!spec||!Array.isArray(spec.children))throw new TypeError('SVG parent and monitor glyph specification required');
  const doc=parent.ownerDocument;
  function create(entry){const node=doc.createElementNS(SVG,entry.tag);for(const [name,value]of Object.entries(entry.attrs||{}))node.setAttribute(name,String(value));if(Object.hasOwn(entry,'text'))node.textContent=entry.text;for(const child of entry.children||[])node.appendChild(create(child));return node}
  const group=create(shape('g',spec.attrs,spec.children));parent.appendChild(group);return group;
 }
 return {production,sampling,platforms,append,appendProduction:(parent,work,size)=>append(parent,production(work,size)),appendSampling:(parent,view,size)=>append(parent,sampling(view,size)),appendPlatforms:(parent,badges,size)=>append(parent,platforms(badges,size))};
});
