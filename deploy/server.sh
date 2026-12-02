#!/usr/bin/env bash
# 服务器运维小工具（semgravio-eu-1；连接参数与 deploy/release.sh 同套默认，可同法覆盖；
# 本脚本只在本地拼命令，docker 一律在服务器侧执行）：
#   deploy/server.sh status     容器概览（digital-studio ＋ semgravio-nginx）＋本机 deploy/certs/ 里证书的剩余有效期
#   deploy/server.sh logs       跟应用容器日志（digital-studio）
#   deploy/server.sh restart    重启应用容器（不重建镜像、不动共享 nginx 配置，秒级；
#                               改环境值、换证书、换版本都走 deploy/release.sh，不走这里）
#   deploy/server.sh smoke      HTTPS 冒烟（与发布同一脚本 deploy/smoke-remote.sh）
#   deploy/server.sh sh         登服务器交互 shell
# 未知子命令打印本用法并以 64 退出；help/无参打印用法并以 0 退出。
set -euo pipefail
cd "$(dirname "$0")/.."

SERVER_HOST="${SERVER_HOST:-3.70.172.160}"
SERVER_USER="${SERVER_USER:-ubuntu}"
SSH_KEY="${SSH_KEY:-$HOME/ssh/semgravio-eu-1.pem}"
REMOTE="${SERVER_USER}@${SERVER_HOST}"
SSH=(ssh -i "$SSH_KEY" -o BatchMode=yes "$REMOTE")
CONF=deploy/nginx/digital-studio.conf

if [ "${1:-}" = logs ] && [ $# -gt 1 ]; then
  echo "用法：deploy/server.sh logs（退出码 64）" >&2
  exit 64
fi

cert_expiry() {
  local f end days
  f=$(grep -E '^[[:space:]]*ssl_certificate[[:space:]]' "$CONF" | grep -oE 'certs/digital-studio/[^;[:space:]]+' | sed 's#^certs/digital-studio/#deploy/certs/#')
  if [ -z "$f" ] || [ ! -f "$f" ]; then
    echo "本机 deploy/certs/ 下没有站点配置引用的证书文件，无法查看有效期"
    return
  fi
  end=$(openssl x509 -in "$f" -noout -enddate | cut -d= -f2)
  days=$(( ( $(date -d "$end" +%s 2>/dev/null || date -j -f '%b %e %H:%M:%S %Y %Z' "$end" +%s) - $(date +%s) ) / 86400 ))
  echo "证书 $f 到期：$end（剩约 $days 天；续期后同名覆盖并重跑 deploy/release.sh）"
}

case "${1:-help}" in
  status)
    "${SSH[@]}" "docker ps --format 'table {{.Names}}\t{{.Status}}\t{{.Image}}' | grep -E 'digital-studio|semgravio-nginx' || true"
    cert_expiry
    ;;
  logs)
    exec "${SSH[@]}" "docker logs -f --tail 200 digital-studio"
    ;;
  restart)
    "${SSH[@]}" 'docker restart digital-studio >/dev/null && echo 已重启 digital-studio（不重建镜像；改环境值/换证书/换版本走 deploy/release.sh，nginx 配置热更无须重启）'
    ;;
  smoke)
    DOMAIN=$(grep -m1 -E '^[[:space:]]*server_name[[:space:]]' "$CONF" | awk '{print $2}' | tr -d ';')
    [ -n "$DOMAIN" ] || { echo "错误：从 $CONF 读不出域名" >&2; exit 1; }
    "${SSH[@]}" "DOMAIN=$DOMAIN bash -s" < deploy/smoke-remote.sh
    ;;
  sh)
    exec "${SSH[@]}"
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
