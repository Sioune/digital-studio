# Fann 3D 骨骼步态技术预览

此目录从 Tripo 免费导出的 Fann 带纹理和蒙皮骨架模型制作，仅为独立技术预览，未接入工作室。原始模型未更改。

- `Fann-walk-tech.blend`：Blender 可编辑工程。
- `Fann-walk-tech.glb`：包含 53 根骨骼与 `Fann_Tech_Idle`、`Fann_Tech_Walk_InPlace` 两个 1–25 帧动作的导出文件。
- `build_fann_walk.py`：本机生成脚本，输入为 Downloads 下的 Tripo 原始 GLB。
- `walk-frame-01.png`、`walk-frame-07.png`、`walk-frame-13.png`：关键帧渲染。

GLB 已重新导入 Blender，确认骨骼、蒙皮、贴图和两个动作存在。动作是程序生成的临时手工关键帧，行走为原地循环。截图检查发现手臂仍较接近 A 姿，摆动不够自然；脚部接地、穿插和转身没有验证。模型的脸、手和服装存在生成与绑定细节缺陷。此动作不适合直接作为最终工作室效果，须做专业动作重定向和人工打磨后再次检查。模型来源为 Tripo 免费版，使用和归属限制以 Tripo 实际条款为准。
