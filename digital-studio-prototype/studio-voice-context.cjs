'use strict';

// The realtime voice model knows nothing about the studio unless we tell it.
// This builds a short, spoken-friendly summary from the same projection the
// text chat uses, and it is sent as the session instructions before the call.

const { buildContext } = require('./studio-assistant-service.cjs');

const STAGE_LABELS = { topics: '选题', production: '制作', archive: '归仓', publish: '发布', analysis: '拆解' };

function stageLine(stage, counts) {
  if (!counts || counts.available === false) return null;
  const statuses = counts.status_counts || {};
  const labels = counts.status_labels || {};
  const parts = [];
  for (const [key, value] of Object.entries(statuses)) {
    if (value === null || value === undefined) continue;
    if (!value) continue;
    parts.push((labels[key] || key) + ' ' + value + ' 条');
  }
  if (!parts.length) parts.push('暂无数据');
  return STAGE_LABELS[stage] + '：' + parts.join('，');
}

function buildVoiceContext(snapshot, { now = Date.now(), maxItems = 8 } = {}) {
  if (!snapshot) return '';
  let context;
  try {
    context = buildContext(snapshot, { now }).context;
  } catch {
    return '';
  }
  const counts = context?.counts || {};
  const stages = counts.stages || {};
  const lines = [];
  const observed = counts.topics?.observed_at || counts.production?.observed_at || countObserved(context);
  lines.push('数据读取时间：' + formatWhen(observed, now) + '。');

  for (const stage of ['topics', 'production', 'archive', 'publish']) {
    const line = stageLine(stage, stages[stage]);
    if (line) lines.push(line);
  }

  // Titles come straight from the snapshot: the compact projection drops the
  // per-work publish timestamps the voice answer needs.
  const works = Array.isArray(snapshot.works) ? snapshot.works : [];
  const published = works
    .filter((work) => work?.stages?.publish?.state === 'done')
    .sort((a, b) => (Date.parse(b.stages.publish.updated_at) || 0) - (Date.parse(a.stages.publish.updated_at) || 0))
    .slice(0, maxItems)
    .map((work) => work.title + '（' + formatDate(work.stages.publish.updated_at) + '）');
  if (published.length) lines.push('最近发布：' + published.join('；') + '。');

  const active = works
    .filter((work) => work?.stages?.production?.active === true)
    .slice(0, maxItems)
    .map((work) => work.title + '（' + (work.stages.production.reason || '进行中') + '）');
  if (active.length) lines.push('制作中：' + active.join('；') + '。');
  else lines.push('制作中：当前没有进行中的制作任务。');

  const topics = (Array.isArray(snapshot.topics) ? snapshot.topics : [])
    .slice()
    .sort((a, b) => (Date.parse(b.collected_at || b.updated_at) || 0) - (Date.parse(a.collected_at || a.updated_at) || 0))
    .slice(0, 5)
    .map((topic) => topic.title)
    .filter(Boolean);
  if (topics.length) lines.push('最近选题：' + topics.join('；') + '。');

  return lines.join('\n');
}

function countObserved(context) {
  const stages = context?.counts?.stages || {};
  for (const stage of Object.keys(stages)) {
    if (stages[stage]?.observed_at) return stages[stage].observed_at;
  }
  return null;
}

function formatDate(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value).slice(0, 10);
  return date.toISOString().slice(0, 10);
}

function formatWhen(value, now) {
  const date = value ? new Date(value) : new Date(now);
  if (Number.isNaN(date.getTime())) return new Date(now).toISOString().slice(0, 16).replace('T', ' ');
  const minutes = Math.max(0, Math.round((now - date.getTime()) / 60000));
  if (minutes < 1) return '刚刚';
  if (minutes < 60) return minutes + ' 分钟前';
  const hours = Math.round(minutes / 60);
  if (hours < 24) return hours + ' 小时前';
  return date.toISOString().slice(0, 10);
}

function voiceInstructions(persona, contextText) {
  const base = persona || '你是数智工作室的数字员工 Fann，用简洁自然的中文口语回答，通常一两句话。不要自称豆包、字节跳动的助手或 AI 模型。';
  if (!contextText) return base + '\n工作室数据当前未接入；被问到具体数据时直接说“数据未接入”。';
  return base + '\n\n以下是工作室当前的真实数据，回答数据问题时只依据它，不要编造；数据里没有的字段就说“数据里没有这一项”。\n' + contextText;
}

module.exports = { buildVoiceContext, voiceInstructions };
