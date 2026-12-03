# 数智化工作室 Digital Studio

空间化的数字工作室：从全景进入工作区，在动态大屏上浏览真实任务，并通过 Fann 查询进度。项目包含原生网页、Node 本机服务、只读数据适配、DeepSeek BYOK、当前三维人物和后续人物接入所需资料。

本仓库用于将当前项目交给 Grok bot 继续开发。用户已说明 Grok 一侧做好了新的 3D 人物，本次上传保留现有角色作为基线，不重新制作或自动替换新人物。

## 从哪里开始

1. 阅读 [Grok bot 接手说明](GROK_HANDOFF.md) 和 [Grok 转发指令](handoff/发给Grok-bot.md)。
2. 代码在 [digital-studio-prototype](digital-studio-prototype/)；先读该目录的 [AGENTS.md](digital-studio-prototype/AGENTS.md)。
3. Windows 原机双击 `digital-studio-prototype/一键打开工作室.cmd`，正常入口是 `http://127.0.0.1:18810/`。
4. 换机器先按下方方法运行静态和接口框架，再由用户在目标机器配置自己的只读授权与模型服务。仓库不包含凭据。

## 目录

| 目录 | 内容 |
| --- | --- |
| `digital-studio-prototype/*.cjs` | 本机服务、来源读取、问答与配置 |
| `digital-studio-prototype/dist/` | 正在维护的完整前端、Three.js、背景、头像和运行 GLB |
| `digital-studio-prototype/tests/` | Node 与 Playwright 测试 |
| `digital-studio-prototype/tools/` | 工作区几何检查等维护工具 |
| `digital-studio-prototype/design/` | 已选择的设计图、交接资料、验收和历史制作脚本 |
| `设计方案/` | 初期工作区效果图 |
| `handoff/` | 本次交接状态、发布范围和验证记录 |

`dist/` 是现有前端源文件，不是等待 React/Vite 重新构建的产物。不要为了运行本项目重搭前端框架。

## 环境和运行

现有原机使用 Node 24。仓库声明 Node 22 或以上作为接手目标，但其他版本和系统仍需实际验证。业务服务主要使用 Node 内建模块；Playwright 是开发测试依赖。图片压缩可选 Python 和 Pillow，缺失时保留来源原图。

```sh
cd digital-studio-prototype
npm ci
```

Windows 原机使用已保存授权：

```powershell
$env:STUDIO_PORT='18810'
node .\安全保存并启动.cjs start
```

没有原机授权的新环境，可以先启动服务框架：

```powershell
$env:STUDIO_PORT='18810'
npm start
```

macOS 或 Linux：

```sh
STUDIO_PORT=18810 npm start
```

无来源授权时，实时数据会显示不可用或未配置，不代表没有任务。需要真实“怎么用好 AI”数据时，在目标机器的环境中配置 `STUDIO_READ_TOKEN` 再运行 `studio-server.cjs`。不要将令牌写进代码、Git、聊天或截图。

来源地址可以随部署迁移：`STUDIO_READ_BASE` 指定只读来源的 origin（默认仍是 `https://topicv.replit.app`；迁到自建服务器后填新域名，例如 `https://topicv.siounexzhao.com`），中央调度用 `STUDIO_DISPATCH_BASE`。两个变量都只接受 origin，协议、路径、查询串和账号信息不合法时服务会拒绝启动，不会带着错地址静默降级。

Windows 原机的只读授权、中央调度授权和模型 Key 使用当前账号 DPAPI 保存，不能通过 Git 自动迁移。模型 Key 的跨平台保存现已可用：Windows 继续用 DPAPI；macOS/Linux 改用 AES-256-GCM，密钥文件放在 `$XDG_DATA_HOME/digital-studio/byok.key`（默认 `~/.local/share/digital-studio/`，权限 0600），配置在同一个目录的 `fann-byok.json`。这是本机文件保护，不是硬件密钥库，也不是把原机 Windows Key 迁移过来；换机器仍需重新填写 Key。

低层 `npm start` 对应 `studio-server.cjs`，未显式设置 `STUDIO_PORT` 时默认端口为 8765；上述示例统一指定 18810。中央调度 reader 在 Windows 加密启动器中注入；通用入口未自动注入中央调度来源，接手见交接说明。

Fann 朗读回答默认用 Edge 的神经音色（`zh-CN-XiaoxiaoNeural`，镜像内装有 `edge-tts`，不需要 Key），更接近真人；服务端 `POST /api/studio/tts` 返回 MP3，页面读到 `<meta name="studio-tts">` 后才走这条通道，并用 Web Audio 在首次点击时解锁播放（否则浏览器会拦下延迟启动的音频）。Edge 服务不可用时自动退回镜像内置的 Piper `zh_CN-huayan-medium`（离线 WAV），再不行才用浏览器音色（优先 Natural/Neural，其次 Yaoyao）。

**实时语音对话（Seeduplex，可选）**：同一个设置对话框里还有「实时语音对话（Seeduplex）」，填 App ID / API Key / 音色后开启，页面右下角会出现「语音通话」按钮——点击后对着麦克风说话，Fann 用实时语音模型直接回答（全双工，可打断）。音频经本机服务桥接：浏览器 ↔ `/api/studio/voice`（WebSocket） ↔ 火山 `wss://openspeech.bytedance.com/api/v3/duplex/realtime/dialogue`；API Key 只存在于服务端进程，不进入浏览器。

可调：`STUDIO_TTS_PROVIDER=auto|edge|piper|off`、`STUDIO_TTS_VOICE`（如 `zh-CN-XiaoyiNeural`、`zh-CN-YunxiNeural`）、`STUDIO_TTS_PYTHON`；`STUDIO_TTS_ENABLED=off` 等同关闭。

**火山引擎实时语音（可选，音质最好）**：打开 Fann 对话里的「模型」按钮，在设置对话框底部的「Fann 的实时语音（火山引擎）」里填 App ID、Access Token、资源 ID（默认 `seed-tts-1.0`）和音色（默认 `zh_female_cancan_mars_bigtts`），保存并点「测试语音」。凭据与模型 Key 一样加密保存在本机（Windows DPAPI / 其它平台 AES-256-GCM），接口只返回是否已保存、不回显 Token。配置后播放顺序为 火山 → Edge → Piper → 浏览器音色；火山鉴权失败会自动退到下一条，不会静默。

## 测试

```sh
npm run test:core
npx playwright install chromium
npm run test:ui
```

测试脚本选择隔离数据与模拟模型，不调用真实付费服务。首次在新环境运行浏览器测试可能需要安装系统依赖。具体本次结果见 [发布与验证记录](handoff/发布与验证.md)，不要把历史用例数相加。

## 当前业务边界

- “怎么用好 AI”连接 `topicv.replit.app` 的选题、制作和流程只读来源；访问时重新取真实状态。
- 中央调度已有独立场景、五屏 UI、区域几何与 `dispatch-read.cjs`，面向 `todocheck.replit.app` 项目簿。真实来源是否已配置和源站是否可用须重新检查，旧契约的“待实现”不能直接当成今天的状态。
- Fann 基础统计和清单可直接由来源计算，复杂问题使用用户 BYOK。
- 允许 Replit Agent 开发，禁止 Replit AI Integration，包括测试、代理、建议和自动回退。
- 直接暂停、取消、分支优化和并回尚未形成已验证的执行链路。

## 打包范围

Git 中包含可继续开发的代码、测试、全部当前运行资源、关键参考图、可编辑 MPFB 候选源和交接证据。旧的 Python 环境、下载缓存、大模型权重、大量失败三维实验输出与重复压缩包不属于运行依赖，未上传；原机文件没有删除。详见 [发布范围](handoff/发布范围.md)。

历史 DeepSeek 与 Mac 交接文档保留各自日期和局限，本次交接以 `GROK_HANDOFF.md` 与当前代码为准。上传 GitHub 不等于 Grok 已接收、完成新人物接入或发布部署。

## 权利与来源

本项目没有授予整体开源许可。仓库最初为私有开发交接用途，现已公开只读，公开可见不等于授权再分发或商用。Three.js、MPFB、免费动作与其它第三方资源保留各自许可与来源记录；仅可按对应许可使用，见随文件附带的说明。运行 GLB 和生成背景保留为用户现有项目素材。
