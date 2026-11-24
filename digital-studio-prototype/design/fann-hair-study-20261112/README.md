# Fann 额前发型组合试验

以 `../fann-clean-face-study-20261112/Fann-clean-face-trial.blend` 为独立底稿，从 MakeHuman 官方 CC0 `bob01` 已拟合候选中取上部前发，与现有马尾组合；代码为 `combine-front.py`，可编辑结果为 `Fann-hair-combination-trial.blend`。原完整 `bob01` 会挡住一只眼睛，所以试验截取了上部前方网格，保留 1555 个顶点并绑定头部骨骼。

`review/face.png` 和 `review/idle-threequarter.png` 是实际渲染结果。虽然眼睛没有被完全遮住，前发被截成明显的平直硬边，头部轮廓像帽子，素材颜色也与原马尾不一致；该结果与参考图差距更大，不采用，不接入工作室。该试验没有验证头发在动态姿势下的穿插、导出或浏览器性能。

后续不能把当前截取方式当成完成的发型；需要形状与材质协调、发梢边缘自然并能露出双眼的完整前发资产，或进行专业的发束重建，再和马尾一起匹配。
