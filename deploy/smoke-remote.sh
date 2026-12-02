#!/usr/bin/env bash
# 外部冒烟断言（单一事实源）。消费方两处——运维入口 deploy/server.sh smoke（ssh 'bash -s' < 本脚本）与
# 一键发布 deploy/release.sh 的最后一步（部署单元内 DOMAIN=... bash deploy/smoke-remote.sh）。
# 判定面＝共享 nginx 的公网入口行为：Host/SNI 都用真实域名、--resolve 指到 127.0.0.1（真实 TLS 握手）。
# 实际状态码如实输出；任一断言不过即非零退出。
# 域名由调用方经 DOMAIN 传入（取自 deploy/nginx/digital-studio.conf，脚本内不重复写域名）。
set -uo pipefail

[ -n "${DOMAIN:-}" ] || { echo "用法：DOMAIN=<域名> bash deploy/smoke-remote.sh（退出码 64）" >&2; exit 64; }
fail=0

# 1. HTTP → HTTPS：由共享 nginx 直接 301，请求不到应用
http_code=$(curl -s -m 20 -o /dev/null -w '%{http_code}' --resolve "$DOMAIN:80:127.0.0.1" "http://$DOMAIN/?check=1")
http_loc=$(curl -s -m 20 -o /dev/null -w '%{redirect_url}' --resolve "$DOMAIN:80:127.0.0.1" "http://$DOMAIN/?check=1")
if [ "$http_code" = "301" ] && [[ "$http_loc" == https://$DOMAIN/* ]]; then
  echo "   ✓ HTTP→HTTPS 跳转：$http_code → $http_loc"
else
  echo "   ✗ HTTP→HTTPS 跳转断言失败：实际 $http_code，Location=$http_loc（期望 301 → https://$DOMAIN/...）"
  fail=1
fi

# 2. 证书链可信：不带 -k，用服务器系统信任库校验证书链与域名，确认正式首页正常渲染
home_body=$(mktemp)
tls_code=$(curl -s -m 20 -o "$home_body" -w '%{http_code}' --resolve "$DOMAIN:443:127.0.0.1" "https://$DOMAIN/")
if [ "$tls_code" = "200" ] && grep -q 'data-candidate="daza-g"' "$home_body"; then
  echo "   ✓ 证书链与域名校验通过（系统信任库），HTTPS 首页：200"
else
  echo "   ✗ 证书校验或首页断言失败：实际 $tls_code（期望 200 且包含正式入口标记；000＝证书不被信任/握手失败，查 deploy/certs/ 是否为完整证书链）"
  fail=1
fi
rm -f "$home_body"

# 3. 应用在线：健康检查接口（不触发外部上游读取）
health_body=$(curl -sk -m 20 -w '\n%{http_code}' --resolve "$DOMAIN:443:127.0.0.1" "https://$DOMAIN/api/health")
health_code=$(printf '%s\n' "$health_body" | tail -n 1)
health_json=$(printf '%s\n' "$health_body" | sed '$d')
if [ "$health_code" = "200" ] && printf '%s' "$health_json" | grep -q '"status":"ok"'; then
  echo "   ✓ 应用健康检查 /api/health：200 ($health_json)"
else
  echo "   ✗ 健康检查断言失败：实际 $health_code（期望 200；502＝应用容器没起来，查 deploy/server.sh logs）"
  fail=1
fi

# 4. BYOK 后台接口就绪且 Replit AI Integration 声明关闭
prov_body=$(curl -sk -m 20 -w '\n%{http_code}' --resolve "$DOMAIN:443:127.0.0.1" "https://$DOMAIN/api/studio/assistant/provider")
prov_code=$(printf '%s\n' "$prov_body" | tail -n 1)
prov_json=$(printf '%s\n' "$prov_body" | sed '$d')
if [ "$prov_code" = "200" ] && printf '%s' "$prov_json" | grep -q '"transport":"byok"' && printf '%s' "$prov_json" | grep -q '"replit_ai_enabled":false'; then
  echo "   ✓ BYOK 模型配置接口 /api/studio/assistant/provider：200"
else
  echo "   ✗ 模型配置接口断言失败：实际 $prov_code（期望 200 且 transport=byok）"
  fail=1
fi

# 5. 三维模型静态资源可达（HEAD 校验）
glb_code=$(curl -sk -I -m 20 -o /dev/null -w '%{http_code}' --resolve "$DOMAIN:443:127.0.0.1" "https://$DOMAIN/candidates/daza-g/daza-g.glb")
if [ "$glb_code" = "200" ]; then
  echo "   ✓ 3D 角色模型 /candidates/daza-g/daza-g.glb：200"
else
  echo "   ✗ 3D 角色模型断言失败：实际 $glb_code（期望 200）"
  fail=1
fi

[ "$fail" = 0 ] || exit 1
