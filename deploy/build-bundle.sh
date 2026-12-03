#!/usr/bin/env bash
# 组装部署包：dist/digital-studio-deploy-<时间戳>.tar.gz（Windows Git Bash / macOS 通用）
# 在开发机仓库根执行：deploy/build-bundle.sh；末行打印包路径（deploy/release.sh 依赖该约定）。
# 产物结构（scp 到服务器 ~/digital-studio 解包，deploy/release.sh 一键链路自动完成）：
#   <源码与部署物>  git archive HEAD 导出，只含白名单路径（见 INCLUDE）：deploy/ 全部部署物
#                  ＋ deploy/app.Dockerfile 运行所需的服务端模块与 dist/ 前端静态资源。
#                  镜像在服务器侧构建，开发机零构建依赖。
#   REVISION        打包时的 git HEAD revision
#
# 白名单导出排除了约 79MB 的 design/ 设计稿、tests/、handoff/ 与 Windows 启动器；
# 白名单与仓库根 .dockerignore 一致（deploy/validate.sh 校验），本地排练与服务器构建用的是同一份内容。
# 打包内容＝已提交内容（HEAD），工作区脏则拒绝打包；确认带脏打包：ALLOW_DIRTY=1。
set -euo pipefail
cd "$(dirname "$0")/.."

# 进包的路径。构建输入部分必须与 .dockerignore 的放行清单一致
INCLUDE=(
  deploy
  digital-studio-prototype/package.json
  digital-studio-prototype/studio-server.cjs
  digital-studio-prototype/studio-container.cjs
  digital-studio-prototype/studio-errors.cjs
  digital-studio-prototype/studio-json-transport.cjs
  digital-studio-prototype/studio-source.cjs
  digital-studio-prototype/studio-tts.cjs
  digital-studio-prototype/volc-voice.cjs
  digital-studio-prototype/studio-voice-context.cjs
  digital-studio-prototype/studio-voice-tools.cjs
  digital-studio-prototype/studio-ws.cjs
  digital-studio-prototype/volc-tts-config.cjs
  digital-studio-prototype/volc_say.py
  digital-studio-prototype/volc_duplex.py
  digital-studio-prototype/studio-media.cjs
  digital-studio-prototype/studio-current-reader.cjs
  digital-studio-prototype/replit-read.cjs
  digital-studio-prototype/pipeline-reader.cjs
  digital-studio-prototype/production-facts.cjs
  digital-studio-prototype/sampling-reader.cjs
  digital-studio-prototype/sample-series.cjs
  digital-studio-prototype/topic-thumbnail.cjs
  digital-studio-prototype/cover-cache.cjs
  digital-studio-prototype/cover-disk-cache.cjs
  digital-studio-prototype/cover-thumbnail.py
  digital-studio-prototype/dispatch-read.cjs
  digital-studio-prototype/byok-local-store.cjs
  digital-studio-prototype/assistant-byok-config.cjs
  digital-studio-prototype/assistant-list-context.cjs
  digital-studio-prototype/assistant-request-lifecycle.cjs
  digital-studio-prototype/assistant-source-statistics.cjs
  digital-studio-prototype/assistant-topic-pages.cjs
  digital-studio-prototype/assistant-work-pages.cjs
  digital-studio-prototype/studio-assistant-byok.cjs
  digital-studio-prototype/studio-assistant-service.cjs
  digital-studio-prototype/dist
)

if [ -n "$(git status --porcelain)" ]; then
  if [ "${ALLOW_DIRTY:-0}" = "1" ]; then
    echo "⚠ 警告：工作区有未提交改动——源码树仍按 HEAD 打包，包内容与工作区不一致，请确认是有意的" >&2
  else
    echo "错误：工作区有未提交改动（如下）。先提交再打包；确认带脏打包用：ALLOW_DIRTY=1 deploy/build-bundle.sh" >&2
    git status --porcelain >&2
    exit 1
  fi
fi

STAMP=$(date +%Y%m%d-%H%M)
TOP="digital-studio-deploy-${STAMP}"
OUT="dist/${TOP}"

echo "== 1/3 导出源码树（git archive HEAD，恒 LF，白名单路径） =="
rm -rf "${OUT}"
mkdir -p "${OUT}"
git -c core.autocrlf=false -c core.eol=lf archive HEAD "${INCLUDE[@]}" | tar -x -C "${OUT}"

echo "== 2/3 秘密值与无关文件排除断言（不得进入部署包） =="
leak=$(find "${OUT}" \( -name '*.pem' -o -name '*.key' -o -name '*.crt' -o -name '*.csr' \
  -o -name '*.dpapi' -o -name 'fann-byok.json' -o -path '*/certs/*' \
  -o \( -name '.env*' ! -name '.env.example' \) \) -print)
[ -z "$leak" ] || { echo "错误：部署包内发现秘密值或证书文件，打包中止：" >&2; echo "$leak" >&2; exit 1; }
echo "   ✓ 无证书/私钥/.env*/*.dpapi/fann-byok.json"

echo "== 3/3 记录 revision 并打包 =="
git rev-parse HEAD > "${OUT}/REVISION"
tar -C dist -czf "${OUT}.tar.gz" "${TOP}"
rm -rf "${OUT}"
du -sh "${OUT}.tar.gz"
echo "完成，包路径："
echo "${OUT}.tar.gz"
