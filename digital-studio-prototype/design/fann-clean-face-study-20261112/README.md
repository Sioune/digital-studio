# Fann 可编辑人物面部投影试验

在 `../fann-clean-character/candidate-v3/Fann-clean-assembled.blend` 的独立副本上，把设计参考图的一部分面部颜色烘焙到可编辑人物的皮肤贴图，并保留原有眼睛和眉毛网格。生成脚本为 `project-reference.py`，输出为 `Fann-clean-face-trial.blend` 和 `face-color-trial.png`，没有修改工作室正式模型。

第一次按静止骨架坐标映射，预览 `review/face.png` 出现明显重影。第二次改用人物待机姿势下的变形坐标计算对应关系，再烘焙回原 UV；`review-v2/face.png` 中嘴唇位置较前一版一致，但眉上仍有可见灰影，眼睛、发型和脸型与参考差距明显。`review-v2/idle-threequarter.png` 是侧前方的全身画面；同一可编辑人物原版脸部参考为 `baseline/face.png`。

本试验验证了同姿势投影比静止坐标投影更适合该模型，但眼周遮罩、颜色过渡、侧面和整体造型还未达到可用质量。未导出 GLB、未接入工作室，也未完成动作或工作室光照验证。不得将其视为人物修复完成。

## 第四版局部调整

限制参考贴图投射的额头高度，减少眉毛上方的投影残影；仅在原眼睛纹理的两个虹膜圆形区域适度降低红色，保留虹膜图案。`review-v4/face.png` 和 `review-v4/idle-threequarter.png` 为正面及侧前方渲染，`Fann-clean-face-trial.blend` 为最新试验模型。与 `review-v2/face.png` 对比，正面额头灰影明显减轻；眼部比 v3 较暗的试验版更接近原亮度，但目前仍不够生动。像素比较显示眼睛贴图所选圆区外最大差值为 0，不能由此证明所有视角的材质效果正常。

这只是局部修整：头发、面部比例、神态、服装仍与原设计图有明显差距。侧前方仅有全身尺度的静态观察；未验证面部近景侧面、动作、工作室内照明及浏览器性能，不用于正式工作室。
