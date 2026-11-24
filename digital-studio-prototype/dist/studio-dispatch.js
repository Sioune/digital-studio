(function (root) {
  'use strict';

  // 中央调度工作区：与“怎么用好AI”同一套空间语言，数据来自项目簿只读来源。
  // 这里只呈现来源明确给出的事实；缺失、未提供和失败分别显示，不填零。

  const API_SNAPSHOT = '/api/studio/dispatch';
  const API_STATUS = '/api/studio/dispatch/status';
  const REGION = (root.StudioRegions && root.StudioRegions.byId) ? root.StudioRegions.byId('central-dispatch') : null;
  const ROOM_ART = (REGION && REGION.art) || '/dispatch-room-v1.png';
  const OPEN_STATUSES = ['planned', 'in_progress', 'waiting', 'blocked'];
  const STATUS_TEXT = { planned: '计划中', in_progress: '进行中', waiting: '等待', blocked: '阻塞', done: '完成', cancelled: '已取消', unknown: '未知' };
  const STATUS_TONE = { planned: 'idle', in_progress: 'run', waiting: 'wait', blocked: 'bad', done: 'done', cancelled: 'mute', unknown: 'mute' };
  const CODE_TEXT = {
    not_configured: '还没有保存项目簿只读令牌',
    upstream_unauthorized: '项目簿拒绝了这个只读令牌',
    upstream_forbidden: '项目簿不允许这次读取',
    upstream_timeout: '读取项目簿超时',
    upstream_network: '连不上项目簿',
    upstream_rate_limited: '项目簿限流',
    upstream_http_error: '项目簿返回错误',
    upstream_not_found: '项目簿没有这个只读接口',
    not_found: '项目簿没有这个只读接口（后台可能还是旧版）',
    invalid_schema: '项目簿返回的结构不符合契约',
    pagination_error: '分页或版本不一致',
    response_too_large: '返回内容超出上限',
    unavailable: '来源暂时不可用',
  };
  // 五块屏的名称与几何都来自 StudioRegions，本文件不再写死坐标。
  const SCREENS = ((REGION && REGION.room && REGION.room.screens) || []).map((screen) => ({
    id: screen.id, name: screen.label, hint: screen.hint,
  }));

  function layoutRules() {
    const screens = (REGION && REGION.room && REGION.room.screens) || [];
    const plaqueTop = (REGION && REGION.room && REGION.room.plaqueTop) || '23.2%';
    return screens.map((screen, index) => [
      `.sd-plaque:nth-of-type(${index + 1}){left:${screen.plaqueLeft};top:${plaqueTop}}`,
      `.sd-monitor:nth-child(${index + 1}){left:${screen.left};top:${screen.top};width:${screen.width};height:${screen.height}}`,
    ].join('')).join('');
  }

  const state = {
    open: false,
    loading: false,
    error: null,
    snapshot: null,
    readAt: null,
    screen: null,
    filter: 'all',
    selected: null,
    abort: null,
    lastStatusCheck: 0,
    available: 'unknown',
  };

  /* ---------- 小工具 ---------- */
  function el(tag, cls, text) {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text !== undefined && text !== null) node.textContent = text;
    return node;
  }
  function timeText(iso) {
    if (!iso) return '未知';
    const date = new Date(iso);
    if (!Number.isFinite(date.getTime())) return '未知';
    return date.toLocaleString('zh-CN', { hour12: false, month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' });
  }
  function clock(date) {
    return date.toLocaleTimeString('zh-CN', { hour12: false });
  }
  function todayKey() {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  }
  function statusText(task) {
    return STATUS_TEXT[task.status] || task.status || '未知';
  }
  function taskFieldKnown(tasks, key) {
    if (!tasks.length) return true;
    return tasks.some((task) => task[key] !== null && task[key] !== undefined);
  }
  function countOrUnknown(value) {
    return typeof value === 'number' && Number.isFinite(value) ? String(value) : '未知';
  }
  function countOf(snapshot, key) {
    const totals = snapshot?.totals;
    if (totals && typeof totals[key] === 'number') return totals[key];
    const counts = snapshot?.counts;
    if (counts && typeof counts[key] === 'number') return counts[key];
    return null;
  }

  /* ---------- 样式 ---------- */
  const CSS = `
.sd-board,.sd-board *{box-sizing:border-box}
.sd-board{position:fixed;inset:0;z-index:24;display:none;background:radial-gradient(ellipse at 50% -18%,#14373b 0,#07191e 46%,#020b10 86%);color:#e9fffa;overflow:hidden}
.sd-board[data-open="true"]{display:block}
.sd-shell{position:relative;height:100dvh;display:flex;flex-direction:column;min-height:0}
.sd-top{display:flex;align-items:flex-start;justify-content:space-between;gap:16px;padding:14px 20px 8px;flex:none}
.sd-kicker{font-size:10px;letter-spacing:.22em;color:#7fbfb2;font-weight:600}
.sd-top h2{margin:2px 0 3px;font-size:20px;font-weight:650;letter-spacing:.04em;color:#e6fff7}
.sd-top p{margin:0;font-size:11.5px;color:#9cc3ba}
.sd-tools{display:flex;align-items:center;gap:8px;flex:none}
.sd-btn{border:1px solid #99ded2a0;border-radius:5px;background:#041b1fd9;color:#e4fff7;padding:8px 12px;font-size:12.5px;font-family:inherit;cursor:pointer;white-space:nowrap}
.sd-btn:hover{background:#0a2f34e8;border-color:#b8f4e6}
.sd-btn:focus-visible{outline:2px solid #c6fff0;outline-offset:2px}
.sd-sync{font-size:11px;color:#a9d3c8;min-width:150px;text-align:right;white-space:nowrap}
.sd-sync[data-tone="bad"]{color:#f3b3a6}
.sd-sync[data-tone="warn"]{color:#f0d19a}
.sd-stage{flex:1;min-height:0;display:flex;align-items:center;justify-content:center;padding:0 10px 10px;overflow:auto}
.sd-scene{position:relative;width:min(100%,177.68dvh);aspect-ratio:1672/941;flex:none;background-image:url('${ROOM_ART}');background-size:100% 100%;background-position:center;border-radius:6px}
.sd-plaque{position:absolute;z-index:2;transform:translateX(-50%);min-width:5.2%;border:1px solid #6ce8d9a8;border-radius:5px;background:linear-gradient(180deg,#0c4450e8,#062630f0);box-shadow:0 0 14px #1fd6c033,inset 0 0 12px #34f2dd1f;color:#d9fff8;padding:.12em .6em;font-weight:650;font-size:clamp(11px,.92vw,16px);letter-spacing:.08em;cursor:pointer;font-family:inherit;text-align:center;text-shadow:0 0 8px #45f0dc55}
.sd-plaque:hover,.sd-plaque:focus-visible{outline:2px solid #a8fff1;outline-offset:2px;background:linear-gradient(180deg,#115661f0,#07303af5)}
${layoutRules()}
.sd-monitor{position:absolute;display:flex;flex-direction:column;gap:2px;min-width:0;min-height:0;padding:6px 7px 5px;border-radius:6px;background:#042b35d6;box-shadow:inset 0 0 0 1px #45e6d426,inset 0 0 20px #02181fcc;overflow:hidden;cursor:pointer;text-align:left;font-family:inherit;color:#f0fffa}
.sd-monitor:hover,.sd-monitor:focus-visible{outline:none;background:#0a4a52e8;box-shadow:inset 0 0 0 1px #8ff6dd77,inset 0 0 24px #2fd9c433}
.sd-monitor[data-state="unknown"],.sd-monitor[data-state="failed"]{background:#0b2f36e6;box-shadow:inset 0 0 0 1px #5e8f8a55,inset 0 0 22px #02181fcc}
.sd-monitor[data-state="failed"] .sd-head span{color:#e7c497}
.sd-unknown{flex:1;min-height:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:5px;text-align:center;padding:0 4px;color:#a9c8bf}
.sd-unknown b{font-size:clamp(11px,.92vw,15px);font-weight:600;letter-spacing:.1em;color:#cfe6de}
.sd-unknown small{font-size:clamp(9px,.7vw,11px);line-height:1.35;color:#9bb8b0}
.sd-head{display:flex;align-items:baseline;justify-content:space-between;gap:4px;flex:none;border-bottom:1px solid #a3d9d13a;padding-bottom:3px}
.sd-head h3{margin:0;font-size:clamp(12px,.94vw,15px);font-weight:650;letter-spacing:.03em;line-height:1.15}
.sd-head span{font-size:clamp(10px,.72vw,11.5px);color:#a9d3c8;white-space:nowrap}
.sd-items{flex:1;min-height:0;display:flex;flex-direction:column;gap:3px;overflow:hidden}
.sd-item{flex:1 1 0;min-height:0;display:flex;flex-direction:column;justify-content:center;gap:1px;padding:2px 0;border:0;border-bottom:1px solid #a4cfc12d;background:none;color:inherit;text-align:left;font-family:inherit;cursor:pointer;overflow:hidden}
.sd-item:last-child{border-bottom:0}
.sd-item:hover,.sd-item:focus-visible{outline:none;background:#0d4a4a99}
.sd-item b{font-size:clamp(10px,.8vw,13px);font-weight:600;line-height:1.2;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.sd-item small{font-size:clamp(9px,.7vw,11.5px);line-height:1.15;color:#a6cec4;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.sd-item[data-tone="bad"] small{color:#ffb4a6}
.sd-item[data-tone="wait"] small{color:#f0d49a}
.sd-more{flex:none;margin-top:auto;border:0;border-top:1px solid #a4cfc12d;background:none;color:#9fe0cd;font-size:clamp(9px,.66vw,11px);padding:3px 0 0;text-align:left;font-family:inherit;cursor:pointer}
.sd-more:hover{color:#d8fff2}
.sd-note{flex:none;margin:2px 0 0;font-size:clamp(9px,.66vw,11px);color:#a6cec4;line-height:1.2}
.sd-focus{position:absolute;inset:0;z-index:4;display:none;flex-direction:column;background:#03151ae6;backdrop-filter:blur(3px)}
.sd-focus[data-open="true"]{display:flex}
.sd-focus-head{display:flex;align-items:center;justify-content:space-between;gap:14px;padding:16px max(22px,calc(50% - 620px)) 10px;flex:none}.sd-focus-head h3{margin:0;font-size:18px;font-weight:650}.sd-focus-head p{margin:2px 0 0;font-size:11.5px;color:#9cc3ba}
.sd-chips{display:flex;flex-wrap:wrap;gap:6px;padding:0 max(22px,calc(50% - 620px)) 12px;flex:none}
.sd-chip{border:1px solid #668b80aa;border-radius:999px;background:#08262b;color:#b8dcd3;padding:5px 11px;font-size:12px;font-family:inherit;cursor:pointer}
.sd-chip[aria-pressed="true"]{border-color:#f0ce92;background:#3d3220;color:#ffe9bf}
.sd-list{flex:1;min-height:0;overflow:auto;padding:0 max(22px,calc(50% - 620px)) 22px;display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,340px),1fr));gap:10px;align-content:start;overscroll-behavior:contain;width:100%}
.sd-card{display:grid;gap:6px;padding:13px 15px;border:1px solid #5c8f8499;border-left:3px solid #5c8f84;border-radius:6px;background:linear-gradient(140deg,#0b3037,#061c22);color:inherit;text-align:left;font-family:inherit;cursor:pointer;min-width:0;align-content:center;min-height:96px}
.sd-card[data-tone="bad"]{border-left-color:#e2857c}
.sd-card[data-tone="wait"]{border-left-color:#d8b678}
.sd-card[data-tone="run"]{border-left-color:#57d8bf}
.sd-card[data-tone="done"]{border-left-color:#7fc79a}
.sd-card:hover{border-color:#8ff0d9aa;background:linear-gradient(140deg,#0d4149,#07262d)}
.sd-card:hover .sd-card-title{text-decoration:underline}
.sd-card-top{display:flex;align-items:flex-start;gap:7px;min-width:0}
.sd-card-title{font-size:13.5px;font-weight:600;line-height:1.32;color:#effff9;overflow-wrap:anywhere}
.sd-pill{flex:none;margin-top:1px;padding:1px 6px;border-radius:999px;border:1px solid #6fa99c88;font-size:10.5px;line-height:1.5;letter-spacing:.02em;color:#bfe6da;white-space:nowrap}
.sd-pill[data-tone="run"]{border-color:#57d8bfaa;color:#9df3dc}
.sd-pill[data-tone="bad"]{border-color:#e2857caa;color:#ffbdb1;background:#3a1a1c66}
.sd-pill[data-tone="wait"]{border-color:#d8b678aa;color:#f5dcaa;background:#392f1c66}
.sd-pill[data-tone="done"]{border-color:#7fc79aaa;color:#b6ecc8}
.sd-card-meta{font-size:11.5px;color:#a6cec4;line-height:1.45}
.sd-card-extra{font-size:11.5px;color:#cfe9e0;line-height:1.45;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.sd-empty{padding:24px 4px;color:#a6cec4;font-size:13px;line-height:1.6;grid-column:1/-1}
.sd-detail{position:absolute;z-index:6;top:0;right:0;bottom:0;width:min(430px,94vw);display:none;flex-direction:column;background:linear-gradient(180deg,#08262cf7,#04161bfa);border-left:1px solid #6fa99c66;box-shadow:-18px 0 40px #0008}
.sd-detail[data-open="true"]{display:flex}
.sd-detail-head{display:flex;align-items:flex-start;justify-content:space-between;gap:10px;padding:14px 16px 10px;border-bottom:1px solid #6fa99c44;flex:none}
.sd-detail-head h4{margin:0;font-size:15px;line-height:1.35;font-weight:650}
.sd-detail-head p{margin:3px 0 0;font-size:11px;color:#9cc3ba}
.sd-detail-body{flex:1;min-height:0;overflow:auto;padding:12px 16px 18px;display:flex;flex-direction:column;gap:7px;overscroll-behavior:contain}
.sd-row{display:grid;grid-template-columns:88px 1fr;gap:8px;font-size:12px;line-height:1.45}
.sd-row dt{margin:0;color:#8fb7ad}
.sd-row dd{margin:0;color:#eaf7f2;word-break:break-word}
.sd-detail-foot{flex:none;padding:10px 16px 14px;border-top:1px solid #6fa99c44;display:flex;gap:8px;justify-content:flex-end}
.sd-link{display:inline-block;text-decoration:none;border:1px solid #e0b877cc;border-radius:5px;background:#40352099;color:#ffe9c2;padding:8px 12px;font-size:12.5px}
.sd-link:hover{background:#57462b}
.sd-tagline{font-size:11px;color:#9cc3ba}
.sd-tag[data-tone="bad"]{color:#ffb4a6}
.sd-tag[data-tone="wait"]{color:#f0d49a}
.sd-tag[data-tone="done"]{color:#a8e8c0}
.tag[data-source-state="connected"] .tiny{fill:#8ff0d9}
.tag[data-source-state="connected"] rect{stroke:#6fd8c0aa}
.tag[data-source-state="loading"] .tiny{fill:#e6cf9a}
.tag[data-source-state="failed"] .tiny{fill:#f0a99c}
.tag[data-source-state="failed"] rect{stroke:#e08a7c99}
@media(max-width:1180px){.sd-monitor{padding:4px}.sd-item small{display:none}}
@media(max-width:820px){
 .sd-top{flex-direction:column;align-items:flex-start;padding:12px 12px 6px}
 .sd-tools{width:100%;justify-content:flex-end;flex-wrap:wrap}
 .sd-sync{width:100%;text-align:left;min-width:0}
 .sd-stage{padding:0 10px 14px;align-items:flex-start;overflow:auto}
 .sd-scene{background-image:none;background:#04161b;aspect-ratio:auto;width:100%;display:flex;flex-direction:column;gap:8px;padding:10px;border:1px solid #2b5a55;border-radius:8px}
 .sd-plaque{display:none}
 .sd-scene .sd-monitor{position:static;left:auto;top:auto;width:100%;height:auto;min-height:104px;padding:8px 10px;gap:5px}
 .sd-scene .sd-monitor .sd-items{gap:4px}
 .sd-scene .sd-item{min-height:44px}
 .sd-scene .sd-item small{display:block}
 .sd-focus-head,.sd-chips,.sd-list{padding-left:12px;padding-right:12px}
 .sd-detail{width:100%}
}
@media(prefers-reduced-motion:reduce){.sd-board *{animation:none!important;transition:none!important}}
`;

  /* ---------- DOM ---------- */
  let board = null;
  let nodes = null;

  function ensureStyles() {
    if (document.getElementById('studio-dispatch-style')) return;
    const style = el('style');
    style.id = 'studio-dispatch-style';
    style.textContent = CSS;
    document.head.append(style);
  }

  function build() {
    if (board) return;
    ensureStyles();
    board = el('section', 'sd-board');
    board.dataset.open = 'false';
    board.setAttribute('role', 'dialog');
    board.setAttribute('aria-modal', 'true');
    board.setAttribute('aria-label', '中央调度工作区');

    const shell = el('div', 'sd-shell');
    const top = el('header', 'sd-top');
    const heading = el('div');
    heading.append(
      el('div', 'sd-kicker', 'CENTRAL DISPATCH / PROJECT LEDGER'),
      el('h2', '', '中央调度 · 工作区'),
      el('p', '', '项目簿真实只读 · 项目 → 任务 → 依赖 → 等待 → 下一步'),
    );
    const tools = el('div', 'sd-tools');
    const sync = el('span', 'sd-sync');
    sync.id = 'sd-sync';
    sync.setAttribute('role', 'status');
    sync.setAttribute('aria-live', 'polite');
    const refresh = el('button', 'sd-btn', '刷新数据');
    refresh.type = 'button';
    refresh.id = 'sd-refresh';
    const close = el('button', 'sd-btn', '返回工作室 ×');
    close.type = 'button';
    close.id = 'sd-close';
    tools.append(sync, refresh, close);
    top.append(heading, tools);

    const stage = el('div', 'sd-stage');
    const scene = el('div', 'sd-scene');
    const plaques = el('div');
    for (const screen of SCREENS) {
      const plaque = el('button', 'sd-plaque', screen.name);
      plaque.type = 'button';
      plaque.dataset.screen = screen.id;
      plaque.title = `查看${screen.name}全部记录`;
      plaques.append(plaque);
    }
    const monitors = el('div');
    for (const screen of SCREENS) {
      const monitor = el('button', 'sd-monitor');
      monitor.type = 'button';
      monitor.dataset.screen = screen.id;
      monitor.setAttribute('aria-label', `${screen.name}：${screen.hint}`);
      monitor.append(el('div', 'sd-head'), el('div', 'sd-items'), el('div', 'sd-note'));
      monitors.append(monitor);
    }
    scene.append(plaques, monitors);
    stage.append(scene);

    const focus = el('div', 'sd-focus');
    focus.dataset.open = 'false';
    const focusHead = el('div', 'sd-focus-head');
    const focusTitle = el('div');
    focusTitle.append(el('h3', '', '明细'), el('p', '', ''));
    const focusClose = el('button', 'sd-btn', '返回画面');
    focusClose.type = 'button';
    focusHead.append(focusTitle, focusClose);
    const chips = el('div', 'sd-chips');
    const list = el('div', 'sd-list');
    focus.append(focusHead, chips, list);

    const detail = el('aside', 'sd-detail');
    detail.dataset.open = 'false';
    const detailHead = el('div', 'sd-detail-head');
    const detailTitle = el('div');
    detailTitle.append(el('h4', '', '记录'), el('p', '', ''));
    const detailClose = el('button', 'sd-btn', '关闭');
    detailClose.type = 'button';
    detailHead.append(detailTitle, detailClose);
    const detailBody = el('div', 'sd-detail-body');
    const detailFoot = el('div', 'sd-detail-foot');
    detail.append(detailHead, detailBody, detailFoot);

    shell.append(top, stage, focus, detail);
    board.append(shell);
    document.body.append(board);

    nodes = {
      sync, refresh, close, focus, chips, list,
      focusTitle: focusTitle.querySelector('h3'),
      focusSub: focusTitle.querySelector('p'),
      focusClose,
      detail, detailBody, detailFoot,
      detailTitle: detailTitle.querySelector('h4'),
      detailSub: detailTitle.querySelector('p'),
      detailClose,
      monitors: [...monitors.children],
      plaques: [...plaques.children],
    };

    close.addEventListener('click', () => closeBoard());
    refresh.addEventListener('click', () => refreshSnapshot({ focus: true }));
    focusClose.addEventListener('click', () => closeFocus());
    detailClose.addEventListener('click', () => closeDetail());
    for (const monitor of nodes.monitors) monitor.addEventListener('click', () => openFocus(monitor.dataset.screen));
    for (const plaque of nodes.plaques) plaque.addEventListener('click', () => openFocus(plaque.dataset.screen));
    board.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && !event.isComposing) {
        event.stopPropagation();
        if (state.selected) closeDetail();
        else if (state.screen) closeFocus();
        else closeBoard();
      }
    });
  }

  /* ---------- 数据到屏 ---------- */
  function tasks(snapshot) {
    return Array.isArray(snapshot?.tasks) ? snapshot.tasks : [];
  }
  function projects(snapshot) {
    return Array.isArray(snapshot?.projects) ? snapshot.projects : [];
  }

  function screenModel(id) {
    const snapshot = state.snapshot;
    const all = tasks(snapshot);
    const projectById = new Map(projects(snapshot).map((project) => [project.id, project]));
    const projectName = (task) => projectById.get(task.project_id)?.title || '项目未知';
    const updated = (value) => `更新 ${timeText(value)}`;
    const known = {
      next: taskFieldKnown(all, 'next_action'),
      blocked: taskFieldKnown(all, 'blocked') || taskFieldKnown(all, 'depends_on'),
      waiting: taskFieldKnown(all, 'waiting_on') || taskFieldKnown(all, 'confirm_state'),
    };
    if (id === 'projects') {
      const list = projects(snapshot).map((project) => {
        const progress = project.task_open !== null && project.task_total !== null ? `任务 ${project.task_open}/${project.task_total}` : '任务数未知';
        const period = [project.planned_start_at || '进场未知', project.planned_end_at || '计划完成未知'].join(' → ');
        return {
          kind: 'project',
          id: project.id,
          title: project.title,
          badge: STATUS_TEXT[project.status] || project.status || '未知',
          tone: STATUS_TONE[project.status] || 'mute',
          meta: progress,
          extra: period,
          raw: project,
        };
      });
      return { list, known: true, count: countOf(snapshot, 'projects') ?? list.length };
    }
    if (id === 'tasks') {
      const statusKnown = taskFieldKnown(all, 'status');
      const list = all
        .filter((task) => (statusKnown ? OPEN_STATUSES.includes(task.status) : false))
        .map((task) => ({
          kind: 'task',
          id: task.id,
          title: task.title,
          badge: statusText(task),
          tone: STATUS_TONE[task.status] || 'mute',
          meta: `${projectName(task)} · ${updated(task.updated_at)}`,
          extra: task.next_action || '',
          raw: task,
        }));
      return { list, known: statusKnown, count: countOf(snapshot, 'open') ?? (statusKnown ? list.length : null) };
    }
    if (id === 'blocked') {
      const list = all
        .filter((task) => {
          if (task.blocked === true) return true;
          if (task.blocked === null && Array.isArray(task.depends_on)) {
            return task.depends_on.some((dep) => dep.status && !['done', 'cancelled'].includes(dep.status));
          }
          return false;
        })
        .map((task) => {
          const pending = (task.depends_on || []).filter((dep) => dep.status && !['done', 'cancelled'].includes(dep.status));
          const reason = pending.length ? `前序《${pending[0].title || pending[0].id}》尚未完成` : '来源判定为阻塞';
          return {
            kind: 'task',
            id: task.id,
            title: task.title,
            badge: task.blocked === true ? '阻塞' : '前序未完成',
            tone: 'bad',
            meta: `${projectName(task)} · ${statusText(task)}`,
            extra: task.blocked === null ? `${reason}（来源未判定阻塞）` : reason,
            raw: task,
          };
        });
      return { list, known: known.blocked, count: countOf(snapshot, 'blocked') ?? (known.blocked ? list.length : null) };
    }
    if (id === 'waiting') {
      const list = all
        .filter((task) => task.waiting_on !== null || task.confirm_state === 'pending')
        .map((task) => ({
          kind: 'task',
          id: task.id,
          title: task.title,
          badge: task.waiting_on !== null ? '等待' : '待确认',
          tone: 'wait',
          meta: `${projectName(task)} · ${updated(task.updated_at)}`,
          extra: [task.waiting_on ? `等待：${task.waiting_on}` : '', task.waiting_since ? `起于 ${timeText(task.waiting_since)}` : '', task.confirm_state === 'pending' ? '本人确认未完成' : ''].filter(Boolean).join(' · '),
          raw: task,
        }));
      return { list, known: known.waiting, count: countOf(snapshot, 'waiting') ?? (known.waiting ? list.length : null) };
    }
    const list = all
      .filter((task) => task.next_action !== null)
      .map((task) => ({
        kind: 'task',
        id: task.id,
        title: task.title,
        badge: statusText(task),
        tone: STATUS_TONE[task.status] || 'mute',
        meta: `${projectName(task)} · ${updated(task.updated_at)}`,
        extra: task.next_action,
        raw: task,
      }));
    return { list, known: known.next, count: known.next ? list.length : null };
  }

  /* ---------- 渲染 ---------- */
  function renderSync() {
    if (!nodes) return;
    const sync = nodes.sync;
    sync.dataset.tone = '';
    if (state.loading) {
      sync.textContent = '同步中…';
      sync.dataset.tone = 'warn';
      return;
    }
    if (state.error) {
      sync.textContent = state.error === 'not_configured'
        ? '还没有保存项目簿令牌 · 房间可看，数据未知'
        : `${CODE_TEXT[state.error] || '来源失败'} · 未显示旧数`;
      sync.dataset.tone = 'bad';
      return;
    }
    if (!state.snapshot) {
      sync.textContent = state.error === null && !state.snapshot ? '读取中…' : '未知';
      return;
    }
    const snapshot = state.snapshot;
    sync.textContent = `观察 ${timeText(snapshot.observed_at)} · 版本 ${snapshot.revision} · 读取 ${state.readAt ? clock(state.readAt) : timeText(snapshot.fetched_at)}`;
  }

  function renderMonitors() {
    if (!nodes) return;
    const failed = !!state.error && !state.snapshot;
    for (const monitor of nodes.monitors) {
      const id = monitor.dataset.screen;
      const head = monitor.querySelector('.sd-head');
      const items = monitor.querySelector('.sd-items');
      const note = monitor.querySelector('.sd-note');
      head.replaceChildren();
      items.replaceChildren();
      note.textContent = '';
      monitor.dataset.state = state.loading ? 'loading' : failed ? 'failed' : state.snapshot ? 'ok' : 'unknown';
      const label = SCREENS.find((screen) => screen.id === id);
      const headTitle = el('h3', '', label.name);
      const headCount = el('span', '', '');
      head.append(headTitle, headCount);

      if (state.loading && !state.snapshot) {
        headCount.textContent = '同步中';
        const box = el('div', 'sd-unknown');
        box.append(el('b', '', '同步中'), el('small', '', '正在读取项目簿'));
        items.append(box);
        continue;
      }
      if (failed) {
        headCount.textContent = '未知';
        const box = el('div', 'sd-unknown');
        box.append(el('b', '', '未知'), el('small', '', CODE_TEXT[state.error] || '来源失败'));
        items.append(box);
        continue;
      }
      if (!state.snapshot) {
        headCount.textContent = '—';
        const box = el('div', 'sd-unknown');
        box.append(el('b', '', '未读取'), el('small', '', '尚未读取项目簿'));
        items.append(box);
        continue;
      }
      const model = screenModel(id);
      headCount.textContent = countOrUnknown(model.count);
      if (!model.known) {
        const box = el('div', 'sd-unknown');
        box.append(el('b', '', '未知'), el('small', '', '来源未提供这类记录'));
        items.append(box);
        continue;
      }
      if (!model.list.length) {
        const box = el('div', 'sd-unknown');
        box.append(el('b', '', '0'), el('small', '', id === 'blocked' ? '没有阻塞记录' : id === 'waiting' ? '没有等待记录' : '没有记录'));
        items.append(box);
        continue;
      }
      const shown = model.list.slice(0, 2);
      for (const item of shown) {
        const button = el('button', 'sd-item');
        button.type = 'button';
        button.dataset.tone = item.tone;
        const line = `${item.badge} · ${item.extra || item.meta}`;
        button.title = `${item.title}\n${line}`;
        button.append(el('b', '', item.title), el('small', '', line));
        button.addEventListener('click', (event) => {
          event.stopPropagation();
          openDetail(item);
        });
        items.append(button);
      }
      if (model.list.length > shown.length) {
        const more = el('button', 'sd-more', `还有 ${model.list.length - shown.length} 项 →`);
        more.type = 'button';
        more.addEventListener('click', (event) => {
          event.stopPropagation();
          openFocus(id);
        });
        items.append(more);
      }
    }
  }

  function render() {
    if (!nodes) return;
    renderSync();
    renderMonitors();
    if (state.screen) renderFocus();
    if (state.selected) renderDetail();
  }

  /* ---------- 聚焦列表 ---------- */
  function openFocus(screenId) {
    build();
    state.screen = screenId;
    state.filter = 'all';
    if (!state.snapshot && !state.loading) refreshSnapshot({ focus: false });
    nodes.focus.dataset.open = 'true';
    renderFocus();
    const close = nodes.focus.querySelector('.sd-btn');
    close?.focus?.();
  }
  function closeFocus() {
    state.screen = null;
    if (nodes) nodes.focus.dataset.open = 'false';
    document.querySelector('.sd-plaque')?.focus?.();
  }

  function renderFocus() {
    if (!nodes || !state.screen) return;
    const label = SCREENS.find((screen) => screen.id === state.screen);
    const model = state.snapshot ? screenModel(state.screen) : { list: [], known: true, count: null };
    nodes.focusTitle.textContent = `${label.name} · ${label.hint}`;
    nodes.focusSub.textContent = state.snapshot
      ? `共 ${countOrUnknown(model.count)} 项 · 观察 ${timeText(state.snapshot.observed_at)} · 版本 ${state.snapshot.revision}`
      : '尚未读取';

    const chips = [];
    if (model.list.length) {
      chips.push({ id: 'all', label: '全部', test: () => true });
      if (state.screen === 'tasks') {
        chips.push({ id: 'in_progress', label: '进行中', test: (item) => item.raw.status === 'in_progress' });
        chips.push({ id: 'blocked', label: '阻塞', test: (item) => item.raw.status === 'blocked' });
        chips.push({ id: 'waiting', label: '等待', test: (item) => item.raw.status === 'waiting' });
      }
      if (state.screen === 'waiting') {
        chips.push({ id: 'confirm', label: '待确认', test: (item) => item.raw.confirm_state === 'pending' });
        chips.push({ id: 'feedback', label: '等待反馈', test: (item) => item.raw.waiting_on !== null });
      }
      if (state.screen === 'projects' || state.screen === 'blocked' || state.screen === 'next') {
        chips.push({ id: 'today', label: '今日更新', test: (item) => (item.raw.updated_at || '').startsWith(todayKey()) });
      }
    }
    if (!chips.some((chip) => chip.id === state.filter)) state.filter = 'all';
    nodes.chips.replaceChildren();
    for (const chip of chips) {
      const button = el('button', 'sd-chip', chip.label);
      button.type = 'button';
      button.dataset.filter = chip.id;
      button.setAttribute('aria-pressed', String(state.filter === chip.id));
      button.addEventListener('click', () => {
        state.filter = chip.id;
        renderFocus();
      });
      nodes.chips.append(button);
    }

    const active = chips.find((chip) => chip.id === state.filter);
    const rows = model.list.filter((item) => (active ? active.test(item) : true));
    nodes.list.replaceChildren();
    if (!state.snapshot) {
      nodes.list.append(el('p', 'sd-empty', state.loading ? '正在读取项目簿…' : '还没有读取到数据。'));
      return;
    }
    if (state.error && !state.snapshot) {
      nodes.list.append(el('p', 'sd-empty', `${CODE_TEXT[state.error] || '来源失败'}。没有用旧画面代替这次读取。`));
      return;
    }
    if (!model.known) {
      nodes.list.append(el('p', 'sd-empty', '项目簿这一版数据没有提供这项事实，因此这里显示未知，而不是零条。'));
      return;
    }
    if (!rows.length) {
      nodes.list.append(el('p', 'sd-empty', model.list.length ? '当前筛选下没有记录。' : '来源里确实没有符合条件的记录。'));
      return;
    }
    for (const item of rows) {
      const card = el('button', 'sd-card');
      card.type = 'button';
      card.dataset.tone = item.tone;
      const top = el('div', 'sd-card-top');
      top.append(el('span', 'sd-pill', item.badge || ''), el('span', 'sd-card-title', item.title));
      top.firstChild.dataset.tone = item.tone;
      card.append(top);
      const meta = [item.meta].filter(Boolean).join(' · ');
      if (meta) card.append(el('span', 'sd-card-meta', meta));
      if (item.extra) card.append(el('span', 'sd-card-extra', item.extra));
      card.addEventListener('click', () => openDetail(item));
      nodes.list.append(card);
    }
  }

  /* ---------- 详情 ---------- */
  function row(dl, label, value) {
    const wrap = el('dl', 'sd-row');
    wrap.append(el('dt', '', label), el('dd', '', value));
    dl.append(wrap);
  }
  function openDetail(item) {
    state.selected = item;
    if (nodes) nodes.detail.dataset.open = 'true';
    renderDetail();
  }
  function closeDetail() {
    state.selected = null;
    if (nodes) nodes.detail.dataset.open = 'false';
  }
  function renderDetail() {
    const item = state.selected;
    if (!item || !nodes) return;
    const raw = item.raw || {};
    nodes.detailTitle.textContent = item.title;
    const isProject = item.kind === 'project';
    nodes.detailSub.textContent = isProject ? '项目 · 项目簿只读' : '任务 · 项目簿只读';
    const project = !isProject ? projects(state.snapshot).find((p) => p.id === raw.project_id) : null;
    const body = nodes.detailBody;
    body.replaceChildren();
    if (isProject) {
      row(body, '状态', STATUS_TEXT[raw.status] || raw.status || '未知');
      row(body, '计划开始', raw.planned_start_at || '未记录');
      row(body, '计划完成', raw.planned_end_at || '未记录');
      row(body, '实际进场', raw.actual_start_at || '未记录');
      row(body, '实际完成', raw.actual_end_at || '未记录');
      row(body, '任务数', raw.task_total === null || raw.task_total === undefined ? '未知' : `${raw.task_open === null || raw.task_open === undefined ? '未知' : raw.task_open} / ${raw.task_total}`);
      row(body, '更新时间', timeText(raw.updated_at));
    } else {
      row(body, '状态', STATUS_TEXT[raw.status] || raw.status || '未知');
      row(body, '所属项目', project ? project.title : raw.project_id || '未知');
      row(body, '负责人', raw.owner || '未记录');
      row(body, '阶段', raw.stage || '未记录');
      row(body, '优先级', raw.priority || '未记录');
      row(body, '下一步', raw.next_action || '未记录');
      row(body, '阻塞', raw.blocked === null || raw.blocked === undefined ? '未知（来源未判定）' : raw.blocked ? '是' : '否');
      if (Array.isArray(raw.depends_on) && raw.depends_on.length) {
        row(body, '前序任务', raw.depends_on.map((dep) => `${dep.title || dep.id}（${STATUS_TEXT[dep.status] || dep.status || '状态未知'}）`).join('；'));
      }
      if (raw.waiting_on) row(body, '等待', raw.waiting_on);
      if (raw.waiting_since) row(body, '等待起于', timeText(raw.waiting_since));
      if (raw.confirm_state) row(body, '确认', raw.confirm_state === 'pending' ? '待确认' : raw.confirm_state === 'confirmed' ? '已确认' : '无待确认');
      if (raw.due_at) row(body, '截止', timeText(raw.due_at));
      if (Number.isFinite(raw.subtask_total) && Number.isFinite(raw.subtask_done)) row(body, '子任务', `${raw.subtask_done} / ${raw.subtask_total}`);
      if (Array.isArray(raw.artifacts) && raw.artifacts.length) row(body, '成果文件', raw.artifacts.map((file) => file.name || file.id).join('；'));
      row(body, '更新时间', timeText(raw.updated_at));
      if (Number.isFinite(raw.revision)) row(body, '任务版本', String(raw.revision));
    }
    nodes.detailFoot.replaceChildren();
    if (raw.entry_url) {
      const link = el('a', 'sd-link', '在项目簿打开原任务 ↗');
      link.href = raw.entry_url;
      link.target = '_blank';
      link.rel = 'noreferrer noopener';
      nodes.detailFoot.append(link);
    } else {
      nodes.detailFoot.append(el('span', 'sd-tagline', '项目簿未提供这条记录的原站入口，这里只读展示。'));
    }
  }

  /* ---------- 读取 ---------- */
  async function readJson(url, timeoutMs) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(new Error('timeout')), timeoutMs);
    try {
      const response = await fetch(url, { credentials: 'same-origin', cache: 'no-store', signal: controller.signal, headers: { accept: 'application/json' } });
      const text = await response.text();
      let body = null;
      try { body = text ? JSON.parse(text) : null; } catch { body = null; }
      if (!response.ok) {
        const code = body?.code || body?.status || 'unavailable';
        const error = new Error(code);
        error.code = code;
        throw error;
      }
      if (!body) {
        const error = new Error('invalid_schema');
        error.code = 'invalid_schema';
        throw error;
      }
      return body;
    } finally {
      clearTimeout(timer);
    }
  }

  async function refreshSnapshot({ focus } = {}) {
    if (state.loading) return;
    state.loading = true;
    state.error = null;
    build();
    render();
    try {
      const snapshot = await readJson(API_SNAPSHOT, 30000);
      state.snapshot = snapshot;
      state.readAt = new Date();
      state.error = null;
      syncTag();
    } catch (error) {
      state.error = error.code || 'unavailable';
      state.snapshot = null;
      if (state.error === 'not_configured') state.available = 'no';
      syncTag();
    } finally {
      state.loading = false;
      render();
      if (focus && nodes) nodes.refresh.focus?.();
    }
  }

  async function checkStatus() {
    if (state.open || state.loading) return;
    const now = Date.now();
    if (now - state.lastStatusCheck < 45000) return;
    state.lastStatusCheck = now;
    try {
      const status = await readJson(API_STATUS, 8000);
      state.lastStatus = status;
      state.available = 'yes';
      syncTag(status);
      // 与“怎么用好AI”一致：访问时就要拿到当时的真实状态，全景标签也显示真实条数。
      if (!state.open && !state.snapshot && !state.loading) refreshSnapshot();
    } catch (error) {
      // 旧后台没有这两个路由时会 404：那表示还没接入，不是来源坏了。
      if (error.code === 'not_configured' || error.code === 'not_found') {
        state.available = 'no';
        state.lastStatus = null;
        syncTag();
        return;
      }
      state.available = 'yes';
      syncTag({ status: 'failed', code: error.code || 'unavailable' });
    }
  }

  /* ---------- 全景工位标签 ---------- */
  function tagNode() {
    return document.querySelector('.tag[data-station="dispatch"]');
  }
  function syncCoverageNote() {
    const note = document.getElementById('coverage-note');
    if (!note) return;
    if (document.querySelector('.app')?.dataset.mode !== 'live') return;
    if (state.available !== 'yes') return;
    note.textContent = '任务来源：怎么用好 AI 与中央调度（项目簿只读）；其它全景工位待接入。光点为场景演示。';
  }

  function syncTag(status) {
    const tag = tagNode();
    syncCoverageNote();
    if (!tag) return;
    const label = tag.querySelector('.tiny');
    const value = status || state.lastStatus;
    if (state.available === 'no' || state.error === 'not_configured') {
      tag.dataset.sourceState = 'not_connected';
      if (label) label.textContent = '○ 数据未接入';
      return;
    }
    if (state.open && !state.snapshot && !state.error) {
      tag.dataset.sourceState = 'loading';
      if (label) label.textContent = '◌ 读取中';
      return;
    }
    if (state.error) {
      tag.dataset.sourceState = 'failed';
      if (label) label.textContent = '▲ 来源失败';
      return;
    }
    const snapshot = state.snapshot;
    if (snapshot) {
      tag.dataset.sourceState = 'connected';
      const total = countOf(snapshot, 'tasks');
      const blocked = countOf(snapshot, 'blocked');
      const parts = [];
      if (total !== null) parts.push(`${total} 项任务`);
      if (blocked !== null && blocked > 0) parts.push(`${blocked} 阻塞`);
      if (label) label.textContent = `● ${parts.length ? parts.join(' · ') : '已接入'}`;
      return;
    }
    if (!value) {
      tag.dataset.sourceState = 'not_connected';
      if (label) label.textContent = '○ 数据未接入';
      return;
    }
    if (value.status === 'unread') {
      tag.dataset.sourceState = 'connected';
      if (label) label.textContent = '● 已接入 · 待读取';
      return;
    }
    if (value.status === 'failed') {
      tag.dataset.sourceState = 'failed';
      if (label) label.textContent = '▲ 来源失败';
      return;
    }
    tag.dataset.sourceState = 'connected';
    const total = value.counts?.tasks ?? value.totals?.tasks ?? null;
    const blocked = value.counts?.blocked ?? value.totals?.blocked ?? null;
    const parts = [];
    if (typeof total === 'number') parts.push(`${total} 项任务`);
    if (typeof blocked === 'number' && blocked > 0) parts.push(`${blocked} 阻塞`);
    if (label) label.textContent = `● ${parts.length ? parts.join(' · ') : '已接入'}`;
  }

  /* ---------- 开关 ---------- */
  // 房间本身可以打开：没有令牌或来源失败时，五块屏显示未知，标签仍是“未接入”。
  function openBoard() {
    build();
    state.open = true;
    board.dataset.open = 'true';
    syncTag();
    refreshSnapshot({ focus: false });
    nodes.monitors[0]?.focus?.();
    return true;
  }
  function closeBoard() {
    state.open = false;
    state.selected = null;
    state.screen = null;
    if (board) board.dataset.open = 'false';
    if (nodes) {
      nodes.focus.dataset.open = 'false';
      nodes.detail.dataset.open = 'false';
    }
    document.querySelector('.hit[data-id="dispatch"]')?.focus?.();
  }

  /* ---------- 接入全景 ---------- */
  function hookStation() {
    const previous = root.choose;
    if (typeof previous === 'function' && !previous.__studioDispatch) {
      const wrapped = function (id, stage) {
        if (id !== 'dispatch') return previous.call(this, id, stage);
        openBoard();
        return undefined;
      };
      wrapped.__studioDispatch = true;
      root.choose = wrapped;
    }
    // 标签本身也可点开，和“怎么用好AI”的屏入口一致。
    const tag = tagNode();
    if (tag && !tag.__studioDispatchBound) {
      tag.__studioDispatchBound = true;
      tag.setAttribute('role', 'button');
      tag.setAttribute('tabindex', '0');
      tag.style.cursor = 'pointer';
      tag.addEventListener('click', () => openBoard());
      tag.addEventListener('keydown', (event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          openBoard();
        }
      });
    }
    syncTag();
    checkStatus();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', hookStation, { once: true });
  else hookStation();
  document.addEventListener('visibilitychange', () => { if (!document.hidden) checkStatus(); });
  window.addEventListener('focus', () => checkStatus());

  root.StudioDispatch = {
    open: openBoard,
    close: closeBoard,
    refresh: () => refreshSnapshot({ focus: true }),
    available: () => state.available === 'yes',
    state,
    screens: SCREENS,
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
