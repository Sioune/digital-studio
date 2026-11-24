(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.StudioRegions = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  // 唯一一份场景几何。总图与房间都从这里取坐标；页面里不允许再写第二份。
  // 改坐标 = 改这里；改完跑 tools/region-check.cjs 核对画面。

  const VIEW = Object.freeze([1672, 941]);
  const STYLE = 'style-v1';

  const aiScreens = [
    {
      id: 'topics', label: '选题',
      artPolygon: [[1145, 582], [1212, 559], [1212, 648], [1145, 678]],
      hitPolygon: [[1143, 581], [1214, 557], [1214, 650], [1143, 681]],
      mini: { x: 1152, y: 590, w: 53, h: 25, skew: -19, labelX: 1178, labelY: 574 },
    },
    {
      id: 'production', label: '制作',
      artPolygon: [[1226, 553], [1301, 538], [1301, 636], [1226, 651]],
      hitPolygon: [[1224, 552], [1303, 536], [1303, 637], [1224, 653]],
      mini: { x: 1232, y: 559, w: 63, h: 29, skew: -11.3, labelX: 1263, labelY: 547 },
    },
    {
      id: 'archive', label: '归仓',
      artPolygon: [[1316, 534], [1400, 534], [1400, 633], [1316, 633]],
      hitPolygon: [[1314, 532], [1402, 532], [1402, 635], [1314, 635]],
      mini: { x: 1322, y: 542, w: 72, h: 30, skew: 0, labelX: 1357, labelY: 531 },
    },
    {
      id: 'publish', label: '发布',
      artPolygon: [[1412, 538], [1494, 553], [1494, 650], [1412, 636]],
      hitPolygon: [[1410, 536], [1496, 552], [1496, 652], [1410, 637]],
      mini: { x: 1418, y: 548, w: 70, h: 29, skew: 10.4, labelX: 1453, labelY: 543 },
    },
    {
      id: 'analysis', label: '分析',
      artPolygon: [[1507, 559], [1579, 582], [1579, 678], [1507, 651]],
      hitPolygon: [[1505, 558], [1581, 582], [1581, 680], [1505, 651]],
      mini: { x: 1513, y: 568, w: 60, h: 25, skew: 18, labelX: 1543, labelY: 562 },
    },
  ];

  // 中央调度房间：五块全息屏的百分比坐标（相对 1672×941 房间图）。
  const dispatchScreens = [
    { id: 'projects', label: '项目', hint: '项目与周期', left: '9.33%', top: '27.2%', width: '14.77%', height: '23.6%', plaqueLeft: '16.7%' },
    { id: 'tasks', label: '任务', hint: '执行中的任务', left: '26.79%', top: '27.2%', width: '13.88%', height: '23.6%', plaqueLeft: '33.7%' },
    { id: 'blocked', label: '依赖', hint: '前序未满足', left: '43.12%', top: '27.2%', width: '13.76%', height: '23.6%', plaqueLeft: '50%' },
    { id: 'waiting', label: '等待', hint: '等待反馈与待确认', left: '59.33%', top: '27.2%', width: '13.94%', height: '23.6%', plaqueLeft: '66.3%' },
    { id: 'next', label: '下一步', hint: '已记录的下一步', left: '75.9%', top: '27.2%', width: '14.71%', height: '23.6%', plaqueLeft: '83.3%' },
  ];

  const REGIONS = [
    {
      id: 'ai-workspace',
      name: '怎么用好AI',
      kind: 'console',
      art: '/ai-workspace-room-empty-v1.png',
      overview: {
        tag: { x: 110, y: 140, w: 183, h: 56 },
        hit: { type: 'rect', x: 100, y: 125, w: 450, h: 240, rx: 25 },
        title: { path: 'M1300 507 Q1358 497 1416 507', x: 1358, y: 501 },
        screens: aiScreens,
      },
      source: { kind: 'topic-video', endpoint: '/api/studio/live', empty: 'unknown' },
    },
    {
      id: 'central-dispatch',
      name: '中央调度',
      kind: 'roundtable',
      stationId: 'dispatch',
      art: '/dispatch-room-v1.png',
      overview: {
        tag: { x: 737, y: 245, w: 190, h: 56 },
        hit: { type: 'circle', cx: 835, cy: 400, r: 180 },
      },
      room: {
        viewBox: VIEW,
        art: '/dispatch-room-v1.png',
        plaqueTop: '23.2%',
        screens: dispatchScreens,
      },
      source: { kind: 'project-ledger', endpoint: '/api/studio/dispatch', empty: 'unknown' },
    },
    {
      id: 'input',
      name: '选题与需求',
      kind: 'station',
      stationId: 'input',
      overview: {
        tag: { x: 110, y: 140, w: 183, h: 56 },
        hit: { type: 'rect', x: 100, y: 125, w: 450, h: 240, rx: 25 },
      },
      source: { kind: 'none' },
    },
    {
      id: 'create',
      name: '内容生产',
      kind: 'station',
      stationId: 'create',
      overview: {
        tag: { x: 1325, y: 150, w: 183, h: 56 },
        hit: { type: 'rect', x: 1100, y: 125, w: 450, h: 240, rx: 25 },
      },
      source: { kind: 'none' },
    },
    {
      id: 'review',
      name: '质量校验',
      kind: 'station',
      stationId: 'review',
      overview: {
        tag: { x: 76, y: 490, w: 183, h: 56 },
        hit: { type: 'rect', x: 80, y: 480, w: 460, h: 250, rx: 25 },
      },
      source: { kind: 'none' },
    },
  ];

  function byId(id) {
    return REGIONS.find((region) => region.id === id) || null;
  }

  function overviewScreens(id = 'ai-workspace') {
    const region = byId(id);
    return (region && region.overview && region.overview.screens) || [];
  }

  function miniGeometry(id = 'ai-workspace') {
    return overviewScreens(id).map((screen) => ({ ...screen.mini }));
  }

  function roomScreens(id) {
    const region = byId(id);
    return (region && region.room && region.room.screens) || [];
  }

  function points(list) {
    return list.map(([x, y]) => `${x},${y}`).join(' ');
  }

  function tagTransform(tag) {
    return `translate(${tag.x} ${tag.y})`;
  }

  // 结构性自检：给工具与测试用，防止 manifest 被改坏后页面静默错位。
  function validate() {
    const problems = [];
    const ids = new Set();
    for (const region of REGIONS) {
      if (!region.id || ids.has(region.id)) problems.push(`duplicate or missing id: ${region.id}`);
      ids.add(region.id);
      if (!region.name) problems.push(`${region.id}: missing name`);
      const tag = region.overview?.tag;
      if (!tag || !Number.isFinite(tag.x) || !Number.isFinite(tag.y)) problems.push(`${region.id}: bad tag`);
      const hit = region.overview?.hit;
      if (!hit || !['rect', 'circle'].includes(hit.type)) problems.push(`${region.id}: bad hit`);
      for (const screen of region.overview?.screens || []) {
        for (const key of ['artPolygon', 'hitPolygon']) {
          const poly = screen[key];
          if (!Array.isArray(poly) || poly.length !== 4 || poly.some((p) => !Array.isArray(p) || p.length !== 2)) {
            problems.push(`${region.id}/${screen.id}: bad ${key}`);
          }
        }
        if (!screen.mini || !Number.isFinite(screen.mini.x)) problems.push(`${region.id}/${screen.id}: bad mini`);
      }
      for (const screen of region.room?.screens || []) {
        for (const key of ['left', 'top', 'width', 'height', 'plaqueLeft']) {
          if (typeof screen[key] !== 'string' || !screen[key].endsWith('%')) problems.push(`${region.id}/${screen.id}: bad ${key}`);
        }
      }
    }
    return problems;
  }

  return {
    version: 1,
    style: STYLE,
    viewBox: VIEW,
    regions: REGIONS,
    byId,
    overviewScreens,
    miniGeometry,
    roomScreens,
    points,
    tagTransform,
    validate,
  };
});
