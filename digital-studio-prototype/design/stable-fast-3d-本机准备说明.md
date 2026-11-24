# Stable Fast 3D 本机 CPU 路线：准备状态

- 官方源码位于 `stable-fast-3d-source`，版本为 `ff21fc491b4dc5314bf6734c7c0dabd86b5f5bb2`。
- 独立 Python 3.12 虚拟环境位于 `stable-fast-3d-env`。已从 PyTorch 官方 CPU 索引安装 PyTorch 2.4.1+cpu、torchvision 0.19.1+cpu，并按项目要求安装 NumPy 1.26.4、setuptools 69.5.1；未安装其余模型依赖和模型权重。
- 已在 CPU 上实际运行 2×2 矩阵乘法，结果正确；`pip check` 无依赖冲突。此检查只证明上述基础包可运行，不证明模型可运行。
- 2026-11-09 检查：本机约 32 GiB 内存，C 盘约 746 GiB 可用；未检测到 Visual Studio 2022 构建工具及可执行的 C/C++ 编译器。
- 官方项目将 Windows 支持标为实验性并要求 Visual Studio。项目的纹理烘焙和 UV 展开扩展含需编译的 C++ 源码，实际兼容性尚未验证。
- `winget` 能查询微软 VS 2022 Build Tools，但其清单指向专有软件许可；本次未安装或代表用户接受许可。CMake 即使单独安装也不能代替 Windows C++ 构建工具。
- 官方模型权重为受控资源，需要 Hugging Face 登录、申请访问并按页面要求接受许可。本次未访问权重、未接受许可，也未上传 Fann 参考图。
- 本准备不代表已可运行；CPU 耗时、生成的人物面部和手部质量、骨骼绑定均未实测。
