# 实际 normalized 制作记录的副层核验

`index.html` 可以独立打开，数据是 `normalized-source-snapshot.json/js` 中标明时间的真实只读快照，并非当前实时任务列表。两张横向封面通过现有读取器取得，没有生成示意封面，也没有修改审核、入仓或发布记录。

页面直接使用正式无框架组件 `dist/production-detail.js`，没有另一套状态解释。主标题标签来自 production workspace；三个副层分支来自同一作品的 `production_detail`。

- 预览：本人决定独立显示，不提升为正式成片批准。
- 正式成片：实际 `video_final/verified` 存在、未注明 `bound_revision`，因此显示中性的“有成片记录”，保留“版本未注明”。
- 包装：只有当前哈希匹配的来源批准才显示通过。缺项明细未知与来源明确空集分别显示。
- hover/focus：显示本人决定时间、生产版次、节点读取时间和工作台更新时间。工作台更新晚于节点读取时，正式组件会显示“节点待刷新”。

`actual-source-desktop.png` 为桌面聚焦展开示例，`actual-source-mobile.png` 为手机布局。截图不能替代之后的实时刷新。

重新捕获时运行 `node design/production-detail-proof/capture.cjs`。脚本在进程内复用现有加密只读授权，不保存授权内容。
