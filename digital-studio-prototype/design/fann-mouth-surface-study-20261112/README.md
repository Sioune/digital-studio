# Fann 嘴下曲面拟合试验

本试验以 `../fann-face-jaw-v2/Fann-face-material-candidate.blend` 为输入，在独立副本中用嘴下周围顶点拟合平滑曲面，以渐变权重约束局部深度变形。脚本为 `fit-mouth-surface.py`；它不会修改 `dist` 下的正式模型。

实际计算使用 54 个边界顶点，改变 92 个顶点，最大位移 0.003 模型单位。正面、侧前方、侧面分别见 `front.png`、`threequarter.png`、`side.png`；可编辑实验文件为 `Fann-mouth-fit-study.blend`。

目视对照基准 `../fann-face-jaw-v2/candidate-front-face.png` 和 `candidate-threequarter-face.png`：试验后嘴下褶皱、断面和暗色更明显，视觉效果变差。判定为失败候选，不用于工作室。这表明局部单纯拟合深度不足以同时解决网格折叠、颜色和受光问题；不证明无法通过其他网格重建或贴图重绘解决。

该试验仅包含三个静态视角，没有导出 GLB，也没有验证动作或工作室画面。后续不应将它作为已经修复的人物。
