# 骨骼行走技术验证

本目录是独立的 Blender / GLB 技术验证，不是 Fann 的人物成品，也没有接入工作室页面。

`rig-walk-proof.blend` 可在 Blender 编辑；`rig-walk-proof.glb` 是导出模型；`build_proof.py` 用本机原始 FBX 重建两者。三个 preview PNG 是歩态关键帧的离屏预览。

人物网格与骨架来自 Quaternius Universal Base Characters Standard，作者 Quaternius，CC0 1.0。原始许可文件位于 `C:\Users\赵元章\Documents\3D游戏练手\tools\vendor-assets\quaternius\universal-base-characters\Universal Base Characters[Standard]\License_Standard.txt`，其中记载 https://quaternius.com 和 https://creativecommons.org/publicdomain/zero/1.0/ 。原 FBX 位于同包 `Base Characters\Unity\Superhero_Female_FullBody.fbx`。人物材质为单色技术演示，并非设计服装。

已将 GLB 重新导入 Blender 验证：含 65 根骨骼，两个名为 `TechnicalProof_Idle` 与 `TechnicalProof_Walk` 的动画，每个为第 1–25 帧；行走动作中左右腿关键姿态不同。

动作是为验证而生成的临时关键帧，并非捕捉数据。步态、脚部接地和人体变形仍需要人工优化；模型的脸、发型、衣服和视觉效果不代表 Fann，也没有验证浏览器加载与页面集成。导出时顶点最多保留权重最大的四根骨骼，可能需要针对最终模型检查变形。
