'use strict';

// Tools the realtime voice model may call to read studio data during a call.
// Schemas are flat ({type,name,description,parameters}) because that is what the
// Seeduplex session accepts; results come back as plain text the model speaks.

const { buildVoiceContext } = require('./studio-voice-context.cjs');

const STAGES = [
  { key: 'topics', label: '选题' },
  { key: 'production', label: '制作' },
  { key: 'archive', label: '归仓' },
  { key: 'publish', label: '发布' },
  { key: 'analysis', label: '拆解' },
];

const TOOLS = [
  {
    type: 'function',
    name: 'studio_overview',
    description: '读取数智工作室当前的总览：各环节数量、最近发布的作品、当前制作中的任务。',
    parameters: { type: 'object', properties: {}, required: [] },
  },
  {
    type: 'function',
    name: 'studio_list_works',
    description: '按环节列出作品标题和状态，可按最近更新时间排序。',
    parameters: {
      type: 'object',
      properties: {
        stage: { type: 'string', description: '环节', enum: ['topics', 'production', 'archive', 'publish', 'analysis'] },
        limit: { type: 'number', description: '最多返回几条，默认 5', minimum: 1, maximum: 10 },
      },
      required: ['stage'],
    },
  },
  {
    type: 'function',
    name: 'studio_find',
    description: '按关键词搜索工作室的选题和作品标题，返回最相关的几条。',
    parameters: {
      type: 'object',
      properties: {
        query: { type: 'string', description: '关键词，例如 DeepSeek、苹果、视频模型' },
        limit: { type: 'number', description: '最多返回几条，默认 5', minimum: 1, maximum: 10 },
      },
      required: ['query'],
    },
  },
];

function workTitle(work) {
  return String(work?.title || work?.id || '未命名');
}

function stageState(work, stage) {
  const value = work?.stages?.[stage];
  if (!value) return '未知';
  if (value.state === 'done') return '已完成';
  if (value.state === 'cancelled') return '已取消';
  if (value.active === true) return '进行中';
  if (value.state && value.state !== 'unknown') return value.state;
  return '未知';
}

function runOverview(snapshot, args, { now }) {
  const context = buildVoiceContext(snapshot, { now });
  return context || '工作室数据当前未接入。';
}

function runList(snapshot, args = {}) {
  const stage = STAGES.find((item) => item.key === args.stage) || STAGES[0];
  const limit = Math.min(Math.max(Number(args.limit) || 5, 1), 10);
  const works = Array.isArray(snapshot?.works) ? snapshot.works : [];
  const rows = works
    .map((work) => ({ title: workTitle(work), state: stageState(work, stage.key), at: work?.stages?.[stage.key]?.updated_at || work.updated_at }))
    .filter((row) => row.state !== '未知')
    .sort((a, b) => (Date.parse(b.at) || 0) - (Date.parse(a.at) || 0))
    .slice(0, limit);
  if (!rows.length) return stage.label + '：当前没有可列出的记录。';
  return stage.label + '最近 ' + rows.length + ' 条：' + rows.map((row) => row.title + '（' + row.state + '）').join('；');
}

function runFind(snapshot, args = {}) {
  const query = String(args.query || '').trim();
  if (!query) return '没有提供搜索关键词。';
  const limit = Math.min(Math.max(Number(args.limit) || 5, 1), 10);
  const needle = query.toLowerCase();
  const hits = [];
  for (const work of Array.isArray(snapshot?.works) ? snapshot.works : []) {
    if (workTitle(work).toLowerCase().includes(needle)) {
      hits.push(workTitle(work) + '（作品，' + stageSummary(work) + '）');
    }
  }
  for (const topic of Array.isArray(snapshot?.topics) ? snapshot.topics : []) {
    if (workTitle(topic).toLowerCase().includes(needle)) hits.push(workTitle(topic) + '（选题）');
  }
  const unique = [...new Set(hits)].slice(0, limit);
  if (!unique.length) return '没有找到包含「' + query + '」的选题或作品。';
  return '找到 ' + unique.length + ' 条：' + unique.join('；');
}

function stageSummary(work) {
  const parts = STAGES
    .map((stage) => (work?.stages?.[stage.key]?.state && work.stages[stage.key].state !== 'unknown' ? stage.label + stageState(work, stage.key) : ''))
    .filter(Boolean);
  return parts.length ? parts.join('、') : '状态未知';
}

function runTool(name, args, snapshot, options) {
  try {
    if (name === 'studio_overview') return runOverview(snapshot, args, options);
    if (name === 'studio_list_works') return runList(snapshot, args);
    if (name === 'studio_find') return runFind(snapshot, args);
    return '没有这个工具：' + name;
  } catch (error) {
    return '查询失败：' + String(error).slice(0, 80);
  }
}

function parseArgs(value) {
  if (!value) return {};
  if (typeof value === 'object') return value;
  try {
    return JSON.parse(String(value));
  } catch {
    return {};
  }
}

// The service reports one event per batch of calls; each item carries call_id.
function collectCalls(event) {
  const items = Array.isArray(event?.items) ? event.items : Array.isArray(event?.function_calls) ? event.function_calls : [];
  return items
    .map((item) => ({ callId: item?.call_id || item?.callId || '', name: item?.name || '', args: parseArgs(item?.arguments) }))
    .filter((item) => item.callId && item.name);
}

module.exports = { TOOLS, runTool, collectCalls, parseArgs };
