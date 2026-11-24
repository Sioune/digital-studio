'use strict';

const UPSTREAM = 'https://topicv.replit.app/api/v1/studio-read/works';
const MAX_BYTES = 1024 * 1024;
const MAX_PAGES = 10;
const https = require('node:https');
const { isDeepStrictEqual } = require('node:util');
const { StudioReadError,SAFE_CODES } = require('./studio-errors.cjs');
const {verifyImage,MAX_BYTES:MAX_IMAGE_BYTES,ORIGIN}=require('./studio-media.cjs');
const {createCoverCache}=require('./cover-cache.cjs');
const {defaultCoverDirectory}=require('./cover-disk-cache.cjs');
const {readCurrentFeed,normalizeTopics,normalizeProduction}=require('./studio-current-reader.cjs');
const {requestTopicThumbnail}=require('./topic-thumbnail.cjs');
const {requestAssistant}=require('./studio-assistant-remote.cjs');
const OFFICIAL = {
  douyin:['douyin.com'], kuaishou:['kuaishou.com'],
  bilibili:['bilibili.com'], wechat_channels:['channels.weixin.qq.com'],
};
const dateOk = s => typeof s === 'string' && Number.isFinite(Date.parse(s));
function official(platform, url) {
  try {
    const u = new URL(url); const domains = OFFICIAL[platform];
    return u.protocol === 'https:' && !u.username && !u.password && !!domains && domains.some(d => u.hostname === d || u.hostname.endsWith('.' + d));
  } catch { return false; }
}
function mapPlatform(p) {
  const platform = typeof p.platform === 'string' ? p.platform : 'unknown';
  const rec = p.receipt && typeof p.receipt === 'object' ? p.receipt : {};
  const verified = p.status === 'published' && rec.source === 'platform_verified' && p.evidence_level === 'platform_verified' && rec.outcome === 'published' &&
    typeof p.platform_post_id === 'string' && !!p.platform_post_id && official(platform,p.platform_url) && dateOk(p.published_at);
  // The UI's `submitted` state is rendered as “处理中”; it is not proof of
  // platform receipt. Missing or ambiguous states remain unknown.
  const states = {queued:'waiting',in_progress:'submitted',submitted:'submitted',in_review:'review',blocked:'blocked',failed:'blocked',cancelled:'unknown',no_task:'unknown',insufficient_evidence:'unknown',ready:'waiting',result_unknown:'unknown'};
  const conflict = (p.status === 'published' && !verified) || (p.status !== 'published' && rec.outcome === 'published');
  const reportedStatus = ['published','submitted','in_review','in_progress','queued','blocked','failed','cancelled','unknown','insufficient_evidence','no_task','ready','result_unknown'].includes(p.status) ? p.status : 'unknown';
  const evidenceLevel = ['platform_verified','executor_reported','owner_reported','none'].includes(p.evidence_level) ? p.evidence_level : 'none';
  return {name:platform,status:verified?'published':(conflict?'unknown':(states[p.status]||'unknown')),conflict,
    reported_status:reportedStatus,evidence_level:evidenceLevel,updated_at:dateOk(p.updated_at)?p.updated_at:null,
    official_evidence_verified:verified,external_post_id:verified?p.platform_post_id:null,
    platform_url:verified?p.platform_url:null,published_at:verified?p.published_at:null};
}
function requestPage(url, token, {signal}={}) {
  return new Promise((resolve, reject) => {
    const request=https.request(url,{method:'GET',signal,headers:{authorization:`Bearer ${token}`,accept:'application/json'}}, response=>{
      if(response.statusCode!==200){response.resume();const code=({401:'upstream_unauthorized',403:'upstream_forbidden',404:'upstream_not_found',429:'upstream_rate_limited'})[response.statusCode]||'upstream_http_error';reject(new StudioReadError(code));return}
      let total=0;const chunks=[];
      response.on('data',chunk=>{total+=chunk.length;if(total>MAX_BYTES){request.destroy(new StudioReadError('response_too_large'));return}chunks.push(chunk)});
      response.on('end',()=>{try{resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')))}catch{reject(new StudioReadError('invalid_schema'))}});
      response.on('error',error=>reject(error instanceof StudioReadError?error:new StudioReadError('upstream_network')));
    });
    request.setTimeout(10000,()=>request.destroy(new StudioReadError('upstream_timeout')));
    request.on('error',error=>reject(error instanceof StudioReadError?error:new StudioReadError('upstream_network')));request.end();
  });
}
function requestCover(path,token,expected){
  return new Promise((resolve,reject)=>{
    const req=https.request(new URL(path,ORIGIN),{method:'GET',headers:{authorization:`Bearer ${token}`,accept:expected.content_type}},res=>{
      if(res.statusCode!==200){res.resume();reject(new StudioReadError('upstream_http_error'));return}
      const mime=(res.headers['content-type']||'').split(';')[0].trim().toLowerCase();
      const sourceSha=res.headers['x-content-sha256'];
      if(sourceSha!==expected.sha256){res.resume();reject(new StudioReadError('invalid_schema'));return}
      let total=0;const chunks=[];res.on('data',chunk=>{total+=chunk.length;if(total>MAX_IMAGE_BYTES||total>expected.byte_size){req.destroy(new StudioReadError('response_too_large'));return}chunks.push(chunk)});
      res.on('end',()=>resolve({body:Buffer.concat(chunks),contentType:mime,sourceSha}));
      res.on('error',()=>reject(new StudioReadError('upstream_network')));
    });req.setTimeout(10000,()=>req.destroy(new StudioReadError('upstream_timeout')));req.on('error',()=>reject(new StudioReadError('upstream_network')));req.end();
  });
}
function createReplitReader({token, getPage=requestPage, getCover=requestCover, getTopicThumbnail=requestTopicThumbnail, askModel=requestAssistant, now=()=>Date.now(), preferPipeline=true, coverCache,feedTimeoutMs=28000}={}) {
  if (typeof token !== 'string' || !/^sr_[A-Za-z0-9_-]{12,}$/.test(token)) return null;
  coverCache??=createCoverCache({diskDir:getPage===requestPage&&getCover===requestCover&&getTopicThumbnail===requestTopicThumbnail?defaultCoverDirectory():undefined});
  let lastSnapshot=null,readSerial=0,lastSnapshotSerial=0;
  function rememberSnapshot(value,serial){if(serial>=lastSnapshotSerial){lastSnapshot=value;lastSnapshotSerial=serial;}}
  async function boundedSource(operation,parent,timeoutMs=feedTimeoutMs){
    const controller=new AbortController();let rejectStop,timer;
    const stopped=new Promise((_,reject)=>{rejectStop=reject});
    const stop=()=>rejectStop(controller.signal.reason),cancel=()=>controller.abort(parent.reason);
    controller.signal.addEventListener('abort',stop,{once:true});
    if(parent?.aborted)cancel();else parent?.addEventListener('abort',cancel,{once:true});
    timer=setTimeout(()=>controller.abort(new StudioReadError('upstream_timeout')),timeoutMs);
    try{if(controller.signal.aborted)return await stopped;return await Promise.race([operation(controller.signal),stopped])}
    finally{clearTimeout(timer);parent?.removeEventListener('abort',cancel);controller.signal.removeEventListener('abort',stop);if(!controller.signal.aborted)controller.abort(Object.assign(new Error('read_finished'),{code:'read_finished'}));}
  }
  function mergeCurrent(snapshot,results,pipelineError){
    snapshot.pipeline_status=pipelineError?'unavailable':'ok';snapshot.pipeline_observed_at=pipelineError?null:snapshot.observed_at;
    if(pipelineError)snapshot.pipeline_error=SAFE_CODES.has(pipelineError.code)?pipelineError.code:'unavailable';
    snapshot.topics_status='unavailable';snapshot.production_status='unavailable';
    const [topicResult,productionResult]=results,topicFeed=topicResult.status==='fulfilled'?topicResult.value:null,productionFeed=productionResult.status==='fulfilled'?productionResult.value:null;
    if(topicFeed){try{snapshot.topics=normalizeTopics(topicFeed);snapshot.topics_status='ok';snapshot.topics_observed_at=topicFeed.observed_at;snapshot.topics_total=topicFeed.total;}catch{}}
    if(productionFeed){try{snapshot.production=normalizeProduction(productionFeed,snapshot.works);snapshot.production_status='ok';snapshot.production_observed_at=productionFeed.observed_at;snapshot.production_total=productionFeed.total;}catch{}}
    const stamps=[snapshot.pipeline_observed_at,snapshot.topics_observed_at,snapshot.production_observed_at].filter(dateOk);
    if(!stamps.length)throw pipelineError||new StudioReadError('invalid_schema');
    snapshot.observed_at=stamps.sort((a,b)=>Date.parse(a)-Date.parse(b))[0];return snapshot;
  }
  const readReplit=async function readReplit({signal}={}) {
    signal?.throwIfAborted();
    const serial=++readSerial,started=Date.now();let optionalForFallback=null,optionalSettled=null;
    if(preferPipeline){
      const {readPipeline}=require('./pipeline-reader.cjs');
      try{
        // The reads are independent; only production normalization needs the
        // completed pipeline. Start all three now to reduce visit latency and
        // source observation skew without reusing an earlier visit's result.
        const pageFor=child=>(url,value)=>{child.throwIfAborted();return getPage(url,value,{signal:child})};
        const pipelineRequest=boundedSource(child=>readPipeline({token,getPage:pageFor(child),now,mapPlatform}),signal);
        // Each source owns its deadline and connection. A timed-out source
        // cannot discard the independent facts already returned by another.
        const optionalRequests=Promise.allSettled(['topics','production'].map(kind=>boundedSource(child=>readCurrentFeed(kind,{token,getPage:pageFor(child),now}),signal)));
        optionalForFallback=optionalRequests;
        optionalRequests.then(results=>{optionalSettled=results});
        let snapshot,pipelineError;
        try{snapshot=await pipelineRequest}catch(error){if(error instanceof StudioReadError&&error.code==='upstream_not_found')throw error;signal?.throwIfAborted();pipelineError=error||new StudioReadError('unavailable');snapshot={version:1,status:'ok',observed_at:null,works:[]};}
        mergeCurrent(snapshot,await optionalRequests,pipelineError);
        signal?.throwIfAborted();rememberSnapshot(snapshot,serial);return snapshot;
      }
      catch(error){if(!(error instanceof StudioReadError)||error.code!=='upstream_not_found')throw error;}
    }
    const legacyRead=async child=>{
    const legacyPage=(url,value)=>{child.throwIfAborted();return getPage(url,value,{signal:child})};
    const versions=new Map(), seen=new Set(); let cursor=null; let observed=null;
    for (let page=0; page<MAX_PAGES; page++) {
      const url=new URL(UPSTREAM);url.searchParams.set('limit','100');if(cursor)url.searchParams.set('cursor',cursor);
      const data=await legacyPage(url.toString(),token);
      if(data?.schema!=='replit-studio-read-v1'||data.read_only!==true||data.source_system!=='topic-video'||!dateOk(data.observed_at)||!Array.isArray(data.works)||Date.parse(data.observed_at)>now()+60000||now()-Date.parse(data.observed_at)>300000)throw new StudioReadError('invalid_schema');
      if(!observed || Date.parse(data.observed_at)<Date.parse(observed))observed=data.observed_at;
      for(const item of data.works){
        if(!item||typeof item.warehouse_item_id!=='string'||!item.warehouse_item_id||typeof item.title!=='string'||!dateOk(item.updated_at)||!Array.isArray(item.platforms))throw new StudioReadError('invalid_schema');
        const id=item.warehouse_item_id, timestamp=Date.parse(item.updated_at);
        let history=versions.get(id);if(!history){history=new Map();versions.set(id,history);}
        const previous=history.get(timestamp);
        // Equal timestamp with different content is ambiguous; never silently
        // select one. Normalize timestamp representation for equivalent instants.
        if(previous&&!isDeepStrictEqual({...previous,updated_at:timestamp},{...item,updated_at:timestamp}))throw new StudioReadError('pagination_error');
        if(!previous)history.set(timestamp,item);
      }
      const next=data.next_cursor;
      if(next==null||next===''){
        const works=[];
        for(const history of versions.values()){
        const latest=Math.max(...history.keys());const item=history.get(latest);
        if(item.superseded===true)continue;
        const platforms=item.platforms.map(p=>mapPlatform(p||{}));
        const records=[];
        for(const p of item.platforms){
          for(const kind of ['collection','followup']){
            const samples=p?.samples?.[kind];if(!Array.isArray(samples))continue;
            for(const s of samples){
              const sampledAt=kind==='followup'?s?.sampled_at:s?.observed_at;
              if(!s||!dateOk(sampledAt))continue;
              const metrics=s.metrics && typeof s.metrics==='object'?Object.entries(s.metrics).filter(([k,v])=>typeof k==='string'&&typeof v==='number'&&Number.isFinite(v)).slice(0,6):[];
              const target=typeof s.target_hours==='number'&&Number.isFinite(s.target_hours)?' T+'+s.target_hours:'';
              records.push({title:String(p.platform||'平台')+(kind==='followup'?' 跟进':' 采样')+target,detail:metrics.length?metrics.map(([k,v])=>`${k}: ${v}`).join(' / '):'指标未知',time:sampledAt});
            }
          }
        }
        works.push({id:item.warehouse_item_id,title:item.title,publish:{updated_at:item.updated_at,target_platforms:[],platforms},analysis:{status:'unknown',updated_at:item.updated_at,records:records.slice(0,20)}});
        }
        child.throwIfAborted();return {version:1,status:'ok',observed_at:observed,works};
      }
      if(typeof next!=='string'||next.length>1024||seen.has(next))throw new StudioReadError('pagination_error');seen.add(next);cursor=next;
    }
    throw new StudioReadError('pagination_error');
    };
    try{
      let snapshot=await boundedSource(legacyRead,signal,Math.max(1,feedTimeoutMs-(Date.now()-started)));
      signal?.throwIfAborted();
      if(optionalForFallback){snapshot=optionalSettled?mergeCurrent(snapshot,optionalSettled):{...snapshot,pipeline_status:'ok',pipeline_observed_at:snapshot.observed_at,topics_status:'unavailable',production_status:'unavailable'};rememberSnapshot(snapshot,serial)}else rememberSnapshot(null,serial);
      return snapshot;
    }catch(error){
      signal?.throwIfAborted();if(!optionalForFallback)throw error;
      const partial=mergeCurrent({version:1,status:'ok',observed_at:null,works:[]},await optionalForFallback,error);
      signal?.throwIfAborted();rememberSnapshot(partial,serial);return partial;
    }
  };
  function currentCover(workId,kind,digest){
    const observed=Date.parse(lastSnapshot?.observed_at);
    if(!Number.isFinite(observed)||now()-observed>300000||observed>now()+60000)throw new StudioReadError('invalid_schema');
    const topic=lastSnapshot.topics?.find(w=>w.id===workId), topicMeta=topic?.[Symbol.for('studio.topic_thumbnail_meta')];
    if(topicMeta&&kind==='cover_4x3'&&topicMeta.digest===digest)return {...topicMeta,topic_thumbnail:true};
    const work=lastSnapshot.works.find(w=>w.id===workId), meta=work?.[Symbol.for('studio.cover_meta')];
    if(!meta||meta.kind!==kind||meta.sha256!==digest)throw new StudioReadError('invalid_schema');
    return meta;
  }
  readReplit.getCover=async function(workId,kind,digest){
    const meta=currentCover(workId,kind,digest);
    if(meta.topic_thumbnail){
      const image=await coverCache.get(`${workId}:topic-thumbnail:${digest}:640x480:webp78`,()=>getTopicThumbnail(meta.source_url));
      currentCover(workId,kind,digest);return image;
    }
    const image=await coverCache.get(`${workId}:${kind}:${digest}:640x480:webp78`,async()=>{
      const source=await getCover(meta.upstream_path,token,meta);
      if(!source||source.sourceSha!==meta.sha256||!verifyImage(source.body,source.contentType,meta))throw new StudioReadError('invalid_schema');
      return source;
    });
    currentCover(workId,kind,digest);
    return image;
  };
  readReplit.askAssistant=(payload,options)=>askModel(payload,token,options);
  return readReplit;
}
module.exports={createReplitReader};
