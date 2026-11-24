(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.StudioPipelineState = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  // Internal, normalized model only. This module does not parse Replit's API.
  // Input stage identifiers: topics, production, archive, publish, analysis.
  const ids = ['topics', 'production', 'archive', 'publish', 'analysis'];
  const stateMap = Object.freeze({
    not_started: ['unknown', '未开始'], waiting: ['review', '等待中'],
    in_progress: ['running', '进行中'], awaiting_owner: ['review', '待本人'],
    rework: ['review', '返工中'], blocked: ['blocked', '已阻塞'],
    paused: ['review', '已暂停'], partial: ['review', '部分完成'],
    done: ['done', '已完成'], failed: ['blocked', '失败'],
    cancelled: ['unknown', '已取消'], not_applicable: ['unknown', '不适用'],
    unknown: ['unknown', '未知']
  });
  function millis(value) { return typeof value === 'string' ? Date.parse(value) : NaN; }
  function project(snapshot, work, now = Date.now(), maxAgeMs = 300000) {
    const observed = millis(snapshot && snapshot.observed_at);
    const fresh = Number.isFinite(observed) && observed <= now + 60000 && now - observed <= maxAgeMs;
    const result = { fresh, stages: {}, current: null };
    for (const id of ids) {
      const stage = work && work.stages && work.stages[id];
      const stamp = millis(stage && stage.updated_at);
      const valid = fresh && stage && Object.hasOwn(stateMap, stage.state) && Number.isFinite(stamp) && stamp <= observed + 60000;
      const state = valid ? stage.state : 'unknown';
      // A completed archive is a fact even when its relation to the current
      // package is unknown; avoid claiming that the current version matches.
      const visual = id === 'archive' && state === 'done'
        ? ['done', stage.version_match === 'verified' ? '已入仓' : '已有入仓记录'] : stateMap[state];
      result.stages[id] = { state, visual: visual[0], label: visual[1], updated_at: valid ? stage.updated_at : null };
    }
    // The source's current projection is authoritative; do not infer current
    // from old sampling, published statuses, or timestamps. A fresh source
    // read can report a valid unchanged event that happened days ago.
    const current = work && work.current;
    const stamp = millis(current && current.updated_at);
    if (fresh && current && typeof work.id === 'string' && work.id &&
        ids.includes(current.stage) && Array.isArray(current.active_stages) &&
        current.active_stages.length === 1 && current.active_stages[0] === current.stage &&
        Number.isFinite(stamp) && stamp <= observed + 60000 &&
        result.stages[current.stage].state !== 'unknown') {
      result.current = { work_id: work.id, stage: current.stage, updated_at: current.updated_at };
    }
    return result;
  }
  function movement(current, prior) {
    if (!current) return { action: 'hide', previous: null };
    const nextTime = millis(current.updated_at);
    if (!Number.isFinite(nextTime) || !ids.includes(current.stage) || !current.work_id) return { action: 'hide', previous: null };
    if (!prior || prior.work_id !== current.work_id) return { action: 'place', previous: current };
    const oldTime = millis(prior.updated_at);
    if (!Number.isFinite(oldTime) || nextTime < oldTime || (nextTime === oldTime && current.stage !== prior.stage)) return { action: 'hide', previous: null };
    if (nextTime === oldTime || current.stage === prior.stage) return { action: 'hold', previous: current };
    return { action: 'move', previous: current };
  }
  function executorWorking(snapshot, work, now = Date.now()) {
    const workspace = work?.production_workspace;
    const current = Array.isArray(workspace?.sections)
      ? workspace.sections.includes('in_progress') : workspace?.section === 'in_progress';
    const workspaceUpdated = millis(workspace?.updated_at);
    const observed = millis(snapshot?.observed_at);
    return current && workspace?.execution_condition === 'running' &&
      Number.isFinite(workspaceUpdated) && workspaceUpdated <= observed + 60000 &&
      work?.stages?.production?.active === true &&
      project(snapshot, work, now).stages.production.state === 'in_progress';
  }
  return { project, movement, executorWorking };
});
