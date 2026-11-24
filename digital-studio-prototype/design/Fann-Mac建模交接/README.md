# Fann 三维模型：Mac 交接

> 更新：Windows 端后来已从同一份状态解码出三维几何，并制作了带贴图和骨骼的独立候选；下文关于“没有取得 GLB”是当时云端导出的历史情况。当前更关键的问题是改善人物外观、检查网格和实际动作，而不是单纯重复导出。Mac 适配器仍未在 M4 Mac 上实测。

## Windows 后续进展与 Mac 的实际任务

- Windows CPU 已解码 `assets/Fann-Pixal3D-state.npz`，输出 `design/fann-pixal3d-cpu/output/Fann-Pixal3D-CPU-geometry.glb`，约 120 MB、约 702 万三角面。这是几何结果，不含可用的完整人物贴图、骨骼或动画；详细证据在 Windows 项目的 `design/fann-pixal3d-cpu/README.md`。该大文件未包含在本交接包中。
- Windows 上的表面重建试验出现脸、前臂和衣物破损，尚不能用于正式人物；详见 `design/fann-pixal3d-surface/README.md`。不要将得到 GLB 等同于完成 Fann。
- 后续 Windows 试验已制作带材质、53 骨骼和 Idle、Walk、Talk 的独立候选，参考脸版本位于 `design/fann-pixal3d-face-reference-v1/candidate-v3/Fann-reference-face.glb`，168,503,160 字节。它已在独立工作室预览中载入并进行有限交互观察，但脸部细裂纹、眼窝、发丝和衣领碎片仍待改善，连续行走与接地尚未验收。详细记录见 `design/实时同步更新记录-20261111.md` 的“后续 Fann 本机三维候选与独立预览”。
- 因文件较大，上述候选不在本交接包内。如需在 Mac 比较，请另外复制该 GLB；绑定前后的可编辑工程可从 `design/fann-pixal3d-rig/candidate-v3-repaired/` 另行复制。它是供比较的候选，不是当前正式版。
- 先检查 Mac 环境、可用内存与磁盘，再评估能否使用本包中的实验适配器导出并检查纹理和表面质量；1536 状态在 32 GB 机器上的内存需求未知。该适配器不是官方程序，尚未在 Mac 验证。
- 如果直接导出仍无法得到合格人物，可评估 512 分辨率重新生成作为对照。第三方 Pixal3D MLX 项目声称 512 可在 16 GB 运行，但其性能数据并非本机 M4 实测；重新生成需下载较大权重，并可能需要 DINOv3 授权。新生成是另一结果，不能称为恢复现有状态。
- 最终需检查正面、侧面、背面、手部和服装，再验证骨骼、动作与工作室内效果；正式人物在候选达到要求前继续保留。

这份交接包用于在 Mac 上继续尝试导出 Fann。把整个文件夹复制到 Mac 后，在 Mac 的 Codex 中打开该文件夹，并让 Codex 阅读本说明、检查 Mac 硬件和可用环境，再判断如何导出和预览。可以通过 U 盘、移动硬盘或双方可访问的共享存储传输。

## 已有内容

- `assets/Fann-Pixal3D-state.npz`：腾讯 Pixal3D 对 Fann 参考图生成并保存的三维形体和纹理潜变量。它是导出所需的中间结果，不是 GLB，不能直接作为三维角色使用。文件包含 `shape_slat_feats`、`tex_slat_feats`、`coords` 和 `res`，生成时使用的分辨率设置为 1536。
- `assets/Fann-reference.png`：Fann 的原始全身设计参考图。
- `assets/Fann-preprocessed.png`：Pixal3D 预处理后的输入图。
- `assets/Fann-shape-preview.jpg`：服务端生成的形体法线色预览；蓝紫色显示表面方向，不是最终贴图或材质。
- `assets/Pixal3D-demo-reference.py`：当时 Pixal3D 官方演示的代码副本，供阅读导出过程；不是现成的 Mac 启动脚本。
- `mac-export/`：实验性 Mac 导出适配器、状态文件副本和独立运行说明；脚本尚未在 Mac 上验证。

## 目前状态与目标

Pixal3D 服务端已生成形体状态，Fann 的四肢、脸和衣服在法线预览中可辨。原在线演示将 GLB 提取设为 240 秒 GPU 任务，当前账号受到单次申请时长限制，故没有取得 GLB。已保存的 NPZ 可用于继续尝试导出，无需重复从图像生成人物。

目标是利用保存的状态生成带几何和纹理的 GLB，并从正、侧、背面检查脸、手、服装及贴图，再确认是否存在骨骼和动画。获得合适的网格后，才考虑绑定骨骼和既有工作室动作。请保留现有工作室角色，候选模型经过实际检查并确认改善后再讨论替换。

## Mac 端建议给 Codex 的任务

> 请读取此交接包的 README，检查这台 Mac 的芯片、内存、macOS 和可用软件。评估并尝试从 `assets/Fann-Pixal3D-state.npz` 按官方 Pixal3D 解码流程导出带纹理的 GLB；优先复用 `mac-export/` 中实际存在的脚本及说明。不要假设 Mac 能运行 NVIDIA CUDA 扩展；如果依赖不支持，请明确报告具体限制和已验证的替代办法。导出后请渲染正面、侧面和背面，对照参考图检查外观，并检查骨骼与动作。保留原始文件和可编辑成果，不要把预览图冒充三维模型。

Pixal3D 参考资料：[腾讯演示源码](https://huggingface.co/spaces/TencentARC/Pixal3D/blob/main/app.py)、[Pixal3D 项目](https://huggingface.co/TencentARC/Pixal3D)。导出在原演示使用 `pipeline.decode_latent(...)` 和 `o_voxel.postprocess.to_glb(...)`；原代码依赖 CUDA 及 GPU 扩展，因此 Mac 上是否可运行尚未验证。

交接包不包含账号令牌。不要把任何令牌或账号密码写进文件或聊天。

