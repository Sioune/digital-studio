# Fann 局部材质派生候选

- 输入模型为本机 `dist/fann-3d.glb`，SHA-256 `e6fb0a5e23cc359f9a66eeb8d7632f7c8886ca3b2af84622521e3bbfb3690101`。
- 接入后原输入已存档在 `design/releases/fann-material-20261111/fann-3d.glb`，相同 SHA。重建脚本从这份稳定基准读取。
- 输入参考为本机 `design/fann-reference-prep/Fann-reference-alpha-clean.png`，1024 × 1536，SHA-256 `660276cfe2b567b0b355dd92a5a3455dae9736f30fc1b13d8904264e4aa66538`。
- 本候选从既有 Fann 参考图局部投影到同一模型原 UV。正面脸部使用人工校准的五官锚点，按正面可见性、朝向、区域及参考 alpha 混合。
- 本地 Blender/Cycles CPU 烘焙只写当前目录，保留既有网格、蒙皮骨骼和三动作。先限定头脸区域，原有其他部位保持输入图层。
- 未使用外部资产、账号、上传、付费生成或远程服务。原始 Tripo 资产的使用条款继续适用。
- 正式接入前需要导出后重新导入，比较正面、斜面、侧面、背面、脸部及动作。候选改善与瑕疵均应如实记录。
