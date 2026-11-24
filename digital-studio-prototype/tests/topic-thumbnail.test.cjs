'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {topicThumbnail,sourceUrl,publicAddress}=require('../topic-thumbnail.cjs');
const {normalizeTopics}=require('../studio-current-reader.cjs');
const {createReplitReader}=require('../replit-read.cjs');
const time='2026-11-11T01:00:00Z';
const topic={topic_id:'topic_1',title:'真实选题',updated_at:time,status_updated_at:time,status:'pending',visibility_state:'visible',topic_url:'/?topic=topic_1',thumbnail:{state:'available',media_type:'image',url:'https://news.mit.edu/photo.jpg'}};
test('source images retain local topic-bound compressed-image route without exposing origin URL',()=>{
 const [w]=normalizeTopics({items:[topic]});assert.match(w.cover_url,/^\/api\/studio\/cover\/topic_1\/cover_4x3\/[a-f0-9]{64}$/);assert.equal(w[Symbol.for('studio.topic_thumbnail_meta')].source_url,topic.thumbnail.url);assert.equal(JSON.stringify(w).includes('news.mit.edu'),false);
 for(const type of ['video','interactive-audio-demo',null])assert.equal(topicThumbnail({...topic,thumbnail:{...topic.thumbnail,media_type:type}}),null);
 assert.equal(topicThumbnail({...topic,thumbnail:{...topic.thumbnail,state:'missing'}}),null);
});
test('external source URLs never target local services or send credentials',()=>{
 for(const url of ['http://example.com/a.jpg','https://127.0.0.1/a.jpg','https://10.1.2.3/a.jpg','https://localhost/a.jpg','https://name:pass@example.com/a.jpg','https://example.com:8443/a.jpg'])assert.equal(sourceUrl(url),null);
 for(const ip of ['127.0.0.1','10.0.0.1','172.20.0.1','192.168.0.1','169.254.1.1','::1','fd00::1','fe80::1'])assert.equal(publicAddress(ip),false);
 assert.equal(publicAddress('8.8.8.8'),true);assert.equal(sourceUrl('https://example.com/a.jpg').hostname,'example.com');
});
test('topic image load is bound to latest snapshot and reuses existing thumbnail cache',async()=>{
 const pipeline={schema:'replit-studio-read-v1',pipeline_schema:'replit-studio-pipeline-v1',read_only:true,source_system:'topic-video',observed_at:time,works:[],next_cursor:null};
 const feed=resource=>({schema:'replit-studio-current-state-v1',resource,read_only:true,source_system:'topic-video',observed_at:time,snapshot_expires_at:'2026-11-11T01:01:30Z',snapshot_id:'s',total:resource==='topics'?1:0,items:resource==='topics'?[topic]:[],has_more:false,end_of_snapshot:true,next_cursor:null});
 let loads=0;
 const {createCoverCache}=require('../cover-cache.cjs');
 const reader=createReplitReader({token:'sr_test_only_not_real',now:()=>Date.parse(time)+1000,getPage:async url=>url.includes('/pipeline')?pipeline:feed(url.includes('/topics')?'topics':'production'),getTopicThumbnail:async url=>{loads++;assert.equal(url,topic.thumbnail.url);return {body:Buffer.from('image'),contentType:'image/jpeg'}},coverCache:createCoverCache({transform:async x=>x})});
 const d=await reader();const digest=d.topics[0][Symbol.for('studio.topic_thumbnail_meta')].digest;
 assert.equal((await reader.getCover('topic_1','cover_4x3',digest)).body.toString(),'image');await reader.getCover('topic_1','cover_4x3',digest);assert.equal(loads,1);
 await assert.rejects(reader.getCover('topic_other','cover_4x3',digest),{code:'invalid_schema'});
 await assert.rejects(reader.getCover('topic_1','cover_3x4',digest),{code:'invalid_schema'});
});
