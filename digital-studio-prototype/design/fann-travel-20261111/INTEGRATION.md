# 本轮建议：只集成距离计时与同步暂停

本候选全部位于 `design/fann-travel-20261111/`，没有修改正式 `live-mode.js`、人物 GLB、渲染器或其它代理的足底目录。

**建议本轮不整体替换正式 Fann 调度。** 先集成 `duration-adapter.js` 的路程计时与 WAAPI hold；保留正式 renderer、CSS ease-in-out、方向逻辑、暂停剩余计时和房间重建逻辑。完整 `fann-travel.js` 是后续候选：它需要 renderer 直接消费转身 yaw，不能仅接它的 position 就声称已经先转后走。

## 共享标定输入

计时与 renderer 必须复用根任务统一的同一份标定对象，而非各自手抄小数。本目录 `calibration.json` 是来源的只读副本，来自 `fann-footplant-20261111/calibration.json` 的正式 GLB / Three 投影与固定鞋底顶点测量。

- 正式 GLB SHA：`e6fb0a5e23cc359f9a66eeb8d7632f7c8886ca3b2af84622521e3bbfb3690101`。
- 正面参考人物高度 / host 高：`0.9990215824272621`；侧面 `0.9736626010033924`，背面 `0.9499757774676996`。
- 当前相机垂直 span：`1.72`。
- 原模型完整周期前进步幅：`0.8206634789589542` 模型单位。
- 对应 `strideHost = 0.8127074876515076`，固定正面参考 `strideBody = 0.8135034337065287`。

这三个高度比不是让每帧随摆头换口径。以正面静立为固定参考，乘当时 DOM host 高得到 `bodyHeightPx`，避免动画姿态变化反复重置移动时钟。巡航节奏 `.72` 周期/秒是可调整的速度策略，不是新测量结果。

## fannApply 最小替换位置

只在 `previous !== next && !force && !reducedMotion` 的新路线分支计算一次，保留其余调度条件。

```js
const timing = FannDurationCandidate.measure({
  room: fannRoom,
  mini: fannMini,
  board,
  targetPercent: x,       // 现有房间目标 22 / 36 / 50 / 64 / 78
  targetMiniX: mini,      // 现有全景目标 1190 / 1270 / 1357 / 1444 / 1524
  calibration,           // 根任务统一对象；与 renderer 同源
});

const durationMs = timing.calibrated ? timing.durationMs : 2200;
fannRoom.style.setProperty('--fann-room-duration', durationMs + 'ms');
fannMini.style.transitionDuration = durationMs + 'ms';

if (durationMs === 0) {
  // 距离不足 0.5px：直接收束为 idle，不 schedule 一个 walk=0。
  fannRebuildFrom = null;
  fannStop();
} else {
  fannRebuildFrom = current;
  const direction = timing.direction || (x < current ? 'left' : 'right');
  fannRoom.dataset.direction = direction;
  fannMini.dataset.direction = direction;
  fannWalkRemaining = durationMs;
  fannSchedule();
  fannShowWalk();
}
// 原分支外的 style.left 与 mini transform 目标写入继续保留。
```

`measure()` 不写位置、工作重点或业务状态。房间使用实际 actor 中心到目标点的 CSS 像素距离；全景通过原 SVG 的 screen CTM 将目标锚点投到屏上再计量。测量不可用时明确返回未标定的 2200ms 回退，不把 host 高直接冒充人体高度。

force 重建、同目标刷新、暂停与继续不能再次用总路程估算时长；继续使用已有 `fannWalkRemaining`。mini 的初始 transitionDuration 必须同步，否则房间与全景一快一慢。CSS ease-in-out 仍会改变瞬时速度，本轮只让不同路程不再全部固定 2.2 秒。

## 同步暂停增强

实际 mountFann3D / Chromium SwiftShader 发现 `anim.pause()` 的 pending commit 可能延迟。原始复现中 currentTime 从 800.10ms 提交到 1000.10ms，人物在暂停提交前又前移 81.88px；这不应被当成持续冻结已完成。

保持原计时器剩余规则，仅将每处 CSS 动画暂停改为：

```js
const held = anim.currentTime;
anim.pause();
if (Number.isFinite(held)) anim.currentTime = held;
```

赋回已读的 currentTime 会同步完成 pending pause。它不重建 style、不取消动画，也不改计时器与逻辑剩余时间；非数值 timeline 不伪造为 0。`fannPauseMotion()` 和暂停状态下的重建应走同一个 hold 入口。

实际回归要求调用前 → 立即 → 350ms 后均冻结，再检查 resume 和重建。浏览器证据中的 pending 前移与真正冻结漂移分别记录，不能通过只晚取基准掩盖前移。

## 回滚与暂不纳入本轮的内容

- 计时回滚：恢复新路线中的固定 2200ms，并恢复 mini 的原 transitionDuration；没有数据或模型迁移。
- hold 回滚：移除 currentTime 赋回即可，原暂停/继续流程仍在。
- 完整 controller 的加减速、转向 yaw、抵达后朝屏幕、重新定向策略不直接覆盖正式调度。
- 现有模型脸手、衣物、混合动作与鞋底滚动仍是独立限制；本候选没有换人物模型或宣称无滑步。
