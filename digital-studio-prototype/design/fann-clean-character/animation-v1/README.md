# Fann 原生 52 骨动作库

本目录将本机保留的 Fann 三组动作适配到 MPFB 的原生 52 骨骨架。动作源为 `design/fann-pixal3d-rig/source/Fann-existing-rig.glb`，目标身体为 `design/fann-clean-base-research/clean-pbr-v2/Fann-clean-pbr-v2.blend`。

`Fann-native-actions-rig-only.blend` 包含 `Fann_Clean_Mixamo_Rig` 及三组 Action，可将动作追加到同名原生骨架。

| Action | 帧区间 | 帧率 | 时长 |
| --- | --- | --- | --- |
| Fann_Tech_Idle | 0–120 | 24 fps | 5 秒 |
| Fann_Tech_Walk_InPlace | 0–32 | 24 fps | 1.333333 秒 |
| Fann_Talk | 0–120 | 24 fps | 5 秒 |

动作库通过 Blender library 写出，合并时需显式设置场景帧率。只追加 Action 时，也需设置所有 pose bone 的四元数旋转模式。

```python
scene.render.fps = 24
rig.data.pose_position = 'POSE'
for bone in rig.pose.bones:
    bone.rotation_mode = 'QUATERNION'
    bone.location = (0, 0, 0)
    bone.scale = (1, 1, 1)
rig.animation_data_create()
rig.animation_data.action = action
rig.animation_data.action_slot = action.slots[0]
scene.frame_set(0)
```

世界空间旋转变化先对照源骨架 rest basis，再转换到目标骨架的 rest basis 和父子关系。目标骨骼长度、rest 矩阵、身体坐标、形态键和原生手指权重均保留。髋部平移按两骨架髋部高度比例缩放。

Walk 上肢采用 Idle 的自然下垂基线，再叠加旧 Walk 围绕周期四元数均值的变化。腿部保留源动作的关节运动和周期。

脚底修正基于最终制服分支的官方 Sneakers 实际变形网格逐帧测量，只增加髋部世界 Z 位移。修正采用周期三点平滑，并保持帧首尾一致。所有动作统一以鞋底接近 0 为基准。该修正处理垂直落地，水平脚锁及浏览器位移配合需要在最终角色合并后继续测量。

`retarget_native.py -- --render` 可重新生成动作库，验证全周期有限几何，并从最终制服和白鞋生成姿态图片。`verify_library.py` 在新载入的目标身体上重新追加动作，核对时长、三种动作的实际变化及全周期鞋底位置。报告保存在 `animation-report.json` 和 `library-verification.json`。

`review` 中保存实际穿衣 Idle、Walk、Talk 及两个相反步态相位图。发型仍为 PBR v2 的临时低马尾，最终角色由独立发型分支合并。
