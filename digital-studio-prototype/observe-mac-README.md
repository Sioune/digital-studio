# macOS 观察服务

这个目录单独运行完整工作室后端，并打开带最新配色和问答头像的 daza-g 预览。它监听 `127.0.0.1`。不要把它解压进离线预览目录，也不要占用离线预览的端口。

建议目录：

`/Users/siounex/Downloads/digital-studio-preview-20261124/daza-g-live-preview`

建议端口：`18820`

离线预览继续留在：

`/Users/siounex/Downloads/digital-studio-preview-20261124/daza-g-offline-preview`

端口 `18810`。观察服务的 `/` 就是 Female_Adult_01 工作室，`/preview/daza-g` 是同一份页面。磁盘上的 `dist/index.html` 仍是模板，正式 `fann-3d.glb` 文件还在，但 `/` 不再加载它。

## 不需要第二份完整 dist

页面脚本、候选脚本和问答头像已经在这个包的 `dist/` 里。房间图片、正式 `fann-3d.glb`、候选 `daza-g.glb` 继续从现有离线预览的 `dist` 读取。启动前会核对候选模型 SHA-256：

`79bf224ec6de696ca3aa7b13ea80e22d48056a95d4795c2213f1aae9c0e38bc4`

模型不符时进程直接退出，并且不改离线目录。`data.json` 即使存在也不会被这个服务送出。全景流程图打开后得到 `数据文件不可读取，显示未核验状态`。实时选题、制作和流程画面不使用这个文件。

本包没有 `node_modules`。服务运行不依赖 npm 包。`npm ci` 只按锁文件安装开发依赖 Playwright，供本机重跑测试。Node 需要 22 或更新；这台 Mac 的 Node 24 符合 `package.json` 的 `engines`。

## 启动

在新目录执行：

```sh
cd /Users/siounex/Downloads/digital-studio-preview-20261124/daza-g-live-preview
npm ci
read -s STUDIO_READ_TOKEN
export STUDIO_READ_TOKEN
export STUDIO_DIST=/Users/siounex/Downloads/digital-studio-preview-20261124/daza-g-offline-preview/dist
export STUDIO_PORT=18820
node observe-mac.cjs
```

`read -s` 不回显令牌。看到监听行之后，在同一个 shell 执行 `unset STUDIO_READ_TOKEN`。子进程已经把令牌从自己的环境里删掉，并只留在这个进程的内存中。

可选的调度令牌和模型密钥用同样的方式单独导出：

```sh
read -s STUDIO_DISPATCH_TOKEN
export STUDIO_DISPATCH_TOKEN
read -s STUDIO_BYOK_KEY
export STUDIO_BYOK_KEY
```

不需要调度或模型问答时，不要设置这两项。不要执行 `echo` 打印这些变量。日志只写 `configured`、`not_configured`、`session key present, memory only` 或 `session key absent`。`memory only` 表示密钥只在这个进程的内存里，没有写入文件。

浏览器打开：

`http://127.0.0.1:18820/`

`/preview/daza-g` 打开同一份页面。`#model-settings` 挂在 `/` 上。

数据模式下拉保持 `真实只读`。`模拟演示` 会标明 `模拟演示 · 非真实数据`。

停止服务用这个终端的 Ctrl+C。`18810` 和 `8765` 不要关掉，也不要把 `STUDIO_PORT` 设成它们。`8765` 上已有别的 Python 服务，不能把它当成这个后端。

## 启动时会发生什么

`node observe-mac.cjs` 在监听之前只做本地检查：端口、静态文件、候选模型哈希、令牌格式。格式通过之前不会建立上游读取器，也不会发网络请求。日志里的 `Startup did not contact upstream.` 表示进程已经开始监听，此时还没有访问选题站或项目簿。

打开预览页会请求 `GET /api/studio/live`。这一下才会读取选题站，而且页面可见时大约每 30 秒重复一次。这是 GET。服务里的上游 JSON 传输固定使用 GET。没有发布、领取任务或启动调度的请求。

中央调度要等页面打开对应工位，才会 `GET /api/studio/dispatch`。没有调度令牌时，这个地址返回 503，页面保持未接入，不会用 0 填上。

一次问答可以是页面里的一句，或下面这一次 curl。计数问题由刚读取的快照在本地回答，响应里的 `model_invoked` 为 `false`。它不会调用模型，也不会改已有的 provider 文件。自由提问只有在本次进程带了 `STUDIO_BYOK_KEY` 时才会向已配置的 `/chat/completions` 发一次请求。不要点「测试连接」，那个按钮才会另外发连接测试。

封面图可能在本机缓存。`LOCALAPPDATA` 未设置时目录是 `~/.cache/DigitalStudioReadOnly/covers-v1`。这是图片缓存，不是选题站或项目簿的写入。

## 环境变量

这次观察只认当前进程的环境变量。名字如下：

| 名字 | 这次是否要设 | 作用 |
| --- | --- | --- |
| `STUDIO_DIST` | 要 | 现有离线预览的 `dist` 绝对路径 |
| `STUDIO_PORT` | 可省略 | 省略时是 `18820`。`8765` 和 `18810` 会拒绝启动 |
| `STUDIO_READ_TOKEN` | 要 | 选题站只读令牌，形式是 `sr_` 加至少 12 位 URL 安全字符 |
| `STUDIO_DISPATCH_TOKEN` | 不要就省略 | 项目簿只读令牌，形式是 `sd_` 加至少 12 位 URL 安全字符 |
| `STUDIO_BYOK_KEY` | 不要就省略 | 只留在本次进程内存。保存接口会拒绝写入 |
| `STUDIO_BYOK_MODEL` | 不要就省略 | 省略时按 DeepSeek 默认模型 `deepseek-chat` |
| `STUDIO_BYOK_BASE_URL` | 不要就省略 | 省略时是 `https://api.deepseek.com/v1`。主机名不能是 Replit |
| `STUDIO_CODE_ROOT` | 不要设 | 默认就是本包的 `dist` |
| `STUDIO_CANDIDATE_OVERLAY` | 不要设 | 默认不使用额外覆盖层 |

令牌和密钥的值不要写进这个目录、shell 历史、日志或仓库。

现有正式配置的位置，按 Windows 启动器的实际顺序：

1. 端口来自 `STUDIO_PORT`，Windows 说明里的默认是 `8765`。
2. 选题令牌来自 `%LOCALAPPDATA%\DigitalStudioReadOnly\credential.dpapi`。直接执行 `node studio-server.cjs` 时才读 `STUDIO_READ_TOKEN`，读完即从环境删除，并且不接调度。
3. 调度令牌来自 `%LOCALAPPDATA%\DigitalStudioReadOnly\dispatch.dpapi`。没有这个文件时 Windows 启动器仍会起来，调度保持未配置。
4. 模型配置来自 `%LOCALAPPDATA%\DigitalStudioReadOnly\fann-byok.json`；没有 `LOCALAPPDATA` 时，路径改到当前目录下的 `DigitalStudioReadOnly/fann-byok.json`。文件用 Windows DPAPI 加密。

macOS 观察进程不读取、不覆盖这些文件。因此它也不会把这次临时密钥写回已经保存的 provider。已保存的模型名或地址如果和默认不同，这次进程不会知道；需要沿用时，由你自己把 `STUDIO_BYOK_MODEL` 和 `STUDIO_BYOK_BASE_URL` 设进这次会话。

不要在 Mac 上运行 `安全保存并启动.cjs` 或 `启动工作室只读.cjs`。前者只接受 Windows DPAPI，后者固定听 `8765` 并且不接调度。`npm start` 也是 `node studio-server.cjs`，不是这次的命令。这次的命令是 `node observe-mac.cjs`。

## 为什么需要凭据

选题站的工作室只读接口要 `STUDIO_READ_TOKEN`。没有它，观察进程拒绝监听，页面也不会出现编造的数量。

项目簿的工作室只读接口要 `STUDIO_DISPATCH_TOKEN`。它只用于 `GET /api/v1/studio-read/dispatch`。不设置时，中央调度显示未接入。

模型密钥只用于无法在本地统计的提问，以及你主动点击的连接测试。计数问题不需要它。

读取的是工作室已经接好的只读 API：

- `GET https://topicv.replit.app/api/v1/studio-read/topics`
- `GET https://topicv.replit.app/api/v1/studio-read/production`
- `GET https://topicv.replit.app/api/v1/studio-read/pipeline`
- 流程接口返回 `upstream_not_found` 时，才会再 GET 旧的 `/api/v1/studio-read/works`
- 封面是选题站返回的 GET 图片地址
- `GET https://todocheck.replit.app/api/v1/studio-read/dispatch`

## 健康检查

请求的 Host 必须是 `127.0.0.1:18820`。带了 Origin 时必须是 `http://127.0.0.1:18820`。

`GET /api/studio/live`

- `200`：JSON 里 `version` 为 `1`，`status` 为 `ok`，`works` 是数组。另外看 `topics_status`、`production_status`、`pipeline_status`，以及各自的 `*_observed_at`。顶层 `ok` 只说明响应通过了服务校验，三个来源仍要分别看。
- `503`：`{"status":"unavailable","code":"..."}`。`not_configured` 表示读取器没有建立。其它可出现的 code 是 `upstream_unauthorized`、`upstream_forbidden`、`upstream_rate_limited`、`upstream_http_error`、`upstream_not_found`、`upstream_timeout`、`upstream_network`、`invalid_schema`、`pagination_error`、`response_too_large`、`unavailable`。
- 响应头 `Cache-Control: private, no-store`。另有 `X-Studio-Read-Id`。

`GET /api/studio/dispatch`

- `200`：`version` 为 `1`，`status` 为 `ok`，`tasks` 和 `projects` 都是数组。
- `503` 且 `code` 为 `not_configured`：这次没有调度令牌。

`GET /api/studio/dispatch/status`

有调度读取器时，第一次返回 `status: "unread"` 和 `read_at: null`，这个请求本身不访问项目簿。成功读过之后返回 `status: "ok"`、`observed_at` 和 `read_at`，仍然不重新拉取。

`GET /api/studio/assistant/provider`

这次会话的结果里 `transport` 是 `byok`，`replit_ai_enabled` 是 `false`，`session_only` 是 `true`。没有会话密钥时 `configured` 和 `key_saved` 都是 `false`。保存过密钥，或启动时带了 `STUDIO_BYOK_KEY` 时，`key_saved` 是 `true`。密钥只留在这个进程的内存里，响应不回显密钥，也不写 `fann-byok.json`。重启进程后需要重新填写。`configured` 在模型启用，并且这次进程里有密钥，或接口是本机回环地址时为 `true`。DeepSeek 直连不是本机地址，所以必须有密钥。

`POST /api/studio/assistant/provider` 把服务商、模型和密钥保存在这次进程的内存里，返回的公开状态同样不包含密钥。留空密钥会保留同一接口已经记住的密钥。换成另一个接口地址则不再保留旧密钥。`enabled: false` 停用模型：密钥仍可被同一次进程里的下一次保存留空复用，但提问和测试连接都会得到 `byok_not_configured`，并且不会改走 Replit AI Integration。非法接口、模型或密钥返回 `400`，对应 `byok_invalid_endpoint`、`byok_invalid_model` 或 `byok_invalid_key`。这个请求不创建 `fann-byok.json`。

## 一次问答

```sh
curl -sS -D - \
  -H 'Content-Type: application/json' \
  -H 'Accept: application/json' \
  --data '{"question":"现在有多少个在制作？","history":[],"stage":null,"screen":null}' \
  http://127.0.0.1:18820/api/studio/assistant
```

页面自己提交时还会带上 `topic_browse`、`work_browse` 和当前 `screen`。上面这一次不带浏览上下文。

`200` 的 JSON 有 `version`、`text`、`answer_origin`、`model_invoked`、`statistics` 和 `request_id`。这句计数在来源可解释时 `answer_origin` 为 `source_statistics`，`model_invoked` 为 `false`。来源不可用或过期时，`statistics.available` 为 `false`，`statistics.count` 为 `null`，正文说明数量未知。

`400` 的 `code` 为 `invalid_question`。来源失败是 `503`，`code` 可能是 `source_unavailable`。模型密钥缺失时，自由提问返回 `503`，`code` 为 `byok_not_configured`。

## 怎样区分实时、不可用和缓存

实时：`/api/studio/live` 为 `200`，某个来源的 status 是 `ok`，对应数组存在，`observed_at` 能被解析，不比本机时钟超前 60 秒，并且距离现在不超过 5 分钟。页面徽章是 `真实只读 · 已读取`。三个来源里有的不可用时，徽章是 `真实只读 · 部分数据可用`。摘要里的条数只来自状态可用的来源。

不可用：某个来源的 status 不是 `ok`，时间缺失，或超过 5 分钟。页面写 `选题数据暂不可用`、`制作数据暂不可用` 或 `归仓/发布/分析暂不可用`，徽章可能是 `真实只读 · 连接不可用或数据未通过验证，请检查服务`，或在过期后变成 `真实只读 · 数据已过期，请刷新`。这些都不是 0。只有该来源 `ok` 且数组为空，才表示来源明确给出了空结果。

正在刷新：徽章是 `真实只读 · 同步中`。已经有成功画面时，提示是 `同步中 · 保留上次画面`。这个上次画面只在当前浏览器标签里，接口本身是 `no-store`。刷新失败会清掉这份画面并标明无法读取，不会改成演示数。

缓存：接口没有业务数据缓存。PNG 和 GLB 使用 `Cache-Control: private, no-cache` 加内容 SHA-256 的 `ETag`，浏览器每次都要重新验证，验证的是静态文件，不是选题数据。`data.json` 不由这个服务提供。`dispatch/status` 只回放上一份已读结果，不发起新的上游请求。

## 包里的文件怎样叠到离线素材上

解压到新目录。`STUDIO_DIST` 指向离线预览的 `dist`。进程按这个顺序找文件，并且只在内存里决定，不写回离线目录：

1. 设置了 `STUDIO_CANDIDATE_OVERLAY` 时，只对 `candidates/daza-g/` 下的同名文件先看它。
2. 再看本包的 `dist`。这里有页面、脚本、候选脚本和 `daza-avatar.png`。
3. 最后看离线 `dist`。房间图和两个 GLB 从这里取出。

因此本包的预览脚本和头像会盖过离线目录里的同名旧文件，离线目录本身不变。候选 GLB 仍用离线目录里的那一份，并核对上面的 SHA-256。
