#!/usr/bin/env bash
# 本地运行（非服务器部署物）：在本机用 Docker 起与线上同构的环境——
# 应用生产镜像 ＋ 共享 nginx 同款镜像与同一份站点配置（证书用自签）。Windows 用 Git Bash 执行。
# 仓库根执行：
#   deploy/local.sh up               起全套（应用生产镜像＋nginx），按线上链路访问
#   deploy/local.sh smoke            对本地容器栈跑全套 HTTPS 与安全边界冒烟
#   deploy/local.sh logs [app|nginx] 跟容器日志（缺省 app）
#   deploy/local.sh status           本地容器概览
#   deploy/local.sh down             停止并删除容器，数据卷保留（连数据一起清：docker volume rm digital-studio-local_data）
# 环境变量取自仓库根 .env（不存在时自动从 .env.example 提示复制）。
#
# 访问方式：域名取自 deploy/nginx/digital-studio.conf（与线上一致），不用改 hosts 文件，用 curl --resolve：
#   curl -sk --resolve <域名>:8444:127.0.0.1 https://<域名>:8444/
# 要用浏览器打开，需在 hosts 里加一行「127.0.0.1 <域名>」，再访问 https://<域名>:8444/
# （自签证书，浏览器会提示不受信任）。
# 宿主机 8444 / 8044 被占时改端口：LOCAL_HTTPS_PORT=9444 LOCAL_HTTP_PORT=9044 deploy/local.sh up
set -euo pipefail
cd "$(dirname "$0")/.."

COMPOSE=(docker compose -f deploy/app-local.compose.yml)
CONF=deploy/nginx/digital-studio.conf
HTTPS_PORT="${LOCAL_HTTPS_PORT:-8444}"
HTTP_PORT="${LOCAL_HTTP_PORT:-8044}"
APP_PORT="${LOCAL_APP_PORT:-18810}"

conf_domain() {
  local d
  d=$(grep -m1 -E '^[[:space:]]*server_name[[:space:]]' "$CONF" | awk '{print $2}' | tr -d ';')
  [ -n "$d" ] || { echo "错误：从 $CONF 读不出 server_name" >&2; exit 1; }
  echo "$d"
}

conf_cert_name() {
  grep -E '^[[:space:]]*ssl_certificate[[:space:]]' "$CONF" | grep -oE 'certs/digital-studio/[^;[:space:]]+' | sed 's#.*/##'
}
conf_key_name() {
  grep -E '^[[:space:]]*ssl_certificate_key[[:space:]]' "$CONF" | grep -oE 'certs/digital-studio/[^;[:space:]]+' | sed 's#.*/##'
}

wait_healthy() {
  local c=$1 i
  for i in $(seq 1 60); do
    [ "$(docker inspect -f '{{.State.Health.Status}}' "$c" 2>/dev/null || true)" = healthy ] && return 0
    sleep 2
  done
  echo "错误：$c 两分钟内未达 healthy。看日志：deploy/local.sh logs" >&2
  return 1
}

ensure_env() {
  if [ ! -f .env ]; then
    cp .env.example .env
    echo "-- 仓库根缺少 .env，已从 .env.example 复制创建；按需填入令牌与 API Key"
  fi
}

ensure_cert() {
  local cert key domain log
  cert=$(conf_cert_name)
  key=$(conf_key_name)
  [ -n "$cert" ] && [ -n "$key" ] || { echo "错误：从 $CONF 读不出证书文件名" >&2; exit 1; }
  mkdir -p deploy/local/certs
  if [ -f "deploy/local/certs/$key" ] && [ -f "deploy/local/certs/$cert" ]; then return; fi
  domain=$(conf_domain)
  log=$(mktemp)
  echo "-- 生成自签证书（CN=$domain，文件名同站点配置：$cert / $key；仅本地排练用）"
  if ! MSYS_NO_PATHCONV=1 MSYS2_ARG_CONV_EXCL='*' openssl req -x509 -newkey rsa:2048 -nodes -days 3650 \
      -keyout "deploy/local/certs/$key" -out "deploy/local/certs/$cert" \
      -subj "/CN=$domain" -addext "subjectAltName=DNS:$domain" >"$log" 2>&1; then
    cat "$log" >&2
    echo "错误：openssl 生成自签证书失败" >&2
    exit 1
  fi
  rm -f "$log"
}

run_local_smoke() {
  local d fail=0 code loc body
  d=$(conf_domain)
  code=$(curl -s -m 15 -o /dev/null -w '%{http_code}' --resolve "$d:$HTTP_PORT:127.0.0.1" "http://$d:$HTTP_PORT/?check=1")
  loc=$(curl -s -m 15 -o /dev/null -w '%{redirect_url}' --resolve "$d:$HTTP_PORT:127.0.0.1" "http://$d:$HTTP_PORT/?check=1")
  if [ "$code" = "301" ] && [[ "$loc" == https://$d/* ]]; then
    echo "   ✓ HTTP→HTTPS 跳转：$code → $loc"
  else
    echo "   ✗ HTTP→HTTPS 跳转失败：实际 $code，Location=$loc"
    fail=1
  fi

  body=$(mktemp)
  code=$(curl -sk -m 15 -o "$body" -w '%{http_code}' --resolve "$d:$HTTPS_PORT:127.0.0.1" "https://$d:$HTTPS_PORT/")
  if [ "$code" = "200" ] && grep -q 'data-candidate="daza-g"' "$body"; then
    echo "   ✓ HTTPS 首页 /：200（正式入口标记正常）"
  else
    echo "   ✗ HTTPS 首页失败：实际 $code"
    fail=1
  fi
  rm -f "$body"

  code=$(curl -sk -m 15 -o /dev/null -w '%{http_code}' --resolve "$d:$HTTPS_PORT:127.0.0.1" "https://$d:$HTTPS_PORT/api/health")
  if [ "$code" = "200" ]; then
    echo "   ✓ 健康检查 /api/health：200"
  else
    echo "   ✗ 健康检查失败：实际 $code"
    fail=1
  fi

  code=$(curl -sk -m 15 -o /dev/null -w '%{http_code}' --resolve "$d:$HTTPS_PORT:127.0.0.1" -H "Origin: https://$d:$HTTPS_PORT" "https://$d:$HTTPS_PORT/api/studio/assistant/provider")
  if [ "$code" = "200" ]; then
    echo "   ✓ BYOK 模型配置接口 /api/studio/assistant/provider：200"
  else
    echo "   ✗ 模型配置接口失败：实际 $code"
    fail=1
  fi

  code=$(curl -sk -I -m 15 -o /dev/null -w '%{http_code}' --resolve "$d:$HTTPS_PORT:127.0.0.1" "https://$d:$HTTPS_PORT/candidates/daza-g/daza-g.glb")
  if [ "$code" = "200" ]; then
    echo "   ✓ 3D 模型 /candidates/daza-g/daza-g.glb：200"
  else
    echo "   ✗ 3D 模型加载失败：实际 $code"
    fail=1
  fi

  code=$(curl -sk -m 15 -o /dev/null -w '%{http_code}' --resolve "$d:$HTTPS_PORT:127.0.0.1" -H "Origin: https://evil.example" "https://$d:$HTTPS_PORT/api/studio/assistant/provider")
  if [ "$code" = "403" ]; then
    echo "   ✓ 跨站 Origin 拦截：403"
  else
    echo "   ✗ 跨站 Origin 拦截异常：实际 $code（期望 403）"
    fail=1
  fi

  return "$fail"
}

case "${1:-help}" in
  up)
    ensure_env
    ensure_cert
    d=$(conf_domain)
    LOCAL_DOMAIN="$d" LOCAL_HTTPS_PORT="$HTTPS_PORT" LOCAL_HTTP_PORT="$HTTP_PORT" LOCAL_APP_PORT="$APP_PORT" "${COMPOSE[@]}" up -d --build
    LOCAL_DOMAIN="$d" LOCAL_HTTPS_PORT="$HTTPS_PORT" LOCAL_HTTP_PORT="$HTTP_PORT" LOCAL_APP_PORT="$APP_PORT" "${COMPOSE[@]}" restart nginx
    wait_healthy digital-studio
    echo "全套就绪："
    echo "  直接预览（免改 hosts）：http://127.0.0.1:$APP_PORT/"
    echo "  模拟线上 Nginx HTTPS（需 hosts 加 127.0.0.1 $d）：https://$d:$HTTPS_PORT/"
    echo "  命令行冒烟：deploy/local.sh smoke"
    ;;
  smoke)
    run_local_smoke
    ;;
  logs)
    case "${2:-app}" in
      app) C=digital-studio ;; nginx) C=digital-studio-local-nginx ;;
      *) echo "用法：deploy/local.sh logs [app|nginx]（退出码 64）" >&2; exit 64 ;;
    esac
    exec docker logs -f --tail 200 "$C"
    ;;
  status)
    docker ps -a --format 'table {{.Names}}\t{{.Status}}\t{{.Ports}}' | grep -E 'NAMES|digital-studio' || true
    ;;
  down)
    "${COMPOSE[@]}" down
    ;;
  help)
    grep '^# ' "$0" | tail -n +2
    ;;
  *)
    grep '^# ' "$0" | tail -n +2 >&2
    echo "未知子命令：${1:-}（退出码 64）" >&2
    exit 64
    ;;
esac
