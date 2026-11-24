# Fann 路程计时与方向启动候选

本目录是独立候选，未接生产任务、未改变正式文件或 GLB。

## 两种候选

1. **本轮建议集成：`duration-adapter.js`。** 在原实际 mountFann3D、room/mini DOM、CSS ease 与 timer pause/rebuild 上，只按真实投影路程计算初始时长，并为 WAAPI pause 同步固定 currentTime。具体接入与回滚见 `INTEGRATION.md`。
2. **后续完整候选：`fann-travel.js`。** 用真实参考人体高度与校准步幅生成梯形速度曲线，先转向、再行走、抵达后朝屏幕。纯状态机保存暂停原因、手动/自动重点、刷新冻结、相位与重新 render 的当前位置。实际 GLB 双视图预览直接消费它的 yaw 与 position；这不等于原正式 renderer 已兼容这些新输出。

## 打开预览

在项目根目录运行：

```powershell
node design/fann-travel-20261111/preview-server.cjs
```

- `http://127.0.0.1:18781/`：实际正式 GLB 的双视图，左为固定 2.2 秒曲线、右为完整候选。可测手动/自动、刷新、暂停、交谈、容器重建。
- `http://127.0.0.1:18781/integration.html`：直接导入正式 `mountFann3D`，使用 room 与 mini DOM，验证小型计时方案。全景参照组保留固定工作区几何，避免只含人物的 SVG g 自身 bounding box 随人物移动，造成错误的 0 位移测量。

服务器只暴露预览资源、正式模型与固定 vendor 模块，没有生产 API 或写入接口。参考资产变化需重新计量；旧标定不应静默套用到新模型。

## 模块 API

```js
const travel = FannTravelCandidate.createController({ geometry, workspace });
travel.follow('production'); // 手动重点
travel.setAuto('analysis');  // 手动期间只更新候选自动重点
travel.release();
travel.setRefreshing(true);  // 不接受未经完成的新自动重点；保留现有路线
travel.pause('conversation');
travel.resume('conversation', { yaw: 0 }); // 可从交谈朝向重新转向路线
travel.step(deltaMs);
travel.rebuild();            // 不重置位置、相位、剩余或目标
```

`geometry` 要显式提供 `widthPx / bodyHeightPx / bodyWidthPx / strideBodyHeights`。缺少测量时进入 `waiting_geometry`，不以 CSS host 高代替人体高。边界按完整 `bodyWidthPx` 的半宽留出安全距离；预览采用整个渲染容器宽作为保守上界，包含透明边距。

同一大小比例的视图重建保留既有时钟。真的改变几何比例时，会以当前点重新规划；重定向保留当前位置，并停下转向新的目标。它尚不包含足底锁定模块的 stop-contact/settle 接口，正式整体替换前还需把两者统一。

## 针对性验证

- `travel.test.cjs`：路程时长、相同巡航速度、先转后走、手动优先、刷新冻结、暂停剩余、重定向、全身域内边界、未知测量与缩略映射。
- `duration.test.cjs`：真实标定输入、距离时长、0 距离不假走、未测量回退、同步 hold 调用顺序。
- `runtime.test.cjs`：实际 GLB 走 turn→walk→arrive；真实 DOM 重建/暂停/刷新/手动释放；正式 mountFann3D 的 room 与 mini 实际行走，以及调用前→立即→350ms 的暂停冻结。

JSON 和 PNG 是各次技术测量/候选画面，均不代表真实生产任务进度。`inspect-pause.cjs` 是暂停量测工具，仅操作本预览。
