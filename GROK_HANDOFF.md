# Grok bot 接手说明

交接日期：2026 年 11 月 24 日。用户要求把数智化工作室整体上传 GitHub，后续由 Grok bot 接收；用户说明 Grok 一侧已经做好 3D 人物。本次只做仓库交付，不制作、不替换人物，不发消息给 Grok。

## 第一轮接手

先读取本文件、根 `README.md`、`digital-studio-prototype/AGENTS.md` 和当前代码。保留原项目与现有运行服务。优先建立独立开发副本，运行隔离测试和人物预览，再按用户后续指令接入新角色。

仓库主程序位于 `digital-studio-prototype/`。已有全景、怎么用好 AI 工作区、Fann 问答、模型设置；中央调度也已新增独立模块。旧 DeepSeek 文档在 11 月 17 日之后未覆盖全部修改，不可照旧断言中央调度仍只有设计图。

## 主要入口和真实来源

| 位置 | 文件或接口 | 说明 |
| --- | --- | --- |
| 网页 | `dist/index.html`、`dist/live-mode.js` | 全景、AI 工作区、任务浏览和 Fann 对话 |
| 区域几何 | `dist/studio-regions.js`、`dist/studio-region-render.js` | 总图与放大区坐标，避免多份硬编码 |
| 中央调度 | `dist/studio-dispatch.js`、`dispatch-read.cjs` | 项目、任务、依赖、等待、下一步五屏 |
| 服务 | `studio-server.cjs` | 静态白名单与本机 API |
| AI 区快照 | GET `/api/studio/live` | topics、production、pipeline 独立健康和时间 |
| 中央调度 | GET `/api/studio/dispatch`、`/api/studio/dispatch/status` | 配置未注入或来源失败时不能编造数据 |
| 问答 | POST `/api/studio/assistant` | 确定性统计/清单优先，其余直连 BYOK |
| 模型配置 | GET/POST `/api/studio/assistant/provider` | 不返回 Key；连接测试另会使用自有额度 |

“怎么用好 AI”来源是 `https://topicv.replit.app`。中央调度默认来源是 `https://todocheck.replit.app`，契约 `project-ledger-studio-read-v1`。任务数与模型选择不能使用历史文档硬编码。

Windows 原机保存了本机凭据，均不上传。`安全保存并启动.cjs` 会读取原机授权并注入 AI reader，另尝试读取 `dispatch.dpapi` 注入调度 reader。通用 `studio-server.cjs` 启动只从 `STUDIO_READ_TOKEN` 注入 AI 来源，没有自动读取或注入中央调度授权。不要为了跑界面把真实凭据提交到 Git。

模型设置在本机保存：Windows 用当前账号 DPAPI，macOS/Linux 用 AES-256-GCM 加同目录 0600 密钥文件（`byok-local-store.cjs`，默认 `~/.local/share/digital-studio/`）。原机 Windows Key 不会随 Git 迁移，换系统仍需重新填写；不能声称原机 Key 已迁移。

## 新 3D 人物接入契约

用户说你一侧已做好人物，请先检查那份实际资产：文件、许可、贴图、骨架、动作和面部控制都要读取，不能把用户口头说明当作 GLB 已验证。不要重复走旧的 Tripo、Pixal3D 或本地重建实验。

保留当前 `dist/fann-3d.glb` 作为对照。现有渲染入口 `dist/fann-3d.js` 导出 `mountFann3D(...)`，使用 Three.js r183 与 `GLTFLoader`。它至少要求以下动作名称：

| 名称 | 用途 |
| --- | --- |
| `Fann_Tech_Idle` | 待机，必需 |
| `Fann_Tech_Walk_InPlace` | 原地行走，必需 |
| `Fann_Talk` | 交流手势，可选 |

如新模型采用其他名称，提供映射或在独立接入层适配，不用重命名掩盖缺失动作。当前行走由 DOM 位移配合原地身体动作；带根位移的动作直接叠加会导致双重移动或滑步。模型前向、站立高度、脚底原点、周期、实测步幅、落脚时刻均需重新标定。

`fann-motion-controller.js` 负责过渡、转向与交流；`fann-travel-timing.js` 含当前模型的校准。不能将旧模型的步幅、缩放或落脚相位直接套到新模型。观察偏移目前按 `Head`、`Spine2` 骨骼名称查找，新骨架需提供对应关系。

新角色只在所属工作区行动，点击后停下、转向用户、进入对话；关闭后恢复工作。不要移动到整个大工作室。全景、放大房间和未来半身交流应保持同一人物身份。

当前聊天头像是二维图像和 CSS 状态动效，并未完成真实面部和语音口型。新模型如果有 morph targets，可独立映射眨眼、微笑和嘴型；实际同步效果需要音频与播放状态，不能把有嘴型结构说成已完成同步。

正式项目 `AGENTS.md` 仍保留不修改 Fann 三维的既有约定。本次上传授权不自动扩大为正式替换。先在单独分支/候选目录提供新人物全身、面部、行走、转身和工作区实际预览；后续依据用户对接入的明确指令处理正式替换。

## 产品和数据约定

- 用户要空间化、动态屏幕与真实任务联动；不要改回上下脱节的文字仪表盘。
- 选题、制作、入仓、站内发布、平台公开核验与采样分析是独立事实，不互相推断。
- 访问取当时真实状态，三个来源独立判断；未知不填零，缺数据不生成演示值。
- 保持稳定身份、全量统计、清单连续分页、当前屏与上一批范围、阅读位置和草稿。
- 优先横向封面与状态图标，点击准确任务入口；不按标题猜关联。
- 不为验收重发发布任务或重做视频。
- 允许 Replit Agent 开发，但禁止任何 Replit AI Integration。真实模型只用用户授权的 BYOK。

## 本次交付和后续责任

包含全部当前运行代码与资源、测试、区域工具、设计计划、关键原图和现有可编辑人物源。旧失败实验的大型网格、推理权重、环境和重复下载排除，清单见 `handoff/发布范围.md`。未删除原机文件。

本次不复制网站数据或本机凭据，不停止服务，不改模型配置，不替换正式 3D。实际上传与测试结果见 `handoff/发布与验证.md`；Grok 是否获得私有仓库访问权限、是否领取任务、新人物是否接入成功，需要后续分别确认。
