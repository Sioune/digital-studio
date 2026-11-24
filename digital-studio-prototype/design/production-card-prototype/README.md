# 制作屏卡片独立设计候选

本目录独立于正式页面。`index.html` 的状态组合全部是设计示例，不能用于判断真实任务。两张封面来自现有作品，示例任务链接指向各自真实任务，但本轮没有执行审核、生成、入仓或发布。

设计基于 `redesign-existing-projects`，沿用原工作室深青、暖金工位语言；主图承担辨识任务，主工作台标签保持原站口径。图像下三格只回答独立问题：预览本人是否决定、正式成片是否已有产物、包装是否齐全或需要本人审阅。缺项在 hover 或底部 details 展开，避免顶部堆文字。

`production-card.js` 无框架、UMD 导出 `ProductionCardCandidate.project(input)` 与 `render(input, document)`，`production-card.css` 为候选样式。

## 视图模型草案

这里的字段只是候选视图模型，不是声称 Replit 已经发布的接口契约。取得正式 schema 后应写显式适配器，保留稳定 job/artifact/版本关联。

- `workspace_badge`：原站主标签；不根据下列分支覆盖。
- `image`、`task_url`：明确关联当前作品的横图和原任务入口。
- `preview`：`known`、`decision`（approved / awaiting_owner / rejected / none / unknown），当前 preview artifact、稿件版本/产物版本、本人决定时间另需由来源返回。
- `formal`：`known`、`state`（present / missing / unknown）；present 仅说明有正式产物，不能代替正式审阅批准。
- `packaging`：`known`、`completeness`（complete / incomplete / unknown）、独立 `review`（approved / awaiting_owner / rejected / unknown）、来源明确缺项 `missing:[{slot,label}]`、来源事件时间。未取得当前版本细项时保留未知；不从空数组推断完整。

## 接入所需独立事实

1. 当前预览 artifact 与本人决定，关联当前稿件/生产修订；没有预览、没有决定、接口不可用分开。
2. 当前正式成片 artifact 是否存在及其版本、正式审阅状态；预览通过不提升为正式成片通过。
3. 当前包装的必需 slot 和实际 missing、unknown、present/approved 情况；分平台首评是独立要求，不等同一份推广文案。
4. 原站主 badge、任务分组、准确 job URL、本次 observed_at 与各事件 updated_at 分别保留。

整个卡片不得因 `known=false` 自动推成缺项，也不得把已有封面缩略图等同于当前版本包装 slot 已通过。
