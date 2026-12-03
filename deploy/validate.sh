#!/usr/bin/env bash
# 部署物静态契约检查——只读仓库文件，不构建镜像、不起容器、不连服务器。
# 改任何部署物后跑它回归（PowerShell 里：bash deploy/validate.sh）。
set -u

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

fail=0
ok() { printf 'PASS  %s\n' "$1"; }
bad() { printf 'FAIL  %s\n' "$1"; fail=1; }
check() {
  local name="$1" file="$2" pattern="$3" invert="${4:-}"
  if [ ! -f "$file" ]; then
    bad "$name（缺文件 $file）"
    return
  fi
  if grep -Eq -- "$pattern" "$file" 2>/dev/null; then
    [ -n "$invert" ] && bad "$name" || ok "$name"
  else
    [ -n "$invert" ] && ok "$name" || bad "$name"
  fi
}
check_sh() {
  local name="$1" file="$2"
  if [ ! -f "$file" ]; then
    bad "$name（缺文件 $file）"
    return
  fi
  if bash -n "$file" 2>/dev/null; then
    ok "$name"
  else
    bad "$name（bash -n 语法错误）"
  fi
}
check_lf() {
  local name="$1" file="$2"
  if [ ! -f "$file" ]; then
    bad "$name（缺文件 $file）"
  elif file "$file" | grep -q 'CRLF'; then
    bad "$name（$file 含 CRLF）"
  else
    ok "$name"
  fi
}

APP='deploy/app.compose.yml'
DOCKERFILE='deploy/app.Dockerfile'
CONF='deploy/nginx/digital-studio.conf'
ENVX='deploy/env.app.example'
BUNDLE_SH='deploy/build-bundle.sh'
REL='deploy/release.sh'
OPS='deploy/server.sh'
SMOKE='deploy/smoke-remote.sh'
LOCAL='deploy/local.sh'

echo '== A. 镜像与生产编排 =='
check 'Dockerfile 使用 node:22 基础镜像（alpine 或 bookworm-slim；Piper 语音需要 glibc）' "$DOCKERFILE" '^FROM node:22-(alpine|bookworm-slim)'
check 'Dockerfile 固化 NODE_ENV=production' "$DOCKERFILE" 'NODE_ENV=production'
check 'Dockerfile 监听 0.0.0.0 与 18810 端口' "$DOCKERFILE" 'STUDIO_PORT=18810'
check 'Dockerfile 以非 root 用户运行' "$DOCKERFILE" '^USER node$'
check 'Dockerfile 启动容器入口 studio-container.cjs' "$DOCKERFILE" '^CMD \["node", "studio-container\.cjs"\]$'
check 'compose 显式项目名（防同目录多 compose 撞默认项目名）' "$APP" '^name: digital-studio$'
check 'compose 显式镜像名（防构建产物同名互相覆盖）' "$APP" '^[[:space:]]+image: digital-studio:'
check 'compose 容器名 digital-studio（即 nginx 配置里的上游名）' "$APP" '^[[:space:]]+container_name: digital-studio$'
check 'compose 仅接入 external webnet' "$APP" '^[[:space:]]+external: true$'
check 'compose 不映射宿主端口（对外只经共享 nginx）' "$APP" '^[[:space:]]+ports:' invert=1
check 'compose 经 env_file 注入环境值（../.env.production）' "$APP" '^[[:space:]]+- \.\./\.env\.production$'
check 'compose 挂载持久化数据卷 /data' "$APP" '^[[:space:]]+- studio_data:/data$'
check 'compose 配有健康检查 /api/health' "$APP" 'http://127\.0\.0\.1:18810/api/health'

echo '== B. 构建上下文与打包清单一致 =='
check '.dockerignore 是白名单（先整体忽略）' .dockerignore '^\*$'
check '.dockerignore 不放行 node_modules（本机是 Windows 二进制，不能进 Linux 镜像）' .dockerignore '^!.*node_modules' invert=1
check '.dockerignore 不放行 .env' .dockerignore '^!\.env' invert=1
check '.dockerignore 不放行 design 设计稿目录' .dockerignore '^!digital-studio-prototype/design' invert=1
include_block=$(sed -n '/^INCLUDE=(/,/^)/p' "$BUNDLE_SH")
n_total=0; n_ok=0
for p in $(printf '%s\n' "$include_block" | grep -oE '^  [a-zA-Z0-9._/-]+$' | tr -d ' ' | grep -vx deploy); do
  n_total=$((n_total + 1))
  if grep -qx -- "!$p" .dockerignore; then n_ok=$((n_ok + 1)); else bad ".dockerignore 未放行打包清单里的构建输入 $p"; fi
done
if [ "$n_total" -eq 0 ]; then bad '读不出 build-bundle.sh 的 INCLUDE 清单'; fi
if [ "$n_ok" -gt 0 ] && [ "$n_ok" -eq "$n_total" ]; then ok "打包清单里的 $n_total 项构建输入 .dockerignore 全部放行"; fi
for p in $(grep -oE '^!digital-studio-prototype/[a-zA-Z0-9._/-]+' .dockerignore | tr -d '!'); do
  if printf '%s\n' "$include_block" | grep -qx -- "  $p"; then
    ok ".dockerignore 放行的 $p 在打包清单里"
  else
    bad ".dockerignore 放行的 $p 不在打包清单里（服务器上会缺这个文件）"
  fi
done

echo '== C. 共享 nginx 接入配置 =='
check '站点配置存在' "$CONF" '.'
check '不声明 default_server（归 infra 兜底）' "$CONF" 'listen.*default_server' invert=1
check '80 统一跳转 HTTPS（301，保留 URI 与查询串）' "$CONF" 'return 301 https://\$host\$request_uri;'
check '443 TLS 终止' "$CONF" 'listen 443 ssl;'
check '证书引用自己名下的门禁安装路径 certs/digital-studio/' "$CONF" '^[[:space:]]*ssl_certificate[[:space:]]+/etc/nginx/certs/digital-studio/[^;[:space:]]+;'
check '私钥引用自己名下的门禁安装路径 certs/digital-studio/' "$CONF" '^[[:space:]]*ssl_certificate_key[[:space:]]+/etc/nginx/certs/digital-studio/[^;[:space:]]+\.key;'
other_certs=$(grep -oE '/etc/nginx/certs/[^/]+' "$CONF" | grep -vx '/etc/nginx/certs/digital-studio' || true)
if [ -z "$other_certs" ]; then ok '证书路径只引用自己名下的 certs/digital-studio/（不碰别的服务）'; else bad "证书路径引用了别的服务的目录：$other_certs"; fi
check '代理传递 Host' "$CONF" 'proxy_set_header Host \$host;'
check '代理传递客户端 IP' "$CONF" 'proxy_set_header X-Real-IP \$remote_addr;'
check '代理传递转发链' "$CONF" 'proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;'
check '代理传递协议头' "$CONF" 'proxy_set_header X-Forwarded-Proto \$scheme;'
check 'resolver 收在 server 块内（避免与 http 层 aiplatform.conf 冲突）' "$CONF" '^[[:space:]]+resolver 127\.0\.0\.11 '
check '上游用变量形式 proxy_pass（容器重建后重新解析）' "$CONF" 'proxy_pass http://\$upstream_app:18810;'
check '上游名等于应用容器名' "$CONF" 'set \$upstream_app digital-studio;'
check '大文件与快照不落盘缓冲' "$CONF" 'proxy_buffering off;'
check_lf '站点配置恒 LF' "$CONF"
names=$(grep -E '^[[:space:]]*server_name[[:space:]]' "$CONF" | sed -E 's/^[[:space:]]*server_name[[:space:]]+//; s/;.*$//' || true)
if [ "$(printf '%s\n' "$names" | sort -u | wc -l)" = 1 ] && [ "$(printf '%s\n' "$names" | grep -c .)" = 2 ]; then
  ok "server_name 两处一致、单行书写：$(printf '%s\n' "$names" | head -1)"
else
  bad "server_name 须恰好两行且相同（实际：$(printf '%s\n' "$names" | tr '\n' ' ')）"
fi

echo '== D. 环境变量模板 =='
check '服务器模板声明 STUDIO_PUBLIC_ORIGINS=https://hq.siounexzhao.com' "$ENVX" '^STUDIO_PUBLIC_ORIGINS=https://hq\.siounexzhao\.com$'
check '服务器模板声明 STUDIO_BYOK_SECRET 占位' "$ENVX" '^STUDIO_BYOK_SECRET=CHANGE_ME$'
check '服务器模板不含任何真实密钥' "$ENVX" '^#.*不放任何真实秘密值'

echo '== E. 全部 shell 脚本语法 =='
for f in deploy/*.sh; do check_sh "$f 语法（bash -n）" "$f"; done

echo '== F. 一键发布链路 =='
check '打包拒绝脏工作区' "$BUNDLE_SH" '工作区有未提交改动'
check '带脏打包逃生开关 ALLOW_DIRTY' "$BUNDLE_SH" 'ALLOW_DIRTY'
check '部署包记录 HEAD revision' "$BUNDLE_SH" 'rev-parse HEAD > .*REVISION'
check '打包走 git archive HEAD' "$BUNDLE_SH" 'git .*archive HEAD'
check '打包排除断言：证书/私钥/.dpapi' "$BUNDLE_SH" "-name '\\*\\.pem' -o -name '\\*\\.key'"
check 'bundle 命名 digital-studio-deploy-*' "$BUNDLE_SH" 'digital-studio-deploy-'
check '默认目标 ubuntu@3.70.172.160（沿用 aiplatform / SiounexPP）' "$REL" 'SERVER_HOST="\$\{SERVER_HOST:-3\.70\.172\.160\}"'
check '默认密钥沿用 semgravio-eu-1.pem' "$REL" 'semgravio-eu-1\.pem'
check '远端应用目录 digital-studio' "$REL" 'REMOTE_DIR="\$\{REMOTE_DIR:-digital-studio\}"'
check 'infra 目录 semgravio-infra' "$REL" 'INFRA_DIR="\$\{INFRA_DIR:-semgravio-infra\}"'
check '本机环境值含 CHANGE_ME 时拒绝上传' "$REL" 'CHANGE_ME'
check '前置检查含共享 nginx 健康' "$REL" 'semgravio-nginx'
check '前置检查含 webnet' "$REL" 'docker network inspect webnet'
check '前置检查含门禁脚本在场' "$REL" 'install-nginx-conf\.sh'
check 'conf 与证书只经门禁安装' "$REL" 'install-nginx-conf\.sh" digital-studio "'
check '发布冒烟走共用脚本 deploy/smoke-remote.sh' "$REL" 'bash deploy/smoke-remote\.sh'
check '运维冒烟与发布冒烟共用同一脚本' "$OPS" 'smoke-remote\.sh'
check '运维入口未知子命令退出 64' "$OPS" 'exit 64'
check '冒烟走真实 SNI（--resolve）' "$SMOKE" 'resolve'
check '冒烟断言 HTTP→HTTPS 301' "$SMOKE" '"301"'
check '冒烟断言证书链可信（不带 -k）' "$SMOKE" 'curl -s -m [0-9]+ -o "\$home_body" -w .*https://\$DOMAIN/'
check '冒烟断言 /api/health 200' "$SMOKE" '/api/health'
check '冒烟断言 BYOK 接口 200' "$SMOKE" '/api/studio/assistant/provider'
check '冒烟脚本内不写死域名' "$SMOKE" 'hq\.siounexzhao\.com' invert=1

echo '== G. 秘密值不入仓 =='
check '.gitignore 忽略 .env*' .gitignore '^\.env\.\*$'
check '.gitignore 放行 .env.example' .gitignore '^!\.env\.example$'
check '.gitignore 仅忽略根目录 /dist/（不误忽略 digital-studio-prototype/dist/）' .gitignore '^/dist/$'
check '.gitignore 忽略 deploy/certs/' .gitignore '^deploy/certs/$'
check '.gitignore 忽略 deploy/local/certs/' .gitignore '^deploy/local/certs/$'
check '.gitattributes 钉 *.sh 为 LF' .gitattributes '^\*\.sh text eol=lf$'
check '.gitattributes 钉 deploy/ 下部署物为 LF' .gitattributes '^deploy/\*\* text eol=lf$'
if command -v git >/dev/null 2>&1; then
  tracked=$(git ls-files -- deploy/certs deploy/local/certs .env .env.production 2>/dev/null || true)
  if [ -z "$tracked" ]; then ok '证书、私钥、环境值文件均未被 git 跟踪'; else bad "以下秘密值文件被 git 跟踪：$(printf '%s\n' "$tracked" | tr '\n' ' ')"; fi
fi

echo '== H. 本地运行 =='
check '本地编排存在' deploy/app-local.compose.yml '^name: digital-studio-local$'
check '本地应用容器与生产同名（站点配置可原样使用）' deploy/app-local.compose.yml '^[[:space:]]+container_name: digital-studio$'
check '本地 nginx 用与共享 nginx 相同的镜像' deploy/app-local.compose.yml 'image: nginx:1\.30\.6-alpine'
check '本地 nginx 主体存在' deploy/local/nginx.conf 'include /etc/nginx/conf\.d/\*\.conf;'
check 'local.sh 的 up / smoke / logs / status / down 子命令' "$LOCAL" 'smoke\)|up\)|down\)'
check 'local.sh 的证书文件名取自站点配置' "$LOCAL" 'conf_cert_name'

echo '== I. 换行符（部署物恒 LF） =='
for f in deploy/*.sh deploy/*.yml deploy/*.Dockerfile deploy/*.example deploy/nginx/*.conf deploy/local/nginx.conf .dockerignore; do
  check_lf "$f 恒 LF" "$f"
done

echo '== J. 运维手册 =='
DOC='deploy/部署文档.md'
if [ -f "$DOC" ]; then ok '手册存在（deploy/部署文档.md）'; else bad '缺手册 deploy/部署文档.md'; fi
for c in 'deploy/release\.sh' 'deploy/server\.sh smoke' 'deploy/local\.sh up' 'deploy/validate\.sh'; do
  check "手册列明：$c" "$DOC" "$c"
done
check '手册含证书续期方法' "$DOC" '续期'
check '手册明确部署包不得提交 Git' "$DOC" '不得提交 Git'
check '手册明确基础设施不由本仓部署' "$DOC" '不由本仓'

echo
if [ "$fail" -eq 0 ]; then
  echo '全部静态契约检查通过（未构建、未起容器、未连服务器）。'
else
  echo '存在未通过的静态契约检查。'
fi
exit "$fail"
