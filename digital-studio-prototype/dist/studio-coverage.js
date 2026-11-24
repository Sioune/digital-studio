(function(root,factory){
 if(typeof module==='object'&&module.exports)module.exports=factory();
 else root.StudioCoverage=factory();
})(typeof globalThis!=='undefined'?globalThis:this,function(){
 'use strict';
 const stations=Object.freeze([
  {id:'input',name:'选题与需求',purpose:'用于汇集工作室各类需求与选题。',demo_state:'示例运行中'},
  {id:'dispatch',name:'中央调度',purpose:'用于查看跨工位任务分配与依赖。',demo_state:'示例任务分配'},
  {id:'create',name:'内容生产',purpose:'用于查看全景生产工位的内容制作。',demo_state:'示例需关注'},
  {id:'review',name:'质量校验',purpose:'用于查看全景校验工位的审核工作。',demo_state:'示例检查中'}
 ].map(Object.freeze));
 function project(){return {workspace:'怎么用好AI',scope:'single_workspace',independent_station_sources:stations.map(s=>({id:s.id,name:s.name,connected:false,task_count:null})),global_task_count:null,note:'真实任务来源目前仅覆盖“怎么用好AI”工作区。全景中其它四个工位尚未接入独立任务来源；它们的任务数量、执行与异常均未知。配置接入范围不代表来源此刻可用，具体可用性看source_times。'}}
 return {stations,project};
});
