# 数智化工作室 - 生产镜像
# 本应用服务端零第三方 npm 运行依赖（仅使用 Node 内置模块），dist/ 为原生前端与 3D 资产。
# 镜像在服务器侧构建（兼容 ARM64 / x86_64），内置 python3 + Pillow 用于封面自动压缩为 WebP，
# 并内置 # 以非 root 的 node 用户运行；持久化目录 /data 存放加密的 BYOK 配置与封面磁盘缓存。
# 构建上下文＝仓库根，白名单见仓库根 .dockerignore。

FROM node:22-bookworm-slim AS runner


ENV NODE_ENV=production \
    STUDIO_HOST=0.0.0.0 \
    STUDIO_PORT=18810 \
    STUDIO_DATA_DIR=/data

RUN apt-get update \
    && apt-get install -y --no-install-recommends python3 python3-pil python3-pip ca-certificates curl \
    && rm -rf /var/lib/apt/lists/* \
    && ln -sf /usr/bin/python3 /usr/bin/python \
    && python3 -m pip install --no-cache-dir --break-system-packages "websockets==13.1" \
    && mkdir -p /app /data \
    && chown -R node:node /app /data

WORKDIR /app
COPY --chown=node:node digital-studio-prototype/ ./

USER node
EXPOSE 18810
CMD ["node", "studio-container.cjs"]
