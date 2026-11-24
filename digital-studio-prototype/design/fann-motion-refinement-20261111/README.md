# Fann 动作候选与现状复核（2026-11-11）

> 状态更正：下述候选 GLB 与运行时已经由父任务完成备份并集成到 18768 工作室，当前正式 GLB 的 SHA 为 `e6fb0a5e23cc359f9a66eeb8d7632f7c8886ca3b2af84622521e3bbfb3690101`。下文“未替换正式资源”“当前目录没有执行升级”是制作候选时的历史说明，不能作为当前部署状态。后续足滑标定与移动时长实验位于相邻的新候选目录，尚需分别验收。

这是独立本机实验，未替换正式 `dist/fann-3d.glb` 或 `dist/fann-3d.js`，未重新生成人物或调用付费服务。

## 可以审核的内容

- `Fann-motion-candidate.glb`：现有 Fann 网格、53 骨和纹理，保留原行走，重做自然下垂手臂、5 秒轻呼吸待机和 5 秒小幅谈话身体动作。
- `Fann-motion-candidate.blend`：可编辑工程，打开后只有 Idle NLA track 启用，其他动作可单独选择。
- `official-idle-front.png` / `candidate-idle-front.png`：正式导出与候选导出重新导入后的同机位正面。
- `official-idle-side.png` / `candidate-idle-side.png`：同机位侧面。
- `candidate-talk-mid.png`：谈话动作中间帧。只是身体手势，没有口型。
- `export-verification.json`：导出后重新导入并逐帧实测的动作时间、脚踝漂移、循环端点和网格最低点。

候选的手臂更贴近身体，双脚站立采用固定目标点和鞋底水平校准。正式 GLB 重新导入后本来已经接近并足站立；旧 `fann-natural-idle/contact.png` 的跨步姿态不能当作正式 Idle 的准确证据。此次比较以本目录重新导入的同机位截图为准。

## 实测

| 项目 | 正式 | 候选 |
| --- | --- | --- |
| 文件字节数 | 10,772,944 | 10,755,520 |
| 顶点 / 骨骼 | 24,332 / 53 | 24,332 / 53 |
| Walk 周期 | 1.3333 秒 | 1.3333 秒 |
| Idle 周期 | 2.5 秒 | 5 秒 |
| Talk 周期 | 2.9167 秒 | 5 秒 |
| Idle 左踝最大漂移（模型单位） | 0.008763 | 0.000409 |
| Idle 右踝最大漂移（模型单位） | 0.007990 | 0.001802 |
| 候选 Idle/Talk 双踝循环端点距离 | — | 均为 0 |

候选仍有极小的脚部漂移，Idle/Talk 网格最低点约为 -0.000089 至 0.000543 模型单位。保留的旧 Walk 因统一基准偏移，最低点约为 0.000645；这不是“完全消除滑步”的证明。此处测量的是离线动作本身，尚未在实际 CSS 移动及 Three.js 混合过渡中验收。

## 仍然存在的限制

人物外观仍使用同一张低细节网格：脸部、手部、发丝和衣服与设计图的差距没有被动画修复。模型没有 morph targets、jaw/eye 面部骨，不能提供真实嘴形、眨眼或表情。现有更晚 SF3D 文件同样没有可替换的合格脸手；Mac/Pixal3D 尚无已导出 GLB。

正式渲染器在审查时是 `idle/walk/talk` 三态：对话框打开就循环 Talk，走路每次切换重置到第 0 帧、0.18 秒交叉混合，停走缺少收步，转身只是整个人 yaw 插值。其步频按 CSS 位移除以固定 `0.71` 身高估算；并没有世界脚掌锁定。

## 独立运行时候选

`fann-3d-runtime-candidate.js` 使用原 `mountFann3D({room,mini,board,isPaused,isAmbientPaused})` 接口和原模型 URL `/fann-3d.glb`。可额外传 `modelUrl` 用于独立预览，`onFrame` 用于 QA；返回值保留 `dispose()`，另有 `debug()`。运行时依赖同目录 `fann-motion-controller.js`。

本候选不写 `room.style.left`、SVG transform 或任务 stage。位置仍由原工作室调度，房间边界和点击查询保持原职责。步相由实际 CSS 位移推进，短暂停走不重置到第 0 帧；停止时接近已测落脚相位、淡回 Idle 后转向屏幕；新回答只触发一次短身体手势，此后对话框仍可保持打开并进入倾听。新节点即使文字相同也视作新回答；读数中占位不触发手势。

落脚门点为本 Walk 的 `14/32` 和 `30/32`。当前相位在任一门点前后 `.015` 周期内时直接收步，避免刚落脚就多补半个周期。已用浏览器实际 Three.js `SkinnedMesh.getVertexPosition()` 核对两鞋顶点，结果与 Blender 相符，见 `runtime-contact-check.json`。这些只是鞋底最低点接近地面的门点，不是双脚整面贴地或水平锁脚。

`preview.html` / `preview-server.cjs` 提供正式与候选同机位双栏比较，使用真实 `left 2.2s ease-in-out` 位移。`runtime-verification.json` 和 `runtime-transition-review.png` 保留实际帧的起停、落脚、转身和倾听证据。GPU 取图会拖慢软件渲染的墙钟时间，时序图标注实际采样时间，不能用它宣称生产环境帧率。

```powershell
node .\design\fann-motion-refinement-20261111\preview-server.cjs
# 浏览器打开 http://127.0.0.1:18819/
node --test .\design\fann-motion-refinement-20261111\controller.test.cjs .\design\fann-motion-refinement-20261111\runtime.test.cjs
```

纯控制器和真实 WebGL/CSS 测试覆盖：步相连续、落脚门点后转向、暂停与恢复、点击交流、每条回答有限手势后倾听、减少动态效果、位置保持在当前房间。测试使用本机合成回答，没有连接业务接口，也不代替真实任务查询验收。

升级时先备份正式 JS/GLB，再复制候选 GLB 到正式 `/fann-3d.glb`、候选渲染器到 `/fann-3d.js`，并新增静态路由提供同目录 `/fann-motion-controller.js`。当前目录没有执行升级。旧 Walk 的僵硬、连续行走水平滑动、脸手细节和无口型问题仍然存在。

后续建议在独立预览中测试：待机与 Talk 的区别、点击转身、停走落脚后再转向屏幕、左右行走换向、打开/关闭工作区时连续性、暂停/恢复、减少动态效果、WebGL 失败回退。保留原有工作区位置、房间边界和所有 DOM 调度规则。

## 本机重建与复核

使用已安装 Blender 5.1：

```powershell
& 'C:\Program Files\Blender Foundation\Blender 5.1\blender.exe' --background --factory-startup --python '.\design\fann-motion-refinement-20261111\build_candidate.py'
& 'C:\Program Files\Blender Foundation\Blender 5.1\blender.exe' --background --factory-startup --python '.\design\fann-motion-refinement-20261111\verify_candidate.py'
```

在项目根目录执行。两个脚本只写本候选目录。预览候选时须保留现有三个 clip 名，模型加载错误继续回退到原渲染，不能直接覆盖正式模型来试错。
