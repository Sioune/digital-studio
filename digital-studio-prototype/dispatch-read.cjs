'use strict';

// 中央调度（项目簿）只读来源。
// 契约见 中央调度-项目簿只读接口契约.md。这里只做四件事：
// 只读 GET、完整分页、字段规范化、把缺项保留为未知。

const { StudioReadError } = require('./studio-errors.cjs');
const { requestPage } = require('./studio-json-transport.cjs');

const DEFAULT_BASE = 'https://todocheck.replit.app';
const SOURCE_PATH = '/api/v1/studio-read/dispatch';
const SCHEMA = 'project-ledger-studio-read-v1';
const MAX_PAGES = 12;
const PAGE_MAX_BYTES = 4 * 1024 * 1024;
const OPEN_STATUSES = new Set(['planned', 'in_progress', 'waiting', 'blocked']);
// 记录上游到底给了哪些字段："字段缺失"表示这一版数据不提供该事实，
// "字段存在但为 null"表示来源明确说没有。两者不能都算 0。
const INPUT_FIELDS = Symbol('dispatch.input_fields');

function tokenOk(token) {
  return typeof token === 'string' && /^sd_[A-Za-z0-9_-]{12,}$/.test(token);
}

function text(value, max = 400) {
  if (typeof value !== 'string') return null;
  const value2 = value.trim();
  if (!value2) return null;
  return value2.length > max ? value2.slice(0, max) : value2;
}

function stamp(value) {
  return typeof value === 'string' && Number.isFinite(Date.parse(value)) ? value : null;
}

function day(value) {
  if (typeof value !== 'string') return null;
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(value)) ? value : null;
}

function count(value) {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? Math.floor(value) : null;
}

function strList(value, max = 40) {
  if (!Array.isArray(value)) return null;
  const out = [];
  for (const item of value) {
    const id = text(item, 160);
    if (id && !out.includes(id)) out.push(id);
    if (out.length >= max) break;
  }
  return out;
}

function entryAllowed(value, host) {
  if (typeof value !== 'string' || !value) return null;
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:' || url.username || url.password) return null;
    if (url.hostname !== host) return null;
    url.hash = '';
    return url.toString();
  } catch {
    return null;
  }
}

function normalizeDepends(value) {
  if (!Array.isArray(value)) return null;
  const out = [];
  for (const item of value) {
    if (!item || typeof item !== 'object') continue;
    const id = text(item.id, 160);
    if (!id) continue;
    out.push({ id, title: text(item.title, 200), status: text(item.status, 40) });
    if (out.length >= 40) break;
  }
  return out;
}

function normalizeArtifacts(value) {
  if (!Array.isArray(value)) return null;
  const out = [];
  for (const item of value) {
    if (!item || typeof item !== 'object') continue;
    const id = text(item.id, 160);
    if (!id) continue;
    out.push({ id, name: text(item.name, 200) });
    if (out.length >= 40) break;
  }
  return out;
}

function normalizeTask(raw, host) {
  if (!raw || typeof raw !== 'object') return null;
  const id = text(raw.id, 160);
  const title = text(raw.title, 300);
  const updated_at = stamp(raw.updated_at);
  if (!id || !title || !updated_at) return null;
  const confirm = text(raw.confirm_state, 20);
  const item = {
    id,
    project_id: text(raw.project_id, 160),
    title,
    status: text(raw.status, 40) || 'unknown',
    stage: text(raw.stage, 80),
    owner: text(raw.owner, 80),
    priority: text(raw.priority, 20),
    next_action: text(raw.next_action, 300),
    depends_on: normalizeDepends(raw.depends_on),
    blocked: typeof raw.blocked === 'boolean' ? raw.blocked : null,
    blocked_by: strList(raw.blocked_by),
    waiting_on: text(raw.waiting_on, 120),
    waiting_since: stamp(raw.waiting_since),
    confirm_state: confirm && ['none', 'pending', 'confirmed'].includes(confirm) ? confirm : (confirm ? confirm : null),
    due_at: stamp(raw.due_at),
    subtask_total: count(raw.subtask_total),
    subtask_done: count(raw.subtask_done),
    artifacts: normalizeArtifacts(raw.artifacts),
    updated_at,
    revision: count(raw.revision),
    entry_url: entryAllowed(raw.entry_url, host),
  };
  Object.defineProperty(item, INPUT_FIELDS, {
    value: {
      status: typeof raw.status === 'string' && !!raw.status.trim(),
      blocked: Object.prototype.hasOwnProperty.call(raw, 'blocked'),
      waiting_on: Object.prototype.hasOwnProperty.call(raw, 'waiting_on'),
      confirm_state: Object.prototype.hasOwnProperty.call(raw, 'confirm_state'),
    },
    enumerable: false,
  });
  return item;
}

function normalizeProject(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const id = text(raw.id, 160);
  const title = text(raw.title, 300);
  if (!id || !title) return null;
  return {
    id,
    title,
    status: text(raw.status, 40) || 'unknown',
    planned_start_at: day(raw.planned_start_at),
    planned_end_at: day(raw.planned_end_at),
    actual_start_at: day(raw.actual_start_at),
    actual_end_at: day(raw.actual_end_at),
    task_total: count(raw.task_total),
    task_open: count(raw.task_open),
    updated_at: stamp(raw.updated_at),
  };
}

// 计数只在该字段对全部任务都真的出现时才计算；否则返回 null。
// 来源不提供某个事实时显示未知，不能把"没有记录"显示成 0。
function known(list, key) {
  return list.length > 0 && list.every((item) => item[INPUT_FIELDS]?.[key] === true);
}

function deriveCounts(projects, tasks) {
  const total = tasks.length;
  const open = total === 0 ? 0 : (known(tasks, 'status') ? tasks.filter((t) => OPEN_STATUSES.has(t.status)).length : null);
  return {
    projects: projects.length,
    tasks: total,
    open,
    blocked: total === 0 ? 0 : (known(tasks, 'blocked') ? tasks.filter((t) => t.blocked === true).length : null),
    waiting: total === 0 ? 0 : (known(tasks, 'waiting_on') ? tasks.filter((t) => t.waiting_on !== null).length : null),
    confirm: total === 0 ? 0 : (known(tasks, 'confirm_state') ? tasks.filter((t) => t.confirm_state === 'pending').length : null),
  };
}

function normalizeTotals(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const out = {};
  for (const key of ['projects', 'tasks', 'open', 'blocked', 'waiting', 'confirm', 'files']) {
    const value = count(raw[key]);
    if (value !== null) out[key] = value;
  }
  return Object.keys(out).length ? out : null;
}

function validatePage(page, now) {
  if (!page || typeof page !== 'object') throw new StudioReadError('invalid_schema');
  if (page.schema !== SCHEMA || page.read_only !== true || page.source_system !== 'project-ledger') throw new StudioReadError('invalid_schema');
  const observed = stamp(page.observed_at);
  if (!observed) throw new StudioReadError('invalid_schema');
  const observedMs = Date.parse(observed);
  if (observedMs > now() + 60000 || now() - observedMs > 300000) throw new StudioReadError('invalid_schema');
  if (!Array.isArray(page.projects) || !Array.isArray(page.tasks)) throw new StudioReadError('invalid_schema');
  const revision = count(page.revision);
  if (revision === null) throw new StudioReadError('invalid_schema');
  return { observed, revision };
}

function createDispatchReader({ token, base = DEFAULT_BASE, getPage = requestPage, now = () => Date.now(), pageTimeoutMs = 15000 } = {}) {
  if (!tokenOk(token)) return null;
  let host;
  let baseUrl;
  try {
    baseUrl = new URL(base);
    if (baseUrl.protocol !== 'https:') return null;
    host = baseUrl.hostname;
  } catch {
    return null;
  }
  let lastSnapshot = null;

  async function readDispatch({ signal } = {}) {
    signal?.throwIfAborted();
    const started = now();
    let cursor = null;
    const seen = new Set();
    const projects = new Map();
    const tasks = new Map();
    let observed = null;
    let revision = null;
    let generated = null;
    let totals = null;
    let dropped = 0;
    let pages = 0;

    for (let page = 0; page < MAX_PAGES; page++) {
      const url = new URL(SOURCE_PATH, baseUrl);
      url.searchParams.set('limit', '200');
      if (cursor) url.searchParams.set('cursor', cursor);
      let body;
      try {
        body = await getPage(url.toString(), token, {
          signal,
          timeoutMs: Math.max(1000, pageTimeoutMs - (now() - started)),
          maxBytes: PAGE_MAX_BYTES,
        });
      } catch (error) {
        throw error instanceof StudioReadError ? error : new StudioReadError('upstream_network');
      }
      const pageMeta = validatePage(body, now);
      pages += 1;
      if (!observed || Date.parse(pageMeta.observed) < Date.parse(observed)) observed = pageMeta.observed;
      if (revision !== null && pageMeta.revision !== revision) throw new StudioReadError('pagination_error');
      revision = pageMeta.revision;
      generated = stamp(body.generated_at) || generated;
      if (!totals) totals = normalizeTotals(body.totals);

      for (const raw of body.projects) {
        const item = normalizeProject(raw);
        if (!item) { dropped += 1; continue; }
        const previous = projects.get(item.id);
        if (previous && JSON.stringify(previous) !== JSON.stringify(item)) throw new StudioReadError('pagination_error');
        projects.set(item.id, item);
      }
      for (const raw of body.tasks) {
        const item = normalizeTask(raw, host);
        if (!item) { dropped += 1; continue; }
        const previous = tasks.get(item.id);
        if (previous && JSON.stringify(previous) !== JSON.stringify(item)) throw new StudioReadError('pagination_error');
        tasks.set(item.id, item);
      }

      const next = body.next_cursor;
      if (next === null || next === undefined || next === '') break;
      if (typeof next !== 'string' || next.length > 1024 || seen.has(next)) throw new StudioReadError('pagination_error');
      seen.add(next);
      cursor = next;
      if (page === MAX_PAGES - 1) throw new StudioReadError('pagination_error');
    }

    signal?.throwIfAborted();
    const projectList = [...projects.values()];
    const taskList = [...tasks.values()].sort((a, b) => Date.parse(b.updated_at) - Date.parse(a.updated_at));
    const snapshot = {
      version: 1,
      status: 'ok',
      source: 'project-ledger',
      base_url: baseUrl.origin,
      observed_at: observed,
      generated_at: generated,
      revision,
      pages,
      dropped,
      totals,
      counts: deriveCounts(projectList, taskList),
      projects: projectList,
      tasks: taskList,
      fetched_at: new Date(now()).toISOString(),
    };
    lastSnapshot = snapshot;
    return snapshot;
  }

  readDispatch.status = async function status() {
    if (!lastSnapshot) return { version: 1, source: 'project-ledger', status: 'unread', read_at: null };
    return {
      version: 1,
      source: 'project-ledger',
      status: 'ok',
      observed_at: lastSnapshot.observed_at,
      revision: lastSnapshot.revision,
      counts: lastSnapshot.counts,
      totals: lastSnapshot.totals,
      read_at: lastSnapshot.fetched_at,
    };
  };
  readDispatch.baseUrl = baseUrl.origin;
  return readDispatch;
}

module.exports = { createDispatchReader, tokenOk, OPEN_STATUSES, SCHEMA, DEFAULT_BASE };
