# Mac 上解码 Fann 候选：实验稿

目标是复用现有 Pixal3D 生成的形体及纹理潜变量，在 Apple Silicon 上尝试导出 GLB；不需要重新生成。此脚本基于第三方开源 [pixal3d-mlx](https://github.com/lyonsno/pixal3d-mlx) 的解码、网格提取和纹理烘焙代码改写。它不是腾讯官方工具，也尚未在任何 Mac 上运行过；分辨率 1536 对 32 GB Mac 的内存需求未知，不能保证成功或外观一致。

本目录 `Fann-pixal3d-state.npz` 是这次云端生成的原始潜变量副本；原始文件保留在 Windows 试验目录。只读取其中的形体、纹理、坐标、分辨率。`export_saved_state.py --inspect-only` 可在安装了 NumPy 的 Python 上检查文件，无需网络或 MLX。

建议在单独试验目录安装 Python 3.11 或 3.12，使用以下指定版本的 Pixal3D MLX 源码：

```bash
git clone https://github.com/lyonsno/pixal3d-mlx.git
cd pixal3d-mlx
git checkout abc9a2e9f18568887dab7cba9814ea101bd0a430
python3 -m venv .venv
source .venv/bin/activate
python -m pip install mlx numpy huggingface-hub safetensors pillow trimesh scipy scikit-image tqdm fast-simplification xatlas opencv-python
```

在源码目录运行下面的命令时，把两条路径替换为本机的实际路径：

```bash
PYTHONPATH=. python /path/to/export_saved_state.py --state /path/to/Fann-pixal3d-state.npz --output /path/to/Fann-mac-experimental.glb --texture-size 1024 --target-faces 150000
```

执行时脚本只会按固定模型版本下载腾讯 Pixal3D-T 的形体与纹理解码器，两者各约 948 MB；不需要下载完整 24 GB 生成模型或 DINOv3。实际依赖、构建、下载访问和内存峰值都要在用户 Mac 上验证。脚本不覆盖已有输出。GLB 未必含骨架或动作；成功导出后必须检查形体、颜色、贴图、正反面和角色绑定。
