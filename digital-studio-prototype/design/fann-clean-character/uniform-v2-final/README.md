# Fann 连续制服与官方白鞋交接

`wearable-combined.blend` 已合入 clean-pbr-v2 的身体、真实肤质、眼球、眉睫，以及连续制服与官方 shoes05。原生 `Fann_Clean_Mixamo_Rig` 为 52 骨骼。头发由资产分支另接。

文件 SHA256 为 `37b6f78678b2710189ba9174cfe27b11a4724b18fd25704df52ad00af271502e`，11,058,022 字节。

四视结果为 `uniform-front.png`、`uniform-threequarter.png`、`uniform-side.png`、`uniform-back.png`，已实际渲染与查看。

`Fann-clean-uniform-clay.blend` 是独立服装来源，SHA256 为 `2fa8b8ff103c54e8a3d8525e4e7135fdae7aaec7a278752c72fbe60e6e8a6f1b`。只追加其中 `Fann_Uniform_*` 对象即可转移制服。每个衣物的 parent 与 Armature modifier 都需链接最终 native rig。全部衣物使用对应 native 骨名，权重和实测范围约为 0.999999935～1.000000066。

服装采用评估后的 MPFB `helper-tights` 连续 cage，保留其真实 source IDs 与原生权重。上衣和裤子分别裁出，裁裤产生的低位 wrist 孤岛已移除。立领、卷袖、裤口和腰带均有独立厚度/收边。身体脸、手和皮肤继续采用 clean-pbr-v2 来源。

主色采用 sRGB `#1d253d`、`#ded4bf`、`#bc8c48` 转成线性着色值。上下衣分别具有 packed 1024 base-color、metallic-roughness 与 emission atlas。白胸、肩片、金边、外腿条带与青色装饰通过连续 UV 图案生成。最终照明和色调映射会影响屏幕观感。

官方白运动鞋通过 MPFB `HumanService.add_mhclo_asset` 对当前宏形体实际拟合，1,594 顶点、1,532 多边形。来源与引用路径记录在 `wearable-combined.merge.json`。

可复用入口位于上一层 `build_uniform.py`、`merge_uniform.py` 和 `inspect_native_regions.py`。三者均通过语法检查，前两者已在实际 Blender 5.1.2 中完成生成与合并。

```powershell
& "C:/Program Files/Blender Foundation/Blender 5.1/blender.exe" --background --factory-startup --python "design/fann-clean-character/merge_uniform.py" -- --base "design/fann-clean-base-research/clean-pbr-v2/Fann-clean-pbr-v2.blend" --uniform "design/fann-clean-character/uniform-v2-final/Fann-clean-uniform-clay.blend" --shoes "design/fann-clean-base-research/select-assets/clothes/shoes05/shoes05.mhclo" --omit-hair --output "YOUR-INDEPENDENT-OUTPUT/wearable-combined.blend" --render
```

原生 rest 与 source body 保持同一套空间定义，可将 animation-v1 的 actions 追加至同名 native rig。最终集成仍需检查走动、转身和交流时的领肩、袖口、腰部、裆部及鞋面，并按实际新 GLB 测量步态。最终 GLB 的 physical body/helper 清理与浏览器加载由主线程接续。

本轮实际图中仍能看到少量 1024 atlas 的细边像素感和袖口小波浪。制服已停在这轮造型结果，供发型与动作集成。
