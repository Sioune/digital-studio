# 数智化工作室 DeepSeek 项目交接

交接日期：2026 年 11 月 17 日。项目位于 `C:\Users\赵元章\Documents\ChatGPT\数智化工作室\digital-studio-prototype`。本文用于接手现有成果，不代表已授权开展未指定的新功能。

## 先读结论

这是一个 Windows 本地运行的图形化工作室原型。正式使用入口为 http://127.0.0.1:18810/ ，真实业务数据来自 https://topicv.replit.app ，Fann 问答通过用户自己的 Key 直接连接 DeepSeek。已完成右下角“怎么用好 AI”工作区的数据、图形浏览和问答优化；其余独立工作区、直接执行干预、完整数字人效果尚未完成。

现有系统可以继续使用。接手应保留用户已保存的配置、任务身份、图形化结构和会话体验，围绕用户下一项明确需求修改。不要重新搭建一个文字仪表盘，不要恢复已清除的宽泛持续目标。

先阅读项目根 `AGENTS.md`。当前两条硬约定是禁止 Replit AI Integration，以及禁止修改正式 Fann 的模型、外观、骨骼、渲染和动作。Mac 独立人物制作交接另有目录级范围，不等于允许替换正式人物。

## 当前现场状态

本次通过只读 GET 核对，时间为北京时间 2026 年 11 月 17 日 01:13 左右。完整记录见 `design/deepseek-handoff-20261117/现场核对.json`。没有调用模型、保存设置、重启服务或进行网页交互。

| 项目 | 本次结果 | 结论边界 |
| --- | --- | --- |
| 工作室首页 | HTTP 200 | 返回内容与当前磁盘入口一致，不等于本次重新验收全部视觉交互 |
| `live-mode.js` | HTTP 200，与磁盘一致 | 当前前端脚本已被服务提供；用户已有标签是否刷新需现场判断 |
| `studio-model-settings.js` | HTTP 200，与磁盘一致 | 模型设置脚本可读取 |
| 模型公开配置 | provider=deepseek，model=deepseek-flash | 当前保存值已经改变，不能继续称 deepseek-chat 为当前模型 |
| 配置与 Key | enabled=true，configured=true，key_saved=true | 配置就绪，不证明这次已完成 Flash 实际问答验收 |
| 问答传输 | transport=byok，replit_ai_enabled=false | 本机公开配置声明直连且禁用 Integration |
| 本机实时接口 | HTTP 200，约 5.1 秒 | 仅本次读取耗时，不作为固定性能承诺 |
| 选题 | 来源 ok，完整加载 453 条 | 是当前快照，不是系统常量 |
| 制作 | 来源 ok，完整加载 28 条 | 全部制作记录数量，不等于 28 条正在制作 |
| 流程作品 | 来源 ok，加载 31 条 | 不等于 31 条全部入仓、发布或完成分析 |
| Node | v24.14.0 | 本机实际版本，未验证所有其他版本 |

本次检查前发现 18810 在监听。进程号随运行变化，交接不提供可照抄的停止进程命令。后续先检查当时服务，再决定是否需要重启。

2026 年 11 月 14 日文档中曾记录 421/27/30、默认 deepseek-chat，以及更早的旧后台 404。它们是历史证据，当前运行数值以本次记录和以后重新读取为准。源站 Replit 的禁用发布证据仍见既有 BYOK 验收文档；本次没有重新检查外部部署版本。

## 用户真正要的产品

工作室全景是空间总览，各工作区能看到屏幕、员工、任务流和状态。右下角是“怎么用好 AI”工作区的同一套缩小视图，不是另一套手动选择的数据。

进入工作区后，放大同一场景中的五块动态工作屏，分别承载选题、制作、入仓、发布和采样分析。屏幕综合显示多条近期真实任务，用横向封面、颜色、图标与少量文字提高阅读效率。点击感兴趣或异常任务，优先进入原站准确工作页面处理。

文字详情和 Fann 对话用于进一步查询，不替代图形场景。用户反对上方文字面板与场景脱节、手动下拉切换任务、反复展示“已完成”等冗余文字，以及大量标题截断。全景和放大工作区应共享任务身份与浏览位置。

访问时必须拿到当时的真实状态，但不要求永远保持高频连接。来源失效应明确显示未知，不能用旧画面冒充新事实。

## 已完成的工作

### 图形工作区与任务浏览

- 全景右下角与放大房间呈现同一工作区；五块屏按真实事实展示任务。
- 支持屏幕浏览、筛选、搜索、任务详情与原站精确入口。原站未提供可靠入口时使用只读详情，不拼接猜测的任务链接。
- 全景和房间的滚轮、上下键与触摸浏览已有处理；保留原生缩放，避免 Ctrl 加滚轮误翻任务。
- 使用横向 `cover_4x3`，不以竖图替代。封面代理、缩略处理和缓存已接入。来源已审核的图片不在本机重复内容审核；身份与传输约束仍存在。
- 搜索结果、浏览批次和刷新后尽量保持同一任务、焦点与阅读位置；不因新任务插入而把用户挤到别处。

### 三个来源独立同步

- 独立读取选题、制作、流程数据，包含尚未创建制作任务的选题。
- 保留来源时间、完整分页、稳定身份、任务关联与来源失败状态，不能用一个来源覆盖另一个。
- 打开、进入或返回工作区、显式刷新和提问会触发相应新读；在途取消、恢复与晚到响应有版本隔离。
- HTTP 压缩读取、超时和请求生命周期已有实现。来源失败不能当作零条，旧来源不能当作实时事实。

### Fann 查询与费用控制

- 基础数量、状态分布和明确清单通过完整真实来源直接回答，避免不必要的模型请求。
- 选题和作品清单有连续分页；已看成员按稳定身份排除，不能简单使用 offset 导致重复或漏项。
- 支持“上一批”“这一屏”“全部匹配”等范围，序号追问绑定明确身份；任务卡能定位对应图形屏或原站任务。
- 复杂解释和分析走 BYOK。模型失败明确提示，不回退 Replit，也不把错误包装成正常答案。
- 支持停止等待、超时、展开阅读、未读提示、关闭重开保留本页会话草稿等。不要把本页面会话保留误写成刷新后完整持久化。

### 模型设置

- 设置入口 http://127.0.0.1:18810/#model-settings ，也可从 Fann 标题栏进入。
- 支持 DeepSeek、自定义 OpenAI 兼容接口、模型选择、保存、连接测试和停用。
- 下拉框当前代码预设 `deepseek-flash`、`deepseek-v4-pro` 及手动项。它是先前依据官方资料写入的预设，不是实时账户模型目录，后续升级需核对服务商实际支持。
- 保存与选择本身不调用模型；测试按钮会使用自有服务额度。相同接口保存空 Key 可保留已有 Key。
- 新模型的思考模式与 JSON 输出兼容仍需按实际情况检查，不能凭下拉框存在就说模型连接验证完成。

### Fann 对话面板第一批视觉升级

- 使用现有 Fann 图像作头部头像与欢迎区人物，重排标题、窗口操作、快捷提问、消息与输入区。
- 采用石墨蓝、克制青色反馈与暖金操作色，保留图形化数字员工观感。
- 加入轻微明暗呼吸、鼠标微动和真实查询等待时的扫描、状态条。
- 四个快捷提问完整显示；窄屏和短横屏已在此前真实浏览器检查。
- 这些是二维图像与界面动效，没有完成真实眨眼、表情视频、语音或口型同步。没有修改工作室三维资产。

### M4 Mac 三维制作交接

- 已准备 `design/Fann-M4-免费制作交接-20261114.zip`，包含执行方案、转发指令、原始图、运行模型、两份可编辑 MPFB 源文件与许可记录。
- 方案是 Blender、MCP for Blender、MPFB 和 Mesh2Motion 的免费本机路线，先审核外观，再审核动作，最后做接入准备。
- 两份 `.blend` 已在 Windows Blender 中只读打开，文件贴图均打包。尚未取得 Mac 安装、制作改善、性能或用户外观确认结果。
- 正式 GLB 的已核对结构为 53 个关节、3 组动作、0 个面部变形目标。Mac 制作的是独立候选，不自动替换正式 Fann。

## 架构和关键文件

浏览器加载 `dist/index.html` 与原生 JavaScript。这里 `dist/` 就包含维护中的前端实现，不存在需要重新生成它的 React/Vite 项目。根目录没有 `package.json`；不要照模板先运行 npm build 或重建框架。

```text
浏览器图形场景与 Fann 对话
  → 本机 Node 服务 studio-server.cjs
    → replit-read.cjs 协调三个只读来源
      → topicv 的 topics、production、pipeline
    → studio-assistant-service.cjs 组织本次事实与提问范围
      → 确定性统计和清单直接返回
      → 复杂问题由 studio-assistant-byok.cjs 直连用户模型
```

| 文件或目录 | 接手用途 |
| --- | --- |
| `AGENTS.md` | 当前约定与修改边界，优先阅读 |
| `当前接入与运行说明.md` | 数据来源、事实口径、运行方式；带日期的旧状态以新核对为准 |
| `studio-server.cjs` | 静态文件白名单、本机 API、请求与错误处理 |
| `replit-read.cjs` | 来源读取协调、部分失败、完整快照与可选来源组合 |
| `studio-current-reader.cjs` | 选题与制作分页、快照一致性、身份及字段规范化 |
| `pipeline-reader.cjs` | 完整流程作品读取与来源兼容 |
| `studio-json-transport.cjs` | 压缩传输与解析 |
| `production-facts.cjs`、`sampling-reader.cjs`、`sample-series.cjs` | 制作、采样与指标事实 |
| `studio-media.cjs`、`topic-thumbnail.cjs`、`cover-cache.cjs`、`cover-disk-cache.cjs` | 封面来源、请求、内存与磁盘缓存 |
| `studio-assistant-service.cjs` | 问答主流程、上下文、引用和范围 |
| `assistant-source-statistics.cjs` | 不经模型的真实来源统计 |
| `assistant-topic-pages.cjs`、`assistant-work-pages.cjs` | 选题和作品连续浏览 |
| `assistant-list-context.cjs`、`assistant-request-lifecycle.cjs` | 批次身份与请求生命周期 |
| `studio-assistant-byok.cjs` | OpenAI 兼容格式直连、JSON 回答、取消与错误 |
| `assistant-byok-config.cjs` | 本机模型设置与 Key 加密保存 |
| `studio-assistant-remote.cjs` | 历史接口形状兼容；网络函数已拒绝发送，不得重新接通 Integration |
| `dist/live-mode.js` | 真数据与图形屏联动、Fann DOM、聊天样式、浏览位置与任务操作 |
| `dist/studio-assistant.js` | 浏览器侧问答上下文与辅助逻辑 |
| `dist/studio-model-settings.js` | 模型设置窗口、预设、hash 入口及异步保护 |
| `dist/*-state.js`、`dist/production-detail.js` 等 | 各业务环节的展示事实与详情 |
| `dist/vendor/` | 已随项目保存的 Three.js r183 与加载器，无需临时从 CDN 换版本 |
| `dist/fann-3d.glb`、`dist/fann-3d.js`、`dist/fann-motion-controller.js`、`dist/fann-travel-timing.js` | 正式角色与动作相关，保持不动 |
| `一键打开工作室.cmd`、`open-studio.cjs` | 复用正确后台或使用已存授权启动，不停止已有进程 |
| `安全保存并启动.cjs` | 当前 Windows 账号授权保存和启动 |
| `tests/` | Node 测试和部分 Playwright 浏览器测试 |
| `design-qa.md` | 历次验收索引，不是可累计的新测试总数 |
| `design/` | 制作源、对比、截图、验收和旧实验；包含大型环境，勿整目录盲目扫描或上传 |

## 数据和接口契约

| 位置 | 方法与入口 | 行为 |
| --- | --- | --- |
| Replit | GET `/api/v1/studio-read/topics` | 全选题，包括没有制作任务的条目 |
| Replit | GET `/api/v1/studio-read/production` | 制作分组、节点、审核、返工和回执 |
| Replit | GET `/api/v1/studio-read/pipeline` | 入仓、逐平台发布、采样与作品事实 |
| 本机 | GET `/api/studio/live` | 规范化快照、三个来源各自状态和时间 |
| 本机 | POST `/api/studio/assistant` | Fann 问答；部分请求可能调用 BYOK |
| 本机 | GET `/api/studio/assistant/provider` | 公开配置，不返回 Key |
| 本机 | POST `/api/studio/assistant/provider` | 保存模型配置，不调用模型 |
| 本机 | POST `/api/studio/assistant/provider/test` | 连接测试，会使用用户自己的模型额度 |

外部选题与制作 schema 为 `replit-studio-current-state-v1`，流程读取使用 `replit-studio-read-v1` 与 `replit-studio-pipeline-v1`。本机顶层 version 仍为 1。具体字段以 reader 和已有契约为准，不因交接重写外部版本。

保持以下口径：

- topic、work、production job 通过稳定身份与明确关联匹配，不按同名合并。
- 制作 `in_progress`、`completed`、`published`、`cancelled` 分组不可混淆；等待本人审核不表示执行器正在跑。
- 制作完成、成片存在、入仓、站内发布回执、平台公开核验是不同事实，不互相推断。
- 封面更换不能抹掉已确认入仓事实；来源记录不全时显示缺项，而非强行判断未入仓。
- 目标平台或记录不全时，不得声称“所有平台已发布”。
- 采样计划、采样任务、采样完成、指标和分析结论分别展示；缺单位或数据不补零。
- 三个来源分别判断健康；顶层 ok 不代表三源全好。失败为空不等于真实为零。
- 当前屏、本批固定身份、累计已看与全部匹配范围明确区分，完整统计不受模型候选裁剪影响。
- 清单“下一批”和序号追问必须绑定明确成员与查询范围；旧按钮、晚到响应不能覆盖新请求。

## 启动与配置

优先双击 `一键打开工作室.cmd`。若正确服务已运行，它会打开现有服务。不要把双击启动器等同后台已经更新，先读 provider 与必要的脚本响应。

必要时手动启动：

```powershell
$env:STUDIO_PORT='18810'
node "C:\Users\赵元章\Documents\ChatGPT\数智化工作室\digital-studio-prototype\安全保存并启动.cjs" start
```

显式设置 18810；部分低层脚本默认端口是 8765。18767、18770 等端口出现在历史记录中，不能直接当作当前正式入口。

后台代码通过 Node 加载，修改后通常需要原服务重启。已有静态脚本按请求读取，修改前端后通常刷新即可，不必每次重启。不要刷新用户正保留的会话来做随意验证，另开预览页更合适。

只读授权位于当前 Windows 账号 `%LOCALAPPDATA%\DigitalStudioReadOnly\credential.dpapi`；模型配置位于同目录 `fann-byok.json`，其中 Key 加密保存。封面缓存为 `covers-v1`。交接只说明位置，不复制、读取解密值或上传账号配置。

本机已显示 Key 保存，不需要让用户重新填写。更换 Windows 账号或迁往其他系统时，旧 DPAPI 文件不能直接当作可用授权迁移。Mac 人物制作本身不需要这些凭据。

旧 `.ps1` 启动脚本曾受执行策略限制，当前采用 `.cjs`。不要为了启动项目改整个系统的脚本策略。

以前自动审批拒绝过停止或替换该业务服务，当时由用户完成重启。接手不得用换工具或换命令绕过相同拒绝；也不要照旧 PID 停进程。需要后台重载时先把改动准备完整，再依据当时权限和真实状态处理一次。

## BYOK 兼容注意点

目前 `studio-assistant-byok.cjs` 使用 chat completions、`response_format=json_object`、temperature 0.2，连接测试 max_tokens=64，问答 max_tokens=2048。返回正文要求合法 JSON，引用只允许本次提供的身份。

当前保存 `deepseek-flash`；本次没有发模型请求验证。此前对新模型思考模式、输出预算和 JSON 兼容的适配尚未完成全面确认。遇到连接失败或空内容时，先用实际响应定位服务商、模型、finish_reason 和输出格式，不自动改 Key、不转 Replit、不把模拟服务测试当真实模型成功。

用户禁止的是 Replit AI Integration，并不禁止 Replit Agent 做网站开发。接手若需要用户转交 Replit，写清接口缺口、样例、验收条件与发布要求，保留只读数据边界；发布结果仍需要重新读取核验。

## 验证资料与测试方式

本次交接只做现场 GET 与文件核对，没有重跑历史全套测试，也没有重新进行视觉、模型或 3D 验收。源文件快照见 `design/deepseek-handoff-20261117/源文件快照.json`。

| 既有资料 | 可查内容 |
| --- | --- |
| `design/fann-ui-20261114/设计与验收.md` | 新聊天界面、动态范围、窄屏、查询状态与截图 |
| `design/model-picker-20261114/修复记录.md` | 下拉模型字段、Key 保留、仅选择不保存、实际浏览器验证 |
| `design/model-settings-open-20261114/修复记录.md` | 设置入口恢复与 hash 行为 |
| `design/fann-topic-pages-20261113/` | 真实四页选题与身份追问证据，不代表遍历整个库 |
| `design/source-statistics-20261113/验收记录.md` | 确定性完整统计与范围 |
| `design/fann-byok-20261113/验收记录.md` | BYOK 切换、禁用与源站发布证据 |
| `design/visit-refresh-20261113/验收记录.md` | 访问恢复、重新读取与晚到请求保护 |
| `design/search-reading-20261113/验收记录.md` | 搜索结果阅读位置和焦点 |
| `design/monitor-input-20261113/验收记录.md` | 全景与房间输入行为 |
| `design/Fann-M4-免费制作交接-20261114/README.md` | Mac 独立候选交接与实际完成边界 |

Node 内建测试使用 `node --test`。例如改动相应模块后，可按范围选择：

```powershell
node --test tests/assistant-topic-pages.test.cjs tests/assistant-source-statistics.test.cjs tests/production-facts.test.cjs tests/studio-current-reader.test.cjs
```

浏览器测试依赖 Playwright 与其 Chromium。当前通过父级 `C:\Users\赵元章\node_modules\playwright` 解析，项目没有自己的依赖清单；换机器不能假设仍可解析。先检查当前依赖再安装必要部分，不为测试迁移整个项目框架。示例：

```powershell
node --test tests/assistant-topic-pages-ui.test.cjs tests/model-settings-flow-ui.test.cjs
```

执行前读测试，确认使用隔离数据与模拟模型；不要为泛化验收请求真实 Integration 或批量耗用真实 BYOK。`tests/` 当前有 112 个文件，包含辅助文件，这不是通过用例数。历次 69、83、208、342 等结果各有当时范围，不能相加或当成本次新测试结果。

## 未完成项与接手顺序

| 内容 | 状态 | 接手处理 |
| --- | --- | --- |
| 当前 Flash 的真实问答与兼容 | 配置已保存，本次未模型验收 | 用户要求解决问答时先定位实际失败，再做范围内验证 |
| 全景其他四个独立工位 | 没有各自真实来源 | 明确来源和任务身份后接入，不复制 AI 工作区数据 |
| 工作室直接暂停、取消、分支优化及并回 | 尚无已验证执行链路 | 需要执行器接口、版本身份、幂等、回执和恢复，不以按钮或台账冒充操作 |
| Fann 真实眨眼、面部表情、口型与语音 | 尚未完成 | 由独立人物与音视频任务推进，不能越过正式 3D 禁改约定 |
| Mac 候选人物 | 交接包已完成，Mac 实施与用户评审待完成 | 等 Mac 真实成果回传，按外观、动作、网页分批审核 |
| 生产级部署、多用户和长期运维 | 本交接未建立完整方案与验证 | 不把本机原型说成已商用系统 |

接手第一轮先读文档并核对现场，用简短中文说明当前状态和正在解决的具体问题。用户未指定新任务时，不自动开展整个未完成清单。修改前确定涉及的文件和事实口径，修改后给出实际画面或行为证据与明确局限。

## 保持用户认可的工作方式

- 以图形和空间表达任务，文本辅助。画面与真实数据联动，少做装饰性假指标。
- 优先完成已授权工作，少让用户重复选择、粘贴命令、重新签发或输入令牌。
- 不增加无关审核与反复测试；按本次改动选择必要检查，通过后就交付。
- 未知、未完成和未验证明确写出。展示成功、站内记录、公开发布与真实执行回执分别说明。
- 保留现有进行中的任务、用户会话、草稿、阅读位置与数据来源。不要为演示重发、重做业务任务。
- 对话 UI 可以继续优化；正式 3D 按根目录约定保持不动。Mac 独立交接目录内的候选规则不得扩大成生产替换授权。
- 不把用户的“让 DeepSeek 接手”误解成需要更换服务商或重新填写 Key；当前应用本身已经采用 DeepSeek BYOK。
