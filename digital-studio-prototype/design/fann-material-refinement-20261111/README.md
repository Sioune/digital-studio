# Fann 头脸材质候选与重新导入复核

本候选使用原 Fann 全身参考图对现有模型头脸可见的皮肤区域重新投影，修整 base color、normal 和 metallic/roughness。烘焙及离线渲染由本机 Blender 5.1.2 的 Cycles CPU 执行。

## 当前正式资源接入

父任务已将 `Fann-face-material-compact.glb` 接入正式 `dist/fann-3d.glb`。本次只读文件核对得到两者相同 SHA-256 `7a90a9b26d72ddb6772b9f140bb954e4172a3332b0d6da826b2e0a66179f327e`，大小 15,395,056 字节。原模型与标定脚本备份在 `design/releases/fann-material-20261111/`，接入记录见其中 `manifest.json`。

压缩版本采用 4096² quality 96、4:4:4 JPEG 颜色图，normal 与 metallic/roughness 继续使用 2048² PNG。当前约 15.4 MB，原模型约 10.8 MB，无损三图版约 18.4 MB。颜色层读取量已缩减，整体人物首次读取仍比原模型增加约 4.64 MB。

`compact-verification.json` 与 `compact-front-face.png` 来自压缩 GLB 的一次独立重新导入和正脸渲染，图像 MIME 为 PNG/JPEG/PNG，材质色彩空间正确。该复核保留 24,332 顶点、19,104 三角面、53 骨、1 UV，Idle/Talk 均 5 秒，Walk 为 1.333333 秒。正脸局部与无损 GLB 的同条件渲染平均绝对差约 0.289/255，PSNR 为 52.889 dB，最大差为 6/255，观察中未出现明显压缩块。完整工作室实机加载与交流由父任务另行核验，下面的几何与外观限制仍适用。

## 可审阅文件

- `face-material-comparison.png` 为同机位、同灯光的原模型与最终 GLB 重新导入后的正面及斜面对照。
- `Fann-face-material-candidate.glb` 为父任务从原 GLB 逐流保留并替换三张图像生成的候选。
- `Fann-face-material-candidate.blend` 为带投影 UV、局部 mask 和烘焙图的可编辑工程。
- `Fann-face-material-reimport.blend` 为最终 GLB 重新导入后的材质、骨骼、动作和离线灯光工程。
- `reimport-front-full.png`、`reimport-threequarter-full.png`、`reimport-side-full.png`、`reimport-back-full.png` 记录完整人物四向表现。
- `reimport-front-face.png`、`reimport-threequarter-face.png`、`reimport-side-face.png` 记录头脸细节。
- `original-*` 是原始模型在完全相同相机、灯光和 Idle 采样下的对照。

正面眼鼻、嘴部及面颊的可辨性有所改善。左侧遮挡眉眼的粗发条继续使用原来的深色，正面投影未将该发束涂成皮肤。斜面也能辨识新的眼鼻细节。

## 外观限制

- 嘴部几何仍明显向前突出，双侧下颌与颈部仍有原始青灰颜色碎片，参考图中的脸型比例还需要重新建模。
- 发束仍由粗块面组成，额前有折面和不自然的悬挑。保留发条能避免肤色浮片，头发的精细度仍待改进。
- 局部投影在接近侧面的角度渐退回原贴图，侧脸的嘴、下颌和耳前区域仍有原始缺陷。
- 眼睛、嘴没有独立面部骨或 morph，当前资产无法提供眨眼、嘴形和真实表情。
- 本候选只覆盖头脸，手指形状、手部颜色碎片和衣服的原始块状材质仍需继续制作。
- 原参考图的柔光会进入颜色层，肤色可能偏亮。已提供同条件 PBR 离线对照，实际工作室中的最终观感仍需实机检查。
- 无损三图候选由约 10.76 MB 增至 18.42 MB，首次资源读取量增加。

## 投影与校准

`projection-geometry.json` 已选择带 Armature modifier 的真实 24,332 顶点人物 mesh，排除了导入器产生的 Icosphere 骨骼显示辅助物。坐标为 Blender Z-up，正面为 -Y。真实 rest bounds 为 X 约 ±0.31543、Y 约 ±0.09863，Z 为 0.000646～0.998693。

脸部校准使用 `rest-face-calibration.png` 与两张网格辅助图。参考眼中心约为 `(494,141)`、`(546,141)`，现有 rest mesh 纹理眼中心约为 1100 方图中的 `(476,428)`、`(626,428)`。相机正对 -Y，目标 Z 为 0.91，正交尺度为 0.25。

X 投影围绕世界 X `0.0002273` 校准，参考图每像素对应约 `0.0006556` 模型单位。眼、鼻、嘴、下巴使用分段 Z 锚点，详细坐标见 `face-projection-report.json`。这份校准是人工视觉锚点，存在像素估计误差。

mask 由头脸椭圆区域、正面法线、BVH 正面第一可见表面、参考 alpha 及原贴图暖肤色选择相乘形成。正面法线在 0.3～0.75 平滑混合，前表面深度在 0.0005～0.0025 模型单位内渐退。鼻口下巴中央采用明确区域覆盖，以修复旧贴图中的灰粉碎片，同时保留眼前的深色发束。

共 1,154 个顶点具有非零有效 mask。颜色层烘焙为 4096²，normal 与 metallic/roughness 为 2048²。皮肤 normal 在有效 mask 内向切线空间中性法线混合 75%，粗糙度抬至至少 0.73，金属度向 0 混合。原图的其他区域作为烘焙输入保留，UV 重采样和保存仍会产生微小像素差异。

## 最终 GLB 复核

候选 SHA-256 为 `422bd0b03804b5aa82a716389456c2526ede8d8b8cff973468d932c8d7db0b4e`，大小 18,418,160 字节。`Fann-face-material-candidate.glb.json` 记录 345 条非图像 bufferView 逐字节保持，全部网格、蒙皮、节点和动画元数据一致。

从该 GLB 重新导入 Blender 得到下列结果。

| 项目 | 重新导入值 |
| --- | --- |
| 顶点 | 24,332 |
| 三角面 | 19,104 |
| 骨骼 | 53 |
| UV 层 | 1 |
| Idle | 5 秒 |
| Talk | 5 秒 |
| Walk | 1.333333 秒 |
| 颜色图 | 4096²，sRGB |
| normal、metallic/roughness | 各 2048²，Non-Color |

重新导入后的四个抽查视角与烘焙工程的同条件渲染逐像素比较，平均绝对差约为 0.000002～0.000008/255，最大差为 1/255。该结果支持材质导出往返一致，视觉还原度的判断仍以上述实际图像及限制为准。完整量化见 `reimport-verification.json` 与 `candidate-reimport-image-difference.json`。

## 颜色层压缩记录

`face-basecolor-q96.jpg` 保留 4096²，JPEG quality 96、4:4:4，大小 5,085,121 字节，较无损颜色图减少约 3.02 MB。全 atlas PSNR 为 47.659 dB，绝对误差 P95 为 2/255、P99 为 4/255。PNG 颜色图和烘焙工程仍可用。该全图指标不能代替脸部图像审阅。七视角重新导入使用无损 PNG 版 GLB，当前 compact 版另外完成一次正脸重新导入复核。

## 本机重建

在项目根目录执行以下命令。输入基准为 `asset-contract.md` 记录的 SHA，正式人物升级后应使用该基准的存档继续复现本候选。

```powershell
& 'C:\Program Files\Blender Foundation\Blender 5.1\blender.exe' --background --factory-startup --python '.\design\fann-material-refinement-20261111\calibrate_projection.py'
& 'C:\Program Files\Blender Foundation\Blender 5.1\blender.exe' --background --factory-startup --python '.\design\fann-material-refinement-20261111\build_face_material.py'
node '.\design\fann-material-refinement-20261111\material-glb.cjs' '.\design\releases\fann-material-20261111\fann-3d.glb' '.\design\fann-material-refinement-20261111\Fann-face-material-candidate.glb' '0=.\design\fann-material-refinement-20261111\face-normal.png' '1=.\design\fann-material-refinement-20261111\face-basecolor.png' '2=.\design\fann-material-refinement-20261111\face-metalrough.png'
& 'C:\Program Files\Blender Foundation\Blender 5.1\blender.exe' --background --factory-startup --python '.\design\fann-material-refinement-20261111\verify_face_material.py'
& 'C:\Program Files\Blender Foundation\Blender 5.1\blender.exe' --background --factory-startup --python '.\design\fann-material-refinement-20261111\verify_face_material.py' -- --compact
```
