# Fann 局部表面修复实测记录

本目录保存独立几何实验、实际渲染和来源记录。当前交接采用温和减面、拆分拓扑与显式法线的本体，再附加独立额头修复曲面。工作室正式资源、本体 latent、神经解码缓存和纹理缓存均未由此分支改写。

## 当前交接

| 成果 | 相对本目录路径 | 实际规模 | SHA-256 |
| --- | --- | --- | --- |
| 本体 canonical surface | `raw-manifold-2m/explicit-normals/surface.npz` | 1,726,788 顶点，1,999,768 面 | `99025d76c6b728f88f7bd8f40cd6dd0065d56b75bdc49512b043b4cff7d11493` |
| 本体显式法线 GLB | `raw-manifold-2m/explicit-normals/Fann-raw-preserved-normals.glb` | 同上，65,441,136 字节 | `bb7586b815e9732ca7ed1f08ce834b0ec7038b553203b14e2d88584dc7901e85` |
| 额头 v2 canonical surface | `forehead-patch-v2/surface.npz` | 352 顶点，645 面 | `653ecc7444e8dac2cfef3a6d1edfae27bed451a315343de4c55e0d6a6c3a68d8` |
| 额头 v2 PBR GLB | `forehead-patch-v2/Fann-forehead-patch-PBR.glb` | 352 顶点，645 面，61,880 字节 | `241c70e9137a792cc002c70325e4d810fc1c88c53b5e7b846116d91cba3e3cc6` |
| 可见小孔 caps PBR | `small-hole-caps-v2/Fann-face-neck-small-hole-caps-PBR.glb` | 1,522 顶点，976 面，133,640 字节 | `81756e751a7dfb71dd7d3de9c373877d215092147788d131ed2acc6592d80f63` |
| 额头与可见小孔合并修复包 | `small-hole-caps-v2/Fann-small-repairs-v2-PBR.glb` | 1,874 顶点，1,621 面，195,368 字节 | `40c8ec86fa7e75c62da502aceeae23d1644e11726d3959794515f404f5452fb7` |

NPZ 顶点、法线保持原 decoder grid 坐标。GLB 对顶点和法线同时采用原 Pixal 导出的 `(-x,y,-z)` 旋转。查看用的 yaw π 只存在于 review 场景。本体 `source_vertex_ids` 与 canonical 顶点顺序一一对应。额头新顶点的源 ID 为 -1。拆分后同位置的顶点仍各自保留，材质与后续绑定应继续使用这套索引。

本体 NPZ 含 `vertices`、`faces`、`normals` 和 `source_vertex_ids`。本体全部法线有限且单位化，1280 个角度加权后抵消的法线采用最大相邻非零三角面的法线恢复。零法线数量为 0。当前三角拓扑还有 9864 条两面绕向冲突边，非流形边为 0。

## 几何分支实际经过

### 先前严重简化缓存

`design/fann-pixal3d-cpu/output/texture/prepared-mesh.npz` 来自直接 fast_simplification 0.2.0 的 250k 请求，实际留有 922,038 面。其清理结果保留 230,324 个点。后续 Poisson 使用过这批已经显著减面的点。

### Poisson depth 9

`depth-9/` 使用独立 PCA 法线、切平面一致定向和 Open3D screened Poisson。保存了 untrimmed、bbox-cropped、density-trimmed 三种中间结果。主结果保留 bbox 内低密度面，最终 QEM 后为 124,648 顶点、249,792 面。

首次最终导出在已经完成 Poisson 后遇到缺少 NetworkX 的失败。安装隔离依赖后复用了 `before-qem.npz` 完成导出，未重跑 Poisson。`report.json` 记录了首次未保存 QEM 与恢复 QEM 的实际次数。

实际正面、脸部与左右手渲染表明，额头和躯干连续性有所增加，头后出现大面积外推幕帘，脚边出现外推壳，左手呈手套状，鼻口塌陷。密度裁切仅削减部分外推。该分支未进入交接候选。Depth 10 未运行。

### 回到原始解码几何

输入为 `design/fann-pixal3d-cpu/output/Fann-Pixal3D-CPU-geometry.glb`。实际规模为 2,968,158 顶点、7,017,936 面。原始重复面和退化面均为 0，非流形边 1,007,564，两面绕向冲突边 1,150,795。

`raw-preserve-2m/` 直接从该原始几何进行 agg 3、preserve_border true 的温和 2M 请求，再清理新增重复面，实际为 735,624 顶点、1,970,026 面。实际渲染保留了鼻口轮廓与双手五指，分面明显，额头仍有缺片。

### CuMesh 同义拆分修复

`raw-manifold-2m/` 采用 face corner 为节点，仅沿恰好两面共享的边连接对应端点，连通组件生成新顶点。该步骤保留全部 7,017,936 面，顶点变为 5,832,864，位置保持。`split-only/` 保存该结果。

小组件清理采用归一化表面积阈值 `1e-5`，保留 3,437,776 顶点、5,421,562 面。`before-qem/` 保存该结果。随后 agg 3、preserve_border true 的 QEM 请求 2M，再进行拆分和面绕向定向，最终为 1,726,788 顶点、1,999,768 面。

首次保存 before-qem GLB 时遇到 Trimesh 默认 face-color 缓存形状错误，退出前已保存 NPZ。导出器改为构造独立几何视图后，从 NPZ 续行，未重做拆分，之前也未执行 QEM。恢复详情记录在 `raw-manifold-2m/report.json`。

显式角度加权法线随后单独生成，顶点位置、面序与顶点 ID 保持。实际 smooth clay 中鼻口、颊部和双手形态保留，脸部分面观感明显减少。头发与衣物仍有源几何碎片和噪点。

## 额头局部修复

`raw-manifold-2m/boundary-analysis/` 保存边界与正投影证据。全模型边界由 34,184 个回路组成，其中多个回路沿拆分缝贯穿头部，最大额头相交回路周长 176.18，因此没有将这些回路全部封口。

局部对 73,705 个三角进行正投影，decoder `(x,y)` 为 `(0,.375)`、`(0,.38)`、`(0,.385)`、`(.01,.375)`、`(.01,.38)`、`(.01,.385)`、`(.01,.39)` 时，未命中 `z>.025` 的前表面。右侧相邻皮肤仍有连续表面。该证据确认局部缺外壳。

`forehead-patch-v1/` 使用 1600 个附近真实皮肤点拟合凸二次曲面，328 顶点、601 面。实际 combined clay 主洞已填，下缘留有黑透缝。

`forehead-patch-v2/` 保留上部拟合，再用 786 个眉弓附近皮肤点拟合下部过渡。两者通过 y=.3655 到 .375 的 smoothstep 连续混合。手工边界延到发束下，decoder 范围为 x `[-.028,.028]`、y `[.3655,.403]`、z 约 `[.04408,.08396]`。上部控制点 RMSE 为 .001169，下部为 .002256。曲面解析法线保存在 NPZ 与 GLB。

实际 combined front、face、face-threequarter 已渲染并查看。v2 消除了大洞与 v1 下缘透缝，眉弓交界仍有较明显凹感或暗带。当前停在 v2，等待与真实本体 PBR 组合后观察。

## 额头独立 PBR

`forehead-patch-v2/material-report.json` 记录材质来源。局部 1412 个真实控制样本从保留的 decoded texture voxel 获取 RGB、metallic、roughness、alpha，再进行 XY 空间 8 近邻反距离平方插值与 1.25 像素高斯平滑。256 贴图有 8 像素外延。源样本、源本体顶点 ID、源 voxel ID、距离和六通道属性保存在 `material-source-samples.npz`。

`skin-base-color.png` 与 `skin-metallic-roughness.png` 均嵌入独立 PBR GLB。导出实测 POSITION、NORMAL、TEXCOORD_0 均为 352，三角为 645，材质为 1，图片为 2。局部材质延续本体 OPAQUE 导出约定。此局部材质经过文件与来源检查，最终同场景真实 PBR 色差与接缝需要主任务合并复核。

## 实际图片

- `raw-manifold-2m/explicit-normals/review/face.png`
- `raw-manifold-2m/explicit-normals/review/front.png`
- `raw-manifold-2m/explicit-normals/review/left-hand.png`
- `raw-manifold-2m/explicit-normals/review/right-hand.png`
- `forehead-patch-v2/combined-review/face.png`
- `forehead-patch-v2/combined-review/face-threequarter.png`
- `forehead-patch-v2/combined-review/front.png`
- `small-hole-caps-v2/combined-review/face.png`
- `small-hole-caps-v2/combined-review/face-threequarter.png`
- `small-hole-caps-v2/face-clay-comparison.png`

## 小型实际孔洞修复

该阶段继续使用原 canonical topology。UV 拆分网格和已绑定模型均未参与边界提取，也未改写。

34,184 条闭合回路中，周长不超过 .03 且 bbox 最大边不超过 .012 的有 29,948 条。三边回路为 0，四边回路有 8,266 条，其余较长回路 21,682 条。脸颈 ROI 为 decoder x `[-.052,.052]`、y `[.22,.376]`、z `[.025,.105]`，包含 486 条四边回路和 1,144 条较长局部回路。

`small-hole-caps-v1/` 首先仅尝试四边局部回路，排除了已有几何三角形和内点已被覆盖的候选，保留 319 回路、1,276 顶点、638 面。实际同镜头 clay 改善有限，前脸仅 44 个像素的平均 RGB 强度变化超过 8，颈部无该程度的像素变化。该版未生成材质。

`small-hole-caps-v2/` 同时处理最多 128 边、周长和 bbox 受限的局部回路。较长回路通过最大 .00075 的平面偏差检查、有效简单 XY 多边形检查和 earcut 三角化。候选三角先排除已存在的几何三角与过小面积，再进行四个内点的 closest-surface 检查。最后从 +Z 相机对这些内点发射射线，要求至少三个点确实位于原本体最前表面之前。经过 closest-surface 的 2526 个候选三角中，1550 个在前表面遮挡检查被排除，最终保留 273 回路、1,522 顶点、976 面。

真实同镜头 clay 已查看。v2 中两颊、鼻边、下唇和下巴原有孤立黑坑大多消失，眼眶、发丝、衣领仍有源碎面或较长切缝。该阶段停在 v2。源本体的位置、顶点索引、三角面和既有绑定保持原状态。

caps 每个回路使用独立 30 像素 tile，512 atlas，3 像素外延。真实边界位置的四个最近 decoded voxel 六通道属性先做 XYZ 反距离平方插值，再于 tile 内做边界四近邻 XY 插值与 .55 像素平滑。源 voxel 距离中位数 .000209，最大 .000551。UV、source base vertex IDs 和每面源回路 ID 保存在 `small-hole-caps-v2/textured-surface.npz`，材质源属性与 voxel IDs 保存在 `material-source-samples.npz`。

最终小修复合并 GLB 含两个 mesh、两个材质和四张嵌入图像，组成是 caps 1,522 顶点/976 面与额头 v2 352 顶点/645 面。两组 POSITION、NORMAL、UV 数量均与几何一致。PBR 图片来源及文件结构已检查，最终与已绑定本体合并后的真实 PBR 外观仍由主任务复核。

## 连续前脸高度表面单轮试验

`continuous-front-face-v1/` 是一轮有边界的独立替代试验，实际灰模检查后未选用。试验使用原始 7M 高密 raw 几何的 +Z 射线深度，128×192 规则采样，手工前脸 outline 保存于 `report.json`。输出 19,127 顶点、37,638 面，显式法线，鼻唇和面颊由真实高密曲面深度形成。原本体、神经缓存、UV atlas、材质和绑定均保持原状态。

outline 内有 19,127 个采样点，初始 raw 前表面有效点为 14,663，缺失为 4,464。根据真实邻近 texture voxel 属性排除前额与两侧的发束或非皮肤遮挡点 5,295 个，保留 9,368 个 raw 深度样本。139 个非鼻唇保护区深度离群点采用 3×3 中值替换。9,759 个 outline 单元使用局部线性或最近邻补深度，其中 5,001 个前额缺失/发束单元采用既有额头真实皮肤二次拟合。

两眼分别以 x=-.014 和 .022、y=.359 为中心，使用附近真实皮肤环带拟合基准面，将异常深陷向基准面后 .002 的目标过渡，最大抬升约 .00569 和 .00600。重建表面核心增加 .0003083 的 +Z 间隙，向 outline 边缘 .004 范围渐退。眼窗过渡与原广义鼻唇保护范围有重叠，该范围内有效 raw 样本的最大形体变化在统一间隙前达到 .001837，记录保留于报告。

实际与原 body 合并的正面、四分之三脸图已渲染并查看。中央鼻唇/脸颊的细碎裂纹大部分被连续表面覆盖，额头和两侧却出现明显阶梯及板状外突，眼部仍有强圆形凹感和旧眼片穿出。局部额头拟合向过宽边界外推，与发束遮挡的前most 深度混合，形成过大的相邻深度跳变。这一轮未达到可并入成品的干净人形外观要求，未继续 v2，也未制作材质。

数据与实际图片位于 `continuous-front-face-v1/depth-evidence.npz`、`report.json`、`combined-review/face.png` 和 `combined-review/face-threequarter.png`。独立 GLB 为 `Fann-continuous-front-face.glb`，911,772 字节，SHA-256 为 `44cf26f5a249a1c3a58e274693e1f2f57670714da03c6725e7b3fe04f335da16`。

## 源码来源

- [CuMesh 拆分非流形边与面定向源码](https://github.com/JeffreyXiang/CuMesh/blob/main/src/clean_up.cu)
- [CuMesh 恰好两面边邻接源码](https://github.com/JeffreyXiang/CuMesh/blob/main/src/connectivity.cu)
- [TRELLIS.2 标准导出后处理](https://github.com/microsoft/TRELLIS.2/blob/main/o-voxel/o_voxel/postprocess.py)
- [TRELLIS.2 flexible dual grid 提面源码](https://github.com/microsoft/TRELLIS.2/blob/main/o-voxel/o_voxel/convert/flexible_dual_grid.py)

官方 flexible dual grid 的正向 neighbor offsets、split 权重与社区实现一致，相关猜想已经独立核对排除。此分支未产生新的神经生成或云端生成。
