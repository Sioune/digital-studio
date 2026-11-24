# Fann 中央脸部曲面：灰模试验

使用已有的深度采样结果，仅在鼻唇和脸颊中央构造 3,784 点、7,290 面的独立小曲面，边缘向本体深度渐变。原始模型没有修改；不含新贴图、骨骼绑定或正式工作室接入。

本机 Blender 的正面与斜面灰模位于 `review/face.png` 和 `review/face-threequarter.png`，使用的本体为 `raw-manifold-2m/explicit-normals/Fann-raw-preserved-normals.glb`，**没有叠加后续的额头及小孔修复件**。对照这一基础本体，中央鼻唇附近较连续，斜面仍可见边界和残留碎面；眼眶、前额缺口、发丝和衣领的问题没有解决。局部几何不应当作已完成的人物或可直接替换的模型。

试验代码为上一级 `reconstruct_central_face_v2.py`，输入为 `continuous-front-face-v1/depth-evidence.npz`；无新生成或上传。几何在 `central-patch.glb`，数据在 `surface.npz`。是否能与额头修复、现有材质和动画相容仍未知。

首次运行旧灰模脚本时，两张 PNG 被 Blender 写到 `C:/design/fann-pixal3d-surface/poisson/central-face-v2/review/`，已复制至本目录 `review/`；原副本仍在。脚本现已将路径转为绝对路径，并以 `path-check/face.png` 实测输出到预期目录。

## 与额头组合复核

`with-forehead-review/` 是将中央曲面与已有额头曲面、原始本体一起渲染的灰模正面和斜面。额头大缺口被遮盖，中央鼻唇较连续，但额头边缘和眼眶仍有明显拼接，脸颊边界和头发仍碎裂。该灰模没有真实材质，也未评估蒙皮，因此尚不适合做正式人物修复。

另在 `design/fann-model-optimization/eye-geometry-experiment/face-experiment.png` 测试了参考位置上的临时眼球几何。它产生明显睁大、受惊的神态，未达到参考形象；几何只存在于渲染进程，没有保存或并入人物。结果说明不能只在破碎眼眶上叠加简单眼球，还需要重新处理眼睑和周围面部结构。

第二次将眼白缩窄、降低亮度并调整虹膜比例，结果在 `design/fann-model-optimization/eye-geometry-experiment/face-experiment-v2.png`。相较第一张，睁大受惊感减轻，但眼睑边缘、眼白和眼周碎面仍不自然，整体与参考图差距较大。此版也只是静态临时几何渲染，没有骨骼绑定、眨眼或正式模型导出，不应接入工作室。生成脚本为 `design/fann-model-optimization/try_eye_geometry_v2.py`。

第三次在第二次临时眼球上增加程序化眼睑环，结果在 `design/fann-model-optimization/eye-geometry-experiment/face-experiment-v3.png`。实际正脸呈现明显凸起的厚边和不自然的连接，不符合人物参考，也不能说明眼睑能眨动。此方案停止，未保存或导出眼睑几何。眼部需要连续的眼眶与眼睑拓扑，以及和原有脸部材质、动作相匹配的建模方式；继续叠加简单双曲面不足以解决当前问题。

## 可编辑眼周借用试验

从 `fann-clean-character/candidate-v3/Fann-clean-assembled.blend` 借用官方 MPFB CC0 连续眼周、眼球、睫毛和眉毛，按眼位估计缩放并叠到 Pixal 候选，静态渲染在 `design/fann-model-optimization/clean-eye-region-experiment/clean-eye-region.png`。眼球和眼睑结构可见，但肤色、脸型与深度不一致，眼周出现明显块状边界，无法直接作为修复使用。它只是一张临时正面渲染，未连接骨骼、眨眼或修改源模型；后续若继续此路线需对两套脸部统一拓扑、深度和材质，而不是直接叠放。脚本为 `design/fann-model-optimization/try_clean_eye_region.py`。

后续在借用眼周几何外围加入透明渐变，正面和斜面渲染位于同一目录的 `clean-eye-region-feathered.png` 与 `clean-eye-region-feathered-threequarter.png`。相较硬边版本，块状边界减弱，但眼下仍有明显浅色带，斜面能看到眼眶和原脸深度不吻合，眼睛风格也偏离参考图。这个方案仍不适合接入，且透明渐变不是连接两套网格的拓扑修复；脚本为 `try_clean_eye_region_v2.py`。

扩大借用范围到连续面部区域后的正面和斜面图位于 `design/fann-model-optimization/clean-face-experiment/`。实际出现两套鼻口交叠、脸颊和下颌错位，边缘颜色不连续；只靠固定比例缩放和透明混合无法对齐两套脸。该静态试验未输出或部署模型，脚本为 `try_clean_full_face.py`。继续此方向前必须解决脸部对应点拟合和源脸遮挡/替换，而不能继续堆叠面片。

后续尝试仅在脸部区域遮挡原人物肤色，以减少双重鼻口，图片为同目录 `replacement-mask-front.png` 和 `replacement-mask-threequarter.png`。首版造成下颌大缺口；将遮挡下界收窄后的 `replacement-mask-v2-front.png` 和 `replacement-mask-v2-threequarter.png` 避免了大缺口，但嘴部过渡模糊，额头、脸颊和发际仍有明显不自然边界，人物神态也偏离参考。上述是 Blender 静态材质遮罩试验，不是连续拓扑、没有导出或绑定，不能用于正式人物。脚本为 `try_clean_face_mask.py`、`try_clean_face_mask_v2.py`。
