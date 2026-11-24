# Fann 本地清洁人体基础

本目录使用 MakeHuman Community 的 MPFB 2.0.18 和官方 CC0 资产，在 Blender 5.1.2 中生成可编辑人物基础。人物采用年轻成年女性、亚洲宏观目标。现阶段交付清洁身体、真实褐色眼球、肤质、眉毛、睫毛和马尾，制服及最终发型由独立分支合入。

## 可编辑源文件

- `clean-base-v1/Fann-clean-base.blend` 保存原始身体、52 骨 MakeHuman Mixamo 原生骨架及真实眼球，作为服装制作的一致坐标源。
- `clean-pbr-v1/Fann-clean-pbr.blend` 增加官方 young_asian_female 皮肤纹理、ponytail01、eyebrow004 和 eyelashes02。纹理已打包进 blend。
- `clean-pbr-v2/Fann-clean-pbr-v2.blend` 增加温和的头部形态键，眼睛与眼裂略放大、鼻翼略收、颏部略柔和、唇部轻闭和嘴角略抬。

身体对象为 `Fann_Clean_Body`，保留 MakeHuman 原始 19158 顶点、UV、顶点组、宏观形态键和 `mpfb_source_vertex_id` 原始索引属性。Helper 几何保留用于服装构造，并由 mask 隐藏。渲染前细分的可见身体为 13380 顶点、13378 多边形。

眼、眉、睫、头发对象依次为 `Fann_Clean_Eyes`、`Fann_Clean_Eyebrows`、`Fann_Clean_Eyelashes`、`Fann_Clean_Hair`。骨架对象为 `Fann_Clean_Mixamo_Rig`，使用原生 `mixamorig:*` 骨骼名。

v1 增加资产前后，身体和全部形态键坐标的 SHA256 一致，值记录于 `clean-pbr-v1/generation-report.json`。v2 在 1.308862m 以下的 13790 个原始顶点坐标完全一致，保持制服分支使用的躯干、四肢及手指坐标。合并后的最大头部位移为 1.670mm，所有数值和形态键权重记录于 `clean-pbr-v2/generation-report.json`。

## 资产来源和许可

MPFB 代码采用 GPL-3.0-or-later。其官方资产采用 CC0-1.0，包括基础网格、宏观及局部形态目标、骨架、眼球及本次使用的系统资产。项目的 `LICENSE.md` 明确允许生成作品自由使用。

- MPFB 官方仓库与许可包含在 `LICENSE.md`、`LICENSE.ASSETS.md`、`LICENSE.CODE.md`。插件 ZIP 的 SHA256 已与官方扩展页面公布值匹配。[MPFB 仓库](https://github.com/makehumancommunity/mpfb2) [官方 Blender 扩展](https://extensions.blender.org/add-ons/mpfb/)
- 皮肤、马尾、眉、睫和白鞋来自官方 system assets CC0 包。下载清单及原 ZIP CRC 核对结果位于 `select-assets/hair-skin-download.json` 和 `select-assets/brows-lashes-white-shoes-download.json`。每个资产文件保留原始 CC0 声明。[官方资产包页面](https://static.makehumancommunity.org/assets/assetpacks/makehuman_system_assets.html)
- 高精度眼球及褐眼材质来自官方 MakeHuman 数据目录，原文件保留 CC0 声明。[官方眼球源目录](https://github.com/makehumancommunity/makehuman/tree/master/makehuman/data/eyes)

当前马尾仍为官方低束马尾，正在独立发型分支上调整为参考图中的高马尾和侧分前发。皮肤使用官方扫描风格 diffuse，尚有参考图中更精致、偏风格化面部的外观差距。身体可用于后续拟合，最终穿衣角色与动作需要合并后再复核。

## 复现顺序

从项目根目录运行 Blender 后台脚本，先生成 clean base，再附加官方纹理及拟合资产，最后执行面部细化。

```powershell
$env:BLENDER_USER_CONFIG = Join-Path (Get-Location) 'design/fann-clean-base-research/blender-config'
$env:BLENDER_USER_EXTENSIONS = Join-Path (Get-Location) 'design/fann-clean-base-research/blender-extensions'
& 'C:\Program Files\Blender Foundation\Blender 5.1\blender.exe' --background --factory-startup --python 'design/fann-clean-base-research/generate_clean_base.py'
& 'C:\Program Files\Blender Foundation\Blender 5.1\blender.exe' --background --factory-startup --python 'design/fann-clean-base-research/add_clean_pbr.py'
& 'C:\Program Files\Blender Foundation\Blender 5.1\blender.exe' --background --factory-startup --python 'design/fann-clean-base-research/refine_clean_face.py'
```

独立配置目录仅用于本项目后台 Blender，会话中临时注册本地扩展。`load_mpfb()` 会在启用前将 MPFB 用户数据位置设为本目录 `mpfb-user-data`。

`refine_clean_face.py -- --inspect-only` 只输出官方 target 的实际位移与影响范围。`TargetService.load_target()` 加载原生局部形态目标，所有低于头部边界的增量归零。`ClothesService.fit_clothes_to_human()` 使用原 MHCLO 对眼球、眉毛、睫毛和头发重新拟合。

## 渲染复核

`render_clean_base.py` 默认渲染原 clay 身体的头部及双手。可使用 `--source`、`--output` 和 `--keep-materials` 复核 PBR 分支。三个分支的 `review` 文件夹保存正脸、四分之三角度及双手图片，采用一致正交镜头和柔光设置。全身预览待制服完成后生成。

```powershell
& 'C:\Program Files\Blender Foundation\Blender 5.1\blender.exe' --background --factory-startup --python 'design/fann-clean-base-research/render_clean_base.py' -- --source 'design/fann-clean-base-research/clean-pbr-v2/Fann-clean-pbr-v2.blend' --output 'design/fann-clean-base-research/clean-pbr-v2/review' --keep-materials
```

最终导出 GLB 时，应排除 helper、review 相机和灯光，合入制服并复核手、关节、发型、眼睑和贴图透明度。原始 blend 保留用于继续编辑。
